/**
 * Swiat 2 — Laboratorium obwodow elektrycznych.
 *
 * Kazda wartosc prezentowana uzytkownikowi pochodzi z rozwiazania ukladu
 * rownan Kirchhoffa metoda MNA (plik `mna.ts`). Topologia obwodu jest
 * wybierana z zatwierdzonej biblioteki (`topologies.ts`), a wartosci
 * elementow sa parametrami sterowalnymi w czasie rzeczywistym.
 */

import { clamp } from '@core/numeric';
import { cloneState } from '@core/timeline';
import type {
  ActionInvocation,
  ActionSpec,
  EventRule,
  MetricSpec,
  MisconceptionAxis,
  Observables,
  ParamBag,
  ParamSpec,
  ScenarioSpec,
  SimState,
  WorldModule,
} from '@core/types';
import { instantaneousSolve, solveStep, type ReactiveState, type SolveResult } from './mna';
import { TOPOLOGIES, buildNetlist, getTopology, readCircuitParams } from './topologies';

const RV = 'rv:';
const RI = 'ri:';
const EN = 'en:';

const TRACKED = ['V1', 'V2', 'R1', 'R2', 'R3', 'C1', 'L1', 'LAMP1', 'LAMP2', 'SW1', 'D1', 'D2', 'D3', 'D4'];

const params: ParamSpec[] = [
  {
    key: 'topology',
    label: 'Uklad',
    kind: 'enum',
    options: TOPOLOGIES.map((t) => ({ value: t.id, label: t.name })),
    group: 'Uklad',
    help: 'Zatwierdzona topologia obwodu. Zmiana ukladu resetuje stany elementow reaktancyjnych.',
  },
  {
    key: 'vSource',
    label: 'Napiecie zrodla',
    kind: 'number',
    unit: 'V',
    min: -60,
    max: 60,
    step: 0.1,
    group: 'Zrodlo',
    help: 'Dla przebiegow zmiennych jest to amplituda.',
  },
  {
    key: 'vSource2',
    label: 'Napiecie zrodla 2',
    kind: 'number',
    unit: 'V',
    min: -60,
    max: 60,
    step: 0.1,
    group: 'Zrodlo',
    help: 'Uzywane wylacznie w ukladzie dwuoczkowym.',
  },
  {
    key: 'waveform',
    label: 'Przebieg',
    kind: 'enum',
    options: [
      { value: 'dc', label: 'Stale (DC)' },
      { value: 'sine', label: 'Sinusoidalne' },
      { value: 'square', label: 'Prostokatne' },
      { value: 'triangle', label: 'Trojkatne' },
    ],
    group: 'Zrodlo',
    help: 'Ksztalt napiecia zrodla w funkcji czasu.',
  },
  {
    key: 'frequency',
    label: 'Czestotliwosc',
    kind: 'number',
    unit: 'Hz',
    min: 0.1,
    max: 2000,
    step: 0.1,
    group: 'Zrodlo',
    help: 'Dla przebiegow zmiennych. Przy f = f0 obwod RLC wchodzi w rezonans.',
  },
  {
    key: 'rSource',
    label: 'Rezystancja wewnetrzna',
    kind: 'number',
    unit: 'Ohm',
    min: 0,
    max: 100,
    step: 0.1,
    group: 'Zrodlo',
    help: 'Realne zrodlo ma niezerowa rezystancje wewnetrzna — dlatego napiecie na zaciskach spada pod obciazeniem.',
  },
  { key: 'r1', label: 'R1', kind: 'number', unit: 'Ohm', min: 0.1, max: 100000, step: 1, group: 'Elementy', help: 'Rezystancja pierwszego rezystora.' },
  { key: 'r2', label: 'R2', kind: 'number', unit: 'Ohm', min: 0.1, max: 100000, step: 1, group: 'Elementy', help: 'Rezystancja drugiego rezystora.' },
  { key: 'r3', label: 'R3', kind: 'number', unit: 'Ohm', min: 0.1, max: 100000, step: 1, group: 'Elementy', help: 'Rezystancja trzeciego rezystora (uklad dwuoczkowy).' },
  { key: 'c1uF', label: 'C1', kind: 'number', unit: 'uF', min: 0.001, max: 10000, step: 1, group: 'Elementy', help: 'Pojemnosc kondensatora. Stala czasowa tau = R*C.' },
  { key: 'l1mH', label: 'L1', kind: 'number', unit: 'mH', min: 0.001, max: 10000, step: 1, group: 'Elementy', help: 'Indukcyjnosc cewki. Stala czasowa tau = L/R.' },
  { key: 'switchClosed', label: 'Lacznik zwarty', kind: 'boolean', group: 'Elementy', help: 'Rozwarty lacznik ma rezystancje 100 MOhm, zwarty 10 mOhm.' },
  { key: 'lampResistance', label: 'Rezystancja zarowki', kind: 'number', unit: 'Ohm', min: 0.1, max: 10000, step: 0.5, group: 'Elementy', help: 'Model zarowki jako rezystora o stalej rezystancji.' },
  { key: 'lampNominalW', label: 'Moc nominalna zarowki', kind: 'number', unit: 'W', min: 0.01, max: 500, step: 0.1, group: 'Elementy', help: 'Przy tej mocy jasnosc wynosi 100 %.' },
  { key: 'resistorRatedW', label: 'Moc dopuszczalna rezystorow', kind: 'number', unit: 'W', min: 0.01, max: 100, step: 0.05, group: 'Limity', help: 'Przekroczenie oznacza przegrzanie elementu.' },
  { key: 'capRatedV', label: 'Napiecie dopuszczalne C1', kind: 'number', unit: 'V', min: 1, max: 500, step: 1, group: 'Limity', help: 'Przekroczenie oznacza przebicie dielektryka.' },
  { key: 'fuseCurrentA', label: 'Prad zadzialania bezpiecznika', kind: 'number', unit: 'A', min: 0.01, max: 50, step: 0.01, group: 'Limity', help: 'Granica pradu zrodla uznawana za awarie.' },
];

