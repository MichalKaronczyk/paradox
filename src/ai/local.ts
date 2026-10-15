/**
 * Lokalny silnik wyjasnien — tryb dzialania bez zewnetrznego API.
 *
 * Nie jest to model jezykowy ani jego namiastka. To deterministyczny
 * analizator stanu symulacji: diagnozuje metryki poza zakresem, wylicza
 * trendy z historii ramek, dobiera odpowiednie prawo fizyczne z bazy wiedzy
 * i buduje z tego wyjasnienie oraz propozycje eksperymentow.
 *
 * Wszystkie liczby pochodza z silnika symulacji. Propozycje eksperymentow
 * przechodza przez ten sam walidator, co odpowiedzi modeli zewnetrznych,
 * wiec ich skutki sa faktycznie przeliczane.
 */

import type { SimulationEngine } from '@core/engine';
import type { MetricSpec, SimEvent } from '@core/types';
import { buildContext, num as rawNum, type MetricReading, type SimContext } from './context';
import { knowledgeFor, matchTopics } from './knowledge';
import type { RawAiResponse, RawExperiment } from './validator';

/** Liczba w zapisie polskim — tekst lokalnego silnika trafia wprost na ekran. */
const num = (x: number, precision = 3): string => rawNum(x, precision).replace('.', ',');

export interface Diagnosis {
  metric: MetricReading;
  spec: MetricSpec;
  kind: 'ponizej' | 'powyzej';
  distance: number;
  /** Czas do powrotu do zakresu lub do dalszego pogorszenia [s], jesli da sie oszacowac. */
  etaSeconds: number | null;
}

/** Metryki poza zakresem bezpiecznym, posortowane wg dotkliwosci. */
export function diagnose(ctx: SimContext, world: { metrics: MetricSpec[] }): Diagnosis[] {
  const out: Diagnosis[] = [];
  for (const m of ctx.metrics) {
    if (!m.safe) continue;
    const spec = world.metrics.find((s) => s.key === m.key);
    if (!spec) continue;
    const [lo, hi] = m.safe;
    if (m.value < lo) {
      const eta = m.trendPerSecond > 0 ? (lo - m.value) / m.trendPerSecond : null;
      out.push({ metric: m, spec, kind: 'ponizej', distance: lo - m.value, etaSeconds: eta });
    } else if (m.value > hi) {
      const eta = m.trendPerSecond < 0 ? (m.value - hi) / -m.trendPerSecond : null;
      out.push({ metric: m, spec, kind: 'powyzej', distance: m.value - hi, etaSeconds: eta });
    }
  }
  out.sort((a, b) => b.distance / Math.max(1e-9, Math.abs(b.metric.value)) - a.distance / Math.max(1e-9, Math.abs(a.metric.value)));
  return out;
}

/** Metryki, ktore zmierzaja w strone przekroczenia zakresu. */
export function trendingRisks(ctx: SimContext, horizonSeconds: number): { metric: MetricReading; eta: number; bound: 'dolna' | 'gorna' }[] {
  const out: { metric: MetricReading; eta: number; bound: 'dolna' | 'gorna' }[] = [];
  for (const m of ctx.metrics) {
    if (!m.safe || !Number.isFinite(m.trendPerSecond) || m.trendPerSecond === 0) continue;
    const [lo, hi] = m.safe;
    if (m.value >= lo && m.value <= hi) {
      if (m.trendPerSecond < 0) {
        const eta = (m.value - lo) / -m.trendPerSecond;
        if (eta > 0 && eta < horizonSeconds) out.push({ metric: m, eta, bound: 'dolna' });
      } else {
        const eta = (hi - m.value) / m.trendPerSecond;
        if (eta > 0 && eta < horizonSeconds) out.push({ metric: m, eta, bound: 'gorna' });
      }
    }
  }
  out.sort((a, b) => a.eta - b.eta);
  return out;
}

function formatSeconds(worldId: string, s: number): string {
  if (worldId === 'circuits') return s < 1 ? `${(s * 1000).toFixed(1)} ms` : `${s.toFixed(3)} s`;
  if (s < 3600) return `${(s / 60).toFixed(0)} min`;
  if (s < 2 * 88775) return `${(s / 3600).toFixed(1)} h`;
  return `${(s / 88775).toFixed(2)} sola`;
}

function reading(ctx: SimContext, key: string): MetricReading | undefined {
  return ctx.metrics.find((m) => m.key === key);
}

function fmtReading(m: MetricReading): string {
  return `${m.label} = ${num(m.value, m.precision)} ${m.unit}`.trim();
}

/**
 * Budowa eksperymentu na podstawie dzwigni z bazy wiedzy.
 * Wartosc docelowa jest dobierana wzgledem biezacej, w granicach zakresu.
 */
