/** Stale fizyczne i jednostki uzywane przez modele PARADOX (uklad SI). */

/** Uniwersalna stala gazowa [J/(mol*K)]. */
export const R_GAS = 8.314462618;

/** Masy molowe [kg/mol]. */
export const M_O2 = 0.0319988;
export const M_CO2 = 0.0440095;
export const M_N2 = 0.0280134;
export const M_H2O = 0.01801528;
export const M_H2 = 0.00201588;
export const M_CH4 = 0.01604;

/** Cieplo wlasciwe powietrza przy stalym cisnieniu [J/(kg*K)]. */
export const CP_AIR = 1005;
/** Cieplo wlasciwe wody cieklej [J/(kg*K)]. */
export const CP_WATER = 4186;

/** Dlugosc marsjanskiej doby (sol) [s]. */
export const SOL_SECONDS = 88775;
/** Doba ziemska [s]. */
export const DAY_SECONDS = 86400;

/** Srednie natezenie promieniowania slonecznego na orbicie Marsa [W/m^2]. */
export const SOLAR_CONST_MARS = 589;

/** Cisnienie atmosferyczne na powierzchni Marsa [Pa]. */
export const MARS_AMBIENT_PRESSURE = 610;

/** Entalpia reakcji / zapotrzebowanie energetyczne procesow [J/kg produktu]. */
/** Elektroliza wody: ~4.8 kWh/kg H2O przy sprawności technicznej ~70%. */
export const ELECTROLYSIS_J_PER_KG_H2O = 4.8 * 3.6e6;
/** Ciepło utajone parowania wody [J/kg]. */
export const LATENT_HEAT_WATER = 2.26e6;

/** Przelicznik kWh -> J. */
export const KWH = 3.6e6;

export const KPA = 1000;

/** Progi bezpieczenstwa atmosfery habitatu (NASA-STD-3001, wartosci robocze). */
export const SAFETY = {
  /** Minimalne cisnienie parcjalne tlenu [Pa]. */
  pO2Min: 16_000,
  /** Maksymalne cisnienie parcjalne tlenu (ryzyko pozaru) [Pa]. */
  pO2Max: 30_000,
  /** Granica uposledzenia funkcji poznawczych [Pa]. */
  pCO2Warn: 700,
  /** Granica zagrozenia zycia [Pa]. */
  pCO2Crit: 1_300,
  /** Minimalne cisnienie calkowite [Pa]. */
  pTotalMin: 52_000,
  /** Maksymalne cisnienie calkowite [Pa]. */
  pTotalMax: 103_000,
  /** Komfort cieplny [K]. */
  tempMin: 291.15,
  tempMax: 299.15,
  /** Granica hipotermii / hipertermii [K]. */
  tempCritLow: 283.15,
  tempCritHigh: 306.15,
} as const;

/** Metabolizm jednego czlonka zalogi (srednia dobowa, NASA BVAD). */
export const CREW = {
  /** Zuzycie tlenu [kg/dobe]. */
  o2PerDay: 0.84,
  /** Produkcja CO2 [kg/dobe]. */
  co2PerDay: 1.0,
  /** Woda pitna + higiena [kg/dobe]. */
  waterPerDay: 3.6,
  /** Zywnosc (sucha masa) [kg/dobe]. */
  foodPerDay: 0.62,
  /** Cieplo metaboliczne [W]. */
  heatW: 117,
  /** Produkcja pary wodnej (oddech + pot) [kg/dobe]. */
  vaporPerDay: 2.3,
} as const;

/**
 * Stechiometria fotosyntezy: 6 CO2 + 6 H2O -> C6H12O6 + 6 O2.
 * Na 1 kg suchej biomasy przypada ~1.47 kg CO2 i ~1.07 kg O2.
 */
export const PHOTOSYNTHESIS = {
  co2PerBiomass: 1.47,
  o2PerBiomass: 1.07,
  waterPerBiomass: 0.6,
  /** Sprawnosc konwersji energii swietlnej na biomase [kg/J]. */
  yieldPerJoule: 1.1e-8,
} as const;