const defaultParams: ParamBag = {
  topology: 'divider',
  vSource: 12,
  vSource2: 6,
  waveform: 'dc',
  frequency: 50,
  rSource: 0.5,
  r1: 1000,
  r2: 2200,
  r3: 470,
  c1uF: 100,
  l1mH: 1000,
  switchClosed: true,
  lampResistance: 24,
  lampNominalW: 6,
  resistorRatedW: 0.5,
  capRatedV: 25,
  fuseCurrentA: 2,
};

function m(key: string, label: string, unit: string, group: string, description: string, precision = 4, extra: Partial<MetricSpec> = {}): MetricSpec {
  return { key, label, unit, group, description, precision, ...extra };
}

const metrics: MetricSpec[] = [
  m('tms', 'Czas', 'ms', 'Czas', 'Czas symulacji w milisekundach od zamkniecia obwodu.', 3),
  m('vSrc', 'Napiecie zrodla', 'V', 'Zrodlo', 'Napiecie na zaciskach zrodla — rozni sie od SEM o spadek na rezystancji wewnetrznej.', 4),
  m('iSrc', 'Prad zrodla', 'A', 'Zrodlo', 'Prad oddawany przez zrodlo do obwodu.', 5),
  m('pSrc', 'Moc zrodla', 'W', 'Zrodlo', 'Moc dostarczana do obwodu.', 4),
  m('eSrc', 'Energia zrodla', 'J', 'Zrodlo', 'Skumulowana energia oddana przez zrodlo.', 4),
  m('vOut', 'Napiecie wyjsciowe', 'V', 'Pomiary', 'Potencjal wezla pomiarowego wzgledem masy.', 4),
  m('vR1', 'Napiecie na R1', 'V', 'R1', 'Spadek napiecia na pierwszym rezystorze.', 4),
  m('iR1', 'Prad przez R1', 'A', 'R1', 'Prad plynacy przez pierwszy rezystor.', 5),
  m('pR1', 'Moc na R1', 'W', 'R1', 'Moc zamieniana na cieplo w R1.', 4),
  m('vR2', 'Napiecie na R2', 'V', 'R2', 'Spadek napiecia na drugim rezystorze.', 4),
  m('iR2', 'Prad przez R2', 'A', 'R2', 'Prad plynacy przez drugi rezystor.', 5),
  m('pR2', 'Moc na R2', 'W', 'R2', 'Moc zamieniana na cieplo w R2.', 4),
  m('vR3', 'Napiecie na R3', 'V', 'R3', 'Spadek napiecia na trzecim rezystorze.', 4),
  m('iR3', 'Prad przez R3', 'A', 'R3', 'Prad plynacy przez trzeci rezystor.', 5),
  m('pR3', 'Moc na R3', 'W', 'R3', 'Moc zamieniana na cieplo w R3.', 4),
  m('vC1', 'Napiecie na C1', 'V', 'Kondensator', 'Napiecie kondensatora — wielkosc ciagla, nie moze zmienic sie skokowo.', 4),
  m('iC1', 'Prad kondensatora', 'A', 'Kondensator', 'i = C * dv/dt. W stanie ustalonym dazy do zera.', 5),
  m('eC1', 'Energia w C1', 'J', 'Kondensator', 'E = 0,5 * C * U^2.', 6),
  m('vL1', 'Napiecie na L1', 'V', 'Cewka', 'u = L * di/dt. Przy skoku pradu pojawia sie przepiecie.', 4),
  m('iL1', 'Prad cewki', 'A', 'Cewka', 'Wielkosc ciagla — nie moze zmienic sie skokowo.', 5),
  m('eL1', 'Energia w L1', 'J', 'Cewka', 'E = 0,5 * L * I^2.', 6),
  m('lamp1', 'Jasnosc zarowki 1', '%', 'Zarowki', 'Stosunek mocy chwilowej do mocy nominalnej.', 1, { domain: [0, 150], safe: [0, 110] }),
  m('lamp2', 'Jasnosc zarowki 2', '%', 'Zarowki', 'Stosunek mocy chwilowej do mocy nominalnej.', 1, { domain: [0, 150], safe: [0, 110] }),
  m('pTotal', 'Moc tracona', 'W', 'Bilans', 'Suma mocy wydzielanej na wszystkich elementach pasywnych.', 4),
  m('eTotal', 'Energia rozproszona', 'J', 'Bilans', 'Skumulowana energia zamieniona na cieplo.', 4),
  m('powerError', 'Blad bilansu mocy', 'W', 'Bilans', 'Moc zrodel minus moc odbiornikow. Dla poprawnego modelu jest bliska zeru.', 8),
  m('rEq', 'Rezystancja zastepcza', 'Ohm', 'Bilans', 'Stosunek napiecia zrodla do jego pradu.', 2),
  m('tau', 'Stala czasowa', 'ms', 'Charakterystyka', 'tau = R*C dla obwodu RC, tau = L/R dla obwodu RL.', 4),
  m('fRes', 'Czestotliwosc charakterystyczna', 'Hz', 'Charakterystyka', 'f0 = 1/(2*pi*sqrt(L*C)) dla RLC, fg = 1/(2*pi*R*C) dla filtru RC.', 3),
  m('vPeak', 'Szczytowe napiecie wyjscia', 'V', 'Pomiary', 'Najwieksza zarejestrowana wartosc bezwzgledna napiecia wyjsciowego.', 4),
  m('iPeak', 'Szczytowy prad zrodla', 'A', 'Pomiary', 'Najwieksza zarejestrowana wartosc bezwzgledna pradu zrodla.', 5),
  m('iterations', 'Iteracje Newtona', '', 'Solver', 'Liczba iteracji potrzebnych do zbieznosci w ostatnim kroku.', 0),
  m('converged', 'Zbieznosc', '0/1', 'Solver', '1 oznacza, ze solver osiagnal zalozona tolerancje.', 0),
];

