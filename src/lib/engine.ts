import * as Tone from 'tone';
import { chordTones, mod12, midiToFreq, type Chord } from './theory';

export interface EngineState { bpm: number; barsPer: number; chords: Chord[] }
export interface Tick { chord: number; beat: number; barInChord: number; lastBeatOfChord: boolean }

export interface Engine { stop(): void }

function padVoicing(c: Chord): number[] {
  return chordTones(c).map((pc) => {
    let m = 55 + mod12(pc - 55);
    if (m > 70) m -= 12;
    return midiToFreq(m);
  });
}

/** Starts the backing track. Call from a user gesture. Returns a handle that disposes everything. */
export async function startEngine(getState: () => EngineState, onTick: (t: Tick) => void): Promise<Engine> {
  await Tone.start();
  const transport = Tone.getTransport();
  transport.stop();
  transport.cancel();
  transport.bpm.value = getState().bpm;
  transport.timeSignature = 4;

  const out = new Tone.Gain(0.8).toDestination();
  const kick = new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 6, envelope: { attack: 0.001, decay: 0.3, sustain: 0 } }).connect(out);
  kick.volume.value = -6;
  const snare = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.15, sustain: 0 } }).connect(out);
  snare.volume.value = -16;
  const hat = new Tone.MetalSynth({ envelope: { attack: 0.001, decay: 0.04, release: 0.01 }, harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5 }).connect(out);
  hat.frequency.value = 250;
  hat.volume.value = -28;
  const bass = new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.1 } }).connect(out);
  bass.volume.value = -4;
  const pad = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'sine' }, envelope: { attack: 0.08, decay: 0.2, sustain: 0.5, release: 0.6 } }).connect(out);
  pad.volume.value = -18;

  let step = 0;
  const id = transport.scheduleRepeat((time) => {
    const { chords, barsPer } = getState();
    if (chords.length === 0) return;
    const totalBars = chords.length * barsPer;
    const bar = Math.floor(step / 8) % totalBars;
    const s = step % 8;
    const beat = Math.floor(s / 2);
    const ci = Math.floor(bar / barsPer);
    const barInChord = bar % barsPer;
    const chord = chords[ci];
    transport.bpm.value = getState().bpm;

    if (s === 0) pad.triggerAttackRelease(padVoicing(chord), '2n', time, 0.6);
    if (s === 4) pad.triggerAttackRelease(padVoicing(chord), '2n', time, 0.4);
    if (s === 0 || s === 4) kick.triggerAttackRelease('C1', '8n', time);
    if (s === 2 || s === 6) snare.triggerAttackRelease('16n', time);
    hat.triggerAttackRelease('32n', time, s % 2 ? 0.3 : 0.6);
    if (s % 2 === 0) {
      const midi = 36 + mod12(chord.root) + (beat % 2 === 1 ? 7 : 0);
      bass.triggerAttackRelease(midiToFreq(midi), '4n', time, 0.9);
    }
    if (s % 2 === 0) {
      const t: Tick = { chord: ci, beat, barInChord, lastBeatOfChord: barInChord === barsPer - 1 && beat === 3 };
      Tone.getDraw().schedule(() => onTick(t), time);
    }
    step++;
  }, '8n');

  transport.start('+0.05');

  return {
    stop() {
      transport.stop();
      transport.clear(id);
      transport.cancel();
      [kick, snare, hat, bass, pad, out].forEach((n) => { try { n.dispose(); } catch { /* ignore */ } });
    },
  };
}
