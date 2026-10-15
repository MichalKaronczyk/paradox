/**
 * Silnik symulacji PARADOX.
 *
 * Odpowiada za: calkowanie modelu swiata, detekcje zdarzen, ocene celow misji,
 * zapis ramek na osi czasu oraz uruchamianie przebiegow rownoleglych
 * (Misconception Mirror). Silnik nie wie nic o AI ani o interfejsie —
 * komunikacja odbywa sie wylacznie przez kontrakty z `types.ts`.
 */

import type {
  ActionInvocation,
  Branch,
  Frame,
  ObjectiveSpec,
  Observables,
  ParamBag,
  ParamValue,
  ScenarioSpec,
  SimEvent,
  SimState,
  WorldModule,
} from './types';
import { Timeline, createBranch, makeFrame, cloneState } from './timeline';

export interface ObjectiveStatus {
  spec: ObjectiveSpec;
  value: number;
  met: boolean;
  /** Jak dlugo warunek jest nieprzerwanie spelniony [s]. */
  heldFor: number;
  /** Czy cel zostal juz osiagniety w tym przebiegu (stan trwaly). */
  achieved: boolean;
  progress: number;
}

export interface EngineSnapshot {
  state: SimState;
  observables: Observables;
  events: SimEvent[];
  objectives: ObjectiveStatus[];
  frameIndex: number;
  frameCount: number;
  branchId: string;
  params: ParamBag;
}

export interface AdvanceResult {
  frames: number;
  newEvents: SimEvent[];
  stopped: boolean;
  stopReason?: string;
}

/** Ile krokow calkowania przypada na jedna zapisana ramke. */
const DEFAULT_FRAME_EVERY = 1;

export class SimulationEngine {
  readonly world: WorldModule;
  readonly timeline: Timeline;
  scenario: ScenarioSpec;

  private objectiveState = new Map<string, { heldFor: number; achieved: boolean }>();
  private pendingInjections: ScenarioSpec['injections'] = [];
  private frameEvery: number;
  private stepsSinceFrame = 0;
  /** Zdarzenia aktywne — zapobiega powtarzaniu tego samego alertu co krok. */
  private activeEvents = new Set<string>();

  constructor(world: WorldModule, scenario: ScenarioSpec, frameEvery = DEFAULT_FRAME_EVERY) {
    this.world = world;
    this.scenario = scenario;
    this.frameEvery = Math.max(1, frameEvery);

    const params: ParamBag = { ...world.defaultParams, ...scenario.params };
    const state = world.init(params);
    const observables = world.observe(state, params);
    const root = createBranch('Rzeczywistosc A', params, null, 0, [], 0);
    root.frames.push(makeFrame(0, state, observables, []));
    this.timeline = new Timeline(root);
    this.pendingInjections = (scenario.injections ?? []).slice().sort((a, b) => a.t - b.t);
    for (const o of scenario.objectives) {
      this.objectiveState.set(o.id, { heldFor: 0, achieved: false });
    }
  }

  get params(): ParamBag {
    return this.timeline.active.params;
  }

  get state(): SimState {
    return this.timeline.currentFrame.state;
  }

  get observables(): Observables {
    return this.timeline.currentFrame.observables;
  }

  /** Zmiana parametru w trakcie dzialania — natychmiast widoczna w kolejnym kroku. */
  setParam(key: string, value: ParamValue): void {
    const spec = this.world.params.find((p) => p.key === key);
    if (!spec) throw new Error(`Nieznany parametr: ${key}`);
    this.timeline.active.params[key] = coerceParam(value, spec.kind, spec.min, spec.max);
    this.rebaseCurrentFrame();
    this.timeline.log({
      t: this.state.t,
      kind: 'action',
      text: `Parametr ${spec.label} = ${formatValue(this.timeline.active.params[key], spec.unit)}`,
    });
  }

  /**
   * Po zmianie parametrow wielkosci algebraiczne w biezacej ramce moga byc
   * niespojne z nowymi wartosciami. Swiat, ktory tego wymaga, przelicza je
   * przez `rebase`; dla pozostalych jest to operacja pusta.
   */
  private rebaseCurrentFrame(): void {
    if (!this.world.rebase) return;
    const frame = this.timeline.currentFrame;
    frame.state = this.world.rebase(frame.state, this.params);
    frame.observables = this.world.observe(frame.state, this.params);
  }

