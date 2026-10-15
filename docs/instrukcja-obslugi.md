# PARADOX — instrukcja obsługi

---

## 1. Uruchomienie

### Windows

Uruchom `PARADOX-1.0.0-x64.exe` (instalator) albo `PARADOX-1.0.0-portable.exe`
(wersja przenośna, działa bez instalacji).

Wymagania: Windows 10 lub nowszy, 64-bitowy, karta graficzna z obsługą WebGL.
**Połączenie z internetem nie jest potrzebne.**

Przy pierwszym uruchomieniu system Windows może wyświetlić ostrzeżenie o nieznanym
wydawcy — aplikacja nie ma podpisu cyfrowego. Wybierz *Więcej informacji* →
*Uruchom mimo to*.

### Gdzie są dane

Eksperymenty i ustawienia zapisują się w katalogu danych aplikacji.
Otworzysz go przez menu **Pomoc → Katalog danych**.

---

## 2. Układ okna

```
┌──────────────────────────────────────────────────────────────────┐
│ Pasek górny: świat · scenariusz · sterowanie czasem · zapis      │
├─────────────┬────────────────────────────┬───────────────────────┤
│ Cele misji  │                            │  Rozmowa              │
│ Scenariusz  │     Widok 3D               │  Wykresy              │
│ Parametry   │                            │  Odczyty              │
│ Akcje       ├────────────────────────────┤  Lustro błędów        │
│             │     Oś czasu               │  Generator            │
│             │     Gałęzie                │  Dziennik · Biblioteka│
├─────────────┴────────────────────────────┴───────────────────────┤
│ Pasek statusu: kluczowe odczyty, liczba gałęzi, tryb AI          │
└──────────────────────────────────────────────────────────────────┘
```

---

## 3. Sterowanie symulacją

| Element | Działanie |
|---|---|
| `>` / `\|\|` | start i pauza (również **spacja**) |
| `>\|` | jeden krok zapisu do przodu |
| `\|<` | cofnięcie o jedną ramkę |
| `1x` | mnożnik tempa od 0,1× do 10× |
| **Nowa gałąź** | rozgałęzienie rzeczywistości w bieżącej chwili |
| **Reset** | powrót do stanu początkowego scenariusza |

W kolonii marsjańskiej przy tempie 1× jedna sekunda rzeczywista to 20 minut
symulacji. W laboratorium obwodów działa to odwrotnie — symulacja jest zwolniona
dwudziestokrotnie, żeby dało się obserwować stany nieustalone.

---

## 4. Parametry i akcje

Lewa kolumna zawiera wszystkie parametry bieżącego świata, pogrupowane tematycznie.

- **Suwak** ustawia wartość zgrubnie, **pole liczbowe** dokładnie.
- Kliknięcie w **nazwę parametru** rozwija wyjaśnienie fizyczne: co ta wielkość
  oznacza i na co wpływa.
- Zmiana działa **natychmiast** — skutek widać w następnym kroku symulacji.

Poniżej parametrów są akcje. Część z nich wymaga argumentów — rozwijają się
po kliknięciu.

### Przykładowe akcje w kolonii marsjańskiej

| Akcja | Skutek |
|---|---|
| EVA: czyszczenie paneli | zapylenie spada do 1 %, kosztuje 8 kg wody i kondycję załogi |
| Przedmuch habitatu | usuwa część atmosfery — także tlen i azot, nie tylko CO₂ |
| Uwolnij tlen z butli | podnosi pO₂ kosztem rezerwy awaryjnej |
| Uszczelnienie poszycia | zmniejsza nieszczelność czterokrotnie |
| Tryb oszczędzania energii | wyłącza lampy, ISRU i elektrolizer |

### Przykładowe akcje w laboratorium obwodów

| Akcja | Skutek |
|---|---|
| Przełącz łącznik | zwiera lub rozwiera obwód — najprostszy sposób obserwacji stanu nieustalonego |
| Rozładuj kondensator | zeruje napięcie na C1 bez zmiany reszty obwodu |
| Zwarcie R1 | zastępuje rezystor przewodem; typowa awaria i typowy błąd montażowy |

---

## 5. Cele misji

Na górze lewej kolumny widać cele bieżącego scenariusza:

| Oznaczenie | Znaczenie |
|---|---|
| `[ ]` | cel niespełniony |
| `[~]` | warunek spełniony w tej chwili, ale wymaga utrzymania przez zadany czas |
| `[x]` | cel osiągnięty — **na trwałe**, nawet jeśli potem sytuacja się pogorszy |

