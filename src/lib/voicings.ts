// Chord voicings (shapes) for guitar in standard tuning.
// Open shapes are listed explicitly; barre shapes are generated from
// movable templates; power chords are appended last.

import { CHORD_QUALITIES, mod12, type Chord } from './theory';

export interface Voicing {
  /** e.g. "Open", "E-shape barre", "A-shape barre", "Power chord". */
  name: string;
  /** Absolute fret per string, low E → high e. null = muted, 0 = open. */
  frets: (number | null)[];
  /** Finger per string (1-4), 0/null for open/muted. Optional. */
  fingers?: (number | null)[];
  /** If set, a barre with this finger across these strings at this fret. */
  barre?: { fret: number; fromString: number; toString: number };
}

type Quality = keyof typeof CHORD_QUALITIES;
const X = null;

// ---- Open shapes ---------------------------------------------------------
// key: `${rootPc}:${quality}` -> [frets, fingers]
type Shape = [(number | null)[], (number | null)[]];
const OPEN: Record<string, Shape> = {
  '0:maj': [[X, 3, 2, 0, 1, 0], [X, 3, 2, 0, 1, 0]],
  '9:maj': [[X, 0, 2, 2, 2, 0], [X, 0, 1, 2, 3, 0]],
  '7:maj': [[3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]],
  '4:maj': [[0, 2, 2, 1, 0, 0], [0, 2, 3, 1, 0, 0]],
  '2:maj': [[X, X, 0, 2, 3, 2], [X, X, 0, 1, 3, 2]],
  '9:min': [[X, 0, 2, 2, 1, 0], [X, 0, 2, 3, 1, 0]],
  '4:min': [[0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]],
  '2:min': [[X, X, 0, 2, 3, 1], [X, X, 0, 2, 3, 1]],
  '9:dom7': [[X, 0, 2, 0, 2, 0], [X, 0, 2, 0, 3, 0]],
  '4:dom7': [[0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]],
  '2:dom7': [[X, X, 0, 2, 1, 2], [X, X, 0, 2, 1, 3]],
  '7:dom7': [[3, 2, 0, 0, 0, 1], [3, 2, 0, 0, 0, 1]],
  '0:dom7': [[X, 3, 2, 3, 1, 0], [X, 3, 2, 4, 1, 0]],
  '11:dom7': [[X, 2, 1, 2, 0, 2], [X, 2, 1, 3, 0, 4]],
  '9:maj7': [[X, 0, 2, 1, 2, 0], [X, 0, 2, 1, 3, 0]],
  '0:maj7': [[X, 3, 2, 0, 0, 0], [X, 3, 2, 0, 0, 0]],
  '2:maj7': [[X, X, 0, 2, 2, 2], [X, X, 0, 1, 2, 3]],
  '5:maj7': [[X, X, 3, 2, 1, 0], [X, X, 3, 2, 1, 0]],
  '4:min7': [[0, 2, 0, 0, 0, 0], [0, 2, 0, 0, 0, 0]],
  '9:min7': [[X, 0, 2, 0, 1, 0], [X, 0, 2, 0, 1, 0]],
  '2:min7': [[X, X, 0, 2, 1, 1], [X, X, 0, 2, 1, 1]],
  '9:sus2': [[X, 0, 2, 2, 0, 0], [X, 0, 1, 2, 0, 0]],
  '9:sus4': [[X, 0, 2, 2, 3, 0], [X, 0, 1, 2, 3, 0]],
  '2:sus2': [[X, X, 0, 2, 3, 0], [X, X, 0, 1, 3, 0]],
  '2:sus4': [[X, X, 0, 2, 3, 3], [X, X, 0, 1, 2, 3]],
  '4:sus4': [[0, 2, 2, 2, 0, 0], [0, 2, 3, 4, 0, 0]],
};

// ---- Movable barre templates ---------------------------------------------
interface Template {
  /** Frets relative to the root fret (null = muted). */
  rel: (number | null)[];
  fingers: (number | null)[];
  /** Strings (inclusive) on which a barre at the root fret is drawn. */
  barre?: [number, number];
}

