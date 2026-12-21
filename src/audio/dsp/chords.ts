// Chord template matching on a 12-bin chroma.

export type Qual = 'maj' | 'min' | 'dom7' | 'min7' | 'maj7' | 'power';
export const QUALS: Qual[] = ['maj', 'min', 'dom7', 'min7', 'maj7', 'power'];
export const NQ = QUALS.length;

// weights by interval (semitones above root)
const TEMPLATES: Record<Qual, [number, number][]> = {
  maj: [[0, 1], [4, 0.75], [7, 0.85]],
  min: [[0, 1], [3, 0.75], [7, 0.85]],
  dom7: [[0, 1], [4, 0.7], [7, 0.8], [10, 0.6]],
  min7: [[0, 1], [3, 0.7], [7, 0.8], [10, 0.6]],
  maj7: [[0, 1], [4, 0.7], [7, 0.8], [11, 0.55]],
  power: [[0, 1], [7, 0.9]],
};
const BIAS: Record<Qual, number> = { maj: 0.02, min: 0.02, dom7: -0.03, min7: -0.03, maj7: -0.04, power: 0.02 };

const TMPL: Float64Array[] = QUALS.map((q) => {
  const t = new Float64Array(12);
  for (const [i, w] of TEMPLATES[q]) t[i] = w;
  return t;
});
const TNORM = TMPL.map((t) => Math.sqrt(t.reduce((s, v) => s + v * v, 0)));

export const chordIndex = (root: number, q: number) => root * NQ + q;

/**
 * Scores all 12 x 6 chords. `c` must be normalised to max 1. `bass` (pitch class or null) with
 * `bassStrength` (0-1) adds a bonus to chords rooted on the bass note.
 */
export function scoreChords(c: ArrayLike<number>, bass: number | null, bassStrength: number, out: Float64Array): void {
  let cn = 0;
  for (let i = 0; i < 12; i++) cn += c[i] * c[i];
  cn = Math.sqrt(cn) || 1;
  for (let r = 0; r < 12; r++) {
    for (let q = 0; q < NQ; q++) {
      const t = TMPL[q];
      let dot = 0;
      for (let i = 0; i < 12; i++) if (t[i]) dot += t[i] * c[(r + i) % 12];
      let s = dot / (TNORM[q] * cn) + BIAS[QUALS[q]];
      if (bass !== null) {
        if (bass === r) s += 0.12 * bassStrength;
        else if (t[(bass - r + 12) % 12]) s += 0.02 * bassStrength;
      }
      out[chordIndex(r, q)] = s;
    }
  }
}
