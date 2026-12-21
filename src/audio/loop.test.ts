import { describe, expect, it } from 'vitest';
import { createTracker } from './loop';
import type { AnalyzerState, ChordSegment, KeyEstimate, TrackerState } from './types';
import type { Chord } from '../lib/theory';
import { parseNumeral } from '../lib/harmony';

const D = 2, E = 4, A = 9;
const key = (tonic: number, feel: KeyEstimate['feel'] = 'ionian', confidence = 0.8): KeyEstimate => ({ tonic, feel, confidence });

interface Item { chord: Chord; power?: boolean; dur?: number }
const num = (tonic: number, n: string, o: Partial<Item> = {}): Item => ({ chord: parseNumeral(tonic, n), ...o });

function state(items: Item[], k: KeyEstimate | null, time?: number): AnalyzerState {
  let t = 0;
  const segments: ChordSegment[] = items.map((it) => {
    const seg = { chord: it.chord, power: !!it.power, bass: it.chord.root, start: t, end: t + (it.dur ?? 2), confidence: 0.9 };
    t = seg.end;
    return seg;
  });
  const last = segments[segments.length - 1];
  return {
    time: time ?? t, level: 0.5, clipping: false, chroma: Array(12).fill(0), bassChroma: Array(12).fill(0),
    current: last ? { chord: last.chord, power: last.power, confidence: 0.9, bass: last.bass } : { chord: null, power: false, confidence: 0, bass: null },
    segments, key: k,
  };
}

/** Feed the progression one chord at a time; returns the tracker state after each chord. */
function feed(items: Item[], k: KeyEstimate | null, tr = createTracker()): TrackerState[] {
  return items.map((_, i) => tr.update(state(items.slice(0, i + 1), k)));
}
const cycles = (tonic: number, numerals: string[], n: number) =>
  Array.from({ length: n }, () => numerals).flat().map((x) => num(tonic, x));
const nums = (s: TrackerState) => s.loop?.chords.map((c) => c.numeral);

