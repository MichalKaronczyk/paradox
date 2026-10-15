/**
 * Generator swiatow — zamiana opisu tekstowego na gotowa misje.
 *
 * Dwie sciezki, jeden walidator:
 *  1. Sciezka lokalna — deterministyczny parser jezyka naturalnego oparty
 *     na regulach i wyrazeniach regularnych. Dziala zawsze, bez internetu.
 *  2. Sciezka AI — model zewnetrzny proponuje strukture JSON.
 *
 * Niezaleznie od sciezki wynik przechodzi przez `validateScenario`, ktory
 * dopuszcza wylacznie zarejestrowane swiaty, zadeklarowane parametry
 * w zadeklarowanych zakresach, istniejace metryki i istniejace akcje.
 * Czego nie da sie naprawic, jest usuwane i raportowane uzytkownikowi.
 */

import { coerceParam } from '@core/engine';
import { SOL_SECONDS } from '@core/constants';
import { getWorld, hasWorld, listWorlds } from '@core/registry';
import type { ObjectiveSpec, ParamBag, ParamValue, ScenarioSpec, WorldModule } from '@core/types';
import { contextToPrompt, buildContext } from './context';
import { chat as providerChat, getProvider, type AiMessage, type AiProviderConfig } from './provider';
import { LOCAL_PROVIDER_ID, type TutorSettings } from './tutor';
import { parseAiJson } from './validator';

export interface GenerationResult {
  scenario: ScenarioSpec;
  /** Skad pochodzi struktura: parser lokalny czy model zewnetrzny. */
  source: string;
  /** Co walidator poprawil lub odrzucil. */
  issues: string[];
  /** Co udalo sie rozpoznac w tekscie (dla przejrzystosci dla uzytkownika). */
  recognised: string[];
}

// ---------------------------------------------------------------------------
// Narzedzia jezykowe
// ---------------------------------------------------------------------------

/**
 * Rdzenie polskich liczebnikow w formach, ktore pojawiaja sie w opisach misji:
 * "szescioosobowa zaloga", "z siedmioma osobami", "trzech astronautow".
 */
const WORD_NUMBERS: Record<string, number> = {
  jedn: 1, dwu: 2, dwo: 2, trzy: 3, trzem: 3, trzech: 3, czter: 4, piec: 5, pieci: 5,
  szesc: 6, szesci: 6, siedmi: 7, siedem: 7, osmi: 8, osiem: 8, dziewieci: 9,
  dziesiec: 10, dziesieci: 10, jedenast: 11, dwunast: 12,
};

/** Normalizacja: male litery, bez polskich znakow diakrytycznych. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/ą/g, 'a').replace(/ć/g, 'c').replace(/ę/g, 'e').replace(/ł/g, 'l')
    .replace(/ń/g, 'n').replace(/ó/g, 'o').replace(/ś/g, 's').replace(/ź/g, 'z').replace(/ż/g, 'z')
    .replace(/\s+/g, ' ');
}

/** Wyszukanie liczby w poblizu slowa kluczowego. */
function findNumber(text: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const raw = (m[1] ?? m[2] ?? '').replace(',', '.');
      const v = parseFloat(raw);
      if (Number.isFinite(v)) return v;
    }
  }
  return null;
}

