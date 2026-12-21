// Browser glue: mic / demo / file → Web Audio graph → analyzer + tracker → subscribers.
// Everything DOM/Web Audio related for the Listen screen lives here.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createAnalyzer } from './analyzer';
import { createTracker } from './loop';
import { synthesizeBand, type SynthChord } from './synth';
import type { Analyzer, AnalyzerState, KeyEstimate, TrackerState } from './types';

export type ListenStatus = 'idle' | 'starting' | 'listening' | 'error';
export type ListenSource = { source: 'mic' } | { source: 'demo' } | { source: 'file'; file: File };

export interface ListenSnapshot { analyzer: AnalyzerState; tracker: TrackerState }

const EMPTY_TRACKER: TrackerState = { key: null, current: null, history: [], loop: null, next: null };
const EMPTY_ANALYZER: AnalyzerState = {
  time: 0, level: 0, clipping: false, chroma: Array(12).fill(0), bassChroma: Array(12).fill(0),
  current: { chord: null, power: false, confidence: 0, bass: null }, segments: [], key: null,
};
export const EMPTY_SNAPSHOT: ListenSnapshot = { analyzer: EMPTY_ANALYZER, tracker: EMPTY_TRACKER };

const WORKLET_SRC = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer]);
          this.buf = new Float32Array(1024); this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('gitar-capture', Capture);
