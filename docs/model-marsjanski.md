# Model kolonii marsjańskiej

Dokumentacja naukowa świata `mars`. Opisuje równania, stałe i ich źródła.

Implementacja: `src/worlds/mars/model.ts`.
Wszystkie wielkości w układzie SI. Całkowanie: metoda Rungego-Kutty 4. rzędu,
domyślny krok 20 s.

---

## 1. Zmienne stanu

Wektor całkowania ma 20 składowych:

| Zmienna | Opis | Jednostka |
|---|---|---|
| `mO2` | masa tlenu w atmosferze habitatu | kg |
| `mCO2` | masa dwutlenku węgla | kg |
| `mN2` | masa azotu (gaz buforowy) | kg |
| `mH2Ov` | masa pary wodnej | kg |
| `T` | temperatura powietrza w habitacie | K |
| `water` | woda ciekła w zbiorniku | kg |
| `battery` | energia zgromadzona w akumulatorze | J |
| `biomass` | sucha masa upraw | kg |
| `food` | zapas żywności | kg |
| `co2Store` | CO₂ wychwycony przez skruber | kg |
| `h2Store` | wodór z elektrolizy | kg |
| `ch4Store` | metan (paliwo) | kg |
| `o2Reserve` | tlen w butlach awaryjnych | kg |
| `dust` | zapylenie paneli | 0–1 |
| `storm` | intensywność burzy pyłowej | 0–1 |
| `health` | zbiorczy wskaźnik stanu załogi | 0–1 |
| `eSolar`, `eUsed`, `eShed` | liczniki energii (produkcja, zużycie, odrzut) | J |
| `waterLost` | woda utracona bezpowrotnie | kg |

---

## 2. Atmosfera

### Ciśnienia cząstkowe

Równanie Clapeyrona dla każdego składnika:

```
p_i = (m_i / M_i) · R · T / V
```

gdzie `R = 8,314462618 J/(mol·K)`, a masy molowe to odpowiednio
O₂ 0,0319988, CO₂ 0,0440095, N₂ 0,0280134 i H₂O 0,01801528 kg/mol.

Ciśnienie całkowite to suma ciśnień cząstkowych.

### Progi bezpieczeństwa

Wartości robocze oparte na wymaganiach NASA-STD-3001 dla atmosfer załogowych:

| Wielkość | Próg | Skutek przekroczenia |
|---|---|---|
| pO₂ | < 16 kPa | hipoksja |
| pO₂ | > 30 kPa | podwyższone ryzyko pożaru |
| pCO₂ | > 700 Pa | spadek sprawności poznawczej |
| pCO₂ | > 1300 Pa | stan zagrożenia życia |
| ciśnienie całkowite | < 52 kPa | dekompresja |
| temperatura | poza 18–26 °C | dyskomfort; poza 10–33 °C zagrożenie |

### Nieszczelność

Przepływ przez mikroszczeliny proporcjonalny do różnicy ciśnień wobec atmosfery
Marsa (610 Pa):

```
ṁ_leak = k · A_leak · (p_total − p_Mars)
```

gdzie `k = 3·10⁻¹¹ kg/(s·Pa)` na jednostkę parametru nieszczelności.
Gaz ucieka proporcjonalnie do udziałów masowych składników.

### Wilgotność

Osuszacz aktywny sprowadza ciśnienie pary do nastawy 1100 Pa (ok. 45 % wilgotności
względnej w 21 °C) w granicach wydajności 45 kg/dobę. Dodatkowo działa
**wykraplanie samoczynne**: para powyżej ciśnienia nasycenia skrapla się na
przegrodach ze stałą czasową 600 s.

Ciśnienie nasycenia — wzór Magnusa-Tetensa:

```
p_sat(T) = 610,94 · exp(17,625 · t / (t + 243,04))      t = T − 273,15 [°C]
```

Dokładność lepsza niż 1 % w zakresie −40…+50 °C, czyli w całym zakresie pracy
habitatu. Poza tym zakresem wzór zawyża wynik, co nie ma znaczenia, bo takie
temperatury są odcięte w ograniczniku stanu.

---

## 3. Metabolizm załogi

Wartości dobowe na osobę, zgodne z tabelami NASA *Baseline Values and Assumptions
Document* (BVAD):

| Wielkość | Wartość |
|---|---|
| zużycie tlenu | 0,84 kg/dobę |
| produkcja CO₂ | 1,0 kg/dobę |
| woda (picie + higiena) | 3,6 kg/dobę |
| żywność (sucha masa) | 0,62 kg/dobę |
| ciepło metaboliczne | 117 W |
| para wodna (oddech + pot) | 2,3 kg/dobę |

