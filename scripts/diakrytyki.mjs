/**
 * Jednorazowe narzędzie: uzupełnienie polskich znaków diakrytycznych
 * w tekstach widocznych dla użytkownika.
 *
 * Słownik jest zapisany w formach poprawnych; klucze ASCII powstają przez
 * zdjęcie znaków diakrytycznych, więc każde słowo wystarczy napisać raz.
 *
 * Chronione są miejsca, które MUSZĄ pozostać w ASCII:
 *  - tablice `keywords` w bazie wiedzy (dopasowywane do tekstu po normalizacji),
 *  - listy słów i wyrażenia regularne w generatorze misji,
 *  - funkcja `normalise`, która te znaki usuwa.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { globSync } from 'node:fs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Formy poprawne. Klucz ASCII wyliczany automatycznie. */
const SLOWA = `
się więc więcej może można możesz możliwe są część części między już też także żeby
żaden żadna żadnej żadnych żadnego każdy każda każde każdej każdym każdego wszędzie
które która którym której który których coś dzięki jeśli jesteś niż niżej niższa niższe
niższy wyższa wyższy największy największa największym większa większej większy większym
prąd prądu prądy prądów prądzie prądowe prądową napięcie napięcia napięciu napięciem
napięciowe napięć źródła źródło źródeł źródle źródłem źródłowy źródłowego ciśnienie
ciśnienia ciśnieniu ciśnień ciśnieniami ciśnieniem poniżej powyżej gałąź gałęzi gałęzie
gałęzią gałęziach wartość wartości wartością żarówki żarówka żarówek żarówkę załoga
załogi załogę życia życie żyje pyłowa pyłowe pyłu pył pyłem cząstkowe cząstkowego
cząstkowym cząstkowych cząstkowymi cząstkowa błąd błędów błędu błędy błędne błędny
błędna błędnego całkowite całkowitego całkowitym całkowania całkowany całkowanych
całkowicie całego cała całe całości cały świat świata światy świecie światła światłem
światło słońce słońcem słoneczna słoneczne słonecznej słonecznego wyłącznie wyłączony
wyłączone wyłącza wyłącz wyłączono wyłączyć włącz włączony włączone łącznik łącznie
ładowanie ładowania ładowaniu ładuje naładowanie naładowany rozładowanie rozładowany
rozładowaniu rozładowuje rozładuj ładunek układzie układ układu układów równoległe
równoległym równoległych równoległa równa równo równy równych równe równanie równania
równań równaniu również równoczesnego różnica różnicy różnicę różnic różni różne
różnych różniczkowych rozwiązania rozwiązanie rozwiązywana rozwiązywane rozwiązuje
długość długo pojemność pojemności częstotliwość częstotliwości obciążenie obciążenia
obciążeniem obciążeniu przeciążenie zużywa zużycie zużyta zużyto zużywana zużywają
zwiększa zwiększenie zwiększ zwiększyć językowy językowego języka języku działa
działają działania działanie działającej założenie założenia założoną podział rozdział
kondycję węzła węzeł węźle węzłem węzłów węzłowa węzły głód ciepło ciepła opór płynący
płynie płynących pełny pełna pełnej pełnego własna własny własnej własnych właściwe
miał miało było były był być dało udało nieszczelność nieszczelności stała stałej
stałe stałym stałoprądowa stałoprądowej stały dobę bezpieczeństwa osiągnięty osiąga
osiągnął osiągnięcie postęp występuje zdarzeń urządzeń urządzenia urządzenie narzędzia
narzędzie będzie będą sprawność sprawności wilgotność objętość objętości objętością
prędkość prędkości natężenie początek początkowy początkowe początku początkowa
początkowym końcowej końcowa końcu końcówka końcowy pożaru zagrożenia zagrożeniu
wychłodzenie chłodzenia chłodzenie grzałek grzałki przepływ przepływu obliczeń uczeń
uczniów przedmiotów ścisłych rzeczywistość rzeczywistości historię przyszłość
przeszłości przeszłość cofnięcie cofnięciu cofnąć rozgałęź rozgałęzić rozgałęzienia
rozgałęzienie nietknięty nietknięta ustawień śledzenie środowisko środowiska środkowego
średni średnia średniej ścieżka ścieżkę ścieżki uruchomić zamknięcia zamknięciu
zamknięty zamkniętym zamkniętego otwórz otworzyć usuń usunąć usunięcie usunięte
usunięty usuniętej usunięto dodać zmienić zmień zmianę sprawdź sprawdzić pokaż pokazać
zapisać wczytać wyjaśnij wyjaśnienie wyjaśnienia wyjaśniaj wyjaśniającym odpowiedź
rozmowę wyślij wyczyść wpisów dostępne dostępny dostęp dostępności niedostępny sieć
połączenie połączenia połączony połączone bezpłatne limitów cytowań proponować
odrzucić parametrów zakresów metrykę misję zakłóceń zakłócenie zakłócenia burzę
intensywność intensywności biomasę plonów zbiór podłoża kopuła kopuły moduł modułem
moduły modułów zrzutów oszczędzania energię pobór pobierające przenikalność zewnątrz
zewnętrzna zewnętrznej zewnętrzne zewnętrznego wewnątrz wewnętrzna wewnętrznej
wewnętrzne wewnętrznym powierzchnię masę wodę węgla żywność żywności żywnościowa
głodu hipoksję hiperoksję ostrzeżenie liczebność liczebności wyników dokładności
dokładnie dokładność porównanie porównania porównawczy porównywana porównywane
porównaj porównać nałożone nałożenie ciągła ciągły ciągłych ciągłe ramkę znaczników
potencjał potencjałów słupek słupka słupki jasność komponentów biała białej listę
domyślne domyślna domyślny domyślnie domyślnego domyślnej kliknięcie przeciągnij
przeciąganie kółko przybliżenie przesunięcie obrót zakładka zakładek zakładki wersję
przeglądarka przeglądarce przeglądarki dostawcę dostawców nazwę utwórz kontynuować
przenieść strukturę nieobsługiwana szerokość szerokości wysokość wysokości odległość
odległości skuteczność wydajność wydajności stabilność zbieżności zbieżny niezależnie
niezależne niezależny zależy zależności zależnością zależne przykład przykładzie
przykłady sposób zrób zrobić muszą należy wpływ wpływa wpływające wpływających
dźwignia dźwigni łańcuch analizę rząd rzędu ograniczeń złącze złączu złącza
złączach diodę kondensatorów rezystorów przewód obwód obwodów tętnienia tętnień
drgający drgań tłumienie tłumienia tłumiony tłumionych prostokątne prostokątny
trójkątne trójkątny spadł spadło rosną utrzymać przetrwać zmierzyć zbadać doprowadź
doprowadzić przełącz przełączanie wymień dopełnij położenie przełączenie pętla pętli
wyjście wyjścia wyjściowe wyjściowego wejście wejścia wejść wyświetla wyświetlany
dziesięć dziewięć pięć sześć osiem siedem wkrótce później wcześniej mógł mogła
czterdzieści trzydzieści dwadzieścia liczące powiązane powiązanych odzyskać
przerzedzanie przerzedzane zapisywane wczytywane obliczane liczące pozostałe
pozostały pozostała pozostałych wyłączeniem włączeniem przekroczeń przełączniki
marsjańska marsjański marsjańskiej marsjańskim marsjańskiego marsjańskie marsjańskich
dzień dnia dniu jakość jakości ciemnieją obracają produkują dają mają trafiają
pochłaniają oddają wiążą zmieniają poruszają pracują wracają nadążają
bieżący bieżąca bieżącej bieżącym bieżące bieżącego wysyła wysyłanie
osiągnięte osiągnięta około zastępcza zastępczej strumień strumienia
względem duża dużo kontekście nieistniejąca obniża próg progu
progiem rośliny roślin roślinom składników składnik sześcioosobowa czteroosobowa
ośmioosobowa dziewięcioosobowa trapezów udział udziału użyto użyte użyty użycie
według wielkość wielkości wykładniczo wykładnicza zwykły zwykła zwykłe wnętrza
wnętrze wnętrzu przepięcie przepięcia kolejność kolejności możliwość możliwości
użytkownik użytkownika użytkownikowi użytkowania uzyskać zapisywać wyświetlić
pamięci pamięć błędzie całkowita całkowitej wilgotności
narzędziem źródłowe szczegóły szczegółowe liczbę nieskończone
wyjątek wyjątkiem przykładowe zgłaszane zgłoszone oddające pobierające
przebiegów oświetlenie oświetlenia górnoprzepustowy górnoprzepustowa dolnoprzepustowy
górna górne górny górnej współczynnika współczynnik współczynniki wytrzymają wodór
ręcznego ręczne ręcznie uzupełnienia uzupełnienie łączna łączne łączny gazów
mikropęknięcie rośnie indukcyjność indukcyjności kształt kształtu
eksperymentów zakończ odśwież powiększ obsługi wyjaśnień użytkowników
`
  .trim()
  .split(/\s+/);

