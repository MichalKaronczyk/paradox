# PARADOX — AI Reality Engine

**Aplikacja desktopowa do nauki przedmiotów ścisłych przez interaktywne symulacje 3D.**

**Problem.** Uczeń, który nie rozumie zjawiska, zwykle nie wie, czego nie rozumie. Ma w głowie model
działający w większości sytuacji — „prąd zużywa się w obwodzie", „panele dają prąd cały czas".
Nauczyciel może powiedzieć „to nieprawda", ale powiedzenie nie jest dowodem. Symulatory pokazują,
**jak jest**; nie pokazują, **dlaczego przekonanie ucznia jest błędne**.

**Rozwiązanie — Misconception Mirror.** Uczeń wybiera swoje założenie z listy. PARADOX uruchamia
*drugi przebieg tego samego silnika numerycznego*, w którym wyłączone jest dokładnie to prawo fizyki,
które dane założenie narusza. Oba przebiegi startują z identycznego stanu i są liczone tym samym
integratorem — różnią się jednym członem w jednym równaniu. Uczeń dostaje wykres obu światów, moment
ich rozejścia się, skutki uboczne założenia i werdykt zbudowany wyłącznie z liczb silnika.
Zaimplementowano 12 takich osi błędów poznawczych.

**Alternatywne rzeczywistości.** Każda decyzja tworzy nową gałąź czasu. Można cofnąć symulację przed
krytyczny moment, zmienić jeden parametr i zobaczyć obie historie nałożone na jednym wykresie.

**Dwa środowiska.** *Kolonia marsjańska* — 20 równań różniczkowych całkowanych metodą Rungego-Kutty
4. rzędu: ciśnienia cząstkowe czterech gazów, metabolizm załogi, skruber CO₂, elektrolizer, reaktor
Sabatiera, ISRU, fotosynteza limitowana zależnością Michaelisa-Menten, bilans cieplny, fotowoltaika
z cyklem dobowym Marsa, rozdział mocy według priorytetów, nieszczelności, burze pyłowe.
*Laboratorium obwodów* — zmodyfikowana analiza węzłowa rozwiązywana w każdym kroku czasowym, modele
towarzyszące metody trapezów, metoda Newtona-Raphsona z ograniczaniem złącza p-n dla diod, osiem
topologii od dzielnika napięcia po mostek Graetza.

**Wykorzystanie AI.** Zasada rozstrzygająca: **obliczenia są wykonywane całkowicie niezależnie od AI**.
Model językowy nie jest źródłem żadnej liczby — jest warstwą wyjaśniającą nad deterministycznym silnikiem.
Otrzymuje rzeczywisty stan silnika: wartości metryk, trendy z historii ramek, zdarzenia i prawa fizyczne
zapisane w modelu. Każda odpowiedź przechodzi trójstopniową walidację: liczby wstawiane są przez znaczniki
podstawiane wartościami z silnika; każde cytowanie jest porównywane z silnikiem, a rozbieżność pokazywana
uczniowi jako **błąd modelu** wraz z wartością prawdziwą; każdy proponowany eksperyment jest sprawdzany
wobec listy dozwolonych parametrów i **faktycznie przeliczany** — uczeń widzi „akumulator 12,4 % → 48,1 %",
a nie „to prawdopodobnie pomoże". Domyślnie działa wbudowany **silnik lokalny**: bez internetu, bez klucza
API. Opcjonalnie można podłączyć darmowego dostawcę; przy awarii system wraca do trybu lokalnego i wyraźnie
to oznacza. **Generator misji** zamienia opis w języku naturalnym na scenariusz — tylko w granicach
zatwierdzonych komponentów, z jawnym raportem, co odrzucono.

| Typowe rozwiązanie | PARADOX |
|---|---|
| Symulator pokazuje, jak jest | Pokazuje też, jak **byłoby**, gdyby uczeń miał rację |
| AI opowiada o wynikach | AI jest **walidowana wobec wyników** |
| Jedna linia czasu | Drzewo alternatywnych rzeczywistości do porównania |
| Wymaga konta i internetu | Działa w całości lokalnie, bez klucza API |

**Weryfikacja:** 223 testy zaliczone. Ładowanie RC wobec wzoru analitycznego — błąd 2,5·10⁻⁶ V.
Obwód LC — energia zachowana poniżej 0,1 %. Masa gazu przez 3 sole — błąd względny poniżej 10⁻⁶.
Dwa identyczne przebiegi dają bitowo identyczne wyniki.
