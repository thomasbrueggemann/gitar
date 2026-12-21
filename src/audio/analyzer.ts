// Real-time chord / key analyzer. Pure TypeScript; feed it mono samples of any length.
//
// Pipeline: low-pass + decimate to ~12 kHz -> 4096-pt Hann FFT every 512 samples ->
// log magnitude -> median over time (drums removed) -> whitening -> harmonic salience ->
// pitched + bass chroma -> template chord scoring -> stable chord decision -> segments, key.
//
// Note on `minChordDuration`: it sets how much evidence a chord change needs (see dsp/decide.ts),
// so it is a typical delay, not a hard minimum. The spectral front end adds ~0.3 s of its own.

import type { Analyzer, AnalyzerOptions, AnalyzerState, ChordEstimate, ChordSegment } from './types';
import type { Chord } from '../lib/theory';
import { Decimator } from './dsp/decimate';
import { FrameAnalyzer } from './dsp/spectrum';
import { NQ, QUALS, chordIndex, scoreChords, type Qual } from './dsp/chords';
import { ChordDecider } from './dsp/decide';
import { KeyTracker } from './dsp/key';

const FRAME = 4096;
const HOP = 512;
const LAG = 0.3; // seconds of analysis latency compensated when stamping segment starts
const SILENCE_RMS = 0.004;
const MAX_SEGMENTS = 64;
const NULL_HOLD = 1.0;
const EVIDENCE = 0.2; // score lead a change must hold for minChordDuration

const norm1 = (a: ArrayLike<number>): number[] => {
  let m = 0;
  for (let i = 0; i < 12; i++) m = Math.max(m, a[i]);
  const o = new Array<number>(12).fill(0);
  if (m > 1e-9) for (let i = 0; i < 12; i++) o[i] = a[i] / m;
  return o;
};

interface Decision { root: number; qual: Qual; power: boolean }
const decodeIdx = (idx: number): Decision => {
  const root = Math.floor(idx / NQ);
  const q = QUALS[idx % NQ];
  return { root, qual: q, power: q === 'power' };
};
const toChord = (d: Decision): Chord => ({ root: d.root, quality: d.qual === 'power' ? 'maj' : d.qual });
const chordTonesOf = (d: Decision): number[] => {
  const iv: Record<Qual, number[]> = {
    maj: [0, 4, 7], min: [0, 3, 7], dom7: [0, 4, 7, 10], min7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], power: [0, 7],
  };
  return iv[d.qual].map((i) => (d.root + i) % 12);
};

