# Wyniki testów technicznych

Raport z weryfikacji PARADOX 1.0.0.

| | |
|---|---|
| Przypadków testowych | **223** |
| Zaliczonych | **223** |
| Niezaliczonych | **0** |
| Plików testowych | 9 |
| Czas wykonania | ~6 s |
| Środowisko | Node.js 25.9, Vitest 2.1.9 |
| Test uruchomieniowy | zaliczony (Electron 32.3.3) |
| Sprawdzenie typów | bez błędów (TypeScript 5.9, tryb `strict`) |

Odtworzenie: `npm run verify` — sprawdzenie typów, testy, budowa, test uruchomieniowy.

---

## 1. Podział testów

| Plik | Przypadków | Zakres |
|---|---|---|
| `numeric.test.ts` | 15 | integratory, algebra liniowa, generator losowy |
| `mna.test.ts` | 21 | solver obwodów wobec rozwiązań analitycznych |
| `mars-model.test.ts` | 23 | prawa zachowania, stechiometria, środowisko, determinizm |
| `timeline.test.ts` | 19 | historia, cofanie, rozgałęzianie, serializacja |
| `engine.test.ts` | 24 | kontrakty światów, zdarzenia, cele, akcje, przebiegi równoległe |
| `mirror.test.ts` | 18 | Lustro błędów poznawczych, izolacja, powtarzalność |
| `ai.test.ts` | 45 | kontekst, walidator, silnik lokalny, praca bez sieci |
| `generator.test.ts` | 38 | parser misji, walidator scenariuszy, ścieżka AI |
| `persistence.test.ts` | 20 | format pliku, pętla zapis-odczyt, eksport CSV |

---

## 2. Testy matematyczne

To jest dowód na spełnienie wymagania „symulacja musi opierać się na obliczeniach
matematycznych, a nie na wynikach wymyślanych przez model językowy".

### 2.1 Jądro numeryczne

| Sprawdzenie | Wynik |
|---|---|
| Eliminacja Gaussa — układ 3×3 o znanym rozwiązaniu | błąd < 10⁻¹⁰ |
| Eliminacja Gaussa — układ 40×40 | błąd względny < 10⁻¹⁰ |
| Wybór elementu głównego (zero na przekątnej) | rozwiązuje poprawnie |
| Macierz osobliwa | zgłasza `SingularMatrixError` |
| Dane wejściowe nietknięte | potwierdzone |
| RK4 wobec `y = e^(−2t)` | błąd 3,7·10⁻¹⁰ przy kroku 0,01 |
| **Rząd zbieżności RK4** | dwukrotne zmniejszenie kroku → **16,0×** mniejszy błąd |
| RK4 wobec metody Eulera | ponad 1000× dokładniejszy przy tym samym kroku |
| Oscylator harmoniczny — zachowanie energii | błąd < 0,001 % po 20 radianach |
| Generator losowy — powtarzalność | identyczne ciągi dla tego samego ziarna |
| Generator losowy — rozkład | średnia 0,500, rozkład normalny μ≈0, σ²≈1 |

### 2.2 Solver obwodów wobec rozwiązań analitycznych