function findWordNumber(text: string, re: RegExp): number | null {
  const m = text.match(re);
  if (!m) return null;
  const stem = m[1];
  for (const [k, v] of Object.entries(WORD_NUMBERS)) {
    if (stem.startsWith(k)) return v;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Reguly rozpoznawania parametrow
// ---------------------------------------------------------------------------

interface ExtractRule {
  worldId: string;
  param: string;
  label: string;
  extract: (t: string) => number | boolean | string | null;
}

const RULES: ExtractRule[] = [
  {
    worldId: 'mars', param: 'crew', label: 'liczebnosc zalogi',
    extract: (t) =>
      findNumber(t, [/(\d+)[\s-]*(?:osob|ludzi|czlonkow|astronaut|kolonist)/]) ??
      // "szescioosobowa zaloga"
      findWordNumber(t, /\b(\w+?)osobow/) ??
      // "z siedmioma osobami", "z trzema astronautami"
      findWordNumber(t, /\b(\w+?(?:oma|ema))\s+(?:osob|ludz|astronaut|kolonist|czlonk)/) ??
      // "trzech astronautow", "pieciu kolonistow"
      findWordNumber(t, /\b(\w+?(?:ech|iu|u))\s+(?:osob|ludz|astronaut|kolonist|czlonk)/),
  },
  {
    worldId: 'mars', param: 'habitatVolume', label: 'kubatura habitatu',
    extract: (t) => findNumber(t, [/(\d+(?:[.,]\d+)?)\s*m3/, /(\d+(?:[.,]\d+)?)\s*metrow? szesc/, /kubatur\w*\D{0,20}(\d+(?:[.,]\d+)?)/]),
  },
  {
    worldId: 'mars', param: 'solarArea', label: 'powierzchnia paneli',
    extract: (t) => findNumber(t, [/(\d+(?:[.,]\d+)?)\s*m2\s*(?:paneli|fotowolt|ogniw)/, /panel\w*\D{0,25}(\d+(?:[.,]\d+)?)\s*m2/]),
  },
  {
    worldId: 'mars', param: 'batteryCapacityKwh', label: 'pojemnosc akumulatora',
    extract: (t) => findNumber(t, [/(\d+(?:[.,]\d+)?)\s*kwh/, /akumulator\w*\D{0,20}(\d+(?:[.,]\d+)?)/]),
  },
  {
    worldId: 'mars', param: 'cropArea', label: 'powierzchnia upraw',
    extract: (t) => findNumber(t, [/(\d+(?:[.,]\d+)?)\s*m2\s*(?:upraw|szklarni|ogrod|roslin)/, /(?:upraw|szklarni)\w*\D{0,25}(\d+(?:[.,]\d+)?)\s*m2/]),
  },
  {
    worldId: 'mars', param: 'leakArea', label: 'nieszczelnosc',
    extract: (t) => (/nieszczeln|przeciek|rozszczeln|mikropekniec|dziur/.test(t) ? 20 : null),
  },
  {
    worldId: 'mars', param: 'latitudeDeg', label: 'szerokosc areograficzna',
    extract: (t) => {
      if (/biegun|polarn|arktyczn/.test(t)) return 65;
      if (/rownik|equator/.test(t)) return 0;
      return findNumber(t, [/(\d+(?:[.,]\d+)?)\s*(?:stopni|deg)\s*(?:szerokosci|areograf)/]);
    },
  },
  {
    worldId: 'mars', param: 'dustRateMult', label: 'zapylenie terenu',
    extract: (t) => (/zapylon|pylist|burz/.test(t) ? 2.5 : null),
  },
  {
    worldId: 'mars', param: 'insulationUA', label: 'izolacja',
    extract: (t) => {
      if (/slab\w* izolacj|zla izolacj|cienkie sciany/.test(t)) return 400;
      if (/dobr\w* izolacj|swietn\w* izolacj|grube sciany/.test(t)) return 50;
      return null;
    },
  },
  {
    worldId: 'mars', param: 'sabatierOn', label: 'reaktor Sabatiera',
    extract: (t) => (/bez sabatier|wylaczony sabatier|awaria sabatier/.test(t) ? false : /sabatier/.test(t) ? true : null),
  },
  {
    worldId: 'mars', param: 'recycleEfficiency', label: 'odzysk wody',
    extract: (t) => {
      const v = findNumber(t, [/odzysk\w*\D{0,20}(\d+(?:[.,]\d+)?)\s*%/, /(\d+(?:[.,]\d+)?)\s*%\s*odzysk/]);
      return v === null ? null : v / 100;
    },
  },
  // --- Obwody ---
  {
    worldId: 'circuits', param: 'vSource', label: 'napiecie zrodla',
    extract: (t) => findNumber(t, [/(\d+(?:[.,]\d+)?)\s*v\b/, /napiec\w*\D{0,15}(\d+(?:[.,]\d+)?)/]),
  },
  {
    worldId: 'circuits', param: 'r1', label: 'rezystancja R1',
    extract: (t) => {
      const k = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*k(?:ilo)?(?:om|ohm|Ω)/]);
      if (k !== null) return k * 1000;
      return findNumber(t, [/(\d+(?:[.,]\d+)?)\s*(?:om|ohm|Ω)\b/]);
    },
  },
  {
    worldId: 'circuits', param: 'c1uF', label: 'pojemnosc C1',
    extract: (t) => {
      const n = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*n(?:ano)?f/]);
      if (n !== null) return n / 1000;
      return findNumber(t, [/(\d+(?:[.,]\d+)?)\s*(?:u|mi|µ)?f(?:arad)?\b/, /pojemnos\w*\D{0,15}(\d+(?:[.,]\d+)?)/]);
    },
  },
  {
    worldId: 'circuits', param: 'l1mH', label: 'indukcyjnosc L1',
    extract: (t) => {
      const h = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*h(?:enr)\w*/]);
      if (h !== null) return h * 1000;
      return findNumber(t, [/(\d+(?:[.,]\d+)?)\s*mh/, /indukcyjnos\w*\D{0,15}(\d+(?:[.,]\d+)?)/]);
    },
  },
  {
    worldId: 'circuits', param: 'frequency', label: 'czestotliwosc',
    extract: (t) => {
      const k = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*khz/]);
      if (k !== null) return k * 1000;
      return findNumber(t, [/(\d+(?:[.,]\d+)?)\s*hz/, /czestotliwos\w*\D{0,15}(\d+(?:[.,]\d+)?)/]);
    },
  },
  {
    worldId: 'circuits', param: 'waveform', label: 'ksztalt przebiegu',
    extract: (t) => {
      if (/sinus|przemienn|\bac\b/.test(t)) return 'sine';
      if (/prostokat|kwadrat/.test(t)) return 'square';
      if (/trojkat/.test(t)) return 'triangle';
      if (/stale|\bdc\b|bateri|akumulator/.test(t)) return 'dc';
      return null;
    },
  },
  {
    worldId: 'circuits', param: 'topology', label: 'topologia ukladu',
    extract: (t) => {
      if (/prostown|mostek|graetz|diod/.test(t)) return 'rectifier';
      if (/rlc|drgaj|rezonans|oscyl/.test(t)) return 'rlc';
      if (/gornoprzepust|filtr/.test(t)) return 'highpass';
      if (/cewk|indukcyj|dlawik/.test(t)) return 'rl';
      if (/kondensator|pojemnos|ladowan/.test(t)) return 'rc';
      if (/zarow|lamp|swiec/.test(t)) return 'lamps-parallel';
      if (/kirchhoff|dwa oczka|dwa zrodla|dwoma zrodlami/.test(t)) return 'two-loop';
      if (/dzielnik|dziel\w* napiec/.test(t)) return 'divider';
      return null;
    },
  },
  {
    worldId: 'circuits', param: 'rSource', label: 'rezystancja wewnetrzna',
    extract: (t) => (/rezystancj\w* wewnetrzn|opor wewnetrzn|realn\w* zrodl|slab\w* bateri/.test(t) ? 2 : null),
  },
];

