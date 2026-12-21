import { useEffect } from 'react';

interface Sentinel { release(): Promise<void> }

/** Keeps the screen awake while `active` is true (where the browser supports it). */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
    const acquire = async () => {
      if (!wl || cancelled) return;
      try {
        const s = await wl.request('screen');
        if (cancelled) void s.release(); else sentinel = s;
      } catch { /* denied or unsupported: ignore */ }
    };
    void acquire();
    // The lock is dropped when the tab is hidden; re-acquire on return.
    const onVis = () => { if (document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release();
    };
  }, [active]);
}
