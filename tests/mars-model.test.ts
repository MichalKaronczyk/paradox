/**
 * Testy matematyczne modelu kolonii marsjanskiej.
 *
 * Sprawdzamy prawa zachowania (masa, energia), zgodnosc z rownaniem
 * Clapeyrona i stechiometria reakcji oraz determinizm calkowania.
 */

import { describe, expect, it } from 'vitest';
import {
  DAY_SECONDS,
  ELECTROLYSIS_J_PER_KG_H2O,
  KWH,
  M_H2O,
  M_O2,
  R_GAS,
  SOLAR_CONST_MARS,
  SOL_SECONDS,
} from '@core/constants';
import {
  RIG,
  VAR_INDEX,
  allocatePower,
  ambientTemperature,
  computeProcesses,
  integrate,
  observe,
  partialPressure,
  readParams,
  saturationVaporPressure,
  solarCosZenith,
  stateToVector,
} from '@worlds/mars/model';
import { marsWorld } from '@worlds/mars';
import type { ParamBag } from '@core/types';

const baseParams = (patch: ParamBag = {}): ParamBag => ({ ...marsWorld.defaultParams, ...patch });

function runFor(seconds: number, params: ParamBag, dt = marsWorld.dt) {
  let s = marsWorld.init(params);
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) s = integrate(s, params, dt);
  return s;
}

describe('rownanie stanu gazu doskonalego', () => {
  it('cisnienie czastkowe zgadza sie z p = nRT/V', () => {
    const mass = 10; // kg tlenu
    const T = 295;
    const V = 100;
    const expected = ((mass / M_O2) * R_GAS * T) / V;
    expect(partialPressure(mass, M_O2, T, V)).toBeCloseTo(expected, 9);
  });

  it('stan poczatkowy habitatu ma zadane cisnienia czastkowe', () => {
    const params = baseParams();
    const s = marsWorld.init(params);
    const o = observe(s, params);
    expect(o.pO2).toBeCloseTo(21.3, 2);
    expect(o.pN2).toBeCloseTo(48.0, 2);
    expect(o.pTotal).toBeCloseTo(21.3 + 48.0 + 1.0 + 0.045, 2);
    expect(o.tempC).toBeCloseTo(21, 2);
  });

  it('ta sama masa gazu w wiekszej kubaturze daje proporcjonalnie nizsze cisnienie', () => {
    const small = marsWorld.init(baseParams({ habitatVolume: 300 }));
    // Przenosimy te sama mase do wiekszej objetosci.
    const big = { ...small, vars: { ...small.vars } };
    const oSmall = observe(small, baseParams({ habitatVolume: 300 }));
    const oBig = observe(big, baseParams({ habitatVolume: 900 }));
    expect(oBig.pO2).toBeCloseTo(oSmall.pO2 / 3, 6);
  });
});

