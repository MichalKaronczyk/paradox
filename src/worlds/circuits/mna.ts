/**
 * Solver obwodów elektrycznych — zmodyfikowana analiza węzłowa (MNA).
 *
 * Implementacja odpowiada klasycznemu podejsciu stosowanemu w SPICE:
 *  - niewiadomymi są potencjaly węzłów oraz prądy gałęzi źródeł napieciowych,
 *  - elementy reaktancyjne są zastepowane modelami towarzyszacymi
 *    (metoda trapezów, 2. rząd dokładności),
 *  - elementy nieliniowe (diody) są linearyzowane metoda Newtona-Raphsona,
 *  - do każdego węzła dolaczona jest minimalna konduktancja gmin,
 *    co eliminuje macierze osobliwe przy wezlach wiszacych.
 *
 * Solver nie wie nic o PARADOX — można go uzyc samodzielnie i przetestowac
 * względem rozwiazan analitycznych.
 */

import { solveLinear, zeros } from '@core/numeric';

export type NodeName = string;

export interface ComponentBase {
  id: string;
  /** Wezel dodatni / wejsciowy. */
  a: NodeName;
  /** Wezel ujemny / wyjsciowy. */
  b: NodeName;
  label?: string;
}

export type Waveform = 'dc' | 'sine' | 'square' | 'triangle';

export type Component =
  | (ComponentBase & { kind: 'R'; r: number; ratedW?: number })
  | (ComponentBase & { kind: 'C'; c: number; ratedV?: number })
  | (ComponentBase & { kind: 'L'; l: number; ratedA?: number })
  | (ComponentBase & {
      kind: 'V';
      dc: number;
      amp?: number;
      freq?: number;
      phase?: number;
      wave?: Waveform;
      /** Rezystancja wewnetrzna zrodla [Ohm]; 0 = zrodlo idealne. */
      rs?: number;
    })
  | (ComponentBase & { kind: 'I'; dc: number })
  | (ComponentBase & { kind: 'D'; is: number; n: number })
  /** Zrodlo pradowe sterowane napieciem — uzywane przez modele hipotez. */
  | (ComponentBase & { kind: 'VCCS'; cp: NodeName; cn: NodeName; gm: number });

export interface Netlist {
  components: Component[];
}

export const GROUND = '0';

/** Minimalna konduktancja kazdego wezla wzgledem masy [S]. */
export const GMIN = 1e-12;

/** Napiecie termiczne zlacza p-n w 300 K [V]. */
export const V_THERMAL = 0.025852;

/** Stan elementow reaktancyjnych miedzy krokami czasowymi. */
export interface ReactiveState {
  /** Napiecie na elemencie w poprzednim kroku [V]. */
  v: Record<string, number>;
  /** Prad plynacy przez element w poprzednim kroku [A]. */
  i: Record<string, number>;
}

export interface SolveResult {
  /** Potencjaly wezlow [V]; masa zawsze 0. */
  nodes: Record<NodeName, number>;
  /**
   * Prąd płynący przez każdy element, dodatni od a do b [A].
   * Wyjątek: dla źródeł napieciowych raportowany jest prąd oddawany
   * do obwodu zewnętrznego (dodatni = źródło zasila układ), bo taka
   * konwencja jest czytelniejsza w nauczaniu.
   */
  currents: Record<string, number>;
  /** Napiecie na kazdym elemencie (Va - Vb) [V]. */
  voltages: Record<string, number>;
  /** Moc wydzielana na elemencie [W]; dodatnia = pobierana. */
  powers: Record<string, number>;
  iterations: number;
  converged: boolean;
}

