/**
 * Magazyn eksperymentow i ustawien.
 *
 * Dwie implementacje tego samego interfejsu:
 *  - `ElectronStore` — pliki w katalogu danych aplikacji (wersja desktopowa),
 *  - `BrowserStore`  — localStorage (tryb deweloperski w przegladarce).
 *
 * Reszta aplikacji nie wie, z ktorej korzysta.
 */

import type { ExperimentFile } from '@core/types';
import { assertValidFile, metaOf, type ExperimentMeta } from './experiment';
import { DEFAULT_SETTINGS, type TutorSettings } from '@ai/tutor';

export interface AppSettings {
  ai: TutorSettings;
  /** Mnoznik predkosci symulacji. */
  speed: number;
  /** Czy pokazywac panel diagnostyczny. */
  showDiagnostics: boolean;
  /** Ostatnio uzywany swiat i scenariusz. */
  lastWorldId: string;
  lastScenarioId: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  ai: { ...DEFAULT_SETTINGS },
  speed: 1,
  showDiagnostics: false,
  lastWorldId: 'mars',
  lastScenarioId: 'mars-baseline',
};

export interface Store {
  readonly kind: 'electron' | 'browser';
  list(): Promise<ExperimentMeta[]>;
  load(id: string): Promise<ExperimentFile>;
  save(file: ExperimentFile): Promise<ExperimentMeta>;
  remove(id: string): Promise<void>;
  getSettings(): Promise<AppSettings>;
  setSettings(s: AppSettings): Promise<void>;
  /** Eksport do wskazanego przez uzytkownika pliku; null gdy anulowano. */
  exportFile(file: ExperimentFile): Promise<string | null>;
  /** Import z pliku wybranego przez uzytkownika; null gdy anulowano. */
  importFile(): Promise<ExperimentFile | null>;
  exportText(suggestedName: string, content: string): Promise<string | null>;
}

// ---------------------------------------------------------------------------

interface ParadoxBridge {
  platform: 'electron';
  version: string;
  listExperiments(): Promise<ExperimentMeta[]>;
  loadExperiment(id: string): Promise<ExperimentFile>;
  saveExperiment(file: ExperimentFile): Promise<ExperimentMeta>;
  deleteExperiment(id: string): Promise<void>;
  getSettings(): Promise<AppSettings>;
  setSettings(s: AppSettings): Promise<void>;
  exportExperiment(file: ExperimentFile): Promise<string | null>;
  importExperiment(): Promise<ExperimentFile | null>;
  exportText(name: string, content: string): Promise<string | null>;
  aiChat(payload: unknown): Promise<{ text: string; model: string; provider: string }>;
  userDataPath(): Promise<string>;
  /** Subskrypcja polecen z menu aplikacji; zwraca funkcje odsubskrybowania. */
  onMenu(handler: (command: string) => void): () => void;
}

declare global {
  interface Window {
    paradox?: ParadoxBridge;
  }
}

export class ElectronStore implements Store {
  readonly kind = 'electron' as const;
  constructor(private readonly bridge: ParadoxBridge) {}
  list() {
    return this.bridge.listExperiments();
  }
  async load(id: string) {
    const f = await this.bridge.loadExperiment(id);
    assertValidFile(f);
    return f;
  }
  save(file: ExperimentFile) {
    return this.bridge.saveExperiment(file);
  }
  remove(id: string) {
    return this.bridge.deleteExperiment(id);
  }
  async getSettings() {
    const s = await this.bridge.getSettings();
    return mergeSettings(s);
  }
  setSettings(s: AppSettings) {
    return this.bridge.setSettings(s);
  }
  exportFile(file: ExperimentFile) {
    return this.bridge.exportExperiment(file);
  }
  async importFile() {
    const f = await this.bridge.importExperiment();
    if (f) assertValidFile(f);
    return f;
  }
  exportText(name: string, content: string) {
    return this.bridge.exportText(name, content);
  }
}

const LS_PREFIX = 'paradox:experiment:';
const LS_SETTINGS = 'paradox:settings';

export class BrowserStore implements Store {
  readonly kind = 'browser' as const;

  async list(): Promise<ExperimentMeta[]> {
    const out: ExperimentMeta[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(LS_PREFIX)) continue;
      try {
        const f = JSON.parse(localStorage.getItem(key) ?? '') as ExperimentFile;
        assertValidFile(f);
        out.push(metaOf(f));
      } catch {
        // Pomijamy uszkodzone wpisy.
      }
    }
    out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return out;
  }

  async load(id: string): Promise<ExperimentFile> {
    const raw = localStorage.getItem(LS_PREFIX + id);
    if (!raw) throw new Error(`Nie znaleziono eksperymentu "${id}".`);
    const f = JSON.parse(raw);
    assertValidFile(f);
    return f;
  }

  async save(file: ExperimentFile): Promise<ExperimentMeta> {
    localStorage.setItem(LS_PREFIX + file.id, JSON.stringify(file));
    return metaOf(file);
  }

  async remove(id: string): Promise<void> {
    localStorage.removeItem(LS_PREFIX + id);
  }

  async getSettings(): Promise<AppSettings> {
    const raw = localStorage.getItem(LS_SETTINGS);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    try {
      return mergeSettings(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_APP_SETTINGS };
    }
  }

  async setSettings(s: AppSettings): Promise<void> {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(s));
  }

  async exportFile(file: ExperimentFile): Promise<string | null> {
    return this.exportText(`${file.name || file.id}.paradox.json`, JSON.stringify(file, null, 2));
  }

  async exportText(name: string, content: string): Promise<string | null> {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return name;
  }

  importFile(): Promise<ExperimentFile | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        try {
          const parsed = JSON.parse(await file.text());
          assertValidFile(parsed);
          resolve(parsed);
        } catch (e) {
          alert(`Nie udalo sie wczytac pliku: ${(e as Error).message}`);
          resolve(null);
        }
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
}

function mergeSettings(s: Partial<AppSettings> | null | undefined): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    ...(s ?? {}),
    ai: { ...DEFAULT_APP_SETTINGS.ai, ...(s?.ai ?? {}) },
  };
}

let cached: Store | null = null;

/** Wybor implementacji zaleznie od srodowiska uruchomienia. */
export function getStore(): Store {
  if (cached) return cached;
  const bridge = typeof window !== 'undefined' ? window.paradox : undefined;
  cached = bridge ? new ElectronStore(bridge) : new BrowserStore();
  return cached;
}

export function isDesktop(): boolean {
  return typeof window !== 'undefined' && !!window.paradox;
}

export function appVersion(): string {
  return typeof window !== 'undefined' && window.paradox ? window.paradox.version : 'dev';
}