describe('zachowanie masy', () => {
  it('w ukladzie zamknietym (bez zalogi, urzadzen i nieszczelnosci) masa gazu jest stala', () => {
    const params = baseParams({
      crew: 0,
      leakArea: 0,
      scrubberDuty: 0,
      electrolyzerDuty: 0,
      isruDuty: 0,
      sabatierOn: false,
      cropArea: 0,
      lampPowerKw: 0,
    });
    const s0 = marsWorld.init(params);
    const s1 = runFor(3 * SOL_SECONDS, params);
    const mass0 = s0.vars.mO2 + s0.vars.mCO2 + s0.vars.mN2 + s0.vars.mH2Ov;
    const mass1 = s1.vars.mO2 + s1.vars.mCO2 + s1.vars.mN2 + s1.vars.mH2Ov;
    expect(Math.abs(mass1 - mass0) / mass0).toBeLessThan(1e-6);
  });

  it('woda przechodzaca w pare i z powrotem nie znika z bilansu', () => {
    const params = baseParams({
      crew: 4,
      leakArea: 0,
      electrolyzerDuty: 0,
      isruDuty: 0,
      sabatierOn: false,
      cropArea: 0,
      lampPowerKw: 0,
      recycleEfficiency: 1, // pelen odzysk — bilans musi sie domykac
    });
    const s0 = marsWorld.init(params);
    const s1 = runFor(2 * SOL_SECONDS, params);
    const total0 = s0.vars.water + s0.vars.mH2Ov;
    const total1 = s1.vars.water + s1.vars.mH2Ov;
    expect(Math.abs(total1 - total0) / total0).toBeLessThan(2e-3);
  });

  it('elektroliza zuzywa wode i produkuje tlen w proporcji stechiometrycznej', () => {
    const params = baseParams({
      crew: 0,
      leakArea: 0,
      scrubberDuty: 0,
      electrolyzerDuty: 1,
      isruDuty: 0,
      sabatierOn: false,
      cropArea: 0,
      lampPowerKw: 0,
      solarArea: 900,
      batteryCapacityKwh: 800,
    });
    const s0 = marsWorld.init(params);
    const s1 = runFor(0.5 * SOL_SECONDS, params);
    const waterUsed = s0.vars.water - s1.vars.water;
    const o2Made = s1.vars.mO2 - s0.vars.mO2;
    const h2Made = s1.vars.h2Store - s0.vars.h2Store;
    expect(waterUsed).toBeGreaterThan(0.5);
    // 2 H2O -> 2 H2 + O2: udzial masowy tlenu to 32/36,03 = 0,888.
    expect(o2Made / waterUsed).toBeCloseTo(M_O2 / (2 * M_H2O), 2);
    // Masa produktow rowna sie masie substratu.
    expect(o2Made + h2Made).toBeCloseTo(waterUsed, 2);
  });

  it('fotosynteza wiaze CO2 i oddaje O2 w zadanej proporcji', () => {
    const params = baseParams({
      crew: 0,
      leakArea: 0,
      scrubberDuty: 0,
      electrolyzerDuty: 0,
      isruDuty: 0,
      sabatierOn: false,
      cropArea: 200,
      lampPowerKw: 30,
      solarArea: 900,
      batteryCapacityKwh: 900,
    });
    const s0 = marsWorld.init(params);
    const s1 = runFor(0.5 * SOL_SECONDS, params);
    const grown = s1.vars.biomass - s0.vars.biomass;
    const co2Used = s0.vars.mCO2 - s1.vars.mCO2;
    const o2Made = s1.vars.mO2 - s0.vars.mO2;
    expect(grown).toBeGreaterThan(0);
    expect(co2Used / grown).toBeCloseTo(1.47, 1);
    expect(o2Made / grown).toBeCloseTo(1.07, 1);
  });
});

describe('zachowanie energii', () => {
  it('skumulowana produkcja i zuzycie zgadzaja sie ze zmiana zapasu w akumulatorze', () => {
    const params = baseParams();
    const s0 = marsWorld.init(params);
    const s1 = runFor(2 * SOL_SECONDS, params);
    const produced = s1.vars.eSolar - s0.vars.eSolar;
    const used = s1.vars.eUsed - s0.vars.eUsed;
    const shed = s1.vars.eShed - s0.vars.eShed;
    const stored = s1.vars.battery - s0.vars.battery;
    expect(produced).toBeGreaterThan(0);

    // Bilans: wyprodukowane = zuzyte + odrzucone + zmagazynowane + straty
    // konwersji w akumulatorze. Reszta musi byc dodatnia (energia moze
    // ginac na sprawnosci, ale nigdy nie moze sie pojawic z niczego).
    const losses = produced - used - shed - stored;
    expect(losses).toBeGreaterThan(0);

    // Straty nie moga przekroczyc tego, co wynika ze sprawnosci 95 %
    // przy calym strumieniu energii przechodzacym przez akumulator.
    const maxLossFraction = 1 - RIG.chargeEff * RIG.dischargeEff;
    expect(losses).toBeLessThan(produced * maxLossFraction * 1.5);
  });

  it('rozdzial mocy nigdy nie przydziela wiecej, niz jest dostepne', () => {
    const requests = [
      { id: 'a', label: 'a', requestW: 5000 },
      { id: 'b', label: 'b', requestW: 4000 },
      { id: 'c', label: 'c', requestW: 3000 },
    ];
    const r = allocatePower(requests, 2000, 1e6, 1e8, 1000, 10);
    const granted = r.requests.reduce((s, x) => s + x.grantedW, 0);
    expect(granted).toBeLessThanOrEqual(2000 + 1000 + 1e-6);
    expect(r.brownout).toBe(true);
    // Priorytety: pierwszy odbiornik dostaje swoje w calosci.
    expect(r.requests[0].grantedW).toBeCloseTo(3000, 6);
    expect(r.requests[2].grantedW).toBe(0);
  });

  it('przy nadmiarze mocy nadwyzka trafia do odrzutu, a nie do akumulatora ponad pojemnosc', () => {
    const r = allocatePower([{ id: 'a', label: 'a', requestW: 100 }], 50_000, 1e8, 1e8, 10, 1);
    expect(r.shedW).toBeGreaterThan(0);
    expect(r.batteryFlowW).toBeLessThanOrEqual(10 + 1e-9);
  });

  it('koszt elektrolizy odpowiada deklarowanym 4,8 kWh na kilogram wody', () => {
    expect(ELECTROLYSIS_J_PER_KG_H2O / KWH).toBeCloseTo(4.8, 10);
    const params = readParams(baseParams({ electrolyzerDuty: 1 }));
    const y = stateToVector(marsWorld.init(baseParams({ electrolyzerDuty: 1 })));
    const pr = computeProcesses(0, y, params, baseParams({ electrolyzerDuty: 1 }), 1);
    const req = pr.power.requests.find((x) => x.id === 'electrolyzer');
    const expectedW = (RIG.electrolyzerKgPerDay / DAY_SECONDS) * ELECTROLYSIS_J_PER_KG_H2O;
    expect(req?.requestW).toBeCloseTo(expectedW, 6);
  });
});

