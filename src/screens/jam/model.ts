import { diatonicChord, mod12, type DiatonicChord } from '../../lib/theory';

/** One slot in a progression: a scale degree (0-6), optionally forced to a dominant 7th (blues). */
export interface ProgItem { degree: number; dom?: boolean }

export interface Preset { name: string; items: ProgItem[] }

const d = (...degrees: number[]): ProgItem[] => degrees.map((degree) => ({ degree }));
const dom = (degree: number): ProgItem => ({ degree, dom: true });

export const PRESETS: Preset[] = [
  { name: 'I–V–vi–IV', items: d(0, 4, 5, 3) },
  { name: 'ii–V–I', items: d(1, 4, 0) },
  { name: 'I–vi–IV–V', items: d(0, 5, 3, 4) },
  { name: 'vi–IV–I–V', items: d(5, 3, 0, 4) },
  { name: 'I–IV–V–IV', items: d(0, 3, 4, 3) },
  {
    name: '12-bar blues',
    items: [dom(0), dom(0), dom(0), dom(0), dom(3), dom(3), dom(0), dom(0), dom(4), dom(3), dom(0), dom(4)],
  },
];

export const NUMERAL_BUTTONS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];

export interface JamChord extends DiatonicChord { dom7: boolean }

export function resolveChord(key: number, item: ProgItem, sevenths: boolean): JamChord {
  const c = diatonicChord(key, item.degree, sevenths || !!item.dom);
  if (item.dom) {
    const base = diatonicChord(key, item.degree, false).roman.replace('°', '');
    return { ...c, quality: 'dom7', roman: base.toUpperCase() + '7', dom7: true };
  }
  return { ...c, dom7: false };
}

export type Role = 'root' | 'third' | 'fifth' | 'seventh';

export function roleOf(interval: number): Role {
  const i = mod12(interval);
  if (i === 0) return 'root';
  if (i === 3 || i === 4 || i === 2 || i === 5) return 'third';
  if (i === 10 || i === 11 || i === 9) return 'seventh';
  return 'fifth';
}

export const ROLE_COLOR: Record<Role, string> = {
  root: 'var(--c-root)',
  third: 'var(--c-third)',
  fifth: 'var(--c-fifth)',
  seventh: 'var(--c-seventh)',
};

export const FUNC_COLOR = {
  tonic: 'var(--c-tonic)',
  subdominant: 'var(--c-subdominant)',
  dominant: 'var(--c-dominant)',
} as const;

export type Target = 'root' | 'third' | 'fifth' | 'seventh' | 'guide';

export const TARGETS: { id: Target; label: string; roles: Role[] }[] = [
  { id: 'root', label: 'Root', roles: ['root'] },
  { id: 'third', label: '3rd', roles: ['third'] },
  { id: 'fifth', label: '5th', roles: ['fifth'] },
  { id: 'seventh', label: '7th', roles: ['seventh'] },
  { id: 'guide', label: 'Guide tones: 3rd & 7th', roles: ['third', 'seventh'] },
];
