/**
 * Świat 1 — Kolonia marsjańska.
 *
 * Spina model fizyczny z kontraktem `WorldModule`: parametry sterowalne,
 * metryki, akcje załogi, detekcje zdarzeń, osie błędów poznawczych
 * i scenariusze misji.
 */

import { KWH, M_CO2, M_H2O, M_N2, M_O2, R_GAS, SAFETY, SOL_SECONDS } from '@core/constants';
import { clamp } from '@core/numeric';
import type {
  ActionInvocation,
  ActionSpec,
  EventRule,
  MetricSpec,
  MisconceptionAxis,
  ParamBag,
  ParamSpec,
  ScenarioSpec,
  SimState,
  WorldModule,
  Observables,
} from '@core/types';
import { cloneState } from '@core/timeline';
import { RIG, VAR_INDEX, VAR_KEYS, integrate, observe, readParams } from './model';

const params: ParamSpec[] = [
  {
    key: 'crew',
    label: 'Liczebność załogi',
    kind: 'integer',
    unit: 'os.',
    min: 0,
    max: 12,
    step: 1,
    group: 'Załoga',
    help: 'Każda osoba zużywa 0,84 kg tlenu i 3,6 kg wody na dobę oraz oddaje 117 W ciepła.',
  },
  {
    key: 'habitatVolume',
    label: 'Kubatura habitatu',
    kind: 'number',
    unit: 'm3',
    min: 40,
    max: 2000,
    step: 10,
    group: 'Habitat',
    help: 'Większa objętość = wolniejsze zmiany ciśnień cząstkowych, ale większa masa gazu do utrzymania.',
  },
  {
    key: 'insulationUA',
    label: 'Przenikalność cieplna UA',
    kind: 'number',
    unit: 'W/K',
    min: 10,
    max: 900,
    step: 5,
    group: 'Habitat',
    help: 'Iloczyn współczynnika przenikania i powierzchni przegrody. Im mniejsze UA, tym mniej energii na ogrzewanie.',
  },
  {
    key: 'leakArea',
    label: 'Nieszczelność poszycia',
    kind: 'number',
    unit: 'j.u.',
    min: 0,
    max: 60,
    step: 0.1,
    group: 'Habitat',
    help: 'Umowna miara przekroju mikroszczelin. Strumień ucieczki gazu jest proporcjonalny do różnicy ciśnień.',
  },
  {
    key: 'solarArea',
    label: 'Powierzchnia paneli PV',
    kind: 'number',
    unit: 'm2',
    min: 0,
    max: 1200,
    step: 5,
    group: 'Energia',
    help: 'Przy 589 W/m2 stałej słonecznej Marsa i sprawności 26 % każdy m2 daje maksymalnie ok. 153 W w zenicie.',
  },
  {
    key: 'batteryCapacityKwh',
    label: 'Pojemność akumulatora',
    kind: 'number',
    unit: 'kWh',
    min: 5,
    max: 2000,
    step: 5,
    group: 'Energia',
    help: 'Zapas na noc marsjańska (około 12 godzin) i na burzę pyłowe.',
  },
  {
    key: 'heaterMaxKw',
    label: 'Moc grzałek',
    kind: 'number',
    unit: 'kW',
    min: 0,
    max: 60,
    step: 0.5,
    group: 'Energia',
    help: 'Górna granica mocy regulatora temperatury.',
  },
  {
    key: 'coolerMaxKw',
    label: 'Moc chłodzenia',
    kind: 'number',
    unit: 'kW',
    min: 0,
    max: 40,
    step: 0.5,
    group: 'Energia',
    help: 'Pompa ciepła odprowadzajaca nadmiar energii na radiator. Współczynnik wydajności COP = 3.',
  },
  {
    key: 'targetTempC',
    label: 'Temperatura zadana',
    kind: 'number',
    unit: 'C',
    min: 5,
    max: 30,
    step: 0.5,
    group: 'Habitat',
    help: 'Nastawa regulatora proporcjonalnego ogrzewania.',
  },
  {
    key: 'scrubberDuty',
    label: 'Obciążenie skrubera CO2',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Podtrzymywanie życia',
    help: 'Skruber aminowy usuwa do 10 kg CO2 na dobę; skuteczność maleje przy niskim ciśnieniu cząstkowym CO2 (stała polnasycenia 150 Pa).',
  },
  {
    key: 'electrolyzerDuty',
    label: 'Obciążenie elektrolizera',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Podtrzymywanie życia',
    help: '2 H2O -> 2 H2 + O2. Koszt około 4,8 kWh na kilogram przerobionej wody.',
  },
  {
    key: 'sabatierOn',
    label: 'Reaktor Sabatiera',
    kind: 'boolean',
    group: 'Podtrzymywanie życia',
    help: 'CO2 + 4 H2 -> CH4 + 2 H2O. Odzyskuje wodę z wychwyconego CO2 i wodoru z elektrolizy.',
  },
  {
    key: 'isruDuty',
    label: 'Obciążenie ISRU',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Podtrzymywanie życia',
    help: 'Pozyskiwanie wody z regolitu: do 6 kg na dobę, koszt 2,6 kWh na kilogram.',
  },
  {
    key: 'recycleEfficiency',
    label: 'Sprawność odzysku wody',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 0.99,
    step: 0.01,
    group: 'Podtrzymywanie życia',
    help: 'Udział wody szarej wracajacej do obiegu. Reszta jest tracona bezpowrotnie.',
  },
  {
    key: 'cropArea',
    label: 'Powierzchnia upraw',
    kind: 'number',
    unit: 'm2',
    min: 0,
    max: 400,
    step: 1,
    group: 'Uprawy',
    help: 'Rośliny wiążą 1,47 kg CO2 i oddają 1,07 kg O2 na kilogram suchej biomasy.',
  },
  {
    key: 'lampPowerKw',
    label: 'Moc oświetlenia upraw',
    kind: 'number',
    unit: 'kW',
    min: 0,
    max: 40,
    step: 0.5,
    group: 'Uprawy',
    help: 'Tylko 42 % mocy lamp trafia w zakres fotosyntetycznie czynny; nadmiar ponad 320 W/m2 nie zwiększa plonu.',
  },
  {
    key: 'latitudeDeg',
    label: 'Szerokość areograficzna',
    kind: 'number',
    unit: 'deg',
    min: -70,
    max: 70,
    step: 1,
    group: 'Lokalizacja',
    help: 'Wpływa na kat padania promieni i na amplitude dobowa temperatury.',
  },
  {
    key: 'dustRateMult',
    label: 'Mnoznik osadzania pyłu',
    kind: 'number',
    unit: 'x',
    min: 0,
    max: 5,
    step: 0.1,
    group: 'Lokalizacja',
    help: 'Lokalna zapylenie terenu. Pył na panelach obniża uzysk nawet o 75 %.',
  },
];

