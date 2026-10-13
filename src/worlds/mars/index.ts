/**
 * Swiat 1 — Kolonia marsjanska.
 *
 * Spina model fizyczny z kontraktem `WorldModule`: parametry sterowalne,
 * metryki, akcje zalogi, detekcje zdarzen, osie bledow poznawczych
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
    label: 'Liczebnosc zalogi',
    kind: 'integer',
    unit: 'os.',
    min: 0,
    max: 12,
    step: 1,
    group: 'Zaloga',
    help: 'Kazda osoba zuzywa 0,84 kg tlenu i 3,6 kg wody na dobe oraz oddaje 117 W ciepla.',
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
    help: 'Wieksza objetosc = wolniejsze zmiany cisnien czastkowych, ale wieksza masa gazu do utrzymania.',
  },
  {
    key: 'insulationUA',
    label: 'Przenikalnosc cieplna UA',
    kind: 'number',
    unit: 'W/K',
    min: 10,
    max: 900,
    step: 5,
    group: 'Habitat',
    help: 'Iloczyn wspolczynnika przenikania i powierzchni przegrody. Im mniejsze UA, tym mniej energii na ogrzewanie.',
  },
  {
    key: 'leakArea',
    label: 'Nieszczelnosc poszycia',
    kind: 'number',
    unit: 'j.u.',
    min: 0,
    max: 60,
    step: 0.1,
    group: 'Habitat',
    help: 'Umowna miara przekroju mikroszczelin. Strumien ucieczki gazu jest proporcjonalny do roznicy cisnien.',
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
    help: 'Przy 589 W/m2 stalej slonecznej Marsa i sprawnosci 26 % kazdy m2 daje maksymalnie ok. 153 W w zenicie.',
  },
  {
    key: 'batteryCapacityKwh',
    label: 'Pojemnosc akumulatora',
    kind: 'number',
    unit: 'kWh',
    min: 5,
    max: 2000,
    step: 5,
    group: 'Energia',
    help: 'Zapas na noc marsjanska (okolo 12 godzin) i na burze pylowe.',
  },
  {
    key: 'heaterMaxKw',
    label: 'Moc grzalek',
    kind: 'number',
    unit: 'kW',
    min: 0,
    max: 60,
    step: 0.5,
    group: 'Energia',
    help: 'Gorna granica mocy regulatora temperatury.',
  },
  {
    key: 'coolerMaxKw',
    label: 'Moc chlodzenia',
    kind: 'number',
    unit: 'kW',
    min: 0,
    max: 40,
    step: 0.5,
    group: 'Energia',
    help: 'Pompa ciepla odprowadzajaca nadmiar energii na radiator. Wspolczynnik wydajnosci COP = 3.',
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
    label: 'Obciazenie skrubera CO2',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Podtrzymywanie zycia',
    help: 'Skruber aminowy usuwa do 10 kg CO2 na dobe; skutecznosc maleje przy niskim cisnieniu czastkowym CO2 (stala polnasycenia 150 Pa).',
  },
  {
    key: 'electrolyzerDuty',
    label: 'Obciazenie elektrolizera',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Podtrzymywanie zycia',
    help: '2 H2O -> 2 H2 + O2. Koszt okolo 4,8 kWh na kilogram przerobionej wody.',
  },
  {
    key: 'sabatierOn',
    label: 'Reaktor Sabatiera',
    kind: 'boolean',
    group: 'Podtrzymywanie zycia',
    help: 'CO2 + 4 H2 -> CH4 + 2 H2O. Odzyskuje wode z wychwyconego CO2 i wodoru z elektrolizy.',
  },
  {
    key: 'isruDuty',
    label: 'Obciazenie ISRU',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Podtrzymywanie zycia',
    help: 'Pozyskiwanie wody z regolitu: do 6 kg na dobe, koszt 2,6 kWh na kilogram.',
  },
  {
    key: 'recycleEfficiency',
    label: 'Sprawnosc odzysku wody',
    kind: 'number',
    unit: '0-1',
    min: 0,
    max: 0.99,
    step: 0.01,
    group: 'Podtrzymywanie zycia',
    help: 'Udzial wody szarej wracajacej do obiegu. Reszta jest tracona bezpowrotnie.',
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
    help: 'Rosliny wiaza 1,47 kg CO2 i oddaja 1,07 kg O2 na kilogram suchej biomasy.',
  },
  {
    key: 'lampPowerKw',
    label: 'Moc oswietlenia upraw',
    kind: 'number',
    unit: 'kW',
    min: 0,
    max: 40,
    step: 0.5,
    group: 'Uprawy',
    help: 'Tylko 42 % mocy lamp trafia w zakres fotosyntetycznie czynny; nadmiar ponad 320 W/m2 nie zwieksza plonu.',
  },
  {
    key: 'latitudeDeg',
    label: 'Szerokosc areograficzna',
    kind: 'number',
    unit: 'deg',
    min: -70,
    max: 70,
    step: 1,
    group: 'Lokalizacja',
    help: 'Wplywa na kat padania promieni i na amplitude dobowa temperatury.',
  },
  {
    key: 'dustRateMult',
    label: 'Mnoznik osadzania pylu',
    kind: 'number',
    unit: 'x',
    min: 0,
    max: 5,
    step: 0.1,
    group: 'Lokalizacja',
    help: 'Lokalna zapylenie terenu. Pyl na panelach obniza uzysk nawet o 75 %.',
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
  { key: 'sol', label: 'Sol', unit: '', precision: 2, group: 'Czas', description: 'Czas misji w dobach marsjanskich (1 sol = 88 775 s).' },
  { key: 'pO2', label: 'Cisnienie czastkowe O2', unit: 'kPa', safe: [16, 30], domain: [0, 40], precision: 2, group: 'Atmosfera', description: 'Decyduje o dotlenieniu krwi. Ponizej 16 kPa pojawia sie hipoksja, powyzej 30 kPa rosnie ryzyko pozaru.' },
  { key: 'pCO2', label: 'Cisnienie czastkowe CO2', unit: 'Pa', safe: [0, 700], domain: [0, 2500], precision: 0, group: 'Atmosfera', description: 'Powyzej 700 Pa spada sprawnosc poznawcza, powyzej 1300 Pa stan zagrozenia zycia.' },
  { key: 'pTotal', label: 'Cisnienie calkowite', unit: 'kPa', safe: [52, 103], domain: [0, 120], precision: 2, group: 'Atmosfera', description: 'Suma cisnien czastkowych wszystkich skladnikow atmosfery habitatu.' },
  { key: 'pN2', label: 'Cisnienie czastkowe N2', unit: 'kPa', precision: 2, group: 'Atmosfera', description: 'Gaz buforowy — nie bierze udzialu w metabolizmie, ale utrzymuje cisnienie calkowite.' },
  { key: 'pH2O', label: 'Cisnienie pary wodnej', unit: 'Pa', precision: 0, group: 'Atmosfera', description: 'Miara wilgotnosci. Kondensator utrzymuje okolo 1100 Pa.' },
  { key: 'tempC', label: 'Temperatura habitatu', unit: 'C', safe: [18, 26], domain: [-60, 40], precision: 2, group: 'Termika', description: 'Bilans ciepla metabolicznego, urzadzen i strat przez przegrode.' },
  { key: 'ambientC', label: 'Temperatura zewnetrzna', unit: 'C', precision: 1, group: 'Termika', description: 'Model dobowy powierzchni Marsa dla zadanej szerokosci areograficznej.' },
  { key: 'heaterKw', label: 'Moc grzania', unit: 'kW', precision: 2, group: 'Termika', description: 'Aktualna moc dostarczona przez regulator ogrzewania.' },
  { key: 'coolerKw', label: 'Moc chlodzenia', unit: 'kW', precision: 2, group: 'Termika', description: 'Pobor pompy ciepla odprowadzajacej nadmiar energii na radiator (COP = 3).' },
  { key: 'heatLossKw', label: 'Straty ciepla', unit: 'kW', precision: 2, group: 'Termika', description: 'Strumien ciepla uciekajacy przez przegrode i z gazem.' },
  { key: 'batterySoC', label: 'Naladowanie akumulatora', unit: '%', safe: [20, 100], domain: [0, 100], precision: 1, group: 'Energia', description: 'Zapas energii na noc marsjanska i burze.' },
  { key: 'batteryHours', label: 'Autonomia energetyczna', unit: 'h', precision: 1, group: 'Energia', description: 'Ile godzin wytrzymaja systemy krytyczne na samym akumulatorze.' },
  { key: 'solarKw', label: 'Moc z paneli', unit: 'kW', precision: 2, group: 'Energia', description: 'Chwilowa produkcja fotowoltaiki z uwzglednieniem pylu i burzy.' },
  { key: 'loadKw', label: 'Pobor mocy', unit: 'kW', precision: 2, group: 'Energia', description: 'Moc faktycznie dostarczona do urzadzen po rozdziale wg priorytetow.' },
  { key: 'demandKw', label: 'Zapotrzebowanie', unit: 'kW', precision: 2, group: 'Energia', description: 'Suma zadan mocy wszystkich urzadzen.' },
  { key: 'powerBalanceKw', label: 'Bilans mocy', unit: 'kW', precision: 2, group: 'Energia', description: 'Dodatni = ladowanie akumulatora, ujemny = rozladowanie.' },
  { key: 'shedKw', label: 'Moc niewykorzystana', unit: 'kW', precision: 2, group: 'Energia', description: 'Nadwyzka, ktorej nie da sie zmagazynowac ani zuzyc.' },
  { key: 'brownout', label: 'Deficyt mocy', unit: '0/1', precision: 0, group: 'Energia', description: 'Stan, w ktorym nie wszystkie urzadzenia dostaly zadana moc.' },
  { key: 'water', label: 'Zapas wody', unit: 'kg', domain: [0, 3000], precision: 1, group: 'Zasoby', description: 'Woda ciekla dostepna dla zalogi, upraw i elektrolizy.' },
  { key: 'waterDays', label: 'Autonomia wodna', unit: 'dni', precision: 1, group: 'Zasoby', description: 'Czas do wyczerpania wody przy obecnym bilansie.' },
  { key: 'waterNetKgPerSol', label: 'Bilans wody', unit: 'kg/sol', precision: 3, group: 'Zasoby', description: 'Suma wejsc (ISRU, kondensacja, Sabatier, odzysk) minus wyjsc (elektroliza, zaloga, uprawy).' },
  { key: 'food', label: 'Zapas zywnosci', unit: 'kg', precision: 1, group: 'Zasoby', description: 'Sucha masa pozywienia. Zaloga zuzywa 0,62 kg na osobe na dobe.' },
  { key: 'foodDays', label: 'Autonomia zywnosciowa', unit: 'dni', precision: 1, group: 'Zasoby', description: 'Czas do wyczerpania zywnosci przy obecnej liczebnosci zalogi.' },
  { key: 'o2Days', label: 'Autonomia tlenowa', unit: 'dni', precision: 1, group: 'Zasoby', description: 'Czas do spadku pO2 ponizej 16 kPa przy obecnym bilansie tlenu.' },
  { key: 'o2NetKgPerSol', label: 'Bilans tlenu', unit: 'kg/sol', precision: 3, group: 'Zasoby', description: 'Produkcja minus zuzycie tlenu w skali jednego sola.' },
  { key: 'biomass', label: 'Biomasa upraw', unit: 'kg', precision: 2, group: 'Uprawy', description: 'Sucha masa roslin. Zbior zamienia 45 % na zywnosc.' },
  { key: 'growthKgPerSol', label: 'Przyrost biomasy', unit: 'kg/sol', precision: 3, group: 'Uprawy', description: 'Tempo fotosyntezy limitowane swiatlem, CO2, woda i temperatura.' },
  { key: 'crewHealth', label: 'Kondycja zalogi', unit: '%', safe: [70, 100], domain: [0, 100], precision: 1, group: 'Zaloga', description: 'Zbiorczy wskaznik obciazenia fizjologicznego.' },
  { key: 'stress', label: 'Obciazenie fizjologiczne', unit: 'j.u.', precision: 3, group: 'Zaloga', description: 'Suma skladnikow stresu: hipoksja, CO2, cisnienie, temperatura, glod, pragnienie.' },
  { key: 'dust', label: 'Zapylenie paneli', unit: '%', domain: [0, 100], precision: 1, group: 'Srodowisko', description: 'Warstwa pylu na panelach. 100 % oznacza spadek uzysku o 75 %.' },
  { key: 'storm', label: 'Intensywnosc burzy', unit: '%', domain: [0, 100], precision: 1, group: 'Srodowisko', description: 'Burza pylowa tlumi promieniowanie nawet o 92 %.' },
  { key: 'co2Store', label: 'Magazyn CO2', unit: 'kg', precision: 2, group: 'Procesy', description: 'CO2 wychwycony przez skruber, surowiec dla reaktora Sabatiera.' },
  { key: 'h2Store', label: 'Magazyn H2', unit: 'kg', precision: 3, group: 'Procesy', description: 'Wodor z elektrolizy, reagent w reakcji Sabatiera.' },
  { key: 'ch4Store', label: 'Magazyn CH4', unit: 'kg', precision: 3, group: 'Procesy', description: 'Metan — paliwo produkowane z CO2 i wodoru.' },
  { key: 'o2Reserve', label: 'Butle tlenowe', unit: 'kg', precision: 1, group: 'Procesy', description: 'Rezerwa awaryjna do recznego uzupelnienia atmosfery.' },
  { key: 'airMass', label: 'Masa atmosfery', unit: 'kg', precision: 2, group: 'Atmosfera', description: 'Laczna masa gazow w habitacie.' },
  { key: 'leakKgPerSol', label: 'Ucieczka gazu', unit: 'kg/sol', precision: 3, group: 'Habitat', description: 'Strumien masy uciekajacy przez nieszczelnosci.' },
  { key: 'energySolarKwh', label: 'Energia wyprodukowana', unit: 'kWh', precision: 1, group: 'Energia', description: 'Skumulowana produkcja fotowoltaiki od poczatku misji.' },
  { key: 'energyUsedKwh', label: 'Energia zuzyta', unit: 'kWh', precision: 1, group: 'Energia', description: 'Skumulowany pobor wszystkich urzadzen.' },
  { key: 'energyShedKwh', label: 'Energia zmarnowana', unit: 'kWh', precision: 1, group: 'Energia', description: 'Energia, ktorej nie dalo sie zmagazynowac.' },
  { key: 'waterLost', label: 'Woda utracona', unit: 'kg', precision: 1, group: 'Zasoby', description: 'Woda, ktora opuscila obieg zamkniety bezpowrotnie.' },
  { key: 'sunUp', label: 'Dzien', unit: '0/1', precision: 0, group: 'Srodowisko', description: '1 gdy Slonce jest nad horyzontem.' },
];

const actions: ActionSpec[] = [
  {
    id: 'eva_clean_panels',
    label: 'EVA: czyszczenie paneli',
    description: 'Wyjscie na powierzchnie i usuniecie pylu z paneli. Kosztuje wode i kondycje zalogi.',
    group: 'Operacje',
  },
  {
    id: 'vent_habitat',
    label: 'Przedmuch habitatu',
    description: 'Awaryjne wypuszczenie czesci atmosfery. Usuwa CO2, ale traci cale cisnienie proporcjonalnie.',
    args: [
      { key: 'fraction', label: 'Udzial wypuszczonej atmosfery', kind: 'number', unit: '0-1', min: 0.01, max: 0.5, step: 0.01, group: 'Operacje', help: 'Ulamek masy gazu usunietej z habitatu.' },
    ],
    group: 'Operacje',
  },
  {
    id: 'release_o2',
    label: 'Uwolnij tlen z butli',
    description: 'Podnosi cisnienie czastkowe tlenu kosztem rezerwy awaryjnej.',
    args: [
      { key: 'kg', label: 'Masa tlenu', kind: 'number', unit: 'kg', min: 0.5, max: 60, step: 0.5, group: 'Operacje', help: 'Tlen przechodzi z butli do atmosfery habitatu.' },
    ],
    group: 'Operacje',
  },
  {
    id: 'inject_n2',
    label: 'Dopelnij azot',
    description: 'Uzupelnia gaz buforowy, podnoszac cisnienie calkowite bez zmiany pO2.',
    args: [
      { key: 'kg', label: 'Masa azotu', kind: 'number', unit: 'kg', min: 1, max: 200, step: 1, group: 'Operacje', help: 'Azot nie uczestniczy w metabolizmie.' },
    ],
    group: 'Operacje',
  },
  {
    id: 'harvest_crops',
    label: 'Zbior plonow',
    description: 'Zamienia 45 % biomasy na zywnosc, pozostawiajac material siewny.',
    group: 'Uprawy',
  },
  {
    id: 'plant_crops',
    label: 'Zasiew',
    description: 'Dodaje biomase startowa kosztem wody.',
    args: [
      { key: 'kg', label: 'Masa siewna', kind: 'number', unit: 'kg', min: 0.5, max: 50, step: 0.5, group: 'Uprawy', help: 'Kazdy kilogram wymaga 5 kg wody na podlozu.' },
    ],
    group: 'Uprawy',
  },
  {
    id: 'repair_leak',
    label: 'Uszczelnienie poszycia',
    description: 'Zmniejsza nieszczelnosc czterokrotnie. Wymaga EVA i obniza kondycje zalogi.',
    group: 'Operacje',
  },
  {
    id: 'dust_storm',
    label: 'Burza pylowa',
    description: 'Wymusza burze o zadanej intensywnosci — do testowania odpornosci kolonii.',
    args: [
      { key: 'intensity', label: 'Intensywnosc', kind: 'number', unit: '0-1', min: 0.1, max: 1, step: 0.05, group: 'Srodowisko', help: 'Tlumienie promieniowania slonecznego do 92 %.' },
    ],
    group: 'Srodowisko',
  },
  {
    id: 'power_shed',
    label: 'Tryb oszczedzania energii',
    description: 'Wylacza lampy, ISRU i elektrolizer. Zostawia tylko podtrzymywanie zycia.',
    group: 'Energia',
  },
  {
    id: 'resupply',
    label: 'Zrzut zaopatrzenia',
    description: 'Dostarcza wode i zywnosc z orbity.',
    args: [
      { key: 'water', label: 'Woda', kind: 'number', unit: 'kg', min: 0, max: 2000, step: 10, group: 'Operacje', help: 'Dodawana do zbiornika.' },
      { key: 'food', label: 'Zywnosc', kind: 'number', unit: 'kg', min: 0, max: 1000, step: 10, group: 'Operacje', help: 'Dodawana do magazynu.' },
    ],
    group: 'Operacje',
  },
];

const events: EventRule[] = [
  {
    code: 'hypoxia',
    severity: 'critical',
    test: (o) => (o.pO2 < SAFETY.pO2Min / 1000 ? `Hipoksja: pO2 = ${o.pO2.toFixed(2)} kPa, ponizej progu 16,00 kPa.` : null),
    data: (o) => ({ pO2: o.pO2, prog: 16 }),
  },
  {
    code: 'fire_risk',
    severity: 'warning',
    test: (o) => (o.pO2 > SAFETY.pO2Max / 1000 ? `Ryzyko pozaru: pO2 = ${o.pO2.toFixed(2)} kPa, powyzej 30,00 kPa.` : null),
    data: (o) => ({ pO2: o.pO2 }),
  },
  {
    code: 'co2_warning',
    severity: 'warning',
    test: (o) => (o.pCO2 > SAFETY.pCO2Warn && o.pCO2 <= SAFETY.pCO2Crit ? `Podwyzszone CO2: ${o.pCO2.toFixed(0)} Pa — spada sprawnosc poznawcza.` : null),
    data: (o) => ({ pCO2: o.pCO2 }),
  },
  {
    code: 'co2_critical',
    severity: 'critical',
    test: (o) => (o.pCO2 > SAFETY.pCO2Crit ? `Krytyczne CO2: ${o.pCO2.toFixed(0)} Pa — stan zagrozenia zycia.` : null),
    data: (o) => ({ pCO2: o.pCO2 }),
  },
  {
    code: 'depressurisation',
    severity: 'critical',
    test: (o) => (o.pTotal < SAFETY.pTotalMin / 1000 ? `Spadek cisnienia calkowitego do ${o.pTotal.toFixed(2)} kPa.` : null),
    data: (o) => ({ pTotal: o.pTotal, leak: o.leakKgPerSol }),
  },
  {
    code: 'cold',
    severity: 'warning',
    test: (o) => (o.tempC < 10 ? `Wychlodzenie habitatu: ${o.tempC.toFixed(1)} C.` : null),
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
    test: (o) => (o.batterySoC < 1 ? `Akumulator rozladowany (${o.batterySoC.toFixed(1)} %).` : null),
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
    test: (o) => (o.foodDays < 5 ? `Niski zapas zywnosci: ${o.foodDays.toFixed(1)} dnia.` : null),
    data: (o) => ({ food: o.food, foodDays: o.foodDays }),
  },
  {
    code: 'dust_high',
    severity: 'info',
    test: (o) => (o.dust > 55 ? `Panele zapylone w ${o.dust.toFixed(0)} % — uzysk spadl o ${(0.75 * o.dust).toFixed(0)} %.` : null),
    data: (o) => ({ dust: o.dust, solarKw: o.solarKw }),
  },
  {
    code: 'storm_active',
    severity: 'warning',
    test: (o) => (o.storm > 15 ? `Burza pylowa o intensywnosci ${o.storm.toFixed(0)} %.` : null),
    data: (o) => ({ storm: o.storm, solarKw: o.solarKw }),
  },
  {
    code: 'crew_critical',
    severity: 'critical',
    test: (o) => (o.crewHealth < 45 ? `Kondycja zalogi ${o.crewHealth.toFixed(0)} % — konieczna natychmiastowa interwencja.` : null),
    data: (o) => ({ crewHealth: o.crewHealth, stress: o.stress }),
  },
];

const misconceptions: MisconceptionAxis[] = [
  {
    id: 'o2-mass-not-pressure',
    label: 'Liczy sie ilosc tlenu, nie jego cisnienie',
    claim: 'Skoro tlenu jest w habitacie duzo, zaloga nie moze sie udusic — objetosc nie ma znaczenia.',
    reality: 'Organizm reaguje na cisnienie czastkowe tlenu, czyli na stosunek masy do objetosci. Ta sama masa O2 w wiekszej kubaturze daje nizsze pO2 i hipoksje; odwrotnie, duza masa w malej kubaturze oznacza hiperoksje i ryzyko pozaru. Sama liczba kilogramow nie mowi nic.',
    focusMetric: 'crewHealth',
    patch: (f) => ({ ...f, o2_mass_not_pressure: true }),
  },
  {
    id: 'photosynthesis-unlimited',
    label: 'Rosliny produkuja tlen bez ograniczen',
    claim: 'Wystarczy posadzic rosliny i tlenu bedzie tyle, ile trzeba.',
    reality: 'Fotosynteza jest limitowana swiatlem, stezeniem CO2, woda i temperatura. Bez CO2 nie ma z czego zrobic tlenu — przyrost biomasy spada wraz ze spadkiem pCO2 wedlug zaleznosci Michaelisa-Menten.',
    focusMetric: 'biomass',
    patch: (f) => ({ ...f, photosynthesis_unlimited: true }),
  },
  {
    id: 'solar-always-on',
    label: 'Panele daja prad caly czas',
    claim: 'Panele sloneczne produkuja energie nieprzerwanie, wiec akumulator jest tylko dodatkiem.',
    reality: 'Noc marsjanska trwa okolo 12 godzin. W tym czasie produkcja wynosi zero i cala kolonia zyje z akumulatora.',
    focusMetric: 'batterySoC',
    patch: (f) => ({ ...f, solar_always_on: true }),
  },
  {
    id: 'scrubber-instant',
    label: 'Skruber usuwa caly CO2 natychmiast',
    claim: 'Skoro skruber jest wlaczony, dwutlenku wegla w ogole nie ma.',
    reality: 'Wydajnosc adsorpcji jest skonczona i maleje wraz ze spadkiem cisnienia czastkowego CO2. Usuwanie zawsze goni produkcje.',
    focusMetric: 'pCO2',
    patch: (f) => ({ ...f, scrubber_instant: true }),
  },
  {
    id: 'no-heat-loss',
    label: 'Izolowany habitat nie traci ciepla',
    claim: 'Habitat jest izolowany, wiec ogrzewanie jest potrzebne tylko na poczatku.',
    reality: 'Strumien ciepla jest proporcjonalny do UA i roznicy temperatur. Przy -60 C na zewnatrz ogrzewanie jest stalym, duzym obciazeniem energetycznym.',
    focusMetric: 'heaterKw',
    patch: (f) => ({ ...f, no_heat_loss: true }),
  },
  {
    id: 'perfect-recycling',
    label: 'Obieg zamkniety nie traci wody',
    claim: 'Woda krazy w obiegu zamknietym, wiec jej zapas sie nie zmniejsza.',
    reality: 'Zaden system odzysku nie ma 100 % sprawnosci. Przy 88 % kazdy obieg traci 12 % przechodzacej wody — strata narasta liniowo i po kilkunastu solach jest juz dobrze widoczna.',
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
      'Czteroosobowa zaloga, nominalna konfiguracja. Cel: utrzymac parametry atmosfery i energii w zakresie bezpiecznym przez 10 soli.',
    params: {},
    objectives: [
      { id: 'o2', label: 'pO2 w zakresie 16-30 kPa przez 8 soli', metric: 'pO2', comparator: 'between', value: 16, value2: 30, holdFor: 8 * SOL_SECONDS },
      { id: 'co2', label: 'pCO2 ponizej 700 Pa przez 8 soli', metric: 'pCO2', comparator: '<=', value: 700, holdFor: 8 * SOL_SECONDS },
      { id: 'health', label: 'Kondycja zalogi powyzej 85 %', metric: 'crewHealth', comparator: '>=', value: 85 },
      { id: 'battery', label: 'Akumulator nigdy nie spada ponizej 15 %', metric: 'batterySoC', comparator: '>=', value: 15 },
    ],
  },
  {
    id: 'mars-storm',
    worldId: 'mars',
    name: 'Burza pylowa nad Arcadia',
    summary:
      'Trzeciego sola nadchodzi globalna burza pylowa. Produkcja z paneli spada o ponad 90 %. Przetrwaj 8 soli bez utraty podtrzymywania zycia.',
    params: { batteryCapacityKwh: 120, solarArea: 200, isruDuty: 0.6 },
    injections: [
      { t: 3 * SOL_SECONDS, label: 'Nadchodzi globalna burza pylowa.', action: { id: 'dust_storm', args: { intensity: 0.92 } } },
    ],
    objectives: [
      { id: 'o2', label: 'pO2 nie spada ponizej 16 kPa', metric: 'pO2', comparator: '>=', value: 16 },
      { id: 'batt', label: 'Akumulator nie osiaga zera', metric: 'batterySoC', comparator: '>=', value: 2 },
      { id: 'temp', label: 'Temperatura powyzej 12 C', metric: 'tempC', comparator: '>=', value: 12 },
      { id: 'survive', label: 'Kondycja zalogi powyzej 60 %', metric: 'crewHealth', comparator: '>=', value: 60 },
    ],
  },
  {
    id: 'mars-greenhouse',
    worldId: 'mars',
    name: 'Szklarnia — obieg zamkniety',
    summary:
      'Zwieksz powierzchnie upraw i doprowadz kolonie do dodatniego bilansu tlenowego oraz 60 kg zapasu zywnosci.',
    params: { cropArea: 160, lampPowerKw: 22, solarArea: 420, batteryCapacityKwh: 320 },
    objectives: [
      { id: 'o2net', label: 'Dodatni bilans tlenu', metric: 'o2NetKgPerSol', comparator: '>=', value: 0 },
      { id: 'biomass', label: 'Biomasa powyzej 40 kg', metric: 'biomass', comparator: '>=', value: 40 },
      { id: 'co2', label: 'pCO2 ponizej 900 Pa', metric: 'pCO2', comparator: '<=', value: 900 },
    ],
  },
  {
    id: 'mars-dome',
    worldId: 'mars',
    name: 'Wielka kopula',
    summary:
      'Kolonia przenosi sie do kopuly o kubaturze 900 m3 przy tej samej infrastrukturze podtrzymywania zycia. Sprawdz, ile czasu zajmuje nadazenie za objetoscia i co sie dzieje z cisnieniami czastkowymi.',
    params: { habitatVolume: 900, solarArea: 460, batteryCapacityKwh: 360, electrolyzerDuty: 0.8 },
    objectives: [
      { id: 'o2', label: 'pO2 w zakresie 16-30 kPa przez 5 soli', metric: 'pO2', comparator: 'between', value: 16, value2: 30, holdFor: 5 * SOL_SECONDS },
      { id: 'ptotal', label: 'Cisnienie calkowite powyzej 52 kPa', metric: 'pTotal', comparator: '>=', value: 52 },
      { id: 'health', label: 'Kondycja zalogi powyzej 80 %', metric: 'crewHealth', comparator: '>=', value: 80 },
    ],
  },
  {
    id: 'mars-leak',
    worldId: 'mars',
    name: 'Mikropekniecie poszycia',
    summary:
      'Czujniki wykrywaja powolna utrate cisnienia. Zdiagnozuj zrodlo i ustabilizuj atmosfere, zanim cisnienie calkowite spadnie ponizej 52 kPa.',
    params: { leakArea: 22 },
    objectives: [
      { id: 'ptotal', label: 'Cisnienie calkowite powyzej 52 kPa', metric: 'pTotal', comparator: '>=', value: 52 },
      { id: 'o2', label: 'pO2 powyzej 16 kPa', metric: 'pO2', comparator: '>=', value: 16 },
      { id: 'leak', label: 'Ucieczka gazu ponizej 0,4 kg/sol', metric: 'leakKgPerSol', comparator: '<=', value: 0.4 },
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
      message = `EVA zakonczone: zapylenie paneli ${(before * 100).toFixed(0)} % -> 1 %. Zuzyto 8 kg wody.`;
      break;
    }
    case 'vent_habitat': {
      const frac = clamp(n('fraction', 0.1), 0, 0.5);
      const before = s.vars.mCO2;
      for (const k of ['mO2', 'mCO2', 'mN2', 'mH2Ov']) s.vars[k] *= 1 - frac;
      message = `Wypuszczono ${(frac * 100).toFixed(0)} % atmosfery. Masa CO2: ${before.toFixed(3)} -> ${s.vars.mCO2.toFixed(3)} kg. Uwaga: cisnienie calkowite spadlo o taki sam udzial.`;
      break;
    }
    case 'release_o2': {
      const kg = Math.min(n('kg', 5), s.vars.o2Reserve);
      s.vars.o2Reserve -= kg;
      s.vars.mO2 += kg;
      message = `Uwolniono ${kg.toFixed(1)} kg tlenu z butli. Pozostala rezerwa: ${s.vars.o2Reserve.toFixed(1)} kg.`;
      break;
    }
    case 'inject_n2': {
      const kg = n('kg', 10);
      s.vars.mN2 += kg;
      message = `Dodano ${kg.toFixed(1)} kg azotu. Cisnienie calkowite rosnie, pO2 bez zmian.`;
      break;
    }
    case 'harvest_crops': {
      const harvested = Math.max(0, s.vars.biomass - 0.5);
      const foodGain = harvested * RIG.edibleFraction;
      s.vars.biomass = Math.min(s.vars.biomass, 0.5);
      s.vars.food += foodGain;
      message = `Zebrano ${harvested.toFixed(2)} kg biomasy, uzyskano ${foodGain.toFixed(2)} kg zywnosci (45 % masy jadalnej).`;
      break;
    }
    case 'plant_crops': {
      const kg = n('kg', 2);
      const waterCost = kg * 5;
      if (s.vars.water < waterCost) {
        message = `Za malo wody na zasiew: potrzeba ${waterCost.toFixed(1)} kg, dostepne ${s.vars.water.toFixed(1)} kg.`;
        break;
      }
      s.vars.biomass += kg;
      s.vars.water -= waterCost;
      message = `Zasiano ${kg.toFixed(1)} kg. Zuzyto ${waterCost.toFixed(1)} kg wody na nawodnienie podloza.`;
      break;
    }
    case 'repair_leak': {
      const before = typeof params.leakArea === 'number' ? params.leakArea : 1;
      params.leakArea = before * 0.25;
      s.vars.health = clamp(s.vars.health - 0.03, 0, 1);
      message = `Uszczelniono poszycie: nieszczelnosc ${before.toFixed(2)} -> ${(before * 0.25).toFixed(2)} j.u.`;
      break;
    }
    case 'dust_storm': {
      const i = clamp(n('intensity', 0.6), 0, 1);
      s.vars.storm = Math.max(s.vars.storm, i);
      message = `Burza pylowa o intensywnosci ${(i * 100).toFixed(0)} %. Transmisja atmosfery spada do ${((1 - 0.92 * i) * 100).toFixed(0)} %.`;
      break;
    }
    case 'power_shed': {
      params.lampPowerKw = 0;
      params.isruDuty = 0;
      params.electrolyzerDuty = 0;
      message = 'Tryb oszczedzania: wylaczono lampy, ISRU i elektrolizer. Zostaje podtrzymywanie zycia i ogrzewanie.';
      break;
    }
    case 'resupply': {
      const w = n('water', 200);
      const f = n('food', 100);
      s.vars.water += w;
      s.vars.food += f;
      message = `Zrzut zaopatrzenia: +${w.toFixed(0)} kg wody, +${f.toFixed(0)} kg zywnosci.`;
      break;
    }
    default:
      message = `Nieznana akcja: ${action.id}`;
  }
  return { state: s, params, message };
}

function describe(_state: SimState, paramBag: ParamBag, o: Observables): string {
  const p = readParams(paramBag);
  const night = o.sunUp > 0 ? 'dzien' : 'noc';
  const lines = [
    `Sol ${o.sol.toFixed(2)} (${night}), zaloga ${p.crew} os., kubatura ${p.habitatVolume} m3.`,
    `Atmosfera: pO2 ${o.pO2.toFixed(2)} kPa, pCO2 ${o.pCO2.toFixed(0)} Pa, pTotal ${o.pTotal.toFixed(2)} kPa, T ${o.tempC.toFixed(1)} C (na zewnatrz ${o.ambientC.toFixed(0)} C).`,
    `Energia: panele ${o.solarKw.toFixed(2)} kW, pobor ${o.loadKw.toFixed(2)} kW, akumulator ${o.batterySoC.toFixed(1)} % (${o.batteryHours.toFixed(1)} h autonomii)${o.brownout > 0 ? ', DEFICYT MOCY' : ''}.`,
    `Zasoby: woda ${o.water.toFixed(0)} kg (${o.waterDays.toFixed(1)} dni), zywnosc ${o.food.toFixed(0)} kg (${o.foodDays.toFixed(1)} dni), bilans O2 ${o.o2NetKgPerSol.toFixed(3)} kg/sol.`,
    `Uprawy: biomasa ${o.biomass.toFixed(2)} kg, przyrost ${o.growthKgPerSol.toFixed(3)} kg/sol przy ${p.cropArea} m2 i ${p.lampPowerKw} kW lamp.`,
    `Srodowisko: zapylenie paneli ${o.dust.toFixed(0)} %, burza ${o.storm.toFixed(0)} %. Kondycja zalogi ${o.crewHealth.toFixed(0)} %.`,
  ];
  void VAR_INDEX;
  return lines.join('\n');
}

export const marsWorld: WorldModule = {
  id: 'mars',
  name: 'Kolonia marsjanska',
  discipline: 'Fizyka gazow, termodynamika, bilans energii i masy',
  summary:
    'Zamkniety system podtrzymywania zycia na Marsie. Cisnienia czastkowe, bilans mocy, obieg wody i fotosynteza w jednym ukladzie rownan rozniczkowych.',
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
