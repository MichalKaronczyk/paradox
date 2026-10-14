/** Pasek gorny: wybor swiata i scenariusza, sterowanie czasem, zapis. */

import React from 'react';
import { scenarios, useApp, worlds } from '../store';
import { fmtSimTime } from '../format';

const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 10];

export function TopBar(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const running = useApp((s) => s.running);
  const speed = useApp((s) => s.speed);
  const dirty = useApp((s) => s.dirty);
  const name = useApp((s) => s.experimentName);
  const tick = useApp((s) => s.tick);
  const { toggleRunning, stepOnce, setSpeed, selectScenario, resetScenario, saveExperiment, fork } = useApp.getState();

  void tick;
  const t = engine.timeline.currentFrame.t;

  return (
    <div className="topbar">
      <div className="brand">
        PARA<span>D</span>OX
        <small>AI REALITY ENGINE</small>
      </div>
      <div className="sep" />

      <select
        value={engine.world.id}
        onChange={(e) => {
          const w = e.target.value;
          selectScenario(w, scenarios(w)[0].id);
        }}
        style={{ width: 170 }}
        title="Dziedzina nauki"
      >
        {worlds().map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>

      <select
        value={engine.scenario.id}
        onChange={(e) => selectScenario(engine.world.id, e.target.value)}
        style={{ width: 280 }}
        title={engine.scenario.summary}
      >
        {scenarios(engine.world.id).map((s) => (
          <option key={s.id} value={s.id}>
            {s.generated ? '• ' : ''}
            {s.name}
          </option>
        ))}
      </select>

      <div className="sep" />

      <button className={`btn icon ${running ? 'primary' : ''}`} onClick={toggleRunning} title="Start / pauza (Spacja)">
        {running ? '||' : '>'}
      </button>
      <button className="btn icon" onClick={stepOnce} title="Jeden krok zapisu (Ctrl+Prawo)">
        {'>|'}
      </button>
      <button className="btn icon" onClick={() => useApp.getState().rewind(1)} title="Cofnij jedna ramke (Ctrl+Lewo)">
        {'|<'}
      </button>
      <select
        value={speed}
        onChange={(e) => setSpeed(Number(e.target.value))}
        style={{ width: 78 }}
        title="Mnoznik tempa symulacji"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}x
          </option>
        ))}
      </select>

      <div className="mono muted" style={{ minWidth: 118 }} title="Czas symulacji">
        {fmtSimTime(engine.world.id, t)}
      </div>

      <div className="sep" />
      <button className="btn" onClick={() => fork()} title="Utworz alternatywny przebieg od tej chwili (Ctrl+B)">
        Nowa galaz
      </button>
      <button className="btn ghost" onClick={resetScenario} title="Przywroc stan poczatkowy scenariusza (Ctrl+R)">
        Reset
      </button>

      <div className="spacer" />

      <div className="muted tiny" style={{ maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
        {dirty ? ' •' : ''}
      </div>
      <button className="btn" onClick={() => void saveExperiment()} title="Zapisz eksperyment (Ctrl+S)">
        Zapisz
      </button>
    </div>
  );
}