const actions: ActionSpec[] = [
  { id: 'toggle_switch', label: 'Przelacz lacznik', description: 'Zwiera lub rozwiera obwod. To najprostszy sposob obserwacji stanu nieustalonego.', group: 'Obsluga' },
  { id: 'discharge_capacitor', label: 'Rozladuj kondensator', description: 'Zeruje napiecie na C1 bez zmiany pozostalego stanu obwodu.', group: 'Obsluga' },
  { id: 'reset_transients', label: 'Wyzeruj stany nieustalone', description: 'Zeruje napiecia kondensatorow i prady cewek — jak po calkowitym rozladowaniu ukladu.', group: 'Obsluga' },
  {
    id: 'set_source',
    label: 'Ustaw napiecie zrodla',
    description: 'Skokowa zmiana napiecia zasilania.',
    args: [{ key: 'volts', label: 'Napiecie', kind: 'number', unit: 'V', min: -60, max: 60, step: 0.1, group: 'Zrodlo', help: 'Nowa wartosc SEM zrodla.' }],
    group: 'Zrodlo',
  },
  {
    id: 'swap_resistor',
    label: 'Wymien rezystor',
    description: 'Podmienia wartosc wybranego rezystora — podstawowy eksperyment porownawczy.',
    args: [
      { key: 'which', label: 'Rezystor', kind: 'enum', options: [{ value: 1, label: 'R1' }, { value: 2, label: 'R2' }, { value: 3, label: 'R3' }], group: 'Elementy', help: 'Numer rezystora.' },
      { key: 'ohms', label: 'Nowa wartosc', kind: 'number', unit: 'Ohm', min: 0.1, max: 100000, step: 1, group: 'Elementy', help: 'Nowa rezystancja.' },
    ],
    group: 'Elementy',
  },
  { id: 'short_r1', label: 'Zewrzyj R1', description: 'Zastepuje R1 przewodem o rezystancji 10 mOhm — typowa awaria i typowy blad montazowy.', group: 'Awarie' },
];

