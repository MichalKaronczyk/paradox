/**
 * Panel odczytow: wszystkie metryki świata, pogrupowane, z paskiem zakresu
 * bezpiecznego. Kliknięcie metryki dodaje ja do wykresu.
 */

import React, { useMemo, useState } from 'react';
import type { MetricSpec } from '@core/types';
import { useApp } from '../store';
import { fmt, rangeFill } from '../format';

function MetricRow({ spec }: { spec: MetricSpec }): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const chartMetrics = useApp((s) => s.chartMetrics);
  const toggle = useApp((s) => s.toggleChartMetric);
  const tick = useApp((s) => s.tick);
  void tick;

  const value = engine.timeline.currentFrame.observables[spec.key];
  const inSafe = spec.safe ? value >= spec.safe[0] && value <= spec.safe[1] : true;
  const domain = spec.domain ?? spec.safe;
  const onChart = chartMetrics.includes(spec.key);

  return (
    <div
      className={`metric ${inSafe ? 'ok' : 'out'}`}
      onClick={() => toggle(spec.key)}
      title={`${spec.description}\n\nKliknij, aby ${onChart ? 'usunąć z wykresu' : 'dodać do wykresu'}.`}
      style={{ cursor: 'pointer' }}
    >
      <span className="m-name">
        {onChart && <i className="on-chart" />}
        {spec.label}
      </span>
      <span className="m-val">
        {fmt(value, spec.precision ?? 2)}
        <span className="m-unit">{spec.unit}</span>
      </span>
      {domain && (
        <div className="bar">
          <i
            className={inSafe ? '' : 'out'}
            style={{ left: 0, width: `${rangeFill(value, domain) * 100}%` }}
          />
          {spec.safe && spec.domain && (
            <>
              <u style={{ left: `${rangeFill(spec.safe[0], spec.domain) * 100}%` }} />
              <u style={{ left: `${rangeFill(spec.safe[1], spec.domain) * 100}%` }} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function MetricsPanel(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const [filter, setFilter] = useState('');

  const groups = useMemo(() => {
    const map = new Map<string, MetricSpec[]>();
    const q = filter.trim().toLowerCase();
    for (const m of engine.world.metrics) {
      if (q && !m.label.toLowerCase().includes(q) && !m.key.toLowerCase().includes(q)) continue;
      const list = map.get(m.group) ?? [];
      list.push(m);
      map.set(m.group, list);
    }
    return [...map.entries()];
  }, [engine.world.id, filter]);

  return (
    <div className="scroll pad">
      <input
        type="text"
        placeholder="Filtruj odczyty..."
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        style={{ marginBottom: 10 }}
      />
      {groups.map(([group, specs]) => (
        <div key={group} style={{ marginBottom: 14 }}>
          <div className="label" style={{ marginBottom: 3 }}>
            {group}
          </div>
          {specs.map((s) => (
            <MetricRow key={s.key} spec={s} />
          ))}
        </div>
      ))}
      {!groups.length && <div className="empty">Brak odczytow spelniajacych filtr.</div>}
    </div>
  );
}
