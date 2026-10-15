# PARADOX — materiały konkursowe

---

## 1. Jedno zdanie

PARADOX pozwala uczniowi sprawdzić własne błędne założenie, uruchamiając świat,
w którym to założenie byłoby prawdą — i pokazując liczbami, kiedy ten świat
przestaje działać.

---

## 2. Problem

Uczeń, który nie rozumie zjawiska, zwykle nie wie, czego nie rozumie.
Ma w głowie model, który działa w większości sytuacji, i nie ma jak go
skonfrontować z rzeczywistością.

Typowe przykłady:

- „Prąd zużywa się w obwodzie — za opornikiem jest go mniej."
- „Skoro tlenu jest dużo, załoga nie może się udusić."
- „Panele słoneczne produkują energię cały czas."
- „Kondensator ładuje się natychmiast."

Każde z tych zdań brzmi rozsądnie i w wielu sytuacjach prowadzi do poprawnej
odpowiedzi. Nauczyciel może powiedzieć „to nieprawda", ale **powiedzenie nie
jest dowodem**. Uczeń słyszy korektę, nie doświadcza jej.

Symulatory pokazują, jak jest. Nie pokazują, dlaczego przekonanie ucznia
jest błędne.

---

## 3. Rozwiązanie

### Misconception Mirror

Uczeń wybiera swoje założenie z listy. PARADOX uruchamia **drugi przebieg tego
samego silnika numerycznego**, w którym wyłączone jest dokładnie to prawo fizyki,
które dane założenie narusza.

Oba przebiegi startują z identycznego stanu i są liczone tym samym integratorem.
Jedyna różnica to jeden człon w jednym równaniu.

Uczeń dostaje:

- wykres obu światów na jednej osi czasu,
- moment, w którym przestają być do siebie podobne,
- skutki uboczne założenia na innych wielkościach,
- werdykt zbudowany wyłącznie z liczb silnika.

**To nie jest opinia. To wynik obliczeń.**

Przykład z aplikacji — założenie „Panele dają prąd cały czas":

> Modele rozjeżdżają się po 4,1 h (próg 2 % różnicy względnej).
> Na końcu okna: model poprawny 100,0 %, model hipotezy 100,0 % —
> różnica 0,0 % (137,7 % maksymalnie).

Wykres pokazuje przy tym rzecz nie do podrobienia: przebieg poprawny jest piłą —
akumulator rozładowuje się każdej nocy i ładuje każdego dnia. Przebieg hipotezy
to płaska linia na 100 %. Uczeń widzi dokładnie to, czego jego model nie
przewiduje.

### Alternatywne rzeczywistości

Każda decyzja tworzy nową gałąź czasu. Można cofnąć się przed krytyczny moment,
zmienić jeden parametr i zobaczyć obie historie **nałożone na siebie**.

To przenosi punkt ciężkości z „czy zdałem misję" na „co dokładnie zrobiło różnicę".

### AI, która nie może skłamać

Warstwa AI dostaje rzeczywisty stan silnika. Każda liczba, na którą się powołuje,
jest porównywana z silnikiem — rozbieżność jest pokazywana uczniowi jako błąd
modelu, razem z wartością prawdziwą.

Każdy proponowany eksperyment jest sprawdzany wobec listy dozwolonych parametrów,
a następnie **faktycznie przeliczany**. Uczeń widzi nie „to prawdopodobnie pomoże",
tylko „naładowanie akumulatora 12,4 % → 48,1 %" — policzone przez ten sam silnik,
który prowadzi symulację.

---

## 4. Co odróżnia PARADOX

| Typowe rozwiązanie | PARADOX |
|---|---|
| Symulator pokazuje, jak jest | Pokazuje też, jak **byłoby**, gdyby uczeń miał rację |
| AI opowiada o wynikach | AI jest **walidowana wobec wyników** |
| Jedna linia czasu | Drzewo alternatywnych rzeczywistości do porównania |
| Liczby generowane przez model językowy | Liczby z deterministycznego solvera, sprawdzone testami wobec rozwiązań analitycznych |
| Wymaga konta i internetu | Działa w całości lokalnie, bez klucza API |
| Nowa dziedzina = przebudowa | Nowa dziedzina = jeden obiekt spełniający kontrakt |

---

## 5. Co jest w środku

