import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Fretboard, type FretMarker } from '../components/Fretboard';
import { midiAt, midiToName, mod12, noteName, positionsOf } from '../lib/theory';
import { usePitch } from '../lib/pitch';
import { addTime, emptyStats, heatColor, loadStats, pickTarget, saveStats, type DrillStats } from './drill/stats';
import './NoteDrill.css';

const MAX_FRET = 12;
type Mode = 'mic' | 'tap';
type Phase = 'idle' | 'running' | 'done';

interface Round {
  pc: number;
  mode: Mode;
  startedAt: number;
  lastFindAt: number;
  foundMidis: Set<number>;
  foundCells: Set<string>;
  wrong: number;
  finds: number;
}

const cellKey = (s: number, f: number) => `${s}-${f}`;

export function NoteDrill() {
  const [mode, setMode] = useState<Mode>('tap');
  const [duration, setDuration] = useState(60);
  const [phase, setPhase] = useState<Phase>('idle');
  const [target, setTarget] = useState<number | null>(null);
  const [stats, setStats] = useState<DrillStats>(() => loadStats());
  const [showHeat, setShowHeat] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [, force] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; found: number; total: number; pc: number } | null>(null);

  const roundRef = useRef<Round | null>(null);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const lastTarget = useRef<number | undefined>(undefined);
  const lastPlayedId = useRef(0);

  const running = phase === 'running';
  const { reading, played, error, listening } = usePitch(running && mode === 'mic');

  const positions = useMemo(
    () => (target === null ? [] : positionsOf(target, MAX_FRET)),
    [target],
  );
  const midiSet = useMemo(
    () => [...new Set(positions.map((p) => midiAt(p.string, p.fret)))].sort((a, b) => a - b),
    [positions],
  );
  const total = mode === 'mic' ? midiSet.length : positions.length;
  const round = roundRef.current;
  const foundCount = round ? (mode === 'mic' ? round.foundMidis.size : round.foundCells.size) : 0;
  const remaining = total - foundCount;
  const elapsed = round ? (now - round.startedAt) / 1000 : 0;
  const timeLeft = Math.max(0, duration - elapsed);

  const commit = useCallback((next: DrillStats) => {
    statsRef.current = next;
    setStats(next);
    saveStats(next);
  }, []);

  const endRound = useCallback(() => {
    const r = roundRef.current;
    if (!r) return;
    const totalUnits = r.mode === 'mic'
      ? new Set(positionsOf(r.pc, MAX_FRET).map((p) => midiAt(p.string, p.fret))).size
      : positionsOf(r.pc, MAX_FRET).length;
    const found = r.mode === 'mic' ? r.foundMidis.size : r.foundCells.size;
    const s = statsRef.current;
    const cur = s.pcs[r.pc] ?? { attempts: 0, found: 0, misses: 0, totalMs: 0, lastSeen: 0 };
    commit({
      ...s,
      pcs: { ...s.pcs, [r.pc]: { ...cur, misses: cur.misses + (totalUnits - found) + r.wrong, lastSeen: Date.now() } },
    });
    setResult({ score: Math.max(0, found * 10 - r.wrong * 3), found, total: totalUnits, pc: r.pc });
    roundRef.current = null;
    setPhase('done');
  }, [commit]);

  const startRound = useCallback(() => {
    const pc = pickTarget(statsRef.current, lastTarget.current);
    lastTarget.current = pc;
    const t = Date.now();
    roundRef.current = {
      pc, mode, startedAt: t, lastFindAt: t,
      foundMidis: new Set(), foundCells: new Set(), wrong: 0, finds: 0,
    };
    const s = statsRef.current;
    const cur = s.pcs[pc] ?? { attempts: 0, found: 0, misses: 0, totalMs: 0, lastSeen: 0 };
    commit({ ...s, pcs: { ...s.pcs, [pc]: { ...cur, attempts: cur.attempts + 1, lastSeen: t } } });
    setTarget(pc);
    setNow(t);
    setResult(null);
    setPhase('running');
  }, [mode, commit]);

  const recordFind = useCallback((r: Round, midi: number, cell?: string) => {
    const t = Date.now();
    const dt = t - r.lastFindAt;
    r.lastFindAt = t;
    r.finds++;
    const s = statsRef.current;
    const pcs = { ...s.pcs };
    const cur = pcs[r.pc] ?? { attempts: 1, found: 0, misses: 0, totalMs: 0, lastSeen: t };
    pcs[r.pc] = { ...cur, found: cur.found + 1, totalMs: cur.totalMs + dt, lastSeen: t };
    const cells = { ...s.cells };
    const pitches = { ...s.pitches };
    if (cell) addTime(cells, cell, dt);
    else addTime(pitches, midi, dt);
    commit({ pcs, cells, pitches });
  }, [commit]);

  // Timer.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const r = roundRef.current;
      const t = Date.now();
      setNow(t);
      if (r && (t - r.startedAt) / 1000 >= duration) endRound();
    }, 100);
    return () => clearInterval(id);
  }, [running, duration, endRound]);

  // Mic: a stable note arrived.
  useEffect(() => {
    const r = roundRef.current;
    if (!played || played.id === lastPlayedId.current || !r || r.mode !== 'mic' || phase !== 'running') return;
    lastPlayedId.current = played.id;
    if (mod12(played.midi) !== r.pc || r.foundMidis.has(played.midi)) return;
    if (!midiSet.includes(played.midi)) return;
    r.foundMidis.add(played.midi);
    recordFind(r, played.midi);
    force((n) => n + 1);
    if (r.foundMidis.size >= midiSet.length) endRound();
  }, [played, phase, midiSet, recordFind, endRound]);

  const onFretClick = (s: number, f: number) => {
    const r = roundRef.current;
    if (!r || phase !== 'running' || f > MAX_FRET) return;
    const key = cellKey(s, f);
    if (r.foundCells.has(key)) return;
    const midi = midiAt(s, f);
    if (mod12(midi) === r.pc) {
      r.foundCells.add(key);
      if (r.mode === 'mic') r.foundMidis.add(midi);
      recordFind(r, midi, key);
      force((n) => n + 1);
      if (r.foundCells.size >= positionsOf(r.pc, MAX_FRET).length) endRound();
    } else {
      r.wrong++;
      setFlash(key);
      setTimeout(() => setFlash((cur) => (cur === key ? null : cur)), 400);
      force((n) => n + 1);
    }
  };

  const stop = () => endRound();
  const reset = () => {
    if (window.confirm('Reset all drill statistics?')) commit(emptyStats());
  };

  const markers: FretMarker[] = [];
  if (round && target !== null) {
    for (const p of positions) {
      const isFound = mode === 'mic'
        ? round.foundMidis.has(midiAt(p.string, p.fret))
        : round.foundCells.has(cellKey(p.string, p.fret));
      if (isFound) markers.push({ string: p.string, fret: p.fret, label: noteName(target), color: 'var(--good)' });
    }
  }

  const tints: Record<string, string> = {};
  if (showHeat) {
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= MAX_FRET; f++) {
        const k = cellKey(s, f);
        const st = stats.cells[k] ?? stats.pitches[midiAt(s, f)];
        if (st) tints[k] = heatColor(st.avgMs);
      }
    }
  }
  if (flash) tints[flash] = 'rgba(240, 122, 106, 0.75)';

  const showMic = running && mode === 'mic';
  const cents = reading?.cents ?? 0;

  return (
    <div>
      <div className="panel">
        <div className="row">
          <button className={`btn ${mode === 'tap' ? 'active' : ''}`} onClick={() => setMode('tap')} disabled={running}>Tap mode</button>
          <button className={`btn ${mode === 'mic' ? 'active' : ''}`} onClick={() => setMode('mic')} disabled={running}>Mic mode</button>
          <label className="muted">
            Round{' '}
            <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} disabled={running}>
              {[30, 60, 90].map((d) => <option key={d} value={d}>{d}s</option>)}
            </select>
          </label>
          {running
            ? <button className="btn" onClick={stop}>Stop</button>
            : <button className="btn primary" onClick={startRound}>{mode === 'mic' ? 'Start (allow mic)' : 'Start'}</button>}
          <label className="muted">
            <input type="checkbox" checked={showHeat} onChange={(e) => setShowHeat(e.target.checked)} /> Show heatmap
          </label>
          <button className="btn" onClick={reset}>Reset stats</button>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Find every note within frets 0-{MAX_FRET}. Tip: use the octave shapes - two strings up, two frets right (three on the B string).
          {mode === 'mic' ? ' Play each pitch once; same-pitch spots on other strings light up together.' : ' Click each position on the neck.'}
        </p>
        {mode === 'mic' && error && <p className="nd-err">{error}</p>}
      </div>

      <div className="panel">
        {phase === 'idle' && <div className="muted">Press Start to get a target note.</div>}
        {target !== null && phase !== 'idle' && (
          <div className="row" style={{ gap: 28 }}>
            <div className="nd-stat">
              <span className="muted">Play every</span>
              <span className="big">{noteName(target)}</span>
            </div>
            <div className="nd-stat">
              <span className="muted">Remaining</span>
              <span className="big">{remaining}</span>
            </div>
            <div className="nd-stat">
              <span className="muted">Time</span>
              <span className="big">{running ? Math.ceil(timeLeft) : 0}s</span>
            </div>
            {showMic && (
              <div className="nd-stat" style={{ minWidth: 180 }}>
                <span className="muted">{listening ? 'Hearing' : 'Starting mic...'}</span>
                <span className="big" style={{ fontSize: 28 }}>{reading ? midiToName(reading.midi) : '-'}</span>
                <div className="nd-meter">
                  <div
                    className={`nd-needle ${reading && Math.abs(cents) < 10 ? 'ok' : ''}`}
                    style={{ left: `${50 + Math.max(-50, Math.min(50, cents))}%`, opacity: reading ? 1 : 0.2 }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        {phase === 'done' && result && (
          <p style={{ marginBottom: 0 }}>
            Round over: <strong>{noteName(result.pc)}</strong> - found {result.found}/{result.total}, score <strong>{result.score}</strong>.
          </p>
        )}
      </div>

      <Fretboard
        numFrets={MAX_FRET}
        markers={markers}
        cellTints={tints}
        onFretClick={mode === 'tap' ? onFretClick : undefined}
      />

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="muted" style={{ marginBottom: 8 }}>Per-note stats (avg time to find, attempts)</div>
        <div className="nd-pcs">
          {Array.from({ length: 12 }, (_, pc) => {
            const s = stats.pcs[pc];
            const avg = s && s.found > 0 ? s.totalMs / s.found : null;
            return (
              <div key={pc} className="nd-pc" style={avg !== null ? { background: heatColor(avg) } : undefined}>
                <div><strong>{noteName(pc)}</strong></div>
                <div className="muted">{avg !== null ? `${(avg / 1000).toFixed(1)}s` : '-'}</div>
                <div className="muted">{s?.attempts ?? 0}x</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