const defaultParams: ParamBag = {
  crew: 4,
  habitatVolume: 320,
  insulationUA: 110,
  leakArea: 0.9,
  solarArea: 340,
  batteryCapacityKwh: 260,
  heaterMaxKw: 16,
  coolerMaxKw: 10,
  targetTempC: 21,
  scrubberDuty: 0.8,
  electrolyzerDuty: 0.6,
  sabatierOn: true,
  isruDuty: 0.5,
  recycleEfficiency: 0.88,
  cropArea: 40,
  lampPowerKw: 4,
  latitudeDeg: 18,
  dustRateMult: 1,
};

const metrics: MetricSpec[] = [
  { key: 'sol', label: 'Sol', unit: '', precision: 2, group: 'Czas', description: 'Czas misji w dobach marsjańskich (1 sol = 88 775 s).' },
  { key: 'pO2', label: 'Ciśnienie cząstkowe O2', unit: 'kPa', safe: [16, 30], domain: [0, 40], precision: 2, group: 'Atmosfera', description: 'Decyduje o dotlenieniu krwi. Poniżej 16 kPa pojawia się hipoksja, powyżej 30 kPa rośnie ryzyko pożaru.' },
  { key: 'pCO2', label: 'Ciśnienie cząstkowe CO2', unit: 'Pa', safe: [0, 700], domain: [0, 2500], precision: 0, group: 'Atmosfera', description: 'Powyżej 700 Pa spada sprawność poznawcza, powyżej 1300 Pa stan zagrożenia życia.' },
  { key: 'pTotal', label: 'Ciśnienie całkowite', unit: 'kPa', safe: [52, 103], domain: [0, 120], precision: 2, group: 'Atmosfera', description: 'Suma ciśnień cząstkowych wszystkich składników atmosfery habitatu.' },
  { key: 'pN2', label: 'Ciśnienie cząstkowe N2', unit: 'kPa', precision: 2, group: 'Atmosfera', description: 'Gaz buforowy — nie bierze udziału w metabolizmie, ale utrzymuje ciśnienie całkowite.' },
  { key: 'pH2O', label: 'Ciśnienie pary wodnej', unit: 'Pa', precision: 0, group: 'Atmosfera', description: 'Miara wilgotności. Kondensator utrzymuje około 1100 Pa.' },
  { key: 'tempC', label: 'Temperatura habitatu', unit: 'C', safe: [18, 26], domain: [-60, 40], precision: 2, group: 'Termika', description: 'Bilans ciepła metabolicznego, urządzeń i strat przez przegrode.' },
  { key: 'ambientC', label: 'Temperatura zewnętrzna', unit: 'C', precision: 1, group: 'Termika', description: 'Model dobowy powierzchni Marsa dla zadanej szerokości areograficznej.' },
  { key: 'heaterKw', label: 'Moc grzania', unit: 'kW', precision: 2, group: 'Termika', description: 'Aktualna moc dostarczona przez regulator ogrzewania.' },
  { key: 'coolerKw', label: 'Moc chłodzenia', unit: 'kW', precision: 2, group: 'Termika', description: 'Pobór pompy ciepła odprowadzajacej nadmiar energii na radiator (COP = 3).' },
  { key: 'heatLossKw', label: 'Straty ciepła', unit: 'kW', precision: 2, group: 'Termika', description: 'Strumień ciepła uciekajacy przez przegrode i z gazem.' },
  { key: 'batterySoC', label: 'Naładowanie akumulatora', unit: '%', safe: [20, 100], domain: [0, 100], precision: 1, group: 'Energia', description: 'Zapas energii na noc marsjańska i burzę.' },
  { key: 'batteryHours', label: 'Autonomia energetyczna', unit: 'h', precision: 1, group: 'Energia', description: 'Ile godzin wytrzymają systemy krytyczne na samym akumulatorze.' },
  { key: 'solarKw', label: 'Moc z paneli', unit: 'kW', precision: 2, group: 'Energia', description: 'Chwilowa produkcja fotowoltaiki z uwzglednieniem pyłu i burzy.' },
  { key: 'loadKw', label: 'Pobór mocy', unit: 'kW', precision: 2, group: 'Energia', description: 'Moc faktycznie dostarczona do urządzeń po rozdziale wg priorytetow.' },
  { key: 'demandKw', label: 'Zapotrzebowanie', unit: 'kW', precision: 2, group: 'Energia', description: 'Suma zadan mocy wszystkich urządzeń.' },
  { key: 'powerBalanceKw', label: 'Bilans mocy', unit: 'kW', precision: 2, group: 'Energia', description: 'Dodatni = ładowanie akumulatora, ujemny = rozładowanie.' },
  { key: 'shedKw', label: 'Moc niewykorzystana', unit: 'kW', precision: 2, group: 'Energia', description: 'Nadwyzka, której nie da się zmagazynowac ani zuzyc.' },
  { key: 'brownout', label: 'Deficyt mocy', unit: '0/1', precision: 0, group: 'Energia', description: 'Stan, w którym nie wszystkie urządzenia dostaly zadana moc.' },
  { key: 'water', label: 'Zapas wody', unit: 'kg', domain: [0, 3000], precision: 1, group: 'Zasoby', description: 'Woda ciekla dostepna dla załogi, upraw i elektrolizy.' },
  { key: 'waterDays', label: 'Autonomia wodna', unit: 'dni', precision: 1, group: 'Zasoby', description: 'Czas do wyczerpania wody przy obecnym bilansie.' },
  { key: 'waterNetKgPerSol', label: 'Bilans wody', unit: 'kg/sol', precision: 3, group: 'Zasoby', description: 'Suma wejść (ISRU, kondensacja, Sabatier, odzysk) minus wyjsc (elektroliza, załoga, uprawy).' },
  { key: 'food', label: 'Zapas żywności', unit: 'kg', precision: 1, group: 'Zasoby', description: 'Sucha masa pozywienia. Załoga zużywa 0,62 kg na osobe na dobę.' },
  { key: 'foodDays', label: 'Autonomia żywnościowa', unit: 'dni', precision: 1, group: 'Zasoby', description: 'Czas do wyczerpania żywności przy obecnej liczebności załogi.' },
  { key: 'o2Days', label: 'Autonomia tlenowa', unit: 'dni', precision: 1, group: 'Zasoby', description: 'Czas do spadku pO2 poniżej 16 kPa przy obecnym bilansie tlenu.' },
  { key: 'o2NetKgPerSol', label: 'Bilans tlenu', unit: 'kg/sol', precision: 3, group: 'Zasoby', description: 'Produkcja minus zużycie tlenu w skali jednego sola.' },
  { key: 'biomass', label: 'Biomasa upraw', unit: 'kg', precision: 2, group: 'Uprawy', description: 'Sucha masa roślin. Zbiór zamienia 45 % na żywność.' },
  { key: 'growthKgPerSol', label: 'Przyrost biomasy', unit: 'kg/sol', precision: 3, group: 'Uprawy', description: 'Tempo fotosyntezy limitowane światłem, CO2, woda i temperatura.' },
  { key: 'crewHealth', label: 'Kondycja załogi', unit: '%', safe: [70, 100], domain: [0, 100], precision: 1, group: 'Załoga', description: 'Zbiorczy wskaznik obciążenia fizjologicznego.' },
  { key: 'stress', label: 'Obciążenie fizjologiczne', unit: 'j.u.', precision: 3, group: 'Załoga', description: 'Suma składników stresu: hipoksja, CO2, ciśnienie, temperatura, głód, pragnienie.' },
  { key: 'dust', label: 'Zapylenie paneli', unit: '%', domain: [0, 100], precision: 1, group: 'Środowisko', description: 'Warstwa pyłu na panelach. 100 % oznacza spadek uzysku o 75 %.' },
  { key: 'storm', label: 'Intensywność burzy', unit: '%', domain: [0, 100], precision: 1, group: 'Środowisko', description: 'Burza pyłowa tlumi promieniowanie nawet o 92 %.' },
  { key: 'co2Store', label: 'Magazyn CO2', unit: 'kg', precision: 2, group: 'Procesy', description: 'CO2 wychwycony przez skruber, surowiec dla reaktora Sabatiera.' },
  { key: 'h2Store', label: 'Magazyn H2', unit: 'kg', precision: 3, group: 'Procesy', description: 'Wodór z elektrolizy, reagent w reakcji Sabatiera.' },
  { key: 'ch4Store', label: 'Magazyn CH4', unit: 'kg', precision: 3, group: 'Procesy', description: 'Metan — paliwo produkowane z CO2 i wodoru.' },
  { key: 'o2Reserve', label: 'Butle tlenowe', unit: 'kg', precision: 1, group: 'Procesy', description: 'Rezerwa awaryjna do ręcznego uzupełnienia atmosfery.' },
  { key: 'airMass', label: 'Masa atmosfery', unit: 'kg', precision: 2, group: 'Atmosfera', description: 'Łączna masa gazów w habitacie.' },
  { key: 'leakKgPerSol', label: 'Ucieczka gazu', unit: 'kg/sol', precision: 3, group: 'Habitat', description: 'Strumień masy uciekajacy przez nieszczelności.' },
  { key: 'energySolarKwh', label: 'Energia wyprodukowana', unit: 'kWh', precision: 1, group: 'Energia', description: 'Skumulowana produkcja fotowoltaiki od początku misji.' },
  { key: 'energyUsedKwh', label: 'Energia zużyta', unit: 'kWh', precision: 1, group: 'Energia', description: 'Skumulowany pobór wszystkich urządzeń.' },
  { key: 'energyShedKwh', label: 'Energia zmarnowana', unit: 'kWh', precision: 1, group: 'Energia', description: 'Energia, której nie dało się zmagazynowac.' },
  { key: 'waterLost', label: 'Woda utracona', unit: 'kg', precision: 1, group: 'Zasoby', description: 'Woda, która opuscila obieg zamknięty bezpowrotnie.' },
  { key: 'sunUp', label: 'Dzień', unit: '0/1', precision: 0, group: 'Środowisko', description: '1 gdy Słońce jest nad horyzontem.' },
];

