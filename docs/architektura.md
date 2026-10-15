# Architektura PARADOX

Dokument opisuje podział systemu na moduły, kontrakty między nimi i decyzje
projektowe, które za tym stoją.

---

## 1. Zasada nadrzędna

**Obliczenia naukowe są niezależne od AI.**

Graf zależności jest acykliczny i jednokierunkowy:

```
            ┌──────────┐
            │   core   │   kontrakty, numeryka, oś czasu, Lustro błędów
            └────┬─────┘
                 │
      ┌──────────┼───────────┬──────────────┐
      │          │           │              │
 ┌────▼────┐ ┌───▼───┐ ┌─────▼──────┐  ┌────▼─────┐
 │ worlds  │ │  ai   │ │persistence │  │    ui    │
 └─────────┘ └───────┘ └────────────┘  └──────────┘
```

- `core` nie importuje niczego spoza siebie.
- `worlds` importuje tylko `core`.
- `ai` importuje `core` i `worlds` (do odczytu kontraktów) — **nigdy odwrotnie**.
- `ui` i `persistence` są warstwami zewnętrznymi.

Konsekwencja praktyczna: usunięcie całego katalogu `src/ai` nie wpływa na
poprawność żadnej symulacji. Testy matematyczne nie dotykają warstwy AI.

---

## 2. Rdzeń (`src/core`)

### `types.ts` — kontrakty danych

Jedyne miejsce, gdzie zadeklarowane są granice między modułami. Najważniejsze typy:

| Typ | Rola |
|---|---|
| `SimState` | numeryczny stan symulacji, zawsze serializowalny do JSON |
| `Observables` | wielkości pochodne liczone ze stanu |
| `ParamSpec` | opis parametru sterowalnego: typ, zakres, jednostka, wyjaśnienie |
| `MetricSpec` | opis wielkości obserwowanej: jednostka, zakres bezpieczny, precyzja |
| `ActionSpec` | akcja dostępna dla użytkownika i dla zwalidowanych eksperymentów AI |
| `EventRule` | reguła detekcji zdarzeń, ewaluowana na każdej ramce |
| `MisconceptionAxis` | oś błędu poznawczego wraz z opisem prawdy fizycznej |
| `ScenarioSpec` | scenariusz: parametry startowe, cele, zaplanowane zakłócenia |
| `WorldModule` | **jedyny kontrakt, który trzeba spełnić, żeby dodać dziedzinę nauki** |
| `Branch`, `Frame` | struktura osi czasu |
| `ExperimentFile` | format zapisu eksperymentu |

### `numeric.ts` — jądro numeryczne

- `rk4` — metoda Rungego-Kutty 4. rzędu (rząd zbieżności potwierdzony testem),
- `euler` — metoda porównawcza używana wyłącznie w testach,
- `solveLinear` — eliminacja Gaussa z częściowym wyborem elementu głównego;
  nie modyfikuje danych wejściowych, zgłasza `SingularMatrixError`,
- `makeRng` — deterministyczny generator (mulberry32); to samo ziarno → ta sama historia,
- `gaussian`, `clamp`, `finite`, `sig`, `maxRelDiff`.

### `timeline.ts` — oś czasu

Historia jako **drzewo gałęzi**. Każda gałąź trzyma pełną listę ramek od momentu
rozgałęzienia, własne parametry i własny dziennik.

