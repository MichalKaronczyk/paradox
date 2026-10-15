/**
 * Testy matematyczne solvera obwodow.
 *
 * Kazdy test porownuje wynik numeryczny z rozwiazaniem analitycznym
 * znanym z teorii obwodow. To jest glowny dowod, ze liczby pokazywane
 * w laboratorium obwodow sa prawdziwe.
 */

import { describe, expect, it } from 'vitest';
import {
  dcOperatingPoint,
  instantaneousSolve,
  limitJunction,
  solveStep,
  sourceValue,
  V_THERMAL,
  type Netlist,
  type ReactiveState,
} from '@worlds/circuits/mna';

const empty = (): ReactiveState => ({ v: {}, i: {} });

describe('prawo Ohma i dzielnik napiecia', () => {
  it('dzielnik 10 V / 1k / 3k daje 7,5 V i 2,5 mA', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 10 },
        { kind: 'R', id: 'R1', a: 'in', b: 'mid', r: 1000 },
        { kind: 'R', id: 'R2', a: 'mid', b: '0', r: 3000 },
      ],
    };
    const op = dcOperatingPoint(net);
    expect(op.nodes.mid).toBeCloseTo(7.5, 7);
    expect(op.currents.R1).toBeCloseTo(0.0025, 10);
    expect(op.currents.R2).toBeCloseTo(0.0025, 10);
  });

  it('rezystancja wewnetrzna zrodla obniza napiecie na zaciskach', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 12, rs: 2 },
        { kind: 'R', id: 'R1', a: 'in', b: '0', r: 10 },
      ],
    };
    const op = dcOperatingPoint(net);
    // I = 12/(10+2) = 1 A, U na zaciskach = 12 - 2*1 = 10 V
    expect(op.currents.R1).toBeCloseTo(1, 9);
    expect(op.nodes.in).toBeCloseTo(10, 9);
  });

  it('rezystory rownolegle: 24 || 24 = 12 Ohm', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 12 },
        { kind: 'R', id: 'RA', a: 'in', b: '0', r: 24 },
        { kind: 'R', id: 'RB', a: 'in', b: '0', r: 24 },
      ],
    };
    const op = dcOperatingPoint(net);
    expect(op.currents.V1).toBeCloseTo(1, 9); // 12 V / 12 Ohm
    expect(op.currents.RA).toBeCloseTo(0.5, 9);
  });
});

describe('prawa Kirchhoffa', () => {
  it('suma pradow w wezle rowna sie zeru', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'a', b: '0', dc: 12 },
        { kind: 'V', id: 'V2', a: 'b', b: '0', dc: 6 },
        { kind: 'R', id: 'R1', a: 'a', b: 'mid', r: 100 },
        { kind: 'R', id: 'R2', a: 'mid', b: '0', r: 220 },
        { kind: 'R', id: 'R3', a: 'b', b: 'mid', r: 150 },
      ],
    };
    const op = dcOperatingPoint(net);
    // Prady doplywajace do wezla "mid" minus odplywajacy przez R2.
    const inflow = op.currents.R1 + op.currents.R3;
    expect(inflow).toBeCloseTo(op.currents.R2, 9);
  });

  it('suma napiec w oczku rowna sie zeru', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'a', b: '0', dc: 9 },
        { kind: 'R', id: 'R1', a: 'a', b: 'b', r: 330 },
        { kind: 'R', id: 'R2', a: 'b', b: 'c', r: 470 },
        { kind: 'R', id: 'R3', a: 'c', b: '0', r: 220 },
      ],
    };
    const op = dcOperatingPoint(net);
    const sum = op.voltages.R1 + op.voltages.R2 + op.voltages.R3;
    expect(sum).toBeCloseTo(9, 7);
  });

  it('bilans mocy: zrodlo oddaje tyle, ile odbiorniki pobieraja', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'a', b: '0', dc: 15, rs: 1 },
        { kind: 'R', id: 'R1', a: 'a', b: 'b', r: 47 },
        { kind: 'R', id: 'R2', a: 'b', b: '0', r: 68 },
        { kind: 'R', id: 'R3', a: 'b', b: '0', r: 100 },
      ],
    };
    const op = dcOperatingPoint(net);
    const delivered = op.powers.V1;
    const dissipated = op.powers.R1 + op.powers.R2 + op.powers.R3;
    // Roznica to moc tracona na rezystancji wewnetrznej zrodla.
    const internal = op.currents.V1 * op.currents.V1 * 1;
    expect(delivered + internal).toBeCloseTo(dissipated + internal * 2 - internal, 6);
    expect(Math.abs(delivered - dissipated)).toBeLessThan(1e-9);
  });

  it('zasada superpozycji: suma odpowiedzi na pojedyncze zrodla', () => {
    const build = (v1: number, v2: number): Netlist => ({
      components: [
        { kind: 'V', id: 'V1', a: 'a', b: '0', dc: v1 },
        { kind: 'V', id: 'V2', a: 'b', b: '0', dc: v2 },
        { kind: 'R', id: 'R1', a: 'a', b: 'mid', r: 100 },
        { kind: 'R', id: 'R2', a: 'mid', b: '0', r: 220 },
        { kind: 'R', id: 'R3', a: 'b', b: 'mid', r: 150 },
      ],
    });
    const both = dcOperatingPoint(build(12, 6)).nodes.mid;
    const onlyV1 = dcOperatingPoint(build(12, 0)).nodes.mid;
    const onlyV2 = dcOperatingPoint(build(0, 6)).nodes.mid;
    expect(onlyV1 + onlyV2).toBeCloseTo(both, 9);
  });
});

