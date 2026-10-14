/**
 * Magazyn stanu aplikacji.
 *
 * Silnik symulacji jest obiektem mutowalnym trzymanym poza drzewem Reacta —
 * przerysowanie wymusza licznik `tick`. Dzieki temu petla symulacji moze
 * chodzic z pelna czestotliwoscia, a interfejs odswieza sie w tempie,
 * ktore ma sens dla czlowieka (okolo 20 razy na sekunde).
 */

import { create } from 'zustand';
import { SimulationEngine } from '@core/engine';
import { runMirror, type MirrorResult } from '@core/mirror';
import { addScenario, findScenario, getWorld, listWorlds, scenariosFor } from '@core/registry';
import type { ChatTurn, ParamValue, ScenarioSpec, SimEvent } from '@core/types';
import { registerAllWorlds } from '@worlds/index';
import { DEFAULT_APP_SETTINGS, getStore, type AppSettings } from '@persistence/store';
import { metaOf, newExperimentId, restoreExperiment, serialiseExperiment, type ExperimentMeta } from '@persistence/experiment';
import { ask, commentMirror, explainEvent } from '@ai/tutor';

registerAllWorlds();

export type PanelId = 'metrics' | 'charts' | 'ai' | 'mirror' | 'generator' | 'library' | 'log' | 'settings' | 'help';

export interface Toast {
  id: number;
  kind: 'info' | 'warning' | 'critical' | 'success';
  text: string;
}

/** Maksymalna liczba krokow calkowania na jedna klatke animacji. */
const MAX_STEPS_PER_FRAME = 6000;
/** Minimalny odstep miedzy odswiezeniami interfejsu [ms]. */
const UI_THROTTLE_MS = 50;

interface AppStore {
  engine: SimulationEngine;
  tick: number;
  running: boolean;
  speed: number;
  panel: PanelId;
  chartMetrics: string[];
  conversation: ChatTurn[];
  settings: AppSettings;
  mirror: MirrorResult | null;
  mirrorAxisId: string | null;
  mirrorBusy: boolean;
  aiBusy: boolean;
  library: ExperimentMeta[];
  experimentId: string;
  experimentName: string;
  experimentCreatedAt: string;
  notes: string;
  dirty: boolean;
  toasts: Toast[];
  compareBranchId: string | null;

  bump(): void;
  setRunning(v: boolean): void;
  toggleRunning(): void;
  setSpeed(v: number): void;
  setPanel(p: PanelId): void;
  advanceRealtime(dtRealSeconds: number): void;
  stepOnce(): void;

  selectScenario(worldId: string, scenarioId: string): void;
  resetScenario(): void;
  setParam(key: string, value: ParamValue): void;
  runAction(id: string, args?: Record<string, ParamValue>): void;

  seekFrame(i: number): void;
  rewind(frames: number): void;
  fork(name?: string): void;
  switchBranch(id: string): void;
  removeBranch(id: string): void;
  setCompareBranch(id: string | null): void;

  toggleChartMetric(key: string): void;
  setChartMetrics(keys: string[]): void;

  askAi(question: string): Promise<void>;
  explainEventAi(event: SimEvent): Promise<void>;
  clearConversation(): void;

  runMirrorAxis(axisId: string, duration?: number): Promise<void>;
  clearMirror(): void;

  installScenario(spec: ScenarioSpec, activate: boolean): void;

  loadSettings(): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;

  refreshLibrary(): Promise<void>;
  saveExperiment(name?: string): Promise<void>;
  openExperiment(id: string): Promise<void>;
  deleteExperiment(id: string): Promise<void>;
  newExperiment(): void;
  setNotes(v: string): void;

  toast(kind: Toast['kind'], text: string): void;
  dismissToast(id: number): void;
}

function initialEngine(): SimulationEngine {
  const world = getWorld(DEFAULT_APP_SETTINGS.lastWorldId);
  const scenario = findScenario(world.id, DEFAULT_APP_SETTINGS.lastScenarioId) ?? world.scenarios[0];
  return new SimulationEngine(world, scenario, framesEvery(world.id));
}

/** Co ile krokow calkowania zapisujemy ramke historii. */
function framesEvery(worldId: string): number {
  return worldId === 'circuits' ? 10 : 15;
}

let lastUiUpdate = 0;
let toastSeq = 0;

