/**
 * Misconception Mirror — porównanie modelu poprawnego z modelem hipotezy ucznia.
 *
 * Idea: uczeń formuluje założenie ("prąd zużywa się w obwodzie", "tlen nie
 * zależy od ciśnienia"). PARADOX nie dyskutuje — uruchamia DRUGI przebieg
 * tego samego silnika, w którym wyłączone jest konkretne prawo fizyki
 * odpowiadajace temu zalozeniu, i pokazuje gdzie oba światy się rozjezdzaja.
 *
 * Kluczowe: oba przebiegi licza te same równania numeryczne. Różnica jest
 * wynikiem matematyki, nie opowiesci modelu językowego.
 */

import type {
  MisconceptionAxis,
  Observables,
  ParamBag,
  SimState,
  WorldModule,
} from './types';
import { runCounterfactual } from './engine';

export const MC_PREFIX = 'mc:';

/** Czy dana reguła blednego modelu jest aktywna w tym przebiegu. */
export function mc(params: ParamBag, flag: string): boolean {
  return params[MC_PREFIX + flag] === true;
}

/** Zwraca kopie parametrow z wlaczonymi flagami danej osi bledu. */
export function withMisconception(params: ParamBag, axis: MisconceptionAxis): ParamBag {
  const flags = axis.patch({});
  const out: ParamBag = { ...params };
  for (const [k, v] of Object.entries(flags)) out[MC_PREFIX + k] = v;
  return out;
}

/** Zwraca kopie parametrow bez zadnych flag blednego modelu. */
export function withoutMisconceptions(params: ParamBag): ParamBag {
  const out: ParamBag = {};
  for (const [k, v] of Object.entries(params)) {
    if (!k.startsWith(MC_PREFIX)) out[k] = v;
  }
  return out;
}

export interface MirrorSeriesPoint {
  t: number;
  truth: number;
  hypothesis: number;
}

export interface MirrorResult {
  axis: MisconceptionAxis;
  metric: string;
  /** Punkty do wykresu porownawczego. */
  series: MirrorSeriesPoint[];
  /** Pierwsza chwila, w ktorej wzgledna roznica przekroczyla prog. */
  divergenceTime: number | null;
  divergenceThreshold: number;
  maxAbsDiff: number;
  maxRelDiff: number;
  finalTruth: number;
  finalHypothesis: number;
  /** Zdania opisowe zbudowane wylacznie z liczb silnika. */
  verdict: string[];
  /** Dodatkowe metryki, ktore tez sie rozjechaly. */
  sideEffects: { metric: string; truth: number; hypothesis: number; relDiff: number }[];
}

export interface MirrorOptions {
  duration: number;
  samples?: number;
  threshold?: number;
  /** Metryki dodatkowe sprawdzane na koncu przebiegu. */
  extraMetrics?: string[];
}

