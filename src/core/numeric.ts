/**
 * Jadro numeryczne PARADOX.
 *
 * Wszystko tutaj jest deterministyczne i niezalezne od AI:
 * integratory ODE, rozklad LU z czesciowym wyborem elementu glownego,
 * generator liczb pseudolosowych o powtarzalnym ziarnie oraz drobne
 * narzedzia pomocnicze uzywane przez modele swiatow.
 */

export const clamp = (x: number, lo: number, hi: number): number =>
  x < lo ? lo : x > hi ? hi : x;

export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

/** Zabezpieczenie przed NaN/Inf przenikajacymi do stanu symulacji. */
export const finite = (x: number, fallback = 0): number =>
  Number.isFinite(x) ? x : fallback;

/** Deterministyczny generator (mulberry32) — ten sam seed, ta sama historia. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return function rng(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Szum o rozkladzie normalnym (Box-Muller) na bazie deterministycznego RNG. */
export function gaussian(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export type Derivative = (t: number, y: Float64Array) => Float64Array;

/** Klasyczna metoda Rungego-Kutty 4. rzedu. */
export function rk4(
  t: number,
  y: Float64Array,
  h: number,
  f: Derivative
): Float64Array {
  const n = y.length;
  const k1 = f(t, y);
  const tmp = new Float64Array(n);

  for (let i = 0; i < n; i++) tmp[i] = y[i] + (h / 2) * k1[i];
  const k2 = f(t + h / 2, tmp);

  const tmp2 = new Float64Array(n);
  for (let i = 0; i < n; i++) tmp2[i] = y[i] + (h / 2) * k2[i];
  const k3 = f(t + h / 2, tmp2);

  const tmp3 = new Float64Array(n);
  for (let i = 0; i < n; i++) tmp3[i] = y[i] + h * k3[i];
  const k4 = f(t + h, tmp3);

  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = y[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
  return out;
}

/** Jawna metoda Eulera — uzywana wylacznie w testach porownawczych. */
export function euler(
  t: number,
  y: Float64Array,
  h: number,
  f: Derivative
): Float64Array {
  const k = f(t, y);
  const out = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) out[i] = y[i] + h * k[i];
  return out;
}

export class SingularMatrixError extends Error {
  constructor(public readonly pivotIndex: number) {
    super(
      `Macierz osobliwa w kolumnie ${pivotIndex}. ` +
        `Uklad nie ma jednoznacznego rozwiazania (np. wezel bez polaczenia z masa).`
    );
    this.name = 'SingularMatrixError';
  }
}

/** Macierz gesta w ukladzie wierszowym. */
export type Matrix = Float64Array[];

export function zeros(n: number, m = n): Matrix {
  const out: Matrix = new Array(n);
  for (let i = 0; i < n; i++) out[i] = new Float64Array(m);
  return out;
}

/**
 * Rozwiazanie A x = b metoda eliminacji Gaussa z czesciowym wyborem
 * elementu glownego. A i b sa kopiowane — wejscie pozostaje nietkniete.
 */
export function solveLinear(A: Matrix, b: Float64Array): Float64Array {
  const n = b.length;
  if (n === 0) return new Float64Array(0);
  const M = A.map((row) => Float64Array.from(row));
  const x = Float64Array.from(b);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > best) {
        best = v;
        pivot = r;
      }
    }
    if (best < 1e-14) throw new SingularMatrixError(col);
    if (pivot !== col) {
      const tr = M[pivot];
      M[pivot] = M[col];
      M[col] = tr;
      const tv = x[pivot];
      x[pivot] = x[col];
      x[col] = tv;
    }
    const d = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / d;
      if (factor === 0) continue;
      M[r][col] = 0;
      for (let c = col + 1; c < n; c++) M[r][c] -= factor * M[col][c];
      x[r] -= factor * x[col];
    }
  }

  for (let r = n - 1; r >= 0; r--) {
    let sum = x[r];
    for (let c = r + 1; c < n; c++) sum -= M[r][c] * x[c];
    x[r] = sum / M[r][r];
  }
  return x;
}

/** Maksymalna roznica wzgledna miedzy dwoma wektorami. */
export function maxRelDiff(a: Float64Array, b: Float64Array): number {
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    const scale = Math.max(1e-9, Math.abs(a[i]), Math.abs(b[i]));
    m = Math.max(m, Math.abs(a[i] - b[i]) / scale);
  }
  return m;
}

/** Zaokraglenie do n cyfr znaczacych — tylko do prezentacji. */
export function sig(x: number, digits = 4): number {
  if (!Number.isFinite(x) || x === 0) return 0;
  const mag = Math.pow(10, digits - Math.ceil(Math.log10(Math.abs(x))));
  return Math.round(x * mag) / mag;
}
