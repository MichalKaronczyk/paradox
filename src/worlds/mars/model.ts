/**
 * Model fizyczny kolonii marsjańskiej.
 *
 * Układ równań różniczkowych zwyczajnych całkowany metoda RK4.
 * Wszystkie wielkości w układzie SI. Żadna liczba w tym pliku nie pochodzi
 * od modelu językowego — są to równania bilansu masy i energii oraz
 * tabelaryczne stałe metaboliczne i stechiometryczne.
 *
 * Bilanse:
 *  - masa gazów w habitacie (O2, CO2, N2, para wodna) z uwzglednieniem
 *    metabolizmu załogi, fotosyntezy, skrubera, elektrolizera i nieszczelności,
 *  - energia elektryczna (fotowoltaika, akumulator, rozdział mocy wg priorytetow),
 *  - energia cieplna (metabolizm, urządzenia, straty przez przegrode),
 *  - woda (obieg zamknięty z odzyskiem, ISRU, elektroliza, kondensacja),
 *  - biomasa upraw (fotosynteza limitowana światłem, CO2 i woda).
 */

import {
  CP_AIR,
  CREW,
  DAY_SECONDS,
  ELECTROLYSIS_J_PER_KG_H2O,
  KWH,
  LATENT_HEAT_WATER,
  MARS_AMBIENT_PRESSURE,
  M_CH4,
  M_CO2,
  M_H2,
  M_H2O,
  M_N2,
  M_O2,
  PHOTOSYNTHESIS,
  R_GAS,
  SAFETY,
  SOLAR_CONST_MARS,
  SOL_SECONDS,
} from '@core/constants';
import { clamp, finite, rk4 } from '@core/numeric';
import { mc } from '@core/mirror';
import type { Observables, ParamBag, SimState } from '@core/types';

/** Kolejnosc zmiennych w wektorze calkowania — stala i obowiazkowa. */
export const VAR_KEYS = [
  'mO2',        // masa tlenu w atmosferze habitatu [kg]
  'mCO2',       // masa dwutlenku węgla [kg]
  'mN2',        // masa azotu (gaz buforowy) [kg]
  'mH2Ov',      // masa pary wodnej [kg]
  'T',          // temperatura powietrza w habitacie [K]
  'water',      // woda ciekla w zbiorniku [kg]
  'battery',    // energia zgromadzona w akumulatorze [J]
  'biomass',    // sucha masa upraw [kg]
  'food',       // zapas żywności [kg]
  'co2Store',   // CO2 wychwycony przez skruber (surowiec dla Sabatiera) [kg]
  'h2Store',    // wodór z elektrolizy [kg]
  'ch4Store',   // metan (paliwo) [kg]
  'o2Reserve',  // tlen w butlach awaryjnych [kg]
  'dust',       // zapylenie paneli [0..1]
  'storm',      // intensywność burzy pylowej [0..1]
  'health',     // zbiorczy wskaznik stanu załogi [0..1]
  'eSolar',     // skumulowana energia z paneli [J]
  'eUsed',      // skumulowana energia pobrana przez urządzenia [J]
  'eShed',      // energia stracona (nadmiar lub brak odbioru) [J]
  'waterLost',  // woda bezpowrotnie utracona [kg]
] as const;

export type MarsVar = (typeof VAR_KEYS)[number];

export const VAR_INDEX: Record<string, number> = Object.fromEntries(
  VAR_KEYS.map((k, i) => [k, i])
);