export function sourceValue(c: Extract<Component, { kind: 'V' }>, t: number): number {
  const wave = c.wave ?? 'dc';
  const amp = c.amp ?? 0;
  const f = c.freq ?? 0;
  const ph = c.phase ?? 0;
  const arg = 2 * Math.PI * f * t + ph;
  switch (wave) {
    case 'dc':
      return c.dc;
    case 'sine':
      return c.dc + amp * Math.sin(arg);
    case 'square':
      return c.dc + amp * (Math.sin(arg) >= 0 ? 1 : -1);
    case 'triangle': {
      const frac = ((f * t + ph / (2 * Math.PI)) % 1 + 1) % 1;
      return c.dc + amp * (frac < 0.5 ? 4 * frac - 1 : 3 - 4 * frac);
    }
  }
}

/** Lista wezlow (bez masy) w kolejnosci deterministycznej. */
export function collectNodes(net: Netlist): NodeName[] {
  const set = new Set<NodeName>();
  for (const c of net.components) {
    set.add(c.a);
    set.add(c.b);
    if (c.kind === 'VCCS') {
      set.add(c.cp);
      set.add(c.cn);
    }
  }
  set.delete(GROUND);
  return [...set].sort();
}

/** Zrodla napieciowe wnoszace dodatkowa niewiadoma (prad galezi). */
function voltageSources(net: Netlist): Extract<Component, { kind: 'V' }>[] {
  return net.components.filter((c): c is Extract<Component, { kind: 'V' }> => c.kind === 'V');
}

interface Stamper {
  A: Float64Array[];
  z: Float64Array;
  idx: Record<NodeName, number>;
}

function stampConductance(s: Stamper, a: NodeName, b: NodeName, g: number): void {
  const ia = s.idx[a];
  const ib = s.idx[b];
  if (ia >= 0) s.A[ia][ia] += g;
  if (ib >= 0) s.A[ib][ib] += g;
  if (ia >= 0 && ib >= 0) {
    s.A[ia][ib] -= g;
    s.A[ib][ia] -= g;
  }
}

/** Zrodlo pradowe wtlaczajace prad `i` do wezla `into`, pobierajace z `from`. */
function stampCurrent(s: Stamper, from: NodeName, into: NodeName, i: number): void {
  const ifrom = s.idx[from];
  const iinto = s.idx[into];
  if (ifrom >= 0) s.z[ifrom] -= i;
  if (iinto >= 0) s.z[iinto] += i;
}

function stampVCCS(
  s: Stamper,
  outFrom: NodeName,
  outTo: NodeName,
  ctrlP: NodeName,
  ctrlN: NodeName,
  gm: number
): void {
  const p = s.idx[outFrom];
  const q = s.idx[outTo];
  const cp = s.idx[ctrlP];
  const cn = s.idx[ctrlN];
  if (p >= 0 && cp >= 0) s.A[p][cp] += gm;
  if (p >= 0 && cn >= 0) s.A[p][cn] -= gm;
  if (q >= 0 && cp >= 0) s.A[q][cp] -= gm;
  if (q >= 0 && cn >= 0) s.A[q][cn] += gm;
}

/**
 * Ograniczanie kroku Newtona na złączu p-n (odpowiednik funkcji `pnjlim`
 * ze SPICE). Bez tego wykładnicza charakterystyka diody powoduje
 * przepelnienia i rozbieganie się iteracji. Kluczowe: ograniczamy ZMIANĘ
 * napięcia między iteracjami, a nie sama wartość — inaczej dioda przy duzym
 * prądzie zamienilaby się w rezystor o stałej konduktancji.
 */
export function limitJunction(vNew: number, vOld: number, vt: number, vcrit: number): number {
  if (vNew > vcrit && Math.abs(vNew - vOld) > 2 * vt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / vt;
      return arg > 0 ? vOld + vt * Math.log(arg) : vcrit;
    }
    return vt * Math.log(Math.max(vNew, vt) / vt);
  }
  return vNew;
}

/**
 * Model towarzyszacy kondensatora.
 *
 * Pierwszy krok liczony jest metoda Eulera wstecz, bo prąd początkowy
 * elementu nie jest jeszcze znany (skok napięcia źródła w chwili t = 0).
 * Kolejne kroki uzywaja metody trapezów — 2. rząd dokładności.
 */