| Zagadnienie | Odniesienie teoretyczne | Zgodność |
|---|---|---|
| Dzielnik 10 V / 1 kΩ / 3 kΩ | 7,5 V i 2,5 mA | < 10⁻⁷ |
| Rezystancja wewnętrzna źródła | `U = SEM − R_w·I` | < 10⁻⁹ |
| Rezystory równoległe 24 ‖ 24 Ω | 12 Ω, prąd 1 A | < 10⁻⁹ |
| **I prawo Kirchhoffa** | suma prądów w węźle = 0 | < 10⁻⁹ A |
| **II prawo Kirchhoffa** | suma napięć w oczku = SEM | < 10⁻⁷ V |
| **Bilans mocy** | moc źródła = suma mocy odbiorników | < 10⁻⁹ W |
| **Zasada superpozycji** | odpowiedź = suma odpowiedzi składowych | < 10⁻⁹ |
| Ładowanie RC | `u(t) = U(1 − e^(−t/RC))` | **błąd max 2,5·10⁻⁶ V** na 5 V |
| — punkt t = τ | 63,2 % wartości końcowej | zgodne do 4 miejsc |
| — punkt t = 3τ | 95,0 % wartości końcowej | zgodne do 4 miejsc |
| Rozładowanie RC | `u(t) = U₀·e^(−t/RC)` | błąd max 10⁻⁴ V |
| Narastanie prądu w RL | `i(t) = (U/R)(1 − e^(−tR/L))` | **błąd max 2,5·10⁻⁸ A** |
| **Obwód LC — zachowanie energii** | stała przez pełny okres | **różnica < 0,1 %** |
| Obwód LC — okres drgań | `T = 2π√(LC)` | minimum napięcia w T/2, zgodne do 10⁻³ s |
| RLC — częstotliwość drgań tłumionych | `ω_d = √(ω₀² − α²)` | pierwsze maksimum w `π/ω_d`, zgodne |
| RLC — wysokość przeregulowania | `exp(−πζ/√(1−ζ²))` | zgodne do 1 miejsca |
| Dioda — punkt pracy | jednocześnie na charakterystyce Shockleya i prostej obciążenia | < 10⁻⁹ A |
| Dioda zaporowo | prąd pomijalny | < 10⁻¹² A |
| Dioda przy 100 A | zbieżność, spadek 0,6–2 V | zbieżne w 12 iteracjach |
| Źródło sinusoidalne | amplituda i faza | < 10⁻¹⁰ |

**Odporność solvera:** węzeł bez połączenia z masą nie powoduje błędu
(minimalna konduktancja). Wynik nie zależy od kolejności elementów w netliście.

### 2.3 Prawa zachowania w modelu kolonii

| Sprawdzenie | Wynik |
|---|---|
| Ciśnienie cząstkowe wobec `p = nRT/V` | zgodne do 10⁻⁹ |
| Ta sama masa w trzykrotnej kubaturze | ciśnienie dokładnie 3× niższe |
| **Zachowanie masy gazu** w układzie zamkniętym przez 3 sole | błąd względny **< 10⁻⁶** |
| Woda w cyklu para ↔ ciecz | bilans domknięty z dokładnością 0,2 % |
| **Stechiometria elektrolizy** | udział masowy O₂ = `M(O₂)/2M(H₂O)`, suma produktów = masa substratu |
| **Stechiometria fotosyntezy** | 1,47 kg CO₂ i 1,07 kg O₂ na kg biomasy |
| **Bilans energii** | straty dodatnie i nieprzekraczające sprawności konwersji |
| Rozdział mocy | nigdy nie przydziela więcej, niż jest dostępne; priorytety zachowane |
| Nadmiar mocy | trafia do odrzutu, akumulator nie przekracza pojemności |
| Koszt elektrolizy | 4,8 kWh/kg zgodnie z deklaracją |
| Słońce nad horyzontem | 50,0 % sola |
| Moc paneli w zenicie | zgodna z `I₀·A·η` |
| Temperatura zewnętrzna | cykl dobowy, zakres −95…−23 °C, powtarzalny co sol |
| Ciśnienie pary nasyconej | zgodne z tablicami do 1 % w zakresie 0–30 °C, monotoniczne |
| Burza pyłowa | obniża produkcję o ponad 80 % |
| Metabolizm | zużycie tlenu zgodne z 0,84 kg/osobę/dobę |

### 2.4 Determinizm i stabilność numeryczna

| Sprawdzenie | Wynik |
|---|---|
| Dwa identyczne przebiegi | **bitowo identyczne wyniki** |
| Scenariusz skrajny (12 osób, 20 m² paneli, nieszczelność 40) przez 10 soli | brak NaN, brak wartości ujemnych |
| Zbieżność przy zmniejszaniu kroku (40 s → 5 s) | różnica masy O₂ < 0,1 %, temperatury < 0,5 K |
| Przebieg równoległy | powtarzalny co do bitu |

---

## 3. Testy integracyjne

### 3.1 Kontrakty modułów światów

- Wszystkie zarejestrowane światy spełniają kontrakt.
- Każda oś błędu poznawczego wskazuje istniejącą metrykę.
- **Każdy z 11 scenariuszy** daje się uruchomić i policzyć bez wartości
  nieskończonych.
- **Każda z 16 akcji** obu światów daje się wykonać, zwraca komunikat
  i nie psuje dalszej symulacji.

