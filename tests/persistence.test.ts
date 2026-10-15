/**
 * Testy zapisu i odczytu eksperymentow.
 *
 * Wymaganie: eksperyment ma byc zapisywany lokalnie i mozliwy do ponownego
 * otwarcia. Testy sprawdzaja pelna petle zapis -> odczyt, w tym historie
 * wszystkich galezi czasu, rozmowe z AI i scenariusze wlasne.
 */

import { describe, expect, it } from 'vitest';
import { SOL_SECONDS } from '@core/constants';
import { SimulationEngine } from '@core/engine';
import { registerAllWorlds } from '@worlds/index';
import { marsWorld } from '@worlds/mars';
import { circuitsWorld } from '@worlds/circuits';
import {
  EXPERIMENT_FORMAT,
  EXPERIMENT_VERSION,
  ExperimentFormatError,
  assertValidFile,
  metaOf,
  newExperimentId,
  restoreExperiment,
  serialiseExperiment,
  timelineToCsv,
} from '@persistence/experiment';
import { generateLocal } from '@ai/generator';
import type { ChatTurn } from '@core/types';

registerAllWorlds();

function preparedEngine(): SimulationEngine {
  const sc = marsWorld.scenarios.find((s) => s.id === 'mars-storm')!;
  const e = new SimulationEngine(marsWorld, sc, 20);
  e.advanceTo(1.5 * SOL_SECONDS);
  e.setParam('solarArea', 500);
  e.fork('Wariant z wiekszymi panelami');
  e.advanceTo(3 * SOL_SECONDS);
  e.applyAction({ id: 'eva_clean_panels' });
  e.advanceTo(3.6 * SOL_SECONDS);
  return e;
}

const conversation: ChatTurn[] = [
  { role: 'user', content: 'Dlaczego spada energia?', at: '2026-01-01T10:00:00.000Z' },
  {
    role: 'assistant',
    content: 'Bo trwa noc.',
    at: '2026-01-01T10:00:01.000Z',
    source: 'local',
    validation: { ok: true, checked: 2, corrections: [], rejected: [] },
    experiments: [
      { title: 'Wieksze panele', rationale: 'x', actions: [], paramChanges: [{ key: 'solarArea', value: 700 }], valid: true },
    ],
  },
];

describe('format pliku eksperymentu', () => {
  it('zapisuje komplet informacji', () => {
    const e = preparedEngine();
    const file = serialiseExperiment(e, { name: 'Test burzy', notes: 'notatka', conversation });
    expect(file.format).toBe(EXPERIMENT_FORMAT);
    expect(file.version).toBe(EXPERIMENT_VERSION);
    expect(file.worldId).toBe('mars');
    expect(file.scenarioId).toBe('mars-storm');
    expect(file.branches.length).toBe(2);
    expect(file.conversation).toHaveLength(2);
    expect(file.notes).toBe('notatka');
    expect(file.activeBranchId).toBe(e.timeline.activeId);
  });

  it('jest serializowalny do JSON bez utraty danych', () => {
    const e = preparedEngine();
    const file = serialiseExperiment(e, { name: 'x', conversation });
    const round = JSON.parse(JSON.stringify(file));
    expect(round).toEqual(file);
  });

  it('metadane opisuja zawartosc', () => {
    const e = preparedEngine();
    const file = serialiseExperiment(e, { name: 'Test burzy', notes: 'n' });
    const meta = metaOf(file);
    expect(meta.name).toBe('Test burzy');
    expect(meta.worldName).toBe(marsWorld.name);
    expect(meta.scenarioName).toContain('Burza');
    expect(meta.branchCount).toBe(2);
    expect(meta.frameCount).toBeGreaterThan(100);
  });

  it('identyfikatory sa unikalne', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newExperimentId()));
    expect(ids.size).toBe(50);
  });
});

describe('walidacja pliku', () => {
  it('przyjmuje poprawny plik', () => {
    const e = preparedEngine();
    expect(() => assertValidFile(serialiseExperiment(e, { name: 'x' }))).not.toThrow();
  });

  it('odrzuca plik obcego formatu', () => {
    expect(() => assertValidFile({ format: 'cos-innego', version: 1, branches: [] })).toThrow(ExperimentFormatError);
  });

  it('odrzuca nieobslugiwana wersje', () => {
    expect(() =>
      assertValidFile({ format: EXPERIMENT_FORMAT, version: 99, branches: [{ id: 'a', frames: [] }], worldId: 'mars' })
    ).toThrow(/wersja/i);
  });

  it('odrzuca plik bez galezi', () => {
    expect(() =>
      assertValidFile({ format: EXPERIMENT_FORMAT, version: EXPERIMENT_VERSION, branches: [], worldId: 'mars' })
    ).toThrow(/galezi/);
  });

  it('odrzuca galaz o niepoprawnej strukturze', () => {
    expect(() =>
      assertValidFile({
        format: EXPERIMENT_FORMAT,
        version: EXPERIMENT_VERSION,
        worldId: 'mars',
        branches: [{ id: 'a', frames: 'nie-tablica' }],
      })
    ).toThrow(/struktur/);
  });

  it('odrzuca pusty obiekt', () => {
    expect(() => assertValidFile(null)).toThrow(ExperimentFormatError);
  });
});

