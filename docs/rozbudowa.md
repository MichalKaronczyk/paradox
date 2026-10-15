# Jak dodać nową dziedzinę nauki

PARADOX jest zbudowany tak, że dodanie kolejnego świata **nie wymaga zmian
w żadnym innym module**. Panel parametrów, panel odczytów, wykresy, oś czasu,
zapis eksperymentów, generator misji i warstwa AI działają natychmiast.

Ten dokument opisuje całą procedurę na przykładzie hipotetycznego świata
„Układ planetarny".

---

## 1. Co trzeba dostarczyć

Jeden obiekt spełniający kontrakt `WorldModule` z `src/core/types.ts`
i dopisanie go do tablicy w `src/worlds/index.ts`. To wszystko.

---

## 2. Struktura katalogu

```
src/worlds/planety/
  model.ts    model matematyczny: zmienne stanu, pochodna, obserwable
  index.ts    kontrakt: parametry, metryki, akcje, zdarzenia, scenariusze
```

Podział na dwa pliki nie jest wymagany, ale sprawdza się: `model.ts` zawiera
czystą fizykę i daje się testować niezależnie, `index.ts` tłumaczy ją na język
interfejsu.

---

## 3. Model matematyczny

```ts
// src/worlds/planety/model.ts
import { rk4, finite } from '@core/numeric';
import type { Observables, ParamBag, SimState } from '@core/types';

/** Kolejność zmiennych w wektorze całkowania — stała i obowiązkowa. */
export const VAR_KEYS = ['x1', 'y1', 'vx1', 'vy1', 'x2', 'y2', 'vx2', 'vy2'] as const;

export function derivative(t: number, y: Float64Array, p: PlanetParams): Float64Array {
  const d = new Float64Array(VAR_KEYS.length);
  // ...prawo powszechnego ciążenia...
  for (let i = 0; i < d.length; i++) d[i] = finite(d[i], 0);
  return d;
}

export function integrate(s: SimState, params: ParamBag, dt: number): SimState {
  const p = readParams(params);
  const y1 = rk4(s.t, stateToVector(s), dt, (t, y) => derivative(t, y, p));
  return vectorToState(y1, s.t + dt, s.step + 1, { ...s.modes });
}

export function observe(s: SimState, params: ParamBag): Observables {
  // Wielkości prezentowane i cytowane przez AI.
  return { distance: /* ... */ 0, energy: /* ... */ 0, period: /* ... */ 0 };
}
```

**Zasady:**

- `step` musi być **czystą funkcją** — ten sam stan i te same parametry zawsze
  dają ten sam wynik. Bez `Math.random`, bez `Date.now`. Jeśli potrzebna jest
  losowość, użyj `makeRng(seed)` z ziarnem zapisanym w stanie.
- `SimState.vars` musi być serializowalny do JSON — tylko liczby.
- Każdą wartość pochodnej przepuść przez `finite`, żeby NaN nie przeniknął do stanu.
- Wszystkie wielkości w układzie SI.

---

## 4. Kontrakt świata

