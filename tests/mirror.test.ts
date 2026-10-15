/**
 * Testy Misconception Mirror.
 *
 * Kluczowe wymaganie: porownanie musi byc wynikiem dwoch rzeczywistych
 * przebiegow silnika, a nie opisu. Testy sprawdzaja izolacje flag,
 * wykrywanie rozbieznosci i brak wplywu na stan aplikacji.
 */

import { describe, expect, it } from 'vitest';
import { SOL_SECONDS } from '@core/constants';
import { SimulationEngine, runCounterfactual } from '@core/engine';
import { MC_PREFIX, mc, runMirror, withMisconception, withoutMisconceptions } from '@core/mirror';
import { registerAllWorlds } from '@worlds/index';
import { marsWorld } from '@worlds/mars';
import { circuitsWorld } from '@worlds/circuits';

registerAllWorlds();

describe('flagi modelu hipotezy', () => {
  it('withMisconception dodaje flage z prefiksem i nie rusza reszty', () => {
    const axis = marsWorld.misconceptions.find((m) => m.id === 'solar-always-on')!;
    const base = { crew: 4, solarArea: 100 };
    const patched = withMisconception(base, axis);
    expect(patched.crew).toBe(4);
    expect(patched[`${MC_PREFIX}solar_always_on`]).toBe(true);
    expect(mc(patched, 'solar_always_on')).toBe(true);
    expect(mc(base, 'solar_always_on')).toBe(false);
  });

  it('withoutMisconceptions usuwa wylacznie flagi hipotez', () => {
    const cleaned = withoutMisconceptions({ crew: 4, [`${MC_PREFIX}x`]: true, solarArea: 10 });
    expect(cleaned).toEqual({ crew: 4, solarArea: 10 });
  });

  it('flagi roznych osi nie mieszaja sie ze soba', () => {
    const a = marsWorld.misconceptions[0];
    const b = marsWorld.misconceptions[1];
    const pa = withMisconception({}, a);
    const pb = withMisconception({}, b);
    expect(Object.keys(pa)).not.toEqual(Object.keys(pb));
    // Wyczyszczenie przed nalozeniem kolejnej osi daje zawsze jedna flage.
    const sequential = withMisconception(withoutMisconceptions(pa), b);
    expect(Object.keys(sequential).filter((k) => k.startsWith(MC_PREFIX)).length).toBe(1);
  });
});

describe('porownanie modeli w swiecie marsjanskim', () => {
  const engineAt = (scenarioId: string, seconds: number) => {
    const sc = marsWorld.scenarios.find((s) => s.id === scenarioId)!;
    const e = new SimulationEngine(marsWorld, sc, 20);
    e.advanceTo(seconds);
    return e;
  };

  it('"panele daja prad caly czas" rozjezdza sie juz pierwszej nocy', () => {
    const e = engineAt('mars-baseline', 0.3 * SOL_SECONDS);
    const axis = marsWorld.misconceptions.find((m) => m.id === 'solar-always-on')!;
    const r = runMirror(marsWorld, e.state, e.params, axis, { duration: 5 * SOL_SECONDS, samples: 200 });
    expect(r.divergenceTime).not.toBeNull();
    expect(r.divergenceTime! - e.state.t).toBeLessThan(1.2 * SOL_SECONDS);
    expect(r.maxRelDiff).toBeGreaterThan(0.2);
    expect(r.verdict.length).toBeGreaterThanOrEqual(3);
  });

  it('"skruber usuwa caly CO2 natychmiast" daje w hipotezie prawie zerowe pCO2', () => {
    const e = engineAt('mars-baseline', 0.5 * SOL_SECONDS);
    const axis = marsWorld.misconceptions.find((m) => m.id === 'scrubber-instant')!;
    const r = runMirror(marsWorld, e.state, e.params, axis, { duration: 3 * SOL_SECONDS, samples: 120 });
    expect(r.finalTruth).toBeGreaterThan(20);
    expect(r.finalHypothesis).toBeLessThan(5);
    expect(r.divergenceTime).not.toBeNull();
  });

  it('"rosliny bez ograniczen" zawyza przyrost biomasy', () => {
    const e = engineAt('mars-greenhouse', 0.5 * SOL_SECONDS);
    const axis = marsWorld.misconceptions.find((m) => m.id === 'photosynthesis-unlimited')!;
    const r = runMirror(marsWorld, e.state, e.params, axis, { duration: 5 * SOL_SECONDS, samples: 150 });
    expect(r.finalHypothesis).toBeGreaterThan(r.finalTruth);
    expect(r.divergenceTime).not.toBeNull();
  });

  it('"obieg zamkniety nie traci wody" rozjezdza sie w dluzszej skali czasu', () => {
    const e = engineAt('mars-baseline', 0.2 * SOL_SECONDS);
    const axis = marsWorld.misconceptions.find((m) => m.id === 'perfect-recycling')!;
    const r = runMirror(marsWorld, e.state, e.params, axis, { duration: 25 * SOL_SECONDS, samples: 200 });
    expect(r.finalHypothesis).toBeGreaterThan(r.finalTruth);
    expect(r.divergenceTime).not.toBeNull();
  });

  it('kazda os swiata marsjanskiego daje mierzalna roznice w swoim scenariuszu', () => {
    const cases: Record<string, { scenario: string; at: number; duration: number }> = {
      'o2-mass-not-pressure': { scenario: 'mars-dome', at: 0.2 * SOL_SECONDS, duration: 10 * SOL_SECONDS },
      'photosynthesis-unlimited': { scenario: 'mars-greenhouse', at: 0.5 * SOL_SECONDS, duration: 6 * SOL_SECONDS },
      'solar-always-on': { scenario: 'mars-baseline', at: 0.3 * SOL_SECONDS, duration: 5 * SOL_SECONDS },
      'scrubber-instant': { scenario: 'mars-baseline', at: 0.5 * SOL_SECONDS, duration: 3 * SOL_SECONDS },
      'no-heat-loss': { scenario: 'mars-baseline', at: 0.3 * SOL_SECONDS, duration: 4 * SOL_SECONDS },
      'perfect-recycling': { scenario: 'mars-baseline', at: 0.2 * SOL_SECONDS, duration: 25 * SOL_SECONDS },
    };
    for (const axis of marsWorld.misconceptions) {
      const cfg = cases[axis.id];
      expect(cfg, `brak przypadku testowego dla osi ${axis.id}`).toBeDefined();
      const e = engineAt(cfg.scenario, cfg.at);
      const r = runMirror(marsWorld, e.state, e.params, axis, { duration: cfg.duration, samples: 150 });
      expect(r.maxRelDiff, `os ${axis.id} nie daje roznicy`).toBeGreaterThan(0.02);
    }
  });
});

