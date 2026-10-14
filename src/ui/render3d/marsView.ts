/**
 * Wizualizacja kolonii marsjanskiej.
 *
 * Scena jest w calosci sterowana obserwablami silnika:
 *  - polozenie Slonca wynika z kata zenitalnego liczonego w modelu,
 *  - zabarwienie mgly i tlumienie swiatla odpowiada intensywnosci burzy,
 *  - jasnosc paneli maleje z poziomem zapylenia,
 *  - przezroczystosc kopuly i kolor wnetrza oddaja cisnienie czastkowe tlenu,
 *  - slupki wskaznikowe pokazuja naladowanie akumulatora, zapas wody i biomase.
 *
 * Styl: niskopoligonowy, matowy, bez tekstur. Jeden akcent kolorystyczny.
 */

import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { SOL_SECONDS } from '@core/constants';
import { solarCosZenith } from '@worlds/mars/model';
import { OrbitCamera } from './orbit';
import { VIS, type RenderContext, type WorldRenderer } from './types';

interface Indicator {
  group: Group;
  fill: Mesh;
  material: MeshStandardMaterial;
  maxHeight: number;
}

function indicator(x: number, z: number, maxHeight: number, color: number): Indicator {
  const group = new Group();
  group.position.set(x, 0, z);

  const frame = new Mesh(
    new BoxGeometry(0.9, maxHeight, 0.9),
    new MeshStandardMaterial({ color: VIS.structureDark, roughness: 0.9, transparent: true, opacity: 0.22 })
  );
  frame.position.y = maxHeight / 2;
  group.add(frame);

  const material = new MeshStandardMaterial({ color, roughness: 0.6, emissive: new Color(color), emissiveIntensity: 0.18 });
  const fill = new Mesh(new BoxGeometry(0.76, 1, 0.76), material);
  fill.position.y = 0.5;
  group.add(fill);

  return { group, fill, material, maxHeight };
}

function setIndicator(ind: Indicator, fraction: number, alarm: boolean): void {
  const h = Math.max(0.02, Math.min(1, fraction)) * ind.maxHeight;
  ind.fill.scale.y = h;
  ind.fill.position.y = h / 2;
  ind.material.color.setHex(alarm ? VIS.accent : VIS.ok);
  ind.material.emissive.setHex(alarm ? VIS.accent : VIS.ok);
}

