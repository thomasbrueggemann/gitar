// Chord voicings (shapes) for guitar in standard tuning.
// STUB: interface is fixed; implementation is being written.

import type { Chord } from './theory';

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

/** All voicings for a chord, easiest first (open shapes, then barres, then others). */
export function getVoicings(chord: Chord): Voicing[] {
  void chord;
  return [];
}