describe('porownanie modeli w laboratorium obwodow', () => {
  const engineAt = (scenarioId: string, seconds: number) => {
    const sc = circuitsWorld.scenarios.find((s) => s.id === scenarioId)!;
    const e = new SimulationEngine(circuitsWorld, sc, 10);
    e.advanceTo(seconds);
    return e;
  };

  it('"prad zuzywa sie w obwodzie" lamie I prawo Kirchhoffa w modelu hipotezy', () => {
    const e = engineAt('circ-divider', 0.01);
    const axis = circuitsWorld.misconceptions.find((m) => m.id === 'current-consumed')!;

    // Model poprawny: w galezi szeregowej prad jest wszedzie taki sam.
    const truth = runCounterfactual(circuitsWorld, e.state, e.params, 0.2, 40);
    const lastTruth = truth[truth.length - 1].o;
    expect(lastTruth.iR2).toBeCloseTo(lastTruth.iR1, 9);

    // Model hipotezy: za pierwszym rezystorem plynie mniej pradu.
    const hypoParams = withMisconception(withoutMisconceptions(e.params), axis);
    const hypo = runCounterfactual(circuitsWorld, e.state, hypoParams, 0.2, 40);
    const lastHypo = hypo[hypo.length - 1].o;
    expect(lastHypo.iR2).toBeLessThan(lastHypo.iR1 * 0.75);

    const r = runMirror(circuitsWorld, e.state, e.params, axis, { duration: 0.2, samples: 80 });
    expect(r.finalHypothesis).toBeLessThan(r.finalTruth);
    expect(r.maxRelDiff).toBeGreaterThan(0.05);
    expect(r.divergenceTime).not.toBeNull();
  });

  it('"napiecie dzieli sie po rowno" daje rowny podzial mimo roznych rezystancji', () => {
    const e = engineAt('circ-divider', 0.01);
    const axis = circuitsWorld.misconceptions.find((m) => m.id === 'voltage-splits-equally')!;
    const r = runMirror(circuitsWorld, e.state, e.params, axis, { duration: 0.2, samples: 80 });
    // R1 = 1000, R2 = 2200 -> poprawnie na R2 wypada okolo 69 % napiecia,
    // w modelu hipotezy dokladnie polowa.
    expect(r.finalTruth / 12).toBeGreaterThan(0.6);
    expect(r.finalHypothesis / 12).toBeCloseTo(0.5, 1);
  });

  it('"kondensator laduje sie natychmiast" znosi stala czasowa', () => {
    const e = engineAt('circ-rc', 0.002);
    const axis = circuitsWorld.misconceptions.find((m) => m.id === 'capacitor-instant')!;
    const r = runMirror(circuitsWorld, e.state, e.params, axis, { duration: 0.05, samples: 100 });
    // Po 50 ms (pol stalej czasowej) model poprawny jest daleko od napiecia zrodla,
    // a model hipotezy juz na nim.
    expect(r.finalHypothesis).toBeGreaterThan(9.5);
    expect(r.finalTruth).toBeLessThan(6);
  });

  it('"cewka to zwykly drut" znosi opoznienie narastania pradu', () => {
    const e = engineAt('circ-rc', 0);
    const params = { ...e.params, topology: 'rl', r1: 1000, l1mH: 1000, switchClosed: true };
    const state = circuitsWorld.init(params);
    const axis = circuitsWorld.misconceptions.find((m) => m.id === 'inductor-is-wire')!;
    const r = runMirror(circuitsWorld, state, params, axis, { duration: 0.003, samples: 100 });
    expect(r.finalHypothesis).toBeGreaterThan(r.finalTruth);
    expect(r.divergenceTime).not.toBeNull();
  });

  it('"kazdy odbiornik zwieksza opor" odwraca kierunek zmiany pradu zrodla', () => {
    const e = engineAt('circ-lamps', 0.01);
    const axis = circuitsWorld.misconceptions.find((m) => m.id === 'parallel-adds-resistance')!;
    const r = runMirror(circuitsWorld, e.state, e.params, axis, { duration: 0.1, samples: 60 });
    // Rownolegle: 12 Ohm zastepczo -> okolo 0,9 A. Szeregowo: 48 Ohm -> okolo 0,24 A.
    expect(r.finalTruth).toBeGreaterThan(0.8);
    expect(r.finalHypothesis).toBeLessThan(0.3);
  });

  it('kazda os swiata obwodow daje mierzalna roznice', () => {
    for (const axis of circuitsWorld.misconceptions) {
      // Kazda os potrzebuje ukladu, w ktorym w ogole sie objawia.
      const topology =
        axis.id === 'inductor-is-wire'
          ? 'rl'
          : axis.id === 'parallel-adds-resistance' || axis.id === 'battery-constant-current'
            ? 'lamps-parallel'
            : axis.id === 'current-consumed' || axis.id === 'voltage-splits-equally'
              ? 'divider'
              : 'rc';
      const params = { ...circuitsWorld.defaultParams, topology, switchClosed: true, rSource: 1.2 };
      const state = circuitsWorld.init(params);
      const r = runMirror(circuitsWorld, state, params, axis, { duration: 0.15, samples: 80 });
      expect(r.maxRelDiff, `os ${axis.id} nie daje roznicy`).toBeGreaterThan(0.02);
    }
  });
});

