# PARADOX — instrukcja kompilacji

Dokument opisuje, jak zbudować aplikację ze źródeł: wymagane technologie,
zależności i konkretne polecenia.

---

## 1. Wymagane oprogramowanie

| Składnik | Wersja minimalna | Uwagi |
|---|---|---|
| **Node.js** | 20.0 (zalecana 22 lub nowsza) | zawiera menedżer pakietów npm |
| **npm** | 10.0 | instalowany razem z Node.js |
| Git | dowolna | opcjonalnie, do pobrania repozytorium |

Node.js do pobrania ze strony **nodejs.org** (wersja LTS). Sprawdzenie wersji:

```bash
node --version
npm --version
```

Aplikację zbudowano i przetestowano na Node.js 25.9 oraz npm 11.12.
Nie są potrzebne żadne inne narzędzia systemowe — kompilatory C++, Python,
Visual Studio Build Tools ani środowisko .NET.

---

## 2. Technologie użyte w projekcie

| Warstwa | Technologia | Rola |
|---|---|---|
| Język | TypeScript 5.9 (tryb `strict`) | cały kod źródłowy |
| Powłoka desktopowa | Electron 32 | okno aplikacji, dostęp do dysku |
| Interfejs | React 18 | panele, kontrolki, zakładki |
| Grafika 3D | Three.js 0.169 | widoki kolonii i obwodu |
| Stan aplikacji | Zustand 5 | magazyn stanu interfejsu |
| Budowa okna | Vite 5 | kompilacja i łączenie zasobów |
| Budowa procesu głównego | esbuild 0.24 | jeden plik CommonJS |
| Testy | Vitest 2 | 223 przypadki testowe |
| Pakowanie | electron-builder 25 | instalator i wersja przenośna |

Silnik numeryczny, solver obwodów, oś czasu, Lustro błędów, warstwa AI
i generator misji są napisane **w całości od zera** — bez bibliotek
obliczeniowych, matematycznych ani wykresowych.

---

## 3. Instalacja zależności

W katalogu projektu:

```bash
npm install
```

Polecenie pobiera zależności wymienione w `package.json` (około 360 pakietów,
w tym binaria Electrona — pierwsze pobranie zajmuje kilka minut).

Jeżeli pobieranie Electrona blokuje zapora sieciowa, można wskazać serwer
lustrzany:

```bash
# Windows PowerShell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install
```

---

## 4. Budowa aplikacji

### 4.1 Pełna weryfikacja (zalecana)

```bash
npm run verify
```

Wykonuje kolejno: sprawdzenie typów → testy → budowę → test uruchomieniowy.
Oczekiwany wynik:

```
Tests  223 passed (223)
Aplikacja uruchomila sie poprawnie i wczytala interfejs w ~1800 ms.
```

### 4.2 Sama budowa

```bash
npm run build
```

Tworzy katalog `dist/`:

```
dist/
  renderer/        okno aplikacji (HTML, CSS, JavaScript)
  electron/
    main.cjs       proces główny
    preload.cjs    most między procesem głównym a oknem
```

### 4.3 Instalator i wersja przenośna dla Windows

```bash
npm run dist:win
```

Tworzy katalog `release/`:

| Plik | Opis |
|---|---|
| `PARADOX-1.0.0-x64.exe` | instalator NSIS (79 MB) |
| `PARADOX-1.0.0-portable.exe` | wersja przenośna (79 MB) |
| `PARADOX-1.0.0-x64.zip` | archiwum (108 MB) |
| `win-unpacked/` | rozpakowana aplikacja |

Budowa dla Windows działa również na macOS i Linuksie — electron-builder
pobiera wtedy automatycznie potrzebne narzędzia (Wine i NSIS). Pierwsze
uruchomienie wymaga połączenia z internetem i zajmuje kilka minut.

---

## 5. Wszystkie dostępne polecenia