Tempo metabolizmu jest skalowane aktywnością `0,75 + 0,5 · health`, więc osłabiona
załoga zużywa mniej tlenu, ale też wolniej wraca do formy.

### Wskaźnik kondycji

Obciążenie fizjologiczne to suma składowych:

```
stress = 2,2·hipoksja + 0,8·hiperoksja + 1,6·CO₂ + 1,4·ciśnienie
       + chłód + przegrzanie + głód + pragnienie
```

Każda składowa jest znormalizowanym przekroczeniem progu. Kondycja spada
proporcjonalnie do obciążenia ze stałą czasową 0,35 doby i odbudowuje się
ze stałą 0,6 doby, ale **wyłącznie przy braku obciążenia**.

---

## 4. Bilans energetyczny

### Fotowoltaika

```
P = I₀ · A · η · cos(z) · (1 − 0,92·burza) · (1 − 0,75·pył)
```

- `I₀ = 589 W/m²` — średnia stała słoneczna na orbicie Marsa,
- `η = 0,26` — sprawność paneli,
- `cos(z)` — kosinus kąta zenitalnego liczony z kąta godzinowego i szerokości
  areograficznej (deklinacja pominięta),
- doba marsjańska (sol) = 88 775 s.

### Rozdział mocy

Odbiorniki są obsługiwane **według priorytetów**, odwzorowujących realne procedury:

1. systemy podstawowe (900 W),
2. skruber CO₂,
3. ogrzewanie,
4. chłodzenie,
5. kondensator wilgoci,
6. elektrolizer,
7. ISRU,
8. reaktor Sabatiera,
9. oświetlenie upraw.

Dostępna moc to produkcja fotowoltaiki plus możliwe rozładowanie akumulatora.
Odbiorniki poniżej progu dostają tyle, ile zostało — stan ten jest zgłaszany jako
zdarzenie *deficyt mocy*.

### Akumulator

Sprawność ładowania i rozładowania po 95 %. Maksymalna moc: 500 W na każdą kWh
pojemności. Nadwyżka, której nie da się zmagazynować ani zużyć, jest zliczana
jako energia odrzucona.

Test bilansu energii sprawdza, że suma `wyprodukowane − zużyte − odrzucone −
zmagazynowane` jest **dodatnia** (energia może ginąć na sprawności, nigdy nie
może się pojawić) i nie przekracza tego, co wynika ze sprawności konwersji.

---

## 5. Bilans cieplny

```
dT/dt = (Q_wew − UA·(T − T_zewn) − Q_chłodzenia) / (m_powietrza·c_p + C_konstrukcji)
```

Źródła ciepła wewnętrznego: metabolizm załogi, grzałki, straty urządzeń (85 %
pobranej mocy), ciepło odpadowe lamp, egzotermiczna reakcja Sabatiera,
ciepło skraplania.

Regulator jest **dwukierunkowy i proporcjonalny**: grzałki dogrzewają,
pompa ciepła o współczynniku wydajności COP = 3 odprowadza nadmiar na radiator
zewnętrzny. Bez chłodzenia habitat z lampami upraw przegrzewałby się w dzień.

Temperatura zewnętrzna — model dobowy:

```
T_amb(t) = (200 + 15·cos φ) + 38·cos φ · sin(2π·(frakcja_sola − 0,28))
```

Dla szerokości 18° daje zakres około −95…−23 °C, zgodny z pomiarami łazików
w rejonach równikowych.

---

## 6. Procesy chemiczne

### Skruber CO₂ (adsorpcja na aminach)

Wydajność zależy od ciśnienia cząstkowego — adsorpcja nasyca się przy niskim
stężeniu:

```
ṁ_scrub = (10 kg/dobę) · obciążenie · pCO₂ / (pCO₂ + 150 Pa)
```

To jest mechanizm, którego dotyczy oś błędu „skruber usuwa cały CO₂ natychmiast".
W stanie ustalonym dla czteroosobowej załogi daje pCO₂ około 250 Pa.

### Elektroliza wody

```
2 H₂O → 2 H₂ + O₂
```

Udział masowy tlenu w produktach: `M(O₂) / 2·M(H₂O) = 0,888`.
Koszt energetyczny: 4,8 kWh na kilogram przerobionej wody (wartość techniczna
przy sprawności około 70 %). Przerób maksymalny 9 kg/dobę.

### Reaktor Sabatiera

```
CO₂ + 4 H₂ → CH₄ + 2 H₂O        ΔH = −165 kJ/mol
```

Przerób ograniczony dostępnością CO₂ ze skrubera i wodoru z elektrolizy.
Maksymalnie 4 kg CO₂ na dobę, koszt 0,35 kWh/kg, ciepło reakcji trafia do bilansu
cieplnego habitatu.

