import { describe, expect, it } from 'vitest';
import { createAnalyzer } from './analyzer';
import { synthesizeBand, type SynthChord } from './synth';
import { chordName, mod12 } from '../lib/theory';

const SR = 48000;
const BPM = 120;
const BEATS = 4;
const BEAT_S = 60 / BPM;

type Spec = { root: number; tones: number[]; power?: boolean; minor?: boolean };
const maj = (r: number): Spec => ({ root: r, tones: [r, r + 4, r + 7].map(mod12) });
const min = (r: number): Spec => ({ root: r, tones: [r, r + 3, r + 7].map(mod12), minor: true });
const dom7 = (r: number): Spec => ({ root: r, tones: [r, r + 4, r + 7, r + 10].map(mod12) });
const pow = (r: number): Spec => ({ root: r, tones: [r, r + 7].map(mod12), power: true });
const [C, D, E, F, G, A, B] = [0, 2, 4, 5, 7, 9, 11];

function toSynth(specs: Spec[]): SynthChord[] {
  return specs.map((s) => ({ tones: s.tones, bass: s.root, beats: BEATS }));
}

interface Run {
  frames: { t: number; root: number | null; minor: boolean; power: boolean; bass: number | null }[];
  final: ReturnType<ReturnType<typeof createAnalyzer>['getState']>;
  truth: (t: number) => { spec: Spec; sinceChange: number; idx: number };
  changes: number;
}

function countChanges(specs: Spec[], repeats: number): number {
  const seq: Spec[] = [];
  for (let i = 0; i < repeats; i++) seq.push(...specs);
  return seq.filter((s, i) => i === 0 || s.root !== seq[i - 1].root || !!s.power !== !!seq[i - 1].power || !!s.minor !== !!seq[i - 1].minor).length;
}

function run(specs: Spec[], repeats: number, synth: { distortion?: number; gain?: number; noise?: number; drums?: boolean; seed?: number; tuningCents?: number } = {}): Run {
  const audio = synthesizeBand({ chords: toSynth(specs), bpm: BPM, sampleRate: SR, repeats, ...synth });
  const an = createAnalyzer({ sampleRate: SR });
  const frames: Run['frames'] = [];
  const block = 1024;
  for (let i = 0; i < audio.length; i += block) {
    an.process(audio.subarray(i, Math.min(audio.length, i + block)));
    const st = an.getState();
    const ch = st.current.chord;
    frames.push({
      t: st.time,
      root: ch ? ch.root : null,
      minor: ch ? ch.quality === 'min' || ch.quality === 'min7' : false,
      power: st.current.power,
      bass: st.current.bass,
    });
  }
  const chordLen = BEATS * BEAT_S;
  const truth = (t: number) => {
    const n = Math.floor(t / chordLen);
    return { spec: specs[n % specs.length], sinceChange: t - n * chordLen, idx: n };
  };
  return { frames, final: an.getState(), truth, changes: countChanges(specs, repeats) };
}

function accuracy(r: Run, qualityToo: boolean) {
  let ok = 0, n = 0, bassOk = 0, bassN = 0;
  for (const f of r.frames) {
    if (f.t < 2) continue;
    const tr = r.truth(f.t);
    if (tr.sinceChange < 0.6) continue;
    n++;
    const right = f.root === tr.spec.root && (!qualityToo || tr.spec.power || f.minor === !!tr.spec.minor);
    if (right) ok++;
    bassN++;
    if (f.bass === tr.spec.root) bassOk++;
  }
  return { acc: ok / n, bassAcc: bassOk / bassN, n };
}

const LOUD = { distortion: 0.7, gain: 1.5, noise: 0.05 };

const PROGS: { name: string; specs: Spec[]; repeats: number; key: { tonic: number; feel: string } | null }[] = [
  { name: 'D A Bm G', specs: [maj(D), maj(A), min(B), maj(G)], repeats: 4, key: { tonic: D, feel: 'ionian' } },
  { name: 'E D A E (power)', specs: [pow(E), pow(D), pow(A), pow(E)], repeats: 4, key: { tonic: E, feel: 'mixolydian' } },
  { name: 'Am F C G', specs: [min(A), maj(F), maj(C), maj(G)], repeats: 4, key: { tonic: A, feel: 'aeolian' } },
  { name: 'G C D7', specs: [maj(G), maj(C), dom7(D)], repeats: 5, key: null },
];