### 3.2 Oś czasu

| Sprawdzenie | Wynik |
|---|---|
| Dopisywanie ramek, indeksy, kursor | zgodne z niezmiennikami |
| Cofanie do ramki i do czasu | poprawne, kursor ograniczony do zakresu |
| Dopisanie po cofnięciu obcina przyszłość | potwierdzone |
| Przerzedzanie historii | **ramki ze zdarzeniami zachowane** |
| Szereg czasowy z limitem punktów | ostatnia ramka zawsze obecna |
| Gałąź dziedziczy historię do punktu rozgałęzienia | potwierdzone |
| **Zmiany w gałęzi nie dotykają oryginału** | potwierdzone |
| Stany ramek kopiowane głęboko | modyfikacja kopii nie zmienia oryginału |
| Przełączanie gałęzi zachowuje pozycję w czasie | potwierdzone |
| Usuwanie gałęzi przepina potomków | potwierdzone |
| Nie można usunąć ostatniej gałęzi | potwierdzone |
| Każda gałąź ma własne parametry i dziennik | potwierdzone |
| Zapis i odczyt zachowują strukturę | potwierdzone |
| Po odczycie nowe gałęzie nie kolidują identyfikatorami | potwierdzone |

### 3.3 Silnik

| Sprawdzenie | Wynik |
|---|---|
| Zdarzenie krytyczne wykryte, powrót do normy zgłoszony | potwierdzone |
| Zdarzenie **nie powtarza się** co ramkę | 1 wystąpienie na 200 kroków |
| Zaplanowane zakłócenie scenariusza wykonane w zadanej chwili | burza w 3. solu |
| Cel z wymogiem utrzymania | zalicza się dopiero po upływie czasu |
| Osiągnięcie celu **trwałe** mimo późniejszego pogorszenia | potwierdzone |
| Zmiana parametru działa natychmiast | potwierdzone |
| Parametr poza zakresem przycinany, nieznany odrzucany | potwierdzone |
| **Akcja w przeszłości tworzy gałąź automatycznie** | potwierdzone |
| **Wznowienie z przeszłości tworzy gałąź** | oryginał zachowany co do ramki |
| EVA czyści panele i zużywa 8 kg wody | potwierdzone |
| Przedmuch usuwa CO₂, ale obniża ciśnienie całkowite | proporcja zachowana |
| `runCounterfactual` nie zmienia stanu silnika | stan i historia nietknięte |

---

## 4. Lustro błędów poznawczych

Najważniejszy wynik: **każda z dwunastu osi daje mierzalną różnicę** w scenariuszu,
w którym się objawia (próg 2 % różnicy względnej).

### 4.1 Kolonia marsjańska

| Oś | Scenariusz | Wynik |
|---|---|---|
| Panele dają prąd cały czas | Baza Arcadia | rozjazd po **4,1 h** (pierwsza noc), różnica maks. **137,7 %** |
| Skruber usuwa cały CO₂ natychmiast | Baza Arcadia | model poprawny > 20 Pa, hipoteza < 5 Pa |
| Rośliny produkują tlen bez ograniczeń | Szklarnia | hipoteza zawyża biomasę, rozjazd po 0,67 sola |
| Obieg zamknięty nie traci wody | Baza Arcadia, 25 soli | hipoteza zawyża zapas wody |
| Izolowany habitat nie traci ciepła | Baza Arcadia | rozjazd po 0,80 sola, różnica 100 % mocy grzania |
| Liczy się ilość tlenu, nie ciśnienie | Wielka kopuła | różnica kondycji załogi powyżej progu |

### 4.2 Laboratorium obwodów

| Oś | Wynik |
|---|---|
| Prąd zużywa się w obwodzie | model poprawny: `i(R2) = i(R1)` z dokładnością 10⁻⁹; **hipoteza: `i(R2) < 0,75·i(R1)`** |
| Napięcie dzieli się po równo | poprawnie 69 % napięcia na R2, w hipotezie dokładnie 50 % |
| Kondensator ładuje się natychmiast | hipoteza > 9,5 V po 50 ms, model poprawny < 6 V |
| Cewka to zwykły drut | hipoteza znosi opóźnienie narastania prądu |
| Każdy odbiornik zwiększa opór | poprawnie 0,91 A, w hipotezie 0,25 A (odwrócony kierunek zmiany) |
| Bateria daje stały prąd | napięcie na zaciskach różni się mierzalnie |