const zdejmij = (s) =>
  s
    .replace(/ą/g, 'a').replace(/ć/g, 'c').replace(/ę/g, 'e').replace(/ł/g, 'l')
    .replace(/ń/g, 'n').replace(/ó/g, 'o').replace(/ś/g, 's').replace(/ź/g, 'z').replace(/ż/g, 'z');

/** Słowa niejednoznaczne po zdjęciu znaków — obsługiwane osobno. */
const POMIN = new Set([
  'os', 'ze', 'cie', 'ci', 'je', 'da', 'tak',
  // Kolizje z nazwami w kodzie: Math.cos, Math.log itp.
  'cos', 'log', 'min', 'max', 'map', 'set', 'get', 'key', 'pole', 'role',
]);

const MAPA = new Map();
const kolizje = [];
for (const forma of SLOWA) {
  const klucz = zdejmij(forma);
  if (klucz === forma || POMIN.has(klucz)) continue;
  const poprzednia = MAPA.get(klucz);
  if (poprzednia && poprzednia !== forma) {
    // Dwie różne formy o tym samym zapisie bez znaków diakrytycznych —
    // nie da się ich rozróżnić automatycznie, więc pomijamy obie.
    kolizje.push(`${klucz}: ${poprzednia} / ${forma}`);
    MAPA.delete(klucz);
    POMIN.add(klucz);
    continue;
  }
  if (POMIN.has(klucz)) continue;
  MAPA.set(klucz, forma);
}
if (kolizje.length) {
  console.warn('Pominięto formy niejednoznaczne:');
  for (const k of kolizje) console.warn(`  ${k}`);
}

