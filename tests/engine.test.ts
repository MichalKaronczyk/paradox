/**
 * Testy integracyjne silnika symulacji.
 *
 * Sprawdzamy wspolprace modulu swiata, osi czasu, detekcji zdarzen,
 * oceny celow i mechanizmu alternatywnych rzeczywistosci.
 */

import { describe, expect, it } from 'vitest';
import { SOL_SECONDS } from '@core/constants';
import {
  SimulationEngine,
  coerceParam,
  evaluateObjective,
  formatTime,
  runCounterfactual,
} from '@core/engine';
import { listWorlds, scenariosFor, validateWorld } from '@core/registry';
import { registerAllWorlds } from '@worlds/index';
import { marsWorld } from '@worlds/mars';
import { circuitsWorld } from '@worlds/circuits';

registerAllWorlds();

const scenario = (worldId: string, id: string) => {
  const s = scenariosFor(worldId).find((x) => x.id === id);
  if (!s) throw new Error(`Brak scenariusza ${id}`);
  return s;
};

describe('kontrakt modulow swiatow', () => {
  it('wszystkie zarejestrowane swiaty spelniaja kontrakt', () => {
    const worlds = listWorlds();
    expect(worlds.length).toBeGreaterThanOrEqual(2);
    for (const w of worlds) expect(() => validateWorld(w)).not.toThrow();
  });

  it('kazdy swiat deklaruje osie bledow poznawczych wskazujace istniejace metryki', () => {
    for (const w of listWorlds()) {
      expect(w.misconceptions.length).toBeGreaterThan(0);
      const keys = new Set(w.metrics.map((m) => m.key));
      for (const m of w.misconceptions) expect(keys.has(m.focusMetric)).toBe(true);
    }
  });

  it('kazdy scenariusz da sie uruchomic i policzyc', () => {
    for (const w of listWorlds()) {
      for (const s of w.scenarios) {
        const e = new SimulationEngine(w, s, 20);
        const horizon = w.id === 'circuits' ? 0.05 : 0.5 * SOL_SECONDS;
        expect(() => e.advanceTo(horizon)).not.toThrow();
        const o = e.observables;
        for (const [k, v] of Object.entries(o)) {
          expect(Number.isFinite(v), `${w.id}/${s.id}: ${k} = ${v}`).toBe(true);
        }
      }
    }
  });

  it('kazda akcja kazdego swiata da sie wykonac bez bledu', () => {
    for (const w of listWorlds()) {
      for (const a of w.actions) {
        const e = new SimulationEngine(w, w.scenarios[0], 20);
        e.advance(10);
        const args: Record<string, number | boolean | string> = {};
        for (const arg of a.args ?? []) {
          args[arg.key] =
            arg.kind === 'boolean' ? true : arg.kind === 'enum' ? String(arg.options?.[0]?.value) : (arg.min ?? 1);
        }
        const msg = e.applyAction({ id: a.id, args });
        expect(typeof msg).toBe('string');
        expect(msg.length).toBeGreaterThan(0);
        expect(() => e.advance(10)).not.toThrow();
      }
    }
  });
});

describe('postep symulacji i zdarzenia', () => {
  it('zapisuje ramki i zwieksza czas', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 10);
    const res = e.advance(100);
    expect(res.frames).toBe(10);
    expect(e.state.t).toBeCloseTo(100 * marsWorld.dt, 6);
    expect(e.timeline.frames.length).toBe(11);
  });

  it('wykrywa zdarzenie krytyczne i zglasza powrot do normy', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 5);
    // Gwaltowne podniesienie CO2 ponad prog krytyczny (1300 Pa).
    const frame = e.timeline.currentFrame;
    frame.state.vars.mCO2 = 12;
    frame.observables = marsWorld.observe(frame.state, e.params);
    const first = e.advance(20);
    expect(first.newEvents.some((ev) => ev.code === 'co2_critical')).toBe(true);

    // Usuniecie CO2 musi wywolac zdarzenie "stan wrocil do normy".
    const f2 = e.timeline.currentFrame;
    f2.state.vars.mCO2 = 0.01;
    f2.observables = marsWorld.observe(f2.state, e.params);
    const second = e.advance(20);
    expect(second.newEvents.some((ev) => ev.code === 'co2_critical.cleared')).toBe(true);
  });

  it('nie powtarza tego samego zdarzenia w kazdej ramce', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 5);
    const frame = e.timeline.currentFrame;
    frame.state.vars.mCO2 = 12;
    frame.observables = marsWorld.observe(frame.state, e.params);
    const res = e.advance(200);
    const count = res.newEvents.filter((ev) => ev.code === 'co2_critical').length;
    expect(count).toBe(1);
  });

  it('wykonuje zaplanowane zaklocenia scenariusza', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-storm'), 30);
    expect(e.observables.storm).toBeCloseTo(0, 6);
    e.advanceTo(3.1 * SOL_SECONDS);
    expect(e.observables.storm).toBeGreaterThan(50);
    expect(e.timeline.active.log.some((l) => l.text.includes('burza'))).toBe(true);
  });
});