  setParams(patch: Record<string, ParamValue>): void {
    for (const [k, v] of Object.entries(patch)) this.setParam(k, v);
  }

  /**
   * Wykonanie akcji uzytkownika. Jesli kursor nie jest na koncu historii,
   * akcja automatycznie tworzy nowa galaz — stara przyszlosc nie ginie.
   */
  applyAction(action: ActionInvocation, autoFork = true): string {
    if (autoFork && !this.timeline.atHead) {
      this.fork(`Wariant po ${formatTime(this.state.t)}`);
    }
    const res = this.world.applyAction(this.state, this.params, action);
    this.timeline.active.params = res.params;
    const frame = this.timeline.currentFrame;
    frame.state = this.world.rebase ? this.world.rebase(res.state, res.params) : res.state;
    frame.observables = this.world.observe(frame.state, res.params);
    this.timeline.log({ t: res.state.t, kind: 'action', text: res.message });
    return res.message;
  }

  /** Cofniecie symulacji do wskazanej ramki. */
  rewindTo(frameIndex: number): Frame {
    return this.timeline.seek(frameIndex);
  }

  rewindSeconds(seconds: number): Frame {
    return this.timeline.seekTime(Math.max(0, this.state.t - seconds));
  }

  /** Utworzenie alternatywnej rzeczywistosci od biezacej chwili. */
  fork(name: string): Branch {
    const b = this.timeline.fork(name);
    this.timeline.log({ t: this.state.t, kind: 'system', text: `Utworzono galaz "${name}".` });
    return b;
  }

  switchBranch(id: string): void {
    this.timeline.switchTo(id, true);
  }

  /**
   * Postep symulacji o `steps` krokow calkowania.
   * Zwraca liczbe zapisanych ramek i nowe zdarzenia.
   */
  advance(steps: number, dt = this.world.dt): AdvanceResult {
    if (!this.timeline.atHead) {
      // Wznowienie z przeszlosci = nowa galaz (zachowujemy oryginalny przebieg).
      this.fork(`Wariant od ${formatTime(this.state.t)}`);
    }
    const newEvents: SimEvent[] = [];
    let frames = 0;
    let state = cloneState(this.state);
    let params = this.params;

    for (let i = 0; i < steps; i++) {
      // Zaplanowane zaklocenia scenariusza.
      while (this.pendingInjections && this.pendingInjections.length && this.pendingInjections[0].t <= state.t) {
        const inj = this.pendingInjections.shift()!;
        const res = this.world.applyAction(state, params, inj.action);
        state = res.state;
        params = res.params;
        this.timeline.active.params = params;
        this.timeline.log({ t: state.t, kind: 'system', text: `Scenariusz: ${inj.label}` });
      }

      state = this.world.step(state, params, dt);
      if (!Number.isFinite(state.t)) {
        return { frames, newEvents, stopped: true, stopReason: 'Niestabilnosc numeryczna.' };
      }
      this.stepsSinceFrame++;

      if (this.stepsSinceFrame >= this.frameEvery || i === steps - 1) {
        this.stepsSinceFrame = 0;
        const o = this.world.observe(state, params);
        const evs = this.detectEvents(o, state);
        newEvents.push(...evs);
        this.updateObjectives(o, dt * this.frameEvery);
        this.timeline.push(makeFrame(0, state, o, evs));
        for (const e of evs) {
          this.timeline.log({ t: e.t, kind: 'event', text: `[${e.severity}] ${e.message}` });
        }
        frames++;
      }
    }
    return { frames, newEvents, stopped: false };
  }

  /** Symulacja az do osiagniecia czasu `tEnd` (uzywane przez testy i AI). */
  advanceTo(tEnd: number): AdvanceResult {
    const steps = Math.max(0, Math.ceil((tEnd - this.state.t) / this.world.dt));
    return this.advance(steps);
  }

  private detectEvents(o: Observables, s: SimState): SimEvent[] {
    const out: SimEvent[] = [];
    for (const rule of this.world.events) {
      const msg = rule.test(o, s);
      const key = rule.code;
      if (msg) {
        if (!this.activeEvents.has(key)) {
          this.activeEvents.add(key);
          out.push({
            t: s.t,
            code: rule.code,
            severity: rule.severity,
            message: msg,
            data: rule.data ? rule.data(o, s) : {},
          });
        }
      } else if (this.activeEvents.has(key)) {
        this.activeEvents.delete(key);
        out.push({
          t: s.t,
          code: `${rule.code}.cleared`,
          severity: 'info',
          message: `Stan wrocil do normy: ${rule.code}.`,
          data: rule.data ? rule.data(o, s) : {},
        });
      }
    }
    return out;
  }

