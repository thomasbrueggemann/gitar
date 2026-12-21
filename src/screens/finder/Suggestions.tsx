import { useMemo, useState } from 'react';
import { KIND_INFO, groupSuggestions, nameIn, parseNumeral, suggestNext, type FeelId, type Suggestion, type SuggestionKind } from '../../lib/harmony';
import { KIND_COLOR } from './util';

const ORDER: SuggestionKind[] = ['home', 'safe', 'color', 'tension', 'surprise'];

export function Suggestions({ tonic, feel, numerals, selected, sevenths, onPick }: {
  tonic: number; feel: FeelId; numerals: string[]; selected: number | null; sevenths: boolean; onPick: (s: Suggestion) => void;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const anchor = selected != null && selected < numerals.length ? selected : numerals.length - 1;
  const groups = useMemo(() => {
    const chords = numerals.map((n) => parseNumeral(tonic, n));
    const cur = anchor >= 0 ? chords[anchor] : null;
    return groupSuggestions(suggestNext(tonic, feel, cur, chords.slice(0, anchor + 1), sevenths));
  }, [tonic, feel, numerals, anchor, sevenths]);

  const from = anchor >= 0 ? nameIn(tonic, parseNumeral(tonic, numerals[anchor])) : null;
  return (
    <div className="fd-sugg">
      <h3>{from ? <>Where next from <span className="fd-from">{from}</span>?</> : 'Start here'}
        {selected != null && selected < numerals.length - 1 && <span className="muted"> (inserts after it)</span>}</h3>
      <div className="fd-groups">
        {ORDER.filter((k) => groups[k].length).map((k) => (
          <div key={k} className="fd-group" style={{ ['--kc' as string]: KIND_COLOR[k] }}>
            <div className="fd-group-h"><strong>{KIND_INFO[k].label}</strong><span className="muted">{KIND_INFO[k].blurb}</span></div>
            <div className="fd-group-b">
              {groups[k].map((s) => {
                const id = `${k}-${s.numeral}-${s.chord.root}-${s.chord.quality}`;
                return (
                  <div key={id} className="fd-sug">
                    <button className="fd-sugbtn" title={s.reason} onClick={() => onPick(s)}>
                      <span className="fd-chip-name">{nameIn(tonic, s.chord)}</span>
                      <span className="fd-chip-num muted">{s.numeral}</span>
                    </button>
                    <button className="fd-why-btn" aria-label="Why?" aria-expanded={shown === id} onClick={() => setShown(shown === id ? null : id)}>?</button>
                    {shown === id && <div className="fd-reason">{s.reason}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
