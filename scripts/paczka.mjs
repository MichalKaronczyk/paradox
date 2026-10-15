/**
 * Złożenie paczki zgłoszeniowej do konkursu.
 *
 * Tworzy katalog `PARADOX_KONKURS_2026` o strukturze zalecanej przez
 * organizatora, kopiuje gotowe artefakty i pakuje kod źródłowy.
 *
 * Uruchomienie: node scripts/paczka.mjs [katalog docelowy]
 *
 * Wymaga wcześniejszego wykonania:
 *   npm run dist:win            (aplikacja Windows)
 *   node scripts/make-pdf.mjs   (dokumenty PDF)
 *   node scripts/demo-video.mjs (film)
 */

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cel = path.resolve(root, process.argv[2] ?? 'PARADOX_KONKURS_2026');

const braki = [];
const zrobione = [];

function katalog(...czesci) {
  const p = path.join(cel, ...czesci);
  mkdirSync(p, { recursive: true });
  return p;
}

function kopiuj(zrodlo, docelowyKatalog, opis, nowaNazwa) {
  const pelne = path.join(root, zrodlo);
  if (!existsSync(pelne)) {
    braki.push(`${opis} — brak pliku ${zrodlo}`);
    return false;
  }
  const nazwa = nowaNazwa ?? path.basename(zrodlo);
  copyFileSync(pelne, path.join(docelowyKatalog, nazwa));
  const mb = statSync(pelne).size / 1024 / 1024;
  zrobione.push(`${opis} (${mb >= 1 ? `${mb.toFixed(1)} MB` : `${(mb * 1024).toFixed(0)} kB`})`);
  return true;
}

rmSync(cel, { recursive: true, force: true });
mkdirSync(cel, { recursive: true });

// --- 01 Dokumenty zgłoszeniowe -------------------------------------------

const d01 = katalog('01_Dokumenty');
writeFileSync(
  path.join(d01, 'DO_UZUPELNIENIA.txt'),
  `DOKUMENTY DO SAMODZIELNEGO WYPEŁNIENIA I PODPISANIA
====================================================

Tych dwóch dokumentów nie da się przygotować automatycznie — wymagają
Waszych danych osobowych i odręcznego podpisu.

1. KARTA ZGŁOSZENIA
   Pobierz formularz ze strony konkursu, wypełnij i podpisz:
     - nazwa i adres szkoły,
     - imiona i nazwiska wszystkich uczestników,
     - adresy e-mail i numery telefonów,
     - dane rodziców lub opiekunów prawnych (dla osób niepełnoletnich),
     - imię i nazwisko opiekuna merytorycznego.
   Zeskanuj do PDF i zapisz w tym katalogu jako: Karta_zgloszenia.pdf

2. KLAUZULA INFORMACYJNA (dane osobowe)
   Pobierz wzór ze strony konkursu, wypełnij, podpisz, zeskanuj.
   Zapisz w tym katalogu jako: Klauzula_informacyjna.pdf

Oba formularze znajdują się na stronie konkursu Wydziału Informatyki
Uniwersytetu w Białymstoku, w sekcji z regulaminem.

Po dodaniu tych dwóch plików paczka jest kompletna.

ADRES WYSYŁKI
=============
Całość umieść w chmurze (Google Drive lub OneDrive), udostępnij link
i wyślij go na adres: informatyka_konkurs@uwb.edu.pl
`,
  'utf8'
);
zrobione.push('01_Dokumenty — instrukcja uzupełnienia');

// --- 02 Kod źródłowy ------------------------------------------------------

const d02 = katalog('02_Kod_zrodlowy');
const archiwum = path.join(d02, 'PARADOX_source.zip');
const wykluczenia = [
  'node_modules/*', 'dist/*', 'release/*', '.git/*',
  'PARADOX_KONKURS_2026/*', 'docs/pdf/*', 'docs/film/*', '*.DS_Store',
];
const zip = spawnSync(
  'zip',
  ['-r', '-q', '-9', archiwum, '.', '-x', ...wykluczenia],
  { cwd: root }
);
if (zip.status === 0 && existsSync(archiwum)) {
  zrobione.push(`02_Kod_zrodlowy — PARADOX_source.zip (${(statSync(archiwum).size / 1024 / 1024).toFixed(1)} MB)`);
} else {
  braki.push('02_Kod_zrodlowy — nie udało się spakować kodu źródłowego');
}