export function runMirror(
  world: WorldModule,
  startState: SimState,
  params: ParamBag,
  axis: MisconceptionAxis,
  opts: MirrorOptions
): MirrorResult {
  const threshold = opts.threshold ?? 0.02;
  const samples = opts.samples ?? 240;
  const base = withoutMisconceptions(params);
  const hypoParams = withMisconception(base, axis);

  const truthRun = runCounterfactual(world, startState, base, opts.duration, samples);
  const hypoRun = runCounterfactual(world, startState, hypoParams, opts.duration, samples);

  const metric = axis.focusMetric;
  const n = Math.min(truthRun.length, hypoRun.length);
  const series: MirrorSeriesPoint[] = [];
  let divergenceTime: number | null = null;
  let maxAbsDiff = 0;
  let maxRel = 0;

  for (let i = 0; i < n; i++) {
    const a = truthRun[i].o[metric] ?? NaN;
    const b = hypoRun[i].o[metric] ?? NaN;
    series.push({ t: truthRun[i].t, truth: a, hypothesis: b });
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const abs = Math.abs(a - b);
    const rel = abs / Math.max(1e-9, Math.abs(a));
    if (abs > maxAbsDiff) maxAbsDiff = abs;
    if (rel > maxRel) maxRel = rel;
    if (divergenceTime === null && rel > threshold) divergenceTime = truthRun[i].t;
  }

  const lastTruth = truthRun[n - 1]?.o ?? ({} as Observables);
  const lastHypo = hypoRun[n - 1]?.o ?? ({} as Observables);

  const extras = opts.extraMetrics ?? world.defaultChartMetrics;
  const sideEffects = extras
    .filter((m) => m !== metric)
    .map((m) => {
      const a = lastTruth[m] ?? NaN;
      const b = lastHypo[m] ?? NaN;
      const relDiff = Math.abs(a - b) / Math.max(1e-9, Math.abs(a));
      return { metric: m, truth: a, hypothesis: b, relDiff };
    })
    .filter((e) => Number.isFinite(e.relDiff) && e.relDiff > threshold)
    .sort((a, b) => b.relDiff - a.relDiff)
    .slice(0, 5);

  const spec = world.metrics.find((m) => m.key === metric);
  const unit = spec?.unit ?? '';
  const prec = spec?.precision ?? 2;
  /** Zapis liczby zgodny z polska konwencja — werdykt trafia wprost na ekran. */
  const fin = (x: number) => (Number.isFinite(x) ? x.toFixed(prec).replace('.', ',') : '—');
  const pct = (x: number, d = 1) => x.toFixed(d).replace('.', ',');

  const verdict: string[] = [];
  verdict.push(`Hipoteza: ${axis.claim}`);
  verdict.push(`Model fizyczny: ${axis.reality}`);
  if (divergenceTime === null) {
    verdict.push(
      `W tym scenariuszu oba modele dają praktycznie ten sam przebieg ${spec?.label ?? metric} ` +
        `(różnica maksymalnie ${pct(maxRel * 100, 2)} %, próg ${pct(threshold * 100, 0)} %). ` +
        `Założenie nie jest tutaj rozstrzygalne — zmień warunki początkowe, żeby je przetestowac.`
    );
  } else {
    const elapsed = divergenceTime - (truthRun[0]?.t ?? 0);
    verdict.push(
      elapsed <= 0
        ? `Modele rozjezdzaja się natychmiast, od pierwszej policzonej chwili ` +
          `(próg ${pct(threshold * 100, 0)} % różnicy wzglednej).`
        : `Modele rozjezdzaja się po ${formatDur(elapsed)} ` +
          `(próg ${pct(threshold * 100, 0)} % różnicy wzglednej).`
    );
    verdict.push(
      `Na końcu okna: model poprawny ${fin(lastTruth[metric])} ${unit}, ` +
        `model hipotezy ${fin(lastHypo[metric])} ${unit} — różnica ${fin(Math.abs((lastTruth[metric] ?? 0) - (lastHypo[metric] ?? 0)))} ${unit} ` +
        `(${pct(maxRel * 100)} % maksymalnie).`
    );
  }
  if (sideEffects.length) {
    verdict.push(
      `Założenie zmienia również: ` +
        sideEffects
          .map((e) => {
            const ms = world.metrics.find((m) => m.key === e.metric);
            return `${ms?.label ?? e.metric} (${pct(e.relDiff * 100, 0)} %)`;
          })
          .join(', ') +
        '.'
    );
  }

  return {
    axis,
    metric,
    series,
    divergenceTime,
    divergenceThreshold: threshold,
    maxAbsDiff,
    maxRelDiff: maxRel,
    finalTruth: lastTruth[metric] ?? NaN,
    finalHypothesis: lastHypo[metric] ?? NaN,
    verdict,
    sideEffects,
  };
}

function formatDur(s: number): string {
  const n = (x: number, d: number) => x.toFixed(d).replace('.', ',');
  if (s < 1) return `${n(s * 1000, 1)} ms`;
  if (s < 90) return `${n(s, 2)} s`;
  if (s < 5400) return `${n(s / 60, 1)} min`;
  if (s < 2 * 86400) return `${n(s / 3600, 1)} h`;
  return `${n(s / 86400, 2)} dni`;
}
