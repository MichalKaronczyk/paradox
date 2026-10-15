/**
 * PARADOX — kontrakty danych rdzenia.
 *
 * Ten plik definiuje granice miedzy modulami. Zadna implementacja swiata,
 * zadna warstwa AI i zaden element interfejsu nie moze zalozyc nic ponad to,
 * co jest tutaj zadeklarowane. Dzieki temu dodanie nowej dziedziny nauki
 * sprowadza sie do dostarczenia obiektu `WorldModule`.
 */

/** Numeryczny stan symulacji. Zawsze serializowalny do JSON. */
export interface SimState {
  /** Czas symulacyjny w sekundach od startu scenariusza. */
  t: number;
  /** Zmienne stanu calkowane przez integrator (jednostki SI). */
  vars: Record<string, number>;
  /** Dyskretne przelaczniki / tryby pracy urzadzen. */
  modes: Record<string, number>;
  /** Licznik krokow — uzywany do determinizmu i debugowania. */
  step: number;
}

/** Wielkosci pochodne liczone ze stanu (nie sa calkowane). */
export type Observables = Record<string, number>;

export type ParamKind = 'number' | 'integer' | 'boolean' | 'enum';

/** Opis jednego parametru sterowalnego przez uzytkownika. */
export interface ParamSpec {
  key: string;
  label: string;
  kind: ParamKind;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string | number; label: string }[];
  group: string;
  help: string;
}

/** Opis wielkosci obserwowanej — uzywany przez wykresy, HUD i walidator AI. */
export interface MetricSpec {
  key: string;
  label: string;
  unit: string;
  /** Zakres bezpieczny (dla paskow i oceny stanu). */
  safe?: [number, number];
  /** Zakres osi wykresu, jesli chcemy go ustalic na sztywno. */
  domain?: [number, number];
  precision?: number;
  group: string;
  description: string;
}

/** Akcja, ktora uzytkownik (lub zwalidowany eksperyment AI) moze wykonac. */
export interface ActionSpec {
  id: string;
  label: string;
  description: string;
  /** Argumenty akcji; puste = akcja bezargumentowa. */
  args?: ParamSpec[];
  group: string;
}

export interface ActionInvocation {
  id: string;
  args?: Record<string, number | boolean | string>;
}

export type EventSeverity = 'info' | 'warning' | 'critical';

/** Zdarzenie wykryte przez silnik na podstawie liczb, nie przez AI. */
export interface SimEvent {
  t: number;
  code: string;
  severity: EventSeverity;
  message: string;
  /** Wartosci, ktore wywolaly zdarzenie — baza dla wyjasnien AI. */
  data: Record<string, number>;
}

/** Regula detekcji zdarzen; ewaluowana na kazdej ramce. */
export interface EventRule {
  code: string;
  severity: EventSeverity;
  /** Zwraca komunikat gdy warunek spelniony, inaczej null. */
  test: (o: Observables, s: SimState) => string | null;
  data?: (o: Observables, s: SimState) => Record<string, number>;
}

/**
 * Os bledu poznawczego (Misconception Mirror).
 * `patch` modyfikuje parametry tak, aby silnik liczyl wedlug blednego modelu.
 * Rownania pozostaja te same — zmienia sie zestaw praw fizyki wlaczonych w modelu.
 */
export interface MisconceptionAxis {
  id: string;
  label: string;
  /** Zdanie w pierwszej osobie, tak jak mysli uczen. */
  claim: string;
  /** Co naprawde mowi fizyka. */
  reality: string;
  /** Metryka, na ktorej roznica bedzie najlepiej widoczna. */
  focusMetric: string;
  patch: (flags: Record<string, boolean>) => Record<string, boolean>;
}

/** Gotowy scenariusz startowy swiata. */
export interface ScenarioSpec {
  id: string;
  worldId: string;
  name: string;
  summary: string;
  /** Nadpisania parametrow domyslnych. */
  params: Record<string, number | boolean | string>;
  /** Cele misji oceniane liczbowo. */
  objectives: ObjectiveSpec[];
  /** Zaplanowane zaklocenia (np. burza pylowa o 3. solu). */
  injections?: InjectionSpec[];
  /** Czy scenariusz pochodzi z generatora swiatow. */
  generated?: boolean;
  /** Dla scenariuszy generowanych — zrodlowy tekst uzytkownika. */
  sourcePrompt?: string;
}

