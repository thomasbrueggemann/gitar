// Core music theory helpers. Pitch classes are 0-11 with C = 0.
// MIDI numbers are used for absolute pitches (E2 = 40, A4 = 69).

export const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Standard tuning, low E to high E, as MIDI numbers. String index 0 = low E. */
export const STANDARD_TUNING = [40, 45, 50, 55, 59, 64];
export const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
export const NUM_FRETS = 15;

export const INTERVAL_NAMES = ['R', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'];
export const INTERVAL_LONG_NAMES = [
  'Unison', 'Minor 2nd', 'Major 2nd', 'Minor 3rd', 'Major 3rd', 'Perfect 4th',
  'Tritone', 'Perfect 5th', 'Minor 6th', 'Major 6th', 'Minor 7th', 'Major 7th',
];

export const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function noteName(pc: number, preferFlats = false): string {
  return (preferFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[mod12(pc)];
}

export function midiToName(midi: number, preferFlats = false): string {
  return `${noteName(midi, preferFlats)}${Math.floor(midi / 12) - 1}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function parseNote(name: string): number {
  const i = NOTE_NAMES_SHARP.indexOf(name);
  if (i >= 0) return i;
  const j = NOTE_NAMES_FLAT.indexOf(name);
  if (j >= 0) return j;
  throw new Error(`Unknown note ${name}`);
}

export function midiAt(string: number, fret: number, tuning = STANDARD_TUNING): number {
  return tuning[string] + fret;
}

export interface FretPos { string: number; fret: number }

/** All positions of a pitch class on the neck (frets 0..maxFret). */
export function positionsOf(pc: number, maxFret = NUM_FRETS, tuning = STANDARD_TUNING): FretPos[] {
  const out: FretPos[] = [];
  tuning.forEach((open, s) => {
    for (let f = 0; f <= maxFret; f++) if (mod12(open + f) === mod12(pc)) out.push({ string: s, fret: f });
  });
  return out;
}

export const SCALES: Record<string, number[]> = {
  'Major (Ionian)': [0, 2, 4, 5, 7, 9, 11],
  'Natural minor (Aeolian)': [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  'Major pentatonic': [0, 2, 4, 7, 9],
  'Minor pentatonic': [0, 3, 5, 7, 10],
  Blues: [0, 3, 5, 6, 7, 10],
  'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
};

export const CHORD_QUALITIES: Record<string, { intervals: number[]; symbol: string }> = {
  maj: { intervals: [0, 4, 7], symbol: '' },
  min: { intervals: [0, 3, 7], symbol: 'm' },
  dim: { intervals: [0, 3, 6], symbol: '°' },
  aug: { intervals: [0, 4, 8], symbol: '+' },
  maj7: { intervals: [0, 4, 7, 11], symbol: 'maj7' },
  min7: { intervals: [0, 3, 7, 10], symbol: 'm7' },
  dom7: { intervals: [0, 4, 7, 10], symbol: '7' },
  m7b5: { intervals: [0, 3, 6, 10], symbol: 'm7♭5' },
  sus2: { intervals: [0, 2, 7], symbol: 'sus2' },
  sus4: { intervals: [0, 5, 7], symbol: 'sus4' },
};

export interface Chord { root: number; quality: keyof typeof CHORD_QUALITIES }

export function chordTones(c: Chord): number[] {
  return CHORD_QUALITIES[c.quality].intervals.map((i) => mod12(c.root + i));
}

export function chordName(c: Chord, preferFlats = false): string {
  return noteName(c.root, preferFlats) + CHORD_QUALITIES[c.quality].symbol;
}

export type HarmonicFunction = 'tonic' | 'subdominant' | 'dominant';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MAJOR_TRIADS: (keyof typeof CHORD_QUALITIES)[] = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
const MAJOR_SEVENTHS: (keyof typeof CHORD_QUALITIES)[] = ['maj7', 'min7', 'min7', 'maj7', 'dom7', 'min7', 'm7b5'];
const MAJOR_FUNCTIONS: HarmonicFunction[] = ['tonic', 'subdominant', 'tonic', 'subdominant', 'dominant', 'tonic', 'dominant'];

export interface DiatonicChord extends Chord { degree: number; roman: string; func: HarmonicFunction }

/** Diatonic chord on scale degree (0-6) of a major key. */
export function diatonicChord(keyRoot: number, degree: number, sevenths = false): DiatonicChord {
  const scale = SCALES['Major (Ionian)'];
  const quality = (sevenths ? MAJOR_SEVENTHS : MAJOR_TRIADS)[degree];
  const minorish = ['min', 'dim', 'min7', 'm7b5'].includes(quality);
  let roman = minorish ? ROMAN[degree].toLowerCase() : ROMAN[degree];
  if (quality === 'dim') roman += '°';
  if (sevenths) roman += quality === 'maj7' ? 'maj7' : quality === 'm7b5' ? 'ø7' : '7';
  return { root: mod12(keyRoot + scale[degree]), quality, degree, roman, func: MAJOR_FUNCTIONS[degree] };
}

/** Keys that conventionally use flats. */
export function keyPrefersFlats(keyRoot: number): boolean {
  return [5, 10, 3, 8, 1, 6].includes(mod12(keyRoot));
}