```ts
// src/worlds/planety/index.ts
export const planetyWorld: WorldModule = {
  id: 'planety',
  name: 'Układ planetarny',
  discipline: 'Mechanika nieba, prawa Keplera',
  summary: 'Ruch ciał w polu grawitacyjnym...',
  dt: 3600,
  realtimeScale: 86400 * 7,

  params: [
    {
      key: 'mass1',
      label: 'Masa gwiazdy',
      kind: 'number',
      unit: 'kg',
      min: 1e28,
      max: 1e31,
      step: 1e28,
      group: 'Ciała',
      help: 'Masa decyduje o sile przyciągania zgodnie z prawem powszechnego ciążenia.',
    },
    // ...
  ],
  defaultParams: { mass1: 2e30, /* ... */ },

  metrics: [
    {
      key: 'distance',
      label: 'Odległość',
      unit: 'km',
      safe: [5e7, 3e8],
      domain: [0, 5e8],
      precision: 0,
      group: 'Orbita',
      description: 'Odległość planety od gwiazdy w bieżącej chwili.',
    },
    // ...
  ],

  actions: [
    {
      id: 'boost',
      label: 'Impuls silnika',
      description: 'Zmienia prędkość planety o zadaną wartość.',
      args: [{ key: 'dv', label: 'Przyrost prędkości', kind: 'number', unit: 'm/s',
               min: -5000, max: 5000, step: 100, group: 'Manewry', help: '...' }],
      group: 'Manewry',
    },
  ],

  events: [
    {
      code: 'collision',
      severity: 'critical',
      test: (o) => (o.distance < 1e6 ? `Zderzenie: odległość ${o.distance.toFixed(0)} km.` : null),
      data: (o) => ({ distance: o.distance }),
    },
  ],

  misconceptions: [
    {
      id: 'speed-constant',
      label: 'Planeta porusza się ze stałą prędkością',
      claim: 'Orbita jest okręgiem, więc prędkość planety nie zmienia się.',
      reality: 'II prawo Keplera: promień wodzący zakreśla równe pola w równych czasach, '
             + 'więc w peryhelium planeta porusza się szybciej.',
      focusMetric: 'speed',
      patch: (f) => ({ ...f, speed_constant: true }),
    },
  ],

  scenarios: [
    {
      id: 'planety-kepler',
      worldId: 'planety',
      name: 'Prawa Keplera',
      summary: 'Zmierz, jak zmienia się prędkość planety na orbicie eliptycznej.',
      params: {},
      objectives: [
        { id: 'orbit', label: 'Pełny obieg bez zderzenia', metric: 'period', comparator: '>=', value: 1 },
      ],
    },
  ],

  defaultChartMetrics: ['distance', 'speed'],
  defaultMirrorDuration: 86400 * 365,

  init,
  step: integrate,
  observe,
  applyAction,
  describe,
};
```

---

## 5. Osie błędów poznawczych

To jest najważniejszy element dydaktyczny. Dobra oś spełnia trzy warunki:

1. **Jest jedną zmianą w jednym miejscu równania.** Dzięki temu obserwowaną
   rozbieżność da się przypisać do konkretnego prawa fizyki.
2. **Nie zmienia nic poza badanym założeniem.** Jeśli przy okazji zmienia
   energię elementu albo warunki początkowe, uczeń zobaczy różnicę, która
   nie wynika z hipotezy.
3. **Daje mierzalną różnicę** w scenariuszu, w którym się objawia.

Flagę sprawdza się w modelu funkcją `mc`:

```ts
import { mc } from '@core/mirror';

const speed = mc(flags, 'speed_constant')
  ? averageSpeed          // model hipotezy: prędkość stała
  : instantaneousSpeed;   // model poprawny
```

Jeśli oś nie daje różnicy w warunkach domyślnych, dodaj scenariusz, w którym
się ujawnia — Lustro samo powie użytkownikowi, że w bieżących warunkach
„założenie nie jest rozstrzygalne".

---

## 6. Rejestracja

```ts
// src/worlds/index.ts
import { planetyWorld } from './planety';

export const WORLD_MODULES: WorldModule[] = [marsWorld, circuitsWorld, planetyWorld];
```

Rejestr sprawdzi kontrakt przy starcie i odrzuci moduł, który:

- deklaruje parametr bez wartości domyślnej (albo odwrotnie),
- wskazuje nieistniejącą metrykę w `defaultChartMetrics` lub w osi błędu,
- ma scenariusz ustawiający nieznany parametr albo wywołujący nieznaną akcję,
- ma cel misji wskazujący nieistniejącą metrykę.

Komunikat wymienia wszystkie problemy naraz.

---

## 7. Widok 3D

```ts
// src/ui/render3d/planetyView.ts
export function createPlanetyView(container: HTMLElement): WorldRenderer {
  // ...inicjalizacja sceny Three.js...
  return {
    hint: 'Przeciągnij — obrót · Kółko — przybliżenie',
    legend: (ctx) => ['Ślad orbity pokazuje ostatni pełny obieg'],
    overlay: (ctx) => ({ big: `${ctx.observables.distance.toFixed(0)} km`, lines: [] }),
    update: (ctx) => { /* odczyt obserwabli i aktualizacja sceny */ },
    resize: (w, h) => { /* ... */ },
    dispose: () => { /* zwolnienie zasobów */ },
  };
}
```

Podłączenie w `src/ui/components/Viewport.tsx`:

```ts
case 'planety':
  return createPlanetyView(host);
```

