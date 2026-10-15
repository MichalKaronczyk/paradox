/**
 * Biblioteka zatwierdzonych topologii obwodow.
 *
 * Kazda topologia to czysta funkcja: parametry -> netlista. Generator swiatow
 * i warstwa AI moga wybierac wylacznie z tej listy i wylacznie w zadeklarowanych
 * zakresach parametrow — to jest "biala lista komponentow" wymagana przez
 * zalozenia architektoniczne.
 *
 * Flagi modelu hipotezy (Misconception Mirror) zmieniaja strukture obwodu
 * lub wartosci elementow. Nie ma tu zadnego "udawania" — zmieniony obwod
 * jest rozwiazywany tym samym solverem MNA.
 */

import { mc } from '@core/mirror';
import type { ParamBag } from '@core/types';
import type { Component, Netlist, Waveform } from './mna';

export interface CircuitParams {
  topology: string;
  vSource: number;
  vSource2: number;
  waveform: Waveform;
  frequency: number;
  rSource: number;
  r1: number;
  r2: number;
  r3: number;
  c1uF: number;
  l1mH: number;
  switchClosed: boolean;
  lampResistance: number;
  lampNominalW: number;
  resistorRatedW: number;
  capRatedV: number;
  fuseCurrentA: number;
}

const num = (p: ParamBag, k: string, d: number): number => {
  const v = p[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
};

export function readCircuitParams(p: ParamBag): CircuitParams {
  const wave = String(p.waveform ?? 'dc');
  return {
    topology: String(p.topology ?? 'divider'),
    vSource: num(p, 'vSource', 12),
    vSource2: num(p, 'vSource2', 6),
    waveform: (['dc', 'sine', 'square', 'triangle'] as const).includes(wave as Waveform)
      ? (wave as Waveform)
      : 'dc',
    frequency: Math.max(0, num(p, 'frequency', 50)),
    rSource: Math.max(0, num(p, 'rSource', 0.5)),
    r1: Math.max(0.01, num(p, 'r1', 1000)),
    r2: Math.max(0.01, num(p, 'r2', 2200)),
    r3: Math.max(0.01, num(p, 'r3', 470)),
    c1uF: Math.max(0.001, num(p, 'c1uF', 100)),
    l1mH: Math.max(0.001, num(p, 'l1mH', 100)),
    switchClosed: p.switchClosed !== false,
    lampResistance: Math.max(0.1, num(p, 'lampResistance', 24)),
    lampNominalW: Math.max(0.01, num(p, 'lampNominalW', 6)),
    resistorRatedW: Math.max(0.01, num(p, 'resistorRatedW', 0.5)),
    capRatedV: Math.max(1, num(p, 'capRatedV', 25)),
    fuseCurrentA: Math.max(0.01, num(p, 'fuseCurrentA', 2)),
  };
}

export interface TopologySpec {
  id: string;
  name: string;
  summary: string;
  /** Ktore parametry maja znaczenie w tej topologii (do podswietlenia w UI). */
  uses: string[];
  /** Wezel traktowany jako wyjscie pomiarowe. */
  outputNode: string;
  /** Elementy obecne w obwodzie — do opisu i do walidacji. */
  elements: string[];
  build: (p: CircuitParams, flags: ParamBag) => Netlist;
  /** Schemat do rysowania 2D/3D: pozycje wezlow i galezi. */
  layout: SchematicLayout;
}

export interface SchematicLayout {
  /** Pozycje wezlow w umownej siatce (jednostki = oczka siatki). */
  nodes: Record<string, [number, number]>;
  /** Trasa kazdego elementu: lista punktow posrednich. */
  edges: { id: string; path: [number, number][] }[];
  width: number;
  height: number;
}

/** Rezystancja lacznika: zwarty = 10 mOhm, rozwarty = 100 MOhm. */
function switchR(closed: boolean): number {
  return closed ? 0.01 : 1e8;
}

function src(p: CircuitParams, a: string, b: string): Component {
  return {
    kind: 'V',
    id: 'V1',
    a,
    b,
    dc: p.waveform === 'dc' ? p.vSource : 0,
    amp: p.waveform === 'dc' ? 0 : p.vSource,
    freq: p.frequency,
    wave: p.waveform,
    rs: p.rSource,
    label: 'Zrodlo',
  };
}

/**
 * Blad poznawczy "prad zuzywa sie w obwodzie": do wezla za kazdym rezystorem
 * dolaczone jest zrodlo pradowe sterowane napieciem, ktore odprowadza
 * 30 % plynacego pradu do masy. Obwod przestaje spelniac I prawo Kirchhoffa.
 */
function currentDrain(flags: ParamBag, id: string, r: number, a: string, b: string): Component[] {
  if (!mc(flags, 'current_consumed')) return [];
  return [
    {
      kind: 'VCCS',
      id: `${id}_drain`,
      a: b,
      b: '0',
      cp: a,
      cn: b,
      gm: 0.3 / Math.max(1e-9, r),
      label: 'Ubytek pradu (model hipotezy)',
    },
  ];
}

/** Blad poznawczy "napiecie dzieli sie po rowno": wszystkie rezystory rowne. */
function equalise(p: CircuitParams, flags: ParamBag): CircuitParams {
  if (!mc(flags, 'voltage_splits_equally')) return p;
  const mean = (p.r1 + p.r2 + p.r3) / 3;
  return { ...p, r1: mean, r2: mean, r3: mean };
}

/**
 * Pojemnosc kondensatora. Nie podlega zadnej osi bledu — zmiana samej
 * pojemnosci zmienialaby takze energie zgromadzona w elemencie, co
 * zafalszowaloby porownanie.
 */
function capacitance(p: CircuitParams, _flags: ParamBag): number {
  return p.c1uF * 1e-6;
}

/**
 * Blad poznawczy "kondensator laduje sie natychmiast".
 *
 * O szybkosci ladowania decyduje stala czasowa tau = R*C, czyli ograniczenie
 * pradu przez rezystancje szeregowa. Uczen, ktory zaklada natychmiastowe
 * ladowanie, w praktyce pomija to ograniczenie — dlatego model hipotezy
 * dostaje rezystancje dwiescie razy mniejsza. Pojemnosc pozostaje bez zmian,
 * wiec energia koncowa w kondensatorze jest w obu modelach taka sama.
 */
function chargingResistance(r: number, flags: ParamBag): number {
  return mc(flags, 'capacitor_instant') ? Math.max(0.5, r / 200) : r;
}

/** Blad poznawczy "cewka to zwykly drut". */
function inductance(p: CircuitParams, flags: ParamBag): number {
  return mc(flags, 'inductor_is_wire') ? 1e-9 : p.l1mH * 1e-3;
}

/**
 * Blad poznawczy "bateria daje staly prad": zrodlo napieciowe zamieniane
 * jest na zrodlo pradowe o wartosci wyznaczonej dla obciazenia nominalnego.
 */
function maybeCurrentSource(p: CircuitParams, flags: ParamBag, a: string, b: string, rNominal: number): Component {
  if (!mc(flags, 'battery_constant_current')) return src(p, a, b);
  return {
    kind: 'I',
    id: 'V1',
    a: b,
    b: a,
    dc: p.vSource / Math.max(1e-6, rNominal),
    label: 'Zrodlo pradowe (model hipotezy)',
  };
}

export const TOPOLOGIES: TopologySpec[] = [
  {
    id: 'divider',
    name: 'Dzielnik napiecia',
    summary: 'Dwa rezystory w szeregu. Napiecie dzieli sie proporcjonalnie do rezystancji.',
    uses: ['vSource', 'r1', 'r2', 'rSource', 'waveform', 'frequency'],
    outputNode: 'mid',
    elements: ['V1', 'R1', 'R2'],
    build: (raw, flags) => {
      const p = equalise(raw, flags);
      return {
        components: [
          maybeCurrentSource(p, flags, 'in', '0', p.r1 + p.r2),
          { kind: 'R', id: 'R1', a: 'in', b: 'mid', r: p.r1, ratedW: p.resistorRatedW, label: 'R1' },
          ...currentDrain(flags, 'R1', p.r1, 'in', 'mid'),
          { kind: 'R', id: 'R2', a: 'mid', b: '0', r: p.r2, ratedW: p.resistorRatedW, label: 'R2' },
          ...currentDrain(flags, 'R2', p.r2, 'mid', '0'),
        ],
      };
    },
    layout: {
      width: 10,
      height: 6,
      nodes: { in: [3, 1], mid: [7, 3], '0': [3, 5] },
      edges: [
        { id: 'V1', path: [[3, 1], [1, 1], [1, 5], [3, 5]] },
        { id: 'R1', path: [[3, 1], [7, 1], [7, 3]] },
        { id: 'R2', path: [[7, 3], [7, 5], [3, 5]] },
      ],
    },
  },
  {
    id: 'rc',
    name: 'Obwod RC — ladowanie kondensatora',
    summary: 'Rezystor i kondensator w szeregu. Napiecie narasta wykladniczo ze stala czasowa tau = R*C.',
    uses: ['vSource', 'r1', 'c1uF', 'switchClosed', 'capRatedV'],
    outputNode: 'out',
    elements: ['V1', 'SW1', 'R1', 'C1'],
    build: (p, flags) => ({
      components: [
        src(p, 'in', '0'),
        { kind: 'R', id: 'SW1', a: 'in', b: 'n1', r: switchR(p.switchClosed), label: 'Lacznik' },
        { kind: 'R', id: 'R1', a: 'n1', b: 'out', r: chargingResistance(p.r1, flags), ratedW: p.resistorRatedW, label: 'R1' },
        ...currentDrain(flags, 'R1', p.r1, 'n1', 'out'),
        { kind: 'C', id: 'C1', a: 'out', b: '0', c: capacitance(p, flags), ratedV: p.capRatedV, label: 'C1' },
      ],
    }),
    layout: {
      width: 10,
      height: 6,
      nodes: { in: [3, 1], n1: [5, 1], out: [8, 3], '0': [3, 5] },
      edges: [
        { id: 'V1', path: [[3, 1], [1, 1], [1, 5], [3, 5]] },
        { id: 'SW1', path: [[3, 1], [5, 1]] },
        { id: 'R1', path: [[5, 1], [8, 1], [8, 3]] },
        { id: 'C1', path: [[8, 3], [8, 5], [3, 5]] },
      ],
    },
  },
  {
    id: 'rl',
    name: 'Obwod RL — narastanie pradu',
    summary: 'Cewka przeciwstawia sie zmianom pradu. Stala czasowa tau = L/R.',
    uses: ['vSource', 'r1', 'l1mH', 'switchClosed'],
    outputNode: 'out',
    elements: ['V1', 'SW1', 'R1', 'L1'],
    build: (p, flags) => ({
      components: [
        src(p, 'in', '0'),
        { kind: 'R', id: 'SW1', a: 'in', b: 'n1', r: switchR(p.switchClosed), label: 'Lacznik' },
        { kind: 'R', id: 'R1', a: 'n1', b: 'out', r: p.r1, ratedW: p.resistorRatedW, label: 'R1' },
        ...currentDrain(flags, 'R1', p.r1, 'n1', 'out'),
        { kind: 'L', id: 'L1', a: 'out', b: '0', l: inductance(p, flags), label: 'L1' },
      ],
    }),
    layout: {
      width: 10,
      height: 6,
      nodes: { in: [3, 1], n1: [5, 1], out: [8, 3], '0': [3, 5] },
      edges: [
        { id: 'V1', path: [[3, 1], [1, 1], [1, 5], [3, 5]] },
        { id: 'SW1', path: [[3, 1], [5, 1]] },
        { id: 'R1', path: [[5, 1], [8, 1], [8, 3]] },
        { id: 'L1', path: [[8, 3], [8, 5], [3, 5]] },
      ],
    },
  },
  {
    id: 'rlc',
    name: 'Szeregowy obwod RLC',
    summary: 'Uklad drgajacy. Czestotliwosc wlasna f0 = 1/(2*pi*sqrt(L*C)), tlumienie zalezy od R.',
    uses: ['vSource', 'r1', 'l1mH', 'c1uF', 'switchClosed', 'waveform', 'frequency'],
    outputNode: 'out',
    elements: ['V1', 'SW1', 'R1', 'L1', 'C1'],
    build: (p, flags) => ({
      components: [
        src(p, 'in', '0'),
        { kind: 'R', id: 'SW1', a: 'in', b: 'n1', r: switchR(p.switchClosed), label: 'Lacznik' },
        { kind: 'R', id: 'R1', a: 'n1', b: 'n2', r: chargingResistance(p.r1, flags), ratedW: p.resistorRatedW, label: 'R1' },
        { kind: 'L', id: 'L1', a: 'n2', b: 'out', l: inductance(p, flags), label: 'L1' },
        { kind: 'C', id: 'C1', a: 'out', b: '0', c: capacitance(p, flags), ratedV: p.capRatedV, label: 'C1' },
      ],
    }),
    layout: {
      width: 12,
      height: 6,
      nodes: { in: [3, 1], n1: [5, 1], n2: [8, 1], out: [10, 3], '0': [3, 5] },
      edges: [
        { id: 'V1', path: [[3, 1], [1, 1], [1, 5], [3, 5]] },
        { id: 'SW1', path: [[3, 1], [5, 1]] },
        { id: 'R1', path: [[5, 1], [8, 1]] },
        { id: 'L1', path: [[8, 1], [10, 1], [10, 3]] },
        { id: 'C1', path: [[10, 3], [10, 5], [3, 5]] },
      ],
    },
  },
  {
    id: 'lamps-parallel',
    name: 'Dwie zarowki rownolegle',
    summary:
      'Dolaczenie drugiej zarowki rownolegle obniza rezystancje zastepcza i zwieksza prad zrodla. Przy niezerowej rezystancji wewnetrznej napiecie na zaciskach spada.',
    uses: ['vSource', 'rSource', 'lampResistance', 'lampNominalW', 'switchClosed'],
    outputNode: 'n1',
    elements: ['V1', 'SW1', 'LAMP1', 'LAMP2'],
    build: (p, flags) => {
      const seriesHypothesis = mc(flags, 'parallel_adds_resistance');
      // Rownolegle zarowki to najlepsze miejsce na konfrontacje zalozenia
      // "bateria daje staly prad": tutaj obciazenie zmienia sie jawnie.
      const rNominal = p.rSource + p.lampResistance / 2;
      const base: Component[] = [
        maybeCurrentSource(p, flags, 'in', '0', rNominal),
        { kind: 'R', id: 'SW1', a: 'in', b: 'n1', r: switchR(p.switchClosed), label: 'Lacznik' },
      ];
      if (seriesHypothesis) {
        // Model hipotezy: druga zarowka dokladana "po drodze", czyli szeregowo.
        base.push(
          { kind: 'R', id: 'LAMP1', a: 'n1', b: 'n2', r: p.lampResistance, label: 'Zarowka 1' },
          { kind: 'R', id: 'LAMP2', a: 'n2', b: '0', r: p.lampResistance, label: 'Zarowka 2' }
        );
      } else {
        base.push(
          { kind: 'R', id: 'LAMP1', a: 'n1', b: '0', r: p.lampResistance, label: 'Zarowka 1' },
          { kind: 'R', id: 'LAMP2', a: 'n1', b: '0', r: p.lampResistance, label: 'Zarowka 2' }
        );
      }
      return { components: base };
    },
    layout: {
      width: 12,
      height: 6,
      nodes: { in: [3, 1], n1: [6, 1], n2: [9, 3], '0': [3, 5] },
      edges: [
        { id: 'V1', path: [[3, 1], [1, 1], [1, 5], [3, 5]] },
        { id: 'SW1', path: [[3, 1], [6, 1]] },
        { id: 'LAMP1', path: [[6, 1], [6, 3], [6, 5], [3, 5]] },
        { id: 'LAMP2', path: [[6, 1], [9, 1], [9, 5], [6, 5]] },
      ],
    },
  },
  {
    id: 'rectifier',
    name: 'Prostownik mostkowy Graetza',
    summary:
      'Cztery diody zamieniaja napiecie przemienne na pulsujace stale. Kondensator wygladza tetnienia.',
    uses: ['vSource', 'frequency', 'r1', 'c1uF'],
    outputNode: 'p',
    elements: ['V1', 'D1', 'D2', 'D3', 'D4', 'R1', 'C1'],
    build: (p, flags) => ({
      components: [
        {
          kind: 'V',
          id: 'V1',
          a: 'ac1',
          b: 'ac2',
          dc: 0,
          amp: p.vSource,
          freq: p.frequency,
          wave: p.waveform === 'dc' ? 'sine' : p.waveform,
          rs: p.rSource,
          label: 'Zrodlo AC',
        },
        { kind: 'D', id: 'D1', a: 'ac1', b: 'p', is: 1e-12, n: 1.6, label: 'D1' },
        { kind: 'D', id: 'D2', a: 'ac2', b: 'p', is: 1e-12, n: 1.6, label: 'D2' },
        { kind: 'D', id: 'D3', a: '0', b: 'ac1', is: 1e-12, n: 1.6, label: 'D3' },
        { kind: 'D', id: 'D4', a: '0', b: 'ac2', is: 1e-12, n: 1.6, label: 'D4' },
        { kind: 'R', id: 'R1', a: 'p', b: '0', r: p.r1, ratedW: p.resistorRatedW, label: 'Obciazenie' },
        { kind: 'C', id: 'C1', a: 'p', b: '0', c: capacitance(p, flags), ratedV: p.capRatedV, label: 'C1' },
      ],
    }),
    layout: {
      width: 12,
      height: 8,
      nodes: { ac1: [3, 2], ac2: [3, 6], p: [9, 2], '0': [9, 6] },
      edges: [
        { id: 'V1', path: [[3, 2], [1, 2], [1, 6], [3, 6]] },
        { id: 'D1', path: [[3, 2], [6, 1], [9, 2]] },
        { id: 'D2', path: [[3, 6], [6, 4], [9, 2]] },
        { id: 'D3', path: [[9, 6], [6, 4], [3, 2]] },
        { id: 'D4', path: [[9, 6], [6, 7], [3, 6]] },
        { id: 'R1', path: [[9, 2], [11, 2], [11, 6], [9, 6]] },
        { id: 'C1', path: [[9, 2], [10, 2], [10, 6], [9, 6]] },
      ],
    },
  },
  {
    id: 'two-loop',
    name: 'Dwa oczka — prawa Kirchhoffa',
    summary:
      'Dwa zrodla i trzy rezystory. Rozwiazanie wymaga rownoczesnego spelnienia I i II prawa Kirchhoffa.',
    uses: ['vSource', 'vSource2', 'r1', 'r2', 'r3'],
    outputNode: 'mid',
    elements: ['V1', 'V2', 'R1', 'R2', 'R3'],
    build: (raw, flags) => {
      const p = equalise(raw, flags);
      return {
        components: [
          { kind: 'V', id: 'V1', a: 'a', b: '0', dc: p.vSource, rs: p.rSource, label: 'Zrodlo 1' },
          { kind: 'V', id: 'V2', a: 'b', b: '0', dc: p.vSource2, rs: p.rSource, label: 'Zrodlo 2' },
          { kind: 'R', id: 'R1', a: 'a', b: 'mid', r: p.r1, ratedW: p.resistorRatedW, label: 'R1' },
          ...currentDrain(flags, 'R1', p.r1, 'a', 'mid'),
          { kind: 'R', id: 'R2', a: 'mid', b: '0', r: p.r2, ratedW: p.resistorRatedW, label: 'R2' },
          ...currentDrain(flags, 'R2', p.r2, 'mid', '0'),
          { kind: 'R', id: 'R3', a: 'b', b: 'mid', r: p.r3, ratedW: p.resistorRatedW, label: 'R3' },
          ...currentDrain(flags, 'R3', p.r3, 'b', 'mid'),
        ],
      };
    },
    layout: {
      width: 12,
      height: 6,
      nodes: { a: [2, 1], mid: [6, 3], b: [10, 1], '0': [6, 5] },
      edges: [
        { id: 'V1', path: [[2, 1], [2, 5], [6, 5]] },
        { id: 'V2', path: [[10, 1], [10, 5], [6, 5]] },
        { id: 'R1', path: [[2, 1], [6, 1], [6, 3]] },
        { id: 'R3', path: [[10, 1], [6, 1], [6, 3]] },
        { id: 'R2', path: [[6, 3], [6, 5]] },
      ],
    },
  },
  {
    id: 'highpass',
    name: 'Filtr gornoprzepustowy RC',
    summary:
      'Kondensator w galezi wzdluznej przepuszcza skladowe o wysokiej czestotliwosci. Czestotliwosc graniczna fg = 1/(2*pi*R*C).',
    uses: ['vSource', 'frequency', 'waveform', 'r1', 'c1uF'],
    outputNode: 'out',
    elements: ['V1', 'C1', 'R1'],
    build: (p, flags) => ({
      components: [
        {
          kind: 'V',
          id: 'V1',
          a: 'in',
          b: '0',
          dc: 0,
          amp: p.vSource,
          freq: p.frequency,
          wave: p.waveform === 'dc' ? 'sine' : p.waveform,
          rs: p.rSource,
          label: 'Zrodlo',
        },
        { kind: 'C', id: 'C1', a: 'in', b: 'out', c: capacitance(p, flags), ratedV: p.capRatedV, label: 'C1' },
        { kind: 'R', id: 'R1', a: 'out', b: '0', r: chargingResistance(p.r1, flags), ratedW: p.resistorRatedW, label: 'R1' },
      ],
    }),
    layout: {
      width: 10,
      height: 6,
      nodes: { in: [3, 1], out: [7, 1], '0': [3, 5] },
      edges: [
        { id: 'V1', path: [[3, 1], [1, 1], [1, 5], [3, 5]] },
        { id: 'C1', path: [[3, 1], [7, 1]] },
        { id: 'R1', path: [[7, 1], [7, 5], [3, 5]] },
      ],
    },
  },
];

export const TOPOLOGY_IDS = TOPOLOGIES.map((t) => t.id);

export function getTopology(id: string): TopologySpec {
  return TOPOLOGIES.find((t) => t.id === id) ?? TOPOLOGIES[0];
}

export function buildNetlist(paramBag: ParamBag): { net: Netlist; spec: TopologySpec; p: CircuitParams } {
  const p = readCircuitParams(paramBag);
  const spec = getTopology(p.topology);
  return { net: spec.build(p, paramBag), spec, p };
}