/** Zwroty wymagające kontekstu — stosowane przed słownikiem pojedynczych słów. */
const ZWROTY = [
  [/\bOś czasu\b/g, 'Oś czasu'],
  [/\bOS CZASU\b/g, 'OŚ CZASU'],
  [/, ze /g, ', że '],
  [/, ze,/g, ', że,'],
  [/\bzeby\b/g, 'żeby'],
  [/\btak, ze\b/g, 'tak, że'],
  [/\bmimo ze\b/g, 'mimo że'],
  [/\bdlatego ze\b/g, 'dlatego że'],
  [/\bosi czasu\b/g, 'osi czasu'],
  [/\bos bledu\b/g, 'oś błędu'],
  [/\bos czasu\b/g, 'oś czasu'],
  [/\bOs \b/g, 'Oś '],
  [/\bosie\b/g, 'osie'],
];

const PLIKI_AUTO = [
  'src/core/*.ts',
  'src/worlds/*.ts',
  'src/worlds/mars/*.ts',
  'src/worlds/circuits/*.ts',
  'src/persistence/*.ts',
  'src/ui/*.ts',
  'src/ui/*.tsx',
  'src/ui/components/*.tsx',
  'src/ui/render3d/*.ts',
  'src/ai/context.ts',
  'src/ai/local.ts',
  'src/ai/provider.ts',
  'src/ai/providers/*.ts',
  'src/ai/tutor.ts',
  'src/ai/validator.ts',
  'src/ai/knowledge.ts',
  'src/ai/generator.ts',
  'electron/main.ts',
  'electron/demo.ts',
];

