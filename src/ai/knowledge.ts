/**
 * Baza wiedzy dziedzinowej PARADOX.
 *
 * To nie jest wiedza modelu jezykowego — to jawnie zapisane zwiazki
 * przyczynowe i rownania, ktore odpowiadaja implementacji silnika.
 * Korzysta z niej lokalny silnik wyjasnien (tryb offline) oraz prompt
 * wysylany do zewnetrznego dostawcy AI.
 *
 * Dzieki temu wyjasnienia zawsze wskazuja na te same prawa, ktore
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
    law: 'p_O2 = (m_O2 / M_O2) * R * T / V — rownanie Clapeyrona. Bilans masy: produkcja (elektroliza + fotosynteza) minus zuzycie przez zaloge minus ucieczka przez nieszczelnosci.',
    drivers: ['electrolyzerDuty', 'cropArea', 'lampPowerKw', 'crew', 'habitatVolume', 'leakArea'],
    increase: [
      { param: 'electrolyzerDuty', direction: 'up', note: 'Kazdy kilogram rozlozonej wody daje 0,888 kg tlenu kosztem 4,8 kWh.' },
      { param: 'lampPowerKw', direction: 'up', note: 'Wiecej swiatla to szybsza fotosynteza, ale tylko do nasycenia 320 W/m2.' },
      { param: 'crew', direction: 'down', note: 'Kazda osoba zuzywa 0,84 kg tlenu na dobe.' },
    ],
    decrease: [
      { param: 'electrolyzerDuty', direction: 'down', note: 'Ograniczenie elektrolizy zmniejsza produkcje tlenu i pobor mocy.' },
      { param: 'habitatVolume', direction: 'up', note: 'Ta sama masa tlenu w wiekszej kubaturze daje nizsze cisnienie czastkowe.' },
    ],
    keywords: ['tlen', 'o2', 'oddych', 'hipoksj', 'dusz', 'cisnienie czastkowe tlenu'],
  },
  pCO2: {
    law: 'Bilans CO2: produkcja metaboliczna (1,0 kg/osobe/dobe) minus wychwyt skrubera (do 10 kg/dobe, skutecznosc pCO2/(pCO2+150)) minus pobor roslin (1,47 kg na kg biomasy).',
    drivers: ['scrubberDuty', 'crew', 'cropArea', 'lampPowerKw', 'habitatVolume'],
    increase: [
      { param: 'scrubberDuty', direction: 'down', note: 'Mniejsze obciazenie skrubera pozostawia wiecej CO2 w atmosferze.' },
      { param: 'crew', direction: 'up', note: 'Wiecej osob to wieksza produkcja CO2.' },
    ],
    decrease: [
      { param: 'scrubberDuty', direction: 'up', note: 'Skruber pracuje tym skuteczniej, im wyzsze jest pCO2 — przy niskim stezeniu wydajnosc spada.' },
      { param: 'cropArea', direction: 'up', note: 'Rosliny pochlaniaja CO2, ale tylko przy dostatecznym oswietleniu.' },
    ],
    keywords: ['co2', 'dwutlenek', 'skruber', 'wegla', 'duszno'],
  },
  batterySoC: {
    law: 'dE/dt = P_sloneczna - P_obciazenia, z uwzglednieniem sprawnosci ladowania 95 %. P_sloneczna = 589 W/m2 * A * 0,26 * cos(z) * (1 - 0,92*burza) * (1 - 0,75*pyl).',
    drivers: ['solarArea', 'batteryCapacityKwh', 'dust', 'storm', 'heaterMaxKw', 'lampPowerKw', 'isruDuty', 'electrolyzerDuty'],
    increase: [
      { param: 'solarArea', direction: 'up', note: 'Produkcja rosnie liniowo z powierzchnia paneli.' },
      { param: 'lampPowerKw', direction: 'down', note: 'Lampy upraw to zwykle najwiekszy pojedynczy odbiornik.' },
      { param: 'isruDuty', direction: 'down', note: 'ISRU kosztuje 2,6 kWh na kazdy kilogram wody.' },
    ],
    decrease: [
      { param: 'solarArea', direction: 'down', note: 'Mniejsze panele to mniejsza produkcja.' },
      { param: 'lampPowerKw', direction: 'up', note: 'Oswietlenie upraw pracuje caly czas i obciaza akumulator takze w nocy.' },
    ],
    keywords: ['energia', 'akumulator', 'bateria', 'prad', 'moc', 'panel', 'sloneczn', 'noc'],
  },
  tempC: {
    law: 'dT/dt = (Q_wewnetrzne - UA*(T - T_zewn) - Q_chlodzenia) / (m_powietrza*cp + C_konstrukcji). Straty rosna liniowo z roznica temperatur.',
    drivers: ['insulationUA', 'heaterMaxKw', 'targetTempC', 'latitudeDeg', 'crew', 'lampPowerKw'],
    increase: [
      { param: 'heaterMaxKw', direction: 'up', note: 'Wiekszy zapas mocy grzewczej pozwala nadazyc za stratami w nocy.' },
      { param: 'insulationUA', direction: 'down', note: 'Lepsza izolacja zmniejsza straty proporcjonalnie do UA.' },
    ],
    decrease: [
      { param: 'insulationUA', direction: 'up', note: 'Gorsza izolacja to wieksze straty i nizsza temperatura wewnatrz.' },
      { param: 'targetTempC', direction: 'down', note: 'Nizsza nastawa to mniejszy pobor grzalek.' },
    ],
    keywords: ['temperatura', 'ciepl', 'zimno', 'grzan', 'izolacj', 'mroz'],
  },
  water: {
    law: 'Bilans wody: ISRU + kondensacja + woda z reakcji Sabatiera + odzysk wody szarej minus elektroliza, pobor zalogi, podlewanie i transpiracja upraw.',
    drivers: ['isruDuty', 'recycleEfficiency', 'electrolyzerDuty', 'crew', 'cropArea'],
    increase: [
      { param: 'isruDuty', direction: 'up', note: 'ISRU dostarcza do 6 kg wody na dobe kosztem 2,6 kWh/kg.' },
      { param: 'recycleEfficiency', direction: 'up', note: 'Kazdy punkt procentowy odzysku to mniejsza strata bezpowrotna.' },
      { param: 'electrolyzerDuty', direction: 'down', note: 'Elektroliza jest najwiekszym konsumentem wody.' },
    ],
    decrease: [
      { param: 'electrolyzerDuty', direction: 'up', note: 'Wiecej tlenu oznacza wiecej rozlozonej wody.' },
      { param: 'recycleEfficiency', direction: 'down', note: 'Nizsza sprawnosc odzysku zwieksza straty.' },
    ],
    keywords: ['woda', 'nawodnien', 'odzysk', 'recykling', 'isru'],
  },
  crewHealth: {
    law: 'Obciazenie fizjologiczne to suma skladnikow: hipoksja, nadmiar CO2, spadek cisnienia, temperatura poza zakresem, glod, pragnienie. Kondycja spada proporcjonalnie do obciazenia i odbudowuje sie tylko przy jego braku.',
    drivers: ['pO2', 'pCO2', 'pTotal', 'tempC', 'food', 'water'],
    increase: [
      { param: 'scrubberDuty', direction: 'up', note: 'Usuniecie CO2 to najszybsza poprawa warunkow.' },
      { param: 'electrolyzerDuty', direction: 'up', note: 'Podniesienie pO2 likwiduje skladnik hipoksji.' },
    ],
    decrease: [
      { param: 'crew', direction: 'up', note: 'Wieksza zaloga szybciej zuzywa zapasy przy tej samej infrastrukturze.' },
    ],
    keywords: ['zaloga', 'zdrowie', 'kondycj', 'samopoczuc', 'czlowiek', 'ludzi'],
  },
  biomass: {
    law: 'Przyrost = wydajnosc kwantowa * moc swiatla uzytecznego * f(CO2) * f(woda) * f(temperatura), gdzie f(CO2) = pCO2/(pCO2+45).',
    drivers: ['cropArea', 'lampPowerKw', 'pCO2', 'water'],
    increase: [
      { param: 'lampPowerKw', direction: 'up', note: 'Do nasycenia 320 W/m2 przyrost rosnie liniowo z moca swiatla.' },
      { param: 'cropArea', direction: 'up', note: 'Wieksza powierzchnia podnosi prog nasycenia swiatlem.' },
    ],
    decrease: [
      { param: 'lampPowerKw', direction: 'down', note: 'Bez swiatla fotosynteza ustaje calkowicie.' },
    ],
    keywords: ['roslin', 'uprawa', 'biomas', 'szklarni', 'plon', 'zywnosc', 'fotosyntez'],
  },
  pTotal: {
    law: 'p_calkowite = suma cisnien czastkowych. Ucieczka gazu przez nieszczelnosci jest proporcjonalna do roznicy cisnien wobec atmosfery Marsa (610 Pa).',
    drivers: ['leakArea', 'habitatVolume', 'tempC'],
    increase: [
      { param: 'leakArea', direction: 'down', note: 'Uszczelnienie poszycia zmniejsza strumien ucieczki czterokrotnie.' },
    ],
    decrease: [
      { param: 'leakArea', direction: 'up', note: 'Kazda jednostka nieszczelnosci to staly uplyw masy gazu.' },
    ],
    keywords: ['cisnienie', 'nieszczeln', 'przeciek', 'dekompres', 'uszczelni'],
  },
};

export const CIRCUITS_KNOWLEDGE: WorldKnowledge = {
  iSrc: {
    law: 'Prawo Ohma dla obwodu zamknietego: I = SEM / (R_zastepcza + R_wewnetrzna). I prawo Kirchhoffa: suma pradow w wezle rowna sie zeru.',
    drivers: ['vSource', 'r1', 'r2', 'r3', 'rSource', 'lampResistance', 'switchClosed'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Prad rosnie liniowo z napieciem zrodla.' },
      { param: 'r1', direction: 'down', note: 'Mniejsza rezystancja to wiekszy prad przy tym samym napieciu.' },
    ],
    decrease: [
      { param: 'r1', direction: 'up', note: 'Zwiekszenie rezystancji zmniejsza prad.' },
      { param: 'vSource', direction: 'down', note: 'Nizsze napiecie to nizszy prad.' },
    ],
    keywords: ['prad', 'amper', 'natezen', 'kirchhoff', 'oczko'],
  },
  vOut: {
    law: 'Dzielnik napiecia: U_wy = U_we * R2/(R1+R2). Spadek napiecia na elemencie jest proporcjonalny do jego rezystancji.',
    drivers: ['vSource', 'r1', 'r2', 'rSource'],
    increase: [
      { param: 'r2', direction: 'up', note: 'Wiekszy udzial R2 w sumie rezystancji to wyzsze napiecie wyjsciowe.' },
      { param: 'r1', direction: 'down', note: 'Mniejsze R1 oznacza mniejszy spadek przed wezlem pomiarowym.' },
    ],
    decrease: [
      { param: 'r1', direction: 'up', note: 'Wiekszy spadek na R1 obniza potencjal wezla.' },
    ],
    keywords: ['napiecie', 'wolt', 'dzielnik', 'spadek', 'potencjal'],
  },
  vC1: {
    law: 'u(t) = U * (1 - e^(-t/RC)) przy ladowaniu, u(t) = U0 * e^(-t/RC) przy rozladowaniu. Prad kondensatora i = C*du/dt.',
    drivers: ['r1', 'c1uF', 'vSource', 'switchClosed'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Napiecie koncowe rowna sie napieciu zrodla.' },
      { param: 'c1uF', direction: 'down', note: 'Mniejsza pojemnosc to krotsza stala czasowa i szybsze ladowanie.' },
    ],
    decrease: [
      { param: 'c1uF', direction: 'up', note: 'Wieksza pojemnosc wydluza stala czasowa tau = R*C.' },
      { param: 'r1', direction: 'up', note: 'Wieksza rezystancja ogranicza prad ladowania.' },
    ],
    keywords: ['kondensator', 'pojemnosc', 'ladowan', 'rozladow', 'stala czasowa', 'tau'],
  },
  iL1: {
    law: 'u = L * di/dt. Prad w cewce narasta wykladniczo ze stala czasowa tau = L/R i nie moze zmienic sie skokowo.',
    drivers: ['l1mH', 'r1', 'vSource', 'switchClosed'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Prad ustalony rowna sie U/R.' },
      { param: 'r1', direction: 'down', note: 'Mniejsza rezystancja to wiekszy prad ustalony, ale dluzsza stala czasowa.' },
    ],
    decrease: [
      { param: 'l1mH', direction: 'up', note: 'Wieksza indukcyjnosc spowalnia narastanie pradu.' },
    ],
    keywords: ['cewka', 'indukcyj', 'henr', 'przepiecie', 'dlawik'],
  },
  pTotal: {
    law: 'P = U * I = I^2 * R = U^2 / R. Moc wydzielana jest suma mocy wszystkich elementow pasywnych i rowna sie mocy oddanej przez zrodla.',
    drivers: ['vSource', 'r1', 'r2', 'lampResistance'],
    increase: [
      { param: 'vSource', direction: 'up', note: 'Moc rosnie z kwadratem napiecia przy stalej rezystancji.' },
      { param: 'r1', direction: 'down', note: 'Mniejsza rezystancja to wiekszy prad i wieksza moc.' },
    ],
    decrease: [
      { param: 'vSource', direction: 'down', note: 'Obnizenie napiecia najszybciej ogranicza moc.' },
    ],
    keywords: ['moc', 'wat', 'cieplo', 'grzej', 'przegrzan', 'energia'],
  },
  lamp1: {
    law: 'Jasnosc modelowana jako stosunek mocy chwilowej do nominalnej: P = U^2/R_zarowki. Polaczenie rownolegle nie dzieli napiecia, ale zwieksza prad pobierany ze zrodla.',
    drivers: ['vSource', 'rSource', 'lampResistance'],
    increase: [
      { param: 'rSource', direction: 'down', note: 'Mniejsza rezystancja wewnetrzna zrodla to mniejszy spadek napiecia pod obciazeniem.' },
      { param: 'vSource', direction: 'up', note: 'Jasnosc rosnie z kwadratem napiecia na zarowce.' },
    ],
    decrease: [
      { param: 'rSource', direction: 'up', note: 'Przy duzej rezystancji wewnetrznej dolaczenie drugiego odbiornika realnie przygasza pierwszy.' },
    ],
    keywords: ['zarowka', 'jasnosc', 'swieci', 'rownolegl', 'szeregow'],
  },
  fRes: {
    law: 'Czestotliwosc wlasna obwodu RLC: f0 = 1/(2*pi*sqrt(L*C)). Wspolczynnik tlumienia: zeta = (R/2)*sqrt(C/L). Tlumienie krytyczne przy zeta = 1.',
    drivers: ['l1mH', 'c1uF', 'r1'],
    increase: [
      { param: 'c1uF', direction: 'down', note: 'Czestotliwosc rosnie odwrotnie proporcjonalnie do pierwiastka z pojemnosci.' },
      { param: 'l1mH', direction: 'down', note: 'Mniejsza indukcyjnosc to wyzsza czestotliwosc wlasna.' },
    ],
    decrease: [
      { param: 'l1mH', direction: 'up', note: 'Wieksza indukcyjnosc obniza czestotliwosc wlasna.' },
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
