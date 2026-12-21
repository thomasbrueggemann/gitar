import type { ReactElement } from 'react';
import { STANDARD_TUNING, mod12 } from '../lib/theory';
import type { Voicing } from '../lib/voicings';
import './ChordDiagram.css';

export interface ChordDiagramProps {
  voicing: Voicing;
  /** Rendered width in px; height scales with it. Default 96. */
  width?: number;
  /** Optional caption under the diagram, e.g. the chord name. */
  label?: string;
  /** Root pitch class (0-11); dots on the root note are drawn in the accent colour. */
  root?: number;
}

const ROWS = 5;
const LEFT = 26;
const TOP = 26;
const SX = 14; // string spacing
const SY = 16; // fret spacing
const W = LEFT + SX * 5 + 12;
const H = TOP + SY * ROWS + 6;

export function ChordDiagram({ voicing, width = 96, label, root }: ChordDiagramProps) {
  const { frets, fingers, barre } = voicing;
  const fretted = frets.filter((f): f is number => f !== null && f > 0);
  if (barre) fretted.push(barre.fret);
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const minFret = fretted.length ? Math.min(...fretted) : 1;
  const base = maxFret <= ROWS ? 1 : minFret;
  const showNut = base === 1;

  const sx = (s: number) => LEFT + s * SX;
  const fy = (f: number) => TOP + (f - base + 0.5) * SY;
  const isRoot = (s: number, f: number) => root !== undefined && mod12(STANDARD_TUNING[s] + f) === mod12(root);

  const dots: ReactElement[] = [];
  frets.forEach((f, s) => {
    if (f === null || f === 0) return;
    const inBarre = !!barre && f === barre.fret && s >= barre.fromString && s <= barre.toString;
    const rootDot = isRoot(s, f);
    if (inBarre && !rootDot) return;
    const finger = fingers?.[s];
    dots.push(
      <g key={s}>
        <circle cx={sx(s)} cy={fy(f)} r={6} fill={rootDot ? 'var(--accent)' : 'var(--text)'} />
        {finger ? (
          <text x={sx(s)} y={fy(f)} className="cd-finger" fill="var(--bg)">
            {finger}
          </text>
        ) : null}
      </g>,
    );
  });

  return (
    <figure className="chord-diagram" style={{ width }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={width} role="img" aria-label={label ?? voicing.name}>
        {/* frets */}
        {Array.from({ length: ROWS + 1 }, (_, i) => (
          <line
            key={i}
            x1={LEFT}
            x2={sx(5)}
            y1={TOP + i * SY}
            y2={TOP + i * SY}
            stroke={i === 0 && showNut ? 'var(--text)' : 'var(--border)'}
            strokeWidth={i === 0 && showNut ? 3.5 : 1}
          />
        ))}
        {/* strings */}
        {Array.from({ length: 6 }, (_, s) => (
          <line key={s} x1={sx(s)} x2={sx(s)} y1={TOP} y2={TOP + ROWS * SY} stroke="var(--muted)" strokeWidth={1} />
        ))}
        {!showNut && (
          <text x={LEFT - 8} y={TOP + SY / 2} className="cd-pos" fill="var(--muted)" textAnchor="end">
            {base}fr
          </text>
        )}
        {/* x / o markers */}
        {frets.map((f, s) =>
          f === null ? (
            <text key={s} x={sx(s)} y={TOP - 9} className="cd-mark" fill="var(--muted)">
              ×
            </text>
          ) : f === 0 ? (
            <circle
              key={s}
              cx={sx(s)}
              cy={TOP - 10}
              r={3.5}
              fill="none"
              stroke={isRoot(s, 0) ? 'var(--accent)' : 'var(--muted)'}
              strokeWidth={1.3}
            />
          ) : null,
        )}
        {barre && (
          <rect
            x={sx(barre.fromString) - 6}
            y={fy(barre.fret) - 6}
            width={sx(barre.toString) - sx(barre.fromString) + 12}
            height={12}
            rx={6}
            fill="var(--text)"
          />
        )}
        {dots}
      </svg>
      {label !== undefined && <figcaption>{label}</figcaption>}
    </figure>
  );
}
