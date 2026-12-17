// STUB: interface is fixed; implementation is being written.
import type { Voicing } from '../lib/voicings';

export interface ChordDiagramProps {
  voicing: Voicing;
  /** Rendered width in px; height scales with it. Default 96. */
  width?: number;
  /** Optional caption under the diagram, e.g. the chord name. */
  label?: string;
}

export function ChordDiagram({ voicing, width = 96, label }: ChordDiagramProps) {
  return <div style={{ width }}>{label ?? voicing.name}</div>;
}
