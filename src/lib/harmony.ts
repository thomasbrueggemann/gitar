// Harmony engine: modes ("feels"), Roman-numeral parsing, a progression library,
// and next-chord suggestions. Numerals are always relative to the tonic using the
// MAJOR scale as reference, so minor-key progressions are written i, bIII, bVI, bVII.

import { CHORD_QUALITIES, chordName, chordTones, keyPrefersFlats, mod12, type Chord } from './theory';

type Quality = keyof typeof CHORD_QUALITIES;

// ---------------------------------------------------------------------------
// Feels (modes)

export type FeelId = 'ionian' | 'mixolydian' | 'dorian' | 'aeolian' | 'lydian' | 'phrygian' | 'blues';

export interface Feel {
  id: FeelId;
  name: string; // user-facing
  mode: string; // theory name
  scale: number[];
  description: string;
  /** Scale for the lead player over the whole thing. */
  soloScale: string;
}

export const FEELS: Feel[] = [
  { id: 'ionian', name: 'Bright & happy', mode: 'Major (Ionian)', scale: [0, 2, 4, 5, 7, 9, 11],
    description: 'Pop, singalong, feel-good. Everything resolves home cleanly.', soloScale: 'major scale or major pentatonic' },
  { id: 'mixolydian', name: 'Rock & anthemic', mode: 'Mixolydian', scale: [0, 2, 4, 5, 7, 9, 10],
    description: 'Major, but with a ♭7. Classic rock swagger: big open chords, the ♭VII instead of V.', soloScale: 'Mixolydian, or major pentatonic plus the ♭7' },
  { id: 'dorian', name: 'Groovy & funky', mode: 'Dorian', scale: [0, 2, 3, 5, 7, 9, 10],
    description: 'Minor, but with a bright major IV. Funk, soul, jam vamps that never get gloomy.', soloScale: 'Dorian, or minor pentatonic with the 6th' },
  { id: 'aeolian', name: 'Dark & epic', mode: 'Natural minor (Aeolian)', scale: [0, 2, 3, 5, 7, 8, 10],
    description: 'Minor key. Melancholy, cinematic, heavy. The ♭VI and ♭VII give the big "epic" lift.', soloScale: 'natural minor or minor pentatonic' },
  { id: 'lydian', name: 'Dreamy & floaty', mode: 'Lydian', scale: [0, 2, 4, 6, 7, 9, 11],
    description: 'Major with a raised 4th. Spacey, film-score, shoegaze. The major II chord is the signature.', soloScale: 'Lydian (major scale with ♯4)' },
  { id: 'phrygian', name: 'Heavy & Spanish', mode: 'Phrygian', scale: [0, 1, 3, 5, 7, 8, 10],
    description: 'Minor with a ♭2. Metal riffs and flamenco: the half-step ♭II–i is the whole sound.', soloScale: 'Phrygian (or Phrygian dominant for a Spanish flavour)' },
  { id: 'blues', name: 'Bluesy', mode: 'Blues (dominant 7ths)', scale: [0, 2, 4, 5, 7, 9, 10],
    description: 'Every chord is a dominant 7th. Shuffle, boogie, blues-rock.', soloScale: 'minor pentatonic / blues scale (mix in major pentatonic over I)' },
];

export const feelById = (id: FeelId) => FEELS.find((f) => f.id === id)!;

function triadQuality(third: number, fifth: number): Quality {
  if (third === 4 && fifth === 7) return 'maj';
  if (third === 3 && fifth === 7) return 'min';
  if (third === 3 && fifth === 6) return 'dim';
  if (third === 4 && fifth === 8) return 'aug';
  return 'maj';
}

function seventhQuality(triad: Quality, seventh: number): Quality {
  if (triad === 'maj') return seventh === 11 ? 'maj7' : 'dom7';
  if (triad === 'min') return 'min7';
  if (triad === 'dim') return 'm7b5';
  return triad;
}

