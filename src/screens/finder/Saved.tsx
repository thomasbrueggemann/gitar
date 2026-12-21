import { feelById, nameIn, parseNumeral } from '../../lib/harmony';
import type { SavedIdea } from '../../lib/session';

export function Saved({ saved, onLoad, onDelete }: { saved: SavedIdea[]; onLoad: (s: SavedIdea) => void; onDelete: (id: string) => void }) {
  if (saved.length === 0) return null;
  return (
    <section className="panel fd-step">
      <h2>Saved ideas</h2>
      <ul className="fd-saved">
        {saved.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <div className="muted">{feelById(s.feel).name}: {s.numerals.map((n) => nameIn(s.tonic, parseNumeral(s.tonic, n))).join(' – ')}</div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn" onClick={() => onLoad(s)}>Load</button>
              <button className="btn" onClick={() => onDelete(s.id)} aria-label={`Delete ${s.name}`}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