describe('analyzer on a loud synthetic band', () => {
  for (const p of PROGS) {
    describe(p.name, () => {
      const r = run(p.specs, p.repeats, LOUD);

      it('recognises chords (drums, distortion 0.7, clipping)', () => {
        const a = accuracy(r, true);
        console.log(`[${p.name}] loud chord accuracy ${(a.acc * 100).toFixed(1)}% over ${a.n} frames; bass ${(a.bassAcc * 100).toFixed(1)}%`);
        expect(a.acc).toBeGreaterThanOrEqual(0.85);
      });

      it('detects the bass note', () => {
        const a = accuracy(r, false);
        expect(a.bassAcc).toBeGreaterThanOrEqual(0.85);
      });

      it('does not flicker (segment count ~ chord changes)', () => {
        const segs = r.final.segments;
        console.log(`[${p.name}] segments ${segs.length} vs ${r.changes} chords: ${segs.map((s) => chordName(s.chord) + (s.power ? '5' : '')).join(' ')}`);
        expect(segs.length).toBeLessThanOrEqual(Math.ceil(r.changes * 1.25));
        expect(segs.length).toBeGreaterThanOrEqual(Math.floor(r.changes * 0.8));
      });

      it('reports clipping and level', () => {
        expect(r.final.clipping).toBe(true);
        expect(r.final.level).toBeGreaterThan(0.1);
      });

      if (p.key) {
        it(`finds the key ${p.key.feel}`, () => {
          const k = r.final.key;
          console.log(`[${p.name}] key: ${k ? `${k.tonic} ${k.feel} (${k.confidence.toFixed(2)})` : 'null'}`);
          expect(k).not.toBeNull();
          expect(k!.tonic).toBe(p.key!.tonic);
          expect(k!.feel).toBe(p.key!.feel);
        });
      }
    });
  }

  it('is accurate on clean audio', () => {
    const specs = [maj(D), maj(A), min(B), maj(G)];
    const r = run(specs, 3, { distortion: 0, gain: 1, noise: 0.01, drums: false });
    const a = accuracy(r, true);
    console.log(`[clean D A Bm G] chord accuracy ${(a.acc * 100).toFixed(1)}%; bass ${(a.bassAcc * 100).toFixed(1)}%`);
    expect(a.acc).toBeGreaterThanOrEqual(0.95);
  });

  it('copes with a band that is not tuned to A=440', () => {
    for (const cents of [-45, -25, 30, 48]) {
      const r = run([maj(D), maj(A), min(B), maj(G)], 4, { tuningCents: cents, gain: 1.5 });
      const a = accuracy(r, true);
      console.log(`[detuned ${cents} cents] chord accuracy ${(a.acc * 100).toFixed(1)}%; bass ${(a.bassAcc * 100).toFixed(1)}%`);
      expect(a.acc).toBeGreaterThanOrEqual(0.85);
    }
  });

  it('is stable across noise seeds and harsher settings', () => {
    for (const seed of [2, 3]) {
      const r = run([pow(E), pow(D), pow(A), pow(E)], 3, { distortion: 0.9, gain: 2, noise: 0.08, seed });
      const a = accuracy(r, false);
      console.log(`[harsh power seed ${seed}] chord accuracy ${(a.acc * 100).toFixed(1)}%; segments ${r.final.segments.length}/${r.changes}`);
      expect(a.acc).toBeGreaterThanOrEqual(0.85);
    }
  });

  it('keeps one chord while the bass walks through its notes', () => {
    const walk = [maj(D), maj(A), min(B), maj(G)].flatMap((c) => [
      { tones: c.tones, bass: c.root, beats: 2 }, { tones: c.tones, bass: c.tones[2], beats: 1 }, { tones: c.tones, bass: c.tones[1], beats: 1 },
    ]);
    const an = createAnalyzer({ sampleRate: SR });
    an.process(synthesizeBand({ chords: walk, bpm: BPM, sampleRate: SR, repeats: 2, ...LOUD }));
    expect(an.getState().segments.map((s) => chordName(s.chord)).join(' ')).toBe('D A Bm G D A Bm G');
  });

  it('follows one-second chords and a major chord turning minor', () => {
    const changes = (specs: Spec[], beats: number) => {
      const an = createAnalyzer({ sampleRate: SR });
      an.process(synthesizeBand({ chords: toSynth(specs).map((c) => ({ ...c, beats })), bpm: BPM, sampleRate: SR, repeats: 2, ...LOUD }));
      return an.getState().segments.map((s) => chordName(s.chord)).join(' ');
    };
    expect(changes([maj(D), maj(A), min(B), maj(G)], 2)).toBe('D A Bm G D A Bm G');
    expect(changes([maj(D), maj(G), min(G), maj(A)], 4)).toBe('D G Gm A D G Gm A');
  });

  it('gives the same chords whatever the input block size', () => {
    const audio = synthesizeBand({ chords: toSynth([maj(D), maj(A), min(B), maj(G)]), bpm: BPM, sampleRate: SR, repeats: 2, ...LOUD });
    const chords = [128, 1024, 9600, audio.length].map((block) => {
      const an = createAnalyzer({ sampleRate: SR });
      for (let i = 0; i < audio.length; i += block) an.process(audio.subarray(i, i + block));
      return an.getState().segments.map((s) => chordName(s.chord)).join(' ');
    });
    expect(chords[0]).toBe('D A Bm G D A Bm G');
    expect(new Set(chords).size).toBe(1);
  });

  it('returns null chord and key on silence', () => {
    const an = createAnalyzer({ sampleRate: SR });
    an.process(new Float32Array(SR * 10));
    const st = an.getState();
    expect(st.current.chord).toBeNull();
    expect(st.key).toBeNull();
    expect(st.segments.length).toBe(0);
  });

  it('processes 1 s of 48 kHz audio well under 100 ms', () => {
    const audio = synthesizeBand({ chords: toSynth([maj(D), maj(A)]), bpm: BPM, sampleRate: SR, repeats: 2, ...LOUD });
    const an = createAnalyzer({ sampleRate: SR });
    an.process(audio.subarray(0, SR * 3)); // warm up JIT
    const t0 = performance.now();
    const secs = 4;
    for (let i = 0; i < secs; i++) an.process(audio.subarray(SR * (3 + i), SR * (4 + i)));
    const ms = (performance.now() - t0) / secs;
    console.log(`[perf] ${ms.toFixed(1)} ms per second of audio`);
    expect(ms).toBeLessThan(100);
  });
});
