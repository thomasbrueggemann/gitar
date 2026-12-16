import { useState } from 'react';
import { Explorer } from './screens/Explorer';
import { NoteDrill } from './screens/NoteDrill';
import { ProgressionJam } from './screens/ProgressionJam';
import './App.css';

const TABS = [
  { id: 'explorer', label: 'Fretboard explorer', el: <Explorer /> },
  { id: 'drill', label: 'Find every note', el: <NoteDrill /> },
  { id: 'jam', label: 'Progression jam', el: <ProgressionJam /> },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('explorer');
  return (
    <div className="app">
      <header className="app-header">
        <h1>gitar</h1>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main>{TABS.find((t) => t.id === tab)!.el}</main>
    </div>
  );
}