function leverExperiment(
  engine: SimulationEngine,
  lever: { param: string; direction: 'up' | 'down'; note: string },
  focusMetric: string,
  strength = 0.5
): RawExperiment | null {
  const spec = engine.world.params.find((p) => p.key === lever.param);
  if (!spec) return null;
  const currentRaw = engine.params[lever.param];

  if (spec.kind === 'boolean') {
    return {
      title: `${lever.direction === 'up' ? 'Wlacz' : 'Wylacz'}: ${spec.label}`,
      rationale: lever.note,
      paramChanges: [{ key: spec.key, value: lever.direction === 'up' }],
      focusMetric,
    };
  }
  if (spec.kind === 'enum') return null;

  const current = typeof currentRaw === 'number' ? currentRaw : spec.min ?? 0;
  const min = spec.min ?? 0;
  const max = spec.max ?? current * 4 + 1;
  const span = max - min;
  let target =
    lever.direction === 'up'
      ? current + Math.max(span * 0.1, Math.abs(current) * strength)
      : current - Math.max(span * 0.1, Math.abs(current) * strength);
  target = Math.min(max, Math.max(min, target));
  if (spec.kind === 'integer') target = Math.round(target);
  if (Math.abs(target - current) < 1e-9) return null;

  return {
    title: `${spec.label}: ${num(current, 2)} -> ${num(target, 2)} ${spec.unit ?? ''}`.trim(),
    rationale: lever.note,
    paramChanges: [{ key: spec.key, value: target }],
    focusMetric,
  };
}

/** Pelna odpowiedz lokalnego silnika na pytanie uzytkownika. */
export function localAnswer(engine: SimulationEngine, question: string): RawAiResponse {
  const ctx = buildContext(engine);
  const world = engine.world;
  const kb = knowledgeFor(world.id);
  const topics = matchTopics(world.id, question);
  const problems = diagnose(ctx, world);
  const risks = trendingRisks(ctx, world.id === 'circuits' ? 1 : 5 * 88775);

  // Metryki, na ktorych skupia sie odpowiedz.
  const focusKeys = topics.length
    ? topics.slice(0, 3)
    : problems.length
      ? problems.slice(0, 3).map((p) => p.metric.key)
      : world.defaultChartMetrics.slice(0, 3);

  const sections: string[] = [];
  const citations: { metric: string; value: number }[] = [];
  const experiments: RawExperiment[] = [];

  sections.push(`**Stan na ${ctx.timeLabel}** — galaz "${ctx.branchName}".`);

  // --- Odczyty ---
  const readings = focusKeys.map((k) => reading(ctx, k)).filter((m): m is MetricReading => !!m);
  if (readings.length) {
    sections.push(
      readings
        .map((m) => {
          citations.push({ metric: m.key, value: m.value });
          const tr =
            m.trend === 'stabilne'
              ? 'bez zmian'
              : `${m.trend} o ${num(Math.abs(m.trendPerSecond) * trendScale(world.id), 3)} ${m.unit}/${trendUnit(world.id)}`;
          const range = m.safe ? (m.inSafeRange ? ' — w zakresie bezpiecznym' : ' — **poza zakresem bezpiecznym**') : '';
          return `- ${fmtReading(m)} (${tr})${range}`;
        })
        .join('\n')
    );
  }

  // --- Dlaczego tak jest ---
  for (const key of focusKeys) {
    const entry = kb[key];
    if (!entry) continue;
    sections.push(`**Dlaczego ${nameOf(world, key)} ma taka wartosc**\n${entry.law}`);
    const driverLines = entry.drivers
      .map((d) => {
        const p = world.params.find((x) => x.key === d);
        if (p) return `  - ${p.label} = ${String(engine.params[d])}${p.unit ? ` ${p.unit}` : ''}`;
        const r = reading(ctx, d);
        return r ? `  - ${fmtReading(r)}` : null;
      })
      .filter(Boolean);
    if (driverLines.length) {
      sections.push(`Czynniki wplywajace w tej chwili:\n${driverLines.join('\n')}`);
    }
  }

  // --- Diagnoza ---
  if (problems.length) {
    sections.push(
      '**Co jest nie tak**\n' +
        problems
          .slice(0, 4)
          .map((p) => {
            citations.push({ metric: p.metric.key, value: p.metric.value });
            const eta = p.etaSeconds ? ` Przy obecnym tempie wroci do zakresu za okolo ${formatSeconds(world.id, p.etaSeconds)}.` : '';
            return `- ${p.spec.label} jest ${p.kind} zakresu o ${num(p.distance, p.metric.precision)} ${p.metric.unit}.${eta}`;
          })
          .join('\n')
    );
  } else if (risks.length) {
    sections.push(
      '**Na co uwazac**\n' +
        risks
          .slice(0, 3)
          .map((r) => {
            citations.push({ metric: r.metric.key, value: r.metric.value });
            return `- ${r.metric.label} zbliza sie do ${r.bound === 'dolna' ? 'dolnej' : 'gornej'} granicy — przekroczenie za okolo ${formatSeconds(world.id, r.eta)} przy utrzymaniu trendu.`;
          })
          .join('\n')
    );
  } else {
    sections.push('**Diagnoza**\nWszystkie metryki z okreslonym zakresem bezpiecznym miesza sie w tym zakresie.');
  }

  // --- Zdarzenia ---
  if (ctx.recentEvents.length) {
    const last = ctx.recentEvents.slice(-4);
    sections.push(
      '**Ostatnie zdarzenia zarejestrowane przez silnik**\n' +
        last.map((e) => `- [${e.severity}] ${e.message}`).join('\n')
    );
  }

  // --- Eksperymenty ---
  const leverSource = focusKeys.map((k) => ({ key: k, entry: kb[k] })).filter((x) => x.entry);
  for (const { key, entry } of leverSource) {
    const r = reading(ctx, key);
    const wantHigher = r && r.safe ? r.value < r.safe[0] : true;
    const levers = wantHigher ? entry.increase : entry.decrease;
    for (const lever of levers.slice(0, 2)) {
      const e = leverExperiment(engine, lever, key);
      if (e && !experiments.some((x) => x.title === e.title)) experiments.push(e);
      if (experiments.length >= 3) break;
    }
    if (experiments.length >= 3) break;
  }
  // Jesli baza wiedzy nie dala nic, proponujemy akcje swiata.
  if (!experiments.length && world.actions.length) {
    const a = world.actions[0];
    experiments.push({
      title: a.label,
      rationale: a.description,
      actions: [{ id: a.id }],
      focusMetric: focusKeys[0],
    });
  }

  // --- Powiazane bledy poznawcze ---
  const relevant = world.misconceptions.filter((m) => focusKeys.includes(m.focusMetric));
  if (relevant.length) {
    sections.push(
      '**Typowe bledne zalozenie w tym obszarze**\n' +
        relevant
          .slice(0, 2)
          .map((m) => `- "${m.claim}" — sprawdz to w Misconception Mirror (os: ${m.label}).`)
          .join('\n')
    );
  }

  return {
    answer: sections.join('\n\n'),
    citations,
    experiments,
    misconceptionId: relevant[0]?.id,
  };
}