/** Wielkosci stale konstrukcyjne, ktorych uzytkownik nie reguluje. */
export const RIG = {
  /** Sprawnosc paneli fotowoltaicznych. */
  panelEfficiency: 0.26,
  /** Maksymalna moc ladowania/rozladowania akumulatora [W na kWh pojemności]. */
  batteryPowerPerKwh: 500,
  chargeEff: 0.95,
  dischargeEff: 0.95,
  /** Stale obciazenie systemow podtrzymywania zycia i lacznosci [W]. */
  baseLoadW: 900,
  /** Moc skrubera przy 100 % obciazenia [W]. */
  scrubberPowerW: 1400,
  /** Wydajnosc skrubera CO2 przy 100 % obciazenia [kg/dobe]. */
  scrubberKgPerDay: 10,
  /** Elektrolizer: przerob wody przy 100 % obciazenia [kg/dobe]. */
  electrolyzerKgPerDay: 9.0,
  /** Sabatier: maksymalny przerob CO2 [kg/dobe]. */
  sabatierKgCo2PerDay: 4.0,
  /** Energia na kilogram CO2 w reaktorze Sabatiera [J/kg]. */
  sabatierJPerKgCo2: 0.35 * KWH,
  /** Cieplo reakcji Sabatiera [J/kg CO2] (reakcja egzotermiczna, 165 kJ/mol). */
  sabatierHeatJPerKgCo2: 165_000 / M_CO2,
  /** ISRU: pozyskanie wody z regolitu [kg/dobe] przy 100 % obciazenia. */
  isruKgPerDay: 6.0,
  /** Energia ISRU na kilogram wody [J/kg]. */
  isruJPerKg: 2.6 * KWH,
  /** Kondensator pary wodnej: maksymalny strumien [kg/dobe]. */
  condenserKgPerDay: 45,
  condenserPowerW: 700,
  /** Stala czasowa samoczynnego wykraplania pary powyzej nasycenia [s]. */
  dewRelaxTau: 600,
  /** Docelowe cisnienie pary wodnej (komfort, ~45 % wilg. wzgl. w 21 C) [Pa]. */
  vaporSetpoint: 1100,
  /** Pojemnosc cieplna konstrukcji habitatu [J/K]. */
  structureHeatCapacity: 2.4e6,
  /** Moc swietlna lamp na jednostke mocy elektrycznej (PAR). */
  lampPhotosyntheticEff: 0.42,
  /** Maksymalne nateznie uzyteczne dla roslin [W/m^2]. */
  lampSaturationWPerM2: 320,
  /** Udzial jadalny biomasy. */
  edibleFraction: 0.45,
  /** Transpiracja roslin na kilogram przyrostu biomasy [kg wody]. */
  transpirationPerBiomass: 7.0,
  /** Stala Michaelisa dla CO2 w fotosyntezie [Pa]. */
  co2HalfSaturation: 45,
  /** Czas relaksacji burzy pylowej [s]. */
  stormTau: 2.4 * SOL_SECONDS,
  /** Tempo osadzania pylu przy czystej atmosferze [1/sol]. */
  dustBaseRate: 0.012,
  /** Dodatkowe osadzanie w czasie burzy [1/sol]. */
  dustStormRate: 0.35,
  /** Wspolczynnik wydajnosci pompy ciepla odprowadzajacej nadmiar energii. */
  coolerCOP: 3,
  /** Przewodnosc mikroszczelin na jednostke parametru nieszczelnosci [kg/(s*Pa)]. */
  leakConductance: 3e-11,
} as const;

export interface MarsParams {
  crew: number;
  habitatVolume: number;
  solarArea: number;
  batteryCapacityKwh: number;
  insulationUA: number;
  leakArea: number;
  scrubberDuty: number;
  electrolyzerDuty: number;
  isruDuty: number;
  sabatierOn: boolean;
  lampPowerKw: number;
  cropArea: number;
  heaterMaxKw: number;
  coolerMaxKw: number;
  targetTempC: number;
  recycleEfficiency: number;
  latitudeDeg: number;
  dustRateMult: number;
}

