import { useCallback, useEffect, useRef, useState } from 'react';
import { useJamSession } from '../lib/session';
import { usePlayer, toggle } from '../lib/player';
import { realize, nameIn, feelById, chordToNumeral } from '../lib/harmony';
import { noteName, keyPrefersFlats, type Chord } from '../lib/theory';
import { getVoicings } from '../lib/voicings';
import { ChordDiagram } from '../components/ChordDiagram';
import { useWakeLock } from './stage/useWakeLock';
import './Stage.css';

const MIN_BPM = 40;
const MAX_BPM = 220;

function Diagram({ chord, name, width, voicingIdx }: { chord: Chord; name: string; width: number; voicingIdx: number }) {
  const voicings = getVoicings(chord);
  if (voicings.length === 0) return <div className="stage-nodiagram" style={{ width }}>no diagram</div>;
  const v = voicings[voicingIdx % voicings.length];
  return <ChordDiagram voicing={v} width={width} label={v.name} root={chord.root} key={name + v.name} />;
}

export function Stage() {
  const [session, update] = useJamSession();
  const player = usePlayer();
  const { tonic, feel, numerals, bpm, barsPer } = session;
  const [selected, setSelected] = useState(0);
  const [voicingIdx, setVoicingIdx] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  useWakeLock(player.playing);

  const chords = realize(tonic, numerals);
  const n = chords.length;
  const curIdx = n === 0 ? 0 : player.playing && player.chordIndex >= 0 ? player.chordIndex % n : Math.min(selected, n - 1);
  const nextIdx = n === 0 ? 0 : (curIdx + 1) % n;
  const flats = keyPrefersFlats(tonic);
  const name = (c: Chord) => nameIn(tonic, c);

  const setBpm = useCallback(
    (delta: number) => update((s) => ({ bpm: Math.max(MIN_BPM, Math.min(MAX_BPM, s.bpm + delta)) })),
    [update],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }, []);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keep the latest handlers in a ref so the key listener is attached once.
  const keys = useRef({ setBpm, toggleFullscreen });
  keys.current = { setBpm, toggleFullscreen };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') { e.preventDefault(); void toggle(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); keys.current.setBpm(-5); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); keys.current.setBpm(5); }
      else if (e.key === 'f' || e.key === 'F') keys.current.toggleFullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Buttons keep focus after a click, which would make Space re-trigger them.
  const blurAfter = (fn: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };

  const feelInfo = feelById(feel);
  const header = (
    <div className="stage-head">
      <div className="stage-key">
        <strong>{noteName(tonic, flats)}</strong> · {feelInfo.name} ({feelInfo.mode})
      </div>
      <div className="stage-lead">Lead: {noteName(tonic, flats)} {feelInfo.soloScale}</div>
    </div>
  );

  if (n === 0) {
    return (
      <div className="stage">
        {header}
        <div className="stage-empty">
          <h2>No progression yet</h2>
          <p>Head over to the <strong>Jam finder</strong> tab, pick a key and a feel, and build a few chords. Then come back here to play.</p>
        </div>
      </div>
    );
  }

  const cur = chords[curIdx];
  const next = chords[nextIdx];
  const flash = player.playing && player.lastBeatOfChord;

  return (
    <div className="stage">
      <div className="stage-top">
        {header}
        <div className="stage-controls">
          <button className={`stage-play ${player.playing ? 'on' : ''}`} onClick={blurAfter(() => void toggle())} aria-label={player.playing ? 'Stop' : 'Play'}>
            {player.playing ? '■' : '▶'}
          </button>
          <div className="stage-bpm">
            <button onClick={blurAfter(() => setBpm(-5))} aria-label="Slower">−</button>
            <span><b>{bpm}</b> BPM</span>
            <button onClick={blurAfter(() => setBpm(5))} aria-label="Faster">+</button>
          </div>
          <button className="stage-fs" onClick={blurAfter(toggleFullscreen)}>{fullscreen ? 'Exit full' : 'Fullscreen'}</button>
        </div>
      </div>

      <div className="stage-main">
        <div className="stage-current">
          <div className="stage-label">{player.playing ? 'now' : 'start'}</div>
          <div className="stage-chord" key={curIdx}>{name(cur)}</div>
          <div className="stage-numeral">{numerals[curIdx] ?? chordToNumeral(tonic, cur)}</div>
        </div>
        <div className={`stage-next ${flash ? 'flash' : ''}`}>
          <div className="stage-label">next</div>
          <div className="stage-next-chord">{name(next)}</div>
          <div className="stage-numeral">{numerals[nextIdx]}</div>
        </div>
      </div>

      <div className="stage-beats" aria-label="beat">
        <div className="stage-dots">
          {[0, 1, 2, 3].map((b) => (
            <span key={b} className={`dot ${player.playing && player.beat === b ? 'lit' : ''} ${b === 0 ? 'down' : ''}`} />
          ))}
        </div>
        {barsPer > 1 && (
          <div className="stage-bars">
            {Array.from({ length: barsPer }, (_, b) => (
              <span key={b} className={`bar ${player.playing && player.barInChord === b ? 'lit' : ''}`}>bar {b + 1}</span>
            ))}
          </div>
        )}
      </div>

      <div className="stage-chips">
        {chords.map((c, i) => (
          <button
            key={i}
            className={`chip ${i === curIdx ? 'current' : ''} ${i === nextIdx && n > 1 ? 'upnext' : ''}`}
            onClick={blurAfter(() => { if (!player.playing) { setSelected(i); setVoicingIdx(0); } })}
            disabled={player.playing}
          >
            {name(c)}
          </button>
        ))}
        <span className="stage-loop">↻</span>
      </div>

      <div className="stage-diagrams">
        <div className="stage-dg">
          <div className="stage-label">{name(cur)}</div>
          <Diagram chord={cur} name={name(cur)} width={220} voicingIdx={voicingIdx} />
        </div>
        <div className="stage-dg small">
          <div className="stage-label">next · {name(next)}</div>
          <Diagram chord={next} name={name(next)} width={170} voicingIdx={0} />
        </div>
        <button className="stage-cycle" onClick={blurAfter(() => setVoicingIdx((v) => v + 1))}>Next voicing</button>
      </div>

      <div className="stage-hint">Space play/stop · ← → tempo ∓5 · F fullscreen</div>
    </div>
  );
}
