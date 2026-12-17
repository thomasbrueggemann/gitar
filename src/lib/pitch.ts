import { useEffect, useRef, useState } from 'react';
import { PitchDetector } from 'pitchy';

export interface PitchReading {
  freq: number;
  /** Rounded MIDI note number. */
  midi: number;
  /** Deviation from the rounded note in cents (-50..50). */
  cents: number;
  clarity: number;
}

export interface PitchOptions {
  minClarity?: number;
  minRms?: number;
  minFreq?: number;
  maxFreq?: number;
  /** Ms the same midi must be held to count as "played". */
  stableMs?: number;
  fftSize?: number;
}

const DEFAULTS: Required<PitchOptions> = {
  minClarity: 0.9,
  minRms: 0.01,
  minFreq: 70,
  maxFreq: 1400,
  stableMs: 120,
  fftSize: 4096,
};

export class PitchTracker {
  private opts: Required<PitchOptions>;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private raf = 0;
  private running = false;
  private candidate: number | null = null;
  private candidateSince = 0;
  private candidateEmitted = false;
  private lastSeen = 0;

  private onReading: (r: PitchReading | null) => void;
  private onStable: (midi: number) => void;

  constructor(
    onReading: (r: PitchReading | null) => void,
    onStable: (midi: number) => void,
    opts: PitchOptions = {},
  ) {
    this.onReading = onReading;
    this.onStable = onStable;
    this.opts = { ...DEFAULTS, ...opts };
  }

  async start(): Promise<void> {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone is not available in this browser.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.running = true;
    this.stream = stream;
    const Ctx: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    if (ctx.state === 'suspended') await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = this.opts.fftSize;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const detector = PitchDetector.forFloat32Array(analyser.fftSize);
    const buf = new Float32Array(analyser.fftSize);

    const loop = () => {
      if (!this.running) return;
      analyser.getFloatTimeDomainData(buf as Float32Array<ArrayBuffer>);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      let reading: PitchReading | null = null;
      if (rms >= this.opts.minRms) {
        const [freq, clarity] = detector.findPitch(buf, ctx.sampleRate);
        if (clarity >= this.opts.minClarity && freq >= this.opts.minFreq && freq <= this.opts.maxFreq) {
          const exact = 69 + 12 * Math.log2(freq / 440);
          const midi = Math.round(exact);
          reading = { freq, midi, cents: (exact - midi) * 100, clarity };
        }
      }
      if (reading) {
        this.lastSeen = now;
        if (this.candidate !== reading.midi) {
          this.candidate = reading.midi;
          this.candidateSince = now;
          this.candidateEmitted = false;
        } else if (!this.candidateEmitted && now - this.candidateSince >= this.opts.stableMs) {
          this.candidateEmitted = true;
          this.onStable(reading.midi);
        }
      } else if (now - this.lastSeen > 150) {
        this.candidate = null;
        this.candidateEmitted = false;
      }
      this.onReading(reading);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.stream = null;
    this.ctx = null;
    this.candidate = null;
    this.onReading(null);
  }
}

export interface PlayedNote { midi: number; id: number }

/**
 * React hook: while `enabled`, listens to the mic. `reading` is the live
 * detection (null when silent); `played` changes each time a note is held
 * stably; `error` is set if the mic could not be opened.
 */
export function usePitch(enabled: boolean, opts?: PitchOptions) {
  const [reading, setReading] = useState<PitchReading | null>(null);
  const [played, setPlayed] = useState<PlayedNote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const idRef = useRef(0);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setError(null);
    const tracker = new PitchTracker(
      (r) => { if (!cancelled) setReading((prev) => (prev === null && r === null ? prev : r)); },
      (midi) => { if (!cancelled) setPlayed({ midi, id: ++idRef.current }); },
      optsRef.current,
    );
    tracker.start().then(
      () => {
        if (cancelled) tracker.stop();
        else setListening(true);
      },
      (e: unknown) => {
        if (cancelled) return;
        const name = e instanceof DOMException ? e.name : '';
        setError(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'Microphone permission was denied. Allow it in your browser, or use Tap mode.'
            : e instanceof Error ? e.message : 'Could not start the microphone.',
        );
      },
    );
    return () => {
      cancelled = true;
      tracker.stop();
      setListening(false);
      setReading(null);
    };
  }, [enabled]);

  return { reading, played, error, listening };
}