describe('petla zapis -> odczyt', () => {
  it('odtwarza silnik z pelna historia galezi', () => {
    const e = preparedEngine();
    const file = JSON.parse(JSON.stringify(serialiseExperiment(e, { name: 'x', conversation })));
    const restored = restoreExperiment(file);

    expect(restored.engine.world.id).toBe('mars');
    expect(restored.engine.scenario.id).toBe('mars-storm');
    expect(restored.engine.timeline.branches.size).toBe(e.timeline.branches.size);
    expect(restored.engine.timeline.activeId).toBe(e.timeline.activeId);
    expect(restored.engine.timeline.frames.length).toBe(e.timeline.frames.length);
    expect(restored.conversation).toHaveLength(2);
  });

  it('odtworzony stan daje identyczne odczyty', () => {
    const e = preparedEngine();
    const file = JSON.parse(JSON.stringify(serialiseExperiment(e, { name: 'x' })));
    const restored = restoreExperiment(file);
    const a = e.observables;
    const b = restored.engine.observables;
    for (const key of Object.keys(a)) {
      expect(b[key], key).toBeCloseTo(a[key], 9);
    }
  });

  it('odtworzony eksperyment da sie kontynuowac', () => {
    const e = preparedEngine();
    const file = JSON.parse(JSON.stringify(serialiseExperiment(e, { name: 'x' })));
    const restored = restoreExperiment(file);
    const before = restored.engine.timeline.frames.length;
    restored.engine.advanceTo(restored.engine.state.t + SOL_SECONDS);
    expect(restored.engine.timeline.frames.length).toBeGreaterThan(before);
    expect(Number.isFinite(restored.engine.observables.pO2)).toBe(true);
  });

  it('dziennik akcji i parametry galezi przetrwaly zapis', () => {
    const e = preparedEngine();
    const file = JSON.parse(JSON.stringify(serialiseExperiment(e, { name: 'x' })));
    const restored = restoreExperiment(file);
    expect(restored.engine.params.solarArea).toBe(500);
    const log = restored.engine.timeline.active.log;
    expect(log.some((l) => l.text.includes('EVA'))).toBe(true);
    expect(log.some((l) => l.text.includes('Powierzchnia paneli'))).toBe(true);
  });

  it('przelaczanie galezi dziala po odczycie', () => {
    const e = preparedEngine();
    const file = JSON.parse(JSON.stringify(serialiseExperiment(e, { name: 'x' })));
    const restored = restoreExperiment(file);
    const ids = [...restored.engine.timeline.branches.keys()];
    expect(ids.length).toBe(2);
    for (const id of ids) {
      restored.engine.switchBranch(id);
      expect(restored.engine.timeline.activeId).toBe(id);
      expect(Number.isFinite(restored.engine.observables.pO2)).toBe(true);
    }
  });

  it('dziala takze dla swiata obwodow', () => {
    const sc = circuitsWorld.scenarios.find((s) => s.id === 'circ-rlc')!;
    const e = new SimulationEngine(circuitsWorld, sc, 10);
    e.advanceTo(0.2);
    e.fork('Mniejsze tlumienie');
    e.setParam('r1', 5);
    e.advanceTo(0.4);

    const file = JSON.parse(JSON.stringify(serialiseExperiment(e, { name: 'RLC' })));
    const restored = restoreExperiment(file);
    expect(restored.engine.world.id).toBe('circuits');
    expect(restored.engine.params.r1).toBe(5);
    expect(restored.engine.observables.vC1).toBeCloseTo(e.observables.vC1, 9);
  });
});

describe('scenariusze wlasne w pliku', () => {
  it('wygenerowana misja jest zapisywana i odtwarzana', () => {
    const g = generateLocal('Kolonia marsjanska z dziewiecioma osobami i habitatem 1200 m3');
    const world = marsWorld;
    const e = new SimulationEngine(world, g.scenario, 20);
    e.advanceTo(0.5 * SOL_SECONDS);

    const file = JSON.parse(
      JSON.stringify(serialiseExperiment(e, { name: 'Wlasna misja', customScenarios: [g.scenario] }))
    );
    expect(file.customScenarios).toHaveLength(1);

    const restored = restoreExperiment(file);
    expect(restored.engine.scenario.id).toBe(g.scenario.id);
    expect(restored.engine.scenario.generated).toBe(true);
    expect(restored.engine.params.crew).toBe(9);
    expect(restored.engine.params.habitatVolume).toBe(1200);
  });
});

describe('eksport szeregow czasowych', () => {
  it('CSV zawiera naglowek z wszystkimi metrykami i wiersze danych', () => {
    const e = preparedEngine();
    const csv = timelineToCsv(e);
    const lines = csv.split('\n');
    const header = lines[0].split(';');
    expect(header[0]).toBe('t_s');
    expect(header.length).toBe(marsWorld.metrics.length + 1);
    for (const m of marsWorld.metrics) expect(header).toContain(m.key);
    expect(lines.length).toBe(e.timeline.frames.length + 1);
    // Separator dziesietny zgodny z polska konwencja.
    expect(lines[5]).toMatch(/\d+,\d+/);
  });

  it('eksportuje wskazana galaz', () => {
    const e = preparedEngine();
    const ids = [...e.timeline.branches.keys()];
    const a = timelineToCsv(e, ids[0]);
    const b = timelineToCsv(e, ids[1]);
    expect(a).not.toBe(b);
    expect(a.split('\n').length).toBe(e.timeline.branches.get(ids[0])!.frames.length + 1);
  });

  it('nieznana galaz daje pusty wynik', () => {
    expect(timelineToCsv(preparedEngine(), 'nie-ma-takiej')).toBe('');
  });
});
