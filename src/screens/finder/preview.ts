import * as Tone from 'tone';
import { getVoicings } from '../../lib/voicings';
import { STANDARD_TUNING, chordTones, midiToFreq, type Chord } from '../../lib/theory';

let synth: Tone.PolySynth | null = null;

function midiNotes(chord: Chord): number[] {
  const v = getVoicings(chord)[0];
  if (v) {
    const notes: number[] = [];
    v.frets.forEach((f, s) => { if (f != null) notes.push(STANDARD_TUNING[s] + f); });
    if (notes.length) return notes;
  }
  // Close-position chord tones starting at or above middle C (60).
  const tones = chordTones(chord);
  let prev = 59;
  return tones.map((pc) => {
    let m = prev - (prev % 12) + pc;
    if (m <= prev) m += 12;
    prev = m;
    return m;
  });
}

/** Briefly sound a chord. Must be called from a user gesture. */
export async function previewChord(chord: Chord): Promise<void> {
  try {
    await Tone.start();
    if (!synth) {
      synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.3, release: 0.8 },
      }).toDestination();
      synth.volume.value = -10;
    }
    const now = Tone.now();
    midiNotes(chord).forEach((m, i) => synth!.triggerAttackRelease(midiToFreq(m), 0.9, now + i * 0.02));
  } catch { /* audio unavailable: ignore */ }
}
