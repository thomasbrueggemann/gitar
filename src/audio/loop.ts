// Tracker: turns the analyzer's chord segments + key estimate into numerals, a
// chord history, the repeating loop and a guess at the next chord.
//
// Conventions
// - Key: sticky. The analyzer's key is adopted immediately when we have none; a
//   different key only replaces it after being the analyzer's estimate for >= 8 s
//   with confidence >= the current one's. lockKey() overrides everything.
// - No key yet: chords are still tracked. Numerals are relative to the first chord
//   heard (treated as the tonic, power chords -> major), `next` is null. Once a
//   key shows up everything is re-resolved against it.
// - Power chords (root + 5th) take major/minor from fuller versions of that chord heard in
//   the recent segments. If there are none: the quality that is diatonic for that root in the
//   key's feel (vii° -> minor), or major if the root is not diatonic. `power` stays true.
// - 7ths don't matter when comparing chords (Bm = Bm7); labels use the commonest spelling.
// - Everything is recomputed from the segments on each update (stateless apart from
//   the key stickiness and the last loop, kept to survive a glitch chord).

import {
  chordToNumeral, feelChords, nameIn, suggestNext,
} from '../lib/harmony';
import type { Chord } from '../lib/theory';
import type {
  AnalyzerState, KeyEstimate, LoopEstimate, TrackedChord, TrackerState,
} from './types';

export interface Tracker {
  /** Call after each analyzer update (e.g. ~10x per second). */
  update(a: AnalyzerState): TrackerState;
  /** Pin the key (user says "we're in D"); null = auto-detect again. */
  lockKey(k: KeyEstimate | null): void;
  reset(): void;
}

const KEY_SWITCH_SECONDS = 8;
const MIN_SEGMENT_SECONDS = 0.5;
const MAX_HISTORY = 16;
const MIN_PERIOD = 2; // one held chord is not a loop
const MAX_PERIOD = 8;

const isMinor = (q: Chord['quality']) => ['min', 'min7', 'dim', 'm7b5'].includes(q);
/** Same root and same major/minor side: Bm and Bm7 are one chord, G and Gm are not. */
const same = (a: Chord, b: Chord) => a.root === b.root && isMinor(a.quality) === isMinor(b.quality);
/** The spelling heard most often; ties go to the latest. */
function commonest(chords: Chord[]): Chord {
  let best = chords[chords.length - 1];
  let bestN = 0;
  for (let i = chords.length - 1; i >= 0; i--) {
    const n = chords.filter((c) => c.quality === chords[i].quality).length;
    if (n > bestN) { best = chords[i]; bestN = n; }
  }
  return best;
}

function resolvePower(root: number, key: KeyEstimate | null): Chord['quality'] {
  if (!key) return 'maj';
  const hit = feelChords(key.tonic, key.feel).find((c) => c.root === root);
  if (!hit) return 'maj';
  return isMinor(hit.quality) ? 'min' : 'maj';
}

interface RawLoop {
  chords: Chord[]; // in history phase order, starting at phase 0 (= start of coverage)
  lastPhase: number;
  coverage: number;
  period: number;
  deviations: number;
  startPhase: number; // rotation
}

/** Find the repeating cycle at the end of `h`. */
function detectLoop(h: Chord[], tonicPc: number | null): RawLoop | null {
  const n = h.length;
  let best: { p: number; s: number; coverage: number; dev: number; phases: Chord[] } | null = null;
  for (let p = MIN_PERIOD; p <= MAX_PERIOD; p++) {
    for (let s = 0; s <= n - 2 * p; s++) {
      const phases: Chord[] = [];
      let dev = 0;
      let bad = false;
      for (let ph = 0; ph < p && !bad; ph++) {
        const items: Chord[] = [];
        for (let i = s + ph; i < n; i += p) items.push(h[i]);
        // majority vote; ties -> the latest one wins
        const counts = items.map((c) => items.filter((d) => same(c, d)).length);
        const top = Math.max(...counts);
        let pick = items.length - 1;
        while (counts[pick] !== top) pick--;
        const winners = new Set(items.filter((_, k) => counts[k] === top).map((c) => `${c.root}:${isMinor(c.quality)}`));
        const d = items.length - top;
        if (d > 0 && winners.size > 1) bad = true; // tie with disagreement: can't tell
        dev += d;
        phases.push(commonest(items.filter((c) => same(c, items[pick]))));
      }
      if (bad || dev > Math.max(1, Math.floor((n - s) / 8))) continue; // about one misheard chord in eight
      const coverage = n - s;
      if (!best || coverage > best.coverage || (coverage === best.coverage && p < best.p)) {
        best = { p, s, coverage, dev, phases };
      }
      break; // smallest s (largest coverage) for this period
    }
  }
  if (!best) return null;
  const { p, s, phases } = best;
  const lastPhase = (n - 1 - s) % p;
  let startPhase = 0;
  if (tonicPc !== null) {
    const idxs = phases.map((c, i) => (c.root === tonicPc ? i : -1)).filter((i) => i >= 0);
    if (idxs.length) {
      startPhase = idxs.find((i) => phases[(i + p - 1) % p].root !== tonicPc) ?? idxs[0];
    }
  }
  return { chords: phases, lastPhase, coverage: best.coverage, period: p, deviations: best.dev, startPhase };
}

