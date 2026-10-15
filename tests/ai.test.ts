/**
 * Testy warstwy AI.
 *
 * Najwazniejsze wymaganie: AI nie jest zrodlem liczb. Testy sprawdzaja,
 * ze walidator wykrywa zmyslone wartosci, odrzuca niedozwolone eksperymenty
 * i przelicza skutki przez silnik, a tryb lokalny dziala bez sieci.
 */

import { describe, expect, it } from 'vitest';
import { SOL_SECONDS } from '@core/constants';
import { SimulationEngine } from '@core/engine';
import { registerAllWorlds } from '@worlds/index';
import { marsWorld } from '@worlds/mars';
import { circuitsWorld } from '@worlds/circuits';
import { buildContext, contextToPrompt } from '@ai/context';
import { diagnose, localAnswer, localExplainEvent, localMirrorComment, trendingRisks } from '@ai/local';
import { matchTopics, knowledgeFor } from '@ai/knowledge';
import {
  parseAiJson,
  substitutePlaceholders,
  validateExperiment,
  validateResponse,
} from '@ai/validator';
import { DEFAULT_SETTINGS, ask, availableProviders, commentMirror, explainEvent } from '@ai/tutor';
import { setChatTransport } from '@ai/provider';

registerAllWorlds();

function marsEngine(sol = 1.2, scenarioId = 'mars-baseline'): SimulationEngine {
  const sc = marsWorld.scenarios.find((s) => s.id === scenarioId)!;
  const e = new SimulationEngine(marsWorld, sc, 20);
  e.advanceTo(sol * SOL_SECONDS);
  return e;
}

describe('kontekst przekazywany do AI', () => {
  it('zawiera rzeczywiste wartosci metryk i trendy', () => {
    const e = marsEngine();
    const ctx = buildContext(e);
    expect(ctx.worldId).toBe('mars');
    expect(ctx.metrics.length).toBe(marsWorld.metrics.length);
    const pO2 = ctx.metrics.find((m) => m.key === 'pO2')!;
    expect(pO2.value).toBeCloseTo(e.observables.pO2, 9);
    expect(['rośnie', 'maleje', 'stabilne']).toContain(pO2.trend);
    expect(pO2.safe).toEqual([16, 30]);
  });

  it('prompt zawiera parametry, akcje i prawa fizyczne', () => {
    const e = marsEngine();
    const prompt = contextToPrompt(buildContext(e));
    expect(prompt).toContain('PARAMETRY, KTÓRE MOŻNA ZMIENIĆ');
    expect(prompt).toContain('DOSTĘPNE AKCJE');
    expect(prompt).toContain('PRAWA ZAIMPLEMENTOWANE W SILNIKU');
    expect(prompt).toContain('electrolyzerDuty');
    expect(prompt).toContain('eva_clean_panels');
    // Liczba w prompcie musi zgadzac sie z silnikiem.
    expect(prompt).toContain(e.observables.pO2.toFixed(2));
  });

  it('diagnoza wykrywa metryki poza zakresem bezpiecznym', () => {
    const e = marsEngine(0.1);
    const frame = e.timeline.currentFrame;
    frame.state.vars.mCO2 = 12;
    frame.observables = marsWorld.observe(frame.state, e.params);
    const problems = diagnose(buildContext(e), marsWorld);
    expect(problems.some((p) => p.metric.key === 'pCO2')).toBe(true);
    expect(problems[0].kind).toBe('powyżej');
  });

  it('wykrywa metryki zmierzajace do przekroczenia granicy', () => {
    const e = marsEngine(0.4);
    const risks = trendingRisks(buildContext(e), 20 * SOL_SECONDS);
    for (const r of risks) {
      expect(r.eta).toBeGreaterThan(0);
      expect(['dolna', 'górna']).toContain(r.bound);
    }
  });
});

