/** Pasek gorny: wybor swiata i scenariusza, sterowanie czasem, zapis. */

import React from 'react';
import { scenarios, useApp, worlds } from '../store';
import { fmtSimTime } from '../format';
import { IconBack, IconPause, IconPlay, IconStep } from './Icons';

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
        <i />
        PARADOX
      </div>

      <select
        value={engine.world.id}
        onChange={(e) => {
          const w = e.target.value;
          selectScenario(w, scenarios(w)[0].id);
        }}
        style={{ width: 186, flex: 'none' }}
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
        style={{ width: 268, flex: 'none' }}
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

      <div className="transport">
        <button onClick={() => useApp.getState().rewind(1)} title="Cofnij jedna ramkę (Ctrl+Lewo)">
          <IconBack />
        </button>
        <button className={running ? 'on' : ''} onClick={toggleRunning} title="Start / pauza (Spacja)">
          {running ? <IconPause /> : <IconPlay />}
        </button>
        <button onClick={stepOnce} title="Jeden krok zapisu (Ctrl+Prawo)">
          <IconStep />
        </button>
      </div>

      <select
        value={speed}
        onChange={(e) => setSpeed(Number(e.target.value))}
        style={{ width: 74, flex: 'none' }}
        title="Mnoznik tempa symulacji"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>

      <div className="clock" title="Czas symulacji">
        {fmtSimTime(engine.world.id, t)}
      </div>

      <div className="spacer" />

      <button className="btn ghost" onClick={() => fork()} title="Utwórz alternatywny przebieg od tej chwili (Ctrl+B)">
        Nowa gałąź
      </button>
      <button className="btn ghost" onClick={resetScenario} title="Przywroc stan początkowy scenariusza (Ctrl+R)">
        Reset
      </button>

      <div className="sep" />

      <div
        className="tiny dim"
        title={name}
        style={{ maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {name}
        {dirty ? ' •' : ''}
      </div>
      <button className="btn" onClick={() => void saveExperiment()} title="Zapisz eksperyment (Ctrl+S)">
        Zapisz
      </button>
    </div>
  );
}
