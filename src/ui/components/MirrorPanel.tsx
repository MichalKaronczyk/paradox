/**
 * Misconception Mirror.
 *
 * Użytkownik wybiera założenie, które chce sprawdzić. System uruchamia
 * drugi przebieg tego samego silnika z wylaczonym konkretnym prawem fizyki
 * i pokazuje, gdzie oba światy się rozjezdzaja — z liczbami, nie z opowiescia.
 */

import React, { useState } from 'react';
import { useApp } from '../store';
import { Chart, type Series } from './Chart';
import { fmt, fmtDuration, fmtSimTime } from '../format';
import { SOL_SECONDS } from '@core/constants';

export function MirrorPanel(): React.JSX.Element {
  const engine = useApp((s) => s.engine);
  const mirror = useApp((s) => s.mirror);
  const busy = useApp((s) => s.mirrorBusy);
  const axisId = useApp((s) => s.mirrorAxisId);
  const tick = useApp((s) => s.tick);
  const { runMirrorAxis, clearMirror } = useApp.getState();
  void tick;

  const world = engine.world;
  const isCircuits = world.id === 'circuits';
  const [horizon, setHorizon] = useState(world.defaultMirrorDuration);

  const options = isCircuits
    ? [
        { v: 0.1, l: '100 ms' },
        { v: 0.3, l: '300 ms' },
        { v: 0.6, l: '600 ms' },
        { v: 1.5, l: '1,5 s' },
      ]
    : [
        { v: 2 * SOL_SECONDS, l: '2 sole' },
        { v: 5 * SOL_SECONDS, l: '5 soli' },
        { v: 10 * SOL_SECONDS, l: '10 soli' },
        { v: 20 * SOL_SECONDS, l: '20 soli' },
      ];

  const spec = mirror ? world.metrics.find((m) => m.key === mirror.metric) : undefined;

  return (
    <div className="scroll pad">
      <div className="prose" style={{ marginBottom: 12 }}>
        <h3>Porównanie alternatywnych modeli</h3>
        <p>
          Wybierz założenie, które chcesz sprawdzić. PARADOX uruchomi <strong>drugi przebieg tego samego silnika</strong>{' '}
          — z wylaczonym dokładnie tym prawem fizyki, które to założenie narusza — i pokaze, w którym momencie
          oba światy przestaja być do siebie podobne.
        </p>
      </div>

      <div className="row" style={{ marginBottom: 10 }}>
        <span className="label">Okno porównania</span>
        <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} style={{ width: 110 }}>
          {options.map((o) => (
            <option key={o.v} value={o.v}>
              {o.l}
            </option>
          ))}
        </select>
        <span className="tiny dim">start: {fmtSimTime(world.id, engine.timeline.currentFrame.t)}</span>
      </div>

      {mirror && (
        <div style={{ marginTop: 16 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="label">Wynik porównania</span>
            <span className="spacer" />
            <button className="btn sm ghost" onClick={clearMirror}>
              Zamknij
            </button>
          </div>

          <Chart
            title={`${spec?.label ?? mirror.metric} — model poprawny vs model hipotezy`}
            unit={spec?.unit}
            series={[
              {
                key: 'truth',
                label: 'model poprawny',
                color: 'var(--ok)',
                points: mirror.series.map((p) => [p.t, p.truth] as [number, number]),
              } as Series,
              {
                key: 'hypo',
                label: 'model hipotezy',
                color: 'var(--accent)',
                points: mirror.series.map((p) => [p.t, p.hypothesis] as [number, number]),
                dashed: true,
              } as Series,
            ]}
            safe={spec?.safe}
            domain={spec?.domain}
            precision={spec?.precision ?? 2}
            formatTime={(t) => fmtSimTime(world.id, t)}
            height={160}
          />

          <div className="tiny" style={{ marginBottom: 10 }}>
            <span className="okc">— ciągła</span> <span className="dim">model poprawny</span>
            {'   '}
            <span className="acc">- - przerywana</span> <span className="dim">model hipotezy</span>
          </div>

          <div style={{ marginBottom: 10 }}>
            <div className="kv">
              <span>Moment rozjechania się modeli</span>
              <span>
                {mirror.divergenceTime === null
                  ? 'nie nastapilo'
                  : fmtDuration(world.id, mirror.divergenceTime - mirror.series[0].t)}
              </span>
            </div>
            <div className="kv">
              <span>Maksymalna różnica wzgledna</span>
              <span>{fmt(mirror.maxRelDiff * 100, 2)} %</span>
            </div>
            <div className="kv">
              <span>Maksymalna różnica bezwzgledna</span>
              <span>
                {fmt(mirror.maxAbsDiff, spec?.precision ?? 3)} {spec?.unit}
              </span>
            </div>
            <div className="kv">
              <span>Wartość końcowa — model poprawny</span>
              <span>
                {fmt(mirror.finalTruth, spec?.precision ?? 3)} {spec?.unit}
              </span>
            </div>
            <div className="kv">
              <span>Wartość końcowa — model hipotezy</span>
              <span>
                {fmt(mirror.finalHypothesis, spec?.precision ?? 3)} {spec?.unit}
              </span>
            </div>
          </div>

          {mirror.verdict.map((v, i) => (
            <div key={i} className="verdict">
              {v}
            </div>
          ))}

          {mirror.sideEffects.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div className="label" style={{ marginBottom: 4 }}>
                Skutki uboczne założenia
              </div>
              {mirror.sideEffects.map((e) => {
                const s = world.metrics.find((m) => m.key === e.metric);
                return (
                  <div key={e.metric} className="kv">
                    <span>{s?.label ?? e.metric}</span>
                    <span>
                      {fmt(e.truth, s?.precision ?? 2)} → {fmt(e.hypothesis, s?.precision ?? 2)} {s?.unit} ({fmt(e.relDiff * 100, 0)} %)
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="tiny dim" style={{ marginTop: 12 }}>
            Oba przebiegi policzyl ten sam integrator, na tym samym stanie początkowym. Jedyna różnica to
            wyłączone prawo fizyczne odpowiadajace sprawdzanemu zalozeniu. Komentarz warstwy AI znajdziesz
            w panelu rozmowy.
          </div>
        </div>
      )}
      <div className="label" style={{ margin: '14px 0 6px' }}>
        Założenia do sprawdzenia
      </div>
      {world.misconceptions.map((axis) => (
        <div key={axis.id} className={`axis-card ${axisId === axis.id ? 'sel' : ''}`}>
          <div className="label">{axis.label}</div>
          <div className="claim">{axis.claim}</div>
          <button className="btn sm" disabled={busy} onClick={() => void runMirrorAxis(axis.id, horizon)}>
            {busy && axisId === axis.id ? 'Liczenie...' : 'Sprawdź to założenie'}
          </button>
        </div>
      ))}

    </div>
  );
}
