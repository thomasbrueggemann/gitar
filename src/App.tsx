import { useState } from 'react';
import { Finder } from './screens/Finder';
import { Stage } from './screens/Stage';
import { Learn } from './screens/Learn';
import { stop } from './lib/player';
import './App.css';

const TABS = [
  { id: 'finder', label: 'Jam finder', el: <Finder /> },
  { id: 'stage', label: 'Stage', el: <Stage /> },
  { id: 'learn', label: 'Learn', el: <Learn /> },
] as const;

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('finder');
  const go = (id: typeof tab) => {
    // The Learn screens run their own audio; don't let two backing tracks overlap.
    if (id === 'learn') stop();
    setTab(id);
  };
  return (
    <div className={`app app-${tab}`}>
      <header className="app-header">
        <h1>gitar</h1>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => go(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main>{TABS.find((t) => t.id === tab)!.el}</main>
    </div>
  );
}
