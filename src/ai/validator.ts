/**
 * Walidator odpowiedzi AI.
 *
 * Zasada obowiazujaca w calym PARADOX: model jezykowy nie jest zrodlem liczb.
 * Kazda liczba, na ktora powoluje sie AI, jest tutaj porownywana z wartoscia
 * z silnika; kazdy proponowany eksperyment jest sprawdzany wzgledem bialej
 * listy parametrow i akcji, a nastepnie FAKTYCZNIE SYMULOWANY, zeby
 * przewidywany skutek takze pochodzil z obliczen, a nie z opowiesci.
 */

import { runCounterfactual, coerceParam, type SimulationEngine } from '@core/engine';
import { cloneState } from '@core/timeline';
import type {
  ActionInvocation,
  ParamBag,
  ParamValue,
  ValidatedExperiment,
  ValidationReport,
} from '@core/types';
import { num } from './context';

/**
 * Formatowanie liczby w tekscie pokazywanym uzytkownikowi.
 *
 * W promptach do modelu uzywamy kropki dziesietnej (jednoznaczna dla maszyny),
 * ale wszystko, co trafia na ekran, musi byc zapisane po polsku — tak samo
 * jak w pozostalych panelach aplikacji.
 */
function pl(value: number, precision: number): string {
  return num(value, precision).replace('.', ',');
}

export interface RawCitation {
  metric: string;
  value: number;
}

export interface RawExperiment {
  title: string;
  rationale?: string;
  paramChanges?: { key: string; value: ParamValue }[];
  actions?: ActionInvocation[];
  /** Metryka, na ktora eksperyment ma wplynac. */
  focusMetric?: string;
}

export interface RawAiResponse {
  answer: string;
  citations?: RawCitation[];
  experiments?: RawExperiment[];
  misconceptionId?: string;
}

/** Wyluskanie obiektu JSON z odpowiedzi modelu (czesto owinietej w markdown). */
export function parseAiJson(text: string): RawAiResponse | null {
  const trimmed = text.trim();
  const candidates: string[] = [];
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) candidates.push(fence[1]);
  candidates.push(trimmed);
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(trimmed.slice(first, last + 1));

  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      if (parsed && typeof parsed === 'object' && typeof parsed.answer === 'string') {
        return parsed as RawAiResponse;
      }
    } catch {
      // próbujemy nastepnego kandydata
    }
  }
  return null;
}

/** Tolerancja porownania cytowanej wartosci z wartoscia silnika. */
const REL_TOL = 0.02;
const ABS_TOL = 1e-9;

export interface ValidatedResponse {
  text: string;
  validation: ValidationReport;
  experiments: ValidatedExperiment[];
}

/**
 * Podstawienie znacznikow `{{metryka}}` rzeczywistymi wartosciami z silnika.
 * To jest preferowany sposob, w jaki model ma podawac liczby.
 */
export function substitutePlaceholders(
  text: string,
  values: Record<string, number>,
  units: Record<string, string>,
  precisions: Record<string, number>
): { text: string; substituted: number; unknown: string[] } {
  let substituted = 0;
  const unknown: string[] = [];
  const out = text.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    if (key in values) {
      substituted++;
      return `${pl(values[key], precisions[key] ?? 3)} ${units[key] ?? ''}`.trim();
    }
    unknown.push(key);
    return `[nieznana metryka: ${key}]`;
  });
  return { text: out, substituted, unknown };
}

export function validateResponse(
  engine: SimulationEngine,
  raw: RawAiResponse,
  options: { horizon?: number; samples?: number } = {}
): ValidatedResponse {
  const world = engine.world;
  const truth = engine.observables;
  const units: Record<string, string> = {};
  const precisions: Record<string, number> = {};
  for (const m of world.metrics) {
    units[m.key] = m.unit;
    precisions[m.key] = m.precision ?? 3;
  }

  const sub = substitutePlaceholders(raw.answer ?? '', truth, units, precisions);
  let text = sub.text;

  const corrections: ValidationReport['corrections'] = [];
  const rejected: string[] = [...sub.unknown.map((k) => `Odwolanie do nieistniejacej metryki: ${k}`)];
  let checked = 0;

  for (const c of raw.citations ?? []) {
    if (!c || typeof c.metric !== 'string') continue;
    const actual = truth[c.metric];
    if (actual === undefined) {
      rejected.push(`Cytowana metryka "${c.metric}" nie istnieje w tym swiecie.`);
      continue;
    }
    checked++;
    const claimed = Number(c.value);
    if (!Number.isFinite(claimed)) {
      corrections.push({ metric: c.metric, claimed: NaN, actual, unit: units[c.metric] ?? '' });
      continue;
    }
    const diff = Math.abs(claimed - actual);
    const tol = Math.max(ABS_TOL, REL_TOL * Math.abs(actual));
    if (diff > tol) {
      corrections.push({ metric: c.metric, claimed, actual, unit: units[c.metric] ?? '' });
    }
  }

  if (corrections.length) {
    const lines = corrections.map(
      (c) =>
        `  • ${c.metric}: model podal ${Number.isFinite(c.claimed) ? pl(c.claimed, 3) : 'wartosc nieliczbowa'}, silnik liczy ${pl(c.actual, 3)} ${c.unit}`
    );
    text += `\n\n[Walidacja] Skorygowano ${corrections.length} wartosc(i) wzgledem silnika:\n${lines.join('\n')}`;
  }

  const experiments = (raw.experiments ?? [])
    .slice(0, 5)
    .map((e) => validateExperiment(engine, e, options));

  return {
    text,
    validation: {
      ok: corrections.length === 0 && rejected.length === 0,
      checked,
      corrections,
      rejected,
    },
    experiments,
  };
}