`;

const DEMO_CHORDS: SynthChord[] = [
  { tones: [2, 6, 9], bass: 2, beats: 4 },
  { tones: [9, 1, 4], bass: 9, beats: 4 },
  { tones: [11, 2, 6], bass: 11, beats: 4 },
  { tones: [7, 11, 2], bass: 7, beats: 4 },
];

export function explainError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone permission was denied. Allow microphone access for this site in your browser settings, then try again.';
  }
  if (name === 'NotFoundError') return 'No microphone was found on this device.';
  if (name === 'NotReadableError') return 'The microphone is in use by another app.';
  return e instanceof Error ? e.message : String(e);
}

export interface Listener {
  start(src: ListenSource): Promise<void>;
  stop(): void;
  setSensitivity(v: number): void;
  lockKey(k: KeyEstimate | null): void;
  subscribe(fn: (s: ListenSnapshot, status: ListenStatus, error: string | null) => void): () => void;
}

export function createListener(): Listener {
  let ctx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let gain: GainNode | null = null;
  let node: AudioNode | null = null;
  let srcNode: AudioBufferSourceNode | null = null;
  let timer: number | null = null;
  let analyzer: Analyzer | null = null;
  let tracker = createTracker();
  let sensitivity = 0.5;
  let lockedKey: KeyEstimate | null = null;
  let snap = EMPTY_SNAPSHOT;
  let status: ListenStatus = 'idle';
  let error: string | null = null;
  let gen = 0;
  const subs = new Set<(s: ListenSnapshot, st: ListenStatus, e: string | null) => void>();
  const emit = () => subs.forEach((f) => f(snap, status, error));

  function teardown() {
    if (timer != null) clearInterval(timer);
    timer = null;
    try { srcNode?.stop(); } catch { /* not started */ }
    srcNode?.disconnect();
    node?.disconnect();
    gain?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
    ctx = null; stream = null; gain = null; node = null; srcNode = null;
  }

  async function makeCaptureNode(c: AudioContext): Promise<AudioNode> {
    const feed = (data: Float32Array) => analyzer?.process(data);
    if (c.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await c.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const n = new AudioWorkletNode(c, 'gitar-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
        n.port.onmessage = (ev: MessageEvent<Float32Array>) => feed(ev.data);
        return n;
      } catch { /* fall through to ScriptProcessor */ }
    }
    const sp = c.createScriptProcessor(2048, 1, 1);
    sp.onaudioprocess = (ev) => feed(new Float32Array(ev.inputBuffer.getChannelData(0)));
    return sp;
  }

  async function start(src: ListenSource) {
    const my = ++gen;
    teardown();
    status = 'starting'; error = null; emit();
    try {
      let buffer: AudioBuffer | null = null;
      let micStream: MediaStream | null = null;
      if (src.source === 'mic') {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          throw new Error('The microphone needs a secure connection (HTTPS). On a phone, open the app via the https:// address (run "npm run dev:phone") or use localhost. Plain http:// over Wi-Fi cannot use the mic. You can still try the demo or analyze a recording.');
        }
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (my !== gen) { micStream.getTracks().forEach((t) => t.stop()); return; }
      }
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const c = new AC();
      ctx = c;
      stream = micStream;
      await c.resume();

      analyzer = createAnalyzer({ sampleRate: c.sampleRate });
      tracker = createTracker();
      if (lockedKey) tracker.lockKey(lockedKey);
      snap = EMPTY_SNAPSHOT;

      if (src.source === 'demo') {
        const samples = synthesizeBand({
          chords: DEMO_CHORDS, bpm: 110, sampleRate: c.sampleRate, repeats: 8,
          drums: true, distortion: 0.7, seed: 7,
        });
        buffer = c.createBuffer(1, samples.length, c.sampleRate);
        buffer.copyToChannel(new Float32Array(samples), 0);
      } else if (src.source === 'file') {
        const data = await src.file.arrayBuffer();
        const decoded = await c.decodeAudioData(data);
        const mono = new Float32Array(decoded.length);
        for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
          const d = decoded.getChannelData(ch);
          for (let i = 0; i < d.length; i++) mono[i] += d[i] / decoded.numberOfChannels;
        }
        buffer = c.createBuffer(1, mono.length, decoded.sampleRate);
        buffer.copyToChannel(mono, 0);
      }
      if (my !== gen) { teardown(); return; }

      gain = c.createGain();
      gain.gain.value = sensitivity;
      node = await makeCaptureNode(c);
      if (my !== gen) { teardown(); return; }
      // Keep the capture node pulled by the graph without making any sound.
      const mute = c.createGain();
      mute.gain.value = 0;
      gain.connect(node);
      node.connect(mute);
      mute.connect(c.destination);

      if (micStream) {
        c.createMediaStreamSource(micStream).connect(gain);
      } else if (buffer) {
        const s = c.createBufferSource();
        s.buffer = buffer;
        s.connect(gain);
        s.connect(c.destination); // you hear it too
        s.onended = () => { if (my === gen) { status = 'idle'; teardown(); emit(); } };
        s.start();
        srcNode = s;
      }

      timer = window.setInterval(() => {
        if (!analyzer) return;
        const a = analyzer.getState();
        snap = { analyzer: a, tracker: tracker.update(a) };
        emit();
      }, 100);
      status = 'listening'; emit();
    } catch (e) {
      if (my !== gen) return;
      teardown();
      status = 'error';
      error = explainError(e);
      emit();
    }
  }

  return {
    start,
    stop() {
      gen++;
      teardown();
      status = 'idle'; error = null; emit();
    },
    setSensitivity(v) {
      sensitivity = Math.min(2, Math.max(0.1, v));
      if (gain) gain.gain.value = sensitivity;
    },
    lockKey(k) {
      lockedKey = k;
      tracker.lockKey(k);
    },
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}

export function useListener() {
  const ref = useRef<Listener | null>(null);
  if (!ref.current) ref.current = createListener();
  const l = ref.current;
  const [status, setStatus] = useState<ListenStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<ListenSnapshot>(EMPTY_SNAPSHOT);

  useEffect(() => {
    const unsub = l.subscribe((s, st, e) => { setSnap(s); setStatus(st); setError(e); });
    return () => { unsub(); l.stop(); };
  }, [l]);

  const start = useCallback((src: ListenSource) => l.start(src), [l]);
  const stop = useCallback(() => l.stop(), [l]);
  const setSensitivity = useCallback((v: number) => l.setSensitivity(v), [l]);
  const lockKey = useCallback((k: KeyEstimate | null) => l.lockKey(k), [l]);
  return { status, error, analyzer: snap.analyzer, tracker: snap.tracker, start, stop, setSensitivity, lockKey };
}