// --- 03 Aplikacja ---------------------------------------------------------

const d03 = katalog('03_Aplikacja');
kopiuj('release/PARADOX-1.0.0-x64.exe', d03, '03_Aplikacja — instalator', 'PARADOX_setup.exe');
kopiuj('release/PARADOX-1.0.0-portable.exe', d03, '03_Aplikacja — wersja przenośna', 'PARADOX_portable.exe');
kopiuj('release/PARADOX-1.0.0-x64.zip', d03, '03_Aplikacja — archiwum', 'PARADOX_windows_x64.zip');
writeFileSync(
  path.join(d03, 'JAK_URUCHOMIC.txt'),
  `PARADOX — szybki start
======================

Najprościej: uruchom PARADOX_setup.exe i przejdź przez instalator.
Bez instalacji: uruchom PARADOX_portable.exe.

Windows pokaże ostrzeżenie "Nieznany wydawca" — aplikacja nie ma płatnego
podpisu cyfrowego. Kliknij "Więcej informacji", potem "Uruchom mimo to".

Wymagania: Windows 10 lub nowszy (64-bit), 4 GB RAM, karta graficzna
z obsługą WebGL. Połączenie z internetem NIE jest potrzebne.

Po starcie naciśnij spację, żeby uruchomić symulację.

Pełny opis: 04_Instrukcje/Uruchomienie.pdf oraz 04_Instrukcje/Obsluga.pdf
`,
  'utf8'
);

// --- 04 Instrukcje --------------------------------------------------------

const d04 = katalog('04_Instrukcje');
kopiuj('docs/pdf/Kompilacja.pdf', d04, '04_Instrukcje — kompilacja');
kopiuj('docs/pdf/Uruchomienie.pdf', d04, '04_Instrukcje — uruchomienie');
kopiuj('docs/pdf/Obsluga.pdf', d04, '04_Instrukcje — obsługa');

// --- 05 Film --------------------------------------------------------------

const d05 = katalog('05_Film');
kopiuj('docs/film/PARADOX_prezentacja.mp4', d05, '05_Film — prezentacja');

// --- 06 Opis funkcjonalności ---------------------------------------------

const d06 = katalog('06_Opis');
kopiuj('docs/pdf/Opis_funkcjonalnosci.pdf', d06, '06_Opis — opis funkcjonalności');

// --- 07 Dokumentacja dodatkowa (nieobowiązkowa) --------------------------

const d07 = katalog('07_Dokumentacja_dodatkowa');
for (const [plik, opis] of [
  ['docs/pdf/Zadanie_techniczne.pdf', 'zadanie techniczne'],
  ['docs/pdf/Architektura.pdf', 'architektura'],
  ['docs/pdf/Model_marsjanski.pdf', 'model kolonii'],
  ['docs/pdf/Model_obwodow.pdf', 'model obwodów'],
  ['docs/pdf/Wyniki_testow.pdf', 'wyniki testów'],
  ['docs/pdf/Rozbudowa.pdf', 'rozbudowa o nowe dziedziny'],
  ['docs/pdf/Materialy_konkursowe.pdf', 'materiały konkursowe'],
]) {
  kopiuj(plik, d07, `07_Dokumentacja — ${opis}`);
}

