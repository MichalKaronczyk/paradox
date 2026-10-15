/**
 * Nagranie filmu demonstracyjnego z działającej aplikacji.
 *
 * Electron przechodzi przez scenariusz pokazu i zapisuje klatki, a ffmpeg
 * składa z nich plik MP4. Film pokazuje wyłącznie rzeczywiste działanie
 * programu — nie ma w nim żadnych nagrań zastępczych ani animacji
 * przygotowanych poza aplikacją.
 *
 * Uruchomienie: node scripts/demo-video.mjs [plik wyjściowy]
 * Wymaga: ffmpeg w ścieżce systemowej.
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, statSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const wyjscie = path.resolve(root, process.argv[2] ?? 'docs/film/PARADOX_prezentacja.mp4');
const katalogKlatek = path.join(root, 'dist', 'klatki-demo');
const FPS_DOCELOWE = 8;

// --- Sprawdzenia wstępne ---------------------------------------------------

if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) {
  console.error('Brak ffmpeg w ścieżce systemowej. Zainstaluj ffmpeg i uruchom ponownie.');
  process.exit(1);
}
if (!existsSync(path.join(root, 'dist', 'electron', 'main.cjs'))) {
  console.error('Brak zbudowanej aplikacji. Uruchom najpierw: npm run build');
  process.exit(1);
}

rmSync(katalogKlatek, { recursive: true, force: true });
mkdirSync(katalogKlatek, { recursive: true });
mkdirSync(path.dirname(wyjscie), { recursive: true });

// --- Nagranie klatek -------------------------------------------------------

console.log('— Nagrywanie scenariusza —');

const electron = spawn(electronPath, [path.join(root, 'dist', 'electron', 'main.cjs')], {
  env: {
    ...process.env,
    PARADOX_DEMO_VIDEO: katalogKlatek,
    PARADOX_DEMO_FPS: String(FPS_DOCELOWE),
    ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stdout = '';
let stderr = '';
electron.stdout.on('data', (d) => {
  const s = d.toString();
  stdout += s;
  for (const linia of s.split('\n')) {
    if (linia.startsWith('DEMO_KROK')) console.log(`  ${linia.replace('DEMO_KROK ', '')}`);
    else if (linia.startsWith('DEMO_BLAD')) console.error(`  ${linia}`);
    else if (linia.startsWith('DEMO_START')) console.log(`  ${linia.replace('DEMO_START ', '')}`);
  }
});
electron.stderr.on('data', (d) => (stderr += d.toString()));

const kodElectron = await new Promise((r) => electron.on('close', r));

const podsumowanie = stdout.match(/DEMO_GOTOWE (.*)/);
if (kodElectron !== 0 || !podsumowanie) {
  console.error(`\nNagranie nie powiodło się (kod ${kodElectron}).`);
  if (stderr.trim()) console.error(stderr.split('\n').slice(0, 20).join('\n'));
  process.exit(1);
}

const { klatki, sekundy, fps } = JSON.parse(podsumowanie[1]);
console.log(`\n  Zarejestrowano ${klatki} klatek w ${sekundy} s (${fps} kl./s).`);

const naDysku = readdirSync(katalogKlatek).filter((f) => f.endsWith('.jpg')).length;
if (naDysku < 10) {
  console.error('Zapisano zbyt mało klatek — przerywam.');
  process.exit(1);
}

// --- Złożenie pliku MP4 ----------------------------------------------------

console.log('\n— Składanie pliku MP4 —');

const argumenty = [
  '-y',
  '-hide_banner',
  '-loglevel', 'error',
  // Tempo odtwarzania zgodne z rzeczywistym tempem przechwytywania,
  // dzięki czemu film trwa dokładnie tyle, co nagrany pokaz.
  '-framerate', String(fps),
  '-i', path.join(katalogKlatek, 'k%05d.jpg'),
  // Cicha ścieżka dźwiękowa — część odtwarzaczy wymaga strumienia audio.
  '-f', 'lavfi',
  '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
  '-shortest',
  '-vf', 'scale=1920:1080:flags=lanczos,format=yuv420p',
  '-c:v', 'libx264',
  '-preset', 'slow',
  '-crf', '20',
  '-profile:v', 'high',
  '-level', '4.0',
  '-r', '25',
  '-c:a', 'aac',
  '-b:a', '96k',
  '-movflags', '+faststart',
  '-metadata', 'title=PARADOX — AI Reality Engine',
  '-metadata', 'comment=Nagranie z działającej aplikacji',
  wyjscie,
];

const ff = spawn('ffmpeg', argumenty, { stdio: ['ignore', 'inherit', 'inherit'] });
const kodFfmpeg = await new Promise((r) => ff.on('close', r));

if (kodFfmpeg !== 0) {
  console.error(`ffmpeg zakończył się błędem (kod ${kodFfmpeg}).`);
  process.exit(1);
}

rmSync(katalogKlatek, { recursive: true, force: true });

const rozmiar = statSync(wyjscie).size;
const minuty = Math.floor(sekundy / 60);
const reszta = Math.round(sekundy % 60);

console.log('\n— Wynik —');
console.log(`  Plik:     ${wyjscie}`);
console.log(`  Długość:  ${minuty}:${String(reszta).padStart(2, '0')}`);
console.log(`  Rozmiar:  ${(rozmiar / 1024 / 1024).toFixed(1)} MB`);
console.log(`  Format:   MP4, 1920x1080, H.264`);
if (sekundy > 300) {
  console.warn('\n  UWAGA: film przekracza pięć minut — skróć scenariusz w electron/demo.ts.');
}