/** Wyjasnienie konkretnego zdarzenia z osi czasu. */
export function localExplainEvent(engine: SimulationEngine, event: SimEvent): RawAiResponse {
  const ctx = buildContext(engine);
  const world = engine.world;
  const kb = knowledgeFor(world.id);
  const dataKeys = Object.keys(event.data);
  const key = dataKeys.find((k) => kb[k]) ?? dataKeys[0] ?? world.defaultChartMetrics[0];
  const entry = kb[key];
  const knownMetrics = new Set(world.metrics.map((m) => m.key));
  const citations = dataKeys
    .filter((k) => knownMetrics.has(k))
    .map((k) => ({ metric: k, value: engine.observables[k] }));

  const sections = [
    `**Zdarzenie:** ${event.message}`,
    `Wykryte w chwili ${world.id === 'circuits' ? `${(event.t * 1000).toFixed(2)} ms` : `sol ${(event.t / 88775).toFixed(3)}`}, waga: ${event.severity}.`,
    `**Wartosci, ktore wywolaly regule:**\n${dataKeys.map((k) => `- ${k} = ${num(event.data[k], 4)}`).join('\n') || '- brak danych liczbowych'}`,
  ];
  if (entry) {
    sections.push(`**Mechanizm**\n${entry.law}`);
  }

  const experiments: RawExperiment[] = [];
  if (entry) {
    const r = ctx.metrics.find((m) => m.key === key);
    const wantHigher = r && r.safe ? r.value < r.safe[0] : true;
    for (const lever of (wantHigher ? entry.increase : entry.decrease).slice(0, 2)) {
      const e = leverExperiment(engine, lever, key);
      if (e) experiments.push(e);
    }
  }

  sections.push(
    '**Jak to sprawdzic**\nCofnij symulacje przed to zdarzenie, utworz galaz alternatywna i zmien jeden parametr. Oba przebiegi zostana porownane na tej samej osi czasu.'
  );

  return { answer: sections.join('\n\n'), citations, experiments };
}

/** Krotki komentarz do porownania modeli w Misconception Mirror. */
export function localMirrorComment(
  engine: SimulationEngine,
  axisId: string,
  verdict: string[]
): RawAiResponse {
  const axis = engine.world.misconceptions.find((m) => m.id === axisId);
  const kb = knowledgeFor(engine.world.id);
  const entry = axis ? kb[axis.focusMetric] : undefined;
  const sections = [...verdict];
  if (entry) sections.push(`**Prawo, ktore o tym decyduje**\n${entry.law}`);
  if (axis) {
    sections.push(
      `**Jak zapamietac roznice**\nZalozenie "${axis.claim}" prowadzi do innego przebiegu niz rzeczywisty model, bo ${axis.reality.charAt(0).toLowerCase()}${axis.reality.slice(1)}`
    );
  }
  return {
    answer: sections.join('\n\n'),
    citations: axis ? [{ metric: axis.focusMetric, value: engine.observables[axis.focusMetric] }] : [],
    experiments: [],
  };
}

function nameOf(world: { metrics: MetricSpec[] }, key: string): string {
  return world.metrics.find((m) => m.key === key)?.label ?? key;
}

function trendScale(worldId: string): number {
  return worldId === 'circuits' ? 0.001 : 3600;
}

function trendUnit(worldId: string): string {
  return worldId === 'circuits' ? 'ms' : 'h';
}