export interface ObjectiveSpec {
  id: string;
  label: string;
  metric: string;
  comparator: '>=' | '<=' | 'between';
  value: number;
  value2?: number;
  /** Przez ile sekund warunek musi byc spelniony (0 = chwilowo). */
  holdFor?: number;
}

export interface InjectionSpec {
  /** Czas w sekundach od startu. */
  t: number;
  action: ActionInvocation;
  label: string;
}

/**
 * Modul swiata — jedyny kontrakt, ktory trzeba spelnic,
 * aby dolozyc nowa dziedzine nauki do PARADOX.
 */
export interface WorldModule {
  id: string;
  name: string;
  discipline: string;
  summary: string;
  /** Zalecany krok calkowania [s]. */
  dt: number;
  /** Ile sekund symulacji przypada na 1 sekunde czasu rzeczywistego przy 1x. */
  realtimeScale: number;
  params: ParamSpec[];
  defaultParams: Record<string, number | boolean | string>;
  metrics: MetricSpec[];
  actions: ActionSpec[];
  events: EventRule[];
  misconceptions: MisconceptionAxis[];
  scenarios: ScenarioSpec[];
  /** Metryki pokazywane domyslnie na wykresie. */
  defaultChartMetrics: string[];
  /** Domyslne okno porownania w Misconception Mirror [s]. */
  defaultMirrorDuration: number;

  init(params: ParamBag): SimState;
  /** Czysta funkcja: ten sam stan + te same parametry => ten sam wynik. */
  step(state: SimState, params: ParamBag, dt: number): SimState;
  observe(state: SimState, params: ParamBag): Observables;
  applyAction(
    state: SimState,
    params: ParamBag,
    action: ActionInvocation
  ): { state: SimState; params: ParamBag; message: string };
  /** Krotki, czytelny opis stanu dla warstwy AI (bez liczb zmyslanych). */
  describe(state: SimState, params: ParamBag, o: Observables): string;

  /**
   * Przeliczenie wielkosci algebraicznych po zmianie parametrow.
   *
   * Czesc swiatow trzyma w stanie wielkosci, ktore nie sa niezalezne —
   * wynikaja z biezacych parametrow (np. prad kondensatora zalezy od
   * pojemnosci, a napiecie na cewce od indukcyjnosci). Po zmianie
   * parametru takie wielkosci trzeba wyznaczyc na nowo, zachowujac
   * jedynie zmienne ciagle. Swiaty, w ktorych caly stan jest calkowany,
   * moga pominac te metode.
   */
  rebase?(state: SimState, params: ParamBag): SimState;
}

export type ParamValue = number | boolean | string;
export type ParamBag = Record<string, ParamValue>;

/** Jedna ramka historii. */
export interface Frame {
  index: number;
  t: number;
  state: SimState;
  observables: Observables;
  events: SimEvent[];
}

/** Galaz czasu — alternatywny przebieg rzeczywistosci. */
export interface Branch {
  id: string;
  name: string;
  parentId: string | null;
  /** Indeks ramki w galezi nadrzednej, z ktorej nastapilo rozgalezienie. */
  forkFrame: number;
  createdAt: number;
  color: string;
  frames: Frame[];
  /** Parametry obowiazujace w tej galezi (moga sie rozjechac po akcjach). */
  params: ParamBag;
  /** Dziennik akcji uzytkownika w tej galezi. */
  log: LogEntry[];
}

export interface LogEntry {
  t: number;
  kind: 'action' | 'event' | 'system' | 'ai';
  text: string;
}

export interface ExperimentFile {
  format: 'paradox-experiment';
  version: 1;
  id: string;
  name: string;
  worldId: string;
  scenarioId: string;
  createdAt: string;
  updatedAt: string;
  notes: string;
  activeBranchId: string;
  branches: Branch[];
  /** Scenariusze wygenerowane, zeby plik byl samowystarczalny. */
  customScenarios: ScenarioSpec[];
  conversation: ChatTurn[];
}

export interface ChatTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
  at: string;
  /** Zrodlo odpowiedzi: nazwa dostawcy lub 'local'. */
  source?: string;
  /** Wynik walidacji odpowiedzi AI. */
  validation?: ValidationReport;
  experiments?: ValidatedExperiment[];
}

export interface ValidationReport {
  ok: boolean;
  checked: number;
  corrections: {
    metric: string;
    claimed: number;
    actual: number;
    unit: string;
  }[];
  rejected: string[];
}

export interface ValidatedExperiment {
  title: string;
  rationale: string;
  actions: ActionInvocation[];
  paramChanges: { key: string; value: ParamValue }[];
  valid: boolean;
  reason?: string;
}
