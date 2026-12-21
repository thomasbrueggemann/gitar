import { useState } from 'react';
import { libraryFor, nameIn, parseNumeral, type FeelId } from '../../lib/harmony';

export function Library({ tonic, feel, onUse, onHear }: {
  tonic: number; feel: FeelId; onUse: (n: string[]) => void; onHear: (n: string[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const items = libraryFor(feel);
  return (
    <section className="panel fd-step">
      <h2><span className="fd-num">2</span> Grab a progression</h2>
      {items.length === 0 && <p className="muted">No ready-made progressions for this feel yet. Build one below.</p>}
      <div className="fd-lib">
        {items.map((p) => {
          const isOpen = open === p.id;
          return (
            <article key={p.id} className="fd-libcard">
              <header>
                <strong>{p.name}</strong>
                <span className="muted">{p.vibe}</span>
              </header>
              <div className="fd-names">{p.numerals.map((n, i) => <span key={i}>{nameIn(tonic, parseNumeral(tonic, n))}</span>)}</div>
              <div className="fd-nums muted">{p.numerals.join('  ')}</div>
              {isOpen && (
                <div className="fd-why">
                  <p><strong>Why it works:</strong> {p.why}</p>
                  <p><strong>Twist:</strong> {p.twist}</p>
                </div>
              )}
              <div className="row">
                <button className="btn primary fd-big" onClick={() => onUse(p.numerals)}>Use this</button>
                <button className="btn fd-big" onClick={() => onHear(p.numerals)}>▶ Hear it</button>
                <button className="btn" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}>{isOpen ? 'Hide why' : 'Why?'}</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