/**
 * Fragmenty chronione przed zamianą.
 * Kolejność ma znaczenie — najpierw najbardziej szczegółowe.
 */
const OSLONY = [
  // NAJPIERW to, co zawiera ukosniki — inaczej wzorzec wyrazenia regularnego
  // pomyli separator sciezki z literalem.
  /^\s*import[\s\S]*?from\s*'[^']*';?$/gm,
  /^\s*import\s*'[^']*';?$/gm,
  /from\s*'[^']*'/g,
  /import\(\s*'[^']*'\s*\)/g,
  /require\(\s*'[^']*'\s*\)/g,
  // Adresy i ścieżki — wzorce celowo wąskie, żeby nie pochłonąć kodu
  // rozciągającego się między dwoma ukośnikami w tej samej linii.
  /'[a-z][a-z0-9+.-]*:\/\/[^'\n]*'/g,
  /`[a-z][a-z0-9+.-]*:\/\/[^`\n]*`/g,
  /'\.{1,2}\/[^'\n]*'/g,
  /'@[A-Za-z0-9_-]+\/[^'\n]*'/g,
  /'node:[a-z]*'/g,
  /'[A-Za-z0-9_@.-]+\/[A-Za-z0-9_@./-]*'/g,
  // Kod JavaScript wstrzykiwany do okna aplikacji.
  /const PRZYGOTOWANIE = `[\s\S]*?`;/g,
  /const STYL = `[\s\S]*?`;/g,
  /executeJavaScript\(`[\s\S]*?`\)/g,
  /akcja: `[\s\S]*?`,/g,
  // Tablice slow kluczowych bazy wiedzy (dopasowanie po normalizacji).
  /keywords:\s*\[[^\]]*\]/g,
  // Listy slow i wzorce generatora misji.
  /const MARS_WORDS[\s\S]*?\n\];/g,
  /const CIRCUIT_WORDS[\s\S]*?\n\];/g,
  /const WORD_NUMBERS[\s\S]*?\n\};/g,
  /export function normalise[\s\S]*?\n\}/g,
  // Wyrazenia regularne — na koncu, gdy sciezki sa juz schowane.
  /\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[gimsuy]*/g,
];

let plikow = 0;
let zmian = 0;
const raport = [];

for (const wzor of PLIKI_AUTO) {
  for (const wzgledna of globSync(wzor, { cwd: root })) {
    const pelna = path.join(root, wzgledna);
    const oryginal = readFileSync(pelna, 'utf8');

    // Odkładamy fragmenty chronione.
    const schowek = [];
    let tekst = oryginal;
    for (const re of OSLONY) {
      tekst = tekst.replace(re, (m) => {
        schowek.push(m);
        return ` OSLONA${schowek.length - 1} `;
      });
    }

    for (const [re, na] of ZWROTY) tekst = tekst.replace(re, na);

    let licznik = 0;
    tekst = tekst.replace(/[A-Za-z]{2,}/g, (slowo) => {
      const male = slowo.toLowerCase();
      const forma = MAPA.get(male);
      if (!forma) return slowo;
      licznik += 1;
      // Zachowujemy wielkość pierwszej litery i zapis wersalikami.
      if (slowo === slowo.toUpperCase() && slowo.length > 2) return forma.toUpperCase();
      if (slowo[0] === slowo[0].toUpperCase()) return forma[0].toUpperCase() + forma.slice(1);
      return forma;
    });

    // Przywracamy fragmenty chronione.
    tekst = tekst.replace(/ OSLONA(\d+) /g, (_m, i) => schowek[Number(i)]);

    if (tekst !== oryginal) {
      writeFileSync(pelna, tekst, 'utf8');
      plikow += 1;
      zmian += licznik;
      raport.push(`  ${wzgledna}: ${licznik}`);
    }
  }
}

console.log(`Słownik: ${MAPA.size} form.`);
console.log(`Zmieniono ${zmian} wystąpień w ${plikow} plikach:`);
console.log(raport.sort().join('\n'));
