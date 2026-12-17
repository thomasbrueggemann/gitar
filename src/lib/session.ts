// The shared "jam session": key, feel and the progression the band is working on.
// One global store, persisted to localStorage, readable from any screen via useJamSession().

import { useSyncExternalStore } from 'react';
import type { FeelId } from './harmony';

export interface SavedIdea {
  id: string;
  name: string;
  tonic: number;
  feel: FeelId;
  numerals: string[];
  savedAt: number;
}

export interface JamSession {
  tonic: number; // pitch class, C = 0
  feel: FeelId;
  /** The progression being built, as numerals relative to tonic (see harmony.parseNumeral). */
  numerals: string[];
  bpm: number;
  barsPer: number; // bars per chord: 1 or 2
  sevenths: boolean;
  saved: SavedIdea[];
}

const KEY = 'gitar.session.v1';
const DEFAULT: JamSession = { tonic: 2, feel: 'ionian', numerals: [], bpm: 96, barsPer: 1, sevenths: false, saved: [] };

function load(): JamSession {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT, ...JSON.parse(raw) } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

let state: JamSession = load();
const listeners = new Set<() => void>();

export function getSession(): JamSession {
  return state;
}

export function updateSession(patch: Partial<JamSession> | ((s: JamSession) => Partial<JamSession>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore quota */ }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useJamSession(): [JamSession, typeof updateSession] {
  return [useSyncExternalStore(subscribe, getSession), updateSession];
}