const actions: ActionSpec[] = [
  {
    id: 'eva_clean_panels',
    label: 'EVA: czyszczenie paneli',
    description: 'Wyjście na powierzchnię i usunięcie pyłu z paneli. Kosztuje wodę i kondycję załogi.',
    group: 'Operacje',
  },
  {
    id: 'vent_habitat',
    label: 'Przedmuch habitatu',
    description: 'Awaryjne wypuszczenie części atmosfery. Usuwa CO2, ale traci całe ciśnienie proporcjonalnie.',
    args: [
      { key: 'fraction', label: 'Udział wypuszczonej atmosfery', kind: 'number', unit: '0-1', min: 0.01, max: 0.5, step: 0.01, group: 'Operacje', help: 'Ulamek masy gazu usuniętej z habitatu.' },
    ],
    group: 'Operacje',
  },
  {
    id: 'release_o2',
    label: 'Uwolnij tlen z butli',
    description: 'Podnosi ciśnienie cząstkowe tlenu kosztem rezerwy awaryjnej.',
    args: [
      { key: 'kg', label: 'Masa tlenu', kind: 'number', unit: 'kg', min: 0.5, max: 60, step: 0.5, group: 'Operacje', help: 'Tlen przechodzi z butli do atmosfery habitatu.' },
    ],
    group: 'Operacje',
  },
  {
    id: 'inject_n2',
    label: 'Dopełnij azot',
    description: 'Uzupelnia gaz buforowy, podnoszac ciśnienie całkowite bez zmiany pO2.',
    args: [
      { key: 'kg', label: 'Masa azotu', kind: 'number', unit: 'kg', min: 1, max: 200, step: 1, group: 'Operacje', help: 'Azot nie uczestniczy w metabolizmie.' },
    ],
    group: 'Operacje',
  },
  {
    id: 'harvest_crops',
    label: 'Zbiór plonów',
    description: 'Zamienia 45 % biomasy na żywność, pozostawiajac material siewny.',
    group: 'Uprawy',
  },
  {
    id: 'plant_crops',
    label: 'Zasiew',
    description: 'Dodaje biomasę startowa kosztem wody.',
    args: [
      { key: 'kg', label: 'Masa siewna', kind: 'number', unit: 'kg', min: 0.5, max: 50, step: 0.5, group: 'Uprawy', help: 'Każdy kilogram wymaga 5 kg wody na podlozu.' },
    ],
    group: 'Uprawy',
  },
  {
    id: 'repair_leak',
    label: 'Uszczelnienie poszycia',
    description: 'Zmniejsza nieszczelność czterokrotnie. Wymaga EVA i obniża kondycję załogi.',
    group: 'Operacje',
  },
  {
    id: 'dust_storm',
    label: 'Burza pyłowa',
    description: 'Wymusza burzę o zadanej intensywności — do testowania odpornosci kolonii.',
    args: [
      { key: 'intensity', label: 'Intensywność', kind: 'number', unit: '0-1', min: 0.1, max: 1, step: 0.05, group: 'Środowisko', help: 'Tłumienie promieniowania słonecznego do 92 %.' },
    ],
    group: 'Środowisko',
  },
  {
    id: 'power_shed',
    label: 'Tryb oszczędzania energii',
    description: 'Wyłącza lampy, ISRU i elektrolizer. Zostawia tylko podtrzymywanie życia.',
    group: 'Energia',
  },
  {
    id: 'resupply',
    label: 'Zrzut zaopatrzenia',
    description: 'Dostarcza wodę i żywność z orbity.',
    args: [
      { key: 'water', label: 'Woda', kind: 'number', unit: 'kg', min: 0, max: 2000, step: 10, group: 'Operacje', help: 'Dodawana do zbiornika.' },
      { key: 'food', label: 'Żywność', kind: 'number', unit: 'kg', min: 0, max: 1000, step: 10, group: 'Operacje', help: 'Dodawana do magazynu.' },
    ],
    group: 'Operacje',
  },
];