### ISRU — pozyskiwanie wody z regolitu

Do 6 kg wody na dobę, koszt 2,6 kWh na kilogram (podgrzewanie regolitu).

### Obieg wody

Wejścia: ISRU, odzyskany kondensat, woda z reakcji Sabatiera, odzyskana woda szara.
Wyjścia: elektroliza, pobór załogi, podlewanie i transpiracja upraw.

Sprawność odzysku dotyczy **zarówno wody szarej, jak i kondensatu** — żaden
układ uzdatniania nie jest idealny. Przy nastawie 88 % każdy obieg traci 12 %
przechodzącej wody, co po kilkunastu solach jest już dobrze widoczne.
To jest mechanizm osi błędu „obieg zamknięty nie traci wody".

---

## 7. Uprawy

### Fotosynteza

```
6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂
```

Na kilogram suchej biomasy przypada 1,47 kg CO₂ i 1,07 kg O₂.

Tempo przyrostu:

```
ṁ_biomasa = Y · P_światła · f(CO₂) · f(woda) · f(T)
```

- `Y = 1,1·10⁻⁸ kg/J` — wydajność konwersji energii świetlnej na biomasę,
- `P_światła = min(P_lamp · 0,42, A_upraw · 320 W/m²)` — tylko 42 % mocy lamp
  trafia w zakres fotosyntetycznie czynny, a nadmiar ponad 320 W/m² nie zwiększa plonu,
- `f(CO₂) = pCO₂ / (pCO₂ + 45 Pa)` — zależność Michaelisa-Menten,
- `f(T)` — optimum przy 22 °C, zanik przy odchyleniu 25 K.

Transpiracja: 7 kg wody na kilogram przyrostu biomasy. Woda trafia do atmosfery
jako para i wraca przez kondensator.

Zbiór zamienia 45 % biomasy na żywność, pozostawiając materiał siewny.

---

## 8. Środowisko

### Pył

Osadzanie na panelach: 1,2 % na sol w warunkach normalnych, do 35 % na sol
w czasie burzy. Pełne zapylenie obniża uzysk o 75 %. Wyjście EVA sprowadza
zapylenie do 1 % kosztem 8 kg wody i lekkiego spadku kondycji załogi.

### Burza pyłowa

Tłumi promieniowanie docierające do paneli do 92 %. Zanika wykładniczo ze stałą
czasową 2,4 sola.

---

## 9. Osie błędów poznawczych

| Oś | Co zmienia w równaniach |
|---|---|
| Liczy się ilość tlenu, nie ciśnienie | wskaźnik fizjologiczny liczony z masy O₂ na osobę (stała kalibracyjna 955), całkowicie niezależny od kubatury |
| Rośliny produkują tlen bez ograniczeń | `f(CO₂) = 1`, `f(woda) = 1` |
| Panele dają prąd cały czas | `cos(z) = 0,82` niezależnie od pory |
| Skruber usuwa cały CO₂ natychmiast | zniesiony limit wydajności adsorpcji |
| Izolowany habitat nie traci ciepła | `UA = 0` |
| Obieg zamknięty nie traci wody | sprawność odzysku = 1 |

Każda z nich jest **jedną zmianą w jednym miejscu równania**, co pozwala
przypisać obserwowaną rozbieżność do konkretnego prawa fizyki.

---

## 10. Scenariusze

| Scenariusz | Zagadnienie |
|---|---|
| Baza Arcadia — pierwsze 10 soli | konfiguracja nominalna, utrzymanie parametrów w zakresie |
| Burza pyłowa nad Arcadia | przetrwanie przy spadku produkcji energii o ponad 90 % |
| Szklarnia — obieg zamknięty | doprowadzenie do dodatniego bilansu tlenowego |
| Wielka kopuła | ta sama infrastruktura, 900 m³ — nadążanie za objętością |
| Mikropęknięcie poszycia | diagnoza i stabilizacja atmosfery przy utracie ciśnienia |

---

## 11. Źródła wartości stałych

- NASA *Baseline Values and Assumptions Document* (BVAD) — metabolizm załogi,
  wydajności systemów podtrzymywania życia.
- NASA-STD-3001 — progi bezpieczeństwa atmosfery załogowej.
- Dane misji MER i MSL — stała słoneczna na orbicie Marsa, dobowy przebieg
  temperatury, wpływ pyłu na panele.
- Tablice termodynamiczne — ciepła właściwe, entalpie reakcji, ciśnienie
  nasycenia pary wodnej.
- Stechiometria reakcji — podstawowe równania chemiczne.

Wszystkie stałe są zebrane w `src/core/constants.ts` i `RIG` w `model.ts`,
każda z komentarzem opisującym jej znaczenie i jednostkę.