  private updateObjectives(o: Observables, dt: number): void {
    for (const spec of this.scenario.objectives) {
      const st = this.objectiveState.get(spec.id) ?? { heldFor: 0, achieved: false };
      const v = o[spec.metric];
      const met = evaluateObjective(spec, v);
      st.heldFor = met ? st.heldFor + dt : 0;
      if (met && st.heldFor >= (spec.holdFor ?? 0)) st.achieved = true;
      this.objectiveState.set(spec.id, st);
    }
  }

  objectives(): ObjectiveStatus[] {
    const o = this.observables;
    return this.scenario.objectives.map((spec) => {
      const st = this.objectiveState.get(spec.id) ?? { heldFor: 0, achieved: false };
      const v = o[spec.metric] ?? NaN;
      const met = evaluateObjective(spec, v);
      const need = spec.holdFor ?? 0;
      const progress = need > 0 ? Math.min(1, st.heldFor / need) : met ? 1 : 0;
      return { spec, value: v, met, heldFor: st.heldFor, achieved: st.achieved, progress };
    });
  }

  snapshot(): EngineSnapshot {
    const f = this.timeline.currentFrame;
    return {
      state: f.state,
      observables: f.observables,
      events: f.events,
      objectives: this.objectives(),
      frameIndex: this.timeline.cursor,
      frameCount: this.timeline.frames.length,
      branchId: this.timeline.activeId,
      params: this.params,
    };
  }
}

export function evaluateObjective(spec: ObjectiveSpec, v: number): boolean {
  if (!Number.isFinite(v)) return false;
  switch (spec.comparator) {
    case '>=':
      return v >= spec.value;
    case '<=':
      return v <= spec.value;
    case 'between':
      return v >= spec.value && v <= (spec.value2 ?? spec.value);
  }
}

export function coerceParam(
  v: ParamValue,
  kind: string,
  min?: number,
  max?: number
): ParamValue {
  if (kind === 'boolean') return typeof v === 'boolean' ? v : v === 'true' || v === 1;
  if (kind === 'enum') return String(v);
  let n = typeof v === 'number' ? v : parseFloat(String(v));
  if (!Number.isFinite(n)) n = min ?? 0;
  if (kind === 'integer') n = Math.round(n);
  if (min !== undefined) n = Math.max(min, n);
  if (max !== undefined) n = Math.min(max, n);
  return n;
}

export function formatValue(v: ParamValue, unit?: string): string {
  if (typeof v === 'boolean') return v ? 'wlaczone' : 'wylaczone';
  if (typeof v === 'number') {
    const s = Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(4);
    return unit ? `${s} ${unit}` : s;
  }
  return String(v);
}

export function formatTime(t: number): string {
  if (t < 120) return `${t.toFixed(1)} s`;
  if (t < 7200) return `${(t / 60).toFixed(1)} min`;
  if (t < 2 * 86400) return `${(t / 3600).toFixed(2)} h`;
  return `${(t / 86400).toFixed(2)} dni`;
}

/**
 * Uruchomienie rownoleglego przebiegu od zadanej ramki.
 * Uzywane przez Misconception Mirror oraz przez AI do "co by bylo gdyby".
 * Przebieg jest w pelni odizolowany — nie dotyka osi czasu.
 */
export function runCounterfactual(
  world: WorldModule,
  startState: SimState,
  params: ParamBag,
  duration: number,
  samples = 240,
  dt = world.dt
): { t: number; o: Observables }[] {
  const steps = Math.max(1, Math.ceil(duration / dt));
  const every = Math.max(1, Math.floor(steps / samples));
  // Stan wejsciowy mogl powstac przy innych parametrach — wielkosci
  // algebraiczne trzeba wyznaczyc na nowo, zanim ruszymy z calkowaniem.
  let s = world.rebase ? world.rebase(cloneState(startState), params) : cloneState(startState);
  const out: { t: number; o: Observables }[] = [{ t: s.t, o: world.observe(s, params) }];
  for (let i = 0; i < steps; i++) {
    s = world.step(s, params, dt);
    if ((i + 1) % every === 0 || i === steps - 1) {
      out.push({ t: s.t, o: world.observe(s, params) });
    }
  }
  return out;
}
