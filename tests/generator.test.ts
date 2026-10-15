/**
 * Testy generatora swiatow.
 *
 * Wymaganie: generator tworzy misje z tekstu, ale wylacznie w ramach
 * obslugiwanych modeli i zatwierdzonych komponentow. Testy sprawdzaja
 * rozpoznawanie opisu oraz szczelnosc walidatora.
 */

import { describe, expect, it } from 'vitest';
import { SOL_SECONDS } from '@core/constants';
import { SimulationEngine } from '@core/engine';
import { addScenario, getWorld, scenariosFor } from '@core/registry';
import { registerAllWorlds } from '@worlds/index';
import {
  _resetGeneratorCounter,
  generateLocal,
  generateWithAi,
  normalise,
  validateScenario,
  worldCapabilitiesPrompt,
} from '@ai/generator';
import { DEFAULT_SETTINGS } from '@ai/tutor';
import { setChatTransport } from '@ai/provider';
import type { ScenarioSpec } from '@core/types';

registerAllWorlds();

describe('normalizacja tekstu', () => {
  it('usuwa polskie znaki diakrytyczne i zbedne spacje', () => {
    expect(normalise('Sześcioosobowa   ZAŁOGA, żółć')).toBe('szescioosobowa zaloga, zolc');
  });
});

describe('rozpoznawanie swiata', () => {
  it('kieruje opis kolonii do swiata marsjanskiego', () => {
    expect(generateLocal('Kolonia na Marsie z zaloga i tlenem').scenario.worldId).toBe('mars');
  });

  it('kieruje opis obwodu do laboratorium obwodow', () => {
    expect(generateLocal('Obwod z rezystorem i kondensatorem, napiecie 9 V').scenario.worldId).toBe('circuits');
  });

  it('respektuje wskazanie swiata przez uzytkownika', () => {
    expect(generateLocal('cokolwiek', 'circuits').scenario.worldId).toBe('circuits');
    expect(generateLocal('cokolwiek', 'mars').scenario.worldId).toBe('mars');
  });
});

describe('rozpoznawanie parametrow — kolonia', () => {
  it('czyta liczebnosc zalogi zapisana cyfra i slownie', () => {
    expect(generateLocal('Misja z 7 osobami na Marsie').scenario.params.crew).toBe(7);
    expect(generateLocal('Szescioosobowa zaloga marsjanska').scenario.params.crew).toBe(6);
    expect(generateLocal('Czteroosobowa zaloga w habitacie').scenario.params.crew).toBe(4);
  });

  it('czyta kubature, powierzchnie paneli i upraw', () => {
    const g = generateLocal('Habitat 750 m3, 480 m2 paneli, 120 m2 upraw na Marsie');
    expect(g.scenario.params.habitatVolume).toBe(750);
    expect(g.scenario.params.solarArea).toBe(480);
    expect(g.scenario.params.cropArea).toBe(120);
  });

  it('czyta pojemnosc akumulatora i sprawnosc odzysku', () => {
    const g = generateLocal('Kolonia marsjanska, akumulator 400 kWh, odzysk wody 95 %');
    expect(g.scenario.params.batteryCapacityKwh).toBe(400);
    expect(g.scenario.params.recycleEfficiency).toBeCloseTo(0.95, 6);
  });

  it('rozpoznaje awarie opisane slownie', () => {
    const leak = generateLocal('Mikropekniecie poszycia w habitacie marsjanskim');
    expect(Number(leak.scenario.params.leakArea)).toBeGreaterThan(10);
    const cold = generateLocal('Kolonia na Marsie ze slaba izolacja scian');
    expect(Number(cold.scenario.params.insulationUA)).toBeGreaterThan(200);
    const polar = generateLocal('Baza marsjanska w rejonie polarnym');
    expect(Number(polar.scenario.params.latitudeDeg)).toBeGreaterThan(50);
  });

  it('planuje burze pylowa jako zaklocenie scenariusza', () => {
    const g = generateLocal('Kolonia na Marsie, burza pylowa od 5 sola, przetrwac 12 soli');
    const inj = g.scenario.injections ?? [];
    expect(inj).toHaveLength(1);
    expect(inj[0].action.id).toBe('dust_storm');
    expect(inj[0].t).toBeCloseTo(5 * SOL_SECONDS, 6);
    expect(Number(inj[0].action.args?.intensity)).toBeGreaterThan(0.5);
  });

  it('odczytuje czas trwania misji niezalezny od momentu burzy', () => {
    const g = generateLocal('Zaloga na Marsie ma przetrwac 12 soli, burza pylowa od 4 sola');
    const survive = g.scenario.objectives.find((o) => o.id === 'survive');
    expect(survive?.holdFor).toBeCloseTo(12 * SOL_SECONDS, 6);
  });
});