describe('tracker', () => {
  it('detects I-V-vi-IV in D after two cycles and follows the position', () => {
    const items = cycles(D, ['I', 'V', 'vi', 'IV'], 3);
    const states = feed(items, key(D));
    expect(states[6].loop).toBeNull(); // 7 chords: not yet two full cycles
    const s = states[7];
    expect(nums(s)).toEqual(['I', 'V', 'vi', 'IV']);
    expect(s.loop!.repeats).toBe(2);
    expect(s.loop!.chords.map((c) => c.name)).toEqual(['D', 'A', 'Bm', 'G']);
    expect(s.loop!.position).toBe(3);
    expect(s.next!.numeral).toBe('I');
    const expectedNext = ['V', 'vi', 'IV', 'I'];
    for (let i = 8; i < 12; i++) {
      expect(states[i].loop!.position).toBe(i % 4);
      expect(states[i].next!.numeral).toBe(expectedNext[i % 4]);
    }
    expect(states[11].loop!.repeats).toBe(3);
    expect(states[11].loop!.confidence).toBeGreaterThan(states[7].loop!.confidence);
  });

  it('accepts a 2-chord vamp', () => {
    const items = [num(D, 'I'), num(D, 'bVII'), num(D, 'I'), num(D, 'bVII'), num(D, 'I')];
    const s = feed(items, key(D, 'mixolydian')).at(-1)!;
    expect(nums(s)).toEqual(['I', '♭VII']);
    expect(s.loop!.position).toBe(0);
    expect(s.next!.numeral).toBe('♭VII');
    expect(s.loop!.chords[1].name).toBe('C');
  });

  it('positions correctly with a repeated chord (I-V-vi-V)', () => {
    const items = cycles(D, ['I', 'V', 'vi', 'V'], 3);
    const states = feed(items, key(D));
    expect(nums(states[7])).toEqual(['I', 'V', 'vi', 'V']);
    for (let i = 7; i < 12; i++) expect(states[i].loop!.position).toBe(i % 4);
    expect(states[8].next!.numeral).toBe('V'); // I -> V
    expect(states[9].next!.numeral).toBe('vi'); // first V -> vi
    expect(states[11].next!.numeral).toBe('I'); // second V -> I
    expect(states[9].loop!.position).toBe(1);
    expect(states[11].loop!.position).toBe(3);
  });

  it('resolves power chords from the key', () => {
    const pw = (r: number): Item => ({ chord: { root: r, quality: 'maj' }, power: true });
    const s = feed([E, D, A, E, D, A, E].map(pw), key(E, 'mixolydian')).at(-1)!;
    expect(s.current!.chord).toEqual({ root: E, quality: 'maj' });
    expect(s.current!.power).toBe(true);
    expect(s.history.map((c) => c.name)).toEqual(['E', 'D', 'A', 'E', 'D', 'A', 'E']);
    expect(s.loop!.chords.map((c) => c.numeral)).toEqual(['I', '♭VII', 'IV']);
    expect(s.loop!.chords.every((c) => c.chord.quality === 'maj')).toBe(true);

    const s2 = feed([pw(A), pw(E)], key(A, 'aeolian')).at(-1)!;
    expect(s2.history[0].name).toBe('Am');
    expect(s2.current!.name).toBe('Em');
    expect(s2.current!.numeral).toBe('v');
    // non-diatonic root falls back to major
    const s3 = feed([pw(1)], key(A, 'aeolian')).at(-1)!;
    expect(s3.current!.chord.quality).toBe('maj');
  });

  it('treats 7ths and plain triads as the same chord when finding the loop', () => {
    const items = ['I', 'IV', 'v7', 'ii', 'I', 'IV', 'v', 'ii7', 'I', 'IV', 'v7', 'ii'].map((x) => num(E, x));
    const s = feed(items, key(E, 'mixolydian')).at(-1)!;
    expect(s.loop!.chords.map((c) => c.name)).toEqual(['E', 'A', 'Bm7', 'F#m']);
    expect(s.loop!.position).toBe(3);
  });

  it('never calls a single held chord a loop', () => {
    const items = ['I', 'IV', 'I'].map((x) => num(D, x));
    for (const s of feed(items, key(D))) expect(s.loop).toBeNull();
  });

  it('takes a power chord\'s third from fuller versions heard earlier', () => {
    const items = [num(E, 'i'), num(E, 'IV'), num(E, 'I', { power: true })];
    const s = feed(items, key(E, 'mixolydian')).at(-1)!; // the key alone would say E major
    expect(s.current).toMatchObject({ name: 'Em', power: true });
  });

  it('survives a single glitch chord', () => {
    const items = cycles(D, ['I', 'V', 'vi', 'IV'], 3);
    items[9] = num(D, 'iii'); // substituted chord in the 3rd cycle
    const s = feed(items, key(D)).at(-1)!;
    expect(nums(s)).toEqual(['I', 'V', 'vi', 'IV']);
    // glitch as the very last chord
    const items2 = [...cycles(D, ['I', 'V', 'vi', 'IV'], 2), num(D, 'I'), num(D, 'III')];
    const s2 = feed(items2, key(D)).at(-1)!;
    expect(nums(s2)).toEqual(['I', 'V', 'vi', 'IV']);
    // the next real chord re-enters the loop at the right place
    const s3 = feed([...items2, num(D, 'vi')], key(D)).at(-1)!;
    expect(nums(s3)).toEqual(['I', 'V', 'vi', 'IV']);
    expect(s3.loop!.position).toBe(2);
    expect(s3.next!.numeral).toBe('IV');
  });

  it('ignores very short segments in history', () => {
    const items: Item[] = [num(D, 'I'), { ...num(D, 'iii'), dur: 0.2 }, num(D, 'I'), num(D, 'V')];
    const s = feed(items, key(D)).at(-1)!;
    expect(s.history.map((c) => c.numeral)).toEqual(['I', 'V']);
  });

  it('replaces the loop when a new progression repeats twice', () => {
    const items = [...cycles(D, ['I', 'V', 'vi', 'IV'], 3), ...cycles(D, ['IV', 'V', 'I'], 2)];
    const states = feed(items, key(D));
    expect(nums(states[11])).toEqual(['I', 'V', 'vi', 'IV']);
    const last = states.at(-1)!;
    expect(nums(last)).toEqual(['I', 'IV', 'V']);
    expect(last.loop!.repeats).toBe(2);
    expect(last.loop!.position).toBe(0); // last chord heard is I
    expect(last.next!.numeral).toBe('IV');
  });

  it('keeps the key sticky for 8 s and needs enough confidence', () => {
    const tr = createTracker();
    const items = cycles(D, ['I', 'V'], 2);
    const at = (time: number, k: KeyEstimate) => tr.update({ ...state(items, k), time });
    expect(at(10, key(D, 'ionian', 0.7)).key!.tonic).toBe(D);
    expect(at(12, key(E, 'ionian', 0.9)).key!.tonic).toBe(D);
    expect(at(17, key(E, 'ionian', 0.9)).key!.tonic).toBe(D);
    expect(at(19, key(D, 'ionian', 0.7)).key!.tonic).toBe(D); // flicker back resets candidate
    expect(at(21, key(E, 'ionian', 0.9)).key!.tonic).toBe(D);
    expect(at(30, key(E, 'ionian', 0.9)).key!.tonic).toBe(E);
    // a lower-confidence challenger never wins
    const tr2 = createTracker();
    tr2.update({ ...state(items, key(D, 'ionian', 0.9)), time: 0 });
    tr2.update({ ...state(items, key(A, 'ionian', 0.4)), time: 1 });
    expect(tr2.update({ ...state(items, key(A, 'ionian', 0.4)), time: 20 }).key!.tonic).toBe(D);
  });

  it('suggests the next chord via harmony when there is no loop', () => {
    const s = feed([num(D, 'I'), num(D, 'IV')], key(D)).at(-1)!;
    expect(s.loop).toBeNull();
    expect(s.next).not.toBeNull();
    expect(s.next!.chord.root).not.toBe(s.current!.chord.root);
    expect(s.next!.name).toBeTruthy();
  });

  it('tracks chords relative to the first chord when there is no key', () => {
    const s = feed([num(D, 'I'), num(D, 'IV')], null).at(-1)!;
    expect(s.key).toBeNull();
    expect(s.history.map((c) => c.numeral)).toEqual(['I', 'IV']);
    expect(s.next).toBeNull();
  });

  it('lockKey overrides the analyzer and reset clears the lock', () => {
    const tr = createTracker();
    const items = [num(D, 'I'), num(D, 'IV')]; // D, G
    tr.lockKey(key(A, 'aeolian', 1));
    const s = tr.update(state(items, key(D)));
    expect(s.key!.tonic).toBe(A);
    expect(s.history.map((c) => c.numeral)).toEqual(['IV', '♭VII']);
    tr.lockKey(null);
    expect(tr.update(state(items, key(D))).key!.tonic).toBe(D);
    tr.lockKey(key(A, 'aeolian', 1));
    tr.reset();
    expect(tr.update(state(items, null)).key).toBeNull();
  });
});
