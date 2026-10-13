/**
 * Rejestr swiatow.
 *
 * Dodanie nowej dziedziny nauki = zarejestrowanie obiektu `WorldModule`.
 * Reszta systemu (UI, AI, oś czasu, zapis) nie wymaga zadnych zmian.
 */

import type { ScenarioSpec, WorldModule } from './types';

const worlds = new Map<string, WorldModule>();
const extraScenarios = new Map<string, ScenarioSpec[]>();

export function registerWorld(w: WorldModule): WorldModule {
  if (worlds.has(w.id)) throw new Error(`Swiat "${w.id}" jest juz zarejestrowany.`);
  validateWorld(w);
  worlds.set(w.id, w);
  return w;
}

export function getWorld(id: string): WorldModule {
  const w = worlds.get(id);
  if (!w) throw new Error(`Nieznany swiat: ${id}`);
  return w;
}

export function hasWorld(id: string): boolean {
  return worlds.has(id);
}

export function listWorlds(): WorldModule[] {
  return [...worlds.values()];
}

/** Scenariusze wbudowane + wygenerowane przez uzytkownika. */
export function scenariosFor(worldId: string): ScenarioSpec[] {
  const w = getWorld(worldId);
  return [...w.scenarios, ...(extraScenarios.get(worldId) ?? [])];
}

export function addScenario(s: ScenarioSpec): void {
  if (!worlds.has(s.worldId)) throw new Error(`Scenariusz wskazuje nieznany swiat: ${s.worldId}`);
  const list = extraScenarios.get(s.worldId) ?? [];
  const i = list.findIndex((x) => x.id === s.id);
  if (i >= 0) list[i] = s;
  else list.push(s);
  extraScenarios.set(s.worldId, list);
}

export function removeScenario(worldId: string, id: string): void {
  const list = extraScenarios.get(worldId);
  if (!list) return;
  extraScenarios.set(
    worldId,
    list.filter((s) => s.id !== id)
  );
}

export function findScenario(worldId: string, id: string): ScenarioSpec | undefined {
  return scenariosFor(worldId).find((s) => s.id === id);
}

export function generatedScenarios(): ScenarioSpec[] {
  return [...extraScenarios.values()].flat();
}

/** Sanity-check kontraktu swiata — lapie bledy integracyjne na starcie. */
export function validateWorld(w: WorldModule): void {
  const problems: string[] = [];
  if (!w.id || !w.name) problems.push('brak id lub nazwy');
  if (!(w.dt > 0)) problems.push('dt musi byc dodatnie');
  const paramKeys = new Set(w.params.map((p) => p.key));
  for (const p of w.params) {
    if (!(p.key in w.defaultParams)) problems.push(`parametr ${p.key} nie ma wartosci domyslnej`);
  }
  for (const k of Object.keys(w.defaultParams)) {
    if (!paramKeys.has(k)) problems.push(`wartosc domyslna ${k} nie ma deklaracji ParamSpec`);
  }
  const metricKeys = new Set(w.metrics.map((m) => m.key));
  for (const m of w.defaultChartMetrics) {
    if (!metricKeys.has(m)) problems.push(`metryka wykresu ${m} nie istnieje`);
  }
  for (const a of w.misconceptions) {
    if (!metricKeys.has(a.focusMetric)) {
      problems.push(`os bledu ${a.id} wskazuje nieistniejaca metryke ${a.focusMetric}`);
    }
  }
  for (const s of w.scenarios) {
    if (s.worldId !== w.id) problems.push(`scenariusz ${s.id} ma zly worldId`);
    for (const o of s.objectives) {
      if (!metricKeys.has(o.metric)) problems.push(`cel ${o.id} wskazuje nieistniejaca metryke ${o.metric}`);
    }
    for (const k of Object.keys(s.params)) {
      if (!paramKeys.has(k)) problems.push(`scenariusz ${s.id} ustawia nieznany parametr ${k}`);
    }
    const actionIds = new Set(w.actions.map((a) => a.id));
    for (const inj of s.injections ?? []) {
      if (!actionIds.has(inj.action.id)) problems.push(`scenariusz ${s.id} wywoluje nieznana akcje ${inj.action.id}`);
    }
  }
  if (problems.length) {
    throw new Error(`Modul swiata "${w.id}" nie spelnia kontraktu:\n - ${problems.join('\n - ')}`);
  }
}

/** Tylko do testow — czysci rejestr. */
export function _resetRegistry(): void {
  worlds.clear();
  extraScenarios.clear();
}
