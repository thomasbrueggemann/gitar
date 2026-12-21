// Turns noisy per-frame chord scores into stable chords.
//
// Two separate decisions, because they fail in different ways on a real band:
//   Root: every frame adds its score to a running total per root, and moving to another root
//     costs a fixed penalty (an online Viterbi path). A clear change switches fast; a passing
//     note or a noisy frame never collects enough evidence to pay for the move.
//   Type: power / 7th is judged on evidence averaged over the chord, so Bm, Bm7 and B5
//     readings become one chord whose label is refined, not three chords. Major <-> minor
//     collects evidence like the root does, because G -> Gm is a real change worth showing.

import { NQ, QUALS, chordIndex, type Qual } from './chords';

const MAJ = QUALS.indexOf('maj');
const MIN = QUALS.indexOf('min');
const SEVENTHS: Record<'maj' | 'min', Qual[]> = { maj: ['dom7', 'maj7'], min: ['min7'] };

const TYPE_TAU = 1.2; // s, memory of the chord-type evidence
const MODE_PENALTY = 0.05; // score-seconds of evidence needed to flip major <-> minor
const SEVENTH_MARGIN = 0.03; // a 7th must beat the plain triad by this much on average
const MODE_CHANGE_MIN = 1.2; // s; a later major <-> minor flip is a real change (e.g. G -> Gm)

export interface StableChord { root: number; qual: Qual; since: number }

export interface DecisionStep {
  chord: StableChord;
  /** 'new' = a chord change, 'refined' = same chord with a corrected type, 'same' = no change. */
  event: 'new' | 'refined' | 'same';
}

export class ChordDecider {
  private penalty: number;
  private total = new Float64Array(12);
  private entered = new Float64Array(12);
  private typeAvg = new Float64Array(NQ);
  private thirdAvg = 0;
  private weight = 0;
  /** 0 = settled on the current mode, MODE_PENALTY = flip it. */
  private modeDoubt = 0;
  private minor = false;
  private cur: StableChord | null = null;

  /** `penalty` is in score-seconds: a lead of 0.2 must last penalty / 0.2 seconds. */
  constructor(penalty: number) {
    this.penalty = penalty;
  }

  reset(): void {
    this.total.fill(0);
    this.entered.fill(0);
    this.cur = null;
    this.clearType();
  }

  private clearType(): void {
    this.typeAvg.fill(0);
    this.thirdAvg = 0;
    this.weight = 0;
    this.modeDoubt = 0;
  }

  /** `scores` from scoreChords, `chroma` normalised to max 1. */
  step(scores: ArrayLike<number>, chroma: ArrayLike<number>, now: number, dt: number): DecisionStep {
    const { total, entered, penalty } = this;
    const first = this.cur === null;

    let top = 0;
    for (let r = 1; r < 12; r++) if (total[r] > total[top]) top = r;
    const floor = total[top] - penalty;
    for (let r = 0; r < 12; r++) {
      let s = 0;
      for (let q = 0; q < NQ; q++) s = Math.max(s, scores[chordIndex(r, q)]);
      if (total[r] <= floor) { total[r] = floor; entered[r] = now; }
      total[r] += s * dt;
    }
    let best = 0;
    for (let r = 1; r < 12; r++) if (total[r] > total[best]) best = r;
    const max = total[best];
    for (let r = 0; r < 12; r++) total[r] -= max; // keep the numbers bounded

    if (!this.cur || best !== this.cur.root) {
      // The loser starts again from the bottom, so noise can't bounce straight back.
      for (let r = 0; r < 12; r++) if (r !== best) total[r] = Math.min(total[r], -penalty);
      this.clearType();
      this.addType(best, scores, chroma, dt);
      this.cur = { root: best, qual: this.pickType(null), since: first ? now : entered[best] };
      return { chord: this.cur, event: 'new' };
    }

    this.addType(best, scores, chroma, dt);
    const prev = this.cur.qual;
    const qual = this.pickType(prev);
    if (qual === prev) return { chord: this.cur, event: 'same' };
    const flipped = isMinor(prev) !== isMinor(qual) && prev !== 'power' && qual !== 'power';
    if (flipped && now - this.cur.since > MODE_CHANGE_MIN) {
      this.cur = { root: best, qual, since: now };
      return { chord: this.cur, event: 'new' };
    }
    this.cur = { ...this.cur, qual };
    return { chord: this.cur, event: 'refined' };
  }

  private addType(root: number, scores: ArrayLike<number>, chroma: ArrayLike<number>, dt: number): void {
    // Exact mean at first, turning into a leaky one with TYPE_TAU memory.
    this.weight = Math.min(this.weight + dt, TYPE_TAU);
    const a = Math.min(1, dt / this.weight);
    for (let q = 0; q < NQ; q++) this.typeAvg[q] += a * (scores[chordIndex(root, q)] - this.typeAvg[q]);
    const lead = scores[chordIndex(root, MIN)] - scores[chordIndex(root, MAJ)];
    if (this.weight <= 0.25) {
      this.minor = this.typeAvg[MIN] > this.typeAvg[MAJ]; // still making up our mind
    } else {
      this.modeDoubt = Math.max(0, this.modeDoubt + (this.minor ? -lead : lead) * dt);
      if (this.modeDoubt >= MODE_PENALTY) { this.minor = !this.minor; this.modeDoubt = 0; this.typeAvg.set(Array.from({ length: NQ }, (_, q) => scores[chordIndex(root, q)])); }
    }
    const third = Math.max(chroma[(root + 3) % 12], chroma[(root + 4) % 12]);
    const base = Math.max(chroma[root], chroma[(root + 7) % 12]) || 1;
    this.thirdAvg += a * (Math.min(1.5, third / base) - this.thirdAvg);
  }

  private pickType(prev: Qual | null): Qual {
    const t = this.typeAvg;
    // No clear third means a power chord. Harder to leave a triad than to stay in it.
    if (this.thirdAvg < (prev === null ? 0.35 : prev === 'power' ? 0.42 : 0.25)) return 'power';
    const triad: 'maj' | 'min' = this.minor ? 'min' : 'maj';
    let best: Qual = triad;
    let bestScore = t[QUALS.indexOf(triad)];
    for (const q of SEVENTHS[triad]) {
      const s = t[QUALS.indexOf(q)] - (q === prev ? 0 : SEVENTH_MARGIN);
      if (s > bestScore) { best = q; bestScore = s; }
    }
    return best;
  }
}

const isMinor = (q: Qual) => q === 'min' || q === 'min7';
