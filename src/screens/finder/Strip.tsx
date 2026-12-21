import { useState } from 'react';
import { nameIn, parseNumeral } from '../../lib/harmony';

export function Strip({ tonic, numerals, selected, playingIndex, onSelect, onRemove, onMove }: {
  tonic: number; numerals: string[]; selected: number | null; playingIndex: number;
  onSelect: (i: number) => void; onRemove: (i: number) => void; onMove: (from: number, to: number) => void;
}) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  if (numerals.length === 0) return <p className="muted fd-empty">Nothing yet. Tap a chord below, or use a progression above.</p>;
  return (
    <div className="fd-strip">
      {numerals.map((n, i) => {
        const c = parseNumeral(tonic, n);
        return (
          <div key={i} draggable
            className={`fd-chip ${selected === i ? 'sel' : ''} ${playingIndex === i ? 'now' : ''}`}
            onDragStart={() => setDragFrom(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (dragFrom != null && dragFrom !== i) onMove(dragFrom, i); setDragFrom(null); }}
            onClick={() => onSelect(i)} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(i); }}>
            <span className="fd-chip-name">{nameIn(tonic, c)}</span>
            <span className="fd-chip-num muted">{n}</span>
            <button className="fd-x" aria-label={`Remove ${nameIn(tonic, c)}`} onClick={(e) => { e.stopPropagation(); onRemove(i); }}>×</button>
          </div>
        );
      })}
    </div>
  );
}
