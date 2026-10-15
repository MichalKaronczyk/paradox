# PARADOX — AI Reality Engine
## Zadanie techniczne 2026 — dokument nadrzędny

Wersja: 1.0.0 · Status: **zrealizowane** · Autorzy: Michał K., Alexander B.

---

## 1. Cel projektu

Zbudować kompletną aplikację desktopową umożliwiającą naukę przedmiotów ścisłych
przez interaktywne symulacje 3D i sztuczną inteligencję.

Założenie rozstrzygające o charakterze systemu: **obliczenia naukowe są wykonywane
niezależnie od AI**. Model językowy nie jest źródłem żadnej liczby — jest warstwą
wyjaśniającą nad deterministycznym silnikiem numerycznym, a każda jego wypowiedź
podlega walidacji wobec wyników tego silnika.

---

## 2. Wymagania obowiązkowe i sposób ich realizacji

### 2.1 Dwa w pełni działające środowiska edukacyjne

| Świat | Dziedzina | Model matematyczny | Pliki |
|---|---|---|---|
| **Kolonia marsjańska** | fizyka gazów, termodynamika, bilans masy i energii | układ 20 równań różniczkowych zwyczajnych całkowany metodą Rungego-Kutty 4. rzędu | `src/worlds/mars/` |
| **Laboratorium obwodów** | elektrotechnika, stany nieustalone, elementy nieliniowe | zmodyfikowana analiza węzłowa (MNA) rozwiązywana w każdym kroku czasowym | `src/worlds/circuits/` |

Kolonia marsjańska obejmuje: ciśnienia cząstkowe czterech składników atmosfery,
metabolizm załogi, skruber CO₂, elektrolizer, reaktor Sabatiera, pozyskiwanie wody
z regolitu (ISRU), fotosyntezę upraw, bilans cieplny z regulatorem dwukierunkowym,
fotowoltaikę z cyklem dobowym Marsa, akumulator z rozdziałem mocy według priorytetów,
nieszczelności poszycia, burze pyłowe i osadzanie pyłu na panelach.

Laboratorium obwodów obejmuje **osiem zatwierdzonych topologii**: dzielnik napięcia,
obwód RC, obwód RL, szeregowy RLC, dwie żarówki równoległe, mostek Graetza,
układ dwuoczkowy Kirchhoffa oraz filtr górnoprzepustowy. Solver obsługuje rezystory,
kondensatory, cewki, diody (równanie Shockleya), źródła napięciowe i prądowe
(stałe, sinusoidalne, prostokątne, trójkątne) oraz źródła sterowane napięciem.

**Realizacja: pełna.** Oba światy mają po sześć osi błędów poznawczych, komplet
metryk, akcji, scenariuszy i wizualizację 3D.

### 2.2 Symulacje oparte na obliczeniach, nie na wynikach modelu językowego

Silnik (`src/core/`) nie ma żadnego połączenia z warstwą AI. Kierunek zależności
jest jednostronny: `ai → core`, nigdy odwrotnie. Dowodem są testy matematyczne
porównujące wyniki z rozwiązaniami analitycznymi:

- ładowanie RC wobec `u(t) = U(1 − e^(−t/RC))` — błąd maksymalny **2,5 · 10⁻⁶ V** na 5 V,
- narastanie prądu w RL wobec `i(t) = (U/R)(1 − e^(−tR/L))` — błąd **2,5 · 10⁻⁸ A**,
- obwód LC — energia zachowana z dokładnością **lepszą niż 0,1 %** przez pełny okres,
- szeregowy RLC — częstotliwość drgań tłumionych i wysokość przeregulowania zgodne
  ze wzorami `ω_d = √(ω₀² − α²)` oraz `exp(−πζ/√(1−ζ²))`,
- dioda — punkt pracy leży jednocześnie na charakterystyce Shockleya i prostej obciążenia,
- rząd zbieżności RK4 potwierdzony eksperymentalnie (czterokrotne zmniejszenie kroku
  → szesnastokrotna redukcja błędu),
- zachowanie masy gazu w układzie zamkniętym — błąd względny **poniżej 10⁻⁶** przez 3 sole,
- stechiometria elektrolizy i fotosyntezy zgodna z równaniami reakcji.

### 2.3 Modyfikacja parametrów, decyzje i konsekwencje w czasie rzeczywistym

Każdy świat deklaruje zestaw parametrów (`ParamSpec`) i akcji (`ActionSpec`).
Panel sterowania jest generowany automatycznie z tych deklaracji — dodanie
parametru do modelu natychmiast daje gotową kontrolkę z zakresem, jednostką
i wyjaśnieniem fizycznym.