### 4.3 Izolacja i powtarzalność

| Sprawdzenie | Wynik |
|---|---|
| Uruchomienie Lustra **nie zmienia stanu silnika** | stan, historia i parametry nietknięte po wszystkich 6 osiach |
| **Model poprawny w Lustrze = zwykły przebieg silnika** | zgodność do 10⁻⁶ |
| Wynik porównania powtarzalny | identyczne szeregi, identyczny moment rozjazdu |
| Flagi różnych osi nie mieszają się | potwierdzone |
| Werdykt zawiera hipotezę, prawo fizyczne i liczby | potwierdzone |

---

## 5. Warstwa AI

### 5.1 Walidacja liczb

| Sprawdzenie | Wynik |
|---|---|
| Zgodne cytowanie | potwierdzone jako poprawne |
| **Zmyślona wartość (99 kPa zamiast 21,5)** | wykryta, sprostowanie dopisane do odpowiedzi |
| Różnica w granicach tolerancji 2 % | akceptowana |
| Odwołanie do nieistniejącej metryki | odrzucone z komunikatem |
| Znaczniki `{{metryka}}` | podstawione rzeczywistymi wartościami z silnika |
| Nieznany znacznik | oznaczony jako nieznana metryka |

### 5.2 Walidacja eksperymentów

| Sprawdzenie | Wynik |
|---|---|
| Dozwolona zmiana parametru | przyjęta, **skutek przeliczony przez silnik** |
| Wartość spoza zakresu | przycięta do granicy |
| Nieznany parametr | odrzucony z podaniem nazwy |
| Nieznana akcja | odrzucona z podaniem nazwy |
| Brakujące argumenty akcji | uzupełnione wartościami domyślnymi |
| **Przeliczanie nie zmienia stanu silnika** | stan i parametry nietknięte |

### 5.3 Silnik lokalny

| Sprawdzenie | Wynik |
|---|---|
| Odpowiedź na pytanie o stan | > 200 znaków, walidacja zaliczona |
| **Każda cytowana liczba zgadza się z silnikiem** | zgodność do 10⁻⁹ |
| Działa dla obu światów | potwierdzone |
| Wyjaśnia zdarzenie na podstawie danych, które je wywołały | potwierdzone |
| Komentuje wynik Lustra z przywołaniem prawa fizycznego | potwierdzone |
| Odpowiada na 7 różnych typów pytań | wszystkie walidacje zaliczone |
| Czas odpowiedzi | < 4 s przy historii 3 soli |

### 5.4 Praca bez dostępu do sieci

| Sprawdzenie | Wynik |
|---|---|
| **Domyślne ustawienia nie korzystają z sieci** | potwierdzone |
| Dostawca zewnętrzny przy wyłączonej sieci | powrót do silnika lokalnego z podaniem powodu |
| **Awaria dostawcy** | automatyczne przejście, źródło oznaczone jako „local (awaryjnie)", komunikat w treści |
| Odpowiedź dostawcy | przechodzi przez **ten sam walidator** — zmyślona wartość wykryta, nielegalny eksperyment odrzucony, legalny przeliczony |
| Odpowiedź nie będąca JSON-em | oznaczona jako niezweryfikowana, bez eksperymentów |
| Lista dostawców | silnik lokalny pierwszy, każdy płatny ma adres do darmowego klucza |

---

## 6. Generator misji

### 6.1 Rozpoznawanie opisu

