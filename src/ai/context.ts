/**
 * Budowa kontekstu dla warstwy AI.
 *
 * Kontekst jest w calosci wyliczony przez silnik: biezace wartosci metryk,
 * trendy policzone z historii ramek, lista zdarzen, dostepne parametry
 * i akcje. Model jezykowy nie dostaje mozliwosci "wymyslenia" liczby —
 * dostaje liczby gotowe i ma je tylko zinterpretowac.
 */

import type { SimulationEngine } from '@core/engine';
import type { MetricSpec, Observables, ParamBag, SimEvent, WorldModule } from '@core/types';
import { knowledgeFor } from './knowledge';

export interface MetricReading {
  key: string;
  label: string;
  unit: string;
  value: number;
  /** Zmiana na jednostke czasu wyliczona z ostatnich ramek. */
  trendPerSecond: number;
  /** Slowny opis trendu. */
  trend: 'rosnie' | 'maleje' | 'stabilne';
  safe?: [number, number];
  inSafeRange: boolean;
  precision: number;
}

export interface SimContext {
  worldId: string;
  worldName: string;
  discipline: string;
  scenarioName: string;
  scenarioSummary: string;
  time: number;
  timeLabel: string;
  stateSummary: string;
  metrics: MetricReading[];
  recentEvents: SimEvent[];
  objectives: { label: string; value: number; met: boolean; achieved: boolean }[];
  params: { key: string; label: string; value: unknown; unit?: string; min?: number; max?: number }[];
  actions: { id: string; label: string; description: string; args: string[] }[];
  misconceptions: { id: string; label: string; claim: string }[];
  laws: { metric: string; law: string }[];
  branchName: string;
  branchCount: number;
}

/** Ile ostatnich ramek bierzemy do wyznaczenia trendu. */
const TREND_WINDOW = 12;

export function buildContext(engine: SimulationEngine, focusMetrics?: string[]): SimContext {
  const world = engine.world;
  const frames = engine.timeline.frames;
  const cursor = engine.timeline.cursor;
  const current = frames[cursor];
  const past = frames[Math.max(0, cursor - TREND_WINDOW)];
  const dt = Math.max(1e-9, current.t - past.t);

  const keys = focusMetrics?.length
    ? world.metrics.filter((m) => focusMetrics.includes(m.key))
    : world.metrics;

  const metrics: MetricReading[] = keys.map((spec: MetricSpec) => {
    const value = current.observables[spec.key] ?? NaN;
    const prev = past.observables[spec.key] ?? value;
    const slope = (value - prev) / dt;
    const scale = Math.max(1e-9, Math.abs(value));
    const rel = Math.abs(slope * dt) / scale;
    return {
      key: spec.key,
      label: spec.label,
      unit: spec.unit,
      value,
      trendPerSecond: slope,
      trend: rel < 1e-4 ? 'stabilne' : slope > 0 ? 'rosnie' : 'maleje',
      safe: spec.safe,
      inSafeRange: spec.safe ? value >= spec.safe[0] && value <= spec.safe[1] : true,
      precision: spec.precision ?? 3,
    };
  });

  const recentEvents: SimEvent[] = [];
  for (let i = cursor; i >= 0 && recentEvents.length < 12; i--) {
    for (const e of frames[i].events) recentEvents.push(e);
  }
  recentEvents.reverse();

  const kb = knowledgeFor(world.id);

  return {
    worldId: world.id,
    worldName: world.name,
    discipline: world.discipline,
    scenarioName: engine.scenario.name,
    scenarioSummary: engine.scenario.summary,
    time: current.t,
    timeLabel: formatSimTime(world, current.t),
    stateSummary: world.describe(current.state, engine.params, current.observables),
    metrics,
    recentEvents,
    objectives: engine.objectives().map((o) => ({
      label: o.spec.label,
      value: o.value,
      met: o.met,
      achieved: o.achieved,
    })),
    params: world.params.map((p) => ({
      key: p.key,
      label: p.label,
      value: engine.params[p.key],
      unit: p.unit,
      min: p.min,
      max: p.max,
    })),
    actions: world.actions.map((a) => ({
      id: a.id,
      label: a.label,
      description: a.description,
      args: (a.args ?? []).map((x) => `${x.key}:${x.kind}${x.unit ? ` [${x.unit}]` : ''}${x.min !== undefined ? ` ${x.min}..${x.max}` : ''}`),
    })),
    misconceptions: world.misconceptions.map((x) => ({ id: x.id, label: x.label, claim: x.claim })),
    laws: Object.entries(kb).map(([metric, v]) => ({ metric, law: v.law })),
    branchName: engine.timeline.active.name,
    branchCount: engine.timeline.branches.size,
  };
}