Kolonia marsjańska: 17 parametrów, 10 akcji (EVA, przedmuch habitatu, uwolnienie
tlenu z butli, dopełnienie azotu, zbiór plonów, zasiew, uszczelnienie poszycia,
wymuszenie burzy, tryb oszczędzania energii, zrzut zaopatrzenia).

Laboratorium obwodów: 17 parametrów, 6 akcji (przełączenie łącznika, rozładowanie
kondensatora, zerowanie stanów nieustalonych, zmiana napięcia źródła, wymiana
rezystora, zwarcie R1).

Zmiana parametru działa natychmiast w następnym kroku całkowania. Dla światów,
w których część wielkości stanu jest algebraiczna (obwody), kontrakt przewiduje
hak `rebase`, który po zmianie parametru wyznacza je na nowo — bez tego zmiana
indukcyjności w trakcie pracy dawałaby bezsensowne wyniki.

### 2.4 Cofanie symulacji, zapis stanu i alternatywne przebiegi

Oś czasu (`src/core/timeline.ts`) przechowuje pełną historię jako drzewo gałęzi.

- **Cofanie** — kliknięcie na ścieżce osi czasu albo `Ctrl+←`.
- **Rozgałęzianie** — `Ctrl+B` albo automatycznie, gdy użytkownik zmieni cokolwiek
  po cofnięciu się w przeszłość. Oryginalny przebieg pozostaje nietknięty.
- **Porównanie** — dowolną gałąź można nałożyć na wykresy linią przerywaną.
- **Zapis** — każda gałąź ma własne parametry, własny dziennik i własną historię ramek.

Historia jest przerzedzana po przekroczeniu limitu, ale **ramki ze zdarzeniami
nigdy nie są usuwane**.

### 2.5 Misconception Mirror

Mechanizm (`src/core/mirror.ts`) uruchamia **drugi przebieg tego samego silnika**,
w którym wyłączone jest konkretne prawo fizyki odpowiadające założeniu ucznia.
Oba przebiegi startują z identycznego stanu i są liczone tym samym integratorem.

Dwanaście osi błędów poznawczych:

**Kolonia marsjańska**
1. „Liczy się ilość tlenu, nie jego ciśnienie" — wskaźnik fizjologiczny zależy od masy O₂ na osobę zamiast od pO₂.
2. „Rośliny produkują tlen bez ograniczeń" — zniesione limity CO₂ i wody w fotosyntezie.
3. „Panele dają prąd cały czas" — zniesiony cykl dobowy.
4. „Skruber usuwa cały CO₂ natychmiast" — zniesiony limit wydajności adsorpcji.
5. „Izolowany habitat nie traci ciepła" — UA = 0.
6. „Obieg zamknięty nie traci wody" — sprawność odzysku 100 %.

**Laboratorium obwodów**
7. „Prąd zużywa się w obwodzie" — do węzła za każdym rezystorem dołączone jest źródło sterowane odprowadzające 30 % prądu; obwód przestaje spełniać I prawo Kirchhoffa.
8. „Napięcie dzieli się po równo" — solver dostaje wszystkie rezystory równe średniej.
9. „Kondensator ładuje się natychmiast" — zniesione ograniczenie prądu ładowania (τ krótsze 200×).
10. „Bateria daje stały prąd" — źródło napięciowe zamienione na prądowe.
11. „Cewka to zwykły drut" — indukcyjność pomijalna.
12. „Każdy dodatkowy odbiornik zwiększa opór" — żarówki łączone szeregowo zamiast równolegle.

Wynik porównania zawiera: wykres obu przebiegów, moment rozjechania się modeli,
maksymalną różnicę względną i bezwzględną, wartości końcowe, skutki uboczne
na innych metrykach oraz werdykt zbudowany wyłącznie z liczb silnika.

Testy potwierdzają, że **każda z dwunastu osi daje mierzalną różnicę** w scenariuszu,
w którym się objawia, oraz że uruchomienie Lustra **nie zmienia stanu aplikacji**.

### 2.6 Sztuczna inteligencja rozumiejąca stan symulacji

Warstwa AI (`src/ai/`) dostaje kontekst zbudowany w całości przez silnik:
wartości wszystkich metryk, trendy policzone z historii ramek, listę zdarzeń,
stan celów misji, dostępne parametry z zakresami, dostępne akcje oraz prawa
fizyczne faktycznie zaimplementowane w modelu.

**Walidacja odpowiedzi** (`src/ai/validator.ts`) działa trójstopniowo:

1. **Podstawianie znaczników** — model podaje liczby jako `{{metryka}}`,
   a system zastępuje je rzeczywistymi wartościami z silnika.
2. **Weryfikacja cytowań** — każda wartość z pola `citations` jest porównywana
   z silnikiem (tolerancja 2 %). Rozbieżność jest pokazywana użytkownikowi
   jako błąd modelu, wraz z wartością prawdziwą.
