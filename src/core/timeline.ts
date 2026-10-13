/**
 * Oś czasu PARADOX — historia, cofanie i rozgalezianie rzeczywistosci.
 *
 * Model danych: drzewo galezi. Kazda galaz trzyma pelna liste ramek od
 * momentu rozgalezienia. Dzieki temu kazda galaz da sie odtworzyc i
 * porownac niezaleznie, a zapis do pliku jest trywialny.
 */

import type {
  Branch,
  Frame,
  LogEntry,
  ParamBag,
  SimEvent,
  SimState,
  Observables,
} from './types';

/** Paleta galezi — celowo zgaszona, zeby interfejs pozostal monochromatyczny. */
export const BRANCH_COLORS = [
  '#c4552d',
  '#7d8b99',
  '#9a8456',
  '#5f7d6b',
  '#8a6c86',
  '#4f6d8f',
];

let branchCounter = 0;
/** Deterministyczny identyfikator — brak Math.random, zeby zapis byl powtarzalny. */
export function nextBranchId(prefix = 'b'): string {
  branchCounter += 1;
  return `${prefix}${branchCounter.toString(36).padStart(3, '0')}`;
}

export function resetBranchCounter(v = 0): void {
  branchCounter = v;
}

export function cloneState(s: SimState): SimState {
  return {
    t: s.t,
    step: s.step,
    vars: { ...s.vars },
    modes: { ...s.modes },
  };
}

export function makeFrame(
  index: number,
  state: SimState,
  observables: Observables,
  events: SimEvent[]
): Frame {
  return { index, t: state.t, state: cloneState(state), observables, events };
}

export function createBranch(
  name: string,
  params: ParamBag,
  parentId: string | null = null,
  forkFrame = 0,
  seedFrames: Frame[] = [],
  createdAt = 0
): Branch {
  const id = nextBranchId();
  return {
    id,
    name,
    parentId,
    forkFrame,
    createdAt,
    color: BRANCH_COLORS[(branchCounter - 1) % BRANCH_COLORS.length],
    frames: seedFrames,
    params: { ...params },
    log: [],
  };
}

/**
 * Historia symulacji: zbior galezi + wskaznik aktywnej galezi i pozycji.
 *
 * Niezmienniki:
 *  - `frames` w galezi sa posortowane rosnaco po `index` i ciagle,
 *  - `cursor` zawsze wskazuje istniejaca ramke aktywnej galezi,
 *  - dopisanie ramki, gdy kursor nie jest na koncu, obcina przyszlosc
 *    (klasyczne "undo then act"); aby zachowac stara przyszlosc,
 *    uzytkownik tworzy galaz przez `fork()`.
 */
export class Timeline {
  readonly branches = new Map<string, Branch>();
  activeId: string;
  cursor = 0;
  /** Maksymalna liczba ramek na galaz; starsze sa przerzedzane. */
  maxFrames: number;

  constructor(root: Branch, maxFrames = 20000) {
    this.branches.set(root.id, root);
    this.activeId = root.id;
    this.maxFrames = maxFrames;
    this.cursor = Math.max(0, root.frames.length - 1);
  }

  get active(): Branch {
    const b = this.branches.get(this.activeId);
    if (!b) throw new Error(`Brak galezi ${this.activeId}`);
    return b;
  }

  get frames(): Frame[] {
    return this.active.frames;
  }

  get currentFrame(): Frame {
    const f = this.frames[this.cursor];
    if (!f) throw new Error('Oś czasu jest pusta — brak ramki biezacej.');
    return f;
  }

  get atHead(): boolean {
    return this.cursor === this.frames.length - 1;
  }

  /** Dopisuje ramke na koncu aktywnej galezi i przesuwa kursor. */
  push(frame: Frame): void {
    const b = this.active;
    if (this.cursor < b.frames.length - 1) {
      b.frames.length = this.cursor + 1;
    }
    const f: Frame = { ...frame, index: b.frames.length };
    b.frames.push(f);
    if (b.frames.length > this.maxFrames) this.decimate(b);
    this.cursor = b.frames.length - 1;
  }

  /**
   * Przerzedzanie: usuwa co druga ramke z najstarszej polowy historii.
   * Zdarzenia sa zachowywane — ramki ze zdarzeniami nigdy nie znikaja.
   */
  private decimate(b: Branch): void {
    const half = Math.floor(b.frames.length / 2);
    const kept: Frame[] = [];
    for (let i = 0; i < b.frames.length; i++) {
      const f = b.frames[i];
      if (i >= half || i % 2 === 0 || f.events.length > 0) kept.push(f);
    }
    kept.forEach((f, i) => (f.index = i));
    b.frames = kept;
  }

