import { NUM_FRETS, STANDARD_TUNING, STRING_NAMES } from '../lib/theory';
import './Fretboard.css';

export interface FretMarker {
  string: number; // 0 = low E
  fret: number;
  label?: string;
  /** CSS colour for the dot. */
  color?: string;
  /** Visual emphasis: 'solid' (default), 'ghost' (faint), 'ring' (outline only). */
  variant?: 'solid' | 'ghost' | 'ring';
}

export interface FretboardProps {
  markers?: FretMarker[];
  numFrets?: number;
  /** Optional per-cell background tint (e.g. heatmap), keyed `${string}-${fret}`. */
  cellTints?: Record<string, string>;
  onFretClick?: (string: number, fret: number) => void;
  /** Show high e at top (tab orientation). Default true. */
  highStringOnTop?: boolean;
}

const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];

/**
 * Horizontal guitar neck. Fret 0 is the open-string column left of the nut.
 * Markers sit centred in each fret cell.
 */
export function Fretboard({ markers = [], numFrets = NUM_FRETS, cellTints, onFretClick, highStringOnTop = true }: FretboardProps) {
  const strings = STANDARD_TUNING.map((_, i) => i);
  const rows = highStringOnTop ? [...strings].reverse() : strings;
  const frets = Array.from({ length: numFrets + 1 }, (_, f) => f);
  const byCell = new Map(markers.map((m) => [`${m.string}-${m.fret}`, m]));

  return (
    <div className="fb-wrap">
      <div className="fb" style={{ gridTemplateColumns: `28px 44px repeat(${numFrets}, 1fr)` }}>
        {rows.map((s) => (
          <div className="fb-row" key={s} style={{ display: 'contents' }}>
            <div className="fb-strname">{STRING_NAMES[s]}</div>
            {frets.map((f) => {
              const key = `${s}-${f}`;
              const m = byCell.get(key);
              return (
                <button
                  key={key}
                  type="button"
                  className={`fb-cell ${f === 0 ? 'fb-open' : ''} ${onFretClick ? 'fb-clickable' : ''}`}
                  style={cellTints?.[key] ? { background: cellTints[key] } : undefined}
                  onClick={onFretClick ? () => onFretClick(s, f) : undefined}
                  aria-label={`String ${STRING_NAMES[s]}, fret ${f}${m?.label ? `, ${m.label}` : ''}`}
                >
                  <span className="fb-string" style={{ height: `${1 + (5 - s) * 0.35}px` }} />
                  {m && (
                    <span
                      className={`fb-dot fb-dot-${m.variant ?? 'solid'}`}
                      style={{ ['--dot' as string]: m.color ?? 'var(--accent)' }}
                    >
                      {m.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
        <div />
        {frets.map((f) => (
          <div key={f} className="fb-fretnum">
            {f}
            {INLAYS.includes(f) && <span className="fb-inlay">{f === 12 ? '••' : '•'}</span>}
            {f === 12 && <span className="fb-inlay">••</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