3. **Walidacja eksperymentów** — proponowane zmiany muszą dotyczyć zadeklarowanych
   parametrów w zadeklarowanych zakresach i istniejących akcji. Co nie przejdzie,
   jest odrzucane z podaniem powodu. Co przejdzie, zostaje **faktycznie przeliczone**
   przez silnik w izolowanym przebiegu, więc przewidywany skutek także jest wynikiem
   obliczeń, a nie opowieści.

### 2.7 Generator światów z tekstu

Generator (`src/ai/generator.ts`) zamienia opis w języku naturalnym na konfigurację
scenariusza. Dwie ścieżki, **jeden walidator**:

- **parser lokalny** — deterministyczne reguły i wyrażenia regularne; rozpoznaje
  liczebniki (również słowne i w przypadkach zależnych), jednostki z przedrostkami
  (kΩ, nF, mH, kWh), topologie opisane słownie, awarie, zakłócenia i cele misji;
- **ścieżka AI** — model proponuje strukturę JSON na podstawie wygenerowanej
  automatycznie białej listy możliwości świata.

Niezależnie od ścieżki wynik przechodzi przez `validateScenario`, który dopuszcza
wyłącznie zarejestrowane światy, zadeklarowane parametry w zadeklarowanych
zakresach, istniejące metryki i istniejące akcje. Panel generatora pokazuje
użytkownikowi, co rozpoznano i co walidator poprawił lub odrzucił.

### 2.8 Interfejs: 3D, wykresy, oś czasu, panel konwersacji

- **Widok 3D** (Three.js) — dla kolonii: położenie Słońca z rzeczywistego kąta
  zenitalnego modelu, tłumienie światła przez burzę, ciemnienie paneli od pyłu,
  barwa wnętrza kopuły według jakości atmosfery, słupki wskaźnikowe zasobów.
  Dla obwodów: wysokość słupka nad węzłem = potencjał, prędkość znaczników
  = natężenie prądu, jasność żarówek = moc chwilowa, barwa rezystora = wykorzystanie
  mocy dopuszczalnej.
- **Wykresy** — własny renderer SVG z pasmem bezpiecznym, kursorem czasu
  i nakładaniem gałęzi.
- **Oś czasu** — scrubber z markerami zdarzeń, punktem rozgałęzienia i listą gałęzi.
- **Panel konwersacji** — źródło odpowiedzi, raport walidacji, karty eksperymentów
  z przyciskiem „zastosuj w nowej gałęzi".

### 2.9 Zapis lokalny eksperymentów

Format `.paradox.json` jest samowystarczalny: zawiera wszystkie gałęzie czasu
z pełną historią ramek, parametry każdej gałęzi, dziennik akcji, rozmowę z AI
wraz z raportami walidacji oraz definicje scenariuszy wygenerowanych przez
użytkownika. Plik otwarty na innym komputerze odtwarza eksperyment w całości
i pozwala go kontynuować.

Zapis jest atomowy (plik tymczasowy + podmiana). Szeregi czasowe można dodatkowo
wyeksportować do CSV.

### 2.10 Uruchamialny program Windows

| Artefakt | Rozmiar | Przeznaczenie |
|---|---|---|
| `PARADOX-1.0.0-x64.exe` | 79 MB | instalator NSIS z wyborem katalogu i skrótami |
| `PARADOX-1.0.0-portable.exe` | 79 MB | wersja przenośna, bez instalacji |
| `PARADOX-1.0.0-x64.zip` | 108 MB | archiwum do ręcznego rozpakowania |

Pełny kod źródłowy w repozytorium, dokumentacja w `docs/`.
Katalog `release/` nie jest wersjonowany; artefakty odtwarza się poleceniem
`npm run dist:win`.

---

## 3. Zasady architektoniczne i sposób ich realizacji

### 3.1 Obliczenia niezależne od AI

Graf zależności modułów jest acykliczny i jednokierunkowy:

```
core  ←  worlds  ←  ui
  ↑        ↑         ↑
  └──── ai ┘         │
  └──── persistence ─┘
```

`core` i `worlds` nie importują niczego z `ai`. Usunięcie całego katalogu `src/ai`
nie wpływa na poprawność symulacji.

### 3.2 Walidacja działań AI

Opisana w punkcie 2.6. Dodatkowo: wywołania do dostawców zewnętrznych wychodzą
z procesu głównego Electrona, nie z okna aplikacji. Klucz API nigdy nie trafia
do kontekstu strony, a polityka CSP okna może pozostać restrykcyjna.

### 3.3 Działanie bez zewnętrznego API

