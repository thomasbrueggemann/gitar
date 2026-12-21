import { useEffect, useRef, useState } from 'react';
import { useListener } from '../audio/listener';
import type { TrackedChord } from '../audio/types';
import { FEELS, feelById, type FeelId } from '../lib/harmony';
import { updateSession } from '../lib/session';
import { NOTE_NAMES_SHARP, chordTones, noteName } from '../lib/theory';
import { getVoicings } from '../lib/voicings';
import { ChordDiagram } from '../components/ChordDiagram';
import './Listen.css';

const FEEL_CHOICES = FEELS.filter((f) => f.id !== 'blues');

function diagramFor(c: TrackedChord) {
  const vs = getVoicings(c.chord);
  return (c.power ? vs.find((v) => /power/i.test(v.name)) : undefined) ?? vs[0];
}

function tip(c: TrackedChord | null): string {
  if (!c) return 'Play the root on beat 1, then try the 3rd.';
  const tones = chordTones(c.chord);
  const root = noteName(tones[0]);
  if (c.power) return `Play the root (${root}) on beat 1. Power chord: root and 5th only, so you can add the 3rd yourself.`;
  return `Play the root (${root}) on beat 1, then try the 3rd (${noteName(tones[1])}).`;
}

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const get = () => navigator.wakeLock.request('screen').then((l) => { if (cancelled) l.release(); else lock = l; }).catch(() => {});
    get();
    const vis = () => { if (document.visibilityState === 'visible' && !lock?.released) return; if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', vis);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
  }, [active]);
}

