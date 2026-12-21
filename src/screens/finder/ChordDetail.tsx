import { nameIn, parseNumeral } from '../../lib/harmony';
import { getVoicings } from '../../lib/voicings';
import { ChordDiagram } from '../../components/ChordDiagram';

export function ChordDetail({ tonic, numeral }: { tonic: number; numeral: string }) {
  const chord = parseNumeral(tonic, numeral);
  const name = nameIn(tonic, chord);
  const voicings = getVoicings(chord).slice(0, 3);
  return (
    <div className="fd-detail">
      <h3>How to play <span className="fd-from">{name}</span></h3>
      {voicings.length === 0
        ? <p className="muted">No shapes available for {name} yet.</p>
        : <div className="fd-diagrams">{voicings.map((v, i) => (
            <div key={i} className="fd-diagram">
              <ChordDiagram voicing={v} width={130} label={`${name} · ${v.name}`} root={chord.root} />
            </div>))}</div>}
    </div>
  );
}