  /** Przewija do konkretnej ramki (cofniecie symulacji). */
  seek(index: number): Frame {
    const n = this.frames.length;
    this.cursor = Math.min(Math.max(0, index), Math.max(0, n - 1));
    return this.currentFrame;
  }

  seekTime(t: number): Frame {
    const fr = this.frames;
    if (fr.length === 0) throw new Error('Oś czasu jest pusta.');
    let lo = 0;
    let hi = fr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (fr[mid].t < t) lo = mid + 1;
      else hi = mid;
    }
    return this.seek(lo);
  }

  /**
   * Tworzy alternatywny przebieg od biezacej pozycji.
   * Nowa galaz dziedziczy historie do kursora (kopia glęboka ramek stanu).
   */
  fork(name: string, params?: ParamBag): Branch {
    const parent = this.active;
    const seed = parent.frames.slice(0, this.cursor + 1).map((f, i) => ({
      index: i,
      t: f.t,
      state: cloneState(f.state),
      observables: { ...f.observables },
      events: f.events.slice(),
    }));
    const child = createBranch(
      name,
      params ?? parent.params,
      parent.id,
      this.cursor,
      seed,
      parent.frames[this.cursor]?.t ?? 0
    );
    child.log = parent.log.filter((l) => l.t <= (seed[seed.length - 1]?.t ?? 0));
    this.branches.set(child.id, child);
    this.activeId = child.id;
    this.cursor = child.frames.length - 1;
    return child;
  }

  switchTo(branchId: string, keepTime = true): void {
    const b = this.branches.get(branchId);
    if (!b) throw new Error(`Nieznana galaz: ${branchId}`);
    const t = keepTime ? this.currentFrame.t : Number.POSITIVE_INFINITY;
    this.activeId = branchId;
    if (keepTime && Number.isFinite(t)) this.seekTime(t);
    else this.cursor = b.frames.length - 1;
  }

  remove(branchId: string): boolean {
    if (this.branches.size <= 1) return false;
    const b = this.branches.get(branchId);
    if (!b) return false;
    for (const other of this.branches.values()) {
      if (other.parentId === branchId) other.parentId = b.parentId;
    }
    this.branches.delete(branchId);
    if (this.activeId === branchId) {
      const first = this.branches.keys().next().value as string;
      this.activeId = first;
      this.cursor = this.active.frames.length - 1;
    }
    return true;
  }

  log(entry: LogEntry): void {
    this.active.log.push(entry);
  }

  /** Wszystkie zdarzenia aktywnej galezi, w kolejnosci czasu. */
  events(): SimEvent[] {
    const out: SimEvent[] = [];
    for (const f of this.frames) out.push(...f.events);
    return out;
  }

  /** Szereg czasowy jednej metryki — zrodlo danych dla wykresow. */
  series(metric: string, branchId = this.activeId, maxPoints = 1200): [number, number][] {
    const b = this.branches.get(branchId);
    if (!b) return [];
    const n = b.frames.length;
    const stride = Math.max(1, Math.ceil(n / maxPoints));
    const out: [number, number][] = [];
    for (let i = 0; i < n; i += stride) {
      const f = b.frames[i];
      const v = f.observables[metric];
      if (typeof v === 'number' && Number.isFinite(v)) out.push([f.t, v]);
    }
    const last = b.frames[n - 1];
    if (last && (n - 1) % stride !== 0) {
      const v = last.observables[metric];
      if (typeof v === 'number' && Number.isFinite(v)) out.push([last.t, v]);
    }
    return out;
  }

  toJSON(): { activeId: string; branches: Branch[] } {
    return { activeId: this.activeId, branches: [...this.branches.values()] };
  }

  static fromJSON(data: { activeId: string; branches: Branch[] }): Timeline {
    if (!data.branches.length) throw new Error('Plik nie zawiera zadnej galezi.');
    const tl = new Timeline(data.branches[0]);
    tl.branches.clear();
    for (const b of data.branches) tl.branches.set(b.id, b);
    tl.activeId = data.activeId in Object.fromEntries(tl.branches) ? data.activeId : data.branches[0].id;
    if (!tl.branches.has(tl.activeId)) tl.activeId = data.branches[0].id;
    tl.cursor = Math.max(0, tl.active.frames.length - 1);
    // Licznik musi ominac istniejace identyfikatory, aby nie bylo kolizji.
    let maxN = 0;
    for (const b of data.branches) {
      const n = parseInt(b.id.replace(/^\D+/, ''), 36);
      if (Number.isFinite(n)) maxN = Math.max(maxN, n);
    }
    resetBranchCounter(maxN);
    return tl;
  }
}
