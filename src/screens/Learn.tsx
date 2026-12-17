import { useState } from 'react';
import { Explorer } from './Explorer';
import { NoteDrill } from './NoteDrill';
import { ProgressionJam } from './ProgressionJam';

const SUB = [
  { id: 'explorer', label: 'Fretboard explorer', el: <Explorer /> },
  { id: 'drill', label: 'Find every note', el: <NoteDrill /> },
  { id: 'tones', label: 'Chord-tone targets', el: <ProgressionJam /> },
] as const;

export function Learn() {
  const [tab, setTab] = useState<(typeof SUB)[number]['id']>('explorer');
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        {SUB.map((t) => (
          <button key={t.id} className={tab === t.id ? 'btn active' : 'btn'} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {SUB.find((t) => t.id === tab)!.el}
    </>
  );
}