| Polecenie | Działanie |
|---|---|
| `npm run dev` | tryb deweloperski: serwer Vite + Electron z przeładowaniem na gorąco |
| `npm run build` | budowa okna i procesu głównego |
| `npm test` | zestaw testów (223 przypadki, około 6 s) |
| `npm run test:watch` | testy w trybie ciągłym |
| `npm run typecheck` | sprawdzenie typów bez budowania |
| `npm run test:smoke` | test uruchomieniowy zbudowanej aplikacji |
| `npm run verify` | typy + testy + budowa + test uruchomieniowy |
| `npm run dist:win` | instalator, wersja przenośna i archiwum dla Windows |
| `npm run dist:win:dir` | sama rozpakowana aplikacja Windows (szybsze) |
| `npm run dist:mac` | rozpakowana aplikacja macOS |
| `node scripts/make-icon.mjs` | wygenerowanie ikony aplikacji |
| `node scripts/screenshots.mjs` | zrzuty ekranu z działającej aplikacji |
| `node scripts/demo-video.mjs` | nagranie filmu demonstracyjnego (wymaga ffmpeg) |
| `node scripts/make-pdf.mjs` | konwersja dokumentacji na PDF |

---

## 6. Struktura kodu źródłowego

```
src/
  core/              silnik — niezależny od AI i od interfejsu
    types.ts         kontrakty danych: jedyne granice międzymodułowe
    numeric.ts       RK4, eliminacja Gaussa, generator deterministyczny
    timeline.ts      oś czasu jako drzewo gałęzi
    engine.ts        pętla symulacji, zdarzenia, cele misji
    mirror.ts        Misconception Mirror
    registry.ts      rejestr światów ze sprawdzaniem kontraktu
    constants.ts     stałe fizyczne i tabelaryczne
  worlds/
    mars/            model kolonii marsjańskiej (20 równań, RK4)
    circuits/        solver MNA i biblioteka ośmiu topologii
  ai/
    context.ts       budowa kontekstu ze stanu silnika
    knowledge.ts     baza wiedzy dziedzinowej
    local.ts         silnik lokalny (tryb bez internetu)
    validator.ts     walidacja liczb i eksperymentów
    provider.ts      interfejs dostawców + wymienny transport
    providers/       Groq, OpenRouter, Gemini, Ollama, serwer własny
    tutor.ts         orkiestracja warstwy AI
    generator.ts     generator misji z tekstu
  ui/
    app.tsx          szkielet, skróty klawiszowe, menu
    store.ts         magazyn stanu interfejsu
    components/      14 komponentów paneli
    render3d/        widoki 3D obu światów
    styles/app.css   system wizualny
  persistence/
    experiment.ts    format pliku .paradox.json
    store.ts         magazyn: pliki (Electron) lub localStorage
electron/
  main.ts            proces główny, menu, IPC, pośrednictwo AI
  preload.ts         most do okna
tests/               9 plików, 223 przypadki
scripts/             budowa, testy, ikona, zrzuty, film, PDF
docs/                dokumentacja
```

**53 pliki źródłowe, około 12 300 linii kodu.**

---

## 7. Rozwiązywanie problemów

**`npm install` kończy się błędem pobierania Electrona.**
Ustaw serwer lustrzany (punkt 3) albo sprawdź połączenie z internetem.

**`npm run dist:win` na macOS lub Linuksie prosi o Wine.**
electron-builder pobiera Wine automatycznie przy pierwszym uruchomieniu.
Jeżeli pobieranie nie powiodło się, zbuduj samą aplikację poleceniem
`npm run dist:win:dir`.

**Testy nie przechodzą po zmianie kodu.**
Uruchom `npm run typecheck` — większość problemów ujawnia się już na poziomie
typów. Komunikaty testów podają konkretną wartość oczekiwaną i otrzymaną.

**Aplikacja nie uruchamia się po `npm run build`.**
Sprawdź, czy istnieją pliki `dist/electron/main.cjs`, `dist/electron/preload.cjs`
i `dist/renderer/index.html`. Polecenie `npm run test:smoke` weryfikuje to
automatycznie i wypisuje, czego brakuje.
