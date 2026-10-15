/**
 * Baza wiedzy dziedzinowej PARADOX.
 *
 * To nie jest wiedza modelu językowego — to jawnie zapisane zwiazki
 * przyczynowe i równania, które odpowiadaja implementacji silnika.
 * Korzysta z niej lokalny silnik wyjaśnień (tryb offline) oraz prompt
 * wysylany do zewnętrznego dostawcy AI.
 *
 * Dzięki temu wyjaśnienia zawsze wskazuja na te same prawa, które
 * faktycznie zostaly zaprogramowane w modelu.
 */

export interface MetricKnowledge {
  /** Rownanie lub zaleznosc rzadzaca ta wielkoscia. */
  law: string;
  /** Co bezposrednio na nia wplywa (klucze parametrow lub innych metryk). */
  drivers: string[];
  /** Jak ja podniesc — klucz parametru i kierunek. */
  increase: { param: string; direction: 'up' | 'down'; note: string }[];
  /** Jak ja obnizyc. */
  decrease: { param: string; direction: 'up' | 'down'; note: string }[];
  /** Slowa kluczowe pytania, ktore kieruja do tej metryki. */
  keywords: string[];
}

export type WorldKnowledge = Record<string, MetricKnowledge>;

export const MARS_KNOWLEDGE: WorldKnowledge = {
  pO2: {
    law: 'p_O2 = (m_O2 / M_O2) * R * T / V — równanie Clapeyrona. Bilans masy: produkcja (elektroliza + fotosynteza) minus zużycie przez załogę minus ucieczka przez nieszczelności.',
    drivers: ['electrolyzerDuty', 'cropArea', 'lampPowerKw', 'crew', 'habitatVolume', 'leakArea'],
    increase: [
      { param: 'electrolyzerDuty', direction: 'up', note: 'Każdy kilogram rozlozonej wody daje 0,888 kg tlenu kosztem 4,8 kWh.' },
      { param: 'lampPowerKw', direction: 'up', note: 'Więcej światła to szybsza fotosynteza, ale tylko do nasycenia 320 W/m2.' },
      { param: 'crew', direction: 'down', note: 'Każda osoba zużywa 0,84 kg tlenu na dobę.' },
    ],
    decrease: [
      { param: 'electrolyzerDuty', direction: 'down', note: 'Ograniczenie elektrolizy zmniejsza produkcje tlenu i pobór mocy.' },
      { param: 'habitatVolume', direction: 'up', note: 'Ta sama masa tlenu w większej kubaturze daje niższe ciśnienie cząstkowe.' },
    ],
    keywords: ['tlen', 'o2', 'oddych', 'hipoksj', 'dusz', 'cisnienie czastkowe tlenu'],
  },
  pCO2: {
    law: 'Bilans CO2: produkcja metaboliczna (1,0 kg/osobe/dobę) minus wychwyt skrubera (do 10 kg/dobe, skutecznosc pCO2/(pCO2+150)) minus pobór roślin (1,47 kg na kg biomasy).',
    drivers: ['scrubberDuty', 'crew', 'cropArea', 'lampPowerKw', 'habitatVolume'],
    increase: [
      { param: 'scrubberDuty', direction: 'down', note: 'Mniejsze obciążenie skrubera pozostawia więcej CO2 w atmosferze.' },
      { param: 'crew', direction: 'up', note: 'Więcej osob to większa produkcja CO2.' },
    ],
    decrease: [
      { param: 'scrubberDuty', direction: 'up', note: 'Skruber pracuje tym skuteczniej, im wyzsze jest pCO2 — przy niskim stezeniu wydajność spada.' },
      { param: 'cropArea', direction: 'up', note: 'Rośliny pochłaniają CO2, ale tylko przy dostatecznym oswietleniu.' },
    ],
    keywords: ['co2', 'dwutlenek', 'skruber', 'wegla', 'duszno'],
  },
  batterySoC: {
    law: 'dE/dt = P_sloneczna - P_obciazenia, z uwzglednieniem sprawnosci ladowania 95 %. P_sloneczna = 589 W/m2 * A * 0,26 * cos(z) * (1 - 0,92*burza) * (1 - 0,75*pył).',
    drivers: ['solarArea', 'batteryCapacityKwh', 'dust', 'storm', 'heaterMaxKw', 'lampPowerKw', 'isruDuty', 'electrolyzerDuty'],
    increase: [
      { param: 'solarArea', direction: 'up', note: 'Produkcja rośnie liniowo z powierzchnią paneli.' },
      { param: 'lampPowerKw', direction: 'down', note: 'Lampy upraw to zwykłe największy pojedynczy odbiornik.' },
      { param: 'isruDuty', direction: 'down', note: 'ISRU kosztuje 2,6 kWh na każdy kilogram wody.' },
    ],
    decrease: [
      { param: 'solarArea', direction: 'down', note: 'Mniejsze panele to mniejsza produkcja.' },
      { param: 'lampPowerKw', direction: 'up', note: 'Oświetlenie upraw pracuje cały czas i obciaza akumulator także w nocy.' },
    ],
    keywords: ['energia', 'akumulator', 'bateria', 'prad', 'moc', 'panel', 'sloneczn', 'noc'],
  },
  tempC: {
    law: 'dT/dt = (Q_wewnetrzne - UA*(T - T_zewn) - Q_chlodzenia) / (m_powietrza*cp + C_konstrukcji). Straty rosną liniowo z różnica temperatur.',
    drivers: ['insulationUA', 'heaterMaxKw', 'targetTempC', 'latitudeDeg', 'crew', 'lampPowerKw'],
    increase: [
      { param: 'heaterMaxKw', direction: 'up', note: 'Większy zapas mocy grzewczej pozwala nadazyc za stratami w nocy.' },
      { param: 'insulationUA', direction: 'down', note: 'Lepsza izolacja zmniejsza straty proporcjonalnie do UA.' },
    ],
    decrease: [
      { param: 'insulationUA', direction: 'up', note: 'Gorsza izolacja to wieksze straty i niższa temperatura wewnątrz.' },
      { param: 'targetTempC', direction: 'down', note: 'Niższa nastawa to mniejszy pobór grzałek.' },
    ],
    keywords: ['temperatura', 'ciepl', 'zimno', 'grzan', 'izolacj', 'mroz'],
  },
  water: {
    law: 'Bilans wody: ISRU + kondensacja + woda z reakcji Sabatiera + odzysk wody szarej minus elektroliza, pobór załogi, podlewanie i transpiracja upraw.',
    drivers: ['isruDuty', 'recycleEfficiency', 'electrolyzerDuty', 'crew', 'cropArea'],
    increase: [
      { param: 'isruDuty', direction: 'up', note: 'ISRU dostarcza do 6 kg wody na dobę kosztem 2,6 kWh/kg.' },
      { param: 'recycleEfficiency', direction: 'up', note: 'Każdy punkt procentowy odzysku to mniejsza strata bezpowrotna.' },
      { param: 'electrolyzerDuty', direction: 'down', note: 'Elektroliza jest największym konsumentem wody.' },
    ],
    decrease: [
      { param: 'electrolyzerDuty', direction: 'up', note: 'Więcej tlenu oznacza więcej rozlozonej wody.' },
      { param: 'recycleEfficiency', direction: 'down', note: 'Niższa sprawność odzysku zwiększa straty.' },
    ],
    keywords: ['woda', 'nawodnien', 'odzysk', 'recykling', 'isru'],
  },
  crewHealth: {
    law: 'Obciążenie fizjologiczne to suma składników: hipoksja, nadmiar CO2, spadek ciśnienia, temperatura poza zakresem, głód, pragnienie. Kondycja spada proporcjonalnie do obciążenia i odbudowuje się tylko przy jego braku.',
    drivers: ['pO2', 'pCO2', 'pTotal', 'tempC', 'food', 'water'],
    increase: [
      { param: 'scrubberDuty', direction: 'up', note: 'Usunięcie CO2 to najszybsza poprawa warunkow.' },
      { param: 'electrolyzerDuty', direction: 'up', note: 'Podniesienie pO2 likwiduje składnik hipoksji.' },
    ],
    decrease: [
      { param: 'crew', direction: 'up', note: 'Większa załoga szybciej zużywa zapasy przy tej samej infrastrukturze.' },
    ],
    keywords: ['zaloga', 'zdrowie', 'kondycj', 'samopoczuc', 'czlowiek', 'ludzi'],
  },
  biomass: {
    law: 'Przyrost = wydajność kwantowa * moc światła uzytecznego * f(CO2) * f(woda) * f(temperatura), gdzie f(CO2) = pCO2/(pCO2+45).',
    drivers: ['cropArea', 'lampPowerKw', 'pCO2', 'water'],
    increase: [
      { param: 'lampPowerKw', direction: 'up', note: 'Do nasycenia 320 W/m2 przyrost rośnie liniowo z moca światła.' },
      { param: 'cropArea', direction: 'up', note: 'Większa powierzchnia podnosi próg nasycenia światłem.' },
    ],
    decrease: [
      { param: 'lampPowerKw', direction: 'down', note: 'Bez światła fotosynteza ustaje całkowicie.' },
    ],
    keywords: ['roslin', 'uprawa', 'biomas', 'szklarni', 'plon', 'zywnosc', 'fotosyntez'],
  },
  pTotal: {
    law: 'p_całkowite = suma ciśnień cząstkowych. Ucieczka gazu przez nieszczelności jest proporcjonalna do różnicy ciśnień wobec atmosfery Marsa (610 Pa).',
    drivers: ['leakArea', 'habitatVolume', 'tempC'],
    increase: [
      { param: 'leakArea', direction: 'down', note: 'Uszczelnienie poszycia zmniejsza strumień ucieczki czterokrotnie.' },
    ],
    decrease: [
      { param: 'leakArea', direction: 'up', note: 'Każda jednostka nieszczelności to stały uplyw masy gazu.' },
    ],
    keywords: ['cisnienie', 'nieszczeln', 'przeciek', 'dekompres', 'uszczelni'],
  },
};