const events: EventRule[] = [
  {
    code: 'overcurrent',
    severity: 'critical',
    test: (o, s) => {
      const limit = typeof s.modes.fuse === 'number' ? s.modes.fuse : 0;
      return limit > 0 && Math.abs(o.iSrc) > limit
        ? `Przekroczony prad dopuszczalny: ${Math.abs(o.iSrc).toFixed(3)} A przy granicy ${limit.toFixed(2)} A.`
        : null;
    },
    data: (o) => ({ iSrc: o.iSrc, rEq: o.rEq }),
  },
  {
    code: 'resistor_overload',
    severity: 'warning',
    test: (o, s) => {
      const rated = typeof s.modes.rated === 'number' ? s.modes.rated : 0;
      const worst = Math.max(o.pR1, o.pR2, o.pR3);
      return rated > 0 && worst > rated
        ? `Przeciazenie rezystora: ${worst.toFixed(3)} W przy mocy dopuszczalnej ${rated.toFixed(2)} W.`
        : null;
    },
    data: (o) => ({ pR1: o.pR1, pR2: o.pR2, pR3: o.pR3 }),
  },
  {
    code: 'cap_overvoltage',
    severity: 'critical',
    test: (o, s) => {
      const rated = typeof s.modes.capRated === 'number' ? s.modes.capRated : 0;
      return rated > 0 && Math.abs(o.vC1) > rated
        ? `Przekroczone napiecie dopuszczalne kondensatora: ${Math.abs(o.vC1).toFixed(2)} V przy ${rated.toFixed(0)} V.`
        : null;
    },
    data: (o) => ({ vC1: o.vC1 }),
  },
  {
    code: 'lamp_overload',
    severity: 'warning',
    test: (o) => (Math.max(o.lamp1, o.lamp2) > 130 ? `Zarowka pracuje przy ${Math.max(o.lamp1, o.lamp2).toFixed(0)} % mocy nominalnej — grozi przepaleniem.` : null),
    data: (o) => ({ lamp1: o.lamp1, lamp2: o.lamp2 }),
  },
  {
    code: 'short_circuit',
    severity: 'critical',
    test: (o) => (o.rEq < 1 && Math.abs(o.iSrc) > 0.001 ? `Zwarcie: rezystancja zastepcza ${o.rEq.toFixed(3)} Ohm, prad ${Math.abs(o.iSrc).toFixed(2)} A.` : null),
    data: (o) => ({ rEq: o.rEq, iSrc: o.iSrc }),
  },
  {
    code: 'open_circuit',
    severity: 'info',
    test: (o) => (Math.abs(o.iSrc) < 1e-6 && Math.abs(o.vSrc) > 0.5 ? 'Obwod otwarty — prad praktycznie nie plynie mimo obecnosci napiecia.' : null),
    data: (o) => ({ iSrc: o.iSrc, vSrc: o.vSrc }),
  },
  {
    code: 'not_converged',
    severity: 'warning',
    test: (o) => (o.converged < 1 ? `Solver nie osiagnal tolerancji w ${o.iterations.toFixed(0)} iteracjach — wynik moze byc niedokladny.` : null),
    data: (o) => ({ iterations: o.iterations }),
  },
  {
    code: 'steady_state',
    severity: 'info',
    test: (o) =>
      Math.abs(o.iC1) < 1e-7 && Math.abs(o.vC1) > 0.01
        ? `Stan ustalony: prad kondensatora ponizej 0,1 uA, napiecie ${o.vC1.toFixed(3)} V.`
        : null,
    data: (o) => ({ vC1: o.vC1, iC1: o.iC1 }),
  },
];

const misconceptions: MisconceptionAxis[] = [
  {
    id: 'current-consumed',
    label: 'Prad zuzywa sie w obwodzie',
    claim: 'Za kazdym odbiornikiem plynie mniej pradu, bo czesc pradu zostaje w elemencie.',
    reality: 'I prawo Kirchhoffa: w galezi szeregowej prad jest wszedzie taki sam. Zuzywana jest energia, nie ladunek.',
    focusMetric: 'iR2',
    patch: (f) => ({ ...f, current_consumed: true }),
  },
  {
    id: 'voltage-splits-equally',
    label: 'Napiecie dzieli sie po rowno',
    claim: 'Jesli w szeregu sa dwa elementy, kazdy dostaje polowe napiecia — niezaleznie od rezystancji.',
    reality: 'Spadek napiecia jest proporcjonalny do rezystancji: U_i = I * R_i. Rowny podzial zachodzi tylko dla rownych rezystancji.',
    focusMetric: 'vR2',
    patch: (f) => ({ ...f, voltage_splits_equally: true }),
  },
  {
    id: 'capacitor-instant',
    label: 'Kondensator laduje sie natychmiast',
    claim: 'Po zamknieciu obwodu kondensator od razu ma napiecie zrodla.',
    reality: 'Napiecie narasta wykladniczo: u(t) = U*(1 - e^(-t/RC)). Po jednej stalej czasowej to dopiero 63 % wartosci koncowej. Model hipotezy pomija ograniczenie pradu ladowania przez rezystancje szeregowa, przez co stala czasowa jest dwiescie razy krotsza.',
    focusMetric: 'vC1',
    patch: (f) => ({ ...f, capacitor_instant: true }),
  },
  {
    id: 'battery-constant-current',
    label: 'Bateria daje staly prad',
    claim: 'Zrodlo zawsze oddaje tyle samo pradu, niezaleznie od tego, co do niego podlaczymy.',
    reality: 'Zrodlo napieciowe utrzymuje napiecie; prad wynika z prawa Ohma dla calego obwodu i zmienia sie wraz z obciazeniem.',
    focusMetric: 'vSrc',
    patch: (f) => ({ ...f, battery_constant_current: true }),
  },
  {
    id: 'inductor-is-wire',
    label: 'Cewka to zwykly drut',
    claim: 'Cewka to kawalek nawinietego przewodu, wiec w obwodzie nic nie zmienia.',
    reality: 'Cewka przeciwstawia sie zmianom pradu: u = L*di/dt. Prad narasta ze stala czasowa L/R, a przy przerwaniu obwodu powstaje przepiecie.',
    focusMetric: 'iL1',
    patch: (f) => ({ ...f, inductor_is_wire: true }),
  },
  {
    id: 'parallel-adds-resistance',
    label: 'Kazdy dodatkowy odbiornik zwieksza opor',
    claim: 'Druga zarowka dolozona do obwodu zwieksza opor, wiec prad zrodla zmaleje, a obie beda swiecic slabiej.',
    reality: 'Polaczenie rownolegle zmniejsza rezystancje zastepcza, wiec prad zrodla rosnie. Jasnosc spada tylko przez spadek na rezystancji wewnetrznej.',
    focusMetric: 'iSrc',
    patch: (f) => ({ ...f, parallel_adds_resistance: true }),
  },
];