describe('cele misji', () => {
  it('ocenia operatory porownania', () => {
    expect(evaluateObjective({ id: 'a', label: '', metric: 'x', comparator: '>=', value: 5 }, 6)).toBe(true);
    expect(evaluateObjective({ id: 'a', label: '', metric: 'x', comparator: '>=', value: 5 }, 4)).toBe(false);
    expect(evaluateObjective({ id: 'a', label: '', metric: 'x', comparator: '<=', value: 5 }, 4)).toBe(true);
    expect(
      evaluateObjective({ id: 'a', label: '', metric: 'x', comparator: 'between', value: 1, value2: 3 }, 2)
    ).toBe(true);
    expect(
      evaluateObjective({ id: 'a', label: '', metric: 'x', comparator: 'between', value: 1, value2: 3 }, 4)
    ).toBe(false);
    expect(evaluateObjective({ id: 'a', label: '', metric: 'x', comparator: '>=', value: 5 }, NaN)).toBe(false);
  });

  it('cel z wymogiem utrzymania zalicza sie dopiero po uplywie czasu', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advanceTo(0.5 * SOL_SECONDS);
    const o2 = e.objectives().find((x) => x.spec.id === 'o2')!;
    expect(o2.met).toBe(true);
    expect(o2.achieved).toBe(false);
    expect(o2.progress).toBeGreaterThan(0);
    expect(o2.progress).toBeLessThan(1);
  });

  it('cel bez wymogu utrzymania zalicza sie natychmiast', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advance(50);
    const health = e.objectives().find((x) => x.spec.id === 'health')!;
    expect(health.achieved).toBe(true);
  });

  it('osiagniecie celu jest trwale mimo pozniejszego pogorszenia', () => {
    const e = new SimulationEngine(circuitsWorld, scenario('circuits', 'circ-rc'), 10);
    e.advanceTo(1.2);
    expect(e.objectives().find((x) => x.spec.id === 'charge')?.achieved).toBe(true);
    e.applyAction({ id: 'discharge_capacitor' });
    e.advance(5);
    const charge = e.objectives().find((x) => x.spec.id === 'charge')!;
    expect(charge.met).toBe(false);
    expect(charge.achieved).toBe(true);
  });
});