describe('rozpoznawanie parametrow — obwody', () => {
  it('czyta napiecie, rezystancje, pojemnosc i indukcyjnosc', () => {
    const g = generateLocal('Obwod RC: 9 V, rezystor 2200 om, kondensator 220 uF');
    expect(g.scenario.params.vSource).toBe(9);
    expect(g.scenario.params.r1).toBe(2200);
    expect(g.scenario.params.c1uF).toBe(220);
    expect(g.scenario.params.topology).toBe('rc');
  });

  it('przelicza jednostki z przedrostkami', () => {
    expect(generateLocal('Obwod z rezystorem 4,7 kiloom i napieciem 12 V').scenario.params.r1).toBeCloseTo(4700, 6);
    expect(generateLocal('Filtr z kondensatorem 100 nF i rezystorem 1000 om').scenario.params.c1uF).toBeCloseTo(0.1, 9);
    expect(generateLocal('Obwod z cewka 2 henry i rezystorem 100 om').scenario.params.l1mH).toBeCloseTo(2000, 6);
  });

  it('wybiera topologie na podstawie opisu', () => {
    const cases: [string, string][] = [
      ['Prostownik mostkowy z dioda', 'rectifier'],
      ['Szeregowy obwod RLC i rezonans', 'rlc'],
      ['Filtr gornoprzepustowy', 'highpass'],
      ['Obwod z cewka i rezystorem', 'rl'],
      ['Dwie zarowki na baterii', 'lamps-parallel'],
      ['Uklad z dwoma zrodlami i prawami Kirchhoffa', 'two-loop'],
      ['Dzielnik napiecia z dwoma rezystorami', 'divider'],
    ];
    for (const [text, expected] of cases) {
      expect(generateLocal(text).scenario.params.topology, text).toBe(expected);
    }
  });

  it('rozpoznaje ksztalt przebiegu i czestotliwosc', () => {
    const g = generateLocal('Zrodlo sinusoidalne 400 Hz na filtrze gornoprzepustowym');
    expect(g.scenario.params.waveform).toBe('sine');
    expect(g.scenario.params.frequency).toBe(400);
    expect(generateLocal('Obwod zasilany z baterii, prad staly').scenario.params.waveform).toBe('dc');
  });
});

describe('cele misji', () => {
  it('buduje mierzalne cele z opisu', () => {
    const g = generateLocal('Kolonia na Marsie: utrzymac tlen i CO2 w normie, przetrwac 8 soli');
    const metrics = g.scenario.objectives.map((o) => o.metric);
    expect(metrics).toContain('pO2');
    expect(metrics).toContain('pCO2');
    for (const o of g.scenario.objectives) {
      expect(['>=', '<=', 'between']).toContain(o.comparator);
      expect(Number.isFinite(o.value)).toBe(true);
    }
  });

  it('dodaje cele domyslne, gdy opis ich nie zawiera', () => {
    const g = generateLocal('Zwykla baza marsjanska');
    expect(g.scenario.objectives.length).toBeGreaterThan(0);
    expect(g.recognised.join(' ')).toContain('domyślne');
  });

  it('czyta prog liczbowy z opisu', () => {
    const g = generateLocal('Dwie zarowki, prad zrodla ponizej 5 a');
    const current = g.scenario.objectives.find((o) => o.metric === 'iSrc');
    expect(current?.value).toBe(5);
  });
});