export const useApp = create<AppStore>((set, get) => ({
  engine: initialEngine(),
  tick: 0,
  running: false,
  speed: 1,
  panel: 'ai',
  chartMetrics: [...getWorld(DEFAULT_APP_SETTINGS.lastWorldId).defaultChartMetrics],
  conversation: [],
  settings: { ...DEFAULT_APP_SETTINGS },
  mirror: null,
  mirrorAxisId: null,
  mirrorBusy: false,
  aiBusy: false,
  library: [],
  experimentId: newExperimentId(),
  experimentName: 'Nowy eksperyment',
  experimentCreatedAt: new Date().toISOString(),
  notes: '',
  dirty: false,
  toasts: [],
  compareBranchId: null,

  bump: () => {
    const now = performance.now();
    if (now - lastUiUpdate < UI_THROTTLE_MS) return;
    lastUiUpdate = now;
    set((s) => ({ tick: s.tick + 1 }));
  },

  setRunning: (v) => set({ running: v }),
  toggleRunning: () => set((s) => ({ running: !s.running })),
  setSpeed: (v) => set({ speed: v }),
  setPanel: (p) => set({ panel: p }),

  advanceRealtime: (dtReal) => {
    const { engine, speed, running } = get();
    if (!running) return;
    const simSeconds = dtReal * engine.world.realtimeScale * speed;
    const steps = Math.min(MAX_STEPS_PER_FRAME, Math.max(1, Math.round(simSeconds / engine.world.dt)));
    const res = engine.advance(steps);
    if (res.stopped) {
      set({ running: false });
      get().toast('critical', res.stopReason ?? 'Symulacja zatrzymana.');
    }
    for (const e of res.newEvents) {
      if (e.severity === 'critical') get().toast('critical', e.message);
    }
    if (res.frames) set({ dirty: true });
    get().bump();
  },

  stepOnce: () => {
    const { engine } = get();
    engine.advance(framesEvery(engine.world.id));
    set((s) => ({ tick: s.tick + 1, dirty: true }));
  },

  selectScenario: (worldId, scenarioId) => {
    const world = getWorld(worldId);
    const scenario = findScenario(worldId, scenarioId) ?? world.scenarios[0];
    const engine = new SimulationEngine(world, scenario, framesEvery(worldId));
    set((s) => ({
      engine,
      running: false,
      tick: s.tick + 1,
      chartMetrics: [...world.defaultChartMetrics],
      mirror: null,
      mirrorAxisId: null,
      compareBranchId: null,
      dirty: false,
      settings: { ...s.settings, lastWorldId: worldId, lastScenarioId: scenario.id },
    }));
    void get().updateSettings({ lastWorldId: worldId, lastScenarioId: scenario.id });
  },

  resetScenario: () => {
    const { engine } = get();
    get().selectScenario(engine.world.id, engine.scenario.id);
  },

  setParam: (key, value) => {
    const { engine } = get();
    try {
      engine.setParam(key, value);
      set((s) => ({ tick: s.tick + 1, dirty: true }));
    } catch (e) {
      get().toast('warning', (e as Error).message);
    }
  },

  runAction: (id, args) => {
    const { engine } = get();
    try {
      const msg = engine.applyAction({ id, args });
      set((s) => ({ tick: s.tick + 1, dirty: true }));
      get().toast('info', msg);
    } catch (e) {
      get().toast('warning', (e as Error).message);
    }
  },

  seekFrame: (i) => {
    get().engine.timeline.seek(i);
    set((s) => ({ tick: s.tick + 1, running: false }));
  },

  rewind: (frames) => {
    const tl = get().engine.timeline;
    tl.seek(tl.cursor - frames);
    set((s) => ({ tick: s.tick + 1, running: false }));
  },

  fork: (name) => {
    const { engine } = get();
    const b = engine.fork(name ?? `Rzeczywistosc ${String.fromCharCode(65 + engine.timeline.branches.size)}`);
    set((s) => ({ tick: s.tick + 1, dirty: true }));
    get().toast('success', `Utworzono galaz "${b.name}". Zmiany od tej chwili nie dotykaja oryginalu.`);
  },

  switchBranch: (id) => {
    try {
      get().engine.switchBranch(id);
      set((s) => ({ tick: s.tick + 1 }));
    } catch (e) {
      get().toast('warning', (e as Error).message);
    }
  },

  removeBranch: (id) => {
    const ok = get().engine.timeline.remove(id);
    if (!ok) get().toast('warning', 'Nie mozna usunac ostatniej galezi.');
    set((s) => ({ tick: s.tick + 1, dirty: true, compareBranchId: s.compareBranchId === id ? null : s.compareBranchId }));
  },

  setCompareBranch: (id) => set({ compareBranchId: id }),

  toggleChartMetric: (key) =>
    set((s) => ({
      chartMetrics: s.chartMetrics.includes(key)
        ? s.chartMetrics.filter((k) => k !== key)
        : [...s.chartMetrics, key].slice(-6),
    })),

  setChartMetrics: (keys) => set({ chartMetrics: keys }),

  askAi: async (question) => {
    const { engine, settings, conversation } = get();
    const userTurn: ChatTurn = { role: 'user', content: question, at: new Date().toISOString() };
    set({ conversation: [...conversation, userTurn], aiBusy: true, dirty: true });
    try {
      const res = await ask(engine, question, settings.ai, conversation);
      set((s) => ({ conversation: [...s.conversation, res.turn], aiBusy: false }));
      if (res.fellBack && res.fallbackReason) {
        get().toast('warning', `Tryb lokalny: ${res.fallbackReason}`);
      }
    } catch (e) {
      set((s) => ({
        aiBusy: false,
        conversation: [
          ...s.conversation,
          { role: 'assistant', content: `Blad warstwy AI: ${(e as Error).message}`, at: new Date().toISOString(), source: 'blad' },
        ],
      }));
    }
  },

  explainEventAi: async (event) => {
    const { engine, settings } = get();
    set((s) => ({
      aiBusy: true,
      panel: 'ai',
      conversation: [
        ...s.conversation,
        { role: 'user', content: `Wyjasnij zdarzenie: ${event.message}`, at: new Date().toISOString() },
      ],
    }));
    try {
      const res = await explainEvent(engine, event, settings.ai);
      set((s) => ({ conversation: [...s.conversation, res.turn], aiBusy: false, dirty: true }));
    } catch (e) {
      set({ aiBusy: false });
      get().toast('warning', (e as Error).message);
    }
  },

  clearConversation: () => set({ conversation: [] }),

  runMirrorAxis: async (axisId, duration) => {
    const { engine, settings } = get();
    const axis = engine.world.misconceptions.find((m) => m.id === axisId);
    if (!axis) return;
    set({ mirrorBusy: true, mirrorAxisId: axisId, panel: 'mirror' });
    // Odroczenie do nastepnej klatki, zeby interfejs zdazyl pokazac stan pracy.
    await new Promise((r) => setTimeout(r, 0));
    try {
      const result = runMirror(engine.world, engine.state, engine.params, axis, {
        duration: duration ?? engine.world.defaultMirrorDuration,
        samples: 240,
      });
      set({ mirror: result, mirrorBusy: false, dirty: true });
      const res = await commentMirror(engine, axisId, result.verdict, settings.ai);
      set((s) => ({ conversation: [...s.conversation, res.turn] }));
    } catch (e) {
      set({ mirrorBusy: false });
      get().toast('warning', (e as Error).message);
    }
  },

  clearMirror: () => set({ mirror: null, mirrorAxisId: null }),

  installScenario: (spec, activate) => {
    addScenario(spec);
    if (activate) get().selectScenario(spec.worldId, spec.id);
    else set((s) => ({ tick: s.tick + 1 }));
  },

  loadSettings: async () => {
    const s = await getStore().getSettings();
    set({ settings: s });
    if (s.lastWorldId && findScenario(s.lastWorldId, s.lastScenarioId)) {
      get().selectScenario(s.lastWorldId, s.lastScenarioId);
    }
  },

  updateSettings: async (patch) => {
    const next = { ...get().settings, ...patch, ai: { ...get().settings.ai, ...(patch.ai ?? {}) } };
    set({ settings: next });
    await getStore().setSettings(next);
  },

  refreshLibrary: async () => {
    try {
      set({ library: await getStore().list() });
    } catch (e) {
      get().toast('warning', `Nie udalo sie odczytac biblioteki: ${(e as Error).message}`);
    }
  },

  saveExperiment: async (name) => {
    const { engine, conversation, experimentId, experimentName, experimentCreatedAt, notes } = get();
    const file = serialiseExperiment(engine, {
      id: experimentId,
      name: name ?? experimentName,
      notes,
      conversation,
      createdAt: experimentCreatedAt,
      customScenarios: scenariosFor(engine.world.id).filter((s) => s.generated),
    });
    try {
      const meta = await getStore().save(file);
      set({ dirty: false, experimentName: meta.name });
      await get().refreshLibrary();
      get().toast('success', `Zapisano eksperyment "${meta.name}".`);
    } catch (e) {
      get().toast('critical', `Zapis nie powiodl sie: ${(e as Error).message}`);
    }
  },

  openExperiment: async (id) => {
    try {
      const file = await getStore().load(id);
      const { engine, conversation } = restoreExperiment(file);
      set((s) => ({
        engine,
        conversation,
        running: false,
        tick: s.tick + 1,
        experimentId: file.id,
        experimentName: file.name,
        experimentCreatedAt: file.createdAt,
        notes: file.notes,
        chartMetrics: [...engine.world.defaultChartMetrics],
        mirror: null,
        dirty: false,
        panel: 'charts',
      }));
      get().toast('success', `Wczytano "${file.name}" (${metaOf(file).branchCount} galezi).`);
    } catch (e) {
      get().toast('critical', `Nie udalo sie otworzyc: ${(e as Error).message}`);
    }
  },

  deleteExperiment: async (id) => {
    await getStore().remove(id);
    await get().refreshLibrary();
    get().toast('info', 'Eksperyment usuniety.');
  },

  newExperiment: () => {
    set({
      experimentId: newExperimentId(),
      experimentName: 'Nowy eksperyment',
      experimentCreatedAt: new Date().toISOString(),
      notes: '',
      conversation: [],
      dirty: false,
    });
    get().resetScenario();
  },

  setNotes: (v) => set({ notes: v, dirty: true }),

  toast: (kind, text) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, kind, text }] }));
    setTimeout(() => get().dismissToast(id), kind === 'critical' ? 9000 : 5000);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const worlds = () => listWorlds();
export const scenarios = (worldId: string) => scenariosFor(worldId);
