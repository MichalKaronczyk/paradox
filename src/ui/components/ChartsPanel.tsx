/**
 * Panel wykresow.
 *
 * Każda wybrana metryka dostaje osobny wykres z pasmem bezpiecznym.
 * Jeśli wybrano gałąź do porównania, jej przebieg jest nakladany linia
 * przerywana — to podstawowe narzędzie oceny alternatywnych rzeczywistości.
 */

import React, { useState } from 'react';
import { useApp } from '../store';
import { Chart, type Series } from './Chart';
import { fmt, fmtSimTime } from '../format';
import { timelineToCsv } from '@persistence/experiment';
import { getStore } from '@persistence/store';

export function ChartsPanel(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const chartMetrics = useApp((s) => s.chartMetrics);
  const compareBranchId = useApp((s) => s.compareBranchId);
  const tick = useApp((s) => s.tick);
  const { toggleChartMetric, setChartMetrics } = useApp.getState();
  const [showAll, setShowAll] = useState(false);
  void tick;

  const tl = engine.timeline;
  const cursorT = tl.currentFrame.t;
  const compare = compareBranchId ? tl.branches.get(compareBranchId) : undefined;

  const exportCsv = async () => {
    const csv = timelineToCsv(engine);
    const name = `${engine.world.id}-${engine.scenario.id}-${tl.active.name.replace(/\s+/g, '_')}.csv`;
    const path = await getStore().exportText(name, csv);
    if (path) useApp.getState().toast('success', `Zapisano szereg czasowy: ${path}`);
  };

  return (
    <div className="scroll pad">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="label" style={{ whiteSpace: 'nowrap' }}>
          Przebiegi
        </span>
        <span className="spacer" />
        <button className="btn sm ghost" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Zwiń' : `Wszystkie (${engine.world.metrics.length})`}
        </button>
        <button className="btn sm ghost" onClick={() => setChartMetrics([...engine.world.defaultChartMetrics])}>
          Domyślne
        </button>
        <button className="btn sm ghost" onClick={exportCsv} title="Zapisz wszystkie metryki aktywnej gałęzi jako CSV">
          CSV
        </button>
      </div>

      <div className="legend">
        {engine.world.metrics
          .filter((m) => showAll || chartMetrics.includes(m.key))
          .map((m) => (
          <button
            key={m.key}
            className={chartMetrics.includes(m.key) ? 'on' : ''}
            onClick={() => toggleChartMetric(m.key)}
            title={m.description}
          >
            <i style={{ background: chartMetrics.includes(m.key) ? 'var(--accent)' : 'var(--line-strong)' }} />
            {m.label}
          </button>
        ))}
      </div>

      {compare && (
        <div className="tiny muted" style={{ marginBottom: 8 }}>
          Linia ciągła — gałąź „{tl.active.name}”. Linia przerywana — gałąź „{compare.name}”.
        </div>
      )}

      {chartMetrics.length === 0 && <div className="empty">Wybierz metryki z listy powyżej.</div>}

      {chartMetrics.map((key) => {
        const spec = engine.world.metrics.find((m) => m.key === key);
        if (!spec) return null;
        const series: Series[] = [
          {
            key: `${key}-main`,
            label: tl.active.name,
            color: tl.active.color,
            points: tl.series(key, tl.activeId, 900),
          },
        ];
        if (compare) {
          series.push({
            key: `${key}-cmp`,
            label: compare.name,
            color: compare.color,
            points: tl.series(key, compare.id, 900),
            dashed: true,
          });
        }
        const now = tl.currentFrame.observables[key];
        return (
          <Chart
            key={key}
            title={spec.label}
            unit={spec.unit}
            series={series}
            safe={spec.safe}
            domain={spec.domain}
            precision={spec.precision ?? 2}
            cursorT={cursorT}
            formatTime={(t) => fmtSimTime(engine.world.id, t)}
            now={`${fmt(now, spec.precision ?? 2)} ${spec.unit}`}
            height={132}
          />
        );
      })}
    </div>
  );
}