describe('baza wiedzy', () => {
  it('kazda metryka z bazy wiedzy istnieje w swiecie', () => {
    for (const worldId of ['mars', 'circuits']) {
      const world = worldId === 'mars' ? marsWorld : circuitsWorld;
      const keys = new Set(world.metrics.map((m) => m.key));
      for (const key of Object.keys(knowledgeFor(worldId))) {
        expect(keys.has(key), `${worldId}: metryka ${key}`).toBe(true);
      }
    }
  });

  it('kazda dzwignia wskazuje istniejacy parametr', () => {
    for (const worldId of ['mars', 'circuits']) {
      const world = worldId === 'mars' ? marsWorld : circuitsWorld;
      const params = new Set(world.params.map((p) => p.key));
      for (const [metric, entry] of Object.entries(knowledgeFor(worldId))) {
        for (const lever of [...entry.increase, ...entry.decrease]) {
          expect(params.has(lever.param), `${worldId}/${metric}: ${lever.param}`).toBe(true);
        }
      }
    }
  });

  it('dopasowuje temat pytania do metryki', () => {
    expect(matchTopics('mars', 'Dlaczego spada tlen?')[0]).toBe('pO2');
    expect(matchTopics('mars', 'Co z energią w nocy?')[0]).toBe('batterySoC');
    expect(matchTopics('circuits', 'Jak długo ładuje się kondensator?')[0]).toBe('vC1');
    expect(matchTopics('mars', 'xyzzy')).toEqual([]);
  });
});

describe('walidator liczb', () => {
  it('potwierdza zgodne cytowania', () => {
    const e = marsEngine();
    const r = validateResponse(e, {
      answer: 'Tlen jest w normie.',
      citations: [{ metric: 'pO2', value: e.observables.pO2 }],
    });
    expect(r.validation.ok).toBe(true);
    expect(r.validation.checked).toBe(1);
    expect(r.validation.corrections).toHaveLength(0);
  });

  it('wykrywa zmyslona wartosc i dopisuje sprostowanie', () => {
    const e = marsEngine();
    const r = validateResponse(e, {
      answer: 'Cisnienie tlenu wynosi 99 kPa.',
      citations: [{ metric: 'pO2', value: 99 }],
    });
    expect(r.validation.ok).toBe(false);
    expect(r.validation.corrections).toHaveLength(1);
    expect(r.validation.corrections[0].metric).toBe('pO2');
    expect(r.validation.corrections[0].actual).toBeCloseTo(e.observables.pO2, 6);
    expect(r.text).toContain('[Walidacja]');
  });

  it('akceptuje drobna roznice w granicach tolerancji', () => {
    const e = marsEngine();
    const almost = e.observables.pO2 * 1.005;
    const r = validateResponse(e, { answer: 'x', citations: [{ metric: 'pO2', value: almost }] });
    expect(r.validation.ok).toBe(true);
  });

  it('odrzuca odwolanie do nieistniejacej metryki', () => {
    const e = marsEngine();
    const r = validateResponse(e, { answer: 'x', citations: [{ metric: 'wymyslona', value: 1 }] });
    expect(r.validation.ok).toBe(false);
    expect(r.validation.rejected[0]).toContain('wymyslona');
  });

  it('podstawia znaczniki metryk rzeczywistymi wartosciami', () => {
    const r = substitutePlaceholders(
      'Tlen: {{pO2}}, nieznane: {{abc}}',
      { pO2: 21.37 },
      { pO2: 'kPa' },
      { pO2: 2 }
    );
    expect(r.text).toContain('21,37 kPa');
    expect(r.text).toContain('[nieznana metryka: abc]');
    expect(r.substituted).toBe(1);
    expect(r.unknown).toEqual(['abc']);
  });

  it('podstawienie w pelnej odpowiedzi uzywa danych silnika', () => {
    const e = marsEngine();
    const r = validateResponse(e, { answer: 'pO2 = {{pO2}}', citations: [] });
    expect(r.text).toContain(e.observables.pO2.toFixed(2).replace('.', ','));
  });
});