export function Listen() {
  const L = useListener();
  const { status, error, analyzer: a, tracker: t } = L;
  const [sens, setSens] = useState(0.5);
  const [lockTonic, setLockTonic] = useState(2);
  const [lockFeel, setLockFeel] = useState<FeelId>('ionian');
  const [locked, setLocked] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const on = status === 'listening';
  useWakeLock(on);

  const key = t.key;
  const feel = key ? feelById(key.feel) : null;
  const loop = t.loop;
  const cur = t.current;
  const heard = a.level > 0.02;

  const applyLock = (tonic: number, feelId: FeelId) => {
    setLockTonic(tonic); setLockFeel(feelId); setLocked(true);
    L.lockKey({ tonic, feel: feelId, confidence: 1 });
  };
  const auto = () => { setLocked(false); L.lockKey(null); };

  const send = () => {
    if (!loop || !key) return;
    updateSession({ tonic: key.tonic, feel: key.feel, numerals: loop.chords.map((c) => c.numeral) });
    setSent('Sent to Jam finder. Open that tab to build on it.');
  };

  const curTones = new Set(cur ? chordTones(cur.chord) : []);
  const bass = a.current.bass;

  return (
    <div className="listen">
      <section className="ls-controls">
        {on || status === 'starting' ? (
          <button className="ls-start stop" onClick={L.stop}>{status === 'starting' ? 'Starting…' : 'Stop'}</button>
        ) : (
          <button className="ls-start" onClick={() => { setSent(null); L.start({ source: 'mic' }); }}>Start listening</button>
        )}
        <div className="ls-secondary">
          <button className="btn" disabled={status === 'starting'} onClick={() => { setSent(null); L.start({ source: 'demo' }); }}>Try demo</button>
          <button className="btn" disabled={status === 'starting'} onClick={() => fileRef.current?.click()}>Analyze a recording</button>
          <input ref={fileRef} type="file" accept="audio/*" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) { setSent(null); L.start({ source: 'file', file: f }); }
            e.target.value = '';
          }} />
        </div>
        {error && <p className="ls-error" role="alert">{error}</p>}
        <div className="ls-meter" aria-label="Input level">
          <div className={a.clipping ? 'ls-meter-fill clip' : 'ls-meter-fill'} style={{ width: `${Math.min(100, a.level * 100 * 2)}%` }} />
        </div>
        {a.clipping && <p className="ls-warn">Too loud — lower sensitivity or move the phone away from the amps.</p>}
        <label className="ls-sens">
          <span>Sensitivity {sens.toFixed(2)}</span>
          <input type="range" min={0.1} max={2} step={0.05} value={sens} onChange={(e) => { const v = +e.target.value; setSens(v); L.setSensitivity(v); }} />
        </label>
      </section>

      <section className="ls-key">
        <div className="ls-keyline">
          {key && feel ? (
            <>Key: <b>{NOTE_NAMES_SHARP[key.tonic]}</b> · {feel.name} · {feel.mode}{' '}
              <span className="muted">{locked ? 'locked' : `${Math.round(key.confidence * 100)}%`}</span></>
          ) : <span className="muted">Key: listening for it…</span>}
        </div>
        <div className="ls-lock">
          <select aria-label="Key note" value={lockTonic} onChange={(e) => applyLock(+e.target.value, lockFeel)}>
            {NOTE_NAMES_SHARP.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
          <select aria-label="Key feel" value={lockFeel} onChange={(e) => applyLock(lockTonic, e.target.value as FeelId)}>
            {FEEL_CHOICES.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button className={locked ? 'btn active' : 'btn'} onClick={() => applyLock(lockTonic, lockFeel)}>Lock key</button>
          <button className={!locked ? 'btn active' : 'btn'} onClick={auto}>Auto</button>
        </div>
      </section>

      <section className="ls-now">
        <div className="ls-label">NOW</div>
        {cur ? (
          <div className="ls-nowchord" style={{ opacity: 0.45 + 0.55 * Math.max(a.current.confidence, 0.2) }}>
            <span className="ls-name">{cur.name}</span>
            {cur.power && <span className="ls-badge">5</span>}
            <span className="ls-numeral">{cur.numeral}</span>
            {bass != null && <div className="ls-bass">bass: {noteName(bass)}</div>}
            <div className="ls-conf"><div style={{ width: `${Math.round(a.current.confidence * 100)}%` }} /></div>
          </div>
        ) : (
          <div className="ls-empty">{on ? (heard ? 'Hearing something…' : 'Listening… play something') : 'Press Start listening, or try the demo.'}</div>
        )}
      </section>

      <section className="ls-next">
        <div className="ls-label">NEXT</div>
        {t.next ? <span className="ls-nextchord">{t.next.name} <small>{t.next.numeral}</small></span> : <span className="muted">—</span>}
      </section>

      <section className="ls-loop">
        <div className="ls-label">
          THE LOOP {loop && <span className={loop.confidence > 0.7 ? 'ls-locked' : 'muted'}>{loop.confidence > 0.7 ? 'Loop locked' : 'forming'} · {loop.repeats}x</span>}
        </div>
        {loop ? (
          <div className="ls-chips big">
            {loop.chords.map((c, i) => (
              <div key={i} className={i === loop.position ? 'ls-chip on' : 'ls-chip'}>
                <b>{c.name}{c.power ? '5' : ''}</b><small>{c.numeral}</small>
              </div>
            ))}
          </div>
        ) : t.history.length ? (
          <div className="ls-chips">
            {t.history.map((c, i) => <div key={i} className="ls-chip small"><b>{c.name}</b><small>{c.numeral}</small></div>)}
          </div>
        ) : <div className="ls-empty small">No loop yet. It shows up after the band repeats a few chords.</div>}
        {loop && key && (
          <div className="ls-send">
            <button className="btn" onClick={send}>Send loop to Jam finder</button>
            {sent && <span className="muted">{sent}</span>}
          </div>
        )}
      </section>

      <section className="ls-join">
        <div className="ls-label">JOIN IN</div>
        {cur ? (
          <div className="ls-diagrams">
            {(() => { const v = diagramFor(cur); return v && <ChordDiagram voicing={v} width={140} label={`${cur.name} now`} root={cur.chord.root} />; })()}
            {t.next && (() => { const v = diagramFor(t.next); return v && <ChordDiagram voicing={v} width={140} label={`${t.next.name} next`} root={t.next.chord.root} />; })()}
          </div>
        ) : <div className="ls-empty small">Chord shapes appear when a chord is heard.</div>}
        {feel && key && <p className="ls-scale">Lead: <b>{NOTE_NAMES_SHARP[key.tonic]}</b> {feel.soloScale}</p>}
        <p className="ls-tip">{tip(cur)}</p>
      </section>

      <section className="ls-chroma" aria-label="Pitch classes">
        {a.chroma.map((v, i) => (
          <div key={i} className={curTones.has(i) ? 'ls-bar tone' : 'ls-bar'}>
            <div className="ls-bar-fill" style={{ height: `${Math.round(Math.min(1, v) * 100)}%` }} />
            <span>{NOTE_NAMES_SHARP[i]}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
