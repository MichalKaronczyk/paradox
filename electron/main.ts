/**
 * Proces glowny Electrona.
 *
 * Odpowiada za: okno aplikacji, menu, dostęp do dysku (biblioteka
 * eksperymentów i ustawienia) oraz posredniczenie w wywolaniach AI.
 *
 * Swiadoma decyzja projektowa: zapytania do dostawców AI wychodza z procesu
 * glownego, a nie z okna. Dzięki temu klucz API nigdy nie trafia do kontekstu
 * strony, a polityka CSP okna może pozostac restrykcyjna.
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getProvider } from '../src/ai/provider';
import { registerRemoteProviders } from '../src/ai/providers/remote';

registerRemoteProviders();

/**
 * Tryb deweloperski jest wlaczany jawnie przez skrypt `npm run dev`.
 * Nie polegamy na `app.isPackaged`, bo build niepakowany (uzywany przez
 * test uruchomieniowy) musi wczytywac pliki z `dist/renderer`.
 */
const isDev = process.env.PARADOX_DEV === '1';
const DEV_URL = 'http://localhost:5273';

let mainWindow: BrowserWindow | null = null;

function dataDir(): string {
  return path.join(app.getPath('userData'), 'eksperymenty');
}
function settingsPath(): string {
  return path.join(app.getPath('userData'), 'ustawienia.json');
}

async function ensureDataDir(): Promise<string> {
  const dir = dataDir();
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

function safeId(id: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(`Niedozwolony identyfikator pliku: ${id}`);
  return id;
}

// --- Eksperymenty -----------------------------------------------------------

interface AnyFile {
  id: string;
  name: string;
  worldId: string;
  scenarioId: string;
  createdAt: string;
  updatedAt: string;
  notes?: string;
  branches?: { frames?: unknown[] }[];
}

function metaFrom(f: AnyFile): Record<string, unknown> {
  let frames = 0;
  for (const b of f.branches ?? []) frames += b.frames?.length ?? 0;
  return {
    id: f.id,
    name: f.name,
    worldId: f.worldId,
    worldName: f.worldId,
    scenarioId: f.scenarioId,
    scenarioName: f.scenarioId,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
    branchCount: f.branches?.length ?? 0,
    frameCount: frames,
    notes: f.notes ?? '',
  };
}

ipcMain.handle('experiments:list', async () => {
  const dir = await ensureDataDir();
  const files = await fs.readdir(dir);
  const out: Record<string, unknown>[] = [];
  for (const name of files) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = await fs.readFile(path.join(dir, name), 'utf8');
      out.push(metaFrom(JSON.parse(raw) as AnyFile));
    } catch {
      // Uszkodzony plik pomijamy, żeby nie blokowac calej biblioteki.
    }
  }
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return out;
});

ipcMain.handle('experiments:load', async (_e, id: string) => {
  const dir = await ensureDataDir();
  const raw = await fs.readFile(path.join(dir, `${safeId(id)}.json`), 'utf8');
  return JSON.parse(raw);
});