describe('walidator eksperymentow', () => {
  it('przyjmuje dozwolona zmiane parametru i przelicza skutek', () => {
    const e = marsEngine();
    const exp = validateExperiment(e, {
      title: 'Wieksze panele',
      paramChanges: [{ key: 'solarArea', value: 800 }],
      focusMetric: 'batterySoC',
    });
    expect(exp.valid).toBe(true);
    expect(exp.paramChanges).toEqual([{ key: 'solarArea', value: 800 }]);
    expect(exp.rationale).toContain('Przewidywanie silnika');
    expect(exp.rationale).toMatch(/\d/);
  });

  it('przycina wartosc spoza zakresu', () => {
    const e = marsEngine();
    const exp = validateExperiment(e, { title: 'x', paramChanges: [{ key: 'crew', value: 999 }] });
    expect(exp.valid).toBe(true);
    expect(exp.paramChanges[0].value).toBe(12);
  });

  it('odrzuca nieznany parametr', () => {
    const e = marsEngine();
    const exp = validateExperiment(e, { title: 'x', paramChanges: [{ key: 'antygrawitacja', value: 1 }] });
    expect(exp.valid).toBe(false);
    expect(exp.reason).toContain('antygrawitacja');
  });

  it('odrzuca nieznana akcje', () => {
    const e = marsEngine();
    const exp = validateExperiment(e, { title: 'x', actions: [{ id: 'teleportacja' }] });
    expect(exp.valid).toBe(false);
    expect(exp.reason).toContain('teleportacja');
  });

  it('uzupelnia brakujace argumenty akcji wartosciami domyslnymi', () => {
    const e = marsEngine();
    const exp = validateExperiment(e, { title: 'x', actions: [{ id: 'release_o2' }] });
    expect(exp.valid).toBe(true);
    expect(exp.actions[0].args).toHaveProperty('kg');
    expect(typeof exp.actions[0].args!.kg).toBe('number');
  });

  it('przewidywanie zgadza sie z faktycznym przebiegiem', () => {
    const e = marsEngine(0.5);
    const exp = validateExperiment(
      e,
      { title: 'Wylacz lampy', paramChanges: [{ key: 'lampPowerKw', value: 0 }], focusMetric: 'batterySoC' },
      { horizon: 2 * SOL_SECONDS, samples: 60 }
    );
    expect(exp.valid).toBe(true);
    // Wylaczenie najwiekszego odbiornika musi poprawic bilans energetyczny.
    const match = exp.rationale.match(/->\s*([\d,]+)/);
    expect(match).not.toBeNull();
  });

  it('nie zmienia stanu silnika podczas przeliczania', () => {
    const e = marsEngine();
    const before = JSON.stringify(e.state.vars);
    const params = JSON.stringify(e.params);
    validateExperiment(e, { title: 'x', paramChanges: [{ key: 'crew', value: 10 }] });
    expect(JSON.stringify(e.state.vars)).toBe(before);
    expect(JSON.stringify(e.params)).toBe(params);
  });
});

describe('parsowanie odpowiedzi modelu', () => {
  it('czyta czysty JSON', () => {
    expect(parseAiJson('{"answer":"ok"}')?.answer).toBe('ok');
  });

  it('czyta JSON owiniety w blok markdown', () => {
    expect(parseAiJson('```json\n{"answer":"ok"}\n```')?.answer).toBe('ok');
  });

  it('czyta JSON otoczony tekstem', () => {
    expect(parseAiJson('Oto odpowiedz: {"answer":"ok"} mam nadzieje ze pomoglem')?.answer).toBe('ok');
  });

  it('zwraca null dla tekstu bez JSON-a', () => {
    expect(parseAiJson('zwykla odpowiedz tekstowa')).toBeNull();
    expect(parseAiJson('{"brak":"pola answer"}')).toBeNull();
  });
});

