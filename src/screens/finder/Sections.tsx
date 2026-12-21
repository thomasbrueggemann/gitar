import { sectionIdeas, nameIn, parseNumeral, type FeelId, type SectionIdea } from '../../lib/harmony';
import { NOTE_NAMES_SHARP, NOTE_NAMES_FLAT, mod12 } from '../../lib/theory';

export function Sections({ tonic, feel, onUse }: { tonic: number; feel: FeelId; onUse: (i: SectionIdea) => void }) {
  return (
    <section className="panel fd-step">
      <h2>Next section ideas</h2>
      <div className="fd-sections">
        {sectionIdeas(feel).map((s) => {
          const t = mod12(tonic + s.tonicShift);
          const keyName = (NOTE_NAMES_SHARP[t] === NOTE_NAMES_FLAT[t] ? NOTE_NAMES_SHARP[t] : NOTE_NAMES_FLAT[t]);
          return (
            <article key={s.name} className="fd-libcard">
              <strong>{s.name}</strong>
              <div className="fd-names small">{s.numerals.map((n, i) => <span key={i}>{nameIn(t, parseNumeral(t, n))}</span>)}</div>
              <p className="muted">{s.why}</p>
              {s.tonicShift !== 0 && <p className="fd-note">Moves the key to {keyName}.</p>}
              <button className="btn" onClick={() => onUse(s)}>Use</button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