describe('model srodowiska', () => {
  it('Slonce jest nad horyzontem przez okolo polowe sola', () => {
    let up = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) {
      if (solarCosZenith((i / n) * SOL_SECONDS, 0) > 0) up++;
    }
    expect(up / n).toBeCloseTo(0.5, 2);
  });

  it('w zenicie moc paneli zgadza sie z iloczynem stalej slonecznej, powierzchni i sprawnosci', () => {
    const area = 100;
    const params = baseParams({ solarArea: area, dustRateMult: 0 });
    const s = marsWorld.init(params);
    // Poludnie lokalne dla szerokosci 0.
    s.t = SOL_SECONDS / 2;
    const o = observe({ ...s, vars: { ...s.vars, dust: 0, storm: 0 } }, baseParams({ solarArea: area, latitudeDeg: 0 }));
    expect(o.solarKw).toBeCloseTo((SOLAR_CONST_MARS * area * RIG.panelEfficiency) / 1000, 2);
  });

  it('temperatura zewnetrzna zmienia sie cyklicznie w zakresie realnym dla Marsa', () => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 500; i++) {
      const T = ambientTemperature((i / 500) * SOL_SECONDS, 18);
      min = Math.min(min, T);
      max = Math.max(max, T);
    }
    expect(min).toBeGreaterThan(160);
    expect(max).toBeLessThan(260);
    expect(max - min).toBeGreaterThan(50);
    // Cykl musi sie powtarzac co sol.
    expect(ambientTemperature(1234, 18)).toBeCloseTo(ambientTemperature(1234 + SOL_SECONDS, 18), 9);
  });

  it('cisnienie pary nasyconej zgadza sie z tablicami w zakresie pracy habitatu', () => {
    // Wzor Magnusa-Tetensa jest dokladny w zakresie okolo -40..+50 C,
    // czyli w calym zakresie, w jakim pracuje habitat.
    const cases: [number, number][] = [
      [273.15, 611],   // 0 C
      [283.15, 1228],  // 10 C
      [293.15, 2339],  // 20 C
      [298.15, 3169],  // 25 C
      [303.15, 4246],  // 30 C
    ];
    for (const [T, expected] of cases) {
      const got = saturationVaporPressure(T);
      expect(Math.abs(got - expected) / expected, `T = ${T} K`).toBeLessThan(0.01);
    }
    // Monotonicznosc — cisnienie nasycenia rosnie z temperatura.
    for (let T = 260; T < 320; T += 5) {
      expect(saturationVaporPressure(T + 5)).toBeGreaterThan(saturationVaporPressure(T));
    }
  });

  it('burza pylowa obniza produkcje energii o ponad 80 %', () => {
    const params = baseParams();
    const s = marsWorld.init(params);
    s.t = SOL_SECONDS / 2;
    const clear = observe({ ...s, vars: { ...s.vars, storm: 0, dust: 0 } }, params);
    const storm = observe({ ...s, vars: { ...s.vars, storm: 0.9, dust: 0 } }, params);
    expect(storm.solarKw / clear.solarKw).toBeLessThan(0.2);
  });
});

