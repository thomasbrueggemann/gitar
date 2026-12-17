// Global backing-track player. It always plays the current jam session's progression,
// so editing the progression or switching tabs doesn't interrupt the band.

import { useSyncExternalStore } from 'react';
import { startEngine, type Engine, type Tick } from './engine';
import { realize } from './harmony';
import { getSession } from './session';

export interface PlayerState {
  playing: boolean;
  /** Index into session.numerals of the chord sounding now (-1 when stopped). */
  chordIndex: number;
  beat: number; // 0-3
  barInChord: number;
  lastBeatOfChord: boolean;
}

const STOPPED: PlayerState = { playing: false, chordIndex: -1, beat: 0, barInChord: 0, lastBeatOfChord: false };

let state: PlayerState = STOPPED;
let engine: Engine | null = null;
const listeners = new Set<() => void>();

function set(s: PlayerState) {
  state = s;
  listeners.forEach((l) => l());
}

export async function play() {
  if (engine) return;
  const s = getSession();
  if (s.numerals.length === 0) return;
  engine = await startEngine(
    () => {
      const cur = getSession();
      return { bpm: cur.bpm, barsPer: cur.barsPer, chords: realize(cur.tonic, cur.numerals) };
    },
    (t: Tick) => set({ playing: true, chordIndex: t.chord, beat: t.beat, barInChord: t.barInChord, lastBeatOfChord: t.lastBeatOfChord }),
  );
  set({ ...STOPPED, playing: true, chordIndex: 0 });
}

export function stop() {
  engine?.stop();
  engine = null;
  set(STOPPED);
}

export function toggle() {
  return state.playing ? stop() : play();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePlayer(): PlayerState {
  return useSyncExternalStore(subscribe, () => state);
}
