// Per-frame spectral front end:
//   Hann FFT -> log-magnitude -> median over recent frames (drums are short, broadband
//   transients; sustained tones survive) -> subtract local mean (whitening) -> peak picking
//   -> harmonic-aware note salience -> pitched chroma + bass chroma.

import { FFT } from './fft';

export interface FrameResult {
  /** Pitched chroma (guitar / keys range), unnormalised. */
  pitched: Float64Array;
  /** Bass chroma (~40-250 Hz), unnormalised. */
  bass: Float64Array;
}

const C_COMPRESS = 200;
const WHITEN_HALF = 24;
const HARM_W = [1, 0.75, 0.55, 0.4, 0.3, 0.2];
const BASS_W = [1, 0.8, 0.55, 0.35];
const P_LO = 40; // E2
const P_HI = 81;
const B_LO = 28; // E1
const B_HI = 52;

const midiOf = (f: number) => 69 + 12 * Math.log2(f / 440);

export class FrameAnalyzer {
  readonly N: number;
  readonly fs: number;
  readonly binHz: number;
  private fft: FFT;
  private win: Float64Array;
  private re: Float64Array;
  private im: Float64Array;
  private kLo: number;
  private kHi: number;
  private nb: number;
  private histLen: number;
  private hist: Float32Array[];
  private histPos = 0;
  private histCount = 0;
  private H: Float32Array;
  private W: Float32Array;
  private prefix: Float64Array;
  private vals: Float32Array;
  private salP = new Float64Array(P_HI + 1);
  private salB = new Float64Array(B_HI + 1);
  // Tuning reference: leaky circular mean of peak deviations from equal temperament,
  // so a band tuned e.g. 40 cents flat still lands on the right notes.
  private tuneC = 0;
  private tuneS = 0;
  /** Current tuning offset estimate in semitones (-0.5..0.5). */
  tuning = 0;

  constructor(fs: number, N = 4096, histLen = 9) {
    this.fs = fs;
    this.N = N;
    this.binHz = fs / N;
    this.fft = new FFT(N);
    this.win = new Float64Array(N);
    for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    this.re = new Float64Array(N);
    this.im = new Float64Array(N);
    this.kLo = Math.floor(35 / this.binHz);
    this.kHi = Math.ceil(Math.min(2200, fs * 0.45) / this.binHz);
    this.nb = this.kHi - this.kLo + 1;
    this.histLen = histLen;
    this.hist = Array.from({ length: histLen }, () => new Float32Array(this.nb));
    this.H = new Float32Array(this.nb);
    this.W = new Float32Array(this.nb);
    this.prefix = new Float64Array(this.nb + 1);
    this.vals = new Float32Array(histLen);
  }

  reset(): void {
    this.histPos = 0;
    this.histCount = 0;
    for (const h of this.hist) h.fill(0);
    this.tuneC = this.tuneS = this.tuning = 0;
  }

  /** Needs `N` time-domain samples (oldest first). Returns null while the history is filling. */
  analyze(x: Float32Array, minHist = 5): FrameResult | null {
    const { N, re, im, win, kLo, nb } = this;
    for (let i = 0; i < N; i++) { re[i] = x[i] * win[i]; im[i] = 0; }
    this.fft.transform(re, im);
    const slot = this.hist[this.histPos];
    const scale = 4 / N;
    for (let j = 0; j < nb; j++) {
      const k = kLo + j;
      slot[j] = Math.log(1 + C_COMPRESS * scale * Math.sqrt(re[k] * re[k] + im[k] * im[k]));
    }
    this.histPos = (this.histPos + 1) % this.histLen;
    if (this.histCount < this.histLen) this.histCount++;
    if (this.histCount < minHist) return null;

    // median over time (harmonic part)
    const cnt = this.histCount;
    const mid = cnt >> 1;
    const vals = this.vals;
    const H = this.H;
    for (let j = 0; j < nb; j++) {
      for (let f = 0; f < cnt; f++) {
        const v = this.hist[f][j];
        let p = f - 1;
        while (p >= 0 && vals[p] > v) { vals[p + 1] = vals[p]; p--; }
        vals[p + 1] = v;
      }
      H[j] = vals[mid];
    }

    // whitening: subtract local mean
    const prefix = this.prefix;
    for (let j = 0; j < nb; j++) prefix[j + 1] = prefix[j] + H[j];
    const W = this.W;
    for (let j = 0; j < nb; j++) {
      const a = Math.max(0, j - WHITEN_HALF);
      const b = Math.min(nb - 1, j + WHITEN_HALF);
      const mean = (prefix[b + 1] - prefix[a]) / (b - a + 1);
      const w = H[j] - mean;
      W[j] = w > 0 ? w : 0;
    }

    // peaks -> salience
    const salP = this.salP;
    const salB = this.salB;
    salP.fill(0);
    salB.fill(0);
    const binHz = this.binHz;
    const tuning = this.tuning;
    let fc = 0, fsn = 0;
    for (let j = 1; j < nb - 1; j++) {
      const b = W[j];
      if (b < 0.25 || b < W[j - 1] || b < W[j + 1]) continue;
      const a0 = H[j - 1], b0 = H[j], c0 = H[j + 1];
      const den = a0 - 2 * b0 + c0;
      const d = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a0 - c0)) / den)) : 0;
      const f = (kLo + j + d) * binHz;
      const raw = midiOf(f);
      // Strong peaks vote for the tuning offset (phase on the semitone circle).
      const ph = 2 * Math.PI * (raw - Math.round(raw));
      fc += b * b * Math.cos(ph);
      fsn += b * b * Math.sin(ph);
      const m = raw - tuning;
      for (let h = 1; h <= HARM_W.length; h++) {
        const nf = m - 12 * Math.log2(h);
        const n = Math.round(nf);
        const cents = (nf - n) * 100;
        const g = Math.exp(-(cents * cents) / (2 * 30 * 30));
        if (n >= P_LO && n <= P_HI) salP[n] += HARM_W[h - 1] * b * g;
        if (h <= BASS_W.length && n >= B_LO && n <= B_HI) salB[n] += BASS_W[h - 1] * b * g;
      }
    }

    // ~4 s time constant at a ~43 ms hop.
    this.tuneC = 0.99 * this.tuneC + fc;
    this.tuneS = 0.99 * this.tuneS + fsn;
    if (Math.hypot(this.tuneC, this.tuneS) > 1) this.tuning = Math.atan2(this.tuneS, this.tuneC) / (2 * Math.PI);

    const pitched = new Float64Array(12);
    const bass = new Float64Array(12);
    for (let n = P_LO; n <= P_HI; n++) {
      // ghost suppression: a note 19 semitones above a strong note is mostly its 3rd harmonic
      const ghost = n - 19 >= P_LO ? 0.45 * salP[n - 19] : 0;
      const s = salP[n] - ghost;
      if (s > 0) pitched[n % 12] += s;
    }
    for (let n = B_LO; n <= B_HI; n++) bass[n % 12] += salB[n];
    return { pitched, bass };
  }
}
