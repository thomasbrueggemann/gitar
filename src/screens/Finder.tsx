import { useRef, useState } from 'react';
import { feelById, parseNumeral, type FeelId, type SectionIdea, type Suggestion } from '../lib/harmony';
import { NOTE_NAMES_FLAT, NOTE_NAMES_SHARP, mod12 } from '../lib/theory';
import { useJamSession, type SavedIdea } from '../lib/session';
import { play, stop, toggle, usePlayer } from '../lib/player';
import { KeyFeelPicker } from './finder/KeyFeelPicker';
import { Library } from './finder/Library';
import { Strip } from './finder/Strip';
import { Suggestions } from './finder/Suggestions';
import { ChordDetail } from './finder/ChordDetail';
import { Transport } from './finder/Transport';
import { Sections } from './finder/Sections';
import { Saved } from './finder/Saved';
import { previewChord } from './finder/preview';
import './Finder.css';

export function Finder() {
  const [s, update] = useJamSession();
  const player = usePlayer();
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const undoStack = useRef<string[][]>([]);
  const [undoCount, setUndoCount] = useState(0);

  const setNumerals = (next: string[], record = true) => {
    if (record) { undoStack.current.push(s.numerals); setUndoCount(undoStack.current.length); }
    update({ numerals: next });
  };
  const undo = () => {
    const prev = undoStack.current.pop();
    setUndoCount(undoStack.current.length);
    if (prev) { update({ numerals: prev }); setSelected(null); }
  };

  const applyIdea = (n: string[]) => { setNumerals([...n]); setSelected(null); setNotice(''); };
  const hear = async (n: string[]) => {
    applyIdea(n);
    if (player.playing) stop();
    await play();
  };
  const pick = (sg: Suggestion) => {
    previewChord(sg.chord);
    const at = selected != null && selected < s.numerals.length ? selected + 1 : s.numerals.length;
    const next = [...s.numerals];
    next.splice(at, 0, sg.numeral);
    setNumerals(next);
    setSelected(at);
  };
  const remove = (i: number) => {
    setNumerals(s.numerals.filter((_, j) => j !== i));
    setSelected(null);
  };
  const move = (from: number, to: number) => {
    const next = [...s.numerals];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setNumerals(next);
    setSelected(to);
  };
  const select = (i: number) => {
    setSelected(i);
    previewChord(parseNumeral(s.tonic, s.numerals[i]));
  };
  const useSection = (i: SectionIdea) => {
    if (i.tonicShift !== 0) {
      const t = mod12(s.tonic + i.tonicShift);
      update({ tonic: t });
      setNotice(`Key moved up to ${NOTE_NAMES_SHARP[t] === NOTE_NAMES_FLAT[t] ? NOTE_NAMES_SHARP[t] : NOTE_NAMES_FLAT[t]} (${i.tonicShift} semitones).`);
    } else setNotice('');
    applyIdea(i.numerals);
  };
  const save = () => {
    const f = feelById(s.feel);
    const keyName = NOTE_NAMES_SHARP[s.tonic] === NOTE_NAMES_FLAT[s.tonic] ? NOTE_NAMES_SHARP[s.tonic] : NOTE_NAMES_FLAT[s.tonic];
    const auto = `${keyName} ${f.mode.split(' ')[0]} idea ${s.saved.length + 1}`;
    const entered = window.prompt('Name this idea', auto);
    if (entered === null) return;
    const idea: SavedIdea = { id: `${Date.now()}`, name: entered.trim() || auto, tonic: s.tonic, feel: s.feel, numerals: s.numerals, savedAt: Date.now() };
    update({ saved: [...s.saved, idea] });
  };
  const load = (i: SavedIdea) => { update({ tonic: i.tonic, feel: i.feel }); applyIdea(i.numerals); };

  const sel = selected != null && selected < s.numerals.length ? selected : null;

  return (
    <div className="finder">
      <KeyFeelPicker tonic={s.tonic} feel={s.feel} onTonic={(t) => update({ tonic: t })} onFeel={(f: FeelId) => update({ feel: f })} />
      <Library tonic={s.tonic} feel={s.feel} onUse={applyIdea} onHear={hear} />

      <section className="panel fd-step">
        <h2><span className="fd-num">3</span> Build your own / where next?</h2>
        <Transport playing={player.playing} bpm={s.bpm} barsPer={s.barsPer} sevenths={s.sevenths}
          canUndo={undoCount > 0} empty={s.numerals.length === 0}
          onToggle={() => toggle()} onBpm={(bpm) => update({ bpm })} onBars={(barsPer) => update({ barsPer })}
          onSevenths={(sevenths) => update({ sevenths })}
          onClear={() => { setNumerals([]); setSelected(null); }} onUndo={undo} />
        {notice && <p className="fd-note">{notice}</p>}
        <Strip tonic={s.tonic} numerals={s.numerals} selected={sel} playingIndex={player.playing ? player.chordIndex : -1}
          onSelect={select} onRemove={remove} onMove={move} />
        <div className="row">
          <button className="btn" onClick={save} disabled={s.numerals.length === 0}>Save idea</button>
          {sel != null && <button className="btn" onClick={() => setSelected(null)}>Deselect (add at end)</button>}
        </div>
        <Suggestions tonic={s.tonic} feel={s.feel} numerals={s.numerals} selected={sel} sevenths={s.sevenths} onPick={pick} />
        {sel != null && <ChordDetail tonic={s.tonic} numeral={s.numerals[sel]} />}
      </section>

      <Sections tonic={s.tonic} feel={s.feel} onUse={useSection} />
      <Saved saved={s.saved} onLoad={load} onDelete={(id) => update({ saved: s.saved.filter((x) => x.id !== id) })} />
    </div>
  );
}