**Kolonia marsjańska** — 20 równań różniczkowych całkowanych metodą RK4.
Ciśnienia cząstkowe czterech gazów, metabolizm załogi, skruber CO₂, elektrolizer,
reaktor Sabatiera, pozyskiwanie wody z regolitu, fotosynteza limitowana zależnością
Michaelisa-Menten, bilans cieplny z regulatorem dwukierunkowym, fotowoltaika
z rzeczywistym cyklem dobowym Marsa, akumulator z rozdziałem mocy według priorytetów,
nieszczelności, burze pyłowe.

**Laboratorium obwodów** — zmodyfikowana analiza węzłowa rozwiązywana w każdym
kroku czasowym. Modele towarzyszące metody trapezów z rozruchem Eulera wstecz,
metoda Newtona-Raphsona z ograniczaniem złącza p-n dla diod. Osiem topologii
od dzielnika napięcia po mostek Graetza.

**Dwanaście osi błędów poznawczych**, sześć na świat.

**Generator misji** zamieniający opis w języku naturalnym na scenariusz —
w granicach zatwierdzonych komponentów.

---

## 6. Dowody techniczne

| | |
|---|---|
| Testów zaliczonych | **223 / 223** |
| Ładowanie RC wobec wzoru analitycznego | błąd **2,5 · 10⁻⁶ V** na 5 V |
| Narastanie prądu w RL | błąd **2,5 · 10⁻⁸ A** |
| Obwód LC — zachowanie energii | **< 0,1 %** przez pełny okres |
| Rząd zbieżności RK4 | potwierdzony eksperymentalnie (**16,0×**) |
| Zachowanie masy gazu przez 3 sole | błąd względny **< 10⁻⁶** |
| Prawa Kirchhoffa | spełnione z dokładnością **10⁻⁹** |
| Determinizm | dwa przebiegi **bitowo identyczne** |
| Start aplikacji | **1,8 s** do w pełni działającego interfejsu |

Pełny raport: [`wyniki-testow.md`](wyniki-testow.md).

Testy wykryły pięć rzeczywistych defektów, w tym jeden poważny: zmiana wartości
elementu reaktancyjnego w trakcie symulacji unieważniała historię modelu
towarzyszącego i dawała bezsensowne wyniki. Naprawa wymagała rozszerzenia
kontraktu światów o hak `rebase`. Opis w sekcji 10 raportu.

---

## 7. Scenariusz pokazu (6 minut)

**0:00 — Kolonia marsjańska, nominalna konfiguracja**

Uruchom scenariusz *Baza Arcadia*. Wskaż widok 3D: Słońce przesuwa się po niebie
zgodnie z kątem zenitalnym liczonym przez model, panele obracają się za nim,
wnętrze kopuły świeci na zielono — atmosfera jest w normie.

Wskaż pasek statusu: pO₂ 21,3 kPa, pCO₂ 118 Pa, akumulator 59 %.

**1:00 — Decyzja i jej konsekwencja**

Zmniejsz powierzchnię paneli z 340 do 150 m². Przyspiesz do 4×.

Po zachodzie Słońca akumulator zaczyna spadać. Pojawia się zdarzenie
*deficyt mocy*, potem *wychłodzenie habitatu*. Wnętrze kopuły zmienia barwę
na rdzawą.

**2:00 — Wyjaśnienie zdarzenia**

Otwórz **Dziennik**, kliknij *wyjaśnij* przy zdarzeniu krytycznym.

Odpowiedź zawiera wartości, które wywołały regułę, prawo fizyczne z modelu
i propozycje eksperymentów — każda z przewidywaniem policzonym przez silnik.
Wskaż raport walidacji pod odpowiedzią.

**3:00 — Misconception Mirror**

Otwórz **Lustro błędów**. Wybierz „Panele słoneczne produkują energię
nieprzerwanie, więc akumulator jest tylko dodatkiem". Naciśnij *Sprawdź to
założenie*.

Wykres: zielona piła (rzeczywistość) kontra pomarańczowa linia prosta (hipoteza).
Rozjazd po 4,1 h. Maksymalna różnica 137,7 %.

Powiedz: **oba przebiegi policzył ten sam integrator, na tym samym stanie
początkowym. Jedyna różnica to wyłączony cykl dobowy.**

**4:00 — Alternatywne rzeczywistości**

Cofnij się na osi czasu przed deficyt mocy. Zwiększ panele do 600 m².
Uruchom — powstaje nowa gałąź. Włącz *porównaj* na gałęzi pierwotnej.

Dwie historie na jednym wykresie. Uczeń widzi dokładnie, co zrobiło różnicę.

**5:00 — Drugi świat i generator**

Przełącz na **Laboratorium obwodów**, scenariusz *Dwie żarówki*. Wskaż znaczniki
prądu poruszające się po przewodach i słupki potencjału nad węzłami.

