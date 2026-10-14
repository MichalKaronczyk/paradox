/**
 * Most miedzy procesem glownym a oknem aplikacji.
 *
 * Okno nie ma dostepu do Node.js. Widzi wylacznie te funkcje, ktore sa
 * tutaj jawnie wystawione — zaden kod strony nie moze siegnac do systemu
 * plikow ani do kluczy API poza tym kontraktem.
 */

import { contextBridge, ipcRenderer } from 'electron';

const api = {
  platform: 'electron' as const,
  version: process.env.npm_package_version ?? '1.0.0',

  listExperiments: () => ipcRenderer.invoke('experiments:list'),
  loadExperiment: (id: string) => ipcRenderer.invoke('experiments:load', id),
  saveExperiment: (file: unknown) => ipcRenderer.invoke('experiments:save', file),
  deleteExperiment: (id: string) => ipcRenderer.invoke('experiments:delete', id),
  exportExperiment: (file: unknown) => ipcRenderer.invoke('experiments:export', file),
  importExperiment: () => ipcRenderer.invoke('experiments:import'),
  exportText: (name: string, content: string) => ipcRenderer.invoke('file:exportText', name, content),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (s: unknown) => ipcRenderer.invoke('settings:set', s),
  userDataPath: () => ipcRenderer.invoke('app:userDataPath'),

  aiChat: (payload: unknown) => ipcRenderer.invoke('ai:chat', payload),

  /** Subskrypcja polecen z menu aplikacji. */
  onMenu: (handler: (command: string) => void) => {
    const channels = [
      'menu:new', 'menu:save', 'menu:library', 'menu:export', 'menu:import',
      'menu:toggle', 'menu:step', 'menu:rewind', 'menu:fork', 'menu:reset',
      'menu:help', 'menu:settings',
    ];
    const listeners = channels.map((c) => {
      const fn = () => handler(c.replace('menu:', ''));
      ipcRenderer.on(c, fn);
      return [c, fn] as const;
    });
    return () => {
      for (const [c, fn] of listeners) ipcRenderer.removeListener(c, fn);
    };
  },
};

contextBridge.exposeInMainWorld('paradox', api);

export type ParadoxApi = typeof api;