ipcMain.handle('experiments:save', async (_e, file: AnyFile) => {
  const dir = await ensureDataDir();
  const target = path.join(dir, `${safeId(file.id)}.json`);
  // Zapis atomowy: najpierw plik tymczasowy, potem podmiana.
  const tmp = `${target}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(file, null, 2), 'utf8');
  await fs.rename(tmp, target);
  return metaFrom(file);
});

ipcMain.handle('experiments:delete', async (_e, id: string) => {
  const dir = await ensureDataDir();
  await fs.rm(path.join(dir, `${safeId(id)}.json`), { force: true });
});

ipcMain.handle('experiments:export', async (_e, file: AnyFile) => {
  const res = await dialog.showSaveDialog(mainWindow ?? undefined!, {
    title: 'Eksport eksperymentu',
    defaultPath: `${sanitiseName(file.name || file.id)}.paradox.json`,
    filters: [{ name: 'Eksperyment PARADOX', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.writeFile(res.filePath, JSON.stringify(file, null, 2), 'utf8');
  return res.filePath;
});

ipcMain.handle('experiments:import', async () => {
  const res = await dialog.showOpenDialog(mainWindow ?? undefined!, {
    title: 'Otwórz eksperyment',
    properties: ['openFile'],
    filters: [{ name: 'Eksperyment PARADOX', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return JSON.parse(await fs.readFile(res.filePaths[0], 'utf8'));
});

ipcMain.handle('file:exportText', async (_e, name: string, content: string) => {
  const ext = name.split('.').pop() ?? 'txt';
  const res = await dialog.showSaveDialog(mainWindow ?? undefined!, {
    title: 'Zapisz plik',
    defaultPath: sanitiseName(name),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.writeFile(res.filePath, content, 'utf8');
  return res.filePath;
});

function sanitiseName(n: string): string {
  return n.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 120) || 'eksperyment';
}

// --- Ustawienia -------------------------------------------------------------

ipcMain.handle('settings:get', async () => {
  try {
    return JSON.parse(await fs.readFile(settingsPath(), 'utf8'));
  } catch {
    return null;
  }
});

ipcMain.handle('settings:set', async (_e, s: unknown) => {
  await fs.mkdir(path.dirname(settingsPath()), { recursive: true });
  await fs.writeFile(settingsPath(), JSON.stringify(s, null, 2), 'utf8');
});

ipcMain.handle('app:userDataPath', async () => app.getPath('userData'));

// --- Posrednictwo w wywolaniach AI -----------------------------------------

ipcMain.handle('ai:chat', async (_e, payload: { request: any; config: any }) => {
  const provider = getProvider(payload?.config?.providerId);
  if (!provider) throw new Error(`Nieznany dostawca AI: ${payload?.config?.providerId}`);
  return provider.chat(payload.request, payload.config);
});

// --- Okno -------------------------------------------------------------------

function rendererIndex(): string {
  const here = path.dirname(fileURLToPath(`file://${__filename}`));
  return path.join(here, '..', 'renderer', 'index.html');
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0d0d0e',
    title: 'PARADOX — AI Reality Engine',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // Symulacja liczy sie w petli animacji okna — przegladarkowe
      // ograniczanie w tle zatrzymaloby ja przy utracie skupienia.
      backgroundThrottling: false,
    },
  });

  if (isDev) {
    void mainWindow.loadURL(DEV_URL);
  } else {
    void mainWindow.loadFile(rendererIndex());
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function buildMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'Plik',
      submenu: [
        { label: 'Nowy eksperyment', accelerator: 'CmdOrCtrl+N', click: () => send('menu:new') },
        { label: 'Zapisz', accelerator: 'CmdOrCtrl+S', click: () => send('menu:save') },
        { label: 'Biblioteka eksperymentów', accelerator: 'CmdOrCtrl+O', click: () => send('menu:library') },
        { type: 'separator' },
        { label: 'Eksportuj plik...', click: () => send('menu:export') },
        { label: 'Importuj plik...', click: () => send('menu:import') },
        { type: 'separator' },
        { role: 'quit', label: 'Zakończ' },
      ],
    },
    {
      label: 'Symulacja',
      submenu: [
        { label: 'Start / pauza', accelerator: 'Space', click: () => send('menu:toggle') },
        { label: 'Krok', accelerator: 'CmdOrCtrl+Right', click: () => send('menu:step') },
        { label: 'Cofnij o jedna ramkę', accelerator: 'CmdOrCtrl+Left', click: () => send('menu:rewind') },
        { label: 'Nowa gałąź czasu', accelerator: 'CmdOrCtrl+B', click: () => send('menu:fork') },
        { label: 'Reset scenariusza', accelerator: 'CmdOrCtrl+R', click: () => send('menu:reset') },
      ],
    },
    {
      label: 'Widok',
      submenu: [
        { role: 'reload', label: 'Odśwież' },
        { role: 'toggleDevTools', label: 'Narzędzia deweloperskie' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Rozmiar domyślny' },
        { role: 'zoomIn', label: 'Powiększ' },
        { role: 'zoomOut', label: 'Pomniejsz' },
        { role: 'togglefullscreen', label: 'Pełny ekran' },
      ],
    },
    {
      label: 'Pomoc',
      submenu: [
        { label: 'Instrukcja obsługi', click: () => send('menu:help') },
        { label: 'Ustawienia AI', click: () => send('menu:settings') },
        {
          label: 'Katalog danych',
          click: () => void shell.openPath(app.getPath('userData')),
        },
        { type: 'separator' },
        {
          label: 'O programie',
          click: () => {
            void dialog.showMessageBox(mainWindow ?? undefined!, {
              type: 'info',
              title: 'PARADOX',
              message: `PARADOX — AI Reality Engine\nWersja ${app.getVersion()}`,
              detail:
                'Nauka przedmiotów ścisłych przez deterministyczne symulacje i porownywanie alternatywnych rzeczywistości.\n\n' +
                'Obliczenia naukowe są wykonywane niezależnie od AI. Każda odpowiedź modelu językowego jest walidowana względem wyników silnika.',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function send(channel: string): void {
  mainWindow?.webContents.send(channel);
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/**
 * Tryb nagrywania filmu demonstracyjnego.
 *
 * Prowadzi aplikacje przez scenariusz pokazu i zapisuje kolejne klatki.
 * Skladanie pliku MP4 odbywa sie poza Electronem, w skrypcie wywolujacym.
 */
if (process.env.PARADOX_DEMO_VIDEO) {
  const katalogKlatek = process.env.PARADOX_DEMO_VIDEO;
  const fps = Number(process.env.PARADOX_DEMO_FPS ?? 8);

  app.whenReady().then(() => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      for (let i = 0; i < 300 && (!mainWindow || mainWindow.webContents.isLoading()); i++) {
        await wait(100);
      }
      if (!mainWindow) {
        process.stdout.write('DEMO_BLAD brak okna\n');
        app.exit(1);
        return;
      }
      mainWindow.focus();
      await wait(1500);

      const { nagraj, czasScenariusza } = await import('./demo');
      process.stdout.write(`DEMO_START czas scenariusza ${czasScenariusza().toFixed(0)} s\n`);
      const wynik = await nagraj(mainWindow, katalogKlatek, fps, (s) => process.stdout.write(`${s}\n`));
      process.stdout.write(
        `DEMO_GOTOWE ${JSON.stringify({ klatki: wynik.klatki, sekundy: +wynik.sekundy.toFixed(2), fps: +wynik.fps.toFixed(3) })}\n`
      );
      app.exit(0);
    };
    void run().catch((e: Error) => {
      process.stdout.write(`DEMO_BLAD ${e.message}\n`);
      app.exit(1);
    });
  });
}

/**
 * Tryb zrzutów ekranu.
 *
 * Uruchamia kolejne scenariusze i panele, czeka na ustabilizowanie obrazu
 * i zapisuje pliki PNG. Uzywane do weryfikacji wizualnej oraz do
 * przygotowania materialow dokumentacyjnych.
 */
if (process.env.PARADOX_SCREENSHOT) {
  const outDir = process.env.PARADOX_SCREENSHOT;

  interface Shot {
    name: string;
    world: string;
    scenario: string;
    panel: string;
    /** Ile sekund symulacji przewinac przed zrzutem. */
    simSeconds: number;
    /** Dodatkowe polecenie wykonywane w oknie przed zrzutem. */
    extra?: string;
  }

  const SHOTS: Shot[] = [
    { name: '01-kolonia-marsjanska', world: 'mars', scenario: 'mars-baseline', panel: 'ai', simSeconds: 2.4 * 88775 },
    { name: '02-wykresy-i-galezie', world: 'mars', scenario: 'mars-storm', panel: 'charts', simSeconds: 3.6 * 88775 },
    {
      name: '03-lustro-bledow',
      world: 'mars',
      scenario: 'mars-baseline',
      panel: 'mirror',
      simSeconds: 0.6 * 88775,
      extra: `await s().runMirrorAxis('solar-always-on', 10 * 88775)`,
    },
    { name: '04-odczyty', world: 'mars', scenario: 'mars-leak', panel: 'metrics', simSeconds: 1.5 * 88775 },
    { name: '05-laboratorium-obwodow', world: 'circuits', scenario: 'circ-rc', panel: 'charts', simSeconds: 0.4 },
    { name: '06-prostownik', world: 'circuits', scenario: 'circ-rectifier', panel: 'ai', simSeconds: 0.12 },
    { name: '07-zarowki-rownolegle', world: 'circuits', scenario: 'circ-lamps', panel: 'metrics', simSeconds: 0.05 },
    {
      name: '08-lustro-obwody',
      world: 'circuits',
      scenario: 'circ-divider',
      panel: 'mirror',
      simSeconds: 0.02,
      extra: `await s().runMirrorAxis('current-consumed', 0.3)`,
    },
    { name: '09-generator-misji', world: 'mars', scenario: 'mars-baseline', panel: 'generator', simSeconds: 0.2 * 88775 },
    { name: '10-dziennik', world: 'mars', scenario: 'mars-storm', panel: 'log', simSeconds: 4.2 * 88775 },
  ];

  app.whenReady().then(() => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      await fs.mkdir(outDir, { recursive: true });
      // Czekamy na wczytanie interfejsu.
      for (let i = 0; i < 200 && (!mainWindow || mainWindow.webContents.isLoading()); i++) await wait(100);
      if (!mainWindow) {
        process.stdout.write('PARADOX_SHOT_FAIL brak okna\n');
        app.exit(1);
        return;
      }
      await wait(1200);

      for (const shot of SHOTS) {
        await mainWindow.webContents.executeJavaScript(`(async () => {
          const s = () => window.__paradoxStore.getState();
          s().setRunning(false);
          s().selectScenario(${JSON.stringify(shot.world)}, ${JSON.stringify(shot.scenario)});
          s().setPanel(${JSON.stringify(shot.panel)});
          await new Promise((r) => setTimeout(r, 180));
          s().engine.advanceTo(${shot.simSeconds});
          s().bump();
          ${shot.extra ? `${shot.extra};` : ''}
          await new Promise((r) => setTimeout(r, 120));
          return true;
        })()`);
        // Potwierdzamy, ze okno faktycznie pokazuje zadane ujecie.
        // Bez tego sprawdzenia zdarzalo sie zapisac obraz poprzedniego kroku.
        let zgodne = false;
        for (let proba = 0; proba < 40 && !zgodne; proba++) {
          await wait(150);
          zgodne = (await mainWindow.webContents.executeJavaScript(
            `(() => {
              const s = window.__paradoxStore.getState();
              return s.engine.scenario.id === ${JSON.stringify(shot.scenario)}
                && s.panel === ${JSON.stringify(shot.panel)};
            })()`
          )) as boolean;
        }
        if (!zgodne) process.stdout.write(`PARADOX_SHOT_UWAGA ${shot.name}: stan niezgodny z ujeciem\n`);

        // Kilka klatek animacji, zeby widok 3D ustabilizowal obraz.
        await wait(900);
        // Pierwsze pobranie odswieza bufor okna, drugie zwraca aktualny obraz.
        await mainWindow.capturePage();
        await wait(200);
        const image = await mainWindow.capturePage();
        const file = path.join(outDir, `${shot.name}.png`);
        await fs.writeFile(file, image.toPNG());
        process.stdout.write(`PARADOX_SHOT ${shot.name} ${(image.toPNG().length / 1024).toFixed(0)}kB\n`);
      }
      process.stdout.write('PARADOX_SHOT_DONE\n');
      app.exit(0);
    };
    void run().catch((e: Error) => {
      process.stdout.write(`PARADOX_SHOT_FAIL ${e.message}\n`);
      app.exit(1);
    });
  });
}

/**
 * Tryb testu uruchomieniowego.
 *
 * Nie wystarczy, żeby okno się otworzylo — sprawdzamy, czy interfejs
 * faktycznie się zbudowal (szkielet, widok 3D, panele), czy symulacja
 * liczy kolejne ramki i czy w konsoli okna nie pojawily się błędy.
 */
if (process.env.PARADOX_SMOKE_TEST === '1') {
  const consoleErrors: string[] = [];

  app.whenReady().then(() => {
    const started = Date.now();
    const attach = setInterval(() => {
      if (!mainWindow) return;
      clearInterval(attach);
      mainWindow.webContents.on('console-message', (_e, level, message) => {
        if (level >= 2) consoleErrors.push(message);
      });
    }, 50);

    const check = setInterval(async () => {
      if (!mainWindow) return;
      if (Date.now() - started > 45_000) {
        clearInterval(check);
        process.stdout.write('PARADOX_SMOKE_TIMEOUT\n');
        app.exit(2);
        return;
      }
      if (mainWindow.webContents.isLoading()) return;
      clearInterval(check);

      try {
        // Dajemy interfejsowi chwile na pierwsze klatki symulacji.
        await mainWindow.webContents.executeJavaScript(
          `new Promise((r) => { const s = window.__paradoxStore; if (s) s.getState().setRunning(true); setTimeout(r, 1500); })`
        );
        const probe = (await mainWindow.webContents.executeJavaScript(`(() => {
          const s = window.__paradoxStore ? window.__paradoxStore.getState() : null;
          return {
            app: document.querySelectorAll('.app').length,
            canvas: document.querySelectorAll('.viewport canvas').length,
            tabs: document.querySelectorAll('.tabs .tab').length,
            params: document.querySelectorAll('.param').length,
            statusCells: document.querySelectorAll('.statusbar .cell').length,
            frames: s ? s.engine.timeline.frames.length : -1,
            simTime: s ? s.engine.timeline.currentFrame.t : -1,
            world: s ? s.engine.world.id : 'brak',
            worlds: window.__paradoxWorlds ?? -1,
          };
        })()`)) as Record<string, number | string>;

        const problems: string[] = [];
        if (Number(probe.app) < 1) problems.push('brak szkieletu interfejsu');
        if (Number(probe.canvas) < 1) problems.push('brak kanwy widoku 3D');
        if (Number(probe.tabs) < 5) problems.push('brak zakładek panelu prawego');
        if (Number(probe.params) < 3) problems.push('brak kontrolek parametrów');
        if (Number(probe.statusCells) < 4) problems.push('brak paska statusu');
        if (Number(probe.frames) < 2) problems.push('symulacja nie policzyla kolejnych ramek');
        if (Number(probe.simTime) <= 0) problems.push('czas symulacji nie ruszyl');
        if (consoleErrors.length) problems.push(`błędy konsoli: ${consoleErrors.slice(0, 3).join(' | ')}`);

        process.stdout.write(`PARADOX_SMOKE_PROBE ${JSON.stringify(probe)}\n`);
        if (problems.length) {
          process.stdout.write(`PARADOX_SMOKE_FAIL ${problems.join('; ')}\n`);
          app.exit(3);
        } else {
          process.stdout.write(`PARADOX_SMOKE_OK ${Date.now() - started}ms\n`);
          app.exit(0);
        }
      } catch (e) {
        process.stdout.write(`PARADOX_SMOKE_FAIL ${(e as Error).message}\n`);
        app.exit(4);
      }
    }, 200);
  });
}
