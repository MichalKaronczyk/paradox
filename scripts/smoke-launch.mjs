/**
 * Test uruchomieniowy aplikacji.
 *
 * Startuje zbudowana wersje Electrona w trybie PARADOX_SMOKE_TEST, czeka na
 * potwierdzenie, ze okno wczytalo interfejs, i sprawdza kod wyjscia.
 * Dodatkowo weryfikuje obecnosc wszystkich artefaktow buildu.
 *
 * Uruchomienie: npm run test:smoke  (wymaga wcześniejszego `npm run build`)
 */

import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const REQUIRED = [
  'dist/electron/main.cjs',
  'dist/electron/preload.cjs',
  'dist/renderer/index.html',
];

let failures = 0;

console.log('— Sprawdzenie artefaktow buildu —');
for (const rel of REQUIRED) {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) {
    console.error(`  BRAK: ${rel}`);
    failures++;
  } else {
    const kb = (statSync(abs).size / 1024).toFixed(1);
    console.log(`  OK:   ${rel} (${kb} kB)`);
  }
}

if (failures) {
  console.error('\nTest uruchomieniowy przerwany — brakuje plikow. Uruchom `npm run build`.');
  process.exit(1);
}

const headless = !process.env.DISPLAY && process.platform === 'linux';
const electronPath = (await import('electron')).default;

console.log('\n— Uruchomienie aplikacji —');

const args = [path.join(root, 'dist', 'electron', 'main.cjs')];
if (headless) args.unshift('--headless');

const child = spawn(electronPath, args, {
  env: {
    ...process.env,
    PARADOX_SMOKE_TEST: '1',
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (d) => {
  stdout += d.toString();
  process.stdout.write(`  ${d.toString().trimEnd()}\n`);
});
child.stderr.on('data', (d) => {
  stderr += d.toString();
});

const timeout = setTimeout(() => {
  console.error('  Limit czasu 60 s przekroczony — zabijam proces.');
  child.kill('SIGKILL');
}, 60_000);

const code = await new Promise((resolve) => {
  child.on('close', (c) => {
    clearTimeout(timeout);
    resolve(c);
  });
});

const ok = stdout.includes('PARADOX_SMOKE_OK') && code === 0;
const probeLine = stdout.match(/PARADOX_SMOKE_PROBE (.*)/);
if (probeLine) {
  const probe = JSON.parse(probeLine[1]);
  console.log('\n— Stan interfejsu po starcie —');
  console.log(`  szkielet: ${probe.app}, kanwa 3D: ${probe.canvas}, zakladki: ${probe.tabs}`);
  console.log(`  kontrolki parametrow: ${probe.params}, komorki statusu: ${probe.statusCells}`);
  console.log(`  swiat: ${probe.world}, zarejestrowanych swiatow: ${probe.worlds}`);
  console.log(`  ramek historii: ${probe.frames}, czas symulacji: ${probe.simTime} s`);
}

console.log('\n— Wynik —');
if (ok) {
  const match = stdout.match(/PARADOX_SMOKE_OK (\d+)ms/);
  console.log(`  Aplikacja uruchomila sie poprawnie i wczytala interfejs w ${match ? match[1] : '?'} ms.`);
  console.log(`  Kod wyjscia: ${code}.`);
  process.exit(0);
} else {
  console.error(`  Uruchomienie nie powiodlo sie. Kod wyjscia: ${code}.`);
  if (stderr.trim()) console.error(`  stderr:\n${stderr.split('\n').slice(0, 40).map((l) => `    ${l}`).join('\n')}`);
  process.exit(1);
}
