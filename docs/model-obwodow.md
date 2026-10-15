# Model obwodów elektrycznych

Dokumentacja naukowa świata `circuits`. Opisuje solver, modele elementów
i bibliotekę topologii.

Implementacja: `src/worlds/circuits/mna.ts` (solver) oraz `topologies.ts` (układy).
Domyślny krok czasowy: 50 µs.

---

## 1. Zmodyfikowana analiza węzłowa

Solver odpowiada klasycznemu podejściu stosowanemu w SPICE.

### Niewiadome

- potencjały wszystkich węzłów poza masą (`N` niewiadomych),
- prądy gałęzi źródeł napięciowych (`M` niewiadomych).

Układ ma rozmiar `N + M` i jest rozwiązywany eliminacją Gaussa z częściowym
wyborem elementu głównego.

### Stemplowanie elementów

**Konduktancja** między węzłami `a` i `b`:

```
G[a][a] += g    G[b][b] += g    G[a][b] −= g    G[b][a] −= g
```

**Źródło prądowe** wtłaczające prąd `i` do węzła:

```
z[from] −= i    z[into] += i
```

**Źródło napięciowe** (gałąź `k`) z rezystancją wewnętrzną `R_s`:

```
A[a][k] += 1    A[k][a] += 1
A[b][k] −= 1    A[k][b] −= 1
A[k][k] −= R_s
z[k] = U(t)
```

Równanie gałęzi: `v_a − v_b − R_s·i_k = U(t)`.

**Źródło prądowe sterowane napięciem** (VCCS) — używane wyłącznie przez model
hipotezy „prąd zużywa się w obwodzie":

```
A[p][c⁺] += g_m    A[p][c⁻] −= g_m
A[q][c⁺] −= g_m    A[q][c⁻] += g_m
```

### Minimalna konduktancja

Do każdego węzła dołączona jest konduktancja `g_min = 10⁻¹² S` względem masy.
Bez niej węzeł odcięty rozwartym łącznikiem dawałby macierz osobliwą.

---

## 2. Elementy reaktancyjne — modele towarzyszące

### Kondensator

Metoda trapezów:

```
i_{n+1} = (2C/h)·v_{n+1} − [(2C/h)·v_n + i_n]
```

czyli konduktancja zastępcza `G_eq = 2C/h` równolegle ze źródłem prądowym
`I_eq = G_eq·v_n + i_n`.

### Cewka

```
i_{n+1} = (h/2L)·v_{n+1} + [i_n + (h/2L)·v_n]
```

### Rozruch metodą Eulera wstecz

Pierwszy krok jest liczony metodą Eulera wstecz, bo prąd początkowy elementu
**nie jest jeszcze znany** — w chwili zamknięcia obwodu napięcie źródła zmienia
się skokowo. Trapezy z założonym `i₀ = 0` dałyby błąd rzędu `U·h/(2τ)`,
widoczny gołym okiem na początku przebiegu.

Rozruch Eulerem sprowadza błąd pierwszego kroku do `O(h²/τ²)`. Testy potwierdzają
dokładność 2,5·10⁻⁶ V dla ładowania RC przy 5 V i kroku 100 µs.

### Analiza stałoprądowa

Przy `h = 0` kondensator jest rozwarty, a cewka zwarta (wnosi własną niewiadomą
o zerowym napięciu gałęzi). Używane do wyznaczania punktu pracy.

### Rozwiązanie chwilowe i hak `rebase`

Funkcja `instantaneousSolve` wyznacza stan w chwili `t⁺` przy zadanych wielkościach
ciągłych (napięcia kondensatorów, prądy cewek) — realizuje to krokiem o pomijalnej
długości, więc używa dokładnie tego samego solvera.

To jest podstawa haka `rebase`: gdy użytkownik zmieni pojemność albo indukcyjność
w trakcie pracy, zapamiętane wartości w modelach towarzyszących zostały policzone
dla **innego elementu**. `rebase` zachowuje tylko wielkości ciągłe i wyznacza
resztę od nowa.

---

## 3. Elementy nieliniowe

### Dioda

Równanie Shockleya:

```
i = I_s · (exp(v / (n·V_T)) − 1)
```

gdzie `V_T = 25,852 mV` (napięcie termiczne w 300 K).

Linearyzacja metodą Newtona-Raphsona w punkcie `v₀`:

```
G_eq = I_s/(n·V_T) · exp(v₀/(n·V_T))
I_eq = i(v₀) − G_eq·v₀
```

### Ograniczanie napięcia złącza

Bez ograniczania iteracje Newtona rozbiegają się — funkcja wykładnicza przy
kroku kilku woltów daje przepełnienie zmiennoprzecinkowe.

Zaimplementowany jest klasyczny algorytm `pnjlim` ze SPICE, który ogranicza
**zmianę** napięcia między iteracjami, a nie samą wartość:

```
jeśli v_new > v_crit oraz |v_new − v_old| > 2·V_T:
    v_new = v_old + V_T · ln(1 + (v_new − v_old)/V_T)
```

gdzie `v_crit = n·V_T · ln(n·V_T / (√2 · I_s))`.

To rozróżnienie jest istotne. Pierwotna implementacja ograniczała wartość
bezwzględną do 0,85 V, co sprawiało, że dioda przy dużym prądzie zamieniała się
w rezystor o stałej konduktancji — prostownik mostkowy dawał wtedy 6,5 V zamiast
poprawnych 9,7 V. Po wprowadzeniu `pnjlim` wynik zgadza się z teorią.

---

## 4. Przebiegi źródeł