const MARS_WORDS = [
  'mars', 'marsjan', 'kolonia', 'kolonii', 'habitat', 'tlen', 'zaloga', 'zalogi',
  'astronaut', 'sol ', 'sola', 'soli', 'solach', 'regolit', 'skafand', 'burza pylowa',
  'co2', 'dwutlenek', 'szklarni', 'uprawa', 'upraw', 'panel', 'kosmic', 'baza',
  'podtrzymywania zycia', 'isru', 'sabatier', 'elektroliz', 'atmosfer', 'cisnienie czastkowe',
];

const CIRCUIT_WORDS = [
  'obwod', 'obwodu', 'prad', 'napiec', 'rezystor', 'opornik', 'rezystancj', 'kondensator',
  'pojemnos', 'cewk', 'indukcyj', 'dioda', 'diod', 'zarow', 'kirchhoff', 'ohm', ' om',
  'volt', 'wolt', 'amper', 'prostown', 'rezonans', 'bateri', 'filtr', 'rlc', 'schemat',
  'dzielnik', 'oczko', 'oczka', 'zrodlo', 'zrodla', 'lacznik', 'mostek', 'tetnien',
  'gornoprzepust', 'dolnoprzepust', 'sinusoid', 'stala czasowa', 'tau',
];

/**
 * Rozpoznanie swiata.
 *
 * Oprocz slow kluczowych liczy sie, ile regul ekstrakcji danego swiata
 * faktycznie cos znalazlo w tekscie — to mocniejszy sygnal niz pojedyncze
 * slowo, bo oznacza, ze opis zawiera wielkosci charakterystyczne dla tej
 * dziedziny.
 */
