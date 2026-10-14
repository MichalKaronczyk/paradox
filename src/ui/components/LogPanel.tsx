/**
 * Dziennik: zdarzenia wykryte przez silnik i akcje uzytkownika,
 * w jednej chronologicznej liscie. Kazde zdarzenie mozna przewinac
 * na osi czasu albo przekazac do wyjasnienia przez AI.
 */

import React, { useMemo, useState } from 'react';
import type { SimEvent } from '@core/types';
import { useApp } from '../store';
import { fmtSimTime } from '../format';

type Row =
  | { kind: 'event'; t: number; event: SimEvent; frame: number }
  | { kind: 'log'; t: number; text: string; type: string };

export function LogPanel(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const tick = useApp((s) => s.tick);
  const { seekFrame, explainEventAi } = useApp.getState();
  const [onlyEvents, setOnlyEvents] = useState(false);
  void tick;

  const rows = useMemo(() => {
    const out: Row[] = [];
    engine.timeline.frames.forEach((f, i) => {
      for (const e of f.events) out.push({ kind: 'event', t: e.t, event: e, frame: i });
    });
    if (!onlyEvents) {
      for (const l of engine.timeline.active.log) {
        if (l.kind === 'event') continue;
        out.push({ kind: 'log', t: l.t, text: l.text, type: l.kind });
      }
    }
    out.sort((a, b) => a.t - b.t);
    return out.slice(-400).reverse();
  }, [engine.timeline.activeId, tick, onlyEvents]);

  return (
    <div className="scroll pad">
      <div className="row" style={{ marginBottom: 8 }}>
        <span className="label">Dziennik galezi „{engine.timeline.active.name}”</span>
        <span className="spacer" />
        <label className="toggle tiny">
          <input type="checkbox" checked={onlyEvents} onChange={(e) => setOnlyEvents(e.target.checked)} />
          <span className="dim">tylko zdarzenia</span>
        </label>
      </div>

      {rows.length === 0 && <div className="empty">Brak wpisow. Uruchom symulacje.</div>}

      {rows.map((r, i) =>
        r.kind === 'event' ? (
          <div key={i} className={`log-row ${r.event.severity}`}>
            <span className="t" style={{ cursor: 'pointer' }} onClick={() => seekFrame(r.frame)} title="Przewin do tej chwili">
              {fmtSimTime(engine.world.id, r.t)}
            </span>
            <span className="m">
              {r.event.message}
              <button
                className="btn sm ghost"
                style={{ marginLeft: 6, padding: '0 5px' }}
                onClick={() => void explainEventAi(r.event)}
                title="Popros AI o wyjasnienie tego zdarzenia"
              >
                wyjasnij
              </button>
            </span>
          </div>
        ) : (
          <div key={i} className="log-row info">
            <span className="t">{fmtSimTime(engine.world.id, r.t)}</span>
            <span className="m dim">{r.text}</span>
          </div>
        )
      )}
    </div>
  );
}