describe('stany nieustalone', () => {
  it('ladowanie RC zgadza sie z u(t) = U(1 - e^(-t/RC))', () => {
    const R = 1000;
    const C = 100e-6;
    const U = 5;
    const tau = R * C;
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: U },
        { kind: 'R', id: 'R1', a: 'in', b: 'out', r: R },
        { kind: 'C', id: 'C1', a: 'out', b: '0', c: C },
      ],
    };
    let st = empty();
    const h = 1e-4;
    let t = 0;
    let maxErr = 0;
    const checkpoints: { t: number; v: number }[] = [];
    for (let k = 0; k < 5000; k++) {
      t += h;
      const r = solveStep(net, t, st, { h });
      st = r.next;
      maxErr = Math.max(maxErr, Math.abs(r.result.nodes.out - U * (1 - Math.exp(-t / tau))));
      if (Math.abs(t - tau) < h / 2 || Math.abs(t - 3 * tau) < h / 2) {
        checkpoints.push({ t, v: r.result.nodes.out });
      }
    }
    expect(maxErr).toBeLessThan(1e-5);
    // Po jednej stalej czasowej dokladnie 63,2 % wartosci koncowej.
    expect(checkpoints[0].v / U).toBeCloseTo(1 - Math.exp(-1), 4);
    // Po trzech stalych czasowych 95,0 %.
    expect(checkpoints[1].v / U).toBeCloseTo(1 - Math.exp(-3), 4);
  });

  it('rozladowanie RC zgadza sie z u(t) = U0 * e^(-t/RC)', () => {
    const R = 470;
    const C = 220e-6;
    const U0 = 8;
    const tau = R * C;
    const net: Netlist = {
      components: [
        { kind: 'R', id: 'R1', a: 'out', b: '0', r: R },
        { kind: 'C', id: 'C1', a: 'out', b: '0', c: C },
      ],
    };
    // Warunek poczatkowy: kondensator naladowany do U0.
    let st = instantaneousSolve(net, 0, { v: { C1: U0 }, i: {} }).next;
    const h = 1e-4;
    let t = 0;
    let maxErr = 0;
    for (let k = 0; k < 4000; k++) {
      t += h;
      const r = solveStep(net, t, st, { h });
      st = r.next;
      maxErr = Math.max(maxErr, Math.abs(r.result.nodes.out - U0 * Math.exp(-t / tau)));
    }
    expect(maxErr).toBeLessThan(1e-4);
  });

  it('narastanie pradu w RL zgadza sie z i(t) = (U/R)(1 - e^(-tR/L))', () => {
    const R = 100;
    const L = 0.1;
    const U = 5;
    const tau = L / R;
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: U },
        { kind: 'R', id: 'R1', a: 'in', b: 'm', r: R },
        { kind: 'L', id: 'L1', a: 'm', b: '0', l: L },
      ],
    };
    let st = empty();
    const h = 1e-6;
    let t = 0;
    let maxErr = 0;
    for (let k = 0; k < 5000; k++) {
      t += h;
      const r = solveStep(net, t, st, { h });
      st = r.next;
      maxErr = Math.max(maxErr, Math.abs(r.result.currents.L1 - (U / R) * (1 - Math.exp(-t / tau))));
    }
    expect(maxErr).toBeLessThan(1e-6);
  });

  it('obwod LC bez strat zachowuje energie i drga z czestotliwoscia 1/(2*pi*sqrt(LC))', () => {
    const L = 1;
    const C = 100e-6;
    const U0 = 10;
    const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
    const net: Netlist = {
      components: [
        { kind: 'L', id: 'L1', a: 'a', b: '0', l: L },
        { kind: 'C', id: 'C1', a: 'a', b: '0', c: C },
      ],
    };
    let st = instantaneousSolve(net, 0, { v: { C1: U0 }, i: { L1: 0 } }).next;
    const h = 2e-5;
    const period = 1 / f0;
    const steps = Math.round(period / h);
    const energy0 = 0.5 * C * U0 * U0;
    let minV = Infinity;
    let tMinV = 0;
    for (let k = 1; k <= steps; k++) {
      const t = k * h;
      const r = solveStep(net, t, st, { h });
      st = r.next;
      if (r.result.nodes.a < minV) {
        minV = r.result.nodes.a;
        tMinV = t;
      }
    }
    const energyEnd = 0.5 * C * st.v.C1 * st.v.C1 + 0.5 * L * st.i.L1 * st.i.L1;
    // Energia zachowana z dokladnoscia lepsza niz 0,1 %.
    expect(Math.abs(energyEnd - energy0) / energy0).toBeLessThan(1e-3);
    // Minimum napiecia wypada w polowie okresu.
    expect(tMinV).toBeCloseTo(period / 2, 3);
    // Po pelnym okresie wracamy do punktu startowego.
    expect(st.v.C1).toBeCloseTo(U0, 1);
  });

  it('szeregowy RLC: czestotliwosc drgan tlumionych zgadza sie z teoria', () => {
    const L = 1;
    const C = 100e-6;
    const R = 20;
    const w0 = 1 / Math.sqrt(L * C);
    const alpha = R / (2 * L);
    const wd = Math.sqrt(w0 * w0 - alpha * alpha);
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 10 },
        { kind: 'R', id: 'R1', a: 'in', b: 'm', r: R },
        { kind: 'L', id: 'L1', a: 'm', b: 'out', l: L },
        { kind: 'C', id: 'C1', a: 'out', b: '0', c: C },
      ],
    };
    let st = empty();
    const h = 1e-5;
    let peakT = 0;
    let peakV = -Infinity;
    for (let k = 1; k <= 20000; k++) {
      const t = k * h;
      const r = solveStep(net, t, st, { h });
      st = r.next;
      if (r.result.nodes.out > peakV) {
        peakV = r.result.nodes.out;
        peakT = t;
      }
    }
    // Pierwsze maksimum przeregulowania wypada po polowie okresu drgan tlumionych.
    expect(peakT).toBeCloseTo(Math.PI / wd, 2);
    // Wysokosc przeregulowania wedlug wzoru exp(-pi*zeta/sqrt(1-zeta^2)).
    const zeta = alpha / w0;
    const overshoot = Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
    expect(peakV).toBeCloseTo(10 * (1 + overshoot), 1);
  });
});