**Renderer nie liczy nic samodzielnie** — dostaje gotowe obserwable i tylko
je przedstawia. Jeśli potrzebuje wielkości, której nie ma w obserwablach,
należy ją dodać do `observe`, a nie liczyć w widoku.

Świat bez własnego renderera nadal działa — widok pokaże komunikat, a wszystkie
dane będą dostępne na wykresach i w panelu odczytów.

---

## 8. Baza wiedzy dla AI

```ts
// src/ai/knowledge.ts
export const PLANETY_KNOWLEDGE: WorldKnowledge = {
  speed: {
    law: 'II prawo Keplera: promień wodzący zakreśla równe pola w równych czasach. '
       + 'Prędkość rośnie w peryhelium i maleje w aphelium.',
    drivers: ['mass1', 'distance'],
    increase: [{ param: 'mass1', direction: 'up', note: 'Większa masa centralna przyspiesza ruch orbitalny.' }],
    decrease: [{ param: 'mass1', direction: 'down', note: '...' }],
    keywords: ['predkosc', 'szybkos', 'kepler'],
  },
};

export const KNOWLEDGE = { mars: ..., circuits: ..., planety: PLANETY_KNOWLEDGE };
```

Testy sprawdzają, że każda metryka i każda dźwignia w bazie wiedzy **faktycznie
istnieje** w odpowiednim świecie, więc literówka ujawni się natychmiast.

Bez wpisu w bazie wiedzy świat nadal działa — silnik lokalny ograniczy się
do diagnozy metryk poza zakresem i proponowania akcji.

---

## 9. Generator misji

Aby generator rozumiał opisy nowego świata, dopisz reguły w `src/ai/generator.ts`:

```ts
const RULES: ExtractRule[] = [
  // ...
  {
    worldId: 'planety',
    param: 'mass1',
    label: 'masa gwiazdy',
    extract: (t) => findNumber(t, [/(\d+(?:[.,]\d+)?)\s*mas słoneczn/]) ,
  },
];

const OBJECTIVE_RULES: ObjectiveRule[] = [
  // ...
  {
    worldId: 'planety',
    test: /orbita|obieg|okraz/,
    build: () => ({ id: 'orbit', label: 'Pełny obieg', metric: 'period', comparator: '>=', value: 1 }),
  },
];
```

Dodaj też słowa kluczowe do `MARS_WORDS` / `CIRCUIT_WORDS` — albo utwórz nową
listę i uwzględnij ją w `detectWorld`.

Ścieżka AI generatora działa bez żadnych zmian: opis możliwości świata jest
budowany automatycznie z deklaracji `ParamSpec`, `MetricSpec` i `ActionSpec`.

---

## 10. Testy

Minimum dla nowego świata:

```ts
describe('model układu planetarnego', () => {
  it('zachowuje energię całkowitą', () => { /* ... */ });
  it('zgadza się z III prawem Keplera', () => { /* ... */ });
  it('jest deterministyczny', () => { /* ... */ });
  it('nie produkuje wartości nieskończonych w skrajnym scenariuszu', () => { /* ... */ });
});
```

Testy ogólne w `engine.test.ts` **automatycznie obejmą nowy świat** — sprawdzą
kontrakt, uruchomią każdy scenariusz i wykonają każdą akcję. Testy bazy wiedzy
w `ai.test.ts` również działają na wszystkich zarejestrowanych światach.

---

## 11. Lista kontrolna

- [ ] `model.ts` — czysta funkcja `step`, stan serializowalny, wszystko w SI
- [ ] `index.ts` — parametry z zakresami, jednostkami i wyjaśnieniami
- [ ] metryki z zakresami bezpiecznymi i opisami
- [ ] akcje z komunikatami zwrotnymi
- [ ] reguły zdarzeń z danymi liczbowymi
- [ ] co najmniej dwie osie błędów poznawczych
- [ ] co najmniej dwa scenariusze z mierzalnymi celami
- [ ] rejestracja w `src/worlds/index.ts`
- [ ] widok 3D (opcjonalnie)
- [ ] baza wiedzy dla AI (opcjonalnie)
- [ ] reguły generatora misji (opcjonalnie)
- [ ] testy modelu
- [ ] `npm run verify` przechodzi