Przy celach wymagających utrzymania widać postęp („utrzymane 2,4 sola z 8,00").

---

## 6. Oś czasu i alternatywne rzeczywistości

To jest mechanizm, który odróżnia PARADOX od zwykłego symulatora.

### Cofanie

Kliknij w dowolne miejsce ścieżki osi czasu albo użyj `Ctrl+←`. Widok 3D,
wykresy i odczyty natychmiast pokazują stan z tamtej chwili.

Pionowe kreski na ścieżce to **zdarzenia**: jaśniejsze to ostrzeżenia,
pomarańczowe to zdarzenia krytyczne. Najedź kursorem, żeby zobaczyć treść.

### Rozgałęzianie

Gdy po cofnięciu się zmienisz cokolwiek albo wznowisz symulację, PARADOX
**automatycznie utworzy nową gałąź**. Oryginalny przebieg pozostaje nietknięty.

Możesz też rozgałęzić świadomie: przycisk **Nowa gałąź** albo `Ctrl+B`.

### Porównywanie

Pod osią czasu jest lista gałęzi. Przy każdej nieaktywnej jest napis *porównaj* —
kliknięcie nakłada jej przebieg na wszystkie wykresy linią przerywaną.

**Typowy przebieg pracy:**

1. Prowadź symulację aż do problemu (np. rozładowany akumulator w czwartym solu).
2. Cofnij się na osi czasu przed krytyczny moment.
3. Zmień jeden parametr — zwiększ panele, zmniejsz moc lamp.
4. Uruchom symulację: powstanie nowa gałąź.
5. Włącz *porównaj* na gałęzi pierwotnej i zobacz obie historie na jednym wykresie.

---

## 7. Lustro błędów poznawczych

Zakładka **Lustro błędów** pozwala sprawdzić własne założenie.

Wybierasz stwierdzenie — na przykład „Panele słoneczne produkują energię
nieprzerwanie, więc akumulator jest tylko dodatkiem" — i naciskasz *Sprawdź to
założenie*.

PARADOX uruchamia **drugi przebieg tego samego silnika**, w którym wyłączone jest
dokładnie to prawo fizyki, które dane założenie narusza. Oba przebiegi startują
z identycznego stanu i są liczone tym samym integratorem.

Wynik zawiera:

- wykres obu przebiegów (linia ciągła — model poprawny, przerywana — model hipotezy),
- **moment rozjechania się modeli** — po jakim czasie różnica przekroczyła 2 %,
- maksymalną różnicę względną i bezwzględną,
- wartości końcowe obu modeli,
- **skutki uboczne** — które jeszcze wielkości zmienia to założenie,
- werdykt zbudowany wyłącznie z liczb silnika.

Komentarz warstwy AI pojawia się w zakładce **Rozmowa**.

Jeśli w bieżących warunkach oba modele dają ten sam wynik, PARADOX powie wprost,
że **założenie nie jest tutaj rozstrzygalne** — i że trzeba zmienić warunki,
żeby je przetestować. To też jest wynik naukowy.

Okno porównania można wydłużyć (do 20 soli albo 1,5 s w obwodach) — część błędów
ujawnia się dopiero w dłuższej skali czasu.

---

## 8. Rozmowa z AI

Zakładka **Rozmowa** pozwala pytać o to, co widzisz na ekranie.

Warstwa AI dostaje rzeczywisty stan silnika: wartości wszystkich metryk, trendy
policzone z historii, listę zdarzeń i prawa fizyczne zapisane w modelu.

### Co widać pod odpowiedzią

**Raport walidacji** — każda liczba, na którą powołuje się model, jest porównywana
z silnikiem. Gdy się nie zgadza, zobaczysz obie wartości: podaną przez model
i prawdziwą.

**Karty eksperymentów** — propozycje zmian wraz z **przewidywaniem policzonym
przez silnik** („Naładowanie akumulatora 12,4 % → 48,1 %, zmiana +35,7"). Każdą
można zastosować jednym przyciskiem; zalecany wariant *Zastosuj w nowej gałęzi*
zachowuje oryginalny przebieg.

### Wyjaśnianie zdarzeń

W zakładce **Dziennik** przy każdym zdarzeniu jest przycisk *wyjaśnij*.
Odpowiedź zawiera wartości, które wywołały regułę, oraz mechanizm fizyczny.

### Tryb pracy

Domyślnie działa **silnik lokalny** — bez internetu, bez klucza, bez limitów.
Opcjonalnie można podłączyć dostawcę zewnętrznego w zakładce **Ustawienia**.

Jeśli dostawca zawiedzie, system automatycznie wróci do silnika lokalnego
i wyraźnie to oznaczy.

---

## 9. Generator misji

Zakładka **Generator** zamienia opis w języku naturalnym na scenariusz.

Przykłady, które system rozumie:

> Ośmioosobowa załoga na Marsie, habitat 900 m³, 600 m² paneli,
> burza pyłowa od 3 sola, przetrwać 12 soli.

> Szeregowy RLC 12 V, cewka 500 mH, kondensator 47 µF — zbadać rezonans.

> Dwie żarówki równolegle na baterii z dużą rezystancją wewnętrzną,
> prąd poniżej 3 A.

Panel pokazuje:

- **Rozpoznane elementy** — co system wyczytał z opisu,
- **Parametry scenariusza** — gotową konfigurację,
- **Cele misji** — mierzalne warunki zaliczenia,
- **Zakłócenia** — zaplanowane zdarzenia,
- **Walidator** — co zostało poprawione albo odrzucone.

Generator może używać **wyłącznie zatwierdzonych komponentów**: istniejących
parametrów w ich dopuszczalnych zakresach, istniejących metryk i akcji.
Wszystko inne jest odrzucane i wypisywane.

Gotową misję można uruchomić od razu albo dodać do listy scenariuszy.

---

## 10. Odczyty i wykresy

**Odczyty** — wszystkie metryki świata z paskiem zakresu bezpiecznego.
Wartości poza zakresem są wyróżnione. Kliknięcie dodaje metrykę do wykresów.

**Wykresy** — każda wybrana metryka ma własny wykres z pasmem bezpiecznym
i kursorem czasu. Przycisk **CSV** eksportuje pełny szereg czasowy aktywnej
gałęzi do arkusza kalkulacyjnego.

---

## 11. Zapis eksperymentów

Zakładka **Biblioteka**.

Zapisany plik zawiera **wszystko**: wszystkie gałęzie czasu z pełną historią,
parametry każdej gałęzi, dziennik akcji, rozmowę z AI wraz z raportami walidacji
oraz definicje misji wygenerowanych przez użytkownika.

- **Zapisz** (`Ctrl+S`) — do biblioteki aplikacji.
- **Eksport do pliku** — plik `.paradox.json` do przeniesienia na inny komputer.
- **Import z pliku** — wczytanie takiego pliku.
- **Notatki** — pole na hipotezę, obserwacje i wnioski; zapisuje się razem
  z eksperymentem.

---

## 12. Skróty klawiszowe

| Skrót | Działanie |
|---|---|
| `Spacja` | start i pauza |
| `Ctrl` + `→` | jeden krok do przodu |
| `Ctrl` + `←` | cofnięcie o jedną ramkę |
| `Ctrl` + `B` | nowa gałąź czasu |
| `Ctrl` + `S` | zapis eksperymentu |
| `Ctrl` + `R` | reset scenariusza |
| `Ctrl` + `N` | nowy eksperyment |
| `Ctrl` + `O` | biblioteka |
| `Ctrl` + `Enter` | wysłanie pytania do AI |

W widoku 3D: przeciąganie obraca kamerę, kółko przybliża, prawy przycisk przesuwa.

---

## 13. Rozwiązywanie problemów

**Widok 3D się nie uruchomił.** Panel pokaże komunikat, ale reszta aplikacji
działa normalnie — dane są dostępne na wykresach i w odczytach. Zwykle pomaga
aktualizacja sterownika karty graficznej.

**Symulacja działa wolno.** Zmniejsz mnożnik tempa albo liczbę metryk na wykresach.
Przy bardzo długich przebiegach historia jest automatycznie przerzedzana —
ramki ze zdarzeniami są zawsze zachowywane.

**AI odpowiada „tryb lokalny", mimo wybrania dostawcy.** Sprawdź w **Ustawieniach**,
czy włączone jest *Zezwól na wywołania dostawcy*. Jeśli tak, użyj przycisku
*Sprawdź połączenie* — komunikat wskaże przyczynę.

**Nie mogę usunąć eksperymentu.** Otwarty eksperyment jest chroniony przed
usunięciem. Otwórz inny albo utwórz nowy.

**Plik nie chce się wczytać.** Komunikat podaje przyczynę: obcy format,
nieobsługiwana wersja albo uszkodzona struktura.