const events: EventRule[] = [
  {
    code: 'hypoxia',
    severity: 'critical',
    test: (o) => (o.pO2 < SAFETY.pO2Min / 1000 ? `Hipoksja: pO2 = ${o.pO2.toFixed(2)} kPa, poniżej progu 16,00 kPa.` : null),
    data: (o) => ({ pO2: o.pO2, próg: 16 }),
  },
  {
    code: 'fire_risk',
    severity: 'warning',
    test: (o) => (o.pO2 > SAFETY.pO2Max / 1000 ? `Ryzyko pożaru: pO2 = ${o.pO2.toFixed(2)} kPa, powyżej 30,00 kPa.` : null),
    data: (o) => ({ pO2: o.pO2 }),
  },
  {
    code: 'co2_warning',
    severity: 'warning',
    test: (o) => (o.pCO2 > SAFETY.pCO2Warn && o.pCO2 <= SAFETY.pCO2Crit ? `Podwyzszone CO2: ${o.pCO2.toFixed(0)} Pa — spada sprawność poznawcza.` : null),
    data: (o) => ({ pCO2: o.pCO2 }),
  },
  {
    code: 'co2_critical',
    severity: 'critical',
    test: (o) => (o.pCO2 > SAFETY.pCO2Crit ? `Krytyczne CO2: ${o.pCO2.toFixed(0)} Pa — stan zagrożenia życia.` : null),
    data: (o) => ({ pCO2: o.pCO2 }),
  },
  {
    code: 'depressurisation',
    severity: 'critical',
    test: (o) => (o.pTotal < SAFETY.pTotalMin / 1000 ? `Spadek ciśnienia całkowitego do ${o.pTotal.toFixed(2)} kPa.` : null),
    data: (o) => ({ pTotal: o.pTotal, leak: o.leakKgPerSol }),
  },
  {
    code: 'cold',
    severity: 'warning',
    test: (o) => (o.tempC < 10 ? `Wychłodzenie habitatu: ${o.tempC.toFixed(1)} C.` : null),
    data: (o) => ({ tempC: o.tempC, heaterKw: o.heaterKw }),
  },
  {
    code: 'overheat',
    severity: 'warning',
    test: (o) => (o.tempC > 33 ? `Przegrzanie habitatu: ${o.tempC.toFixed(1)} C.` : null),
    data: (o) => ({ tempC: o.tempC }),
  },
  {
    code: 'brownout',
    severity: 'warning',
    test: (o) => (o.brownout > 0 ? `Deficyt mocy: zapotrzebowanie ${o.demandKw.toFixed(2)} kW, dostarczono ${o.loadKw.toFixed(2)} kW.` : null),
    data: (o) => ({ demandKw: o.demandKw, loadKw: o.loadKw, batterySoC: o.batterySoC }),
  },
  {
    code: 'battery_empty',
    severity: 'critical',
    test: (o) => (o.batterySoC < 1 ? `Akumulator rozładowany (${o.batterySoC.toFixed(1)} %).` : null),
    data: (o) => ({ batterySoC: o.batterySoC, solarKw: o.solarKw }),
  },
  {
    code: 'water_low',
    severity: 'warning',
    test: (o) => (o.waterDays < 3 ? `Niski zapas wody: wystarczy na ${o.waterDays.toFixed(1)} dnia.` : null),
    data: (o) => ({ water: o.water, waterDays: o.waterDays }),
  },
  {
    code: 'food_low',
    severity: 'warning',
    test: (o) => (o.foodDays < 5 ? `Niski zapas żywności: ${o.foodDays.toFixed(1)} dnia.` : null),
    data: (o) => ({ food: o.food, foodDays: o.foodDays }),
  },
  {
    code: 'dust_high',
    severity: 'info',
    test: (o) => (o.dust > 55 ? `Panele zapylone w ${o.dust.toFixed(0)} % — uzysk spadł o ${(0.75 * o.dust).toFixed(0)} %.` : null),
    data: (o) => ({ dust: o.dust, solarKw: o.solarKw }),
  },
  {
    code: 'storm_active',
    severity: 'warning',
    test: (o) => (o.storm > 15 ? `Burza pyłowa o intensywności ${o.storm.toFixed(0)} %.` : null),
    data: (o) => ({ storm: o.storm, solarKw: o.solarKw }),
  },
  {
    code: 'crew_critical',
    severity: 'critical',
    test: (o) => (o.crewHealth < 45 ? `Kondycja załogi ${o.crewHealth.toFixed(0)} % — konieczna natychmiastowa interwencja.` : null),
    data: (o) => ({ crewHealth: o.crewHealth, stress: o.stress }),
  },
];