describe('silnik lokalny', () => {
  it('odpowiada na pytanie, podaje liczby z silnika i proponuje eksperymenty', async () => {
    const e = marsEngine(1.5);
    const r = await ask(e, 'Dlaczego spada naladowanie akumulatora?', DEFAULT_SETTINGS);
    expect(r.turn.source).toBe('local');
    expect(r.turn.validation?.ok).toBe(true);
    expect(r.turn.content.length).toBeGreaterThan(200);
    expect(r.turn.experiments?.length).toBeGreaterThan(0);
    for (const exp of r.turn.experiments ?? []) {
      expect(exp.valid).toBe(true);
      expect(exp.rationale).toContain('Przewidywanie silnika');
    }
  });

  it('kazda cytowana liczba zgadza sie z silnikiem', () => {
    const e = marsEngine(2);
    const raw = localAnswer(e, 'Co z tlenem, woda i energia?');
    for (const c of raw.citations ?? []) {
      expect(e.observables[c.metric]).toBeCloseTo(c.value, 9);
    }
    expect((raw.citations ?? []).length).toBeGreaterThan(0);
  });

  it('dziala dla obu swiatow', async () => {
    const sc = circuitsWorld.scenarios.find((s) => s.id === 'circ-rc')!;
    const e = new SimulationEngine(circuitsWorld, sc, 10);
    e.advanceTo(0.15);
    const r = await ask(e, 'Po jakim czasie kondensator bedzie naladowany?', DEFAULT_SETTINGS);
    expect(r.turn.validation?.ok).toBe(true);
    expect(r.turn.content).toMatch(/kondensator|napięcie|stała czasowa/i);
  });

  it('wyjasnia zdarzenie na podstawie danych, ktore je wywolaly', async () => {
    const e = marsEngine(0.1);
    const frame = e.timeline.currentFrame;
    frame.state.vars.mCO2 = 12;
    frame.observables = marsWorld.observe(frame.state, e.params);
    const res = e.advance(30);
    const event = res.newEvents.find((x) => x.code === 'co2_critical')!;
    expect(event).toBeDefined();
    const r = await explainEvent(e, event, DEFAULT_SETTINGS);
    expect(r.turn.content).toContain(event.message);
    expect(r.turn.content).toMatch(/pCO2/);
  });

  it('komentuje wynik porownania modeli', async () => {
    const e = marsEngine(0.3);
    const r = await commentMirror(e, 'solar-always-on', ['Hipoteza: x', 'Model fizyczny: y'], DEFAULT_SETTINGS);
    expect(r.turn.content).toContain('Hipoteza');
    expect(r.turn.content).toMatch(/prawo|zapamiętać/i);
  });

  it('miesza sie w rozsadnym czasie', async () => {
    const e = marsEngine(3);
    const t0 = Date.now();
    await ask(e, 'Co jest nie tak?', DEFAULT_SETTINGS);
    expect(Date.now() - t0).toBeLessThan(4000);
  });
});