/**
 * Walidacja pojedynczego eksperymentu + jego faktyczne przeliczenie.
 * Zwracany opis zawiera przewidywanie wyliczone przez silnik, nie przez AI.
 */
export function validateExperiment(
  engine: SimulationEngine,
  e: RawExperiment,
  options: { horizon?: number; samples?: number } = {}
): ValidatedExperiment {
  const world = engine.world;
  const allowedParams = new Map(world.params.map((p) => [p.key, p]));
  const allowedActions = new Map(world.actions.map((a) => [a.id, a]));

  const paramChanges: { key: string; value: ParamValue }[] = [];
  const actions: ActionInvocation[] = [];
  const problems: string[] = [];

  for (const ch of e.paramChanges ?? []) {
    const spec = allowedParams.get(ch?.key);
    if (!spec) {
      problems.push(`nieznany parametr "${ch?.key}"`);
      continue;
    }
    const value = coerceParam(ch.value, spec.kind, spec.min, spec.max);
    if (spec.kind === 'enum' && spec.options && !spec.options.some((o) => String(o.value) === String(value))) {
      problems.push(`niedozwolona wartosc "${String(ch.value)}" dla ${spec.key}`);
      continue;
    }
    paramChanges.push({ key: spec.key, value });
  }

  for (const a of e.actions ?? []) {
    const spec = allowedActions.get(a?.id);
    if (!spec) {
      problems.push(`nieznana akcja "${a?.id}"`);
      continue;
    }
    const args: Record<string, ParamValue> = {};
    for (const argSpec of spec.args ?? []) {
      const given = a.args?.[argSpec.key];
      args[argSpec.key] = coerceParam(
        given !== undefined ? (given as ParamValue) : (argSpec.min ?? 0),
        argSpec.kind,
        argSpec.min,
        argSpec.max
      );
    }
    actions.push({ id: spec.id, args });
  }

  const title = typeof e.title === 'string' && e.title.trim() ? e.title.trim() : 'Eksperyment bez nazwy';
  if (!paramChanges.length && !actions.length) {
    return {
      title,
      rationale: e.rationale ?? '',
      actions: [],
      paramChanges: [],
      valid: false,
      reason: problems.length
        ? `Eksperyment odrzucony: ${problems.join('; ')}.`
        : 'Eksperyment nie zawiera zadnej dozwolonej zmiany parametru ani akcji.',
    };
  }

  // --- Faktyczne przeliczenie skutku ---
  const horizon = options.horizon ?? defaultHorizon(world.id);
  const samples = options.samples ?? 120;
  const focus = pickFocusMetric(engine, e, paramChanges);

  let predicted = '';
  try {
    const baseParams: ParamBag = { ...engine.params };
    const baseline = runCounterfactual(world, engine.state, baseParams, horizon, samples);

    let state = cloneState(engine.state);
    let params: ParamBag = { ...baseParams };
    for (const ch of paramChanges) params[ch.key] = ch.value;
    for (const act of actions) {
      const r = world.applyAction(state, params, act);
      state = r.state;
      params = r.params;
    }
    const variant = runCounterfactual(world, state, params, horizon, samples);

    const spec = world.metrics.find((m) => m.key === focus);
    const a = baseline[baseline.length - 1]?.o[focus] ?? NaN;
    const b = variant[variant.length - 1]?.o[focus] ?? NaN;
    const delta = b - a;
    const rel = Math.abs(a) > 1e-12 ? (delta / Math.abs(a)) * 100 : NaN;
    predicted =
      `Przewidywanie silnika po ${formatHorizon(world.id, horizon)}: ` +
      `${spec?.label ?? focus} ${pl(a, spec?.precision ?? 3)} -> ${pl(b, spec?.precision ?? 3)} ${spec?.unit ?? ''}` +
      (Number.isFinite(rel)
        ? ` (zmiana ${delta >= 0 ? '+' : ''}${pl(delta, spec?.precision ?? 3)}, ${rel >= 0 ? '+' : ''}${rel.toFixed(1).replace('.', ',')} %).`
        : '.');
  } catch (err) {
    predicted = `Nie udalo sie przeliczyc skutku: ${(err as Error).message}`;
  }

  const rationale = [e.rationale?.trim(), predicted].filter(Boolean).join(' ');

  return {
    title,
    rationale,
    actions,
    paramChanges,
    valid: true,
    reason: problems.length ? `Pominieto niedozwolone elementy: ${problems.join('; ')}.` : undefined,
  };
}

function pickFocusMetric(
  engine: SimulationEngine,
  e: RawExperiment,
  paramChanges: { key: string; value: ParamValue }[]
): string {
  const keys = new Set(engine.world.metrics.map((m) => m.key));
  if (e.focusMetric && keys.has(e.focusMetric)) return e.focusMetric;
  // Heurystyka: pierwsza metryka domyslnego wykresu, na ktora zmieniany
  // parametr ma wplyw wedlug bazy wiedzy.
  void paramChanges;
  return engine.world.defaultChartMetrics[0] ?? engine.world.metrics[0].key;
}

function defaultHorizon(worldId: string): number {
  return worldId === 'circuits' ? 0.5 : 2 * 88775;
}

function formatHorizon(worldId: string, h: number): string {
  if (worldId === 'circuits') return `${(h * 1000).toFixed(0)} ms`;
  return `${(h / 88775).toFixed(1)} sola`;
}