export const CIRCUITS_KNOWLEDGE: WorldKnowledge = {
  iSrc: {
    law: 'Prawo Ohma dla obwodu zamkniętego: I = SEM / (R_zastępcza + R_wewnętrzna). I prawo Kirchhoffa: suma prądów w węźle równa się zeru.',
    drivers: ['vSource', 'r1', 'r2', 'r3', 'rSource', 'lampResistance', 'switchClosed'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Prąd rośnie liniowo z napięciem źródła.' },
      { param: 'r1', direction: 'down', note: 'Mniejsza rezystancja to większy prąd przy tym samym napięciu.' },
    ],
    decrease: [
      { param: 'r1', direction: 'up', note: 'Zwiększenie rezystancji zmniejsza prąd.' },
      { param: 'vSource', direction: 'down', note: 'Niższe napięcie to niższy prąd.' },
    ],
    keywords: ['prad', 'amper', 'natezen', 'kirchhoff', 'oczko'],
  },
  vOut: {
    law: 'Dzielnik napięcia: U_wy = U_we * R2/(R1+R2). Spadek napięcia na elemencie jest proporcjonalny do jego rezystancji.',
    drivers: ['vSource', 'r1', 'r2', 'rSource'],
    increase: [
      { param: 'r2', direction: 'up', note: 'Większy udział R2 w sumie rezystancji to wyzsze napięcie wyjściowe.' },
      { param: 'r1', direction: 'down', note: 'Mniejsze R1 oznacza mniejszy spadek przed węzłem pomiarowym.' },
    ],
    decrease: [
      { param: 'r1', direction: 'up', note: 'Większy spadek na R1 obniża potencjał węzła.' },
    ],
    keywords: ['napiecie', 'wolt', 'dzielnik', 'spadek', 'potencjal'],
  },
  vC1: {
    law: 'u(t) = U * (1 - e^(-t/RC)) przy ladowaniu, u(t) = U0 * e^(-t/RC) przy rozładowaniu. Prąd kondensatora i = C*du/dt.',
    drivers: ['r1', 'c1uF', 'vSource', 'switchClosed'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Napięcie koncowe równa się napięciu źródła.' },
      { param: 'c1uF', direction: 'down', note: 'Mniejsza pojemność to krotsza stała czasowa i szybsze ładowanie.' },
    ],
    decrease: [
      { param: 'c1uF', direction: 'up', note: 'Większa pojemność wydluza stała czasowa tau = R*C.' },
      { param: 'r1', direction: 'up', note: 'Większa rezystancja ogranicza prąd ładowania.' },
    ],
    keywords: ['kondensator', 'pojemnosc', 'ladowan', 'rozladow', 'stala czasowa', 'tau'],
  },
  iL1: {
    law: 'u = L * di/dt. Prad w cewce narasta wykladniczo ze stala czasowa tau = L/R i nie może zmienić się skokowo.',
    drivers: ['l1mH', 'r1', 'vSource', 'switchClosed'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Prąd ustalony równa się U/R.' },
      { param: 'r1', direction: 'down', note: 'Mniejsza rezystancja to większy prąd ustalony, ale dluzsza stała czasowa.' },
    ],
    decrease: [
      { param: 'l1mH', direction: 'up', note: 'Większa indukcyjność spowalnia narastanie prądu.' },
    ],
    keywords: ['cewka', 'indukcyj', 'henr', 'przepiecie', 'dlawik'],
  },
  pTotal: {
    law: 'P = U * I = I^2 * R = U^2 / R. Moc wydzielana jest suma mocy wszystkich elementow pasywnych i równa się mocy oddanej przez źródła.',
    drivers: ['vSource', 'r1', 'r2', 'lampResistance'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Moc rośnie z kwadratem napięcia przy stałej rezystancji.' },
      { param: 'r1', direction: 'down', note: 'Mniejsza rezystancja to większy prąd i większa moc.' },
    ],
    decrease: [
      { param: 'vSource', direction: 'down', note: 'Obnizenie napięcia najszybciej ogranicza moc.' },
    ],
    keywords: ['moc', 'wat', 'cieplo', 'grzej', 'przegrzan', 'energia'],
  },
  lamp1: {
    law: 'Jasność modelowana jako stosunek mocy chwilowej do nominalnej: P = U^2/R_żarówki. Połączenie równoległe nie dzieli napięcia, ale zwiększa prąd pobierany ze źródła.',
    drivers: ['vSource', 'rSource', 'lampResistance'],
    increase: [
      { param: 'rSource', direction: 'down', note: 'Mniejsza rezystancja wewnętrzna źródła to mniejszy spadek napięcia pod obciążeniem.' },
      { param: 'vSource', direction: 'up', note: 'Jasność rośnie z kwadratem napięcia na zarowce.' },
    ],
    decrease: [
      { param: 'rSource', direction: 'up', note: 'Przy duzej rezystancji wewnętrznej dolaczenie drugiego odbiornika realnie przygasza pierwszy.' },
    ],
    keywords: ['zarowka', 'jasnosc', 'swieci', 'rownolegl', 'szeregow'],
  },
  fRes: {
    law: 'Częstotliwość własna obwodu RLC: f0 = 1/(2*pi*sqrt(L*C)). Wspolczynnik tlumienia: zeta = (R/2)*sqrt(C/L). Tłumienie krytyczne przy zeta = 1.',
    drivers: ['l1mH', 'c1uF', 'r1'],
    increase: [
      { param: 'c1uF', direction: 'down', note: 'Częstotliwość rośnie odwrotnie proporcjonalnie do pierwiastka z pojemności.' },
      { param: 'l1mH', direction: 'down', note: 'Mniejsza indukcyjność to wyższa częstotliwość własna.' },
    ],
    decrease: [
      { param: 'l1mH', direction: 'up', note: 'Większa indukcyjność obniża częstotliwość własna.' },
    ],
    keywords: ['rezonans', 'drgan', 'czestotliwosc', 'rlc', 'oscyl', 'tlumien'],
  },
};

export const KNOWLEDGE: Record<string, WorldKnowledge> = {
  mars: MARS_KNOWLEDGE,
  circuits: CIRCUITS_KNOWLEDGE,
};

export function knowledgeFor(worldId: string): WorldKnowledge {
  return KNOWLEDGE[worldId] ?? {};
}

/** Dopasowanie pytania uzytkownika do metryk na podstawie slow kluczowych. */
export function matchTopics(worldId: string, question: string): string[] {
  const q = question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[łŁ]/g, 'l');
  const kb = knowledgeFor(worldId);
  const scored: { key: string; score: number }[] = [];
  for (const [key, entry] of Object.entries(kb)) {
    let score = 0;
    for (const kw of entry.keywords) if (q.includes(kw)) score += 2;
    if (q.includes(key.toLowerCase())) score += 3;
    if (score > 0) scored.push({ key, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.key);
}