/** Pobranie parametru liczbowego z workiem parametrow. */
const num = (p: ParamBag, k: string, d: number): number => {
  const v = p[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
};
const bool = (p: ParamBag, k: string, d = false): boolean => {
  const v = p[k];
  return typeof v === 'boolean' ? v : d;
};

export function readParams(p: ParamBag): MarsParams {
  return {
    crew: Math.max(0, Math.round(num(p, 'crew', 4))),
    habitatVolume: Math.max(20, num(p, 'habitatVolume', 320)),
    solarArea: Math.max(0, num(p, 'solarArea', 220)),
    batteryCapacityKwh: Math.max(1, num(p, 'batteryCapacityKwh', 180)),
    insulationUA: Math.max(0, num(p, 'insulationUA', 420)),
    leakArea: Math.max(0, num(p, 'leakArea', 0.9)),
    scrubberDuty: clamp(num(p, 'scrubberDuty', 0.8), 0, 1),
    electrolyzerDuty: clamp(num(p, 'electrolyzerDuty', 0.45), 0, 1),
    isruDuty: clamp(num(p, 'isruDuty', 0.5), 0, 1),
    sabatierOn: bool(p, 'sabatierOn', true),
    lampPowerKw: Math.max(0, num(p, 'lampPowerKw', 6)),
    cropArea: Math.max(0, num(p, 'cropArea', 40)),
    heaterMaxKw: Math.max(0, num(p, 'heaterMaxKw', 12)),
    coolerMaxKw: Math.max(0, num(p, 'coolerMaxKw', 10)),
    targetTempC: num(p, 'targetTempC', 21),
    recycleEfficiency: clamp(num(p, 'recycleEfficiency', 0.88), 0, 1),
    latitudeDeg: clamp(num(p, 'latitudeDeg', 18), -75, 75),
    dustRateMult: Math.max(0, num(p, 'dustRateMult', 1)),
  };
}

/** Cisnienie czastkowe gazu [Pa] z rownania Clapeyrona. */
export function partialPressure(mass: number, molarMass: number, T: number, V: number): number {
  return (Math.max(0, mass) / molarMass) * R_GAS * T / Math.max(1e-6, V);
}

/**
 * Ciśnienie pary nasyconej nad woda [Pa] — wzor Magnusa-Tetensa.
 * Powyżej tej wartości para wykrapla się samoczynnie na przegrodach.
 *
 * Dokładność lepsza niż 1 % w zakresie około -40..+50 C, czyli w calym
 * zakresie temperatur, w jakim może pracowac habitat. Poza tym zakresem
 * (np. przy 100 C) wzor zawyza wynik o kilka procent — nie ma to jednak
 * znaczenia dla modelu, bo takie temperatury są odciete w `clampVector`.
 */
export function saturationVaporPressure(T: number): number {
  const tc = T - 273.15;
  return 610.94 * Math.exp((17.625 * tc) / (tc + 243.04));
}

/** Temperatura otoczenia na powierzchni Marsa — model dobowy [K]. */
export function ambientTemperature(t: number, latitudeDeg: number): number {
  const frac = (t % SOL_SECONDS) / SOL_SECONDS;
  const latFactor = Math.cos((latitudeDeg * Math.PI) / 180);
  const mean = 200 + 15 * latFactor;
  const amplitude = 38 * latFactor;
  return mean + amplitude * Math.sin(2 * Math.PI * (frac - 0.28));
}

/** Kosinus kata zenitalnego Slonca (0 w nocy). Deklinacja pominieta. */
export function solarCosZenith(t: number, latitudeDeg: number): number {
  const frac = (t % SOL_SECONDS) / SOL_SECONDS;
  const hourAngle = 2 * Math.PI * (frac - 0.5);
  const lat = (latitudeDeg * Math.PI) / 180;
  return Math.max(0, Math.cos(lat) * Math.cos(hourAngle));
}

export interface PowerBreakdown {
  solarW: number;
  requests: { id: string; label: string; requestW: number; grantedW: number }[];
  grantedTotalW: number;
  requestedTotalW: number;
  batteryFlowW: number;
  shedW: number;
  brownout: boolean;
}

/**
 * Rozdział mocy według priorytetow.
 * Kolejność odzwierciedla realne procedury: najpierw podtrzymanie życia,
 * na końcu produkcja i uprawy.
 */
export function allocatePower(
  requests: { id: string; label: string; requestW: number }[],
  solarW: number,
  batteryJ: number,
  batteryCapJ: number,
  maxPowerW: number,
  dt: number
): PowerBreakdown {
  const requestedTotalW = requests.reduce((a, r) => a + r.requestW, 0);
  const dischargeAvailableW = Math.min(maxPowerW, (batteryJ * RIG.dischargeEff) / Math.max(1e-6, dt));
  let budget = solarW + dischargeAvailableW;
  const out: PowerBreakdown['requests'] = [];
  for (const r of requests) {
    const granted = Math.max(0, Math.min(r.requestW, budget));
    budget -= granted;
    out.push({ ...r, grantedW: granted });
  }
  const grantedTotalW = out.reduce((a, r) => a + r.grantedW, 0);
  let batteryFlowW = solarW - grantedTotalW; // dodatni = ładowanie
  let shedW = 0;
  if (batteryFlowW > 0) {
    const chargeHeadroomW = Math.min(
      maxPowerW,
      ((batteryCapJ - batteryJ) / Math.max(1e-6, dt)) / RIG.chargeEff
    );
    if (batteryFlowW > chargeHeadroomW) {
      shedW = batteryFlowW - chargeHeadroomW;
      batteryFlowW = chargeHeadroomW;
    }
  }
  return {
    solarW,
    requests: out,
    grantedTotalW,
    requestedTotalW,
    batteryFlowW,
    shedW,
    brownout: grantedTotalW < requestedTotalW - 1e-6,
  };
}

/** Pelny opis procesow w danej chwili — wspolny dla pochodnej i obserwabli. */
export interface MarsProcesses {
  pO2: number;
  pCO2: number;
  pN2: number;
  pH2O: number;
  pTotal: number;
  airMass: number;
  ambientT: number;
  cosZenith: number;
  power: PowerBreakdown;
  scrubberKgPerS: number;
  electrolysisKgPerS: number;
  sabatierKgCo2PerS: number;
  isruKgPerS: number;
  condenseKgPerS: number;
  growthKgPerS: number;
  transpirationKgPerS: number;
  vaporCrewKgPerS: number;
  heaterW: number;
  coolerW: number;
  coolingHeatW: number;
  heatInW: number;
  heatOutW: number;
  leakKgPerS: number;
  o2CrewKgPerS: number;
  co2CrewKgPerS: number;
  waterCrewKgPerS: number;
  greyReturnKgPerS: number;
  lampElectricW: number;
  stress: number;
}

export function computeProcesses(
  t: number,
  y: Float64Array,
  p: MarsParams,
  flags: ParamBag,
  dt: number
): MarsProcesses {
  const V = p.habitatVolume;
  const T = Math.max(120, y[VAR_INDEX.T]);
  const mO2 = Math.max(0, y[VAR_INDEX.mO2]);
  const mCO2 = Math.max(0, y[VAR_INDEX.mCO2]);
  const mN2 = Math.max(0, y[VAR_INDEX.mN2]);
  const mH2Ov = Math.max(0, y[VAR_INDEX.mH2Ov]);
  const water = Math.max(0, y[VAR_INDEX.water]);
  const battery = Math.max(0, y[VAR_INDEX.battery]);
  const food = Math.max(0, y[VAR_INDEX.food]);
  const co2Store = Math.max(0, y[VAR_INDEX.co2Store]);
  const h2Store = Math.max(0, y[VAR_INDEX.h2Store]);
  const dust = clamp(y[VAR_INDEX.dust], 0, 1);
  const storm = clamp(y[VAR_INDEX.storm], 0, 1);
  const health = clamp(y[VAR_INDEX.health], 0, 1);

  const pO2 = partialPressure(mO2, M_O2, T, V);
  const pCO2 = partialPressure(mCO2, M_CO2, T, V);
  const pN2 = partialPressure(mN2, M_N2, T, V);
  const pH2O = partialPressure(mH2Ov, M_H2O, T, V);
  const pTotal = pO2 + pCO2 + pN2 + pH2O;
  const airMass = mO2 + mCO2 + mN2 + mH2Ov;

  const ambientT = ambientTemperature(t, p.latitudeDeg);

  // --- Energia ---
  // Błąd poznawczy "panele dają prąd zawsze": brak cyklu dobowego.
  const cosZenith = mc(flags, 'solar_always_on') ? 0.82 : solarCosZenith(t, p.latitudeDeg);
  const atmosphericTransmission = (1 - 0.92 * storm) * (1 - 0.75 * dust);
  const solarW =
    SOLAR_CONST_MARS * p.solarArea * RIG.panelEfficiency * cosZenith * Math.max(0, atmosphericTransmission);

  const batteryCapJ = p.batteryCapacityKwh * KWH;
  const maxBatteryPowerW = p.batteryCapacityKwh * RIG.batteryPowerPerKwh;

  // Regulator temperatury: proporcjonalny, dwukierunkowy.
  // Grzalka dogrzewa, pompa ciepła odprowadza nadmiar na radiator zewnetrzny.
  const targetK = p.targetTempC + 273.15;
  const heaterRequestW = clamp((targetK - T) * 900, 0, p.heaterMaxKw * 1000);
  const coolerRequestW = clamp(((T - targetK) * 900) / RIG.coolerCOP, 0, p.coolerMaxKw * 1000);

  const scrubberRequestW = p.scrubberDuty * RIG.scrubberPowerW;
  const electrolyzerRateMax = (p.electrolyzerDuty * RIG.electrolyzerKgPerDay) / DAY_SECONDS;
  const electrolyzerRequestW = electrolyzerRateMax * ELECTROLYSIS_J_PER_KG_H2O;
  const isruRateMax = (p.isruDuty * RIG.isruKgPerDay) / DAY_SECONDS;
  const isruRequestW = isruRateMax * RIG.isruJPerKg;
  const sabatierRateMax = p.sabatierOn ? RIG.sabatierKgCo2PerDay / DAY_SECONDS : 0;
  const sabatierRequestW = sabatierRateMax * RIG.sabatierJPerKgCo2;
  const lampRequestW = p.cropArea > 0 ? p.lampPowerKw * 1000 : 0;
  const condenserRequestW = pH2O > RIG.vaporSetpoint ? RIG.condenserPowerW : 0;

  const power = allocatePower(
    [
      { id: 'base', label: 'Systemy podstawowe', requestW: RIG.baseLoadW },
      { id: 'scrubber', label: 'Skruber CO2', requestW: scrubberRequestW },
      { id: 'heater', label: 'Ogrzewanie', requestW: heaterRequestW },
      { id: 'cooler', label: 'Chłodzenie / radiator', requestW: coolerRequestW },
      { id: 'condenser', label: 'Kondensator wilgoci', requestW: condenserRequestW },
      { id: 'electrolyzer', label: 'Elektrolizer', requestW: electrolyzerRequestW },
      { id: 'isru', label: 'ISRU — pozyskiwanie wody', requestW: isruRequestW },
      { id: 'sabatier', label: 'Reaktor Sabatiera', requestW: sabatierRequestW },
      { id: 'lamps', label: 'Oświetlenie upraw', requestW: lampRequestW },
    ],
    solarW,
    battery,
    batteryCapJ,
    maxBatteryPowerW,
    dt
  );
  const granted = (id: string) => power.requests.find((r) => r.id === id)?.grantedW ?? 0;
  const ratio = (id: string, req: number) => (req > 1e-9 ? granted(id) / req : 0);

  const heaterW = granted('heater');
  const coolerW = granted('cooler');
  const coolingHeatW = coolerW * RIG.coolerCOP;
  const lampElectricW = granted('lamps');

  // --- Chemia i masa ---
  // Skruber: wydajność proporcjonalna do ciśnienia cząstkowego CO2
  // (adsorpcja na aminach nasyca się przy niskim pCO2).
  const scrubberEffectiveness = pCO2 / (pCO2 + 150);
  let scrubberKgPerS =
    (RIG.scrubberKgPerDay / DAY_SECONDS) *
    p.scrubberDuty *
    ratio('scrubber', scrubberRequestW) *
    scrubberEffectiveness;
  if (mc(flags, 'scrubber_instant')) {
    // Błąd poznawczy: "skruber usuwa cały CO2 natychmiast" — brak limitu wydajności.
    scrubberKgPerS = p.scrubberDuty > 0 ? Math.max(0, mCO2) / Math.max(1e-6, dt) : 0;
  }
  scrubberKgPerS = Math.min(scrubberKgPerS, mCO2 / Math.max(1e-6, dt));

  const electrolysisKgPerS = Math.min(
    electrolyzerRateMax * ratio('electrolyzer', electrolyzerRequestW),
    water / Math.max(1e-6, dt)
  );

  const h2Needed = (4 * M_H2) / M_CO2; // kg H2 na kg CO2
  const sabatierKgCo2PerS = Math.min(
    sabatierRateMax * ratio('sabatier', sabatierRequestW),
    co2Store / Math.max(1e-6, dt),
    h2Store / h2Needed / Math.max(1e-6, dt)
  );

  const isruKgPerS = isruRateMax * ratio('isru', isruRequestW);

  // Osuszacz aktywny: sprowadza wilgotność do nastawy, w granicach swojej wydajności.
  const activeCondenseKgPerS =
    pH2O > RIG.vaporSetpoint && granted('condenser') > 0
      ? Math.min(
          RIG.condenserKgPerDay / DAY_SECONDS,
          (mH2Ov * (1 - RIG.vaporSetpoint / pH2O)) / Math.max(1e-6, dt)
        )
      : 0;
  // Wykraplanie samoczynne: para powyżej ciśnienia nasycenia skrapla się na scianach.
  const pSat = saturationVaporPressure(T);
  const dewKgPerS =
    pH2O > pSat ? (mH2Ov * (1 - pSat / pH2O)) / RIG.dewRelaxTau : 0;
  const condenseKgPerS = Math.min(
    activeCondenseKgPerS + dewKgPerS,
    mH2Ov / Math.max(1e-6, dt)
  );

  // --- Załoga ---
  const activity = 0.75 + 0.5 * health;
  const o2CrewKgPerS = (p.crew * CREW.o2PerDay * activity) / DAY_SECONDS;
  const co2CrewKgPerS = (p.crew * CREW.co2PerDay * activity) / DAY_SECONDS;
  // Woda pobrana ze zbiornika przez załogę dzieli się na pare wodna
  // (oddech, pot) i wodę szara, która wraca do obiegu z zadana sprawnoscia.
  const waterCrewKgPerS = (p.crew * CREW.waterPerDay) / DAY_SECONDS;
  const vaporCrewKgPerS = (p.crew * CREW.vaporPerDay) / DAY_SECONDS;
  const recycle = mc(flags, 'perfect_recycling') ? 1 : p.recycleEfficiency;
  const greyReturnKgPerS = Math.max(0, waterCrewKgPerS - vaporCrewKgPerS) * recycle;

  // --- Uprawy ---
  const usableLightW = Math.min(
    lampElectricW * RIG.lampPhotosyntheticEff,
    p.cropArea * RIG.lampSaturationWPerM2
  );
  const co2Factor = mc(flags, 'photosynthesis_unlimited')
    ? 1
    : pCO2 / (pCO2 + RIG.co2HalfSaturation);
  const waterFactor = mc(flags, 'photosynthesis_unlimited') ? 1 : water > 1 ? 1 : water;
  const tempFactor = clamp(1 - Math.abs(T - 295) / 25, 0, 1);
  const growthKgPerS =
    PHOTOSYNTHESIS.yieldPerJoule * usableLightW * co2Factor * waterFactor * tempFactor;
  const transpirationKgPerS = growthKgPerS * RIG.transpirationPerBiomass;

  // --- Nieszczelność ---
  // Przepływ przez mikroszczeline: proporcjonalny do różnicy ciśnień.
  const leakKgPerS = Math.max(
    0,
    p.leakArea * RIG.leakConductance * (pTotal - MARS_AMBIENT_PRESSURE)
  );

  // --- Ciepło ---
  const metabolicW = p.crew * CREW.heatW * activity;
  // Urządzenia (bez grzałki, chlodziarki i lamp — te liczone osobno).
  const equipmentW = Math.max(0, power.grantedTotalW - heaterW - coolerW - lampElectricW);
  const lampWasteW = lampElectricW * (1 - RIG.lampPhotosyntheticEff * 0.25);
  const sabatierHeatW = sabatierKgCo2PerS * RIG.sabatierHeatJPerKgCo2;
  const condenserHeatW = condenseKgPerS * LATENT_HEAT_WATER * 0.2;
  const heatInW = metabolicW + heaterW + equipmentW * 0.85 + lampWasteW + sabatierHeatW + condenserHeatW;
  const ua = mc(flags, 'no_heat_loss') ? 0 : p.insulationUA;
  const heatOutW =
    ua * (T - ambientT) + leakKgPerS * CP_AIR * Math.max(0, T - ambientT) + coolingHeatW;

  // --- Obciążenie fizjologiczne ---
  // Błąd poznawczy: "liczy się ilosc tlenu, a nie jego ciśnienie cząstkowe".
  // W modelu hipotezy wskaznik zależy od masy tlenu na osobe i jest całkowicie
  // niezależny od kubatury — dokładnie tak, jak zaklada uczeń. Stała 955
  // kalibruje go tak, by w warunkach nominalnych (320 m3, 4 osoby) dawal
  // te sama liczbę co rzeczywiste pO2.
  const o2Indicator = mc(flags, 'o2_mass_not_pressure')
    ? (mO2 / Math.max(1e-6, p.crew)) * 955
    : pO2;
  const hypoxia = Math.max(0, (SAFETY.pO2Min - o2Indicator) / SAFETY.pO2Min);
  const hyperoxia = Math.max(0, (o2Indicator - SAFETY.pO2Max) / SAFETY.pO2Max);
  const co2Stress = Math.max(0, (pCO2 - SAFETY.pCO2Warn) / SAFETY.pCO2Crit);
  const pressureStress = Math.max(0, (SAFETY.pTotalMin - pTotal) / SAFETY.pTotalMin);
  const coldStress = Math.max(0, (SAFETY.tempCritLow - T) / 20);
  const heatStress = Math.max(0, (T - SAFETY.tempCritHigh) / 20);
  const hunger = food <= 0 ? 0.4 : 0;
  const thirst = water <= 0 ? 0.9 : 0;
  const stress =
    hypoxia * 2.2 + hyperoxia * 0.8 + co2Stress * 1.6 + pressureStress * 1.4 + coldStress + heatStress + hunger + thirst;

  return {
    pO2,
    pCO2,
    pN2,
    pH2O,
    pTotal,
    airMass,
    ambientT,
    cosZenith,
    power,
    scrubberKgPerS,
    electrolysisKgPerS,
    sabatierKgCo2PerS,
    isruKgPerS,
    condenseKgPerS,
    growthKgPerS,
    transpirationKgPerS,
    vaporCrewKgPerS,
    heaterW,
    coolerW,
    coolingHeatW,
    heatInW,
    heatOutW,
    leakKgPerS,
    o2CrewKgPerS,
    co2CrewKgPerS,
    waterCrewKgPerS,
    greyReturnKgPerS,
    lampElectricW,
    stress,
  };
}

/** Pochodna wektora stanu. */
export function derivative(
  t: number,
  y: Float64Array,
  p: MarsParams,
  flags: ParamBag,
  dt: number
): Float64Array {
  const d = new Float64Array(VAR_KEYS.length);
  const pr = computeProcesses(t, y, p, flags, dt);
  const mO2 = Math.max(0, y[VAR_INDEX.mO2]);
  const mCO2 = Math.max(0, y[VAR_INDEX.mCO2]);
  const mN2 = Math.max(0, y[VAR_INDEX.mN2]);
  const mH2Ov = Math.max(0, y[VAR_INDEX.mH2Ov]);
  const food = Math.max(0, y[VAR_INDEX.food]);
  const airMass = Math.max(1e-6, pr.airMass);

  // Nieszczelność wynosi gazy proporcjonalnie do ich udziału masowego.
  const leakO2 = pr.leakKgPerS * (mO2 / airMass);
  const leakCO2 = pr.leakKgPerS * (mCO2 / airMass);
  const leakN2 = pr.leakKgPerS * (mN2 / airMass);
  const leakH2O = pr.leakKgPerS * (mH2Ov / airMass);

  // Elektroliza: 2 H2O -> 2 H2 + O2
  const o2FromElectrolysis = pr.electrolysisKgPerS * (M_O2 / (2 * M_H2O));
  const h2FromElectrolysis = pr.electrolysisKgPerS * ((2 * M_H2) / (2 * M_H2O));

  // Sabatier: CO2 + 4 H2 -> CH4 + 2 H2O
  const ch4FromSabatier = pr.sabatierKgCo2PerS * (M_CH4 / M_CO2);
  const h2ToSabatier = pr.sabatierKgCo2PerS * ((4 * M_H2) / M_CO2);
  const waterFromSabatier = pr.sabatierKgCo2PerS * ((2 * M_H2O) / M_CO2);

  // Fotosynteza
  const co2ToPlants = pr.growthKgPerS * PHOTOSYNTHESIS.co2PerBiomass;
  const o2FromPlants = pr.growthKgPerS * PHOTOSYNTHESIS.o2PerBiomass;
  const waterToPlants = pr.growthKgPerS * PHOTOSYNTHESIS.waterPerBiomass;
  const transpiration = pr.transpirationKgPerS;
  const vaporCrew = pr.vaporCrewKgPerS;

  // Tlen
  d[VAR_INDEX.mO2] = o2FromElectrolysis + o2FromPlants - pr.o2CrewKgPerS - leakO2;
  // Dwutlenek węgla
  d[VAR_INDEX.mCO2] = pr.co2CrewKgPerS - pr.scrubberKgPerS - co2ToPlants - leakCO2;
  // Azot — tylko straty
  d[VAR_INDEX.mN2] = -leakN2;
  // Para wodna
  d[VAR_INDEX.mH2Ov] = vaporCrew + transpiration - pr.condenseKgPerS - leakH2O;

  // Temperatura
  const thermalMass = airMass * CP_AIR + RIG.structureHeatCapacity;
  d[VAR_INDEX.T] = (pr.heatInW - pr.heatOutW) / thermalMass;

  // Woda ciekla — obieg zamknięty z jawnym bilansem każdego strumienia.
  // Wejścia: ISRU, kondensacja pary, woda z reakcji Sabatiera, odzysk wody szarej.
  // Wyjścia: elektroliza, pobór załogi, podlewanie i transpiracja upraw.
  // Skroplona para także przechodzi przez uzdatnianie — odzysk nie jest pełny.
  const recycle = mc(flags, 'perfect_recycling') ? 1 : p.recycleEfficiency;
  const condensateRecovered = pr.condenseKgPerS * recycle;
  d[VAR_INDEX.water] =
    pr.isruKgPerS +
    condensateRecovered +
    waterFromSabatier +
    pr.greyReturnKgPerS -
    pr.electrolysisKgPerS -
    waterToPlants -
    transpiration -
    pr.waterCrewKgPerS;
  // Strata bezpowrotna: nieodzyskana woda szara, odrzut z uzdatniania kondensatu
  // oraz para uciekajaca przez nieszczelności.
  d[VAR_INDEX.waterLost] =
    Math.max(0, pr.waterCrewKgPerS - pr.vaporCrewKgPerS - pr.greyReturnKgPerS) +
    pr.condenseKgPerS * (1 - recycle) +
    leakH2O;

  // Akumulator
  const flow = pr.power.batteryFlowW;
  d[VAR_INDEX.battery] = flow > 0 ? flow * RIG.chargeEff : flow / RIG.dischargeEff;
  d[VAR_INDEX.eSolar] = pr.power.solarW;
  d[VAR_INDEX.eUsed] = pr.power.grantedTotalW;
  d[VAR_INDEX.eShed] = pr.power.shedW;

  // Magazyny procesowe
  d[VAR_INDEX.co2Store] = pr.scrubberKgPerS - pr.sabatierKgCo2PerS;
  d[VAR_INDEX.h2Store] = h2FromElectrolysis - h2ToSabatier;
  d[VAR_INDEX.ch4Store] = ch4FromSabatier;
  d[VAR_INDEX.o2Reserve] = 0;

  // Uprawy i żywność
  d[VAR_INDEX.biomass] = pr.growthKgPerS;
  const foodConsumed = Math.min((p.crew * CREW.foodPerDay) / DAY_SECONDS, food > 0 ? Infinity : 0);
  d[VAR_INDEX.food] = -(food > 0 ? foodConsumed : 0);

  // Pył i burza
  const stormVal = clamp(y[VAR_INDEX.storm], 0, 1);
  d[VAR_INDEX.dust] =
    ((RIG.dustBaseRate + RIG.dustStormRate * stormVal) * p.dustRateMult) / SOL_SECONDS;
  d[VAR_INDEX.storm] = -stormVal / RIG.stormTau;

  // Stan załogi
  const health = clamp(y[VAR_INDEX.health], 0, 1);
  const recovery = pr.stress < 0.02 ? (1 - health) / (0.6 * DAY_SECONDS) : 0;
  d[VAR_INDEX.health] = recovery - (pr.stress * health) / (0.35 * DAY_SECONDS);

  // Przyrost biomasy nie uwzglednia zbioru — zbiór jest akcja dyskretna.
  for (let i = 0; i < d.length; i++) d[i] = finite(d[i], 0);
  return d;
}

export function stateToVector(s: SimState): Float64Array {
  const y = new Float64Array(VAR_KEYS.length);
  for (let i = 0; i < VAR_KEYS.length; i++) y[i] = s.vars[VAR_KEYS[i]] ?? 0;
  return y;
}

export function vectorToState(y: Float64Array, t: number, step: number, modes: Record<string, number>): SimState {
  const vars: Record<string, number> = {};
  for (let i = 0; i < VAR_KEYS.length; i++) vars[VAR_KEYS[i]] = y[i];
  return { t, step, vars, modes };
}

/** Ograniczenia fizyczne — zadna masa ani energia nie moze byc ujemna. */
export function clampVector(y: Float64Array, p: MarsParams): void {
  const nonNegative: MarsVar[] = [
    'mO2',
    'mCO2',
    'mN2',
    'mH2Ov',
    'water',
    'battery',
    'biomass',
    'food',
    'co2Store',
    'h2Store',
    'ch4Store',
    'o2Reserve',
    'eSolar',
    'eUsed',
    'eShed',
    'waterLost',
  ];
  for (const k of nonNegative) {
    const i = VAR_INDEX[k];
    if (y[i] < 0) y[i] = 0;
  }
  y[VAR_INDEX.battery] = Math.min(y[VAR_INDEX.battery], p.batteryCapacityKwh * KWH);
  y[VAR_INDEX.dust] = clamp(y[VAR_INDEX.dust], 0, 1);
  y[VAR_INDEX.storm] = clamp(y[VAR_INDEX.storm], 0, 1);
  y[VAR_INDEX.health] = clamp(y[VAR_INDEX.health], 0, 1);
  y[VAR_INDEX.T] = clamp(y[VAR_INDEX.T], 120, 400);
}

export function integrate(s: SimState, params: ParamBag, dt: number): SimState {
  const p = readParams(params);
  const y0 = stateToVector(s);
  const f = (t: number, y: Float64Array) => derivative(t, y, p, params, dt);
  const y1 = rk4(s.t, y0, dt, f);
  clampVector(y1, p);
  return vectorToState(y1, s.t + dt, s.step + 1, { ...s.modes });
}

/** Obserwable — wielkosci prezentowane i cytowane przez AI. */
export function observe(s: SimState, params: ParamBag): Observables {
  const p = readParams(params);
  const y = stateToVector(s);
  const pr = computeProcesses(s.t, y, p, params, 1);
  const T = y[VAR_INDEX.T];
  const water = y[VAR_INDEX.water];
  const food = y[VAR_INDEX.food];
  const battery = y[VAR_INDEX.battery];
  const capJ = p.batteryCapacityKwh * KWH;

  const o2NetKgPerS =
    pr.electrolysisKgPerS * (M_O2 / (2 * M_H2O)) +
    pr.growthKgPerS * PHOTOSYNTHESIS.o2PerBiomass -
    pr.o2CrewKgPerS -
    pr.leakKgPerS * (y[VAR_INDEX.mO2] / Math.max(1e-6, pr.airMass));

  // Autonomia: ile dni do przekroczenia progu przy obecnym tempie zmian.
  const o2Days =
    o2NetKgPerS < -1e-12
      ? ((y[VAR_INDEX.mO2] - (SAFETY.pO2Min * p.habitatVolume * M_O2) / (R_GAS * T)) /
          -o2NetKgPerS) /
        DAY_SECONDS
      : 999;
  const recycleEff = mc(params, 'perfect_recycling') ? 1 : p.recycleEfficiency;
  const waterNet =
    pr.isruKgPerS +
    pr.condenseKgPerS * recycleEff +
    pr.sabatierKgCo2PerS * ((2 * M_H2O) / M_CO2) +
    pr.greyReturnKgPerS -
    pr.electrolysisKgPerS -
    pr.growthKgPerS * PHOTOSYNTHESIS.waterPerBiomass -
    pr.transpirationKgPerS -
    pr.waterCrewKgPerS;
  const waterDays = waterNet < -1e-12 ? water / -waterNet / DAY_SECONDS : 999;
  const foodRate = (p.crew * CREW.foodPerDay) / DAY_SECONDS;
  const foodDays = foodRate > 0 ? food / foodRate / DAY_SECONDS : 999;

  const nightLoadW = RIG.baseLoadW + p.scrubberDuty * RIG.scrubberPowerW;
  const batteryHours = nightLoadW > 0 ? battery / nightLoadW / 3600 : 999;

  return {
    sol: s.t / SOL_SECONDS,
    pO2: pr.pO2 / 1000,
    pCO2: pr.pCO2,
    pN2: pr.pN2 / 1000,
    pH2O: pr.pH2O,
    pTotal: pr.pTotal / 1000,
    tempC: T - 273.15,
    ambientC: pr.ambientT - 273.15,
    batterySoC: (battery / capJ) * 100,
    batteryHours: Math.min(999, batteryHours),
    solarKw: pr.power.solarW / 1000,
    loadKw: pr.power.grantedTotalW / 1000,
    demandKw: pr.power.requestedTotalW / 1000,
    powerBalanceKw: pr.power.batteryFlowW / 1000,
    shedKw: pr.power.shedW / 1000,
    brownout: pr.power.brownout ? 1 : 0,
    water,
    waterDays: Math.min(999, waterDays),
    food,
    foodDays: Math.min(999, foodDays),
    biomass: y[VAR_INDEX.biomass],
    growthKgPerSol: pr.growthKgPerS * SOL_SECONDS,
    o2Days: Math.min(999, Math.max(0, o2Days)),
    o2NetKgPerSol: o2NetKgPerS * SOL_SECONDS,
    crewHealth: y[VAR_INDEX.health] * 100,
    stress: pr.stress,
    dust: y[VAR_INDEX.dust] * 100,
    storm: y[VAR_INDEX.storm] * 100,
    co2Store: y[VAR_INDEX.co2Store],
    h2Store: y[VAR_INDEX.h2Store],
    ch4Store: y[VAR_INDEX.ch4Store],
    o2Reserve: y[VAR_INDEX.o2Reserve],
    airMass: pr.airMass,
    heaterKw: pr.heaterW / 1000,
    coolerKw: pr.coolerW / 1000,
    heatLossKw: pr.heatOutW / 1000,
    waterNetKgPerSol: waterNet * SOL_SECONDS,
    leakKgPerSol: pr.leakKgPerS * SOL_SECONDS,
    energySolarKwh: y[VAR_INDEX.eSolar] / KWH,
    energyUsedKwh: y[VAR_INDEX.eUsed] / KWH,
    energyShedKwh: y[VAR_INDEX.eShed] / KWH,
    waterLost: y[VAR_INDEX.waterLost],
    sunUp: pr.cosZenith > 0.01 ? 1 : 0,
  };
}