const misconceptions: MisconceptionAxis[] = [
  {
    id: 'o2-mass-not-pressure',
    label: 'Liczy się ilosc tlenu, nie jego ciśnienie',
    claim: 'Skoro tlenu jest w habitacie dużo, załoga nie może się udusic — objętość nie ma znaczenia.',
    reality: 'Organizm reaguje na ciśnienie cząstkowe tlenu, czyli na stosunek masy do objętości. Ta sama masa O2 w większej kubaturze daje niższe pO2 i hipoksję; odwrotnie, duża masa w malej kubaturze oznacza hiperoksję i ryzyko pożaru. Sama liczba kilogramow nie mowi nic.',
    focusMetric: 'crewHealth',
    patch: (f) => ({ ...f, o2_mass_not_pressure: true }),
  },
  {
    id: 'photosynthesis-unlimited',
    label: 'Rośliny produkują tlen bez ograniczeń',
    claim: 'Wystarczy posadzic rośliny i tlenu będzie tyle, ile trzeba.',
    reality: 'Fotosynteza jest limitowana światłem, stezeniem CO2, woda i temperatura. Bez CO2 nie ma z czego zrobić tlenu — przyrost biomasy spada wraz ze spadkiem pCO2 według zależności Michaelisa-Menten.',
    focusMetric: 'biomass',
    patch: (f) => ({ ...f, photosynthesis_unlimited: true }),
  },
  {
    id: 'solar-always-on',
    label: 'Panele dają prąd cały czas',
    claim: 'Panele słoneczne produkują energię nieprzerwanie, więc akumulator jest tylko dodatkiem.',
    reality: 'Noc marsjańska trwa około 12 godzin. W tym czasie produkcja wynosi zero i cała kolonia żyje z akumulatora.',
    focusMetric: 'batterySoC',
    patch: (f) => ({ ...f, solar_always_on: true }),
  },
  {
    id: 'scrubber-instant',
    label: 'Skruber usuwa cały CO2 natychmiast',
    claim: 'Skoro skruber jest włączony, dwutlenku węgla w ogole nie ma.',
    reality: 'Wydajność adsorpcji jest skonczona i maleje wraz ze spadkiem ciśnienia cząstkowego CO2. Usuwanie zawsze goni produkcje.',
    focusMetric: 'pCO2',
    patch: (f) => ({ ...f, scrubber_instant: true }),
  },
  {
    id: 'no-heat-loss',
    label: 'Izolowany habitat nie traci ciepła',
    claim: 'Habitat jest izolowany, więc ogrzewanie jest potrzebne tylko na początku.',
    reality: 'Strumień ciepła jest proporcjonalny do UA i różnicy temperatur. Przy -60 C na zewnątrz ogrzewanie jest stałym, duzym obciążeniem energetycznym.',
    focusMetric: 'heaterKw',
    patch: (f) => ({ ...f, no_heat_loss: true }),
  },
  {
    id: 'perfect-recycling',
    label: 'Obieg zamknięty nie traci wody',
    claim: 'Woda krazy w obiegu zamkniętym, więc jej zapas się nie zmniejsza.',
    reality: 'Żaden system odzysku nie ma 100 % sprawności. Przy 88 % każdy obieg traci 12 % przechodzacej wody — strata narasta liniowo i po kilkunastu solach jest już dobrze widoczna.',
    focusMetric: 'water',
    patch: (f) => ({ ...f, perfect_recycling: true }),
  },
];