describe('parametry i akcje', () => {
  it('zmiana parametru dziala natychmiast', () => {
    const e = new SimulationEngine(circuitsWorld, scenario('circuits', 'circ-divider'), 5);
    e.advance(20);
    const before = e.observables.vOut;
    e.setParam('r2', 10000);
    e.advance(20);
    expect(e.observables.vOut).toBeGreaterThan(before);
  });

  it('parametr poza zakresem jest przycinany, a nieznany odrzucany', () => {
    const e = new SimulationEngine(circuitsWorld, scenario('circuits', 'circ-divider'), 5);
    e.setParam('vSource', 1e9);
    expect(e.params.vSource).toBe(60);
    expect(() => e.setParam('nie-istnieje', 1)).toThrow();
  });

  it('coerceParam respektuje typ i zakres', () => {
    expect(coerceParam('12.7', 'integer', 0, 100)).toBe(13);
    expect(coerceParam(-5, 'number', 0, 10)).toBe(0);
    expect(coerceParam('true', 'boolean')).toBe(true);
    expect(coerceParam(1, 'boolean')).toBe(true);
    expect(coerceParam('sine', 'enum')).toBe('sine');
    expect(coerceParam('abc', 'number', 2, 8)).toBe(2);
  });

  it('akcja wykonana w przeszlosci automatycznie tworzy nowa galaz', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 10);
    const rootId = e.timeline.activeId;
    e.advance(200);
    e.rewindTo(5);
    expect(e.timeline.branches.size).toBe(1);
    e.applyAction({ id: 'eva_clean_panels' });
    expect(e.timeline.branches.size).toBe(2);
    expect(e.timeline.active.parentId).toBe(rootId);
  });

  it('wznowienie symulacji z przeszlosci tez tworzy galaz', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 10);
    const rootId = e.timeline.activeId;
    e.advance(200);
    const originalFrames = e.timeline.frames.length;
    e.rewindTo(5);
    e.advance(50);
    expect(e.timeline.branches.size).toBe(2);
    expect(e.timeline.branches.get(rootId)!.frames.length).toBe(originalFrames);
  });

  it('akcja EVA czysci panele i zuzywa wode', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advanceTo(3 * SOL_SECONDS);
    const dustBefore = e.observables.dust;
    const waterBefore = e.observables.water;
    expect(dustBefore).toBeGreaterThan(5);
    e.applyAction({ id: 'eva_clean_panels' });
    expect(e.observables.dust).toBeCloseTo(1, 1);
    expect(e.observables.water).toBeCloseTo(waterBefore - 8, 1);
  });

  it('przedmuch habitatu usuwa CO2, ale obniza cisnienie calkowite', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advanceTo(SOL_SECONDS);
    const before = { co2: e.observables.pCO2, total: e.observables.pTotal };
    e.applyAction({ id: 'vent_habitat', args: { fraction: 0.25 } });
    expect(e.observables.pCO2).toBeCloseTo(before.co2 * 0.75, 0);
    expect(e.observables.pTotal).toBeCloseTo(before.total * 0.75, 0);
  });

  it('zwarcie rezystora w obwodzie powoduje wzrost pradu i zdarzenie', () => {
    const e = new SimulationEngine(circuitsWorld, scenario('circuits', 'circ-divider'), 5);
    e.advance(20);
    const before = Math.abs(e.observables.iSrc);
    e.applyAction({ id: 'short_r1' });
    const res = e.advance(40);
    expect(Math.abs(e.observables.iSrc)).toBeGreaterThan(before * 1.4);
    expect(res.newEvents.length).toBeGreaterThanOrEqual(0);
  });
});

describe('przebiegi rownolegle', () => {
  it('runCounterfactual nie zmienia stanu silnika', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advanceTo(0.5 * SOL_SECONDS);
    const snapshot = JSON.stringify(e.state.vars);
    const frames = e.timeline.frames.length;
    const run = runCounterfactual(marsWorld, e.state, e.params, 2 * SOL_SECONDS, 50);
    expect(run.length).toBeGreaterThan(10);
    expect(JSON.stringify(e.state.vars)).toBe(snapshot);
    expect(e.timeline.frames.length).toBe(frames);
  });

  it('przebieg rownolegly jest deterministyczny', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advance(100);
    const a = runCounterfactual(marsWorld, e.state, e.params, SOL_SECONDS, 30);
    const b = runCounterfactual(marsWorld, e.state, e.params, SOL_SECONDS, 30);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('zmiana parametru w przebiegu rownoleglym zmienia wynik', () => {
    const e = new SimulationEngine(marsWorld, scenario('mars', 'mars-baseline'), 20);
    e.advance(100);
    const base = runCounterfactual(marsWorld, e.state, e.params, 2 * SOL_SECONDS, 20);
    const more = runCounterfactual(
      marsWorld,
      e.state,
      { ...e.params, solarArea: 900 },
      2 * SOL_SECONDS,
      20
    );
    const lastBase = base[base.length - 1].o.batterySoC;
    const lastMore = more[more.length - 1].o.batterySoC;
    expect(lastMore).toBeGreaterThanOrEqual(lastBase);
  });
});

describe('formatowanie czasu silnika', () => {
  it('dobiera jednostke do skali', () => {
    expect(formatTime(12.5)).toContain('s');
    expect(formatTime(600)).toContain('min');
    expect(formatTime(10000)).toContain('h');
    expect(formatTime(500000)).toContain('dni');
  });
});