export function companionC(
  c: Extract<Component, { kind: 'C' }>,
  h: number,
  prev: ReactiveState
): { geq: number; ieq: number } {
  const vPrev = prev.v[c.id] ?? 0;
  const hasHistory = c.id in prev.i;
  if (!hasHistory) {
    const geq = c.c / h;
    return { geq, ieq: geq * vPrev };
  }
  const geq = (2 * c.c) / h;
  return { geq, ieq: geq * vPrev + (prev.i[c.id] ?? 0) };
}

/** Model towarzyszacy cewki — analogicznie, ze startem metoda Eulera wstecz. */
export function companionL(
  c: Extract<Component, { kind: 'L' }>,
  h: number,
  prev: ReactiveState
): { geq: number; ieq: number } {
  const iPrev = prev.i[c.id] ?? 0;
  const hasHistory = c.id in prev.i;
  const L = Math.max(1e-12, c.l);
  if (!hasHistory) {
    return { geq: h / L, ieq: iPrev };
  }
  const geq = h / (2 * L);
  return { geq, ieq: iPrev + geq * (prev.v[c.id] ?? 0) };
}

export interface StepOptions {
  /** Krok czasowy [s]; 0 lub undefined oznacza analize stalopradowa. */
  h?: number;
  /** Maksymalna liczba iteracji Newtona-Raphsona. */
  maxIter?: number;
  /** Tolerancja zbieznosci napiec [V]. */
  tol?: number;
}

/**
 * Jeden krok analizy. Przy `h > 0` wykonywana jest analiza przejsciowa
 * metoda trapezów; przy `h = 0` — punkt pracy stałoprądowej
 * (kondensatory rozwarte, cewki zwarte).
 */
