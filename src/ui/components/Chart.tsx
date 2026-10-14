/**
 * Wykres szeregow czasowych — lekki renderer SVG.
 *
 * Celowo bez biblioteki wykresow: potrzebujemy pelnej kontroli nad
 * skalowaniem, pasmem bezpiecznym i nakladaniem przebiegow z roznych
 * galezi czasu, a rysunek ma byc czytelny przy gestej siatce danych.
 */

import React from 'react';
import { fmt } from '../format';

export interface Series {
  key: string;
  label: string;
  color: string;
  points: [number, number][];
  dashed?: boolean;
}

export interface ChartProps {
  series: Series[];
  width?: number;
  height?: number;
  unit?: string;
  /** Pasmo wartosci bezpiecznych rysowane w tle. */
  safe?: [number, number];
  /** Wymuszony zakres osi pionowej. */
  domain?: [number, number];
  /** Pozycja kursora czasu. */
  cursorT?: number;
  /** Formatowanie etykiet osi czasu. */
  formatTime: (t: number) => string;
  precision?: number;
  title?: string;
  now?: string;
}

const PAD = { top: 8, right: 10, bottom: 18, left: 46 };

export function Chart({
  series,
  width = 380,
  height = 130,
  safe,
  domain,
  cursorT,
  formatTime,
  precision = 2,
  title,
  now,
  unit,
}: ChartProps): React.JSX.Element {
  const all = series.flatMap((s) => s.points);
  if (!all.length) {
    return (
      <div className="chart">
        {title && (
          <header>
            <span>{title}</span>
            {now && <span className="now">{now}</span>}
          </header>
        )}
        <div className="empty">Brak danych — uruchom symulacje.</div>
      </div>
    );
  }

  let tMin = Infinity;
  let tMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const [t, v] of all) {
    if (t < tMin) tMin = t;
    if (t > tMax) tMax = t;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  if (domain) {
    vMin = Math.min(vMin, domain[0]);
    vMax = Math.max(vMax, domain[1]);
  }
  if (safe) {
    vMin = Math.min(vMin, safe[0]);
    vMax = Math.max(vMax, safe[1]);
  }
  if (!(tMax > tMin)) tMax = tMin + 1;
  if (!(vMax > vMin)) {
    const pad = Math.max(1e-6, Math.abs(vMin) * 0.1);
    vMin -= pad;
    vMax += pad;
  }
  const span = vMax - vMin;
  vMin -= span * 0.06;
  vMax += span * 0.06;

  const iw = width - PAD.left - PAD.right;
  const ih = height - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - tMin) / (tMax - tMin)) * iw;
  const y = (v: number) => PAD.top + ih - ((v - vMin) / (vMax - vMin)) * ih;

  const path = (points: [number, number][]) => {
    let d = '';
    for (let i = 0; i < points.length; i++) {
      const [t, v] = points[i];
      d += `${i === 0 ? 'M' : 'L'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`;
    }
    return d;
  };

  const ticks = 3;
  const vTicks = Array.from({ length: ticks + 1 }, (_, i) => vMin + ((vMax - vMin) * i) / ticks);

  return (
    <div className="chart">
      {title && (
        <header>
          <span>
            {title}
            {unit ? <span className="dim"> [{unit}]</span> : null}
          </span>
          {now && <span className="now">{now}</span>}
        </header>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" height={height}>
        {safe && (
          <rect
            className="safe"
            x={PAD.left}
            y={y(Math.min(safe[1], vMax))}
            width={iw}
            height={Math.max(0, y(Math.max(safe[0], vMin)) - y(Math.min(safe[1], vMax)))}
          />
        )}
        {vTicks.map((v, i) => (
          <g key={i}>
            <line className="grid" x1={PAD.left} y1={y(v)} x2={width - PAD.right} y2={y(v)} />
            <text x={PAD.left - 4} y={y(v) + 3} textAnchor="end">
              {fmt(v, precision)}
            </text>
          </g>
        ))}
        <line className="axis" x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + ih} />
        <line className="axis" x1={PAD.left} y1={PAD.top + ih} x2={width - PAD.right} y2={PAD.top + ih} />

        {series.map((s) => (
          <path
            key={s.key}
            className="series"
            d={path(s.points)}
            stroke={s.color}
            strokeDasharray={s.dashed ? '4 3' : undefined}
          />
        ))}

        {cursorT !== undefined && cursorT >= tMin && cursorT <= tMax && (
          <line x1={x(cursorT)} y1={PAD.top} x2={x(cursorT)} y2={PAD.top + ih} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
        )}

        <text x={PAD.left} y={height - 5}>
          {formatTime(tMin)}
        </text>
        <text x={width - PAD.right} y={height - 5} textAnchor="end">
          {formatTime(tMax)}
        </text>
      </svg>
    </div>
  );
}