describe('walidator scenariuszy', () => {
  const base = (patch: Partial<ScenarioSpec>): ScenarioSpec => ({
    id: 'test',
    worldId: 'mars',
    name: 'Test',
    summary: 'opis',
    params: {},
    objectives: [{ id: 'o', label: 'cel', metric: 'pO2', comparator: '>=', value: 16 }],
    ...patch,
  });

  it('usuwa nieznane parametry', () => {
    const { fixed, issues } = validateScenario(base({ params: { crew: 5, antygrawitacja: 9 } }));
    expect(fixed.params.crew).toBe(5);
    expect(fixed.params).not.toHaveProperty('antygrawitacja');
    expect(issues.join(' ')).toContain('antygrawitacja');
  });

  it('przycina wartosci spoza zakresu i raportuje to', () => {
    const { fixed, issues } = validateScenario(base({ params: { crew: 500 } }));
    expect(fixed.params.crew).toBe(12);
    expect(issues.join(' ')).toContain('przycięta');
  });

  it('usuwa cele wskazujace nieistniejace metryki', () => {
    const { fixed, issues } = validateScenario(
      base({
        objectives: [
          { id: 'zly', label: 'x', metric: 'szczescie', comparator: '>=', value: 1 },
          { id: 'dobry', label: 'y', metric: 'pO2', comparator: '>=', value: 16 },
        ],
      })
    );
    expect(fixed.objectives).toHaveLength(1);
    expect(fixed.objectives[0].id).toBe('dobry');
    expect(issues.join(' ')).toContain('szczescie');
  });

  it('odrzuca niepoprawny operator i wartosc', () => {
    const { fixed } = validateScenario(
      base({
        objectives: [
          { id: 'a', label: 'x', metric: 'pO2', comparator: '~=' as never, value: 1 },
          { id: 'b', label: 'y', metric: 'pO2', comparator: '>=', value: NaN },
          { id: 'c', label: 'z', metric: 'pO2', comparator: '>=', value: 16 },
        ],
      })
    );
    expect(fixed.objectives.map((o) => o.id)).toEqual(['c']);
  });

  it('usuwa zaklocenia wywolujace nieznane akcje', () => {
    const { fixed, issues } = validateScenario(
      base({
        injections: [
          { t: 100, label: 'x', action: { id: 'teleportacja' } },
          { t: 50, label: 'y', action: { id: 'dust_storm', args: { intensity: 0.5 } } },
        ],
      })
    );
    expect(fixed.injections).toHaveLength(1);
    expect(fixed.injections![0].action.id).toBe('dust_storm');
    expect(issues.join(' ')).toContain('teleportacja');
  });

  it('przycina argumenty zaklocen do dozwolonego zakresu', () => {
    const { fixed } = validateScenario(
      base({ injections: [{ t: 10, label: 'x', action: { id: 'dust_storm', args: { intensity: 99 } } }] })
    );
    expect(fixed.injections![0].action.args!.intensity).toBe(1);
  });

  it('dodaje cele domyslne, gdy wszystkie zostaly odrzucone', () => {
    const { fixed, issues } = validateScenario(
      base({ objectives: [{ id: 'x', label: 'x', metric: 'nic', comparator: '>=', value: 1 }] })
    );
    expect(fixed.objectives.length).toBeGreaterThan(0);
    expect(issues.join(' ')).toContain('domyślne');
  });

  it('odrzuca scenariusz wskazujacy nieznany swiat', () => {
    expect(() => validateScenario(base({ worldId: 'narnia' }))).toThrow(/narnia/);
  });

  it('sortuje zaklocenia wedlug czasu', () => {
    const { fixed } = validateScenario(
      base({
        injections: [
          { t: 500, label: 'pozniej', action: { id: 'dust_storm', args: { intensity: 0.3 } } },
          { t: 100, label: 'wczesniej', action: { id: 'dust_storm', args: { intensity: 0.4 } } },
        ],
      })
    );
    expect(fixed.injections!.map((i) => i.t)).toEqual([100, 500]);
  });
});

describe('wygenerowane misje dzialaja w silniku', () => {
  const prompts = [
    'Osmioosobowa zaloga na Marsie, habitat 900 m3, 600 m2 paneli, burza pylowa od 3 sola, przetrwac 10 soli',
    'Kolonia marsjanska z duza szklarnia: 200 m2 upraw i 30 kW lamp, utrzymac tlen',
    'Mikropekniecie poszycia, utrzymac cisnienie przez 6 soli',
    'Obwod RC 15 V z rezystorem 470 om i kondensatorem 1000 uF',
    'Szeregowy RLC 20 V, cewka 500 mH, kondensator 47 uF, zbadac rezonans',
    'Dwie zarowki rownolegle na slabej baterii, prad ponizej 4 a',
    'Prostownik mostkowy 24 V 50 Hz z filtrem 470 uF',
  ];

  for (const prompt of prompts) {
    it(`uruchamia misje: "${prompt.slice(0, 48)}..."`, () => {
      _resetGeneratorCounter(Math.floor(Math.random() * 1e6));
      const g = generateLocal(prompt);
      addScenario(g.scenario);
      const world = getWorld(g.scenario.worldId);
      expect(scenariosFor(world.id).some((s) => s.id === g.scenario.id)).toBe(true);

      const e = new SimulationEngine(world, g.scenario, 20);
      const horizon = world.id === 'circuits' ? 0.2 : 2 * SOL_SECONDS;
      expect(() => e.advanceTo(horizon)).not.toThrow();
      for (const [k, v] of Object.entries(e.observables)) {
        expect(Number.isFinite(v), `${k} = ${v}`).toBe(true);
      }
      expect(e.objectives().length).toBeGreaterThan(0);
    });
  }
});

