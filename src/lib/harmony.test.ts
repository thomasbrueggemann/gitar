import { describe, expect, it } from 'vitest';
import { LIBRARY, chordToNumeral, feelChords, groupSuggestions, nameIn, parseNumeral, realize, sectionIdeas, suggestNext, FEELS } from './harmony';

const D = 2;
const names = (tonic: number, nums: string[]) => realize(tonic, nums).map((c) => nameIn(tonic, c));

describe('numerals', () => {
  it('parses major-key numerals in D', () => {
    expect(names(D, ['I', 'V', 'vi', 'IV'])).toEqual(['D', 'A', 'Bm', 'G']);
  });
  it('parses borrowed and flat numerals', () => {
    expect(names(D, ['♭VII', '♭VI', 'iv', '♭III', '♭II'])).toEqual(['C', 'Bb', 'Gm', 'F', 'Eb']);
  });
  it('parses sevenths and secondary dominants', () => {
    expect(names(D, ['ii7', 'V7', 'Imaj7', 'viiø7', 'V7/vi', 'V/V'])).toEqual(['Em7', 'A7', 'Dmaj7', 'C#m7♭5', 'F#7', 'E']);
  });
  it('round-trips chord → numeral', () => {
    for (const n of ['I', 'ii', 'iii', 'IV', 'V7', 'vi', 'vii°', '♭VII', '♭VI', 'iv', 'Imaj7', 'ii7']) {
      expect(chordToNumeral(D, parseNumeral(D, n))).toBe(n);
    }
  });
});

describe('feels', () => {
  it('builds the right diatonic chords', () => {
    const n = (id: Parameters<typeof feelChords>[1]) => feelChords(D, id).map((c) => c.numeral);
    expect(n('ionian')).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(n('mixolydian')).toEqual(['I', 'ii', 'iii°', 'IV', 'v', 'vi', '♭VII']);
    expect(n('dorian')).toEqual(['i', 'ii', '♭III', 'IV', 'v', 'vi°', '♭VII']);
    expect(n('aeolian')).toEqual(['i', 'ii°', '♭III', 'iv', 'v', '♭VI', '♭VII']);
    expect(n('lydian')).toEqual(['I', 'II', 'iii', '♯iv°', 'V', 'vi', 'vii']);
    expect(n('phrygian')).toEqual(['i', '♭II', '♭III', 'iv', 'v°', '♭VI', '♭vii']);
    expect(n('blues').slice(0, 4)).toEqual(['I7', 'ii', 'iii°', 'IV7']);
  });
  it('every feel has library entries', () => {
    for (const f of FEELS) expect(LIBRARY.some((p) => p.feel === f.id)).toBe(true);
  });
  it('every library numeral parses', () => {
    for (const p of LIBRARY) expect(() => realize(D, p.numerals)).not.toThrow();
    for (const f of FEELS) for (const s of sectionIdeas(f.id)) expect(() => realize(D, s.numerals)).not.toThrow();
  });
});

describe('suggestNext', () => {
  it('resolves V7 to I first', () => {
    const s = suggestNext(D, 'ionian', parseNumeral(D, 'V7'));
    expect(s[0].numeral).toBe('I');
  });
  it('resolves a secondary dominant to its target', () => {
    const s = suggestNext(D, 'ionian', parseNumeral(D, 'V7/vi'));
    expect(s[0].numeral).toBe('vi');
  });
  it('offers borrowed colour and tension in a major key', () => {
    const g = groupSuggestions(suggestNext(D, 'ionian', parseNumeral(D, 'I')), 10);
    expect(g.color.map((x) => x.numeral)).toContain('iv');
    expect(g.tension.length).toBeGreaterThan(0);
    expect(g.safe.map((x) => x.numeral)).toContain('IV');
  });
  it('does not lead with a diminished chord', () => {
    const cur = parseNumeral(D, 'I');
    const hist = ['I', '♭VII', 'IV', 'I'].map((n) => parseNumeral(D, n));
    const g = groupSuggestions(suggestNext(D, 'mixolydian', cur, hist));
    expect(g.safe[0].chord.quality).not.toBe('dim');
  });
  it('never suggests the current chord root', () => {
    const cur = parseNumeral(D, 'IV');
    expect(suggestNext(D, 'ionian', cur).every((x) => x.chord.root !== cur.root)).toBe(true);
  });
  it('starts at home with no current chord', () => {
    expect(suggestNext(D, 'aeolian', null)[0].numeral).toBe('i');
  });
});
