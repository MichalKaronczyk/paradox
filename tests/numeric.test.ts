/**
 * Testy matematyczne jadra numerycznego.
 *
 * Sprawdzamy zgodnosc z rozwiazaniami analitycznymi i rzad dokladnosci
 * metody — to jest fundament, na ktorym opieraja sie oba swiaty.
 */

import { describe, expect, it } from 'vitest';
import {
  SingularMatrixError,
  clamp,
  euler,
  gaussian,
  makeRng,
  maxRelDiff,
  rk4,
  sig,
  solveLinear,
  zeros,
} from '@core/numeric';

describe('solveLinear — eliminacja Gaussa', () => {
  it('rozwiazuje uklad 3x3 o znanym rozwiazaniu', () => {
    const A = [
      Float64Array.from([2, 1, -1]),
      Float64Array.from([-3, -1, 2]),
      Float64Array.from([-2, 1, 2]),
    ];
    const b = Float64Array.from([8, -11, -3]);
    const x = solveLinear(A, b);
    expect(x[0]).toBeCloseTo(2, 10);
    expect(x[1]).toBeCloseTo(3, 10);
    expect(x[2]).toBeCloseTo(-1, 10);
  });

  it('nie modyfikuje danych wejsciowych', () => {
    const A = [Float64Array.from([2, 0]), Float64Array.from([0, 4])];
    const b = Float64Array.from([2, 8]);
    solveLinear(A, b);
    expect([...A[0]]).toEqual([2, 0]);
    expect([...b]).toEqual([2, 8]);
  });

  it('wymaga wyboru elementu glownego (macierz z zerem na przekatnej)', () => {
    const A = [Float64Array.from([0, 1]), Float64Array.from([1, 0])];
    const b = Float64Array.from([5, 7]);
    const x = solveLinear(A, b);
    expect(x[0]).toBeCloseTo(7, 12);
    expect(x[1]).toBeCloseTo(5, 12);
  });

  it('zglasza blad dla macierzy osobliwej', () => {
    const A = [Float64Array.from([1, 2]), Float64Array.from([2, 4])];
    const b = Float64Array.from([1, 2]);
    expect(() => solveLinear(A, b)).toThrow(SingularMatrixError);
  });

  it('rozwiazuje uklad 40x40 z dominujaca przekatna z bledem ponizej 1e-10', () => {
    const n = 40;
    const A = zeros(n);
    const xExact = new Float64Array(n);
    const rng = makeRng(7);
    for (let i = 0; i < n; i++) {
      xExact[i] = rng() * 10 - 5;
      for (let j = 0; j < n; j++) A[i][j] = i === j ? 20 + rng() : rng() - 0.5;
    }
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < n; j++) sum += A[i][j] * xExact[j];
      b[i] = sum;
    }
    const x = solveLinear(A, b);
    expect(maxRelDiff(x, xExact)).toBeLessThan(1e-10);
  });
});

describe('rk4 — rzad dokladnosci integratora', () => {
  /** y' = -2y, y(0) = 1, rozwiazanie y = e^(-2t). */
  const f = (_t: number, y: Float64Array) => Float64Array.from([-2 * y[0]]);

  const integrateTo = (h: number, tEnd: number, method = rk4): number => {
    let y: ReturnType<typeof rk4> = Float64Array.from([1]);
    let t = 0;
    const steps = Math.round(tEnd / h);
    for (let i = 0; i < steps; i++) {
      y = method(t, y, h, f);
      t += h;
    }
    return y[0];
  };

  it('zgadza sie z rozwiazaniem analitycznym', () => {
    const exact = Math.exp(-2);
    expect(integrateTo(0.01, 1)).toBeCloseTo(exact, 9);
  });

  it('ma czwarty rzad zbieznosci (dwukrotne zmniejszenie kroku -> blad 16 razy mniejszy)', () => {
    const exact = Math.exp(-2);
    const e1 = Math.abs(integrateTo(0.1, 1) - exact);
    const e2 = Math.abs(integrateTo(0.05, 1) - exact);
    const ratio = e1 / e2;
    expect(ratio).toBeGreaterThan(13);
    expect(ratio).toBeLessThan(19);
  });

  it('jest dokladniejszy niz metoda Eulera przy tym samym kroku', () => {
    const exact = Math.exp(-2);
    const errRk = Math.abs(integrateTo(0.05, 1) - exact);
    const errEu = Math.abs(integrateTo(0.05, 1, euler) - exact);
    expect(errRk).toBeLessThan(errEu / 1000);
  });

  it('zachowuje energie oscylatora harmonicznego z bledem ponizej 0,01 %', () => {
    // y'' = -y zapisane jako uklad: [x, v]' = [v, -x]
    const osc = (_t: number, y: Float64Array) => Float64Array.from([y[1], -y[0]]);
    let y: ReturnType<typeof rk4> = Float64Array.from([1, 0]);
    const h = 0.01;
    for (let i = 0; i < 2000; i++) y = rk4(i * h, y, h, osc);
    const energy = 0.5 * (y[0] * y[0] + y[1] * y[1]);
    expect(energy).toBeCloseTo(0.5, 5);
    // Po 20 radianach polozenie tez musi sie zgadzac.
    expect(y[0]).toBeCloseTo(Math.cos(20), 6);
  });
});

describe('generator liczb pseudolosowych', () => {
  it('jest deterministyczny dla tego samego ziarna', () => {
    const a = makeRng(1234);
    const b = makeRng(1234);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });

  it('daje rozne ciagi dla roznych ziaren', () => {
    const a = makeRng(1);
    const b = makeRng(2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (a() === b()) same++;
    expect(same).toBe(0);
  });

  it('ma srednia bliska 0,5 i wartosci w przedziale [0,1)', () => {
    const rng = makeRng(99);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20000).toBeCloseTo(0.5, 2);
  });

  it('rozklad normalny ma srednia 0 i wariancje 1', () => {
    const rng = makeRng(5);
    let sum = 0;
    let sumSq = 0;
    const n = 50000;
    for (let i = 0; i < n; i++) {
      const g = gaussian(rng);
      sum += g;
      sumSq += g * g;
    }
    expect(sum / n).toBeCloseTo(0, 1);
    expect(sumSq / n).toBeCloseTo(1, 1);
  });
});

describe('funkcje pomocnicze', () => {
  it('clamp ogranicza do przedzialu', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-5, 0, 3)).toBe(0);
    expect(clamp(1.5, 0, 3)).toBe(1.5);
  });

  it('sig zaokragla do cyfr znaczacych', () => {
    expect(sig(1234.5678, 4)).toBe(1235);
    expect(sig(0.00123456, 3)).toBeCloseTo(0.00123, 10);
    expect(sig(0)).toBe(0);
  });
});
