import { mod12 } from '../../lib/theory';

export interface PcStat { attempts: number; found: number; misses: number; totalMs: number; lastSeen: number }
export interface TimeStat { n: number; avgMs: number }
export interface DrillStats {
  pcs: Record<number, PcStat>;
  cells: Record<string, TimeStat>;
  pitches: Record<number, TimeStat>;
}

const KEY = 'gitar.drill.v1';

export const emptyStats = (): DrillStats => ({ pcs: {}, cells: {}, pitches: {} });

export function loadStats(): DrillStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyStats();
    const p = JSON.parse(raw) as Partial<DrillStats>;
    return { pcs: p.pcs ?? {}, cells: p.cells ?? {}, pitches: p.pitches ?? {} };
  } catch {
    return emptyStats();
  }
}

export function saveStats(s: DrillStats): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}

export function addTime(map: Record<string | number, TimeStat>, key: string | number, ms: number): void {
  const cur = map[key];
  if (!cur) map[key] = { n: 1, avgMs: ms };
  else map[key] = { n: cur.n + 1, avgMs: (cur.avgMs * cur.n + ms) / (cur.n + 1) };
}

/** Pick next pitch class, weighted toward unseen / slow / often-missed / stale ones. */
export function pickTarget(stats: DrillStats, exclude?: number): number {
  const now = Date.now();
  const weights = Array.from({ length: 12 }, (_, pc) => {
    if (pc === exclude) return 0;
    const s = stats.pcs[pc];
    if (!s || s.attempts === 0) return 5;
    const avgSec = s.found > 0 ? s.totalMs / s.found / 1000 : 10;
    const missRate = s.misses / Math.max(1, s.attempts * 4);
    const days = (now - s.lastSeen) / 86_400_000;
    return 1 + Math.min(avgSec, 15) / 3 + Math.min(missRate, 2) * 3 + Math.min(days, 7) * 0.3;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let pc = 0; pc < 12; pc++) {
    r -= weights[pc];
    if (r <= 0) return pc;
  }
  return mod12(Math.floor(Math.random() * 12));
}

/** Green (fast) to red (slow) tint for an average time in ms. */
export function heatColor(avgMs: number): string {
  const t = Math.min(1, Math.max(0, (avgMs - 2000) / 8000));
  return `hsla(${Math.round(120 * (1 - t))}, 70%, 45%, 0.5)`;
}
