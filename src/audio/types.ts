// Interfaces for the live "listen to the band" pipeline.
//
//   mic / file ──► Analyzer (src/audio/analyzer.ts)
//                    frames → chroma (drums suppressed) → chord estimate → segments, key
//               ──► Tracker (src/audio/loop.ts)
//                    segments + key → numerals, the repeating loop, what's next
//               ──► Listen screen (src/screens/Listen.tsx)
//
// Everything in src/audio except listener.ts is pure TypeScript with no DOM/Web Audio,
// so it runs in vitest on synthetic audio (src/audio/synth.ts).

import type { FeelId } from '../lib/harmony';
import type { Chord } from '../lib/theory';

/** 12 values, index = pitch class (C = 0), normalised so max = 1 (all 0 when silent). */
export type Chroma = number[];

export interface ChordEstimate {
  /** Best chord, or null for "no chord / too unclear". */
  chord: Chord | null;
  /**
   * True when the sound has a root and fifth but no clear third (distorted power
   * chords). `chord` then holds the key-agnostic guess ('maj'); the Tracker
   * resolves major/minor from the key.
   */
  power: boolean;
  /** 0-1. */
  confidence: number;
  /** Pitch class of the bass (lowest strong note), or null. */
  bass: number | null;
}

export interface ChordSegment {
  chord: Chord;
  power: boolean;
  bass: number | null;
  /** Seconds since the analyzer started. */
  start: number;
  /** End time; for the still-sounding last segment this is "now". */
  end: number;
  confidence: number;
}

export interface KeyEstimate {
  tonic: number; // pitch class
  feel: FeelId; // 'ionian' | 'mixolydian' | 'dorian' | 'aeolian' | 'lydian' | 'phrygian' ('blues' never detected)
  confidence: number; // 0-1
}

export interface AnalyzerState {
  /** Seconds of audio processed. */
  time: number;
  /** Input level 0-1 (RMS, smoothed), and whether the input is clipping. */
  level: number;
  clipping: boolean;
  /** Chroma of the pitched content (drums suppressed), smoothed for display. */
  chroma: Chroma;
  /** Chroma of the low band (~40-250 Hz), smoothed. */
  bassChroma: Chroma;
  /** The stable (smoothed, hysteresis) current chord. */
  current: ChordEstimate;
  /** Recognised chord changes, oldest first. Keep at most the last ~64. */
  segments: ChordSegment[];
  /** Long-window key estimate; null until there's enough music (~8 s). */
  key: KeyEstimate | null;
}

export interface AnalyzerOptions {
  /** Input sample rate (44100, 48000 …). */
  sampleRate: number;
  /** Minimum time (s) a new chord must persist before it becomes `current`. Default ~0.4. */
  minChordDuration?: number;
}

/** Implemented in src/audio/analyzer.ts. */
export interface Analyzer {
  /** Feed mono samples of any length; the analyzer buffers and hops internally. */
  process(samples: Float32Array): void;
  getState(): AnalyzerState;
  reset(): void;
}

// --- Tracker (src/audio/loop.ts) -------------------------------------------

export interface TrackedChord {
  chord: Chord; // power chords resolved to a key-appropriate quality
  numeral: string; // relative to the detected/locked key, e.g. 'I', '♭VII'
  name: string; // e.g. 'D', 'Bm'
  power: boolean;
}

export interface LoopEstimate {
  /** The repeating cycle, in order, starting at its most tonic-like chord. */
  chords: TrackedChord[];
  /** Index into `chords` of what's sounding now (-1 if the current chord isn't in the loop). */
  position: number;
  /** How many full repetitions have been observed. */
  repeats: number;
  confidence: number; // 0-1
}

export interface TrackerState {
  key: KeyEstimate | null;
  current: TrackedChord | null;
  /** Recent chord history (most recent last), max ~16. */
  history: TrackedChord[];
  loop: LoopEstimate | null;
  /** Best guess at the next chord: from the loop if there is one, else harmony.suggestNext. */
  next: TrackedChord | null;
}
