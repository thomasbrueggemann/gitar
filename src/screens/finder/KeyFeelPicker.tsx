import { FEELS, feelById, type FeelId } from '../../lib/harmony';
import { NOTE_NAMES_FLAT, NOTE_NAMES_SHARP } from '../../lib/theory';

const KEY_LABELS = NOTE_NAMES_SHARP.map((s, i) => (s === NOTE_NAMES_FLAT[i] ? s : `${s}/${NOTE_NAMES_FLAT[i]}`));

export function KeyFeelPicker({ tonic, feel, onTonic, onFeel }: {
  tonic: number; feel: FeelId; onTonic: (t: number) => void; onFeel: (f: FeelId) => void;
}) {
  const f = feelById(feel);
  const keyName = NOTE_NAMES_SHARP[tonic] === NOTE_NAMES_FLAT[tonic] ? NOTE_NAMES_SHARP[tonic] : KEY_LABELS[tonic].split('/')[0];
  return (
    <section className="panel fd-step">
      <h2><span className="fd-num">1</span> Where are we?</h2>
      <div className="fd-keys" role="radiogroup" aria-label="Key">
        {KEY_LABELS.map((l, i) => (
          <button key={i} className={`btn fd-key ${i === tonic ? 'active' : ''}`} aria-pressed={i === tonic} onClick={() => onTonic(i)}>{l}</button>
        ))}
      </div>
      <div className="fd-feels" role="radiogroup" aria-label="Feel">
        {FEELS.map((x) => (
          <button key={x.id} className={`btn fd-feel ${x.id === feel ? 'active' : ''}`} aria-pressed={x.id === feel} onClick={() => onFeel(x.id)}>
            <strong>{x.name}</strong>
            <span className="muted">{x.description}</span>
          </button>
        ))}
      </div>
      <p className="fd-lead"><strong>Lead:</strong> {keyName} {f.soloScale}</p>
    </section>
  );
}