const scenarios: ScenarioSpec[] = [
  {
    id: 'circ-divider',
    worldId: 'circuits',
    name: 'Dzielnik napiecia',
    summary: 'Zmierz, jak napiecie rozklada sie na dwoch rezystorach i sprawdz, kiedy podzial jest rowny.',
    params: { topology: 'divider', vSource: 12, r1: 1000, r2: 2200, waveform: 'dc' },
    objectives: [
      { id: 'vout', label: 'Napiecie wyjsciowe w przedziale 7,9-8,3 V', metric: 'vOut', comparator: 'between', value: 7.9, value2: 8.3 },
      { id: 'power', label: 'Moc na R1 ponizej 0,5 W', metric: 'pR1', comparator: '<=', value: 0.5 },
    ],
  },
  {
    id: 'circ-rc',
    worldId: 'circuits',
    name: 'Ladowanie kondensatora',
    summary:
      'Obwod RC ze stala czasowa 100 ms. Zaobserwuj, po jakim czasie napiecie osiaga 63 %, a po jakim 99 % wartosci koncowej.',
    params: { topology: 'rc', vSource: 10, r1: 1000, c1uF: 100, switchClosed: true, capRatedV: 25 },
    objectives: [
      { id: 'charge', label: 'Napiecie na C1 powyzej 9,9 V', metric: 'vC1', comparator: '>=', value: 9.9 },
      { id: 'steady', label: 'Energia zgromadzona w C1 powyzej 4,9 mJ', metric: 'eC1', comparator: '>=', value: 0.0049 },
    ],
  },
  {
    id: 'circ-rlc',
    worldId: 'circuits',
    name: 'Obwod drgajacy RLC',
    summary:
      'Szeregowy RLC o czestotliwosci wlasnej okolo 15,9 Hz. Dobierz rezystancje tak, aby uzyskac tlumienie krytyczne.',
    params: { topology: 'rlc', vSource: 10, r1: 20, l1mH: 1000, c1uF: 100, switchClosed: true, capRatedV: 50 },
    objectives: [
      { id: 'osc', label: 'Napiecie na C1 przekracza 15 V (przeregulowanie)', metric: 'vC1', comparator: '>=', value: 15 },
      { id: 'energy', label: 'Energia zgromadzona w C1 powyzej 10 mJ', metric: 'eC1', comparator: '>=', value: 0.01 },
    ],
  },
  {
    id: 'circ-lamps',
    worldId: 'circuits',
    name: 'Dwie zarowki',
    summary:
      'Czy po dolaczeniu drugiej zarowki rownolegle pierwsza przygasnie? Zmierz prad zrodla i jasnosc obu zarowek.',
    params: { topology: 'lamps-parallel', vSource: 12, rSource: 1.2, lampResistance: 24, lampNominalW: 6, fuseCurrentA: 3 },
    objectives: [
      { id: 'bright', label: 'Obie zarowki swieca powyzej 70 %', metric: 'lamp1', comparator: '>=', value: 70 },
      { id: 'fuse', label: 'Prad zrodla ponizej 3 A', metric: 'iSrc', comparator: '<=', value: 3 },
    ],
  },
  {
    id: 'circ-rectifier',
    worldId: 'circuits',
    name: 'Prostownik mostkowy',
    summary:
      'Zamien napiecie przemienne 12 V / 50 Hz na stale. Dobierz pojemnosc filtru tak, aby tetnienia byly mniejsze niz 1 V.',
    params: { topology: 'rectifier', vSource: 12, frequency: 50, waveform: 'sine', r1: 470, c1uF: 470, capRatedV: 50 },
    objectives: [
      { id: 'dc', label: 'Napiecie wyjsciowe powyzej 9 V', metric: 'vOut', comparator: '>=', value: 9 },
      { id: 'load', label: 'Moc obciazenia powyzej 0,15 W', metric: 'pR1', comparator: '>=', value: 0.15 },
    ],
  },
  {
    id: 'circ-kirchhoff',
    worldId: 'circuits',
    name: 'Dwa oczka Kirchhoffa',
    summary:
      'Dwa zrodla pracujace na wspolny rezystor. Sprawdz, ze suma pradow doplywajacych do wezla jest rowna zeru.',
    params: { topology: 'two-loop', vSource: 12, vSource2: 6, r1: 100, r2: 220, r3: 150 },
    objectives: [
      { id: 'kcl', label: 'Blad bilansu mocy ponizej 1 mW', metric: 'powerError', comparator: '<=', value: 0.001 },
      { id: 'mid', label: 'Potencjal wezla srodkowego powyzej 5 V', metric: 'vOut', comparator: '>=', value: 5 },
    ],
  },
];