function detectWorld(text: string, hint?: string): WorldModule {
  if (hint && hasWorld(hint)) return getWorld(hint);

  const ruleHits = (worldId: string): number =>
    RULES.filter((r) => r.worldId === worldId && r.extract(text) !== null).length;

  const marsScore = countMatches(text, MARS_WORDS) * 2 + ruleHits('mars');
  const circScore = countMatches(text, CIRCUIT_WORDS) * 2 + ruleHits('circuits');

  if (circScore > marsScore) return getWorld('circuits');
  if (marsScore > 0) return getWorld('mars');
  // Brak jakiegokolwiek sygnalu — bierzemy pierwszy zarejestrowany swiat.
  return listWorlds()[0];
}

function countMatches(text: string, words: string[]): number {
  let n = 0;
  for (const w of words) if (text.includes(w)) n++;
  return n;
}

// ---------------------------------------------------------------------------
// Reguly rozpoznawania celow misji
// ---------------------------------------------------------------------------

interface ObjectiveRule {
  worldId: string;
  test: RegExp;
  build: (t: string) => ObjectiveSpec | null;
}

const OBJECTIVE_RULES: ObjectiveRule[] = [
  {
    worldId: 'mars',
    test: /przetrwa|wytrzyma|utrzyma\w* sie|przez \d+ sol/,
    build: (t) => {
      // Szukamy liczby soli zwiazanej z czasem trwania misji, a nie
      // np. z momentem wystapienia burzy.
      const sols =
        findNumber(t, [
          /(?:przetrwa\w*|wytrzyma\w*|utrzyma\w*|przez|co najmniej|minimum)\s*(?:kolejne\s*)?(\d+)\s*sol/,
          /(\d+)\s*sol\w*\s*(?:misji|pracy|dzialania)/,
        ]) ?? 7;
      return {
        id: 'survive',
        label: `Kondycja zalogi powyzej 70 % przez ${sols} soli`,
        metric: 'crewHealth',
        comparator: '>=',
        value: 70,
        holdFor: sols * SOL_SECONDS,
      };
    },
  },
  {
    worldId: 'mars',
    test: /tlen|o2|oddych/,
    build: () => ({ id: 'o2', label: 'pO2 w zakresie 16-30 kPa', metric: 'pO2', comparator: 'between', value: 16, value2: 30 }),
  },
  {
    worldId: 'mars',
    test: /co2|dwutlenek/,
    build: () => ({ id: 'co2', label: 'pCO2 ponizej 700 Pa', metric: 'pCO2', comparator: '<=', value: 700 }),
  },
  {
    worldId: 'mars',
    test: /energi|akumulator|prad|zasilan|burz/,
    build: () => ({ id: 'power', label: 'Akumulator nigdy ponizej 10 %', metric: 'batterySoC', comparator: '>=', value: 10 }),
  },
  {
    worldId: 'mars',
    test: /zywnos|jedzen|uprawa|szklarni|plon/,
    build: (t) => {
      const kg = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*kg\s*(?:zywnosci|jedzenia|plonu|biomasy)/]) ?? 40;
      return { id: 'food', label: `Biomasa powyzej ${kg} kg`, metric: 'biomass', comparator: '>=', value: kg };
    },
  },
  {
    worldId: 'mars',
    test: /wod/,
    build: () => ({ id: 'water', label: 'Zapas wody powyzej 200 kg', metric: 'water', comparator: '>=', value: 200 }),
  },
  {
    worldId: 'mars',
    test: /temperatur|ciepl|zimn/,
    build: () => ({ id: 'temp', label: 'Temperatura w zakresie 15-28 C', metric: 'tempC', comparator: 'between', value: 15, value2: 28 }),
  },
  {
    worldId: 'circuits',
    test: /napiec\w* wyjsc|zmierz napiec|dzielnik/,
    build: (t) => {
      const v = findNumber(t, [/wyjsci\w*\D{0,15}(\d+(?:[.,]\d+)?)\s*v/]) ?? 5;
      return { id: 'vout', label: `Napiecie wyjsciowe powyzej ${v} V`, metric: 'vOut', comparator: '>=', value: v };
    },
  },
  {
    worldId: 'circuits',
    test: /naladuj|ladowan|kondensator/,
    build: () => ({ id: 'charge', label: 'Energia w kondensatorze powyzej 1 mJ', metric: 'eC1', comparator: '>=', value: 0.001 }),
  },
  {
    worldId: 'circuits',
    test: /moc|cieplo|przegrzan/,
    build: (t) => {
      const w = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*w(?:at|att)?\b/]) ?? 0.5;
      return { id: 'power', label: `Moc na R1 ponizej ${w} W`, metric: 'pR1', comparator: '<=', value: w };
    },
  },
  {
    worldId: 'circuits',
    test: /prad|amper|bezpiecznik/,
    build: (t) => {
      const a = findNumber(t, [/(\d+(?:[.,]\d+)?)\s*a(?:mper)?\b/]) ?? 2;
      return { id: 'current', label: `Prad zrodla ponizej ${a} A`, metric: 'iSrc', comparator: '<=', value: a };
    },
  },
  {
    worldId: 'circuits',
    test: /rezonans|drgan|oscyl|przeregulowan/,
    build: () => ({
      id: 'resonance',
      label: 'Przeregulowanie napiecia na C1 powyzej 120 % napiecia zrodla',
      metric: 'vC1',
      comparator: '>=',
      value: 12,
    }),
  },
  {
    worldId: 'circuits',
    test: /cewk|indukcyj|dlawik/,
    build: () => ({ id: 'inductor', label: 'Prad cewki powyzej 10 mA', metric: 'iL1', comparator: '>=', value: 0.01 }),
  },
  {
    worldId: 'circuits',
    test: /kirchhoff|bilans/,
    build: () => ({ id: 'balance', label: 'Blad bilansu mocy ponizej 1 mW', metric: 'powerError', comparator: '<=', value: 0.001 }),
  },
  {
    worldId: 'circuits',
    test: /zarow|jasnos|swieci/,
    build: () => ({ id: 'lamp', label: 'Jasnosc zarowki 1 powyzej 70 %', metric: 'lamp1', comparator: '>=', value: 70 }),
  },
];