export interface DegreeChord extends Chord { numeral: string; offset: number }

/** The seven chords built on the feel's scale, relative to tonic. */
export function feelChords(tonic: number, feelId: FeelId, sevenths = false): DegreeChord[] {
  const feel = feelById(feelId);
  const s = feel.scale;
  return s.map((deg, i) => {
    const third = mod12(s[(i + 2) % 7] - deg);
    const fifth = mod12(s[(i + 4) % 7] - deg);
    const seventh = mod12(s[(i + 6) % 7] - deg);
    let quality = triadQuality(third, fifth);
    if (feelId === 'blues' && quality === 'maj' && [0, 5, 7].includes(deg)) quality = 'dom7';
    else if (sevenths) quality = seventhQuality(quality, seventh);
    const chord = { root: mod12(tonic + deg), quality };
    return { ...chord, offset: deg, numeral: chordToNumeral(tonic, chord) };
  });
}

// ---------------------------------------------------------------------------
// Roman numerals

const BASE_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MAJOR_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
/** Spelling for each semitone offset from tonic. */
const OFFSET_SPELLING: [string, number][] = [
  ['', 0], ['♭', 1], ['', 1], ['♭', 2], ['', 2], ['', 3], ['♯', 3], ['', 4], ['♭', 5], ['', 5], ['♭', 6], ['', 6],
];

const MINORISH: Quality[] = ['min', 'dim', 'min7', 'm7b5'];

function qualitySuffix(q: Quality): string {
  switch (q) {
    case 'dim': return '°';
    case 'aug': return '+';
    case 'maj7': return 'maj7';
    case 'min7': return '7';
    case 'dom7': return '7';
    case 'm7b5': return 'ø7';
    case 'sus2': return 'sus2';
    case 'sus4': return 'sus4';
    default: return '';
  }
}

export function chordToNumeral(tonic: number, c: Chord): string {
  const off = mod12(c.root - tonic);
  const [acc, idx] = OFFSET_SPELLING[off];
  let n = BASE_NUMERALS[idx];
  if (MINORISH.includes(c.quality as Quality)) n = n.toLowerCase();
  return acc + n + qualitySuffix(c.quality as Quality);
}