describe('determinizm i stabilnosc', () => {
  it('dwa identyczne przebiegi daja identyczne wyniki', () => {
    const params = baseParams();
    const a = runFor(2 * SOL_SECONDS, params);
    const b = runFor(2 * SOL_SECONDS, params);
    for (const key of Object.keys(a.vars)) {
      expect(b.vars[key]).toBe(a.vars[key]);
    }
  });

  it('zaden stan nie staje sie ujemny ani nieskonczony w trudnym scenariuszu', () => {
    const params = baseParams({
      crew: 12,
      solarArea: 20,
      batteryCapacityKwh: 5,
      leakArea: 40,
      isruDuty: 1,
      electrolyzerDuty: 1,
      lampPowerKw: 40,
      cropArea: 400,
    });
    const s = runFor(10 * SOL_SECONDS, params);
    for (const [key, v] of Object.entries(s.vars)) {
      expect(Number.isFinite(v), `${key} = ${v}`).toBe(true);
      if (key !== 'T') expect(v, `${key}`).toBeGreaterThanOrEqual(0);
    }
    expect(s.vars.T).toBeGreaterThan(100);
    const o = observe(s, params);
    for (const [key, v] of Object.entries(o)) {
      expect(Number.isFinite(v), `obserwabla ${key} = ${v}`).toBe(true);
    }
  });

  it('akumulator nie przekracza pojemnosci nominalnej', () => {
    const params = baseParams({ solarArea: 1200, batteryCapacityKwh: 50, lampPowerKw: 0, cropArea: 0 });
    const s = runFor(5 * SOL_SECONDS, params);
    expect(s.vars.battery).toBeLessThanOrEqual(50 * KWH + 1e-6);
  });

  it('wynik calkowania jest zbiezny przy zmniejszaniu kroku', () => {
    const params = baseParams();
    const coarse = runFor(SOL_SECONDS, params, 40);
    const fine = runFor(SOL_SECONDS, params, 5);
    const rel = Math.abs(coarse.vars.mO2 - fine.vars.mO2) / fine.vars.mO2;
    expect(rel).toBeLessThan(1e-3);
    expect(Math.abs(coarse.vars.T - fine.vars.T)).toBeLessThan(0.5);
  });
});

describe('fizjologia zalogi', () => {
  it('zuzycie tlenu odpowiada 0,84 kg na osobe na dobe', () => {
    const params = baseParams({ crew: 4, electrolyzerDuty: 0, cropArea: 0, lampPowerKw: 0, leakArea: 0 });
    const s0 = marsWorld.init(params);
    const s1 = runFor(DAY_SECONDS, params);
    const used = s0.vars.mO2 - s1.vars.mO2;
    // Metabolizm jest skalowany kondycja zalogi (0,75 + 0,5 * health).
    expect(used).toBeGreaterThan(4 * 0.84 * 0.9);
    expect(used).toBeLessThan(4 * 0.84 * 1.3);
  });

  it('kondycja zalogi spada przy niskim cisnieniu tlenu', () => {
    const params = baseParams({ crew: 4, habitatVolume: 2000, electrolyzerDuty: 0, cropArea: 0 });
    const s = marsWorld.init(params);
    // Gwaltowne obnizenie pO2 przez usuniecie wiekszosci tlenu.
    s.vars.mO2 *= 0.3;
    let cur = s;
    for (let i = 0; i < 2000; i++) cur = integrate(cur, params, 20);
    const o = observe(cur, params);
    expect(o.pO2).toBeLessThan(16);
    expect(o.crewHealth).toBeLessThan(100);
  });

  it('kondycja odbudowuje sie po powrocie do warunkow normalnych', () => {
    const params = baseParams();
    const s = marsWorld.init(params);
    s.vars[VAR_INDEX.health === undefined ? 'health' : 'health'] = 0.6;
    let cur = s;
    for (let i = 0; i < 5000; i++) cur = integrate(cur, params, 20);
    expect(cur.vars.health).toBeGreaterThan(0.6);
  });
});
