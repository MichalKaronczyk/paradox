/** Pasek dolny: najwazniejsze odczyty i stan systemu w jednej linii. */

import React from 'react';
import { useApp } from '../store';
import { appVersion, isDesktop } from '@persistence/store';
import { availableProviders } from '@ai/tutor';
import { fmt } from '../format';

export function StatusBar(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const tick = useApp((s) => s.tick);
  const running = useApp((s) => s.running);
  const settings = useApp((s) => s.settings);
  void tick;

  const o = engine.timeline.currentFrame.observables;
  const strip = engine.world.defaultChartMetrics
    .map((k) => engine.world.metrics.find((m) => m.key === k))
    .filter((m): m is NonNullable<typeof m> => !!m);

  const provider = availableProviders().find((p) => p.id === settings.ai.providerId);
  const networkOff = !settings.ai.allowNetwork && settings.ai.providerId !== 'local';

  return (
    <div className="statusbar">
      <div className="cell">
        <b>Stan</b>
        <span className={running ? 'okc' : 'muted'}>{running ? 'praca' : 'pauza'}</span>
      </div>
      {strip.map((m) => {
        const v = o[m.key];
        const bad = m.safe ? !(v >= m.safe[0] && v <= m.safe[1]) : false;
        return (
          <div key={m.key} className={`cell ${bad ? 'alarm' : ''}`} title={m.description}>
            <b>{m.label}</b>
            <span>
              {fmt(v, m.precision ?? 2)} {m.unit}
            </span>
          </div>
        );
      })}
      <div className="cell">
        <b>Galezie</b>
        <span>{engine.timeline.branches.size}</span>
      </div>
      <div className="cell">
        <b>Ramki</b>
        <span>{engine.timeline.frames.length}</span>
      </div>
      <div className="cell" title={provider?.freeNote}>
        <b>AI</b>
        <span>
          {provider?.name ?? settings.ai.providerId}
          {networkOff ? ' (siec wyl.)' : ''}
        </span>
      </div>
      <div className="cell">
        <b>Tryb</b>
        <span>{isDesktop() ? 'desktop' : 'przegladarka'}</span>
      </div>
      <div className="cell">
        <b>Wersja</b>
        <span>{appVersion()}</span>
      </div>
    </div>
  );
}