export function solveStep(
  net: Netlist,
  t: number,
  prev: ReactiveState,
  opts: StepOptions = {}
): { result: SolveResult; next: ReactiveState } {
  const h = opts.h ?? 0;
  const transient = h > 0;
  const maxIter = opts.maxIter ?? 80;
  const tol = opts.tol ?? 1e-9;

  const nodes = collectNodes(net);
  const idx: Record<NodeName, number> = { [GROUND]: -1 };
  nodes.forEach((n, i) => (idx[n] = i));
  const N = nodes.length;

  const vsrc = voltageSources(net);
  // W analizie stałoprądowej cewka jest zwarciem — wnosi własna niewiadoma.
  const dcInductors = !transient
    ? net.components.filter((c): c is Extract<Component, { kind: 'L' }> => c.kind === 'L')
    : [];
  const branchOwners: string[] = [
    ...vsrc.map((c) => c.id),
    ...dcInductors.map((c) => c.id),
  ];
  const M = branchOwners.length;
  const size = N + M;

  const diodes = net.components.filter((c): c is Extract<Component, { kind: 'D' }> => c.kind === 'D');
  const nonlinear = diodes.length > 0;

  // Punkt startowy iteracji Newtona.
  let x: ReturnType<typeof solveLinear> = new Float64Array(size);
  if (transient) {
    for (const n of nodes) {
      // Startujemy od poprzednich potencjałów, jeśli są dostępne.
      const key = `node:${n}`;
      if (key in prev.v) x[idx[n]] = prev.v[key];
    }
  }

  let iterations = 0;
  let converged = !nonlinear;
  // Punkt linearyzacji każdej diody, przenoszony między iteracjami Newtona.
  const vdPrev: Record<string, number> = {};
  for (const d of diodes) vdPrev[d.id] = prev.v[d.id] ?? 0;

  for (let iter = 0; iter < (nonlinear ? maxIter : 1); iter++) {
    iterations = iter + 1;
    const s: Stamper = { A: zeros(size), z: new Float64Array(size), idx };

    // gmin do każdego węzła — zabezpieczenie przed macierza osobliwa.
    for (const n of nodes) stampConductance(s, n, GROUND, GMIN);

    let branchCursor = 0;
    for (const c of net.components) {
      switch (c.kind) {
        case 'R': {
          const g = 1 / Math.max(1e-9, c.r);
          stampConductance(s, c.a, c.b, g);
          break;
        }
        case 'I': {
          stampCurrent(s, c.a, c.b, c.dc);
          break;
        }
        case 'VCCS': {
          stampVCCS(s, c.a, c.b, c.cp, c.cn, c.gm);
          break;
        }
        case 'C': {
          if (!transient) break; // kondensator rozwarty w stanie ustalonym
          const { geq, ieq } = companionC(c, h, prev);
          stampConductance(s, c.a, c.b, geq);
          stampCurrent(s, c.b, c.a, ieq);
          break;
        }
        case 'L': {
          if (!transient) break; // obsluzone jako gałąź zwarcia niżej
          const { geq, ieq } = companionL(c, h, prev);
          stampConductance(s, c.a, c.b, geq);
          stampCurrent(s, c.a, c.b, ieq);
          break;
        }
        case 'D': {
          const va = idx[c.a] >= 0 ? x[idx[c.a]] : 0;
          const vb = idx[c.b] >= 0 ? x[idx[c.b]] : 0;
          const nvt = c.n * V_THERMAL;
          const vcrit = nvt * Math.log(nvt / (Math.SQRT2 * c.is));
          const vd = limitJunction(va - vb, vdPrev[c.id] ?? 0, nvt, vcrit);
          vdPrev[c.id] = vd;
          const ex = Math.exp(Math.min(vd / nvt, 60));
          const id = c.is * (ex - 1);
          const geq = Math.max((c.is / nvt) * ex, 1e-12);
          const ieq = id - geq * vd;
          stampConductance(s, c.a, c.b, geq);
          stampCurrent(s, c.a, c.b, ieq);
          break;
        }
        case 'V': {
          const k = N + branchCursor;
          branchCursor++;
          const ia = idx[c.a];
          const ib = idx[c.b];
          if (ia >= 0) {
            s.A[ia][k] += 1;
            s.A[k][ia] += 1;
          }
          if (ib >= 0) {
            s.A[ib][k] -= 1;
            s.A[k][ib] -= 1;
          }
          // Rezystancja wewnętrzna jako element szeregowy w równaniu gałęzi.
          s.A[k][k] -= c.rs ?? 0;
          s.z[k] = sourceValue(c, t);
          break;
        }
      }
    }

    // Cewki w analizie stałoprądowej: gałąź o zerowym napięciu (zwarcie).
    if (!transient) {
      for (const c of dcInductors) {
        const k = N + branchCursor;
        branchCursor++;
        const ia = idx[c.a];
        const ib = idx[c.b];
        if (ia >= 0) {
          s.A[ia][k] += 1;
          s.A[k][ia] += 1;
        }
        if (ib >= 0) {
          s.A[ib][k] -= 1;
          s.A[k][ib] -= 1;
        }
        s.z[k] = 0;
      }
    }

    const xNew = solveLinear(s.A, s.z);
    if (!nonlinear) {
      x = xNew;
      converged = true;
      break;
    }
    let delta = 0;
    for (let i = 0; i < size; i++) delta = Math.max(delta, Math.abs(xNew[i] - x[i]));
    // Rozwiązanie przyjmujemy w całości; stabilność zapewnia ograniczanie
    // napięcia na złączach (limitJunction), a nie tłumienie całego wektora.
    x = xNew;
    if (delta < tol) {
      converged = true;
      break;
    }
  }

  // --- Odczyt wyników ---
  const nodeV: Record<NodeName, number> = { [GROUND]: 0 };
  for (const n of nodes) nodeV[n] = x[idx[n]];

  const branchI: Record<string, number> = {};
  branchOwners.forEach((id, k) => (branchI[id] = x[N + k]));

  const currents: Record<string, number> = {};
  const voltages: Record<string, number> = {};
  const powers: Record<string, number> = {};
  const nextV: Record<string, number> = {};
  const nextI: Record<string, number> = {};

  for (const c of net.components) {
    const v = (nodeV[c.a] ?? 0) - (nodeV[c.b] ?? 0);
    voltages[c.id] = v;
    let i = 0;
    switch (c.kind) {
      case 'R':
        i = v / Math.max(1e-9, c.r);
        break;
      case 'I':
        i = c.dc;
        break;
      case 'VCCS':
        i = c.gm * ((nodeV[c.cp] ?? 0) - (nodeV[c.cn] ?? 0));
        break;
      case 'C':
        if (transient) {
          const { geq, ieq } = companionC(c, h, prev);
          i = geq * v - ieq;
        } else {
          i = 0;
        }
        break;
      case 'L':
        if (transient) {
          const { geq, ieq } = companionL(c, h, prev);
          i = geq * v + ieq;
        } else {
          i = branchI[c.id] ?? 0;
        }
        break;
      case 'D': {
        const nvt = c.n * V_THERMAL;
        i = c.is * (Math.exp(Math.min(v / nvt, 60)) - 1);
        break;
      }
      case 'V':
        // Prąd gałęzi źródła jest zdefiniowany jako płynący od a do b wewnątrz źródła.
        i = -(branchI[c.id] ?? 0);
        break;
    }
    currents[c.id] = i;
    powers[c.id] = v * i;
    nextV[c.id] = v;
    nextI[c.id] = i;
  }
  for (const n of nodes) nextV[`node:${n}`] = nodeV[n];

  return {
    result: { nodes: nodeV, currents, voltages, powers, iterations, converged },
    next: { v: nextV, i: nextI },
  };
}