const NUMERAL_RE = /^([b♭#♯]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|ø|\+)?(maj7|7|sus2|sus4)?$/;

/** Parse "bVII", "iv", "V7", "viiø7", "V7/vi" etc. relative to tonic. */
export function parseNumeral(tonic: number, numeral: string): Chord {
  const [main, target] = numeral.split('/');
  let base = tonic;
  if (target) base = parseNumeral(tonic, target).root;
  const m = NUMERAL_RE.exec(main.trim());
  if (!m) throw new Error(`Bad numeral: ${numeral}`);
  const [, acc, rn, mark, suffix] = m;
  const idx = BASE_NUMERALS.indexOf(rn.toUpperCase());
  let off = MAJOR_OFFSETS[idx];
  if (acc === 'b' || acc === '♭') off -= 1;
  if (acc === '#' || acc === '♯') off += 1;
  const lower = rn === rn.toLowerCase();
  let quality: Quality = lower ? 'min' : 'maj';
  if (mark === '°') quality = 'dim';
  if (mark === '+') quality = 'aug';
  if (mark === 'ø') quality = 'm7b5';
  if (suffix === '7') quality = quality === 'maj' ? 'dom7' : quality === 'min' ? 'min7' : 'm7b5';
  if (suffix === 'maj7') quality = 'maj7';
  if (suffix === 'sus2' || suffix === 'sus4') quality = suffix;
  return { root: mod12(base + off), quality };
}

/** Chord name in the key's preferred spelling. */
export function nameIn(tonic: number, c: Chord): string {
  return chordName(c, keyPrefersFlats(tonic) || [1, 3, 8, 10].includes(mod12(c.root - tonic)));
}

// ---------------------------------------------------------------------------
// Progression library

export interface LibraryProgression {
  id: string;
  name: string;
  feel: FeelId;
  numerals: string[];
  /** What it sounds/feels like, in plain words. */
  vibe: string;
  /** Why it works, one or two sentences of theory. */
  why: string;
  /** A concrete idea for taking it further. */
  twist: string;
  tags: ('loop' | 'vamp' | 'cadence' | 'form')[];
}

export const LIBRARY: LibraryProgression[] = [
  // Bright & happy
  { id: 'axis', name: 'The pop workhorse', feel: 'ionian', numerals: ['I', 'V', 'vi', 'IV'], tags: ['loop'],
    vibe: 'Uplifting, singalong, endlessly loopable.',
    why: 'Home → tension (V) → the sad relative minor (vi) → the warm IV that leads back home. Each chord shares notes with the next.',
    twist: 'Start the loop on vi instead (vi–IV–I–V) and the same chords turn moody.' },
  { id: 'doowop', name: '50s / doo-wop', feel: 'ionian', numerals: ['I', 'vi', 'IV', 'V'], tags: ['loop'],
    vibe: 'Nostalgic, sweet, ballad-y.',
    why: 'Roots fall by thirds (I→vi→IV) and then V pulls strongly back to I.',
    twist: 'Swap IV for ii (I–vi–ii–V) for a jazzier, smoother turnaround.' },
  { id: 'plagal-lift', name: 'Open-road', feel: 'ionian', numerals: ['I', 'IV', 'vi', 'V'], tags: ['loop'],
    vibe: 'Driving, hopeful, good for a chorus.',
    why: 'I→IV is the "amen" move; vi→V climbs back up by step, leaving you hanging on V wanting home.',
    twist: 'Hold the V for two bars at the end of a section for a big build.' },
  { id: 'pachelbel', name: 'Canon walk', feel: 'ionian', numerals: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'], tags: ['loop'],
    vibe: 'Stately, emotional, a long arc.',
    why: 'The bass walks steadily down (I-V-vi-iii-IV), so it feels inevitable even over eight chords.',
    twist: 'Play the bass line on its own first; the band will hear where it is going.' },
  { id: 'circle', name: 'Circle back home', feel: 'ionian', numerals: ['vi', 'ii', 'V', 'I'], tags: ['cadence', 'loop'],
    vibe: 'Smooth, satisfying, slightly jazzy.',
    why: 'Every root falls by a fifth: the strongest pull there is in tonal music.',
    twist: 'Play them as 7th chords (vi7–ii7–V7–Imaj7) for instant jazz.' },
  { id: 'ii-v-i', name: 'Jazz turnaround', feel: 'ionian', numerals: ['ii7', 'V7', 'Imaj7', 'Imaj7'], tags: ['cadence'],
    vibe: 'Sophisticated, resolved, lounge-y.',
    why: 'ii (pre-dominant) → V7 (dominant, with a tritone that wants to resolve) → I (home).',
    twist: 'Replace V7 with ♭II7 (tritone sub) for a slinky chromatic bass line.' },
  { id: 'borrowed-iv', name: 'Bittersweet', feel: 'ionian', numerals: ['I', 'IV', 'iv', 'I'], tags: ['cadence', 'loop'],
    vibe: 'Warm then suddenly wistful, a lump-in-the-throat moment.',
    why: 'iv is borrowed from the parallel minor; one note drops a half step (the 6th → ♭6) and the mood flips.',
    twist: 'Use iv right before the last chorus to make the return to I feel huge.' },
  { id: 'mediant', name: 'Chromatic drama', feel: 'ionian', numerals: ['I', 'III', 'IV', 'iv'], tags: ['loop'],
    vibe: 'Cinematic, brooding, alt-rock ballad.',
    why: 'Major III is a chromatic surprise (it\'s V of vi), then IV→iv slides a note down a half step.',
    twist: 'Let the guitar hold one note that is common to all four chords as a drone on top.' },
  { id: 'country', name: 'Three-chord rocker', feel: 'ionian', numerals: ['I', 'IV', 'V', 'IV'], tags: ['loop'],
    vibe: 'Simple, punchy, bar-band energy.',
    why: 'The three primary chords cover tonic, subdominant and dominant: every note of the scale.',
    twist: 'Play it with power chords and push the V a beat early for drive.' },

  // Rock & anthemic
  { id: 'mixo-rock', name: 'Classic rock ♭VII', feel: 'mixolydian', numerals: ['I', '♭VII', 'IV', 'I'], tags: ['loop'],
    vibe: 'Swaggering, big, stadium rock.',
    why: '♭VII–IV–I is a "double plagal" cadence: two falling fourths that land home without any V.',
    twist: 'Try it as a riff: I for two bars, then ♭VII and IV one bar each.' },
  { id: 'mixo-vamp', name: 'Two-chord rock vamp', feel: 'mixolydian', numerals: ['I', '♭VII'], tags: ['vamp'],
    vibe: 'Hypnotic, jammy, never resolves too hard.',
    why: 'The ♭VII is the mode\'s signature; bouncing between it and I keeps you in Mixolydian.',
    twist: 'Add IV occasionally (I–♭VII–IV–♭VII) when the jam needs to open up.' },
  { id: 'mixo-lift', name: 'Anthem lift', feel: 'mixolydian', numerals: ['IV', 'I', '♭VII', 'I'], tags: ['loop'],
    vibe: 'Triumphant, chorus-ready.',
    why: 'Starting on IV builds anticipation; ♭VII acts like a softer dominant on the way home.',
    twist: 'Use this for the chorus after a I–♭VII verse vamp.' },
  { id: 'mixo-v', name: 'Rock with a twist', feel: 'mixolydian', numerals: ['I', 'v', 'IV', 'I'], tags: ['loop'],
    vibe: 'Laid-back, 60s psych.',
    why: 'In Mixolydian the v is minor, which takes the sting out of the dominant.',
    twist: 'Hold the v for longer and let the bass walk down to IV.' },

  // Groovy & funky
  { id: 'dorian-vamp', name: 'Funk vamp', feel: 'dorian', numerals: ['i7', 'IV7'], tags: ['vamp'],
    vibe: 'Groovy, Latin-funk, made for long solos.',
    why: 'The major IV in a minor key is the Dorian fingerprint: its 3rd is the bright natural 6th.',
    twist: 'Play the i7 for 3 bars and the IV7 for 1 to give it a breathing pattern.' },
  { id: 'dorian-rock', name: 'Dorian rock', feel: 'dorian', numerals: ['i', '♭III', 'IV', 'i'], tags: ['loop'],
    vibe: 'Dark but uplifting, 70s rock.',
    why: 'i→♭III→IV climbs, and the major IV keeps it from sounding sad.',
    twist: 'Replace the last i with ♭VII for a loop that never quite lands.' },
  { id: 'dorian-ii', name: 'Soul vamp', feel: 'dorian', numerals: ['i7', 'ii7'], tags: ['vamp'],
    vibe: 'Smooth, neo-soul, head-nodding.',
    why: 'The two chords are a whole step apart and share most notes, so it just floats.',
    twist: 'Slide into each chord from a half step above for a slick neo-soul feel.' },

  // Dark & epic
  { id: 'epic', name: 'Epic minor', feel: 'aeolian', numerals: ['i', '♭VI', '♭III', '♭VII'], tags: ['loop'],
    vibe: 'Cinematic, emotional, anthemic minor.',
    why: 'The same chords as the pop workhorse, but seen from the minor tonic. ♭VI and ♭VII are big major chords in a minor key.',
    twist: 'Use ♭VI–♭VII–i as a climax: two major chords rising by step into the minor tonic.' },
  { id: 'climb', name: 'The climb', feel: 'aeolian', numerals: ['i', '♭VII', '♭VI', '♭VII'], tags: ['loop'],
    vibe: 'Brooding, rock ballad, slow build.',
    why: 'A rocking step motion around the tonic. Nothing resolves, so it can build forever.',
    twist: 'End a section on ♭VI–♭VII–i with everyone hitting the i together.' },
  { id: 'andalusian', name: 'Andalusian descent', feel: 'aeolian', numerals: ['i', '♭VII', '♭VI', 'V'], tags: ['loop'],
    vibe: 'Dramatic, flamenco, surf-rock descent.',
    why: 'The bass walks down four steps; the final V is major (borrowed from harmonic minor) so it yanks back to i.',
    twist: 'Lead players: switch to Phrygian dominant over the V.' },
  { id: 'minor-cadence', name: 'Minor with real V', feel: 'aeolian', numerals: ['i', 'iv', 'V7', 'i'], tags: ['cadence'],
    vibe: 'Classical, tense, dark resolution.',
    why: 'Natural minor\'s v is weak; making it major V7 adds a leading tone a half step under the root.',
    twist: 'Put ♭VI before the V (i–♭VI–V7–i) for a darker approach.' },
  { id: 'sad-loop', name: 'Sad loop', feel: 'aeolian', numerals: ['i', 'iv', '♭VII', '♭III'], tags: ['loop'],
    vibe: 'Melancholy, indie, falling-in-fourths.',
    why: 'Every root moves up a fourth, the same pull as the jazz circle, but in minor.',
    twist: 'Continue the cycle: ♭III → ♭VI → ii° → V → i for a long journey.' },

  // Dreamy
  { id: 'lydian-vamp', name: 'Floating vamp', feel: 'lydian', numerals: ['I', 'II'], tags: ['vamp'],
    vibe: 'Weightless, film-score, wonder.',
    why: 'The major II contains the ♯4, the note that makes Lydian sound lifted.',
    twist: 'Play the I as Imaj7 and let it ring; the ♯4 in the II chord does all the work.' },
  { id: 'lydian-loop', name: 'Shoegaze loop', feel: 'lydian', numerals: ['I', 'II', 'vi', 'I'], tags: ['loop'],
    vibe: 'Dreamy, washy, hopeful.',
    why: 'II → vi is a falling fifth, so the loop has motion without ever using V.',
    twist: 'Drown it in delay and hold each chord for two bars.' },

  // Heavy / Spanish
  { id: 'phrygian-riff', name: 'Metal half-step', feel: 'phrygian', numerals: ['i', '♭II'], tags: ['vamp'],
    vibe: 'Menacing, heavy, riff-based.',
    why: 'The ♭II is a half step above the tonic; that tiny distance is pure tension.',
    twist: 'Chug the i on the low string and stab the ♭II on the off-beats.' },
  { id: 'phrygian-spanish', name: 'Flamenco cadence', feel: 'phrygian', numerals: ['iv', '♭III', '♭II', 'I'], tags: ['cadence'],
    vibe: 'Spanish, fiery, dramatic.',
    why: 'The Andalusian descent seen from its last chord: the major I at the end is the Phrygian-dominant home.',
    twist: 'Strum the final chord with a rasgueado flourish and hold it.' },

  // Bluesy
  { id: '12bar', name: '12-bar blues', feel: 'blues',
    numerals: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'], tags: ['form'],
    vibe: 'The blues. Every band knows it.',
    why: 'Three dominant chords, each a fourth apart. The last V7 is the "turnaround" back to the top.',
    twist: 'Quick change: play IV7 in bar 2 as well.' },
  { id: 'minor-blues', name: 'Minor blues', feel: 'aeolian',
    numerals: ['i7', 'i7', 'i7', 'i7', 'iv7', 'iv7', 'i7', 'i7', '♭VI7', 'V7', 'i7', 'V7'], tags: ['form'],
    vibe: 'Slow, smoky, late-night.',
    why: '12-bar form with minor i and iv; ♭VI7 → V7 is a chromatic slide into the turnaround.',
    twist: 'Solo with minor pentatonic, adding the 9th over the i7.' },
  { id: 'blues-8', name: 'Quick 8-bar', feel: 'blues', numerals: ['I7', 'V7', 'IV7', 'IV7', 'I7', 'V7', 'I7', 'V7'], tags: ['form'],
    vibe: 'Brisk, gospel-tinged blues.',
    why: 'A shorter blues: the chords change every bar so it feels busier.',
    twist: 'Add a VI7 before the last V7 (I7–VI7–ii7–V7) for a ragtime turnaround.' },
];

export function libraryFor(feel: FeelId): LibraryProgression[] {
  return LIBRARY.filter((p) => p.feel === feel);
}

export function realize(tonic: number, numerals: string[]): Chord[] {
  return numerals.map((n) => parseNumeral(tonic, n));
}

// ---------------------------------------------------------------------------
// Next-chord suggestions

export type SuggestionKind = 'home' | 'safe' | 'color' | 'tension' | 'surprise';

export const KIND_INFO: Record<SuggestionKind, { label: string; blurb: string }> = {
  home: { label: 'Go home', blurb: 'Resolve to the tonic.' },
  safe: { label: 'Safe moves', blurb: 'Chords that belong to the key. Always work.' },
  color: { label: 'Add colour', blurb: 'Borrowed from a neighbouring mode. Changes the mood for a moment.' },
  tension: { label: 'Build tension', blurb: 'Dominant chords that pull hard toward a target.' },
  surprise: { label: 'Surprise', blurb: 'Outside the key. Use once, then come back.' },
};

export interface Suggestion {
  chord: Chord;
  numeral: string;
  kind: SuggestionKind;
  reason: string;
  score: number;
}

const sameChord = (a: Chord, b: Chord) => a.root === b.root && a.quality === b.quality;
const isDominant = (c: Chord) => c.quality === 'dom7' || c.quality === 'maj';

function commonTones(a: Chord, b: Chord): number {
  const tb = new Set(chordTones(b));
  return chordTones(a).filter((t) => tb.has(t)).length;
}

function motionReason(from: Chord, to: Chord): { bonus: number; text: string } {
  const d = mod12(to.root - from.root);
  if (d === 5) return { bonus: 3, text: 'root falls a fifth, the strongest, most natural move' };
  if (d === 7) return { bonus: 1.5, text: 'root rises a fifth, open and lifting' };
  if (d === 2) return { bonus: 1.5, text: 'steps up a tone, smooth and climbing' };
  if (d === 10) return { bonus: 1.5, text: 'steps down a tone, relaxed' };
  if (d === 3 || d === 4 || d === 8 || d === 9) {
    const ct = commonTones(from, to);
    return { bonus: 1 + ct * 0.5, text: ct >= 2 ? `shares ${ct} notes, a soft, seamless change` : 'moves by a third, a colour shift' };
  }
  if (d === 1 || d === 11) return { bonus: 0.5, text: 'half-step slide, dramatic' };
  return { bonus: 0, text: 'tritone jump, very unsettled' };
}

interface Candidate { chord: Chord; kind: SuggestionKind; why: string; target?: Chord; numeral?: string }

/** Borrowed chords per feel: [numeral, explanation]. */
const BORROWED: Record<FeelId, [string, string][]> = {
  ionian: [['iv', 'minor iv from the parallel minor: instantly wistful'], ['♭VII', '♭VII from Mixolydian: rock swagger'],
    ['♭VI', '♭VI from minor: big and cinematic'], ['♭III', '♭III from minor: bluesy, bold']],
  mixolydian: [['iv', 'minor iv: a melancholy shade'], ['♭VI', '♭VI: epic lift into ♭VII–I'], ['V', 'major V: a firmer pull home than v'], ['♭III', '♭III: bluesy']],
  dorian: [['V7', 'major V7 from harmonic minor: a hard pull home'], ['♭VI', '♭VI from Aeolian: darker'], ['iv', 'minor iv: more sombre than Dorian\'s IV']],
  aeolian: [['V7', 'major V7 from harmonic minor: a real leading tone'], ['IV', 'major IV from Dorian: a ray of light'], ['♭II', '♭II from Phrygian: dark and exotic']],
  lydian: [['IV', 'plain IV: brings it back to earth'], ['♭VII', '♭VII: rock colour']],
  phrygian: [['I', 'major I (Phrygian dominant): Spanish brightness'], ['iv', 'minor iv: classic dark move'], ['V', 'major V: a tense pull']],
  blues: [['iv7', 'minor iv7: gospel-blues sadness'], ['♭VII7', '♭VII7: backdoor route home'], ['♭III7', '♭III7: chromatic walk-up']],
};

function candidates(tonic: number, feelId: FeelId, sevenths: boolean): Candidate[] {
  const diatonic = feelChords(tonic, feelId, sevenths);
  const out: Candidate[] = [];
  diatonic.forEach((c, i) => {
    out.push({ chord: c, kind: i === 0 ? 'home' : 'safe', why: i === 0 ? 'the tonic' : 'in the key' });
  });
  for (const [num, why] of BORROWED[feelId]) {
    const chord = parseNumeral(tonic, num);
    if (!diatonic.some((d) => sameChord(d, chord))) out.push({ chord, kind: 'color', why });
  }
  // Secondary dominants for diatonic major/minor chords (not the tonic, which is "V" itself).
  diatonic.forEach((target, i) => {
    if (i === 0 || target.quality === 'dim' || target.quality === 'm7b5') return;
    const dom: Chord = { root: mod12(target.root + 7), quality: 'dom7' };
    if (out.some((o) => sameChord(o.chord, dom))) return;
    out.push({ chord: dom, kind: 'tension', why: `V7 of ${target.numeral}: leans hard into ${target.numeral}`, target, numeral: `V7/${target.numeral}` });
  });
  // The tonic's own dominant if the feel doesn't already have it as dom7.
  const v7: Chord = { root: mod12(tonic + 7), quality: 'dom7' };
  if (!out.some((o) => sameChord(o.chord, v7))) out.push({ chord: v7, kind: 'tension', why: 'V7: the strongest pull home', target: diatonic[0] });
  // Chromatic mediants & surprises.
  const surprises: [string, string][] = [['III', 'major III: a chromatic jolt'], ['♭VI', 'chromatic mediant: cinematic shift'],
    ['VI', 'major VI: bright, unexpected lift'], ['♭II', 'Neapolitan ♭II: dramatic, operatic']];
  for (const [num, why] of surprises) {
    const chord = parseNumeral(tonic, num);
    if (!out.some((o) => o.chord.root === chord.root)) out.push({ chord, kind: 'surprise', why });
  }
  return out;
}

/**
 * Suggest where to go from `current`. `history` is the progression so far
 * (most recent last), used to avoid ping-ponging.
 */
export function suggestNext(tonic: number, feelId: FeelId, current: Chord | null, history: Chord[] = [], sevenths = false): Suggestion[] {
  const cands = candidates(tonic, feelId, sevenths);
  const tonicChord = cands[0].chord;
  if (!current) {
    return cands.filter((c) => c.kind === 'home' || c.kind === 'safe').map((c, i) => ({
      chord: c.chord, numeral: chordToNumeral(tonic, c.chord), kind: c.kind,
      reason: i === 0 ? 'start at home so everyone hears the key' : c.why, score: i === 0 ? 10 : 5 - i * 0.1,
    }));
  }
  // Is the current chord a dominant pointing somewhere?
  const currentTarget = cands.find((c) => c.target && sameChord(c.chord, current))?.target
    ?? (isDominant(current) && mod12(current.root - tonic) === 7 ? tonicChord : undefined);
  const prev = history.length >= 2 ? history[history.length - 2] : null;

  const out: Suggestion[] = [];
  for (const c of cands) {
    if (c.chord.root === current.root) continue;
    const m = motionReason(current, c.chord);
    let score = m.bonus + { home: 2, safe: 2, color: 1, tension: 0.5, surprise: -0.5 }[c.kind];
    let reason = `${c.why}; ${m.text}`;
    if (currentTarget && c.chord.root === currentTarget.root) {
      score += 6;
      reason = `resolves the tension of ${chordToNumeral(tonic, current)}; ${m.text}`;
    }
    if (c.kind === 'home' && history.length >= 3) { score += 1.5; reason = `back home to close the phrase; ${m.text}`; }
    // Diminished/augmented chords are passing colour, rarely what a jamming band wants first.
    if (['dim', 'm7b5', 'aug'].includes(c.chord.quality)) score -= 2.5;
    if (prev && sameChord(prev, c.chord)) score -= 1.5; // avoid A-B-A ping-pong
    if (c.kind === 'tension' && c.target && sameChord(c.target, current)) score -= 2; // V/x right after x is odd
    out.push({ chord: c.chord, numeral: c.numeral ?? chordToNumeral(tonic, c.chord), kind: c.kind, reason, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Group suggestions by kind, keeping the best `perKind` of each. */
export function groupSuggestions(s: Suggestion[], perKind = 4): Record<SuggestionKind, Suggestion[]> {
  const g: Record<SuggestionKind, Suggestion[]> = { home: [], safe: [], color: [], tension: [], surprise: [] };
  for (const x of s) if (g[x.kind].length < perKind) g[x.kind].push(x);
  return g;
}

// ---------------------------------------------------------------------------
// Section ideas: "we've got a verse, now what?"

export interface SectionIdea { name: string; numerals: string[]; feel: FeelId; tonicShift: number; why: string }

export function sectionIdeas(feelId: FeelId): SectionIdea[] {
  const minor = ['aeolian', 'dorian', 'phrygian'].includes(feelId);
  const ideas: SectionIdea[] = minor
    ? [
        { name: 'Go to the relative major', numerals: ['♭III', '♭VII', '♭VI', '♭VII'], feel: feelId, tonicShift: 0,
          why: 'Centre on ♭III: same notes, but suddenly major and hopeful. Great chorus contrast.' },
        { name: 'Epic climb', numerals: ['♭VI', '♭VII', 'i', 'i'], feel: feelId, tonicShift: 0,
          why: 'Two major chords stepping up into the tonic: a classic pre-chorus or outro build.' },
        { name: 'Tension bridge', numerals: ['iv', 'iv', 'V7', 'V7'], feel: feelId, tonicShift: 0,
          why: 'Sit on iv, then hang on V7 so the return to i hits hard.' },
      ]
    : [
        { name: 'Start the chorus on IV', numerals: ['IV', 'I', 'V', 'vi'], feel: feelId, tonicShift: 0,
          why: 'Beginning away from home makes the chorus feel like it lifts off.' },
        { name: 'Relative-minor bridge', numerals: ['vi', 'iii', 'IV', 'V'], feel: feelId, tonicShift: 0,
          why: 'Centre on vi for contrast; ending on V sets up the return home.' },
        { name: 'Borrowed-chord lift', numerals: ['♭VI', '♭VII', 'I', 'I'], feel: feelId, tonicShift: 0,
          why: 'Two chords from the parallel minor rising into I: the "triumphant ending" sound.' },
      ];
  ideas.push({ name: 'Key change up a step', numerals: minor ? ['i', '♭VI', '♭III', '♭VII'] : ['I', 'V', 'vi', 'IV'], feel: feelId, tonicShift: 2,
    why: 'Same progression, everything up two frets. The cheesiest, most effective last-chorus trick.' });
  return ideas;
}
