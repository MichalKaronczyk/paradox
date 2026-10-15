/**
 * Oś czasu: przewijanie historii, znaczniki zdarzeń i lista gałęzi.
 *
 * Kliknięcie w ścieżkę cofa symulacje do wybranej ramki. Wznowienie
 * z przeszłości automatycznie tworzy nowa gałąź, żeby oryginalny przebieg
 * pozostal nietknięty.
 */

import React, { useCallback, useRef } from 'react';
import { useApp } from '../store';
import { fmtSimTime } from '../format';

export function TimelineBar(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const tick = useApp((s) => s.tick);
  const compareBranchId = useApp((s) => s.compareBranchId);
  const { seekFrame, switchBranch, removeBranch, setCompareBranch, fork } = useApp.getState();
  const trackRef = useRef<HTMLDivElement | null>(null);
  void tick;

  const tl = engine.timeline;
  const frames = tl.frames;
  const n = Math.max(1, frames.length);
  const cursor = tl.cursor;
  const first = frames[0]?.t ?? 0;
  const last = frames[n - 1]?.t ?? 0;

  const onPick = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const u = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      seekFrame(Math.round(u * (n - 1)));
    },
    [n, seekFrame]
  );

  const eventMarks = frames
    .map((f, i) => ({ i, events: f.events }))
    .filter((x) => x.events.length > 0)
    .slice(-200);

  return (
    <div className="timeline">
      <div className="tl-head">
        <span className="label">Oś czasu</span>
        <span className="mono tiny dim">
          ramka {cursor + 1} / {n}
        </span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => useApp.getState().rewind(Math.ceil(n * 0.1))} title="Cofnij o 10 % historii">
          −10 %
        </button>
        <button className="btn sm" onClick={() => seekFrame(0)} title="Na początek">
          Start
        </button>
        <button className="btn sm" onClick={() => seekFrame(n - 1)} title="Na koniec">
          Teraz
        </button>
        {!tl.atHead && (
          <span className="acc tiny" title="Jesteś w przeszłości. Uruchomienie symulacji utworzy nowa gałąź.">
            przeszłość — wznowienie utworzy gałąź
          </span>
        )}
      </div>

      <div
        className="tl-track"
        ref={trackRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onPick(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) onPick(e.clientX);
        }}
        title={`${fmtSimTime(engine.world.id, first)} … ${fmtSimTime(engine.world.id, last)}`}
      >
        <div className="fill" style={{ width: `${((cursor + 1) / n) * 100}%` }} />
        {eventMarks.map(({ i, events }) => {
          const severity = events.some((e) => e.severity === 'critical')
            ? 'critical'
            : events.some((e) => e.severity === 'warning')
              ? 'warning'
              : 'info';
          return (
            <div
              key={i}
              className={`ev ${severity}`}
              style={{ left: `${(i / Math.max(1, n - 1)) * 100}%` }}
              title={events.map((e) => e.message).join('\n')}
            />
          );
        })}
        {tl.active.parentId && (
          <div
            className="fork"
            style={{ left: `${(Math.min(tl.active.forkFrame, n - 1) / Math.max(1, n - 1)) * 100}%` }}
            title="Punkt rozgałęzienia"
          />
        )}
        <div className="cursor" style={{ left: `${(cursor / Math.max(1, n - 1)) * 100}%` }} />
      </div>

      <div className="branch-list">
        {[...tl.branches.values()].map((b) => (
          <div
            key={b.id}
            className={`branch ${b.id === tl.activeId ? 'active' : ''}`}
            onClick={() => switchBranch(b.id)}
            title={`${b.frames.length} ramek${b.parentId ? `, odgalezienie od ramki ${b.forkFrame}` : ''}`}
          >
            <i className="dot" style={{ background: b.color }} />
            <span>{b.name}</span>
            <span className="mono tiny dim">{b.frames.length}</span>
            {b.id !== tl.activeId && (
              <span
                className="tiny"
                style={{ color: compareBranchId === b.id ? 'var(--accent)' : 'var(--dim)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setCompareBranch(compareBranchId === b.id ? null : b.id);
                }}
                title="Nałożenie tej gałęzi na wykresy"
              >
                {compareBranchId === b.id ? 'porównywana' : 'porównaj'}
              </span>
            )}
            {tl.branches.size > 1 && (
              <span
                className="x"
                onClick={(e) => {
                  e.stopPropagation();
                  removeBranch(b.id);
                }}
                title="Usuń gałąź"
              >
                ×
              </span>
            )}
          </div>
        ))}
        <button className="btn sm ghost" onClick={() => fork()} title="Rozgałęź rzeczywistość w tej chwili">
          + gałąź
        </button>
      </div>
    </div>
  );
}
