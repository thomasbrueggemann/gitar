import { describe, expect, it } from 'vitest';
import { CHORD_QUALITIES, STANDARD_TUNING, chordTones, mod12, type Chord } from './theory';
import { getVoicings } from './voicings';

describe('getVoicings', () => {
  for (const quality of Object.keys(CHORD_QUALITIES)) {
    for (let root = 0; root < 12; root++) {
      const chord: Chord = { root, quality };
      it(`${root}:${quality}`, () => {
        const vs = getVoicings(chord);
        expect(vs.length).toBeGreaterThan(0);
        const tones = chordTones(chord);
        const seen = new Set<string>();
        for (const v of vs) {
          const key = v.frets.join(',');
          expect(seen.has(key)).toBe(false);
          seen.add(key);
          expect(v.frets).toHaveLength(6);
          const pcs = new Set<number>();
          v.frets.forEach((f, s) => {
            if (f !== null) pcs.add(mod12(STANDARD_TUNING[s] + f));
          });
          for (const pc of pcs) expect(tones, `${v.name} ${key}`).toContain(pc);
          expect(pcs.has(chord.root), `root in ${v.name} ${key}`).toBe(true);
          if (!v.name.startsWith('Power')) {
            expect(pcs.has(tones[1]), `3rd/sus in ${v.name} ${key}`).toBe(true);
          }
          const fretted = v.frets.filter((f): f is number => f !== null && f > 0);
          if (fretted.length) expect(Math.max(...fretted) - Math.min(...fretted)).toBeLessThanOrEqual(4);
          expect(Math.min(...v.frets.filter((f): f is number => f !== null))).toBeGreaterThanOrEqual(0);
          if (v.barre) {
            for (let s = v.barre.fromString; s <= v.barre.toString; s++) {
              expect(v.frets[s]).not.toBeNull();
              expect(v.frets[s]!).toBeGreaterThanOrEqual(v.barre.fret);
            }
          }
        }
      });
    }
  }
});