export function createMarsView(container: HTMLElement): WorldRenderer {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(VIS.bg);
  const fog = new Fog(0x1a1310, 60, 260);
  scene.fog = fog;

  const orbit = new OrbitCamera(renderer.domElement, (container.clientWidth || 800) / (container.clientHeight || 600), {
    target: new Vector3(0, 3, 0),
    distance: 52,
    minDistance: 12,
    maxDistance: 180,
    polar: Math.PI * 0.33,
  });

  // --- Oswietlenie ---
  const sun = new DirectionalLight(0xffeedd, 1.1);
  sun.position.set(40, 60, 20);
  scene.add(sun);
  const ambient = new AmbientLight(0x56514e, 0.6);
  scene.add(ambient);
  scene.add(new HemisphereLight(0xa08068, 0x2a221c, 0.5));

  // --- Terain ---
  const ground = new Mesh(
    new PlaneGeometry(600, 600, 1, 1),
    new MeshStandardMaterial({ color: VIS.groundDark, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Nieregularnosci terenu — kilka niskopoligonowych wzgorz.
  const hills = new Group();
  const hillMat = new MeshStandardMaterial({ color: VIS.ground, roughness: 1, flatShading: true });
  const hillSpec = [
    [-70, -60, 18, 7], [64, -82, 26, 11], [-96, 48, 22, 9],
    [88, 54, 16, 6], [12, -120, 34, 14], [-130, -10, 20, 8],
  ];
  for (const [x, z, r, h] of hillSpec) {
    const m = new Mesh(new ConeGeometry(r, h, 6, 1), hillMat);
    m.position.set(x, h / 2 - 0.4, z);
    m.rotation.y = (x + z) * 0.01;
    hills.add(m);
  }
  scene.add(hills);

  const pad = new Mesh(new CircleGeometry(26, 48), new MeshStandardMaterial({ color: 0x524134, roughness: 1 }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.02;
  scene.add(pad);

  // --- Habitat: kopula + modul mieszkalny ---
  const habitat = new Group();
  const domeMat = new MeshStandardMaterial({
    color: VIS.glass,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.3,
  });
  const dome = new Mesh(new SphereGeometry(7, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.position.y = 0.1;
  habitat.add(dome);

  const interiorMat = new MeshStandardMaterial({
    color: VIS.ok,
    emissive: new Color(VIS.ok),
    emissiveIntensity: 0.5,
    roughness: 0.8,
  });
  const interior = new Mesh(new IcosahedronGeometry(3.1, 1), interiorMat);
  interior.position.y = 2.4;
  habitat.add(interior);

  const ring = new Mesh(
    new CylinderGeometry(7.1, 7.4, 0.5, 28, 1, true),
    new MeshStandardMaterial({ color: VIS.structure, roughness: 0.8, side: 2 })
  );
  ring.position.y = 0.25;
  habitat.add(ring);
  habitat.position.set(0, 0, 0);
  scene.add(habitat);

  // --- Modul techniczny (podtrzymywanie zycia) ---
  const techMat = new MeshStandardMaterial({ color: VIS.structureDark, roughness: 0.85, flatShading: true });
  const tech = new Group();
  for (const [x, z, w, h, d] of [
    [-11, 2, 3.2, 2.4, 4.2],
    [-11, -3.4, 2.4, 1.8, 2.6],
    [-15.5, 0.5, 2.0, 3.0, 2.0],
  ]) {
    const m = new Mesh(new BoxGeometry(w, h, d), techMat);
    m.position.set(x, h / 2, z);
    tech.add(m);
  }
  const duct = new Mesh(new CylinderGeometry(0.5, 0.5, 5.2, 10), techMat);
  duct.rotation.z = Math.PI / 2;
  duct.position.set(-7.2, 1.3, 0);
  tech.add(duct);
  scene.add(tech);

  // --- Szklarnia ---
  const greenhouse = new Group();
  const ghGlass = new MeshStandardMaterial({ color: 0x9db3a4, roughness: 0.3, transparent: true, opacity: 0.26 });
  const ghShell = new Mesh(new CylinderGeometry(3.4, 3.4, 12, 16, 1, true, 0, Math.PI), ghGlass);
  ghShell.rotation.z = Math.PI / 2;
  ghShell.position.set(13, 1.6, 0);
  greenhouse.add(ghShell);
  const cropMat = new MeshStandardMaterial({ color: 0x5c7350, roughness: 0.9, flatShading: true });
  const crops: Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const m = new Mesh(new BoxGeometry(1.9, 1, 1.3), cropMat);
    m.position.set(7.6 + i * 1.18, 0.5, 0);
    crops.push(m);
    greenhouse.add(m);
  }
  const lampMat = new MeshStandardMaterial({ color: 0x2a2a2c, emissive: new Color(0xffd9a0), emissiveIntensity: 0 });
  const lamps: Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const m = new Mesh(new BoxGeometry(1.6, 0.18, 2.2), lampMat.clone());
    m.position.set(8.2 + i * 2.4, 3.1, 0);
    lamps.push(m);
    greenhouse.add(m);
  }
  scene.add(greenhouse);

  // --- Pole paneli fotowoltaicznych ---
  const panelField = new Group();
  const panelMat = new MeshStandardMaterial({ color: 0x1d2630, roughness: 0.35, metalness: 0.2, flatShading: true });
  const panels: Mesh[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const p = new Mesh(new BoxGeometry(3.4, 0.12, 2.2), panelMat);
      p.position.set(-26 + col * 4.0, 1.3, 14 + row * 3.4);
      p.rotation.x = -0.55;
      panels.push(p);
      panelField.add(p);
      const post = new Mesh(new CylinderGeometry(0.1, 0.1, 1.3, 6), techMat);
      post.position.set(p.position.x, 0.65, p.position.z);
      panelField.add(post);
    }
  }
  scene.add(panelField);

  // --- Wskazniki stanu ---
  const indBattery = indicator(-4.5, -14, 7, VIS.ok);
  const indWater = indicator(-2.2, -14, 7, VIS.ok);
  const indBiomass = indicator(0.1, -14, 7, VIS.ok);
  const indO2 = indicator(2.4, -14, 7, VIS.ok);
  const indCo2 = indicator(4.7, -14, 7, VIS.ok);
  for (const i of [indBattery, indWater, indBiomass, indO2, indCo2]) scene.add(i.group);

  // --- Znacznik Slonca ---
  const sunMarker = new Mesh(
    new SphereGeometry(1.5, 12, 10),
    new MeshStandardMaterial({ color: 0xffe9c0, emissive: new Color(0xffe9c0), emissiveIntensity: 1.2 })
  );
  scene.add(sunMarker);

  // --- Pyl w powietrzu (burza) ---
  const dustVeil = new Mesh(
    new SphereGeometry(150, 16, 12),
    new MeshStandardMaterial({ color: 0x8a6a4a, transparent: true, opacity: 0, side: 1, roughness: 1 })
  );
  scene.add(dustVeil);

  let disposed = false;

  function frame(ctx: RenderContext): void {
    const o = ctx.observables;
    const p = ctx.params;
    const lat = typeof p.latitudeDeg === 'number' ? p.latitudeDeg : 18;

    // Slonce: pozycja z rzeczywistego kata zenitalnego modelu.
    const cosZ = solarCosZenith(ctx.state.t, lat);
    const frac = (ctx.state.t % SOL_SECONDS) / SOL_SECONDS;
    const hourAngle = 2 * Math.PI * (frac - 0.5);
    const elevation = Math.asin(Math.max(-1, Math.min(1, cosZ)));
    const sx = Math.sin(hourAngle) * 120;
    const sy = Math.max(-20, Math.sin(elevation) * 120);
    const sz = -Math.cos(hourAngle) * 40;
    sun.position.set(sx, Math.max(2, sy), sz);
    sunMarker.position.set(sx * 0.7, Math.max(3, sy * 0.7), sz * 0.7);
    sunMarker.visible = cosZ > 0.005;

    const storm = (o.storm ?? 0) / 100;
    const day = Math.max(0, cosZ);
    sun.intensity = 0.2 + 1.9 * day * (1 - 0.9 * storm);
    ambient.intensity = 0.3 + 0.45 * day;

    // Mgla i welon pylowy
    const stormTint = new Color(0x1a1310).lerp(new Color(0x6b5137), storm * 0.8);
    fog.color.copy(stormTint);
    fog.near = 60 - 45 * storm;
    fog.far = 260 - 170 * storm;
    (dustVeil.material as MeshStandardMaterial).opacity = 0.05 + 0.4 * storm;
    scene.background = new Color(VIS.bg).lerp(stormTint, 0.3 + 0.45 * storm).lerp(new Color(0x2a2017), 0.3 * day);

    // Panele: ciemnieja z zapyleniem, odwracaja sie za Sloncem.
    const dust = (o.dust ?? 0) / 100;
    const panelColor = new Color(0x2a3642).lerp(new Color(0x6b5a46), dust);
    panelMat.color.copy(panelColor);
    const tilt = -0.2 - 0.5 * day;
    for (const pm of panels) {
      pm.rotation.x = tilt;
      pm.rotation.y = Math.sin(hourAngle) * 0.35;
    }

    // Kopula: barwa wnetrza wedlug jakosci atmosfery.
    const pO2 = o.pO2 ?? 0;
    const pCO2 = o.pCO2 ?? 0;
    const hypoxia = Math.max(0, (16 - pO2) / 16);
    const co2Bad = Math.max(0, Math.min(1, (pCO2 - 700) / 900));
    const alarm = Math.max(hypoxia, co2Bad, Math.max(0, (45 - (o.crewHealth ?? 100)) / 45));
    interiorMat.color.copy(new Color(VIS.ok).lerp(new Color(VIS.accent), alarm));
    interiorMat.emissive.copy(interiorMat.color);
    interiorMat.emissiveIntensity = 0.3 + 0.5 * (o.crewHealth ?? 100) / 100 + (alarm > 0.3 ? 0.35 * (0.5 + 0.5 * Math.sin(ctx.elapsed * 6)) : 0);
    domeMat.opacity = 0.18 + 0.2 * Math.min(1, (o.pTotal ?? 0) / 70);
    const pulse = 1 + 0.012 * Math.sin(ctx.elapsed * 1.6);
    interior.scale.setScalar(pulse * (0.7 + 0.5 * Math.min(1.4, (o.pTotal ?? 0) / 70)));

    // Lampy upraw: jasnosc proporcjonalna do mocy.
    const lampKw = typeof p.lampPowerKw === 'number' ? p.lampPowerKw : 0;
    const lampOn = Math.min(1, lampKw / 20);
    for (const l of lamps) {
      const mat = l.material as MeshStandardMaterial;
      mat.emissiveIntensity = lampOn * 1.4;
    }
    // Uprawy: wysokosc i barwa wedlug biomasy.
    const bio = Math.min(1, (o.biomass ?? 0) / 80);
    crops.forEach((c, i) => {
      const local = Math.max(0.05, Math.min(1, bio * 1.4 - i * 0.04));
      c.scale.y = 0.2 + local * 2.4;
      c.position.y = (0.2 + local * 2.4) / 2;
    });
    cropMat.color.copy(new Color(0x4a5a42).lerp(new Color(0x6f8f58), bio));
    greenhouse.visible = (typeof p.cropArea === 'number' ? p.cropArea : 0) > 0;

    // Wskazniki
    setIndicator(indBattery, (o.batterySoC ?? 0) / 100, (o.batterySoC ?? 0) < 20);
    setIndicator(indWater, Math.min(1, (o.water ?? 0) / 1200), (o.waterDays ?? 99) < 5);
    setIndicator(indBiomass, bio, false);
    setIndicator(indO2, Math.min(1, pO2 / 30), pO2 < 16 || pO2 > 30);
    setIndicator(indCo2, Math.min(1, pCO2 / 1500), pCO2 > 700);

    renderer.render(scene, orbit.camera);
  }

  return {
    hint: 'Przeciagnij — obrot · Kolko — przyblizenie · Prawy przycisk — przesuniecie',
    legend: (ctx) => {
      const o = ctx.observables;
      return [
        `Kopula: barwa wnetrza = jakosc atmosfery (zielona w normie, rdzawa przy zagrozeniu)`,
        `Panele: ciemnieja z zapyleniem (${(o.dust ?? 0).toFixed(0)} %) i obracaja sie za Sloncem`,
        `Slupki od lewej: akumulator, woda, biomasa, pO2, pCO2`,
      ];
    },
    overlay: (ctx) => {
      const o = ctx.observables;
      return {
        big: `${o.sunUp > 0 ? 'DZIEN' : 'NOC'} · sol ${(o.sol ?? 0).toFixed(2)}`,
        lines: [
          `pO2 ${(o.pO2 ?? 0).toFixed(2)} kPa    pCO2 ${(o.pCO2 ?? 0).toFixed(0)} Pa`,
          `T ${(o.tempC ?? 0).toFixed(1)} C (zewn. ${(o.ambientC ?? 0).toFixed(0)} C)`,
          `PV ${(o.solarKw ?? 0).toFixed(2)} kW   pobor ${(o.loadKw ?? 0).toFixed(2)} kW`,
          `akumulator ${(o.batterySoC ?? 0).toFixed(1)} %   zaloga ${(o.crewHealth ?? 0).toFixed(0)} %`,
        ],
      };
    },
    update: (ctx) => {
      if (!disposed) frame(ctx);
    },
    resize: (w, h) => {
      renderer.setSize(w, h, false);
      orbit.setAspect(w / Math.max(1, h));
    },
    dispose: () => {
      disposed = true;
      orbit.dispose();
      renderer.dispose();
      scene.traverse((obj) => {
        const m = obj as Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as MeshStandardMaterial | MeshStandardMaterial[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.domElement.remove();
    },
  };
}