/**
 * Rozwiązanie chwilowe w zadanym stanie elementow reaktancyjnych.
 *
 * Uzywane do wyznaczenia warunkow poczatkowych (chwila t = 0+): kondensator
 * o napięciu v0 zachowuje się jak źródło napięcia v0, a cewka o prądzie i0 —
 * jak źródło prądu i0. Realizujemy to krokiem o pomijalnej dlugosci,
 * dzięki czemu uzywamy dokładnie tego samego solvera.
 */
export function instantaneousSolve(
  net: Netlist,
  t: number,
  held: ReactiveState
): { result: SolveResult; next: ReactiveState } {
  const TINY = 1e-9;
  const iHeld: Record<string, number> = {};
  for (const c of net.components) {
    if (c.kind === 'L' && c.id in held.i) iHeld[c.id] = held.i[c.id];
  }
  const r = solveStep(net, t, { v: { ...held.v }, i: iHeld }, { h: TINY });
  // Wymuszamy zachowanie wielkości ciągłych: napięcia na C i prądy w L.
  for (const c of net.components) {
    if (c.kind === 'C') r.next.v[c.id] = held.v[c.id] ?? 0;
    if (c.kind === 'L') r.next.i[c.id] = held.i[c.id] ?? 0;
  }
  return r;
}

/** Punkt pracy stalopradowej — kondensatory rozwarte, cewki zwarte. */
export function dcOperatingPoint(net: Netlist, t = 0): SolveResult {
  return solveStep(net, t, { v: {}, i: {} }, { h: 0 }).result;
}

/** Rezystancja zastepcza widziana przez zrodlo (tylko dla obwodow liniowych R). */
export function equivalentResistance(net: Netlist, sourceId: string): number {
  const op = dcOperatingPoint(net);
  const v = Math.abs(op.voltages[sourceId] ?? 0);
  const i = Math.abs(op.currents[sourceId] ?? 0);
  return i > 1e-12 ? v / i : Infinity;
}