describe('izolacja i powtarzalnosc', () => {
  it('uruchomienie lustra nie zmienia stanu silnika', () => {
    const sc = marsWorld.scenarios[0];
    const e = new SimulationEngine(marsWorld, sc, 20);
    e.advanceTo(0.4 * SOL_SECONDS);
    const before = JSON.stringify(e.state.vars);
    const frames = e.timeline.frames.length;
    const params = JSON.stringify(e.params);

    for (const axis of marsWorld.misconceptions) {
      runMirror(marsWorld, e.state, e.params, axis, { duration: 2 * SOL_SECONDS, samples: 40 });
    }

    expect(JSON.stringify(e.state.vars)).toBe(before);
    expect(e.timeline.frames.length).toBe(frames);
    expect(JSON.stringify(e.params)).toBe(params);
  });

  it('model poprawny w lustrze zgadza sie ze zwyklym przebiegiem silnika', () => {
    const sc = marsWorld.scenarios[0];
    const e = new SimulationEngine(marsWorld, sc, 20);
    e.advanceTo(0.3 * SOL_SECONDS);
    const axis = marsWorld.misconceptions.find((m) => m.id === 'solar-always-on')!;
    const r = runMirror(marsWorld, e.state, e.params, axis, { duration: 2 * SOL_SECONDS, samples: 100 });
    const plain = runCounterfactual(marsWorld, e.state, e.params, 2 * SOL_SECONDS, 100);
    const lastMirror = r.series[r.series.length - 1].truth;
    const lastPlain = plain[plain.length - 1].o[axis.focusMetric];
    expect(lastMirror).toBeCloseTo(lastPlain, 6);
  });

  it('wynik porownania jest powtarzalny', () => {
    const sc = marsWorld.scenarios[0];
    const e = new SimulationEngine(marsWorld, sc, 20);
    e.advanceTo(0.3 * SOL_SECONDS);
    const axis = marsWorld.misconceptions[2];
    const a = runMirror(marsWorld, e.state, e.params, axis, { duration: SOL_SECONDS, samples: 50 });
    const b = runMirror(marsWorld, e.state, e.params, axis, { duration: SOL_SECONDS, samples: 50 });
    expect(a.maxRelDiff).toBe(b.maxRelDiff);
    expect(a.divergenceTime).toBe(b.divergenceTime);
    expect(JSON.stringify(a.series)).toBe(JSON.stringify(b.series));
  });

  it('werdykt zawiera hipoteze, model fizyczny i liczby', () => {
    const sc = marsWorld.scenarios[0];
    const e = new SimulationEngine(marsWorld, sc, 20);
    e.advanceTo(0.3 * SOL_SECONDS);
    const axis = marsWorld.misconceptions.find((m) => m.id === 'solar-always-on')!;
    const r = runMirror(marsWorld, e.state, e.params, axis, { duration: 5 * SOL_SECONDS, samples: 100 });
    expect(r.verdict[0]).toContain('Hipoteza');
    expect(r.verdict[1]).toContain('Model fizyczny');
    expect(r.verdict.join(' ')).toMatch(/\d/);
  });
});