const scenarios: ScenarioSpec[] = [
  {
    id: 'mars-baseline',
    worldId: 'mars',
    name: 'Baza Arcadia — pierwsze 10 soli',
    summary:
      'Czteroosobowa załoga, nominalna konfiguracja. Cel: utrzymać parametry atmosfery i energii w zakresie bezpiecznym przez 10 soli.',
    params: {},
    objectives: [
      { id: 'o2', label: 'pO2 w zakresie 16-30 kPa przez 8 soli', metric: 'pO2', comparator: 'between', value: 16, value2: 30, holdFor: 8 * SOL_SECONDS },
      { id: 'co2', label: 'pCO2 poniżej 700 Pa przez 8 soli', metric: 'pCO2', comparator: '<=', value: 700, holdFor: 8 * SOL_SECONDS },
      { id: 'health', label: 'Kondycja załogi powyżej 85 %', metric: 'crewHealth', comparator: '>=', value: 85 },
      { id: 'battery', label: 'Akumulator nigdy nie spada poniżej 15 %', metric: 'batterySoC', comparator: '>=', value: 15 },
    ],
  },
  {
    id: 'mars-storm',
    worldId: 'mars',
    name: 'Burza pyłowa nad Arcadia',
    summary:
      'Trzeciego sola nadchodzi globalna burza pyłowa. Produkcja z paneli spada o ponad 90 %. Przetrwaj 8 soli bez utraty podtrzymywania życia.',
    params: { batteryCapacityKwh: 120, solarArea: 200, isruDuty: 0.6 },
    injections: [
      { t: 3 * SOL_SECONDS, label: 'Nadchodzi globalna burza pyłowa.', action: { id: 'dust_storm', args: { intensity: 0.92 } } },
    ],
    objectives: [
      { id: 'o2', label: 'pO2 nie spada poniżej 16 kPa', metric: 'pO2', comparator: '>=', value: 16 },
      { id: 'batt', label: 'Akumulator nie osiąga zera', metric: 'batterySoC', comparator: '>=', value: 2 },
      { id: 'temp', label: 'Temperatura powyżej 12 C', metric: 'tempC', comparator: '>=', value: 12 },
      { id: 'survive', label: 'Kondycja załogi powyżej 60 %', metric: 'crewHealth', comparator: '>=', value: 60 },
    ],
  },
  {
    id: 'mars-greenhouse',
    worldId: 'mars',
    name: 'Szklarnia — obieg zamknięty',
    summary:
      'Zwiększ powierzchnię upraw i doprowadź kolonie do dodatniego bilansu tlenowego oraz 60 kg zapasu żywności.',
    params: { cropArea: 160, lampPowerKw: 22, solarArea: 420, batteryCapacityKwh: 320 },
    objectives: [
      { id: 'o2net', label: 'Dodatni bilans tlenu', metric: 'o2NetKgPerSol', comparator: '>=', value: 0 },
      { id: 'biomass', label: 'Biomasa powyżej 40 kg', metric: 'biomass', comparator: '>=', value: 40 },
      { id: 'co2', label: 'pCO2 poniżej 900 Pa', metric: 'pCO2', comparator: '<=', value: 900 },
    ],
  },
  {
    id: 'mars-dome',
    worldId: 'mars',
    name: 'Wielka kopuła',
    summary:
      'Kolonia przenosi się do kopuły o kubaturze 900 m3 przy tej samej infrastrukturze podtrzymywania życia. Sprawdź, ile czasu zajmuje nadazenie za objętością i co się dzieje z ciśnieniami cząstkowymi.',
    params: { habitatVolume: 900, solarArea: 460, batteryCapacityKwh: 360, electrolyzerDuty: 0.8 },
    objectives: [
      { id: 'o2', label: 'pO2 w zakresie 16-30 kPa przez 5 soli', metric: 'pO2', comparator: 'between', value: 16, value2: 30, holdFor: 5 * SOL_SECONDS },
      { id: 'ptotal', label: 'Ciśnienie całkowite powyżej 52 kPa', metric: 'pTotal', comparator: '>=', value: 52 },
      { id: 'health', label: 'Kondycja załogi powyżej 80 %', metric: 'crewHealth', comparator: '>=', value: 80 },
    ],
  },
  {
    id: 'mars-leak',
    worldId: 'mars',
    name: 'Mikropęknięcie poszycia',
    summary:
      'Czujniki wykrywaja powolna utrate ciśnienia. Zdiagnozuj źródło i ustabilizuj atmosfere, zanim ciśnienie całkowite spadnie poniżej 52 kPa.',
    params: { leakArea: 22 },
    objectives: [
      { id: 'ptotal', label: 'Ciśnienie całkowite powyżej 52 kPa', metric: 'pTotal', comparator: '>=', value: 52 },
      { id: 'o2', label: 'pO2 powyżej 16 kPa', metric: 'pO2', comparator: '>=', value: 16 },
      { id: 'leak', label: 'Ucieczka gazu poniżej 0,4 kg/sol', metric: 'leakKgPerSol', comparator: '<=', value: 0.4 },
    ],
  },
];