Niezmienniki:
- ramki w gałęzi są posortowane rosnąco i ciągłe,
- kursor zawsze wskazuje istniejącą ramkę aktywnej gałęzi,
- dopisanie ramki przy cofniętym kursorze obcina przyszłość (klasyczne „undo then act");
  żeby zachować starą przyszłość, tworzy się gałąź,
- przerzedzanie historii **nigdy nie usuwa ramek ze zdarzeniami**.

### `engine.ts` — silnik symulacji

Spina moduł świata z osią czasu. Odpowiada za:
- całkowanie z zadanym krokiem i zapis co N-tej ramki,
- detekcję zdarzeń z pamięcią stanu (zdarzenie nie powtarza się co ramkę,
  a powrót do normy generuje zdarzenie `*.cleared`),
- ocenę celów misji z obsługą wymogu utrzymania przez zadany czas,
- wykonywanie zaplanowanych zakłóceń scenariusza,
- automatyczne rozgałęzianie przy działaniu w przeszłości,
- `runCounterfactual` — izolowany przebieg równoległy, nietykający osi czasu.

### `mirror.ts` — Lustro błędów poznawczych

Uruchamia dwa przebiegi `runCounterfactual`: jeden z czystymi parametrami, drugi
z włączoną flagą danej osi. Zwraca szereg porównawczy, moment rozjechania się
modeli, maksymalne różnice, skutki uboczne na innych metrykach i werdykt
zbudowany wyłącznie z liczb silnika.

Flagi są trzymane w worku parametrów pod prefiksem `mc:`, co daje trzy gwarancje:
pełną izolację między osiami, serializowalność i możliwość sprawdzenia flagi
w dowolnym miejscu modelu przez funkcję `mc(params, 'nazwa')`.

### `registry.ts` — rejestr światów

Sprawdza kontrakt przy rejestracji i odrzuca moduł, który:
- deklaruje parametr bez wartości domyślnej (albo odwrotnie),
- wskazuje nieistniejącą metrykę w wykresach domyślnych lub w osi błędu,
- ma scenariusz ustawiający nieznany parametr albo wywołujący nieznaną akcję,
- ma cel misji wskazujący nieistniejącą metrykę.

Dzięki temu błąd integracyjny ujawnia się przy starcie, a nie w trakcie pracy.

---

## 3. Światy (`src/worlds`)

### Kontrakt `WorldModule`

```ts
interface WorldModule {
  id, name, discipline, summary
  dt                      // zalecany krok całkowania [s]
  realtimeScale           // sekund symulacji na sekundę czasu rzeczywistego
  params, defaultParams   // parametry sterowalne
  metrics                 // wielkości obserwowane
  actions                 // akcje użytkownika
  events                  // reguły detekcji zdarzeń
  misconceptions          // osie błędów poznawczych
  scenarios               // scenariusze startowe
  defaultChartMetrics
  defaultMirrorDuration

  init(params): SimState
  step(state, params, dt): SimState      // czysta funkcja
  observe(state, params): Observables
  applyAction(state, params, action): { state, params, message }
  describe(state, params, o): string     // opis stanu dla warstwy AI
  rebase?(state, params): SimState       // opcjonalny: przeliczenie wielkości
                                         // algebraicznych po zmianie parametrów
}
```

### Dlaczego istnieje `rebase`

Część światów trzyma w stanie wielkości, które **nie są niezależne** — wynikają
z bieżących parametrów. W obwodzie niezależne są tylko napięcia kondensatorów
i prądy cewek (wielkości ciągłe); potencjały węzłów, prądy gałęzi i napięcia
na cewkach wynikają z topologii i wartości elementów.

Gdy użytkownik zmieni indukcyjność w trakcie pracy, zapamiętane wartości w modelach
towarzyszących zostały policzone dla **innego elementu** i prowadziłyby do
bezsensownych wyników. `rebase` wyznacza je na nowo, zachowując tylko wielkości
ciągłe. Hak jest wywoływany przy zmianie parametru, po akcji i na starcie każdego
przebiegu równoległego.

Świat marsjański nie potrzebuje `rebase` — cały jego stan jest całkowany.

### Kolonia marsjańska (`worlds/mars`)

- `model.ts` — wektor 20 zmiennych stanu, funkcja pochodnej, rozdział mocy
  według priorytetów, obserwable. Szczegóły: [`model-marsjanski.md`](model-marsjanski.md).
- `index.ts` — spięcie modelu z kontraktem: parametry, metryki, akcje, zdarzenia,
  osie błędów, scenariusze.

### Laboratorium obwodów (`worlds/circuits`)

- `mna.ts` — solver niezależny od PARADOX; da się go użyć samodzielnie i przetestować
  wobec rozwiązań analitycznych. Szczegóły: [`model-obwodow.md`](model-obwodow.md).
- `topologies.ts` — biblioteka ośmiu zatwierdzonych topologii. Każda to czysta
  funkcja `parametry → netlista`. To jest **biała lista komponentów** dla generatora
  misji i warstwy AI.
- `index.ts` — kontrakt świata, pomost między `SimState` a stanem solvera.

---

## 4. Warstwa AI (`src/ai`)

### `context.ts` — budowa kontekstu

Zbiera z silnika: wartości wszystkich metryk, trendy policzone z ostatnich
12 ramek, listę zdarzeń, stan celów, parametry z zakresami, akcje z argumentami
i prawa fizyczne z bazy wiedzy. Funkcja `contextToPrompt` zamienia to na tekst
dla modelu.

### `knowledge.ts` — baza wiedzy dziedzinowej

Jawnie zapisane związki przyczynowe odpowiadające implementacji silnika: dla każdej
kluczowej metryki prawo, które nią rządzi, czynniki wpływające oraz dźwignie
(parametr + kierunek + uzasadnienie). Korzysta z niej silnik lokalny i prompt
wysyłany do dostawcy zewnętrznego.

Testy sprawdzają, że każda metryka i każda dźwignia w bazie wiedzy **faktycznie
istnieje** w odpowiednim świecie.

### `local.ts` — silnik lokalny

Deterministyczny analizator stanu. Nie jest modelem językowym ani jego namiastką:

1. dopasowuje temat pytania do metryk przez słowa kluczowe,
2. diagnozuje metryki poza zakresem bezpiecznym i szacuje czas powrotu,
3. wykrywa metryki zmierzające do przekroczenia granicy,
4. dobiera prawo fizyczne i wypisuje aktualne wartości czynników wpływających,
5. buduje propozycje eksperymentów z dźwigni bazy wiedzy.

Wynik ma tę samą strukturę co odpowiedź dostawcy zewnętrznego, więc przechodzi
przez **ten sam walidator**.

### `validator.ts` — walidacja

Trójstopniowa, opisana w dokumencie nadrzędnym (punkt 2.6). Kluczowy element:
`validateExperiment` nie tylko sprawdza dopuszczalność zmiany, ale **faktycznie
ją symuluje** w izolowanym przebiegu i dokleja do uzasadnienia przewidywanie
policzone przez silnik.

### `provider.ts` + `providers/remote.ts` — dostawcy

Interfejs `AiProvider` i rejestr. Czterech dostawców korzysta z protokołu zgodnego
z OpenAI, Gemini ma własny format, Ollama działa lokalnie.

**Transport jest wymienny** (`setChatTransport`). W aplikacji desktopowej okno
podstawia funkcję przekazującą żądanie procesowi głównemu — dzięki temu klucz API
nigdy nie trafia do kontekstu strony, a polityka CSP okna może blokować wszystkie
zewnętrzne hosty.

### `tutor.ts` — orkiestracja

Łączy kontekst → dostawcę → walidację → przeliczenie eksperymentów. Gwarantuje,
że przy niedostępności dostawcy system przechodzi na silnik lokalny i **wyraźnie
to oznacza**.

### `generator.ts` — generator misji

Parser lokalny (reguły + wyrażenia regularne) oraz ścieżka AI, obie zakończone
tym samym `validateScenario`. Rozpoznanie świata opiera się na słowach kluczowych
**oraz** na liczbie reguł ekstrakcji, które coś znalazły — to mocniejszy sygnał
niż pojedyncze słowo.

---

## 5. Interfejs (`src/ui`)

### Model stanu

Silnik jest obiektem **mutowalnym trzymanym poza drzewem Reacta**. Przerysowanie
wymusza licznik `tick` w magazynie Zustand, ograniczony do ~20 odświeżeń na sekundę.
Dzięki temu pętla symulacji chodzi z pełną częstotliwością, a interfejs odświeża
się w tempie, które ma sens dla człowieka.

Pętla symulacji i animacji działa w komponencie `Viewport` — tam, gdzie i tak
potrzebna jest ramka animacji.

### Widoki 3D

Kontrakt `WorldRenderer`: `update`, `resize`, `dispose`, `overlay`, `legend`, `hint`.
Renderer dostaje gotowe obserwable z silnika i **tylko je przedstawia** — nie liczy
nic samodzielnie. Widok kolonii pobiera kąt zenitalny Słońca z tej samej funkcji,
której używa model.

Awaria inicjalizacji WebGL nie zatrzymuje aplikacji — panel pokazuje komunikat,
a dane pozostają dostępne na wykresach i w panelu odczytów.

### Wykresy

Własny renderer SVG zamiast biblioteki. Powód: potrzebna jest pełna kontrola nad
skalowaniem, pasmem bezpiecznym i nakładaniem przebiegów z różnych gałęzi czasu,
a rysunek ma pozostać czytelny przy gęstej siatce danych.

### Panel parametrów

Generowany w całości z deklaracji `ParamSpec`, grupowany po polu `group`.
Dodanie parametru do modelu natychmiast daje gotową kontrolkę z zakresem,
jednostką i wyjaśnieniem fizycznym — bez pisania kodu interfejsu.

---

## 6. Zapis (`src/persistence`)

### Format pliku

`.paradox.json` — samowystarczalny: wszystkie gałęzie z pełną historią ramek,
parametry każdej gałęzi, dziennik akcji, rozmowa z AI wraz z raportami walidacji,
definicje scenariuszy wygenerowanych przez użytkownika.

Walidacja przy odczycie sprawdza znacznik formatu, wersję i strukturę gałęzi,
zgłaszając czytelny komunikat zamiast cichego błędu.

### Dwie implementacje magazynu

- `ElectronStore` — pliki w katalogu danych aplikacji, zapis atomowy
  (plik tymczasowy + podmiana),
- `BrowserStore` — `localStorage`, używany w trybie deweloperskim w przeglądarce.

Reszta aplikacji nie wie, z której korzysta.

---

## 7. Powłoka Electron (`electron/`)

### Podział odpowiedzialności

Proces główny: okno, menu, dostęp do dysku, **pośrednictwo w wywołaniach AI**.
Okno: cała logika symulacji i interfejsu, bez dostępu do Node.js.

### Bezpieczeństwo

- `contextIsolation: true`, `nodeIntegration: false`,
- okno widzi wyłącznie funkcje jawnie wystawione w `preload.ts`,
- restrykcyjna polityka CSP (`default-src 'self'`),
- identyfikatory plików są sprawdzane wyrażeniem regularnym przed użyciem
  w ścieżce,
- odnośniki zewnętrzne otwierają się w przeglądarce systemowej, nigdy w oknie aplikacji.

### Tryby diagnostyczne

- `PARADOX_SMOKE_TEST=1` — uruchomienie, sprawdzenie, czy interfejs się zbudował
  i czy symulacja liczy ramki, raport i wyjście z kodem,
- `PARADOX_SCREENSHOT=<katalog>` — przejście przez kolejne scenariusze i panele
  z zapisem zrzutów ekranu.

---

## 8. Decyzje projektowe i ich uzasadnienie

| Decyzja | Alternatywa | Powód wyboru |
|---|---|---|
| Własny solver MNA | biblioteka SPICE | kontrola nad modelami towarzyszącymi, możliwość strukturalnej zmiany obwodu przez flagi hipotez, brak zależności binarnych |
| RK4 zamiast metody o zmiennym kroku | adaptacyjny Dormand-Prince | determinizm jest wymogiem: ta sama historia musi dać ten sam wynik przy każdym odtworzeniu |
| Trapezy z rozruchem Eulera wstecz | sam Euler wstecz | drugi rząd dokładności; rozruch Eulerem rozwiązuje problem nieznanego prądu początkowego elementu |
| Flagi hipotez w worku parametrów | osobny tryb silnika | izolacja, serializowalność, brak gałęzi warunkowych w kodzie integratora |
| Silnik lokalny jako domyślna AI | wymaganie klucza API | aplikacja musi działać bez internetu i bez konta; tryb demonstracyjny jest trybem podstawowym, nie awaryjnym |
| Wywołania AI z procesu głównego | fetch z okna | klucz API nie trafia do kontekstu strony, CSP może zostać restrykcyjne |
| Własne wykresy SVG | biblioteka wykresów | pasmo bezpieczne, nakładanie gałęzi, kursor czasu — i brak 300 kB zależności |
| Silnik poza stanem Reacta | pełny stan w React | 60 przeliczeń na sekundę w drzewie komponentów jest nie do utrzymania |

---

## 9. Dodanie nowej dziedziny nauki

Zobacz [`rozbudowa.md`](rozbudowa.md).
