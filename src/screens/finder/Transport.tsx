export function Transport({ playing, bpm, barsPer, sevenths, canUndo, empty, onToggle, onBpm, onBars, onSevenths, onClear, onUndo }: {
  playing: boolean; bpm: number; barsPer: number; sevenths: boolean; canUndo: boolean; empty: boolean;
  onToggle: () => void; onBpm: (n: number) => void; onBars: (n: number) => void; onSevenths: (b: boolean) => void;
  onClear: () => void; onUndo: () => void;
}) {
  return (
    <div className="fd-transport">
      <button className="btn primary fd-play" onClick={onToggle} disabled={empty && !playing} aria-label={playing ? 'Stop' : 'Play'}>{playing ? '■' : '▶'}</button>
      <label className="fd-bpm">BPM <strong>{bpm}</strong>
        <input type="range" min={60} max={180} value={bpm} onChange={(e) => onBpm(+e.target.value)} />
      </label>
      <div className="row" style={{ gap: 4 }}>
        <span className="muted">Bars/chord</span>
        {[1, 2].map((n) => <button key={n} className={`btn fd-tog ${barsPer === n ? 'active' : ''}`} onClick={() => onBars(n)}>{n}</button>)}
      </div>
      <div className="row" style={{ gap: 4 }}>
        <button className={`btn fd-tog ${!sevenths ? 'active' : ''}`} onClick={() => onSevenths(false)}>Triads</button>
        <button className={`btn fd-tog ${sevenths ? 'active' : ''}`} onClick={() => onSevenths(true)}>7ths</button>
      </div>
      <button className="btn fd-tog" onClick={onUndo} disabled={!canUndo}>↶ Undo</button>
      <button className="btn fd-tog" onClick={onClear} disabled={empty}>Clear</button>
    </div>
  );
}