const E_SHAPES: Partial<Record<Quality, Template>> = {
  maj: { rel: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: [0, 5] },
  min: { rel: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: [0, 5] },
  dom7: { rel: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: [0, 5] },
  min7: { rel: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: [0, 5] },
  maj7: { rel: [0, 2, 1, 1, 0, X], fingers: [1, 4, 2, 3, 1, X], barre: [0, 4] },
  m7b5: { rel: [0, X, 0, 0, -1, X], fingers: [3, X, 4, 2, 1, X] },
  sus2: { rel: [0, 2, 4, 4, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: [0, 5] },
  sus4: { rel: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: [0, 5] },
  dim: { rel: [0, 1, 2, 0, X, X], fingers: [1, 2, 4, 1, X, X], barre: [0, 3] },
  aug: { rel: [0, 3, 2, 1, 1, 0], fingers: [1, 4, 3, 2, 2, 1] },
};

const A_SHAPES: Partial<Record<Quality, Template>> = {
  maj: { rel: [X, 0, 2, 2, 2, 0], fingers: [X, 1, 3, 3, 3, 1], barre: [1, 5] },
  min: { rel: [X, 0, 2, 2, 1, 0], fingers: [X, 1, 3, 4, 2, 1], barre: [1, 5] },
  dom7: { rel: [X, 0, 2, 0, 2, 0], fingers: [X, 1, 3, 1, 4, 1], barre: [1, 5] },
  min7: { rel: [X, 0, 2, 0, 1, 0], fingers: [X, 1, 3, 1, 2, 1], barre: [1, 5] },
  maj7: { rel: [X, 0, 2, 1, 2, 0], fingers: [X, 1, 3, 2, 4, 1], barre: [1, 5] },
  m7b5: { rel: [X, 0, 1, 0, 1, X], fingers: [X, 1, 3, 1, 4, X] },
  sus2: { rel: [X, 0, 2, 2, 0, 0], fingers: [X, 1, 3, 4, 1, 1], barre: [1, 5] },
  sus4: { rel: [X, 0, 2, 2, 3, 0], fingers: [X, 1, 2, 3, 4, 1], barre: [1, 5] },
  dim: { rel: [X, 0, 1, 2, 1, X], fingers: [X, 1, 2, 4, 3, X] },
  aug: { rel: [X, 0, 3, 2, 2, 1], fingers: [X, 1, 4, 3, 3, 2] },
};

function fromTemplate(t: Template, rootString: number, rootFret: number, label: string): Voicing {
  const frets = t.rel.map((r) => (r === null ? null : r + rootFret));
  const v: Voicing = {
    name: `${label} barre (fret ${rootFret})`,
    frets,
    fingers: t.fingers,
  };
  if (t.barre) {
    const [from, to] = t.barre;
    const ok = frets.slice(from, to + 1).every((f) => f !== null && f >= rootFret);
    if (ok && rootString >= 0) v.barre = { fret: rootFret, fromString: from, toString: to };
  }
  return v;
}

/** Lowest root fret in 1..12 for a root pitch class on a string with open pitch class `open`. */
function rootFretOn(root: number, openPc: number): number {
  const f = mod12(root - openPc);
  return f === 0 ? 12 : f;
}

function powerChord(root: number): Voicing {
  const rE = mod12(root - 4);
  const rA = mod12(root - 9);
  if (rE <= rA) {
    return { name: 'Power chord (5)', frets: [rE, rE + 2, rE + 2, X, X, X], fingers: [rE === 0 ? 0 : 1, 3, 4, X, X, X] };
  }
  return { name: 'Power chord (5)', frets: [X, rA, rA + 2, rA + 2, X, X], fingers: [X, rA === 0 ? 0 : 1, 3, 4, X, X] };
}

/** All voicings for a chord, easiest first (open shapes, then barres, then others). */
export function getVoicings(chord: Chord): Voicing[] {
  const out: Voicing[] = [];
  const q = chord.quality as Quality;

  const open = OPEN[`${chord.root}:${q}`];
  if (open) out.push({ name: 'Open', frets: [...open[0]], fingers: [...open[1]] });

  const barres: Voicing[] = [];
  const e = E_SHAPES[q];
  if (e) {
    const r = rootFretOn(chord.root, 4);
    // templates reaching below the root fret need room on the neck
    if (!(e.rel.includes(-1) && r < 2)) barres.push(fromTemplate(e, 0, r, 'E-shape'));
  }
  const a = A_SHAPES[q];
  if (a) barres.push(fromTemplate(a, 1, rootFretOn(chord.root, 9), 'A-shape'));
  barres.sort((x, y) => Math.min(...x.frets.filter((f): f is number => f !== null)) - Math.min(...y.frets.filter((f): f is number => f !== null)));
  out.push(...barres);

  if (q === 'maj' || q === 'min' || q === 'dom7') out.push(powerChord(chord.root));

  const seen = new Set<string>();
  return out.filter((v) => {
    const k = v.frets.join(',');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