describe('elementy nieliniowe', () => {
  it('dioda ustala napiecie przewodzenia zgodne z rownaniem Shockleya', () => {
    const Is = 1e-14;
    const n = 1;
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 5 },
        { kind: 'R', id: 'R1', a: 'in', b: 'd', r: 1000 },
        { kind: 'D', id: 'D1', a: 'd', b: '0', is: Is, n },
      ],
    };
    const op = dcOperatingPoint(net);
    expect(op.converged).toBe(true);
    const vd = op.nodes.d;
    const id = op.currents.D1;
    // Punkt pracy musi lezec jednoczesnie na charakterystyce diody...
    expect(id).toBeCloseTo(Is * (Math.exp(vd / (n * V_THERMAL)) - 1), 9);
    // ...i na prostej obciazenia.
    expect(id).toBeCloseTo((5 - vd) / 1000, 9);
  });

  it('dioda spolaryzowana zaporowo praktycznie nie przewodzi', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: -5 },
        { kind: 'R', id: 'R1', a: 'in', b: 'd', r: 1000 },
        { kind: 'D', id: 'D1', a: 'd', b: '0', is: 1e-14, n: 1 },
      ],
    };
    const op = dcOperatingPoint(net);
    expect(Math.abs(op.currents.D1)).toBeLessThan(1e-12);
  });

  it('zbiega sie takze przy duzym pradzie (ograniczanie zlacza)', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 100 },
        { kind: 'R', id: 'R1', a: 'in', b: 'd', r: 1 },
        { kind: 'D', id: 'D1', a: 'd', b: '0', is: 1e-12, n: 1.6 },
      ],
    };
    const op = dcOperatingPoint(net);
    expect(op.converged).toBe(true);
    // Przy 100 V i 1 Ohm prad rzedu 100 A, napiecie diody ponizej 2 V.
    expect(op.currents.D1).toBeGreaterThan(90);
    expect(op.nodes.d).toBeLessThan(2);
    expect(op.nodes.d).toBeGreaterThan(0.6);
  });

  it('limitJunction ogranicza przyrost napiecia miedzy iteracjami', () => {
    const vt = 0.0259;
    const vcrit = vt * Math.log(vt / (Math.SQRT2 * 1e-14));
    const limited = limitJunction(5, 0.6, vt, vcrit);
    expect(limited).toBeLessThan(1);
    expect(limited).toBeGreaterThan(0.6);
    // Male zmiany przechodza bez modyfikacji.
    expect(limitJunction(0.61, 0.6, vt, vcrit)).toBeCloseTo(0.61, 12);
  });
});

