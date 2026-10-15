/**
 * Format pliku eksperymentu i jego konwersja do/z silnika.
 *
 * Plik `.paradox.json` jest samowystarczalny: zawiera pełna historię
 * wszystkich gałęzi czasu, parametry, dziennik akcji, rozmowę z AI oraz
 * definicje scenariuszy wygenerowanych przez użytkownika. Dzięki temu
 * eksperyment da się otworzyć na innym komputerze i kontynuować.
 */

import { SimulationEngine } from '@core/engine';
import { Timeline, resetBranchCounter } from '@core/timeline';
import { addScenario, findScenario, getWorld } from '@core/registry';
import type { Branch, ChatTurn, ExperimentFile, ScenarioSpec } from '@core/types';

export const EXPERIMENT_FORMAT = 'paradox-experiment';
export const EXPERIMENT_VERSION = 1 as const;

export interface ExperimentMeta {
  id: string;
  name: string;
  worldId: string;
  worldName: string;
  scenarioId: string;
  scenarioName: string;
  createdAt: string;
  updatedAt: string;
  branchCount: number;
  frameCount: number;
  notes: string;
}

let idCounter = 0;

/** Identyfikator oparty na czasie — czytelny i sortowalny. */
export function newExperimentId(now = new Date()): string {
  idCounter += 1;
  const stamp = now.toISOString().replace(/[-:T.]/g, '').slice(0, 14);
  return `exp-${stamp}-${idCounter.toString(36)}`;
}

export function serialiseExperiment(
  engine: SimulationEngine,
  opts: {
    id?: string;
    name: string;
    notes?: string;
    conversation?: ChatTurn[];
    customScenarios?: ScenarioSpec[];
    createdAt?: string;
  }
): ExperimentFile {
  const now = new Date().toISOString();
  const tl = engine.timeline.toJSON();
  return {
    format: EXPERIMENT_FORMAT,
    version: EXPERIMENT_VERSION,
    id: opts.id ?? newExperimentId(),
    name: opts.name,
    worldId: engine.world.id,
    scenarioId: engine.scenario.id,
    createdAt: opts.createdAt ?? now,
    updatedAt: now,
    notes: opts.notes ?? '',
    activeBranchId: tl.activeId,
    branches: tl.branches,
    customScenarios: opts.customScenarios ?? (engine.scenario.generated ? [engine.scenario] : []),
    conversation: opts.conversation ?? [],
  };
}

export function metaOf(f: ExperimentFile): ExperimentMeta {
  let frames = 0;
  for (const b of f.branches) frames += b.frames.length;
  let worldName = f.worldId;
  let scenarioName = f.scenarioId;
  try {
    const w = getWorld(f.worldId);
    worldName = w.name;
    scenarioName = findScenario(f.worldId, f.scenarioId)?.name ?? f.customScenarios.find((s) => s.id === f.scenarioId)?.name ?? f.scenarioId;
  } catch {
    // Świat może nie być zarejestrowany (np. plik z nowszej wersji).
  }
  return {
    id: f.id,
    name: f.name,
    worldId: f.worldId,
    worldName,
    scenarioId: f.scenarioId,
    scenarioName,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
    branchCount: f.branches.length,
    frameCount: frames,
    notes: f.notes,
  };
}

export class ExperimentFormatError extends Error {}

/** Sprawdzenie struktury pliku przed proba wczytania. */
export function assertValidFile(data: unknown): asserts data is ExperimentFile {
  const f = data as Partial<ExperimentFile>;
  if (!f || typeof f !== 'object') throw new ExperimentFormatError('Plik jest pusty lub uszkodzony.');
  if (f.format !== EXPERIMENT_FORMAT) {
    throw new ExperimentFormatError(`To nie jest plik eksperymentu PARADOX (znacznik: ${String(f.format)}).`);
  }
  if (f.version !== EXPERIMENT_VERSION) {
    throw new ExperimentFormatError(`Nieobsługiwana wersja formatu: ${String(f.version)}. Ta aplikacja obsluguje wersję ${EXPERIMENT_VERSION}.`);
  }
  if (!Array.isArray(f.branches) || f.branches.length === 0) {
    throw new ExperimentFormatError('Plik nie zawiera żadnej gałęzi czasu.');
  }
  for (const b of f.branches as Branch[]) {
    if (!b.id || !Array.isArray(b.frames)) {
      throw new ExperimentFormatError(`Gałąź "${String(b?.id)}" ma niepoprawna strukturę.`);
    }
  }
  if (typeof f.worldId !== 'string') throw new ExperimentFormatError('Brak identyfikatora świata.');
}

/**
 * Odtworzenie silnika z pliku. Scenariusze wlasne są rejestrowane,
 * żeby eksperyment dzialal także na swiezej instalacji.
 */
export function restoreExperiment(file: ExperimentFile): {
  engine: SimulationEngine;
  conversation: ChatTurn[];
  meta: ExperimentMeta;
} {
  assertValidFile(file);
  const world = getWorld(file.worldId);
  for (const s of file.customScenarios ?? []) addScenario(s);
  const scenario =
    findScenario(file.worldId, file.scenarioId) ??
    file.customScenarios?.find((s) => s.id === file.scenarioId) ??
    world.scenarios[0];

  const engine = new SimulationEngine(world, scenario);
  resetBranchCounter(0);
  const tl = Timeline.fromJSON({ activeId: file.activeBranchId, branches: file.branches });
  // Podmieniamy oś czasu silnika na wczytana.
  engine.timeline.branches.clear();
  for (const [id, b] of tl.branches) engine.timeline.branches.set(id, b);
  engine.timeline.activeId = tl.activeId;
  engine.timeline.cursor = tl.cursor;

  return { engine, conversation: file.conversation ?? [], meta: metaOf(file) };
}

/** Eksport szeregow czasowych do CSV — do raportow i arkuszy. */
export function timelineToCsv(engine: SimulationEngine, branchId?: string): string {
  const b = engine.timeline.branches.get(branchId ?? engine.timeline.activeId);
  if (!b) return '';
  const keys = engine.world.metrics.map((m) => m.key);
  const header = ['t_s', ...keys].join(';');
  const rows = b.frames.map((f) => [f.t.toFixed(6), ...keys.map((k) => fmtCsv(f.observables[k]))].join(';'));
  return [header, ...rows].join('\n');
}

function fmtCsv(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '';
  return String(Math.round(v * 1e6) / 1e6).replace('.', ',');
}