describe('opis mozliwosci swiata dla modelu', () => {
  it('wymienia wszystkie parametry, metryki i akcje', () => {
    const prompt = worldCapabilitiesPrompt(getWorld('mars'));
    for (const p of getWorld('mars').params) expect(prompt).toContain(p.key);
    for (const m of getWorld('mars').metrics) expect(prompt).toContain(m.key);
    for (const a of getWorld('mars').actions) expect(prompt).toContain(a.id);
    expect(prompt).toContain('88775');
  });
});

describe('sciezka AI generatora', () => {
  it('bez dostepu do sieci korzysta z parsera lokalnego', async () => {
    const r = await generateWithAi('Kolonia na Marsie z szescioma osobami', DEFAULT_SETTINGS);
    expect(r.source).toBe('parser lokalny');
    expect(r.scenario.params.crew).toBe(6);
  });

  it('wynik modelu przechodzi przez walidator', async () => {
    setChatTransport(async () => ({
      text: JSON.stringify({
        worldId: 'mars',
        name: 'Misja z modelu',
        summary: 'opis',
        params: { crew: 99, antygrawitacja: 1, solarArea: 500 },
        objectives: [
          { id: 'o1', label: 'tlen', metric: 'pO2', comparator: '>=', value: 16 },
          { id: 'o2', label: 'zle', metric: 'szczescie', comparator: '>=', value: 1 },
        ],
        injections: [{ t: 100000, label: 'burza', action: { id: 'dust_storm', args: { intensity: 0.8 } } }],
      }),
      model: 'm',
      provider: 'groq',
    }));
    try {
      const r = await generateWithAi('cokolwiek', {
        ...DEFAULT_SETTINGS,
        providerId: 'groq',
        apiKey: 'x',
        allowNetwork: true,
      });
      expect(r.source).toContain('groq');
      expect(r.scenario.params.crew).toBe(12); // przyciete do zakresu
      expect(r.scenario.params).not.toHaveProperty('antygrawitacja');
      expect(r.scenario.params.solarArea).toBe(500);
      expect(r.scenario.objectives.map((o) => o.metric)).toEqual(['pO2']);
      expect(r.scenario.injections).toHaveLength(1);
      expect(r.issues.length).toBeGreaterThanOrEqual(2);

      // Misja musi dac sie uruchomic.
      const e = new SimulationEngine(getWorld('mars'), r.scenario, 20);
      expect(() => e.advanceTo(SOL_SECONDS)).not.toThrow();
    } finally {
      setChatTransport(null);
    }
  });

  it('awaria modelu powoduje przejscie na parser lokalny', async () => {
    setChatTransport(async () => {
      throw new Error('brak polaczenia');
    });
    try {
      const r = await generateWithAi('Kolonia na Marsie z siedmioma osobami', {
        ...DEFAULT_SETTINGS,
        providerId: 'groq',
        apiKey: 'x',
        allowNetwork: true,
      });
      expect(r.source).toBe('parser lokalny');
      expect(r.issues[0]).toContain('brak polaczenia');
      expect(r.scenario.params.crew).toBe(7);
    } finally {
      setChatTransport(null);
    }
  });

  it('niepoprawna struktura od modelu tez konczy sie parserem lokalnym', async () => {
    setChatTransport(async () => ({ text: 'to nie jest JSON', model: 'm', provider: 'groq' }));
    try {
      const r = await generateWithAi('Obwod RC 5 V', {
        ...DEFAULT_SETTINGS,
        providerId: 'groq',
        apiKey: 'x',
        allowNetwork: true,
      });
      expect(r.source).toBe('parser lokalny');
      expect(r.scenario.worldId).toBe('circuits');
    } finally {
      setChatTransport(null);
    }
  });
});