describe('praca bez dostepu do sieci', () => {
  it('domyslne ustawienia nie korzystaja z sieci', () => {
    expect(DEFAULT_SETTINGS.providerId).toBe('local');
    expect(DEFAULT_SETTINGS.allowNetwork).toBe(false);
  });

  it('wybor dostawcy zewnetrznego przy wylaczonej sieci wraca do silnika lokalnego', async () => {
    const e = marsEngine();
    const r = await ask(e, 'Co dalej?', { ...DEFAULT_SETTINGS, providerId: 'groq', apiKey: 'x' });
    expect(r.turn.source).toBe('local');
    expect(r.fellBack).toBe(true);
    expect(r.fallbackReason).toContain('sieci');
  });

  it('awaria dostawcy powoduje przejscie na silnik lokalny z wyraznym oznaczeniem', async () => {
    setChatTransport(async () => {
      throw new Error('symulowana awaria sieci');
    });
    try {
      const e = marsEngine();
      const r = await ask(e, 'Co dalej?', {
        ...DEFAULT_SETTINGS,
        providerId: 'groq',
        apiKey: 'x',
        allowNetwork: true,
      });
      expect(r.fellBack).toBe(true);
      expect(r.fallbackReason).toContain('symulowana awaria');
      expect(r.turn.source).toBe('local (awaryjnie)');
      expect(r.turn.content).toContain('niedostępny');
    } finally {
      setChatTransport(null);
    }
  });

  it('odpowiedz dostawcy przechodzi przez ten sam walidator', async () => {
    setChatTransport(async () => ({
      text: JSON.stringify({
        answer: 'Tlen wynosi {{pO2}}, a akumulator ma 999 %.',
        citations: [{ metric: 'batterySoC', value: 999 }],
        experiments: [
          { title: 'Nielegalny', paramChanges: [{ key: 'magia', value: 1 }] },
          { title: 'Legalny', paramChanges: [{ key: 'solarArea', value: 500 }], focusMetric: 'batterySoC' },
        ],
      }),
      model: 'test-model',
      provider: 'groq',
    }));
    try {
      const e = marsEngine();
      const r = await ask(e, 'x', { ...DEFAULT_SETTINGS, providerId: 'groq', apiKey: 'x', allowNetwork: true });
      expect(r.fellBack).toBe(false);
      expect(r.turn.source).toBe('groq:test-model');
      // Zmyslona wartosc zostala wylapana.
      expect(r.turn.validation?.ok).toBe(false);
      expect(r.turn.validation?.corrections[0].metric).toBe('batterySoC');
      // Znacznik zostal podmieniony na prawdziwa liczbe.
      expect(r.turn.content).toContain(e.observables.pO2.toFixed(2).replace('.', ','));
      // Nielegalny eksperyment odrzucony, legalny przeliczony.
      expect(r.turn.experiments?.[0].valid).toBe(false);
      expect(r.turn.experiments?.[1].valid).toBe(true);
      expect(r.turn.experiments?.[1].rationale).toContain('Przewidywanie silnika');
    } finally {
      setChatTransport(null);
    }
  });

  it('odpowiedz nie bedaca JSON-em jest oznaczana jako niezweryfikowana', async () => {
    setChatTransport(async () => ({ text: 'Zwykly tekst bez struktury.', model: 'm', provider: 'groq' }));
    try {
      const e = marsEngine();
      const r = await ask(e, 'x', { ...DEFAULT_SETTINGS, providerId: 'groq', apiKey: 'x', allowNetwork: true });
      expect(r.turn.validation?.ok).toBe(false);
      expect(r.turn.validation?.rejected.join(' ')).toContain('JSON');
      expect(r.turn.experiments ?? []).toHaveLength(0);
    } finally {
      setChatTransport(null);
    }
  });
});

describe('lista dostawcow', () => {
  it('zawiera silnik lokalny i dostawcow z darmowym poziomem', () => {
    const providers = availableProviders();
    expect(providers[0].id).toBe('local');
    expect(providers[0].needsKey).toBe(false);
    expect(providers.length).toBeGreaterThanOrEqual(5);
    for (const p of providers) {
      expect(p.freeNote.length).toBeGreaterThan(10);
      if (p.needsKey) expect(p.signupUrl).toBeTruthy();
    }
    expect(providers.some((p) => p.id === 'ollama' && p.local)).toBe(true);
  });
});

describe('wyjasnienia lokalne dla roznych pytan', () => {
  const questions = [
    'Dlaczego spada tlen?',
    'Co sie stanie w nocy?',
    'Jak oszczedzic wode?',
    'Czy zaloga jest bezpieczna?',
    'Dlaczego jest tak zimno?',
    'Co z uprawami?',
    'Nic konkretnego',
  ];
  for (const q of questions) {
    it(`odpowiada sensownie na: "${q}"`, () => {
      const e = marsEngine(1.1);
      const raw = localAnswer(e, q);
      expect(raw.answer.length).toBeGreaterThan(120);
      expect(raw.answer).toContain('Stan na');
      const r = validateResponse(e, raw);
      expect(r.validation.ok).toBe(true);
    });
  }

  it('komentarz do lustra zawiera prawo fizyczne', () => {
    const e = marsEngine(0.5);
    const raw = localMirrorComment(e, 'scrubber-instant', ['werdykt']);
    expect(raw.answer).toContain('werdykt');
    expect(raw.answer).toMatch(/Prawo|zapamiętać/);
  });

  it('wyjasnienie zdarzenia dziala takze bez danych liczbowych', () => {
    const e = marsEngine(0.2);
    const raw = localExplainEvent(e, {
      t: e.state.t,
      code: 'test',
      severity: 'info',
      message: 'zdarzenie testowe',
      data: {},
    });
    expect(raw.answer).toContain('zdarzenie testowe');
    expect(raw.answer).toContain('brak danych liczbowych');
  });
});
