# PARADOX — AI Reality Engine

Aplikacja desktopowa do nauki przedmiotów ścisłych przez interaktywne symulacje 3D.

Każdy świat w PARADOX to układ równań rozwiązywany numerycznie w czasie rzeczywistym.
Możesz zmieniać parametry, podejmować decyzje, cofać czas i tworzyć alternatywne
przebiegi tej samej sytuacji — a potem porównywać je na jednej osi czasu.

**Obliczenia nie korzystają z AI.** Model językowy wyjaśnia wyniki i proponuje
eksperymenty, ale każda jego liczba jest sprawdzana wobec silnika, a każdy
eksperyment jest faktycznie przeliczany, zanim pokaże się przewidywanie.

---

## Co jest w środku

**Kolonia marsjańska** — zamknięty system podtrzymywania życia. Ciśnienia cząstkowe
czterech gazów, metabolizm załogi, skruber CO₂, elektrolizer, reaktor Sabatiera,
pozyskiwanie wody z regolitu, fotosynteza upraw, bilans cieplny, fotowoltaika
z cyklem dobowym Marsa, akumulator z rozdziałem mocy według priorytetów,
nieszczelności i burze pyłowe. Dwadzieścia równań różniczkowych, metoda RK4.

**Laboratorium obwodów** — osiem topologii od dzielnika napięcia po mostek Graetza.
Zmodyfikowana analiza węzłowa rozwiązywana w każdym kroku czasowym, modele
towarzyszące metody trapezów dla elementów reaktancyjnych, metoda Newtona-Raphsona
z ograniczaniem złącza p-n dla diod.

