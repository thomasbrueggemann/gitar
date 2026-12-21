// Synthesises a loud rock-band mix for testing/demo: distorted guitar chords, bass, drums.
// Deterministic (seeded PRNG), mono, hard-clipped to [-1, 1] like an overloaded phone mic.

export interface SynthChord {
  /** Chord tones as pitch classes, root first, e.g. [2, 6, 9] for D. Power chord: [2, 9]. */
  tones: number[];
  /** Bass pitch class (usually the root). */
  bass: number;
  /** Length in beats. */
  beats: number;
}

export interface SynthOptions {
  chords: SynthChord[];
  bpm: number;
  sampleRate: number;
  /** How many times to repeat the chord list. Default 1. */
  repeats?: number;
  drums?: boolean; // default true
  /** Guitar distortion amount 0-1 (0 = clean). Default 0.7. */
  distortion?: number;
  /** Overall loudness; > 1 drives the output into hard clipping like an overloaded phone mic. Default 1. */
  gain?: number;
  /** Added broadband noise level (room noise), 0-1. Default 0.05. */
  noise?: number;
  /** Seed for deterministic output. */
  seed?: number;
  /** Global tuning offset in cents (bands are rarely exactly A=440). Default 0. */
  tuningCents?: number;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;
let tuneRatio = 1;
const midiHz = (m: number) => tuneRatio * 440 * Math.pow(2, (m - 69) / 12);

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TABLE = 4096;
const tableCache = new Map<number, Float32Array>();
/** One period of a sawtooth-like wave with `nh` harmonics. */
function sawTable(nh: number): Float32Array {
  let t = tableCache.get(nh);
  if (t) return t;
  t = new Float32Array(TABLE + 1);
  for (let k = 1; k <= nh; k++) {
    const a = 1 / k;
    for (let i = 0; i < TABLE; i++) t[i] += a * Math.sin((2 * Math.PI * k * i) / TABLE);
  }
  let peak = 0;
  for (let i = 0; i < TABLE; i++) peak = Math.max(peak, Math.abs(t[i]));
  for (let i = 0; i < TABLE; i++) t[i] /= peak;
  t[TABLE] = t[0];
  tableCache.set(nh, t);
  return t;
}

/** Guitar voicing as MIDI notes: root low (E2-ish), fifth, octave, third on top. */
function guitarVoicing(tones: number[]): number[] {
  const root = tones[0];
  const low = 40 + mod12(root - 40);
  const iv = Array.from(new Set(tones.map((t) => mod12(t - root))));
  const offs = new Set<number>([0, 12]);
  const hasFifth = iv.includes(7);
  if (hasFifth) { offs.add(7); offs.add(19); }
  for (const i of iv) {
    if (i === 0 || i === 7) continue;
    offs.add(i >= 9 ? i : 12 + i); // sevenths stay low, thirds/seconds/fourths go above the octave
    if (i >= 9) offs.add(i);
  }
  return [...offs].sort((a, b) => a - b).map((o) => low + o);
}

/** Returns mono samples in [-1, 1]. */
export function synthesizeBand(opts: SynthOptions): Float32Array {
  const sr = opts.sampleRate;
  const repeats = opts.repeats ?? 1;
  const drums = opts.drums ?? true;
  const dist = opts.distortion ?? 0.7;
  const gain = opts.gain ?? 1;
  const noise = opts.noise ?? 0.05;
  const rnd = mulberry32(opts.seed ?? 1);
  tuneRatio = Math.pow(2, (opts.tuningCents ?? 0) / 1200);
  const beatSamples = (60 / opts.bpm) * sr;
  const slot = beatSamples / 2; // 8th note
  const totalBeats = opts.chords.reduce((s, c) => s + c.beats, 0) * repeats;
  const N = Math.max(1, Math.round(totalBeats * beatSamples));

  const guitar = new Float32Array(N);
  const bass = new Float32Array(N);
  const drum = new Float32Array(N);

  // ---- chords: guitar + bass ----
  let beatPos = 0;
  for (let rep = 0; rep < repeats; rep++) {
    for (const ch of opts.chords) {
      const s0 = Math.round(beatPos * beatSamples);
      const s1 = Math.min(N, Math.round((beatPos + ch.beats) * beatSamples));
      beatPos += ch.beats;

      // guitar
      const notes = guitarVoicing(ch.tones);
      const nNotes = notes.length;
      for (let j = 0; j < nNotes; j++) {
        const f = midiHz(notes[j]) * Math.pow(2, ((rnd() - 0.5) * 8) / 1200); // +-4 cents
        const nh = Math.max(3, Math.min(16, Math.floor((0.45 * sr) / f)));
        const tab = sawTable(nh);
        const inc = (f / sr) * TABLE;
        let ph = rnd() * TABLE;
        const amp = (j === 0 ? 1 : 0.85) * (0.7 + 0.3 * rnd());
        const strumDelay = j * 0.005 * sr;
        for (let i = s0; i < s1; i++) {
          let t = (i - s0) % slot - strumDelay;
          if (t < 0) t += slot;
          const env = Math.max(0.35, Math.exp(-t / (0.3 * sr))) * Math.min(1, t / (0.003 * sr));
          const p = ph | 0;
          const fr = ph - p;
          const v = tab[p] * (1 - fr) + tab[p + 1] * fr;
          ph += inc;
          if (ph >= TABLE) ph -= TABLE;
          guitar[i] += v * amp * env;
        }
      }

      // bass
      const bm = 28 + mod12(ch.bass - 28); // 41-77 Hz... up to 110 Hz at pc A
      const bf = midiHz(bm);
      const H = [1, 0.55, 0.35, 0.2];
      for (let i = s0; i < s1; i++) {
        const t = (i - s0) % slot;
        const env = Math.exp(-t / (0.22 * sr)) * Math.min(1, t / (0.004 * sr));
        let v = 0;
        for (let k = 0; k < H.length; k++) v += H[k] * Math.sin((2 * Math.PI * bf * (k + 1) * i) / sr);
        bass[i] += v * 0.6 * (0.25 + 0.75 * env);
      }
    }
  }

  // ---- drums ----
  if (drums) {
    const nBeats = Math.round(totalBeats);
    const addEvent = (start: number, len: number, fn: (t: number, k: number) => number) => {
      const n = Math.min(len, N - start);
      for (let k = 0; k < n; k++) drum[start + k] += fn(k / sr, k);
    };
    for (let b = 0; b < nBeats; b++) {
      const bs = Math.round(b * beatSamples);
      const inBar = b % 4;
      if (inBar === 0 || inBar === 2) {
        let ph = 0;
        addEvent(bs, Math.round(0.3 * sr), (t) => {
          const f = 50 + 100 * Math.exp(-t / 0.025);
          ph += (2 * Math.PI * f) / sr;
          return 1.0 * Math.sin(ph) * Math.exp(-t / 0.09) + 0.5 * (rnd() * 2 - 1) * Math.exp(-t / 0.002);
        });
      } else {
        addEvent(bs, Math.round(0.3 * sr), (t) =>
          0.7 * (rnd() * 2 - 1) * Math.exp(-t / 0.07) + 0.5 * Math.sin(2 * Math.PI * 200 * t) * Math.exp(-t / 0.05));
      }
      for (const off of [0, 0.5]) {
        const hs = Math.round((b + off) * beatSamples);
        let prev = 0;
        addEvent(hs, Math.round(0.1 * sr), (t) => {
          const x = rnd() * 2 - 1;
          const y = x - prev; // crude high-pass
          prev = x;
          return 0.3 * y * Math.exp(-t / 0.025) * (off ? 0.8 : 1);
        });
      }
    }
  }

  // ---- amp distortion on guitar (tanh makes intermodulation like a real amp) ----
  const drive = 1 + 6 * dist;
  const norm = 1 / Math.tanh(drive * 0.5);
  let gmax = 1e-9;
  for (let i = 0; i < N; i++) gmax = Math.max(gmax, Math.abs(guitar[i]));
  const pre = 1 / gmax; // scale to +-1 before the amp
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const g = 0.6 * Math.tanh(drive * 0.5 * guitar[i] * pre * 1.6) * norm * 0.6;
    const n = noise * (rnd() * 2 - 1);
    const v = gain * (g + 0.45 * bass[i] + 0.7 * drum[i] + n);
    out[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }
  return out;
}
