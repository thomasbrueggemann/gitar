import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Tone from 'tone';
import { Fretboard, type FretMarker } from '../components/Fretboard';
import {
  INTERVAL_NAMES, NUM_FRETS, chordName, chordTones, keyPrefersFlats, mod12, noteName, positionsOf,
} from '../lib/theory';
import { startEngine, type Engine, type Tick } from '../lib/engine';
import {
  FUNC_COLOR, NUMERAL_BUTTONS, PRESETS, ROLE_COLOR, TARGETS, resolveChord, roleOf,
  type ProgItem, type Role, type Target,
} from './jam/model';
import './ProgressionJam.css';

const ROLE_WORD: Record<Role, string> = { root: 'root', third: '3rd', fifth: '5th', seventh: '7th' };
const WINDOW = 5;

export function ProgressionJam() {
  const [key, setKey] = useState(0);
  const [items, setItems] = useState<ProgItem[]>(PRESETS[0].items);
  const [presetName, setPresetName] = useState(PRESETS[0].name);
  const [sevenths, setSevenths] = useState(false);
  const [bpm, setBpm] = useState(90);
  const [barsPer, setBarsPer] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [tick, setTick] = useState<Tick | null>(null);
  const [selected, setSelected] = useState(0);
  const [windowStart, setWindowStart] = useState<number | null>(null); // null = whole neck
  const [game, setGame] = useState(false);
  const [target, setTarget] = useState<Target>('third');

  const targetRoles = TARGETS.find((t) => t.id === target)!.roles;
  const needSevenths = game && targetRoles.includes('seventh');
  const flats = keyPrefersFlats(key);

  const chords = useMemo(
    () => items.map((it) => resolveChord(key, it, sevenths || needSevenths)),
    [items, key, sevenths, needSevenths],
  );

  const stateRef = useRef({ bpm, barsPer, chords });
  stateRef.current = { bpm, barsPer, chords };
  const engineRef = useRef<Engine | null>(null);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    engineRef.current = null;
    setPlaying(false);
    setTick(null);
  }, []);

  useEffect(() => () => { engineRef.current?.stop(); engineRef.current = null; }, []);
  useEffect(() => { if (playing) Tone.getTransport().bpm.value = bpm; }, [bpm, playing]);
  useEffect(() => { if (items.length === 0 && playing) stop(); }, [items, playing, stop]);

  const play = async () => {
    if (engineRef.current || chords.length === 0) return;
    setPlaying(true);
    try {
      engineRef.current = await startEngine(() => stateRef.current, setTick);
    } catch {
      setPlaying(false);
    }
  };

  const loadPreset = (p: { name: string; items: ProgItem[] }) => {
    setItems(p.items); setPresetName(p.name); setSelected(0);
  };
  const edit = (next: ProgItem[]) => { setItems(next); setPresetName('Custom'); setSelected(0); };

  const curIdx = Math.min(playing && tick ? tick.chord : selected, Math.max(chords.length - 1, 0));
  const cur = chords[curIdx];
  const nextIdx = chords.length ? (curIdx + 1) % chords.length : 0;
  const showNext = playing && tick?.lastBeatOfChord && chords.length > 1;

  const markers = useMemo<FretMarker[]>(() => {
    if (!cur) return [];
    const inWindow = (f: number) => windowStart === null || (f >= windowStart && f < windowStart + WINDOW);
    const out: FretMarker[] = [];
    const curKeys = new Set<string>();
    for (const pc of chordTones(cur)) {
      const interval = mod12(pc - cur.root);
      const role = roleOf(interval);
      if (game && !targetRoles.includes(role)) continue;
      for (const p of positionsOf(pc, NUM_FRETS)) {
        if (!inWindow(p.fret)) continue;
        curKeys.add(`${p.string}-${p.fret}`);
        out.push({
          string: p.string, fret: p.fret, color: ROLE_COLOR[role],
          label: game ? noteName(pc, flats) : INTERVAL_NAMES[interval],
        });
      }
    }
    if (showNext) {
      const nx = chords[nextIdx];
      for (const pc of chordTones(nx)) {
        const role = roleOf(mod12(pc - nx.root));
        if (game && !targetRoles.includes(role)) continue;
        for (const p of positionsOf(pc, NUM_FRETS)) {
          if (!inWindow(p.fret) || curKeys.has(`${p.string}-${p.fret}`)) continue;
          out.push({
            string: p.string, fret: p.fret, color: ROLE_COLOR[role], variant: 'ring',
            label: game ? noteName(pc, flats) : INTERVAL_NAMES[mod12(pc - nx.root)],
          });
        }
      }
    }
    return out;
  }, [cur, chords, nextIdx, showNext, game, targetRoles, windowStart, flats]);

  const prompt = useMemo(() => {
    if (!cur) return '';
    const name = chordName(cur, flats);
    const parts = chordTones(cur)
      .filter((pc) => targetRoles.includes(roleOf(mod12(pc - cur.root))))
      .map((pc) => `${ROLE_WORD[roleOf(mod12(pc - cur.root))]} = ${noteName(pc, flats)}`);
    const label = target === 'guide' ? 'a guide tone (3rd or 7th)' : `the ${ROLE_WORD[targetRoles[0]]}`;
    return `Hit ${label} of ${name} on beat 1  (${parts.join(', ')})`;
  }, [cur, target, targetRoles, flats]);

  return (
    <div>
      <div className="panel jam-controls">
        <div className="row">
          <label>Key
            <select value={key} onChange={(e) => setKey(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{noteName(i, keyPrefersFlats(i))} major</option>)}
            </select>
          </label>
          <label>Tempo
            <input type="range" min={60} max={160} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
            <span>{bpm} BPM</span>
          </label>
          <span className="row" style={{ gap: 6 }}>
            Bars/chord
            {[1, 2].map((n) => (
              <button key={n} className={`btn ${barsPer === n ? 'active' : ''}`} onClick={() => setBarsPer(n)}>{n}</button>
            ))}
          </span>
          <span className="row" style={{ gap: 6 }}>
            <button className={`btn ${!sevenths ? 'active' : ''}`} onClick={() => setSevenths(false)}>Triads</button>
            <button className={`btn ${sevenths || needSevenths ? 'active' : ''}`} onClick={() => setSevenths(true)}>7th chords</button>
          </span>
          {playing
            ? <button className="btn primary" onClick={stop}>■ Stop</button>
            : <button className="btn primary" onClick={play} disabled={!chords.length}>▶ Play</button>}
          {playing && tick && (
            <span className="jam-beats" aria-label={`Beat ${tick.beat + 1}`}>
              {[0, 1, 2, 3].map((b) => <span key={b} className={b === tick.beat ? 'on' : ''} />)}
            </span>
          )}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <span className="muted">Presets</span>
          {PRESETS.map((p) => (
            <button key={p.name} className={`btn ${presetName === p.name ? 'active' : ''}`} onClick={() => loadPreset(p)}>{p.name}</button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <span className="muted">Build your own</span>
          {NUMERAL_BUTTONS.map((n, degree) => (
            <button key={n} className="btn" onClick={() => edit([...items, { degree }])}>{n}</button>
          ))}
          <button className="btn" disabled={!items.length} onClick={() => edit(items.slice(0, -1))}>⌫ Remove last</button>
          <button className="btn" disabled={!items.length} onClick={() => edit([])}>Clear</button>
        </div>
      </div>

      <div className="panel">
        <div className="jam-legend">
          <span><i style={{ background: FUNC_COLOR.tonic }} /><b>Tonic</b>: home, rest, resolved.</span>
          <span><i style={{ background: FUNC_COLOR.subdominant }} /><b>Subdominant</b>: leaving home, mild tension.</span>
          <span><i style={{ background: FUNC_COLOR.dominant }} /><b>Dominant</b>: strong pull back to the tonic.</span>
        </div>
        {chords.length === 0 ? (
          <p className="muted">Empty progression. Pick a preset or add chords with the numeral buttons.</p>
        ) : (
          <div className="jam-strip">
            {chords.map((c, i) => (
              <div
                key={i} role="button" tabIndex={0}
                className={`jam-card ${i === curIdx && (playing || i === selected) ? 'current' : ''} ${showNext && i === nextIdx ? 'next' : ''}`}
                style={{ ['--fc' as string]: FUNC_COLOR[c.func] }}
                onClick={() => !playing && setSelected(i)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !playing) setSelected(i); }}
              >
                <div className="rn">{c.roman}</div>
                <div className="cn">{chordName(c, flats)}</div>
                <button
                  className="rm" aria-label="Remove chord" title="Remove"
                  style={{ background: 'none', border: 0, cursor: 'pointer' }}
                  onClick={(e) => { e.stopPropagation(); edit(items.filter((_, j) => j !== i)); }}
                >×</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="row" style={{ marginBottom: 10 }}>
          <button className={`btn ${game ? 'active' : ''}`} onClick={() => setGame(!game)}>🎯 Target game</button>
          {game && TARGETS.map((t) => (
            <button key={t.id} className={`btn ${target === t.id ? 'active' : ''}`} onClick={() => setTarget(t.id)}>{t.label}</button>
          ))}
          <span className="muted" style={{ marginLeft: 'auto' }}>View</span>
          <button className={`btn ${windowStart === null ? 'active' : ''}`} onClick={() => setWindowStart(null)}>Whole neck</button>
          <button className={`btn ${windowStart !== null ? 'active' : ''}`} onClick={() => setWindowStart(windowStart ?? 0)}>5-fret window</button>
          {windowStart !== null && (
            <label className="row" style={{ gap: 6 }}>
              frets {windowStart}–{windowStart + WINDOW - 1}
              <input type="range" min={0} max={NUM_FRETS - WINDOW + 1} value={windowStart} onChange={(e) => setWindowStart(Number(e.target.value))} />
            </label>
          )}
        </div>
        {game && cur && <div className="jam-prompt">{prompt}</div>}
        {!game && cur && (
          <div className="jam-prompt">
            {chordName(cur, flats)} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>
              {playing ? (showNext ? `next: ${chordName(chords[nextIdx], flats)} (rings)` : 'now playing') : 'click a chord card to preview its tones'}
            </span>
          </div>
        )}
        {needSevenths && !sevenths && <p className="muted">7th targets need 7th chords, so the chords switched to 7ths.</p>}
        <Fretboard markers={markers} />
        {!game && (
          <div className="jam-legend" style={{ marginTop: 8 }}>
            {(['root', 'third', 'fifth', 'seventh'] as Role[]).map((r) => (
              <span key={r}><i style={{ background: ROLE_COLOR[r] }} />{ROLE_WORD[r]}</span>
            ))}
            <span>Hollow rings = next chord's tones (voice-leading targets).</span>
          </div>
        )}
        <p className="muted" style={{ marginBottom: 0 }}>
          Why 3rds? The 3rd (and 7th) decide whether a chord is major, minor or dominant, so a line that lands on them on each change
          literally spells out the harmony, and moving from one chord's 3rd to the next usually takes just a step or two.
        </p>
      </div>
    </div>
  );
}
