import { useState } from 'react';
import { Finder } from './screens/Finder';
import { Stage } from './screens/Stage';
import { Learn } from './screens/Learn';
import { Listen } from './screens/Listen';
import { stop } from './lib/player';
import './App.css';

const TABS = [
  { id: 'listen', label: 'Listen', el: <Listen /> },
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
      <footer className="app-footer">
        Audio is analysed on your device and never uploaded.{' '}
        <a href="https://github.com/thomasbrueggemann/gitar" target="_blank" rel="noopener noreferrer">Source on GitHub</a>
      </footer>
    </div>
  );
}