| Kategoria | Przykłady rozpoznane poprawnie |
|---|---|
| Liczebniki | „7 osobami", „szescioosobowa", „z siedmioma osobami", „trzech astronautów" |
| Wielkości | kubatura, powierzchnia paneli i upraw, pojemność akumulatora, sprawność odzysku |
| Awarie słowne | mikropęknięcie, słaba izolacja, rejon polarny |
| Zakłócenia | burza pyłowa z podaniem sola i intensywności |
| Czas misji | odróżniany od momentu burzy („przetrwać 12 soli, burza od 4 sola") |
| Jednostki z przedrostkami | kΩ → Ω, nF → µF, H → mH |
| Topologie | 7 na 7 rozpoznanych ze słownego opisu |
| Kształt przebiegu | sinusoidalny, prostokątny, trójkątny, stały |

### 6.2 Szczelność walidatora

| Sprawdzenie | Wynik |
|---|---|
| Nieznany parametr | usunięty i zaraportowany |
| Wartość spoza zakresu | przycięta i zaraportowana |
| Cel wskazujący nieistniejącą metrykę | usunięty |
| Niepoprawny operator lub wartość | odrzucone |
| Zakłócenie z nieznaną akcją | usunięte |
| Argumenty zakłóceń | przycięte do zakresu |
| Wszystkie cele odrzucone | podstawione cele domyślne |
| Nieznany świat | wyjątek z listą dostępnych |
| Zakłócenia | posortowane według czasu |

### 6.3 Wygenerowane misje w działaniu

**Siedem misji** wygenerowanych z opisów tekstowych (4 marsjańskie, 3 obwodowe)
uruchomiono w silniku. Wszystkie policzyły się bez wartości nieskończonych
i miały poprawnie zdefiniowane cele.

Ścieżka AI: wynik modelu przechodzi przez walidator (parametr spoza zakresu
przycięty, nieznany usunięty, zły cel odrzucony), a przy awarii albo niepoprawnej
strukturze system wraca do parsera lokalnego.

---

## 7. Zapis eksperymentów

| Sprawdzenie | Wynik |
|---|---|
| Plik zawiera komplet informacji | 2 gałęzie, rozmowa, notatki, parametry |
| Serializacja JSON bez utraty danych | obiekt identyczny po cyklu |
| **Odtworzenie daje identyczne odczyty** | wszystkie metryki zgodne do 10⁻⁹ |
| Odtworzony eksperyment daje się kontynuować | nowe ramki liczone poprawnie |
| Dziennik i parametry gałęzi przetrwały zapis | potwierdzone |
| Przełączanie gałęzi po odczycie | działa dla wszystkich gałęzi |
| Działa dla obu światów | potwierdzone |
| **Scenariusz wygenerowany odtwarzany z pliku** | parametry zachowane |
| Walidacja pliku | obcy format, zła wersja, brak gałęzi, zła struktura — wszystkie odrzucone z komunikatem |
| Eksport CSV | nagłówek z wszystkimi metrykami, separator polski, wybór gałęzi |

---

## 8. Test uruchomieniowy aplikacji

Skrypt `npm run test:smoke` uruchamia zbudowaną aplikację Electron i sprawdza
rzeczywisty stan interfejsu po starcie.

```
— Sprawdzenie artefaktów budowy —
  OK:   dist/electron/main.cjs (22,1 kB)
  OK:   dist/electron/preload.cjs (2,5 kB)
  OK:   dist/renderer/index.html (0,7 kB)

— Stan interfejsu po starcie —
  szkielet: 1, kanwa 3D: 1, zakładki: 9
  kontrolki parametrów: 16, komórki paska statusu: 10
  świat: mars, zarejestrowanych światów: 2
  ramek historii: 182, czas symulacji: 3640 s

— Wynik —
  Aplikacja uruchomiła się poprawnie i wczytała interfejs w 1787 ms.
  Kod wyjścia: 0.
```

Test nie poprzestaje na stwierdzeniu, że okno się otworzyło. Sprawdza, czy:

- zbudował się szkielet interfejsu,
- powstała kanwa widoku 3D,
- panel parametrów ma kontrolki,
- pasek statusu ma komórki,
- oba światy są zarejestrowane,
- **symulacja faktycznie liczy kolejne ramki** (182 ramki, 3640 s czasu symulacji),
- w konsoli okna **nie pojawiły się błędy**.

---

## 9. Budowa aplikacji Windows

| Artefakt | Rozmiar | Format |
|---|---|---|
| `PARADOX-1.0.0-x64.exe` | 79 MB | instalator NSIS |
| `PARADOX-1.0.0-portable.exe` | 79 MB | wersja przenośna |
| `PARADOX-1.0.0-x64.zip` | 108 MB | archiwum |
| `win-unpacked/PARADOX.exe` | — | PE32+ x86-64 |

Budowa wykonana przez electron-builder 25.1.8, Electron 32.3.3, architektura x64.
Aplikacja nie jest podpisana cyfrowo — przy pierwszym uruchomieniu Windows
wyświetli ostrzeżenie o nieznanym wydawcy.

---

## 10. Błędy wykryte przez testy i naprawione

Testy nie były formalnością — wykryły pięć rzeczywistych defektów.

### 10.1 Unieważniona historia modelu towarzyszącego

**Objaw:** po zmianie indukcyjności w trakcie symulacji prąd cewki wynosił
5,8·10⁻⁸ A zamiast oczekiwanych 12 mA.

**Przyczyna:** modele towarzyszące metody trapezów przechowują napięcie i prąd
z poprzedniego kroku. Po zmianie wartości elementu te dane zostały policzone
dla **innego elementu** i dawały bezsensowne źródło zastępcze.

**Naprawa:** dodano opcjonalny hak `WorldModule.rebase`, który po zmianie
parametrów zachowuje tylko wielkości ciągłe (napięcia kondensatorów, prądy cewek)
i wyznacza resztę na nowo. Wywoływany przy zmianie parametru, po akcji i na starcie
każdego przebiegu równoległego.

Defekt dotyczył nie tylko Lustra — ujawniał się przy każdej zmianie pojemności
lub indukcyjności w działającej symulacji.

### 10.2 Dioda jako rezystor przy dużym prądzie

**Objaw:** prostownik mostkowy dawał 6,5 V zamiast teoretycznych 9,7 V.

**Przyczyna:** ograniczanie kroku Newtona obcinało **wartość bezwzględną**
napięcia złącza do 0,85 V. Powyżej tego punktu dioda stawała się liniowym
rezystorem o konduktancji policzonej w punkcie obcięcia — około 49 Ω na diodę.

**Naprawa:** wdrożono klasyczny algorytm `pnjlim` ze SPICE, który ogranicza
**zmianę** napięcia między iteracjami, a nie samą wartość.

### 10.3 Oś błędu zmieniająca energię elementu

**Objaw:** oś „kondensator ładuje się natychmiast" realizowana przez zmniejszenie
pojemności do 10⁻¹² F dawała kondensator, który **nigdy się nie ładuje** — czyli
dokładnie odwrotność badanego założenia.

**Naprawa:** oś zmienia teraz rezystancję ograniczającą prąd ładowania (200×
mniejszą), a pojemność zostaje bez zmian. Dzięki temu energia końcowa jest
w obu modelach taka sama, a różni się tylko stała czasowa — czyli dokładnie to,
czego dotyczy założenie.

### 10.4 Niespójny zapis liczb

**Objaw:** odpowiedzi AI używały kropki dziesiętnej, a reszta aplikacji przecinka.

**Naprawa:** rozdzielono formatowanie dla modelu (kropka — jednoznaczna dla maszyny)
od formatowania dla użytkownika (przecinek — zgodnie z polską konwencją).

### 10.5 Luki w parserze misji

**Objaw:** opis „Filtr górnoprzepustowy" trafiał do świata marsjańskiego,
a „z sześcioma osobami" nie było rozpoznawane jako liczebność załogi.

**Naprawa:** rozpoznawanie świata uwzględnia teraz również liczbę reguł ekstrakcji,
które coś znalazły — to mocniejszy sygnał niż pojedyncze słowo kluczowe.
Dodano wzorce dla liczebników w narzędniku i dopełniaczu oraz rozszerzono listy
słów kluczowych obu światów.

---

## 11. Zakres nieobjęty testami

Zgodnie ze zleceniem **nie przeprowadzono** badań na uczniach, ankiet, wywiadów,
testów wiedzy przed i po nauce ani analiz skuteczności edukacyjnej na rzeczywistych
uczestnikach.

Nie testowano automatycznie: dokładności wizualnej scen 3D (zweryfikowana ręcznie
na zrzutach ekranu), zachowania przy fizycznym braku karty graficznej z WebGL
(zaimplementowana obsługa błędu z komunikatem) oraz integracji z zewnętrznymi
dostawcami AI pod obciążeniem (testy używają podstawionego transportu, żeby nie
zależeć od dostępności usług zewnętrznych i nie zużywać limitów).