let generatedCounter = 0;

function makeId(worldId: string): string {
  generatedCounter += 1;
  return `gen-${worldId}-${generatedCounter.toString(36)}`;
}

/** Tylko do testow — pozwala uzyskac powtarzalne identyfikatory. */
export function _resetGeneratorCounter(v = 0): void {
  generatedCounter = v;
}

function titleFrom(prompt: string): string {
  const first = prompt.trim().split(/[.\n!?]/)[0].trim();
  const t = first.length > 4 ? first : prompt.trim();
  const capped = t.length > 70 ? `${t.slice(0, 67)}...` : t;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

// ---------------------------------------------------------------------------
// Sciezka lokalna
// ---------------------------------------------------------------------------

export function generateLocal(prompt: string, worldHint?: string): GenerationResult {
  const t = normalise(prompt);
  const world = detectWorld(t, worldHint);
  const recognised: string[] = [`swiat: ${world.name}`];
  const params: ParamBag = {};

  for (const rule of RULES) {
    if (rule.worldId !== world.id) continue;
    const v = rule.extract(t);
    if (v === null) continue;
    params[rule.param] = v as ParamValue;
    recognised.push(`${rule.label} = ${String(v)}`);
  }

  const objectives: ObjectiveSpec[] = [];
  const usedIds = new Set<string>();
  for (const rule of OBJECTIVE_RULES) {
    if (rule.worldId !== world.id) continue;
    if (!rule.test.test(t)) continue;
    const o = rule.build(t);
    if (o && !usedIds.has(o.id)) {
      usedIds.add(o.id);
      objectives.push(o);
      recognised.push(`cel: ${o.label}`);
    }
    if (objectives.length >= 4) break;
  }
  if (!objectives.length) {
    // Cele domyslne — misja zawsze musi byc mierzalna.
    const fallback = world.scenarios[0]?.objectives ?? [];
    objectives.push(...fallback.slice(0, 3));
    recognised.push('cele domyslne (nie rozpoznano wlasnych)');
  }

  const injections: ScenarioSpec['injections'] = [];
  if (world.id === 'mars' && /burz\w* pylow|burza/.test(t)) {
    const sol = findNumber(t, [/(?:od|na|w)\s*(\d+)\s*sol/, /(\d+)\s*sol\w*\D{0,20}burz/]) ?? 3;
    const intensity = (findNumber(t, [/burz\w*\D{0,20}(\d+)\s*%/]) ?? 85) / 100;
    injections.push({
      t: sol * SOL_SECONDS,
      label: `Burza pylowa o intensywnosci ${(intensity * 100).toFixed(0)} %`,
      action: { id: 'dust_storm', args: { intensity } },
    });
    recognised.push(`zdarzenie: burza pylowa od sola ${sol}`);
  }
  if (world.id === 'circuits' && /wlacz|zamkn\w* obwod|po zamknieciu/.test(t)) {
    params.switchClosed = true;
  }

  const scenario: ScenarioSpec = {
    id: makeId(world.id),
    worldId: world.id,
    name: titleFrom(prompt),
    summary: prompt.trim(),
    params,
    objectives,
    injections: injections.length ? injections : undefined,
    generated: true,
    sourcePrompt: prompt,
  };

  const { fixed, issues } = validateScenario(scenario);
  return { scenario: fixed, source: 'parser lokalny', issues, recognised };
}

// ---------------------------------------------------------------------------
// Walidacja — wspolna dla obu sciezek
// ---------------------------------------------------------------------------

export function validateScenario(spec: ScenarioSpec): { fixed: ScenarioSpec; issues: string[] } {
  const issues: string[] = [];
  if (!hasWorld(spec.worldId)) {
    throw new Error(`Scenariusz wskazuje nieznany swiat "${spec.worldId}". Dostepne: ${listWorlds().map((w) => w.id).join(', ')}.`);
  }
  const world = getWorld(spec.worldId);
  const paramSpecs = new Map(world.params.map((p) => [p.key, p]));
  const metricKeys = new Set(world.metrics.map((m) => m.key));
  const actionSpecs = new Map(world.actions.map((a) => [a.id, a]));

  const params: ParamBag = {};
  for (const [k, v] of Object.entries(spec.params ?? {})) {
    const ps = paramSpecs.get(k);
    if (!ps) {
      issues.push(`Usunieto nieznany parametr "${k}".`);
      continue;
    }
    const coerced = coerceParam(v, ps.kind, ps.min, ps.max);
    if (ps.kind === 'enum' && ps.options && !ps.options.some((o) => String(o.value) === String(coerced))) {
      issues.push(`Wartosc "${String(v)}" nie jest dozwolona dla "${k}" — pominieto.`);
      continue;
    }
    if (typeof v === 'number' && typeof coerced === 'number' && Math.abs(v - coerced) > 1e-9) {
      issues.push(`Parametr "${k}": wartosc ${v} przyciete do zakresu -> ${coerced}.`);
    }
    params[k] = coerced;
  }

  const objectives: ObjectiveSpec[] = [];
  for (const o of spec.objectives ?? []) {
    if (!o || !metricKeys.has(o.metric)) {
      issues.push(`Usunieto cel wskazujacy nieistniejaca metryke "${o?.metric}".`);
      continue;
    }
    if (!['>=', '<=', 'between'].includes(o.comparator)) {
      issues.push(`Cel "${o.id}" ma niepoprawny operator "${o.comparator}" — pominiety.`);
      continue;
    }
    if (!Number.isFinite(o.value)) {
      issues.push(`Cel "${o.id}" ma niepoprawna wartosc progowa — pominiety.`);
      continue;
    }
    const fixedObj: ObjectiveSpec = {
      id: o.id || `cel-${objectives.length + 1}`,
      label: o.label || `${o.metric} ${o.comparator} ${o.value}`,
      metric: o.metric,
      comparator: o.comparator,
      value: o.value,
      value2: o.comparator === 'between' ? (Number.isFinite(o.value2 as number) ? o.value2 : o.value) : undefined,
      holdFor: Number.isFinite(o.holdFor as number) ? Math.max(0, o.holdFor as number) : undefined,
    };
    objectives.push(fixedObj);
  }
  if (!objectives.length) {
    issues.push('Scenariusz nie mial zadnego poprawnego celu — dodano cele domyslne pierwszego scenariusza swiata.');
    objectives.push(...(world.scenarios[0]?.objectives ?? []).slice(0, 2));
  }

  const injections: ScenarioSpec['injections'] = [];
  for (const inj of spec.injections ?? []) {
    const as = actionSpecs.get(inj?.action?.id);
    if (!as) {
      issues.push(`Usunieto zaklocenie wywolujace nieznana akcje "${inj?.action?.id}".`);
      continue;
    }
    const args: Record<string, ParamValue> = {};
    for (const argSpec of as.args ?? []) {
      const given = inj.action.args?.[argSpec.key];
      args[argSpec.key] = coerceParam(
        given !== undefined ? (given as ParamValue) : (argSpec.min ?? 0),
        argSpec.kind,
        argSpec.min,
        argSpec.max
      );
    }
    injections.push({
      t: Math.max(0, Number(inj.t) || 0),
      label: inj.label || as.label,
      action: { id: as.id, args },
    });
  }
  injections.sort((a, b) => a.t - b.t);

  const fixed: ScenarioSpec = {
    id: spec.id || makeId(world.id),
    worldId: world.id,
    name: (spec.name || 'Misja bez nazwy').slice(0, 120),
    summary: (spec.summary || '').slice(0, 800),
    params,
    objectives,
    injections: injections.length ? injections : undefined,
    generated: true,
    sourcePrompt: spec.sourcePrompt,
  };
  return { fixed, issues };
}

// ---------------------------------------------------------------------------
// Sciezka AI
// ---------------------------------------------------------------------------

const GENERATOR_PROMPT = `Jestes generatorem misji w aplikacji edukacyjnej PARADOX.
Zamieniasz opis uzytkownika na konfiguracje scenariusza dla istniejacego silnika symulacji.

ZASADY:
1. Wolno Ci uzywac wylacznie parametrow, metryk i akcji wymienionych w kontekscie.
   Wszystko inne zostanie usuniete przez walidator.
2. Wartosci parametrow musza miescic sie w podanych zakresach.
3. Cele misji musza byc mierzalne: metryka + operator (">=", "<=", "between") + wartosc.
4. Nie wymyslaj nowych wielkosci fizycznych ani nowych urzadzen.
5. Nazwa i opis po polsku.

Odpowiadaj wylacznie poprawnym JSON-em:
{
  "worldId": "mars" lub "circuits",
  "name": "nazwa misji",
  "summary": "dwa-trzy zdania opisu zadania dla ucznia",
  "params": {"klucz": wartosc},
  "objectives": [{"id":"x","label":"opis","metric":"klucz","comparator":">=","value":0,"value2":0,"holdFor":0}],
  "injections": [{"t": 266325, "label":"opis", "action": {"id":"id_akcji","args":{"klucz":1}}}]
}`;

/** Opis mozliwosci swiata wysylany do modelu — biala lista w formie tekstowej. */
export function worldCapabilitiesPrompt(world: WorldModule): string {
  const lines = [`SWIAT ${world.id} — ${world.name} (${world.discipline})`, '', 'PARAMETRY:'];
  for (const p of world.params) {
    lines.push(
      `  - ${p.key} (${p.label}) typ ${p.kind}` +
        (p.min !== undefined ? ` zakres ${p.min}..${p.max}` : '') +
        (p.options ? ` wartosci: ${p.options.map((o) => o.value).join('|')}` : '') +
        (p.unit ? ` [${p.unit}]` : '') +
        ` — domyslnie ${String(world.defaultParams[p.key])}`
    );
  }
  lines.push('', 'METRYKI (do celow misji):');
  for (const m of world.metrics) lines.push(`  - ${m.key} (${m.label}) [${m.unit}]`);
  lines.push('', 'AKCJE (do zaklocen scenariusza):');
  for (const a of world.actions) {
    lines.push(`  - ${a.id} (${a.label})${a.args?.length ? ` argumenty: ${a.args.map((x) => `${x.key} ${x.min}..${x.max}`).join(', ')}` : ''}`);
  }
  lines.push('', 'UWAGA: 1 sol = 88775 sekund. Czas zaklocen podawaj w sekundach.');
  return lines.join('\n');
}

export async function generateWithAi(
  prompt: string,
  settings: TutorSettings,
  worldHint?: string
): Promise<GenerationResult> {
  if (settings.providerId === LOCAL_PROVIDER_ID || !settings.allowNetwork) {
    const local = generateLocal(prompt, worldHint);
    return {
      ...local,
      issues: settings.providerId === LOCAL_PROVIDER_ID
        ? local.issues
        : ['Dostep do sieci jest wylaczony — uzyto parsera lokalnego.', ...local.issues],
    };
  }

  const provider = getProvider(settings.providerId);
  if (!provider) {
    const local = generateLocal(prompt, worldHint);
    return { ...local, issues: [`Nieznany dostawca "${settings.providerId}" — uzyto parsera lokalnego.`, ...local.issues] };
  }

  const worlds = listWorlds();
  const messages: AiMessage[] = [
    { role: 'system', content: GENERATOR_PROMPT },
    { role: 'system', content: worlds.map(worldCapabilitiesPrompt).join('\n\n') },
    { role: 'user', content: prompt },
  ];
  const cfg: AiProviderConfig = {
    providerId: settings.providerId,
    apiKey: settings.apiKey || undefined,
    model: settings.model || undefined,
    baseUrl: settings.baseUrl || undefined,
  };

  try {
    const res = await providerChat({ messages, temperature: 0.3, json: true, maxTokens: 1400 }, cfg);
    const parsed = parseJsonLoose(res.text);
    if (!parsed || typeof parsed.worldId !== 'string') {
      throw new Error('Model nie zwrocil poprawnej struktury scenariusza.');
    }
    const draft: ScenarioSpec = {
      id: makeId(String(parsed.worldId)),
      worldId: String(parsed.worldId),
      name: String(parsed.name ?? titleFrom(prompt)),
      summary: String(parsed.summary ?? prompt),
      params: (parsed.params ?? {}) as ParamBag,
      objectives: (parsed.objectives ?? []) as ObjectiveSpec[],
      injections: parsed.injections as ScenarioSpec['injections'],
      generated: true,
      sourcePrompt: prompt,
    };
    const { fixed, issues } = validateScenario(draft);
    return {
      scenario: fixed,
      source: `${provider.id}:${res.model}`,
      issues,
      recognised: [`swiat: ${getWorld(fixed.worldId).name}`, `parametry: ${Object.keys(fixed.params).join(', ') || 'domyslne'}`],
    };
  } catch (err) {
    const local = generateLocal(prompt, worldHint);
    return {
      ...local,
      issues: [`Dostawca "${settings.providerId}" zawiodl (${(err as Error).message}) — uzyto parsera lokalnego.`, ...local.issues],
    };
  }
}

function parseJsonLoose(text: string): Record<string, unknown> | null {
  const asResponse = parseAiJson(text);
  if (asResponse) return asResponse as unknown as Record<string, unknown>;
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first < 0 || last <= first) return null;
  try {
    return JSON.parse(text.slice(first, last + 1));
  } catch {
    return null;
  }
}

/** Pomocnicze: opis mozliwosci biezacego swiata dla panelu generatora. */
export function describeCapabilities(engine: { world: WorldModule }): string {
  return worldCapabilitiesPrompt(engine.world);
}

/** Uzywane przez panel AI do pokazania, co generator widzi w biezacym stanie. */
export function debugContext(engine: Parameters<typeof buildContext>[0]): string {
  return contextToPrompt(buildContext(engine));
}