// --- Pomost miedzy SimState a stanem solvera ---

function stateToReactive(s: SimState): ReactiveState {
  const v: Record<string, number> = {};
  const i: Record<string, number> = {};
  for (const [k, val] of Object.entries(s.vars)) {
    if (k.startsWith(RV)) v[k.slice(RV.length)] = val;
    else if (k.startsWith(RI)) i[k.slice(RI.length)] = val;
  }
  return { v, i };
}

function writeReactive(vars: Record<string, number>, st: ReactiveState): void {
  for (const [k, val] of Object.entries(st.v)) vars[RV + k] = val;
  for (const [k, val] of Object.entries(st.i)) vars[RI + k] = val;
}

function dissipative(id: string): boolean {
  return id.startsWith('R') || id.startsWith('LAMP') || id.startsWith('SW') || id.startsWith('D');
}

function accumulateEnergy(
  vars: Record<string, number>,
  res: SolveResult,
  dt: number
): void {
  let total = 0;
  for (const [id, p] of Object.entries(res.powers)) {
    if (dissipative(id)) {
      const key = EN + id;
      vars[key] = (vars[key] ?? 0) + p * dt;
      total += p * dt;
    }
  }
  vars[EN + 'total'] = (vars[EN + 'total'] ?? 0) + total;
  const srcP = (res.powers.V1 ?? 0) + (res.powers.V2 ?? 0);
  vars[EN + 'src'] = (vars[EN + 'src'] ?? 0) + srcP * dt;
}

function init(paramBag: ParamBag): SimState {
  const { net, p } = buildNetlist(paramBag);
  const { result, next } = instantaneousSolve(net, 0, { v: {}, i: {} });
  const vars: Record<string, number> = {};
  writeReactive(vars, next);
  vars[EN + 'total'] = 0;
  vars[EN + 'src'] = 0;
  vars['peak:v'] = Math.abs(result.nodes[getTopology(p.topology).outputNode] ?? 0);
  vars['peak:i'] = Math.abs(result.currents.V1 ?? 0);
  vars.iterations = result.iterations;
  vars.converged = result.converged ? 1 : 0;
  return {
    t: 0,
    step: 0,
    vars,
    modes: { fuse: p.fuseCurrentA, rated: p.resistorRatedW, capRated: p.capRatedV },
  };
}

function step(s: SimState, paramBag: ParamBag, dt: number): SimState {
  const { net, spec, p } = buildNetlist(paramBag);
  const prev = stateToReactive(s);
  const t = s.t + dt;
  const { result, next } = solveStep(net, t, prev, { h: dt });
  const vars: Record<string, number> = { ...s.vars };
  // Stare wpisy elementow, ktorych juz nie ma (po zmianie topologii), sa usuwane.
  for (const k of Object.keys(vars)) {
    if (k.startsWith(RV) || k.startsWith(RI)) delete vars[k];
  }
  writeReactive(vars, next);
  accumulateEnergy(vars, result, dt);
  const vOut = result.nodes[spec.outputNode] ?? 0;
  vars['peak:v'] = Math.max(vars['peak:v'] ?? 0, Math.abs(vOut));
  vars['peak:i'] = Math.max(vars['peak:i'] ?? 0, Math.abs(result.currents.V1 ?? 0));
  vars.iterations = result.iterations;
  vars.converged = result.converged ? 1 : 0;
  return {
    t,
    step: s.step + 1,
    vars,
    modes: { fuse: p.fuseCurrentA, rated: p.resistorRatedW, capRated: p.capRatedV },
  };
}

/**
 * Przeliczenie wielkosci algebraicznych po zmianie parametrow.
 *
 * W obwodzie niezalezne sa tylko napiecia kondensatorow i prady cewek —
 * to wielkosci ciagle, ktore nie moga zmienic sie skokowo. Wszystko inne
 * (potencjaly wezlow, prady galezi, napiecia na cewkach) wynika z biezacej
 * topologii i wartosci elementow. Po zmianie np. indukcyjnosci stare
 * wartosci w modelach towarzyszacych byly obliczone dla innego elementu
 * i prowadzilyby do bezsensownych wynikow — dlatego wyznaczamy je od nowa.
 */