export function createAnalyzer(opts: AnalyzerOptions): Analyzer {
  const sr = opts.sampleRate;
  const minDur = opts.minChordDuration ?? 0.4;
  const factor = Math.max(1, Math.round(sr / 12000));
  const fs = sr / factor;
  const dt = HOP / fs;

  const dec = new Decimator(factor);
  const front = new FrameAnalyzer(fs, FRAME, 9);
  const keyTracker = new KeyTracker();
  const ring = new Float32Array(FRAME);
  const frameBuf = new Float32Array(FRAME);
  const scores = new Float64Array(12 * NQ);
  const decider = new ChordDecider(minDur * EVIDENCE);

  const clipLen = Math.max(1, Math.round(sr * 0.5));
  const clipRing = new Uint8Array(clipLen);

  // mutable state
  let samplesIn = 0;
  let wpos = 0, filled = 0, sinceFrame = 0, decCount = 0;
  let accSq = 0, accN = 0;
  let level = 0;
  let clipPos = 0, clipCount = 0;
  let pitchedSm = new Float64Array(12);
  let bassSm = new Float64Array(12);
  let dispChroma: number[] = new Array(12).fill(0);
  let dispBass: number[] = new Array(12).fill(0);
  let cur: { idx: number; since: number } | null = null;
  let curConf = 0;
  let curBass: number | null = null;
  let nullTime = 0;
  let segments: ChordSegment[] = [];
  let segBassCount = new Float64Array(12);
  let sawStart = true; // next chord is a phrase start (first one / after silence)
  let confSum = 0, confN = 0;

  const bassPc = (): { pc: number | null; strength: number } => {
    let m = 0, mi = -1, sum = 0;
    for (let i = 0; i < 12; i++) { sum += bassSm[i]; if (bassSm[i] > m) { m = bassSm[i]; mi = i; } }
    if (mi < 0 || m < 0.6 || sum <= 0) return { pc: null, strength: 0 };
    return { pc: mi, strength: Math.min(1, (m / sum) * 1.5) };
  };

  const closeCurrent = (endTime: number) => {
    const last = segments[segments.length - 1];
    if (last) last.end = Math.max(last.start, endTime);
  };

  const commit = (idx: number, now: number, startTime: number, conf: number) => {
    const d = decodeIdx(idx);
    const chord = toChord(d);
    const last = segments[segments.length - 1];
    const start = Math.max(0, startTime - LAG);
    if (last && last.chord.root === chord.root && last.chord.quality === chord.quality && last.power === d.power && start - last.end < 3 && cur === null) {
      // same chord resumed after a short gap: merge
      last.end = now;
    } else {
      if (last) last.end = Math.max(last.start, Math.min(start, now));
      segments.push({ chord, power: d.power, bass: curBass, start: Math.max(start, last ? last.start : 0), end: now, confidence: conf });
      if (segments.length > MAX_SEGMENTS) segments = segments.slice(-MAX_SEGMENTS);
    }
    segBassCount = new Float64Array(12);
    confSum = conf; confN = 1;
    cur = { idx, since: now };
    if (sawStart) { keyTracker.markStart(d.root, 1); sawStart = false; }
  };

  const onFrame = (now: number) => {
    // level / clipping bookkeeping
    const rms = accN > 0 ? Math.sqrt(accSq / accN) : 0;
    accSq = 0; accN = 0;
    level = level * 0.6 + rms * 0.4;
    const voiced = rms > SILENCE_RMS;

    for (let i = 0; i < FRAME; i++) frameBuf[i] = ring[(wpos + i) % FRAME];
    const res = front.analyze(frameBuf);
    if (!res) return;

    for (let i = 0; i < 12; i++) {
      const p = voiced ? res.pitched[i] : 0;
      const b = voiced ? res.bass[i] : 0;
      pitchedSm[i] = 0.5 * pitchedSm[i] + 0.5 * p;
      bassSm[i] = 0.6 * bassSm[i] + 0.4 * b;
    }
    dispChroma = norm1(pitchedSm);
    dispBass = norm1(bassSm);

    let pMax = 0;
    for (let i = 0; i < 12; i++) pMax = Math.max(pMax, pitchedSm[i]);
    const hasChord = voiced && pMax > 0.8;

    const bass = bassPc();
    curBass = bass.pc;

    if (!hasChord) {
      nullTime += dt;
      if (nullTime >= NULL_HOLD && cur) {
        closeCurrent(now - nullTime);
        cur = null;
        decider.reset();
        sawStart = true;
      }
      return;
    }
    nullTime = 0;

    // combine pitched chroma with a little bass chroma (bass is the most reliable root cue)
    const bN = norm1(bassSm);
    const c = dispChroma.map((v, i) => v + 0.35 * bN[i]);
    const cn = norm1(c);
    scoreChords(cn, bass.pc, bass.strength, scores);
    const { chord: stable, event } = decider.step(scores, cn, now, dt);
    const idx = chordIndex(stable.root, QUALS.indexOf(stable.qual));
    const conf = Math.max(0, Math.min(1, (scores[idx] - 0.6) / 0.4));
    if (!cur || event === 'new') {
      commit(idx, now, stable.since, conf);
      curConf = conf;
    } else {
      if (event === 'refined') {
        cur = { ...cur, idx };
        const seg = segments[segments.length - 1];
        const d = decodeIdx(idx);
        if (seg) { seg.chord = toChord(d); seg.power = d.power; }
      }
      curConf = 0.8 * curConf + 0.2 * conf;
      confSum += conf; confN++;
    }

    if (cur) {
      if (bass.pc !== null) segBassCount[bass.pc] += 1;
      const seg = segments[segments.length - 1];
      if (seg) {
        let bi = -1, bv = 0;
        for (let i = 0; i < 12; i++) if (segBassCount[i] > bv) { bv = segBassCount[i]; bi = i; }
        seg.bass = bi >= 0 ? bi : null;
        seg.end = now;
        seg.confidence = confN > 0 ? confSum / confN : conf;
      }
      const d = decodeIdx(cur.idx);
      keyTracker.update(dt, pitchedSm, bassSm, { root: d.root, tones: chordTonesOf(d) });
    } else {
      keyTracker.update(dt, pitchedSm, bassSm, null);
    }
  };

  const onDecimated = (y: number) => {
    ring[wpos] = y;
    wpos = (wpos + 1) % FRAME;
    decCount++;
    if (filled < FRAME) filled++;
    if (++sinceFrame >= HOP && filled >= FRAME) {
      sinceFrame = 0;
      onFrame((decCount * factor) / sr);
    }
  };

  // Level is accumulated per block and read per frame, so blocks must not span several hops.
  const process = (samples: Float32Array) => {
    const max = HOP * factor;
    for (let i = 0; i < samples.length; i += max) processBlock(samples.subarray(i, i + max));
  };

  const processBlock = (samples: Float32Array) => {
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      accSq += x * x; accN++;
      const clipped = x >= 0.99 || x <= -0.99 ? 1 : 0;
      clipCount += clipped - clipRing[clipPos];
      clipRing[clipPos] = clipped;
      if (++clipPos >= clipLen) clipPos = 0;
    }
    samplesIn += samples.length;
    dec.process(samples, onDecimated);
  };

  const getState = (): AnalyzerState => {
    const time = samplesIn / sr;
    const segs = segments.map((s) => ({ ...s, chord: { ...s.chord } }));
    if (cur && segs.length) segs[segs.length - 1].end = time;
    let current: ChordEstimate = { chord: null, power: false, confidence: 0, bass: curBass };
    if (cur) {
      const d = decodeIdx(cur.idx);
      current = { chord: toChord(d), power: d.power, confidence: curConf, bass: curBass };
    }
    return {
      time,
      level: Math.min(1, level),
      clipping: samplesIn > 0 && clipCount > 0.01 * Math.min(clipLen, samplesIn),
      chroma: dispChroma.slice(),
      bassChroma: dispBass.slice(),
      current,
      segments: segs,
      key: keyTracker.estimate(),
    };
  };

  const reset = () => {
    dec.reset(); front.reset(); keyTracker.reset(); decider.reset();
    ring.fill(0); clipRing.fill(0);
    samplesIn = 0; wpos = 0; filled = 0; sinceFrame = 0; decCount = 0; accSq = 0; accN = 0; level = 0;
    clipPos = 0; clipCount = 0;
    pitchedSm = new Float64Array(12); bassSm = new Float64Array(12);
    dispChroma = new Array(12).fill(0); dispBass = new Array(12).fill(0);
    cur = null; curConf = 0; curBass = null; nullTime = 0;
    segments = []; segBassCount = new Float64Array(12); sawStart = true; confSum = 0; confN = 0;
  };

  return { process, getState, reset };
}
