// Long-window key / mode estimation from chroma, bass, and the recognised chord roots.

import { FEELS, type FeelId } from '../../lib/harmony';
import type { KeyEstimate } from '../types';

const MODE_IDS: FeelId[] = ['ionian', 'mixolydian', 'dorian', 'aeolian', 'lydian', 'phrygian'];
const PRIOR: Record<string, number> = { ionian: 0.05, aeolian: 0.05, mixolydian: 0.03, dorian: 0.03, lydian: 0, phrygian: 0 };
const MODES = MODE_IDS.map((id) => ({ id, scale: FEELS.find((f) => f.id === id)!.scale }));

const norm = (a: Float64Array): Float64Array => {
  let s = 0;
  for (let i = 0; i < 12; i++) s += a[i];
  const o = new Float64Array(12);
  if (s > 1e-9) for (let i = 0; i < 12; i++) o[i] = a[i] / s;
  return o;
};

export class KeyTracker {
  private tones = new Float64Array(12); // idealised chord tones, time weighted
  private chroma = new Float64Array(12); // measured pitched chroma
  private bass = new Float64Array(12);
  private roots = new Float64Array(12);
  private starts = new Float64Array(12);
  voiced = 0;
  private cached: KeyEstimate | null = null;

  reset(): void {
    for (const a of [this.tones, this.chroma, this.bass, this.roots, this.starts]) a.fill(0);
    this.voiced = 0;
    this.cached = null;
  }

  /** A chord that starts a phrase (first after silence): the tonic is likely. */
  markStart(root: number, weight = 1): void {
    this.starts[root] += weight;
  }

  update(dt: number, chroma: ArrayLike<number>, bassChroma: ArrayLike<number>, chord: { root: number; tones: number[] } | null): void {
    const d = Math.exp(-dt / 30);
    for (const a of [this.tones, this.chroma, this.bass, this.roots]) for (let i = 0; i < 12; i++) a[i] *= d;
    const d2 = Math.exp(-dt / 120);
    for (let i = 0; i < 12; i++) this.starts[i] *= d2;
    this.voiced += dt;
    let cs = 0, bs = 0;
    for (let i = 0; i < 12; i++) { cs += chroma[i]; bs += bassChroma[i]; }
    for (let i = 0; i < 12; i++) {
      if (cs > 0) this.chroma[i] += (dt * chroma[i]) / cs;
      if (bs > 0) this.bass[i] += (dt * bassChroma[i]) / bs;
    }
    if (chord) {
      this.roots[chord.root] += dt;
      for (const t of chord.tones) this.tones[t] += dt / chord.tones.length;
    }
    this.cached = null;
  }

  estimate(): KeyEstimate | null {
    if (this.voiced < 8) return null;
    if (this.cached) return this.cached;
    const nT = norm(this.tones);
    const nC = norm(this.chroma);
    const nB = norm(this.bass);
    const nR = norm(this.roots);
    const nS = norm(this.starts);
    const ev = new Float64Array(12);
    for (let i = 0; i < 12; i++) ev[i] = 0.6 * nR[i] + 0.4 * nB[i];

    let best = -1e9, second = -1e9, bt = 0, bm: FeelId = 'ionian';
    for (let t = 0; t < 12; t++) {
      for (const m of MODES) {
        const inScale = new Array<boolean>(12).fill(false);
        for (const s of m.scale) inScale[(t + s) % 12] = true;
        let fitT = 0, fitC = 0;
        for (let p = 0; p < 12; p++) {
          fitT += nT[p] * (inScale[p] ? 1 : -1.5);
          fitC += nC[p] * (inScale[p] ? 1 : -1.2);
        }
        const score = 0.9 * fitT + 0.25 * fitC + 1.2 * ev[t] + 0.3 * ev[(t + 7) % 12] + 0.8 * nS[t] + PRIOR[m.id];
        if (score > best) { second = best; best = score; bt = t; bm = m.id; }
        else if (score > second) second = score;
      }
    }
    const conf = Math.max(0, Math.min(1, 0.35 + 1.5 * (best - second))) * Math.min(1, this.voiced / 20);
    this.cached = { tonic: bt, feel: bm, confidence: conf };
    return this.cached;
  }
}