function rebase(s: SimState, paramBag: ParamBag): SimState {
  const { net, p } = buildNetlist(paramBag);
  const prev = stateToReactive(s);
  const held: ReactiveState = { v: {}, i: {} };
  for (const c of net.components) {
    if (c.kind === 'C' && `${c.id}` in prev.v) held.v[c.id] = prev.v[c.id];
    if (c.kind === 'L' && `${c.id}` in prev.i) held.i[c.id] = prev.i[c.id];
  }
  const { result, next } = instantaneousSolve(net, s.t, held);
  const vars: Record<string, number> = { ...s.vars };
  for (const k of Object.keys(vars)) {
    if (k.startsWith(RV) || k.startsWith(RI)) delete vars[k];
  }
  writeReactive(vars, next);
  vars.iterations = result.iterations;
  vars.converged = result.converged ? 1 : 0;
  return {
    t: s.t,
    step: s.step,
    vars,
    modes: { fuse: p.fuseCurrentA, rated: p.resistorRatedW, capRated: p.capRatedV },
  };
}

function observe(s: SimState, paramBag: ParamBag): Observables {
  const p = readCircuitParams(paramBag);
  const spec = getTopology(p.topology);
  const v = (id: string) => s.vars[RV + id] ?? 0;
  const i = (id: string) => s.vars[RI + id] ?? 0;
  const pw = (id: string) => v(id) * i(id);

  const present = new Set(spec.elements);
  const has = (id: string) => present.has(id);

  const vSrc = has('V1') ? v('V1') : 0;
  const iSrc = has('V1') ? i('V1') : 0;
  const cFarad = p.c1uF * 1e-6;
  const lHenry = p.l1mH * 1e-3;

  let pTotal = 0;
  for (const id of TRACKED) {
    if (dissipative(id) && has(id)) pTotal += Math.abs(pw(id));
  }
  // Zrodla: moc oddawana do obwodu.
  const pSources = (has('V1') ? pw('V1') : 0) + (has('V2') ? pw('V2') : 0);
  // Moc magazynowana w elementach reaktancyjnych.
  const pStored = (has('C1') ? v('C1') * i('C1') : 0) + (has('L1') ? v('L1') * i('L1') : 0);

  const vC1 = has('C1') ? v('C1') : 0;
  const iL1 = has('L1') ? i('L1') : 0;

  let tau = 0;
  if (p.topology === 'rc' || p.topology === 'highpass') tau = p.r1 * cFarad * 1000;
  else if (p.topology === 'rl') tau = (lHenry / p.r1) * 1000;

  let fRes = 0;
  if (p.topology === 'rlc') fRes = 1 / (2 * Math.PI * Math.sqrt(Math.max(1e-18, lHenry * cFarad)));
  else if (p.topology === 'highpass' || p.topology === 'rc') fRes = 1 / (2 * Math.PI * Math.max(1e-18, p.r1 * cFarad));

  const rEq = Math.abs(iSrc) > 1e-12 ? Math.abs(vSrc / iSrc) : 1e9;

  return {
    tms: s.t * 1000,
    vSrc,
    iSrc,
    pSrc: pw('V1'),
    eSrc: s.vars[EN + 'src'] ?? 0,
    vOut: s.vars[`${RV}node:${spec.outputNode}`] ?? 0,
    vR1: has('R1') ? v('R1') : 0,
    iR1: has('R1') ? i('R1') : 0,
    pR1: has('R1') ? Math.abs(pw('R1')) : 0,
    vR2: has('R2') ? v('R2') : 0,
    iR2: has('R2') ? i('R2') : 0,
    pR2: has('R2') ? Math.abs(pw('R2')) : 0,
    vR3: has('R3') ? v('R3') : 0,
    iR3: has('R3') ? i('R3') : 0,
    pR3: has('R3') ? Math.abs(pw('R3')) : 0,
    vC1,
    iC1: has('C1') ? i('C1') : 0,
    eC1: 0.5 * cFarad * vC1 * vC1,
    vL1: has('L1') ? v('L1') : 0,
    iL1,
    eL1: 0.5 * lHenry * iL1 * iL1,
    lamp1: has('LAMP1') ? (Math.abs(pw('LAMP1')) / p.lampNominalW) * 100 : 0,
    lamp2: has('LAMP2') ? (Math.abs(pw('LAMP2')) / p.lampNominalW) * 100 : 0,
    pTotal,
    eTotal: s.vars[EN + 'total'] ?? 0,
    powerError: pSources - pTotal - pStored,
    rEq,
    tau,
    fRes,
    vPeak: s.vars['peak:v'] ?? 0,
    iPeak: s.vars['peak:i'] ?? 0,
    iterations: s.vars.iterations ?? 0,
    converged: s.vars.converged ?? 1,
  };
}

