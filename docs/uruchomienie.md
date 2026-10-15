# PARADOX — instrukcja uruchomienia

Dokument opisuje uruchomienie gotowej aplikacji i wymagania sprzętowe.
Obsługa programu: osobny dokument *Instrukcja obsługi*.

---

## 1. Wymagania

### Sprzęt

| Składnik | Minimum | Zalecane |
|---|---|---|
| Procesor | dwurdzeniowy, 2 GHz | czterordzeniowy |
| Pamięć RAM | 4 GB | 8 GB |
| Miejsce na dysku | 300 MB | 500 MB |
| Karta graficzna | obsługa WebGL 1.0 (każda z ostatnich kilkunastu lat, również zintegrowana) | — |
| Rozdzielczość ekranu | 1366 × 768 | 1920 × 1080 |

### System

- **Windows 10 lub nowszy, 64-bitowy.**
- Połączenie z internetem **nie jest potrzebne** — aplikacja działa w całości lokalnie.
- Nie są wymagane uprawnienia administratora (przy wersji przenośnej).
- Nie trzeba instalować żadnego dodatkowego oprogramowania: środowiska uruchomieniowego,
  bibliotek graficznych ani .NET.

---

## 2. Trzy sposoby uruchomienia

### 2.1 Instalator (zalecany)

1. Uruchom **`PARADOX-1.0.0-x64.exe`**.
2. Windows wyświetli ostrzeżenie *„System Windows ochronił Twój komputer"* —
   aplikacja nie ma płatnego podpisu cyfrowego. Kliknij **Więcej informacji**,
   a następnie **Uruchom mimo to**.
3. Wybierz katalog instalacji (domyślnie w profilu użytkownika — instalacja
   nie wymaga uprawnień administratora).
4. Po zakończeniu PARADOX będzie dostępny w menu Start i na pulpicie.

Odinstalowanie: *Ustawienia → Aplikacje → PARADOX → Odinstaluj*.

### 2.2 Wersja przenośna

Uruchom **`PARADOX-1.0.0-portable.exe`**. Aplikacja startuje bez instalacji —
działa również z pamięci USB, w pracowni komputerowej bez praw administratora.

Przy pierwszym uruchomieniu plik rozpakowuje się do katalogu tymczasowego,
więc start trwa kilkanaście sekund dłużej niż w wersji zainstalowanej.

### 2.3 Archiwum ZIP

1. Rozpakuj **`PARADOX-1.0.0-x64.zip`** do dowolnego katalogu.
2. Uruchom **`PARADOX.exe`** z rozpakowanego katalogu.

Nie przenoś samego pliku `PARADOX.exe` — potrzebuje pozostałych plików z katalogu.

---

## 3. Pierwsze uruchomienie

Po starcie (około 2 sekundy) zobaczysz scenariusz *Baza Arcadia — pierwsze 10 soli*
z zatrzymaną symulacją.

Żeby sprawdzić, czy wszystko działa:

1. Naciśnij **spację** — symulacja rusza, Słońce zaczyna przesuwać się po niebie,
   wskaźniki na dole okna zmieniają wartości.
2. Przeciągnij myszą po widoku 3D — kamera powinna się obracać.
3. Otwórz zakładkę **Wykresy** po prawej — powinny rysować się przebiegi.

Jeżeli wszystkie trzy rzeczy działają, aplikacja jest w pełni sprawna.

---

## 4. Gdzie zapisują się dane

Eksperymenty i ustawienia trafiają do katalogu danych użytkownika:

```
C:\Users\<nazwa użytkownika>\AppData\Roaming\PARADOX\
    eksperymenty\          zapisane eksperymenty (.json)
    ustawienia.json        ustawienia aplikacji
```

Katalog otworzysz z aplikacji: menu **Pomoc → Katalog danych**.

Aplikacja **nie zapisuje niczego poza tym katalogiem** i nie wysyła żadnych
danych na zewnątrz — chyba że użytkownik świadomie włączy zewnętrznego
dostawcę AI w zakładce *Ustawienia*.

---

## 5. Tryb AI

Domyślnie działa **silnik lokalny** — bez internetu, bez klucza API, bez limitów.
Nie trzeba niczego konfigurować.

Podłączenie zewnętrznego dostawcy (opcjonalne) opisano w *Instrukcji obsługi*,
rozdział 8.

---

## 6. Rozwiązywanie problemów

**Windows blokuje uruchomienie („Nieznany wydawca").**
Aplikacja nie ma płatnego certyfikatu podpisu kodu. Kliknij *Więcej informacji*
→ *Uruchom mimo to*. Jeżeli blokuje program antywirusowy, dodaj plik do wyjątków.

**Okno otwiera się czarne albo widok 3D nie działa.**
Przyczyną jest brak obsługi WebGL — zwykle przestarzały sterownik karty graficznej.
Zaktualizuj sterownik. Aplikacja działa dalej bez widoku 3D: wszystkie dane są
dostępne na wykresach i w panelu odczytów, panel widoku pokaże komunikat.

**Aplikacja działa wolno.**
Zmniejsz mnożnik tempa na pasku górnym (np. z 4× na 1×) albo ogranicz liczbę
metryk pokazywanych na wykresach. Przy bardzo długich przebiegach historia jest
automatycznie przerzedzana.

**Nie widać polskich znaków.**
Aplikacja używa czcionek systemowych Windows — problem nie powinien wystąpić.
Jeżeli jednak wystąpi, sprawdź ustawienia regionalne systemu.

**Chcę przenieść eksperymenty na inny komputer.**
W zakładce *Biblioteka* użyj przycisku **Eksport do pliku**. Powstały plik
`.paradox.json` zawiera komplet danych — wszystkie gałęzie czasu, parametry,
dziennik i rozmowę z AI. Na drugim komputerze: **Import z pliku**.

---

## 7. Uruchomienie ze źródeł (dla jury i nauczycieli)

Jeżeli zamiast gotowej binarki wolicie uruchomić aplikację z kodu:

```bash
npm install
npm run dev
```

Szczegóły w dokumencie *Instrukcja kompilacji*. Wymagany wyłącznie Node.js 20+.