**Lustro błędów poznawczych** — wybierasz założenie („prąd zużywa się w obwodzie",
„panele dają prąd cały czas"), a PARADOX uruchamia drugi przebieg tego samego
silnika z wyłączonym dokładnie tym prawem fizyki i pokazuje, kiedy oba światy
przestają być do siebie podobne.

**Generator misji** — opisujesz zadanie zwykłym językiem, system składa z tego
scenariusz, ale tylko z komponentów zatwierdzonych w danym świecie.

---

## Instalacja

### Windows — gotowa aplikacja

Pliki wykonywalne znajdują się w katalogu `release/`:

- `PARADOX-1.0.0-x64.exe` — instalator (wybór katalogu, skróty w menu Start i na pulpicie),
- `PARADOX-1.0.0-portable.exe` — wersja przenośna, działa bez instalacji,
- `PARADOX-1.0.0-x64.zip` — archiwum do ręcznego rozpakowania.

Katalog `release/` nie jest wersjonowany w repozytorium — pliki binarne odtwarza
się poleceniem `npm run dist:win` (wymaga Node.js 20+; przy budowie z systemu
innego niż Windows electron-builder pobierze potrzebne narzędzia automatycznie).

Wymagania: Windows 10 lub nowszy, 64-bitowy. Karta graficzna z obsługą WebGL
(każda z ostatnich kilkunastu lat). Aplikacja działa bez połączenia z internetem.

### Ze źródeł

```bash
npm install
npm run dev          # tryb deweloperski: Vite + Electron
```

---

## Polecenia

| Polecenie | Działanie |
|---|---|
| `npm run dev` | tryb deweloperski z przeładowaniem na gorąco |
| `npm run build` | budowa okna aplikacji i procesu głównego |
| `npm test` | zestaw testów (223 przypadki) |
| `npm run typecheck` | sprawdzenie typów |
| `npm run test:smoke` | test uruchomieniowy aplikacji |
| `npm run verify` | typy + testy + budowa + test uruchomieniowy |
| `npm run dist:win` | instalator, wersja przenośna i archiwum dla Windows |
| `node scripts/screenshots.mjs` | zrzuty ekranu z działającej aplikacji |
| `node scripts/make-icon.mjs` | wygenerowanie ikony aplikacji |

---

## Pierwsze kroki

1. Uruchom aplikację — startuje scenariusz *Baza Arcadia — pierwsze 10 soli*.
2. Naciśnij **spację**, żeby ruszyć symulację. Obserwuj kopułę, panele i wskaźniki.
3. W lewej kolumnie zmień **Powierzchnię paneli PV** na 150 m² i zobacz, co dzieje
   się z akumulatorem po zachodzie Słońca.
4. Gdy pojawi się zdarzenie, otwórz zakładkę **Dziennik** i kliknij *wyjaśnij*.
5. Otwórz **Lustro błędów**, wybierz „Panele dają prąd cały czas" i naciśnij
   *Sprawdź to założenie*.
6. Cofnij się na osi czasu przed krytyczny moment, zmień parametr i porównaj
   obie gałęzie na wykresach.

Pełna instrukcja: [`docs/instrukcja-obslugi.md`](docs/instrukcja-obslugi.md)
oraz zakładka **Pomoc** w aplikacji.

---

## Warstwa AI

Domyślnie działa **silnik lokalny** — bez internetu, bez klucza, bez limitów.
Jest to deterministyczny analizator stanu symulacji, nie model językowy:
diagnozuje metryki poza zakresem, liczy trendy z historii ramek, dobiera
prawo fizyczne z bazy wiedzy dziedzinowej i buduje z tego wyjaśnienie.

Opcjonalnie można podłączyć dostawcę zewnętrznego (zakładka **Ustawienia**).
Wszyscy mają darmowy poziom użytkowania albo działają w całości lokalnie:

| Dostawca | Klucz | Uwagi |
|---|---|---|
| Silnik lokalny PARADOX | nie | domyślny, offline |
| Ollama | nie | model na własnym komputerze |
| Własny serwer zgodny z OpenAI | nie | LM Studio, llama.cpp, vLLM |
| Groq | tak, darmowy | szybki, limit zapytań na minutę |
| OpenRouter | tak, darmowy | modele z końcówką `:free` |
| Google Gemini | tak, darmowy | dzienny limit zapytań |

Niezależnie od dostawcy obowiązuje ta sama zasada: **każda liczba w odpowiedzi
jest porównywana z silnikiem**, a każdy proponowany eksperyment jest walidowany
wobec dozwolonych parametrów i faktycznie przeliczany.

Klucz API jest przechowywany lokalnie w pliku ustawień i nigdy nie trafia do
kontekstu okna — zapytania wychodzą z procesu głównego.

---

## Struktura projektu

```
src/
  core/          silnik: kontrakty, numeryka, oś czasu, Lustro błędów
  worlds/
    mars/        model kolonii marsjańskiej
    circuits/    solver MNA i biblioteka topologii
  ai/            kontekst, walidator, silnik lokalny, dostawcy, generator misji
  ui/            interfejs React, widoki 3D, wykresy
  persistence/   format pliku eksperymentu i magazyn
electron/        proces główny i most do okna
tests/           223 testy jednostkowe, matematyczne i integracyjne
docs/            dokumentacja i zrzuty ekranu
```

Dokument nadrzędny projektu: [`PARADOX_zadanie_techniczne_2026.md`](PARADOX_zadanie_techniczne_2026.md)

---

## Dokumentacja

- [Zadanie techniczne](PARADOX_zadanie_techniczne_2026.md) — wymagania i sposób realizacji
- [Instrukcja obsługi](docs/instrukcja-obslugi.md)
- [Architektura](docs/architektura.md)
- [Model kolonii marsjańskiej](docs/model-marsjanski.md) — równania, stałe, źródła
- [Model obwodów elektrycznych](docs/model-obwodow.md)
- [Wyniki testów](docs/wyniki-testow.md)
- [Jak dodać nową dziedzinę nauki](docs/rozbudowa.md)
- [Materiały konkursowe](docs/materialy-konkursowe.md)

---

## Autorzy

- **Michał K.** — rdzeń silnika numerycznego, świat marsjański, laboratorium obwodów,
  warstwa AI, interfejs 3D i powłoka Electron
- **Alexander Belyaev** ([@BelyaevAlex](https://github.com/BelyaevAlex)) — zestaw
  testów (224 przypadki), kompilacja aplikacji Windows i dokumentacja

---

## Licencja

MIT.