function applyAction(
  state: SimState,
  paramBag: ParamBag,
  action: ActionInvocation
): { state: SimState; params: ParamBag; message: string } {
  const s = cloneState(state);
  const params: ParamBag = { ...paramBag };
  const a = action.args ?? {};
  const n = (k: string, d: number) => {
    const v = a[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : d;
  };
  let message = '';

  switch (action.id) {
    case 'toggle_switch': {
      const closed = params.switchClosed !== false;
      params.switchClosed = !closed;
      message = `Lacznik ${!closed ? 'zwarty' : 'rozwarty'}.`;
      break;
    }
    case 'discharge_capacitor': {
      const before = s.vars[RV + 'C1'] ?? 0;
      s.vars[RV + 'C1'] = 0;
      s.vars[RI + 'C1'] = 0;
      message = `Kondensator rozladowany: ${before.toFixed(3)} V -> 0 V.`;
      break;
    }
    case 'reset_transients': {
      for (const id of ['C1', 'L1']) {
        s.vars[RV + id] = 0;
        s.vars[RI + id] = 0;
      }
      message = 'Wyzerowano napiecia kondensatorow i prady cewek.';
      break;
    }
    case 'set_source': {
      const volts = clamp(n('volts', 12), -60, 60);
      const before = typeof params.vSource === 'number' ? params.vSource : 0;
      params.vSource = volts;
      message = `Napiecie zrodla ${before.toFixed(2)} V -> ${volts.toFixed(2)} V.`;
      break;
    }
    case 'swap_resistor': {
      const which = Math.round(n('which', 1));
      const ohms = clamp(n('ohms', 1000), 0.1, 100000);
      const key = which === 3 ? 'r3' : which === 2 ? 'r2' : 'r1';
      const before = typeof params[key] === 'number' ? (params[key] as number) : 0;
      params[key] = ohms;
      message = `R${which}: ${before.toFixed(1)} Ohm -> ${ohms.toFixed(1)} Ohm.`;
      break;
    }
    case 'short_r1': {
      const before = typeof params.r1 === 'number' ? params.r1 : 0;
      params.r1 = 0.01;
      message = `R1 zwarty: ${before.toFixed(1)} Ohm -> 0,01 Ohm. Spodziewaj sie gwaltownego wzrostu pradu.`;
      break;
    }
    default:
      message = `Nieznana akcja: ${action.id}`;
  }
  return { state: s, params, message };
}

function describe(_state: SimState, paramBag: ParamBag, o: Observables): string {
  const p = readCircuitParams(paramBag);
  const spec = getTopology(p.topology);
  const lines = [
    `Uklad: ${spec.name} (${spec.id}), t = ${o.tms.toFixed(2)} ms.`,
    `Zrodlo: ${p.waveform === 'dc' ? 'DC' : `${p.waveform} ${p.frequency} Hz`}, SEM ${p.vSource} V, Rw = ${p.rSource} Ohm. Na zaciskach ${o.vSrc.toFixed(3)} V, prad ${o.iSrc.toFixed(5)} A.`,
    `Elementy: ${spec.elements.join(', ')}. R1 = ${p.r1} Ohm, R2 = ${p.r2} Ohm, R3 = ${p.r3} Ohm, C1 = ${p.c1uF} uF, L1 = ${p.l1mH} mH, lacznik ${p.switchClosed ? 'zwarty' : 'rozwarty'}.`,
    `Pomiary: vOut = ${o.vOut.toFixed(4)} V, vR1 = ${o.vR1.toFixed(4)} V, iR1 = ${o.iR1.toFixed(5)} A, vC1 = ${o.vC1.toFixed(4)} V, iL1 = ${o.iL1.toFixed(5)} A.`,
    `Bilans: moc tracona ${o.pTotal.toFixed(4)} W, rezystancja zastepcza ${o.rEq.toFixed(2)} Ohm, blad bilansu ${o.powerError.toExponential(2)} W.`,
    o.tau > 0 ? `Stala czasowa ukladu: ${o.tau.toFixed(3)} ms.` : `Czestotliwosc charakterystyczna: ${o.fRes.toFixed(2)} Hz.`,
  ];
  return lines.join('\n');
}

export const circuitsWorld: WorldModule = {
  id: 'circuits',
  name: 'Laboratorium obwodow',
  discipline: 'Elektrotechnika — prawa Kirchhoffa, stany nieustalone, elementy nieliniowe',
  summary:
    'Obwody rozwiazywane metoda MNA w kazdym kroku czasowym. Prawa Kirchhoffa, stale czasowe, rezonans i prostowanie — wszystko liczone, nie opowiadane.',
  dt: 5e-5,
  realtimeScale: 0.05,
  params,
  defaultParams,
  metrics,
  actions,
  events,
  misconceptions,
  scenarios,
  defaultChartMetrics: ['vOut', 'iSrc', 'vC1', 'pTotal'],
  defaultMirrorDuration: 0.6,
  init,
  step,
  observe,
  applyAction,
  describe,
  rebase,
};
