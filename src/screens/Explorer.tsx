import { useMemo, useRef, useState } from 'react';
import { Fretboard } from '../components/Fretboard';
import type { FretMarker } from '../components/Fretboard';
import {
  CHORD_QUALITIES, INTERVAL_NAMES, INTERVAL_LONG_NAMES, NUM_FRETS, SCALES, STRING_NAMES,
  keyPrefersFlats, midiAt, midiToFreq, mod12, noteName,
} from '../lib/theory';
import './Explorer.css';

type Lens = 'notes' | 'intervals' | 'degrees';
type Mode = 'scale' | 'chord';

let audioCtx: AudioContext | null = null;
function pluck(midi: number) {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx ??= new Ctor();
    const ctx = audioCtx;
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = midiToFreq(midi);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.3);
  } catch {
    /* audio unavailable */
  }
}

function roleColor(interval: number, mode: Mode): string {
  if (interval === 0) return 'var(--c-root)';
  if (interval === 3 || interval === 4) return 'var(--c-third)';
  if (interval === 6 || interval === 7 || (mode === 'chord' && interval === 8)) return 'var(--c-fifth)';
  if (interval === 10 || interval === 11) return 'var(--c-seventh)';
  return 'var(--c-other)';
}

const LEGEND = [
  ['Root', 'var(--c-root)'],
  ['3rd', 'var(--c-third)'],
  ['5th', 'var(--c-fifth)'],
  ['7th', 'var(--c-seventh)'],
  ['Other', 'var(--c-other)'],
] as const;

export function Explorer() {
  const [root, setRoot] = useState(0);
  const [mode, setMode] = useState<Mode>('scale');
  const [scale, setScale] = useState('Major (Ionian)');
  const [quality, setQuality] = useState('maj');
  const [lens, setLens] = useState<Lens>('intervals');
  const [octaves, setOctaves] = useState(false);
  const [windowStart, setWindowStart] = useState<number | null>(null);
  const lastPlayed = useRef(0);

  const flats = keyPrefersFlats(root);
  const intervals = mode === 'scale' ? SCALES[scale] : CHORD_QUALITIES[quality].intervals;

  const markers = useMemo(() => {
    const out: FretMarker[] = [];
    const set = new Set(intervals);
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= NUM_FRETS; f++) {
        if (windowStart !== null && (f < windowStart || f > windowStart + 4)) continue;
        const pc = mod12(midiAt(s, f));
        const iv = mod12(pc - root);
        if (!set.has(iv)) continue;
        const label =
          lens === 'notes' ? noteName(pc, flats)
          : lens === 'intervals' ? INTERVAL_NAMES[iv]
          : iv === 0 ? '1' : INTERVAL_NAMES[iv];
        out.push({
          string: s, fret: f, label, color: roleColor(iv, mode),
          variant: octaves && iv !== 0 ? 'ghost' : 'solid',
        });
      }
    }
    return out;
  }, [intervals, root, mode, lens, flats, octaves, windowStart]);

  const rootPositions = markers.filter((m) => m.label !== undefined && mod12(midiAt(m.string, m.fret) - root) === 0);

  const onFretClick = (s: number, f: number) => {
    const midi = midiAt(s, f);
    pluck(midi);
    lastPlayed.current = midi;
    setRoot(mod12(midi));
  };

  const title = `${noteName(root, flats)} ${mode === 'scale' ? scale : quality}`;
  const toneNames = intervals.map((i) => noteName(root + i, flats)).join(' ');

  return (
    <div>
      <div className="panel">
        <div className="row">
          <span className="muted">Root</span>
          {Array.from({ length: 12 }, (_, pc) => (
            <button key={pc} className={`btn ${pc === root ? 'active' : ''}`} onClick={() => setRoot(pc)}>
              {noteName(pc, keyPrefersFlats(pc))}
            </button>
          ))}
        </div>
        <div className="row ex-row">
          <button className={`btn ${mode === 'scale' ? 'active' : ''}`} onClick={() => setMode('scale')}>Scale</button>
          <button className={`btn ${mode === 'chord' ? 'active' : ''}`} onClick={() => setMode('chord')}>Chord</button>
          {mode === 'scale' ? (
            <select value={scale} onChange={(e) => setScale(e.target.value)} aria-label="Scale">
              {Object.keys(SCALES).map((k) => <option key={k}>{k}</option>)}
            </select>
          ) : (
            <select value={quality} onChange={(e) => setQuality(e.target.value)} aria-label="Chord quality">
              {Object.keys(CHORD_QUALITIES).map((k) => <option key={k}>{k}</option>)}
            </select>
          )}
          <span className="ex-sep" />
          <span className="muted">Labels</span>
          {([['notes', 'Note names'], ['intervals', 'Intervals'], ['degrees', 'Scale degrees']] as const).map(([k, l]) => (
            <button key={k} className={`btn ${lens === k ? 'active' : ''}`} onClick={() => setLens(k)}>{l}</button>
          ))}
        </div>
        <div className="row ex-row">
          <button className={`btn ${octaves ? 'active' : ''}`} onClick={() => setOctaves(!octaves)}>Show octave shapes</button>
          <label className="row" style={{ gap: 6 }}>
            <span className="muted">Position</span>
            <select
              value={windowStart ?? ''}
              onChange={(e) => setWindowStart(e.target.value === '' ? null : Number(e.target.value))}
              aria-label="Position window"
            >
              <option value="">Whole neck</option>
              {Array.from({ length: NUM_FRETS - 3 }, (_, f) => (
                <option key={f} value={f}>Frets {f}–{f + 4}</option>
              ))}
            </select>
          </label>
          <span className="ex-sep" />
          {LEGEND.map(([name, c]) => (
            <span key={name} className="ex-legend">
              <span className="ex-swatch" style={{ background: c }} />
              {name}
            </span>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <strong>{title}</strong>
          <span className="muted">{toneNames}</span>
        </div>
        <Fretboard markers={markers} onFretClick={onFretClick} />
        {octaves && (
          <p className="muted ex-note">
            Root positions ({rootPositions.length}):{' '}
            {rootPositions
              .map((m) => `${STRING_NAMES[m.string]} string fret ${m.fret}`)
              .join(' · ')}
            . Octaves sit two strings apart and two frets up (e.g. low E fret 3 → D string fret 5); across the G→B pair the shape shifts one fret.
          </p>
        )}
        <p className="muted ex-note">
          Intervals present: {intervals.map((i) => `${INTERVAL_NAMES[i]} (${INTERVAL_LONG_NAMES[i]})`).join(', ')}
        </p>
      </div>

      <div className="panel muted">
        Try this: click any fret to hear it and make it the new root, then switch to <strong>Intervals</strong>. The pattern
        around the root never changes. On a string pair, a major 3rd sits one string up and one fret back (e.g. on the
        A and D strings), and the 5th is one string up and two frets along. The one exception is anything crossing the
        G to B pair, where the B string is tuned a major third rather than a fourth above G, so every shape that crosses
        it moves one fret higher. Turn on octave shapes to see the root repeat two strings up, two frets on.
      </div>
    </div>
  );
}