describe('zrodla przebiegow zmiennych', () => {
  it('sinusoida ma poprawna amplitude i faze', () => {
    const c = { kind: 'V', id: 'V1', a: 'a', b: '0', dc: 0, amp: 10, freq: 50, wave: 'sine' } as const;
    expect(sourceValue(c, 0)).toBeCloseTo(0, 12);
    expect(sourceValue(c, 1 / 200)).toBeCloseTo(10, 10); // cwiartka okresu
    expect(sourceValue(c, 1 / 100)).toBeCloseTo(0, 10);
    expect(sourceValue(c, 3 / 200)).toBeCloseTo(-10, 10);
  });

  it('przebieg prostokatny przelacza sie miedzy wartosciami skrajnymi', () => {
    const c = { kind: 'V', id: 'V1', a: 'a', b: '0', dc: 0, amp: 5, freq: 100, wave: 'square' } as const;
    expect(sourceValue(c, 0.002)).toBeCloseTo(5, 12);
    expect(sourceValue(c, 0.007)).toBeCloseTo(-5, 12);
  });

  it('skladowa stala przesuwa przebieg', () => {
    const c = { kind: 'V', id: 'V1', a: 'a', b: '0', dc: 3, amp: 2, freq: 10, wave: 'sine' } as const;
    expect(sourceValue(c, 0)).toBeCloseTo(3, 12);
    expect(sourceValue(c, 0.025)).toBeCloseTo(5, 10);
  });
});

describe('odpornosc solvera', () => {
  it('wezel bez polaczenia z masa nie powoduje bledu (gmin)', () => {
    const net: Netlist = {
      components: [
        { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 5 },
        { kind: 'R', id: 'SW', a: 'in', b: 'float', r: 1e8 },
        { kind: 'R', id: 'R1', a: 'float', b: 'nic', r: 1000 },
      ],
    };
    const op = dcOperatingPoint(net);
    expect(Number.isFinite(op.nodes.float)).toBe(true);
    expect(Number.isFinite(op.nodes.nic)).toBe(true);
  });

  it('wynik nie zalezy od kolejnosci elementow w netliscie', () => {
    const comps = [
      { kind: 'V', id: 'V1', a: 'in', b: '0', dc: 9 },
      { kind: 'R', id: 'R1', a: 'in', b: 'mid', r: 330 },
      { kind: 'R', id: 'R2', a: 'mid', b: '0', r: 470 },
    ] as const;
    const a = dcOperatingPoint({ components: [...comps] });
    const b = dcOperatingPoint({ components: [comps[2], comps[0], comps[1]] });
    expect(a.nodes.mid).toBeCloseTo(b.nodes.mid, 12);
  });
});