export function createTracker(): Tracker {
  let locked: KeyEstimate | null = null;
  let active: KeyEstimate | null = null;
  let candidate: { key: KeyEstimate; since: number } | null = null;
  let refTonic: number | null = null;
  let lastLoop: { chords: Chord[]; repeats: number; confidence: number; position: number } | null = null;

  function stepKey(a: AnalyzerState): KeyEstimate | null {
    if (locked) return locked;
    const k = a.key;
    if (!k) { candidate = null; return active; }
    if (!active) { active = { ...k }; candidate = null; return active; }
    if (k.tonic === active.tonic && k.feel === active.feel) {
      active = { ...active, confidence: k.confidence };
      candidate = null;
      return active;
    }
    if (!candidate || candidate.key.tonic !== k.tonic || candidate.key.feel !== k.feel) {
      candidate = { key: { ...k }, since: a.time };
    } else {
      candidate.key = { ...k };
    }
    if (a.time - candidate.since >= KEY_SWITCH_SECONDS && k.confidence >= active.confidence) {
      active = { ...k };
      candidate = null;
    }
    return active;
  }

  function update(a: AnalyzerState): TrackerState {
    const key = stepKey(a);

    // Seconds each root was heard as clearly minor (+) or major (-).
    const heard = new Array<number>(12).fill(0);
    for (const s of a.segments) if (!s.power) heard[s.chord.root] += (isMinor(s.chord.quality) ? 1 : -1) * (s.end - s.start);
    const resolve = (chord: Chord, power: boolean): Chord => {
      if (!power) return chord;
      const h = heard[chord.root];
      return { root: chord.root, quality: Math.abs(h) >= 1 ? (h > 0 ? 'min' : 'maj') : resolvePower(chord.root, key) };
    };

    // Segments -> distinct chord sequence.
    type Item = { chord: Chord; power: boolean };
    const items: Item[] = [];
    const segs = a.segments;
    segs.forEach((s, i) => {
      const isLast = i === segs.length - 1;
      if (!isLast && s.end - s.start < MIN_SEGMENT_SECONDS) return;
      items.push({ chord: resolve(s.chord, s.power), power: s.power });
    });
    if (a.current.chord) {
      const c = resolve(a.current.chord, a.current.power);
      const lastItem = items[items.length - 1];
      if (!lastItem || !same(lastItem.chord, c)) items.push({ chord: c, power: a.current.power });
    }
    const merged: Item[] = [];
    for (const it of items) {
      const prev = merged[merged.length - 1];
      if (prev && same(prev.chord, it.chord)) prev.power = it.power;
      else merged.push({ ...it });
    }
    const hist = merged.slice(-MAX_HISTORY);

    if (refTonic === null && merged.length) refTonic = merged[0].chord.root;
    const tonic = key ? key.tonic : refTonic;

    const track = (chord: Chord, power: boolean): TrackedChord => ({
      chord,
      power,
      numeral: tonic === null ? '' : chordToNumeral(tonic, chord),
      name: nameIn(tonic ?? chord.root, chord),
    });

    const history = hist.map((h) => track(h.chord, h.power));
    const current = a.current.chord
      ? track(resolve(a.current.chord, a.current.power), a.current.power)
      : null;

    // Loop.
    const hc = hist.map((h) => h.chord);
    const raw = detectLoop(hc, tonic);
    let loop: LoopEstimate | null = null;
    const powerOf = (c: Chord) => hist.some((h) => same(h.chord, c) && h.power);
    const curChord = hc.length ? hc[hc.length - 1] : null;

    if (raw) {
      const p = raw.period;
      const rotated = Array.from({ length: p }, (_, j) => raw.chords[(raw.startPhase + j) % p]);
      const repeats = Math.floor(raw.coverage / p);
      const confidence = Math.max(0.1, Math.min(0.95, 0.4 + 0.15 * (repeats - 1) - 0.2 * raw.deviations));
      let position = (raw.lastPhase - raw.startPhase + p) % p;
      if (!curChord || !same(rotated[position], curChord)) {
        position = curChord ? rotated.findIndex((c) => same(c, curChord)) : -1;
      }
      lastLoop = { chords: rotated, repeats, confidence, position };
      loop = { chords: rotated.map((c) => track(c, powerOf(c))), position, repeats, confidence };
    } else if (lastLoop && hc.slice(-2).some((c) => lastLoop!.chords.some((l) => same(l, c)))) {
      // Survive a glitch: keep the previous loop while we still hear its chords.
      const chords = lastLoop.chords;
      let position = -1;
      if (curChord) {
        for (let k = 1; k <= chords.length; k++) {
          const idx = (lastLoop.position + k + chords.length) % chords.length;
          if (same(chords[idx], curChord)) { position = idx; break; }
        }
      }
      if (position >= 0) lastLoop.position = position;
      loop = {
        chords: chords.map((c) => track(c, powerOf(c))),
        position,
        repeats: lastLoop.repeats,
        confidence: Math.max(0.1, lastLoop.confidence * 0.8),
      };
    } else {
      lastLoop = null;
    }

    // Next chord.
    let next: TrackedChord | null = null;
    if (loop && loop.position >= 0) {
      next = loop.chords[(loop.position + 1) % loop.chords.length];
    } else if (key && curChord) {
      const sug = suggestNext(key.tonic, key.feel, curChord, hc)[0];
      if (sug) next = track(sug.chord, false);
    }

    return { key, current, history, loop, next };
  }

  return {
    update,
    lockKey(k) { locked = k ? { ...k } : null; candidate = null; },
    reset() {
      locked = null; active = null; candidate = null; refTonic = null; lastLoop = null;
    },
  };
}