export function formatSimTime(world: WorldModule, t: number): string {
  if (world.id === 'circuits') {
    if (t < 1) return `${(t * 1000).toFixed(2)} ms`;
    return `${t.toFixed(4)} s`;
  }
  const sol = t / 88775;
  return `sol ${sol.toFixed(3)} (${(t / 3600).toFixed(2)} h)`;
}

/** Zwiezla, czytelna dla modelu reprezentacja tekstowa kontekstu. */
export function contextToPrompt(ctx: SimContext, focus: string[] = []): string {
  const fmt = (m: MetricReading) =>
    `  - ${m.key} (${m.label}): ${num(m.value, m.precision)} ${m.unit}` +
    `, trend: ${m.trend}` +
    (m.safe ? `, zakres bezpieczny ${m.safe[0]}..${m.safe[1]}${m.inSafeRange ? ' (OK)' : ' (POZA ZAKRESEM)'}` : '');

  const important = ctx.metrics.filter(
    (m) => focus.includes(m.key) || !m.inSafeRange || Math.abs(m.trendPerSecond) > 0
  );
  const shown = (important.length >= 6 ? important : ctx.metrics).slice(0, 30);

  const lines: string[] = [
    `SWIAT: ${ctx.worldName} — ${ctx.discipline}`,
    `SCENARIUSZ: ${ctx.scenarioName}. ${ctx.scenarioSummary}`,
    `GALAZ CZASU: ${ctx.branchName} (lacznie ${ctx.branchCount})`,
    `CZAS SYMULACJI: ${ctx.timeLabel}`,
    '',
    'OPIS STANU (wygenerowany przez silnik):',
    ctx.stateSummary,
    '',
    'ODCZYTY METRYK (wartosci rzeczywiste z silnika):',
    ...shown.map(fmt),
  ];

  if (ctx.recentEvents.length) {
    lines.push('', 'OSTATNIE ZDARZENIA:');
    for (const e of ctx.recentEvents.slice(-8)) {
      lines.push(`  - [${e.severity}] ${e.message}`);
    }
  }

  if (ctx.objectives.length) {
    lines.push('', 'CELE MISJI:');
    for (const o of ctx.objectives) {
      lines.push(`  - ${o.label}: ${o.achieved ? 'osiagniety' : o.met ? 'spelniony teraz' : 'niespelniony'} (wartosc ${num(o.value, 3)})`);
    }
  }

  lines.push('', 'PARAMETRY, KTORE MOZNA ZMIENIC:');
  for (const p of ctx.params) {
    lines.push(
      `  - ${p.key} (${p.label}) = ${String(p.value)}${p.unit ? ` ${p.unit}` : ''}` +
        (p.min !== undefined ? ` [zakres ${p.min}..${p.max}]` : '')
    );
  }

  lines.push('', 'DOSTEPNE AKCJE:');
  for (const a of ctx.actions) {
    lines.push(`  - ${a.id}: ${a.label}${a.args.length ? ` (argumenty: ${a.args.join(', ')})` : ''}`);
  }

  if (ctx.laws.length) {
    lines.push('', 'PRAWA ZAIMPLEMENTOWANE W SILNIKU:');
    for (const l of ctx.laws) lines.push(`  - ${l.metric}: ${l.law}`);
  }

  lines.push('', 'ZNANE BLEDY POZNAWCZE W TYM SWIECIE:');
  for (const mcpt of ctx.misconceptions) lines.push(`  - ${mcpt.id}: ${mcpt.claim}`);

  return lines.join('\n');
}

export function num(x: number, precision = 3): string {
  if (!Number.isFinite(x)) return '—';
  if (Math.abs(x) >= 1e6 || (Math.abs(x) < 1e-4 && x !== 0)) return x.toExponential(2);
  return x.toFixed(precision);
}

/** Mapa metryka -> wartosc, uzywana przez walidator i podstawienia. */
export function metricMap(o: Observables): Record<string, number> {
  return { ...o };
}

/** Lista kluczy parametrow dozwolonych do zmiany — biala lista dla AI. */
export function allowedParamKeys(world: WorldModule): Set<string> {
  return new Set(world.params.map((p) => p.key));
}

export function paramRange(world: WorldModule, key: string): { min?: number; max?: number; kind: string } | null {
  const p = world.params.find((x) => x.key === key);
  return p ? { min: p.min, max: p.max, kind: p.kind } : null;
}

export function currentParams(engine: SimulationEngine): ParamBag {
  return { ...engine.params };
}