| Kształt | Wzór |
|---|---|
| stały | `U = U_dc` |
| sinusoidalny | `U = U_dc + A·sin(2πft + φ)` |
| prostokątny | `U = U_dc ± A` |
| trójkątny | przebieg liniowy w obu połówkach okresu |

---

## 5. Biblioteka topologii

Osiem zatwierdzonych układów. Każdy to czysta funkcja `parametry → netlista`.
Lista stanowi **białą listę komponentów** dla generatora misji i warstwy AI.

| Układ | Elementy | Zagadnienie |
|---|---|---|
| Dzielnik napięcia | V, R1, R2 | proporcjonalny podział napięcia |
| Obwód RC | V, łącznik, R1, C1 | stała czasowa τ = RC |
| Obwód RL | V, łącznik, R1, L1 | stała czasowa τ = L/R |
| Szeregowy RLC | V, łącznik, R1, L1, C1 | drgania tłumione, rezonans |
| Dwie żarówki równoległe | V z R_wew, łącznik, 2× odbiornik | rezystancja zastępcza, spadek na źródle |
| Mostek Graetza | V~, 4 diody, R obciążenia, C filtru | prostowanie dwupołówkowe, tętnienia |
| Dwa oczka Kirchhoffa | V1, V2, R1, R2, R3 | jednoczesne spełnienie obu praw |
| Filtr górnoprzepustowy | V~, C1, R1 | częstotliwość graniczna f_g = 1/(2πRC) |

Każda topologia ma dołączony schemat (pozycje węzłów i trasy gałęzi)
wykorzystywany przez widok 3D.

---

## 6. Osie błędów poznawczych

| Oś | Zmiana w obwodzie |
|---|---|
| Prąd zużywa się w obwodzie | do węzła za każdym rezystorem dołączone źródło sterowane odprowadzające 30 % prądu do masy — obwód przestaje spełniać I prawo Kirchhoffa |
| Napięcie dzieli się po równo | wszystkie rezystory otrzymują wartość średnią, co odtwarza przewidywanie równego podziału |
| Kondensator ładuje się natychmiast | rezystancja ograniczająca prąd ładowania zmniejszona 200×; pojemność bez zmian, więc energia końcowa pozostaje ta sama |
| Bateria daje stały prąd | źródło napięciowe zamienione na prądowe o wartości wyznaczonej dla obciążenia nominalnego |
| Cewka to zwykły drut | indukcyjność pomijalna |
| Każdy odbiornik zwiększa opór | żarówki połączone szeregowo zamiast równolegle |

Uwaga projektowa: oś „kondensator ładuje się natychmiast" celowo **nie** zmienia
pojemności. Zmniejszenie C zmieniłoby energię zgromadzoną w elemencie
(`E = ½CU²`) i zafałszowałoby porównanie — uczeń widziałby różnicę, która nie
wynika z badanego założenia. O szybkości ładowania decyduje stała czasowa
`τ = R·C`, czyli ograniczenie prądu, i to ono jest zmieniane.

---

## 7. Weryfikacja wobec rozwiązań analitycznych

Wyniki testów matematycznych (`tests/mna.test.ts`):

| Zagadnienie | Odniesienie | Błąd |
|---|---|---|
| Dzielnik 10 V / 1 kΩ / 3 kΩ | 7,5 V i 2,5 mA | < 10⁻⁷ |
| Rezystancja wewnętrzna źródła | U = SEM − R_w·I | < 10⁻⁹ |
| Rezystory równoległe 24 ‖ 24 | 12 Ω | < 10⁻⁹ |
| I prawo Kirchhoffa | suma prądów w węźle = 0 | < 10⁻⁹ |
| II prawo Kirchhoffa | suma napięć w oczku = SEM | < 10⁻⁷ |
| Bilans mocy | P źródła = Σ P odbiorników | < 10⁻⁹ W |
| Superpozycja | odpowiedź = suma odpowiedzi | < 10⁻⁹ |
| Ładowanie RC | `U(1 − e^(−t/RC))` | < 10⁻⁵ V |
| Rozładowanie RC | `U₀·e^(−t/RC)` | < 10⁻⁴ V |
| Narastanie prądu w RL | `(U/R)(1 − e^(−tR/L))` | < 10⁻⁶ A |
| Obwód LC | zachowanie energii przez okres | < 0,1 % |
| Okres drgań LC | `T = 2π√(LC)` | < 10⁻³ s |
| RLC — częstotliwość drgań tłumionych | `ω_d = √(ω₀² − α²)` | zgodne do 2 miejsc |
| RLC — przeregulowanie | `exp(−πζ/√(1−ζ²))` | zgodne do 1 miejsca |
| Dioda — punkt pracy | przecięcie charakterystyki z prostą obciążenia | < 10⁻⁹ A |
| Dioda zaporowo | prąd pomijalny | < 10⁻¹² A |
| Dioda przy 100 A | zbieżność i sensowny spadek napięcia | zbieżne |

Dodatkowo sprawdzane: niezależność wyniku od kolejności elementów w netliście
oraz brak błędu przy węzłach bez połączenia z masą.

---

## 8. Scenariusze

| Scenariusz | Cel dydaktyczny |
|---|---|
| Dzielnik napięcia | rozkład napięcia proporcjonalny do rezystancji |
| Ładowanie kondensatora | stała czasowa, 63 % po τ, 95 % po 3τ |
| Obwód drgający RLC | dobór rezystancji do tłumienia krytycznego |
| Dwie żarówki | czy dołączenie drugiej żarówki przygasza pierwszą |
| Prostownik mostkowy | dobór filtru do tętnień poniżej 1 V |
| Dwa oczka Kirchhoffa | bilans prądów i mocy przy dwóch źródłach |
