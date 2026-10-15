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

  // Szczegoly srodowiska nie zmieniaja sie w trakcie pracy — zostaja w podpowiedzi.
  const env = `${isDesktop() ? 'Aplikacja desktopowa' : 'Przeglądarka'} · wersja ${appVersion()} · ${engine.timeline.frames.length} ramek`;

  return (
    <div className="statusbar">
      <div className="cell" title={env}>
        <i className={`live ${running ? 'on' : ''}`} />
        <span>{running ? 'praca' : 'pauza'}</span>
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
      {engine.timeline.branches.size > 1 && (
        <div className="cell" title="Liczba alternatywnych przebiegów">
          <b>Gałęzie</b>
          <span>{engine.timeline.branches.size}</span>
        </div>
      )}
      <div className="cell" title={provider?.freeNote}>
        <b>AI</b>
        <span>
          {provider?.name ?? settings.ai.providerId}
          {networkOff ? ' · bez sieci' : ''}
        </span>
      </div>
    </div>
  );
}