function initialMass(pressurePa: number, molarMass: number, T: number, V: number): number {
  return (pressurePa * V * molarMass) / (R_GAS * T);
}

function init(paramBag: ParamBag): SimState {
  const p = readParams(paramBag);
  const T = 294.15;
  const V = p.habitatVolume;
  const vars: Record<string, number> = {};
  for (const k of VAR_KEYS) vars[k] = 0;
  vars.mO2 = initialMass(21_300, M_O2, T, V);
  vars.mCO2 = initialMass(45, M_CO2, T, V);
  vars.mN2 = initialMass(48_000, M_N2, T, V);
  vars.mH2Ov = initialMass(1_000, M_H2O, T, V);
  vars.T = T;
  vars.water = 900;
  vars.battery = 0.72 * p.batteryCapacityKwh * KWH;
  vars.biomass = p.cropArea > 0 ? 3 : 0;
  vars.food = 420;
  vars.o2Reserve = 90;
  vars.health = 1;
  vars.dust = 0.05;
  return { t: 0, step: 0, vars, modes: {} };
}

function applyAction(
  state: SimState,
  paramBag: ParamBag,
  action: ActionInvocation
): { state: SimState; params: ParamBag; message: string } {
  const s = cloneState(state);
  const params: ParamBag = { ...paramBag };
  const a = action.args ?? {};
  const n = (k: string, d: number) => {
    const v = a[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : d;
  };
  let message = '';

  switch (action.id) {
    case 'eva_clean_panels': {
      const before = s.vars.dust;
      s.vars.dust = 0.01;
      s.vars.water = Math.max(0, s.vars.water - 8);
      s.vars.health = clamp(s.vars.health - 0.02, 0, 1);
      message = `EVA zakonczone: zapylenie paneli ${(before * 100).toFixed(0)} % -> 1 %. Zużyto 8 kg wody.`;
      break;
    }
    case 'vent_habitat': {
      const frac = clamp(n('fraction', 0.1), 0, 0.5);
      const before = s.vars.mCO2;
      for (const k of ['mO2', 'mCO2', 'mN2', 'mH2Ov']) s.vars[k] *= 1 - frac;
      message = `Wypuszczono ${(frac * 100).toFixed(0)} % atmosfery. Masa CO2: ${before.toFixed(3)} -> ${s.vars.mCO2.toFixed(3)} kg. Uwaga: ciśnienie całkowite spadło o taki sam udział.`;
      break;
    }
    case 'release_o2': {
      const kg = Math.min(n('kg', 5), s.vars.o2Reserve);
      s.vars.o2Reserve -= kg;
      s.vars.mO2 += kg;
      message = `Uwolniono ${kg.toFixed(1)} kg tlenu z butli. Pozostała rezerwa: ${s.vars.o2Reserve.toFixed(1)} kg.`;
      break;
    }
    case 'inject_n2': {
      const kg = n('kg', 10);
      s.vars.mN2 += kg;
      message = `Dodano ${kg.toFixed(1)} kg azotu. Ciśnienie całkowite rośnie, pO2 bez zmian.`;
      break;
    }
    case 'harvest_crops': {
      const harvested = Math.max(0, s.vars.biomass - 0.5);
      const foodGain = harvested * RIG.edibleFraction;
      s.vars.biomass = Math.min(s.vars.biomass, 0.5);
      s.vars.food += foodGain;
      message = `Zebrano ${harvested.toFixed(2)} kg biomasy, uzyskano ${foodGain.toFixed(2)} kg żywności (45 % masy jadalnej).`;
      break;
    }
    case 'plant_crops': {
      const kg = n('kg', 2);
      const waterCost = kg * 5;
      if (s.vars.water < waterCost) {
        message = `Za malo wody na zasiew: potrzeba ${waterCost.toFixed(1)} kg, dostępne ${s.vars.water.toFixed(1)} kg.`;
        break;
      }
      s.vars.biomass += kg;
      s.vars.water -= waterCost;
      message = `Zasiano ${kg.toFixed(1)} kg. Zużyto ${waterCost.toFixed(1)} kg wody na nawodnienie podłoża.`;
      break;
    }
    case 'repair_leak': {
      const before = typeof params.leakArea === 'number' ? params.leakArea : 1;
      params.leakArea = before * 0.25;
      s.vars.health = clamp(s.vars.health - 0.03, 0, 1);
      message = `Uszczelniono poszycie: nieszczelność ${before.toFixed(2)} -> ${(before * 0.25).toFixed(2)} j.u.`;
      break;
    }
    case 'dust_storm': {
      const i = clamp(n('intensity', 0.6), 0, 1);
      s.vars.storm = Math.max(s.vars.storm, i);
      message = `Burza pyłowa o intensywności ${(i * 100).toFixed(0)} %. Transmisja atmosfery spada do ${((1 - 0.92 * i) * 100).toFixed(0)} %.`;
      break;
    }
    case 'power_shed': {
      params.lampPowerKw = 0;
      params.isruDuty = 0;
      params.electrolyzerDuty = 0;
      message = 'Tryb oszczędzania: wyłączono lampy, ISRU i elektrolizer. Zostaje podtrzymywanie życia i ogrzewanie.';
      break;
    }
    case 'resupply': {
      const w = n('water', 200);
      const f = n('food', 100);
      s.vars.water += w;
      s.vars.food += f;
      message = `Zrzut zaopatrzenia: +${w.toFixed(0)} kg wody, +${f.toFixed(0)} kg żywności.`;
      break;
    }
    default:
      message = `Nieznana akcja: ${action.id}`;
  }
  return { state: s, params, message };
}

function describe(_state: SimState, paramBag: ParamBag, o: Observables): string {
  const p = readParams(paramBag);
  const night = o.sunUp > 0 ? 'dzień' : 'noc';
  const lines = [
    `Sol ${o.sol.toFixed(2)} (${night}), załoga ${p.crew} os., kubatura ${p.habitatVolume} m3.`,
    `Atmosfera: pO2 ${o.pO2.toFixed(2)} kPa, pCO2 ${o.pCO2.toFixed(0)} Pa, pTotal ${o.pTotal.toFixed(2)} kPa, T ${o.tempC.toFixed(1)} C (na zewnątrz ${o.ambientC.toFixed(0)} C).`,
    `Energia: panele ${o.solarKw.toFixed(2)} kW, pobór ${o.loadKw.toFixed(2)} kW, akumulator ${o.batterySoC.toFixed(1)} % (${o.batteryHours.toFixed(1)} h autonomii)${o.brownout > 0 ? ', DEFICYT MOCY' : ''}.`,
    `Zasoby: woda ${o.water.toFixed(0)} kg (${o.waterDays.toFixed(1)} dni), żywność ${o.food.toFixed(0)} kg (${o.foodDays.toFixed(1)} dni), bilans O2 ${o.o2NetKgPerSol.toFixed(3)} kg/sol.`,
    `Uprawy: biomasa ${o.biomass.toFixed(2)} kg, przyrost ${o.growthKgPerSol.toFixed(3)} kg/sol przy ${p.cropArea} m2 i ${p.lampPowerKw} kW lamp.`,
    `Środowisko: zapylenie paneli ${o.dust.toFixed(0)} %, burza ${o.storm.toFixed(0)} %. Kondycja załogi ${o.crewHealth.toFixed(0)} %.`,
  ];
  void VAR_INDEX;
  return lines.join('\n');
}

export const marsWorld: WorldModule = {
  id: 'mars',
  name: 'Kolonia marsjańska',
  discipline: 'Fizyka gazów, termodynamika, bilans energii i masy',
  summary:
    'Zamknięty system podtrzymywania życia na Marsie. Ciśnienia cząstkowe, bilans mocy, obieg wody i fotosynteza w jednym układzie równań różniczkowych.',
  dt: 20,
  realtimeScale: 1200,
  params,
  defaultParams,
  metrics,
  actions,
  events,
  misconceptions,
  scenarios,
  defaultChartMetrics: ['pO2', 'pCO2', 'batterySoC', 'tempC'],
  defaultMirrorDuration: 10 * SOL_SECONDS,
  init,
  step: integrate,
  observe,
  applyAction,
  describe,
};