Domyślnym dostawcą jest **wbudowany silnik lokalny** — deterministyczny analizator
stanu symulacji, który diagnozuje metryki poza zakresem, wylicza trendy z historii
ramek, dobiera odpowiednie prawo fizyczne z bazy wiedzy dziedzinowej i buduje z tego
wyjaśnienie wraz z propozycjami eksperymentów.

Domyślne ustawienia **nie korzystają z sieci**. Jeśli użytkownik włączy dostawcę
zewnętrznego, a ten zwróci błąd, przekroczy limit czasu albo odpowie w niepoprawnym
formacie — system automatycznie przechodzi na silnik lokalny i **wyraźnie to
oznacza** w treści odpowiedzi oraz w etykiecie źródła.

Dostępni dostawcy (wszyscy z darmowym poziomem albo działający lokalnie):
Groq, OpenRouter (modele `:free`), Google Gemini, Ollama, dowolny serwer
zgodny z OpenAI.

### 3.4 Brak atrap interfejsu

Każdy element interfejsu jest podłączony do działającej funkcji. Test uruchomieniowy
sprawdza, czy interfejs faktycznie się zbudował (szkielet, kanwa 3D, zakładki,
kontrolki parametrów, pasek statusu), czy symulacja liczy kolejne ramki i czy
w konsoli okna nie pojawiły się błędy.

### 3.5 Moduły z czytelnymi kontraktami

Wszystkie granice międzymodułowe są zadeklarowane w `src/core/types.ts`.
Rejestr światów sprawdza kontrakt przy starcie i odrzuca moduł, który deklaruje
parametr bez wartości domyślnej, metrykę wykresu, która nie istnieje, oś błędu
wskazującą nieistniejącą metrykę albo scenariusz wywołujący nieznaną akcję.

### 3.6 Rozbudowa o kolejne dziedziny

Dodanie nowej dziedziny nauki = dostarczenie jednego obiektu `WorldModule`
i dopisanie go do tablicy w `src/worlds/index.ts`. Panel parametrów, panel metryk,
wykresy, oś czasu, zapis, generator misji i warstwa AI działają natychmiast,
bez zmian w pozostałych modułach. Procedura opisana w `docs/rozbudowa.md`.

---

## 4. Wyłączenia

Zgodnie ze zleceniem **nie przeprowadzono** badań na uczniach, ankiet, wywiadów,
testów wiedzy przed i po nauce ani analiz skuteczności edukacyjnej na rzeczywistych
uczestnikach.

Przeprowadzono natomiast testy techniczne: jednostkowe, matematyczne, integracyjne
i uruchomieniowe — **223 przypadki testowe**, wszystkie zaliczone. Raport w
`docs/wyniki-testow.md`.

---

## 5. Warunek zakończenia — weryfikacja

| Wymaganie | Stan | Dowód |
|---|---|---|
| Dwa światy działają | ✅ | `tests/engine.test.ts`, `tests/mars-model.test.ts`, `tests/mna.test.ts` |
| Symulacje oparte na matematyce | ✅ | 59 testów matematycznych wobec rozwiązań analitycznych |
| Parametry, decyzje, konsekwencje | ✅ | `tests/engine.test.ts` — parametry, akcje, zdarzenia |
| Cofanie, zapis, gałęzie | ✅ | `tests/timeline.test.ts` — 19 testów |
| Misconception Mirror | ✅ | `tests/mirror.test.ts` — 18 testów, 12 osi |
| AI rozumie stan i waliduje | ✅ | `tests/ai.test.ts` — 45 testów |
| Generator misji z tekstu | ✅ | `tests/generator.test.ts` — 38 testów |
| Interfejs 3D, wykresy, oś czasu, AI | ✅ | test uruchomieniowy + `docs/zrzuty/` |
| Zapis i ponowne otwarcie | ✅ | `tests/persistence.test.ts` — 20 testów |
| Aplikacja Windows | ✅ | `release/PARADOX-1.0.0-x64.exe` |

**Projekt jest ukończony.**

---

## 6. Materiały do odbioru

| Pozycja | Lokalizacja |
|---|---|
| Kod źródłowy | całe repozytorium, 53 pliki źródłowe, ~12 300 linii |
| Działająca aplikacja | `release/` |
| Instrukcja obsługi | `docs/instrukcja-obslugi.md` oraz zakładka *Pomoc* w aplikacji |
| Architektura | `docs/architektura.md` |
| Dokumentacja modeli naukowych | `docs/model-marsjanski.md`, `docs/model-obwodow.md` |
| Wyniki testów technicznych | `docs/wyniki-testow.md` |
| Materiały konkursowe | `docs/materialy-konkursowe.md` |
| Instrukcja rozbudowy | `docs/rozbudowa.md` |
| Zrzuty ekranu | `docs/zrzuty/` |