Otwórz **Lustro**, wybierz „Prąd zużywa się w obwodzie". Pokaż, że w modelu
hipotezy prąd za pierwszym rezystorem jest mniejszy — obwód przestaje spełniać
I prawo Kirchhoffa.

Na koniec otwórz **Generator misji**, wpisz zdanie po polsku, pokaż rozpoznane
parametry i uruchom misję.

---

## 8. Zastosowanie dydaktyczne

| Poziom | Zastosowanie |
|---|---|
| Szkoła podstawowa (fizyka) | obwody elektryczne, prawo Ohma, obieg wody |
| Liceum (fizyka) | prawa Kirchhoffa, stany nieustalone, rezonans, prawa gazowe, termodynamika |
| Liceum (chemia) | stechiometria elektrolizy, reakcja Sabatiera, fotosynteza |
| Liceum (biologia) | fotosynteza limitowana, obieg zamknięty, fizjologia oddychania |
| Koła naukowe | projektowanie habitatu, optymalizacja bilansu energetycznego |
| Przygotowanie do olimpiad | analiza stanów nieustalonych, bilanse |

### Praca z klasą

1. **Zebranie hipotez** — uczniowie zapisują, co ich zdaniem się stanie.
2. **Symulacja** — wspólny przebieg na rzutniku.
3. **Konfrontacja** — Lustro błędów dla hipotez, które się nie sprawdziły.
4. **Eksperyment** — każdy uczeń dostaje gałąź czasu i jeden parametr do zmiany.
5. **Porównanie** — nałożenie gałęzi na wspólnym wykresie.

Zapisany eksperyment zawiera pełną historię wszystkich gałęzi, więc nauczyciel
może rozdać jeden plik startowy i zebrać pliki wynikowe.

---

## 9. Dostępność

- **Działa bez internetu** — domyślny tryb AI jest w pełni lokalny.
- **Nie wymaga konta ani klucza API.**
- **Nie wysyła żadnych danych** — chyba że użytkownik świadomie włączy dostawcę
  zewnętrznego; nawet wtedy wysyłany jest wyłącznie kontekst symulacji.
- **Wersja przenośna** działa z pamięci USB w pracowni bez praw administratora.
- Interfejs w całości po polsku, czcionki systemowe, bez zależności sieciowych.

---

## 10. Zrzuty ekranu

W katalogu [`zrzuty/`](zrzuty/):

| Plik | Zawartość |
|---|---|
| `01-kolonia-marsjanska.png` | widok 3D kolonii, panel parametrów, cele misji |
| `02-wykresy-i-galezie.png` | wykresy z pasmem bezpiecznym w czasie burzy pyłowej |
| `03-lustro-bledow.png` | porównanie modeli: „panele dają prąd cały czas" |
| `04-odczyty.png` | panel odczytów ze wskaźnikami zakresów |
| `05-laboratorium-obwodow.png` | schemat 3D obwodu RC i krzywa ładowania |
| `06-prostownik.png` | mostek Graetza, cztery diody, filtr |
| `07-zarowki-rownolegle.png` | dwie żarówki, znaczniki prądu, odczyty |
| `08-lustro-obwody.png` | porównanie: „prąd zużywa się w obwodzie" |
| `09-generator-misji.png` | generator misji z tekstu |
| `10-dziennik.png` | dziennik zdarzeń z przyciskiem wyjaśnienia |

Odtworzenie: `node scripts/screenshots.mjs`.

---

## 11. Dane techniczne

| | |
|---|---|
| Platforma | Windows 10+ (64-bit); kod źródłowy wieloplatformowy |
| Technologie | TypeScript, Electron 32, React 18, Three.js, Vite |
| Rozmiar instalatora | 79 MB |
| Czas uruchomienia | 1,8 s |
| Kod źródłowy | 53 pliki, ~12 300 linii |
| Testy | 223 przypadki, 9 plików, ~2 800 linii |
| Zależności zewnętrzne w czasie pracy | brak |
| Licencja | MIT |

---

## 12. Dalszy rozwój

Architektura została zaprojektowana pod rozbudowę o kolejne dziedziny.
Dodanie świata to dostarczenie jednego obiektu spełniającego kontrakt
`WorldModule` — reszta systemu działa natychmiast.

Naturalne kierunki: mechanika nieba (prawa Keplera), kinetyka chemiczna
(równowaga reakcji), genetyka populacyjna (prawo Hardy'ego-Weinberga),
termodynamika silników cieplnych.

Procedura opisana w [`rozbudowa.md`](rozbudowa.md).