const dZrzuty = katalog('07_Dokumentacja_dodatkowa', 'Zrzuty_ekranu');
const zrodloZrzutow = path.join(root, 'docs', 'zrzuty');
let liczbaZrzutow = 0;
if (existsSync(zrodloZrzutow)) {
  for (const f of readdirSync(zrodloZrzutow)) {
    if (!f.endsWith('.png')) continue;
    copyFileSync(path.join(zrodloZrzutow, f), path.join(dZrzuty, f));
    liczbaZrzutow += 1;
  }
}
if (liczbaZrzutow) zrobione.push(`07_Dokumentacja — zrzuty ekranu (${liczbaZrzutow} plików)`);
else braki.push('07_Dokumentacja — brak zrzutów ekranu');

// --- Spis treści paczki ---------------------------------------------------

writeFileSync(
  path.join(cel, '00_SPIS_TRESCI.txt'),
  `PARADOX — AI Reality Engine
Zgłoszenie konkursowe 2026

ZAWARTOŚĆ PACZKI
================

01_Dokumenty/
    DO_UZUPELNIENIA.txt      instrukcja — karta zgłoszenia i klauzula
                             wymagają Waszych danych i podpisu

02_Kod_zrodlowy/
    PARADOX_source.zip       pełny kod źródłowy (53 pliki, ~12 300 linii)
                             wraz z testami i dokumentacją

03_Aplikacja/
    PARADOX_setup.exe        instalator Windows 64-bit
    PARADOX_portable.exe     wersja przenośna, bez instalacji
    PARADOX_windows_x64.zip  archiwum do ręcznego rozpakowania
    JAK_URUCHOMIC.txt        szybki start

04_Instrukcje/
    Kompilacja.pdf           technologie, zależności, polecenia budowy
    Uruchomienie.pdf         uruchomienie i wymagania sprzętowe
    Obsluga.pdf              pełna instrukcja obsługi programu

05_Film/
    PARADOX_prezentacja.mp4  nagranie z działającej aplikacji

06_Opis/
    Opis_funkcjonalnosci.pdf jedna strona: problem, rozwiązanie, AI, wyróżniki

07_Dokumentacja_dodatkowa/   materiały nieobowiązkowe
    Zadanie_techniczne.pdf   dokument nadrzędny projektu
    Architektura.pdf         moduły, kontrakty, decyzje projektowe
    Model_marsjanski.pdf     równania, stałe i ich źródła
    Model_obwodow.pdf        solver MNA i weryfikacja wobec teorii
    Wyniki_testow.pdf        raport z 223 testów
    Rozbudowa.pdf            jak dodać nową dziedzinę nauki
    Materialy_konkursowe.pdf scenariusz pokazu, zastosowanie dydaktyczne
    Zrzuty_ekranu/           10 zrzutów z działającej aplikacji

O PROJEKCIE
===========
PARADOX pozwala uczniowi sprawdzić własne błędne założenie, uruchamiając
świat, w którym to założenie byłoby prawdą — i pokazując liczbami, kiedy
ten świat przestaje działać.

Dwa środowiska: kolonia marsjańska (20 równań różniczkowych, metoda RK4)
i laboratorium obwodów elektrycznych (zmodyfikowana analiza węzłowa).
Dwanaście osi błędów poznawczych. 223 testy zaliczone.

Obliczenia naukowe są wykonywane całkowicie niezależnie od AI; każda
odpowiedź modelu jest walidowana wobec wyników silnika.
`,
  'utf8'
);

// --- Podsumowanie ---------------------------------------------------------

console.log('— Złożono —');
for (const z of zrobione) console.log(`  OK   ${z}`);
if (braki.length) {
  console.log('\n— Brakuje —');
  for (const b of braki) console.log(`  BRAK ${b}`);
}

function rozmiarKatalogu(dir) {
  let suma = 0;
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    suma += f.isDirectory() ? rozmiarKatalogu(p) : statSync(p).size;
  }
  return suma;
}

console.log(`\nPaczka: ${cel}`);
console.log(`Rozmiar całości: ${(rozmiarKatalogu(cel) / 1024 / 1024).toFixed(0)} MB`);
console.log(
  braki.length
    ? `\nUzupełnij brakujące pozycje i uruchom ponownie.`
    : `\nPaczka kompletna poza dwoma dokumentami do podpisu (01_Dokumenty).`
);
