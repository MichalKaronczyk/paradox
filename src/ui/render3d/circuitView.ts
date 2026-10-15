/**
 * Wizualizacja obwodu elektrycznego.
 *
 * Schemat jest budowany z danych topologii (`layout`), a wszystkie
 * wielkości pokazywane na scenie pochodza z rozwiązania MNA:
 *  - wysokość słupka nad węzłem = potencjał węzła,
 *  - prędkość i kierunek poruszajacych się znaczników = prąd w gałęzi,
 *  - jasność żarówek = stosunek mocy chwilowej do nominalnej,
 *  - barwa rezystora = stopien wykorzystania mocy dopuszczalnej.
 *
 * Zmiana topologii przebudowuje scene od zera.
 */

import {
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { buildNetlist, getTopology, readCircuitParams, type SchematicLayout } from '@worlds/circuits/topologies';
import type { Component } from '@worlds/circuits/mna';
import { OrbitCamera } from './orbit';
import { VIS, type RenderContext, type WorldRenderer } from './types';

/** Przeliczenie wspolrzednych siatki schematu na wspolrzedne scen. */
function toWorld(layout: SchematicLayout, p: [number, number]): Vector3 {
  return new Vector3(p[0] - layout.width / 2, 0, p[1] - layout.height / 2);
}

interface EdgeVisual {
  id: string;
  kind: Component['kind'];
  /** Punkty trasy w ukladzie scen. */
  path: Vector3[];
  /** Calkowita dlugosc trasy. */
  length: number;
  /** Znaczniki przeplywu pradu. */
  markers: Mesh[];
  /** Postep znacznikow 0..1. */
  phase: number;
  body?: Mesh;
  bodyMaterial?: MeshStandardMaterial;
  glow?: Mesh;
}

interface NodeVisual {
  name: string;
  base: Vector3;
  pillar: Mesh;
  material: MeshStandardMaterial;
  cap: Mesh;
}

const WIRE_RADIUS = 0.055;
const MARKERS_PER_EDGE = 5;

export function createCircuitView(container: HTMLElement): WorldRenderer {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(VIS.bg);

  const orbit = new OrbitCamera(renderer.domElement, (container.clientWidth || 800) / (container.clientHeight || 600), {
    target: new Vector3(0, 0.6, 0),
    distance: 17,
    minDistance: 6,
    maxDistance: 60,
    polar: Math.PI * 0.17,
    azimuth: 0,
    fov: 30,
  });

  const light = new DirectionalLight(0xffffff, 1.0);
  light.position.set(6, 14, 8);
  scene.add(light);
  scene.add(new AmbientLight(0x6a6a70, 0.55));

  const board = new Mesh(
    new PlaneGeometry(80, 80),
    new MeshStandardMaterial({ color: 0x121214, roughness: 1 })
  );
  board.rotation.x = -Math.PI / 2;
  board.position.y = -0.02;
  scene.add(board);

  let root = new Group();
  scene.add(root);

  let edges: EdgeVisual[] = [];
  let nodes: NodeVisual[] = [];
  let builtTopology = '';
  let builtSwitch = '';

  const wireMat = new MeshStandardMaterial({ color: VIS.wire, roughness: 0.6, metalness: 0.3 });
  const markerMat = new MeshStandardMaterial({
    color: VIS.accent,
    emissive: new Color(VIS.accent),
    emissiveIntensity: 1.1,
    roughness: 0.4,
  });

  function clearScene(): void {
    scene.remove(root);
    root.traverse((obj) => {
      const m = obj as Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    root = new Group();
    scene.add(root);
    edges = [];
    nodes = [];
  }

  /** Rura wzdluz odcinka — podstawowy element rysowania przewodu. */
  function segment(a: Vector3, b: Vector3, radius = WIRE_RADIUS, material = wireMat): Mesh {
    const dir = new Vector3().subVectors(b, a);
    const len = dir.length();
    const mesh = new Mesh(new CylinderGeometry(radius, radius, Math.max(0.001, len), 7), material);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize());
    return mesh;
  }

  function componentBody(kind: Component['kind'], at: Vector3, dir: Vector3): { mesh: Mesh; material: MeshStandardMaterial } {
    let geometry;
    let color: number = VIS.structure;
    switch (kind) {
      case 'R':
        geometry = new BoxGeometry(0.75, 0.3, 0.3);
        color = 0xa89070;
        break;
      case 'C':
        geometry = new BoxGeometry(0.2, 0.62, 0.62);
        color = 0x7f8da0;
        break;
      case 'L':
        geometry = new TorusGeometry(0.26, 0.1, 8, 14);
        color = 0x9a9a8a;
        break;
      case 'D':
        geometry = new CylinderGeometry(0.001, 0.26, 0.5, 10);
        color = 0x55606a;
        break;
      case 'V':
        geometry = new BoxGeometry(0.46, 0.7, 0.9);
        color = 0x6c6c72;
        break;
      case 'I':
        geometry = new SphereGeometry(0.32, 12, 10);
        color = 0x6c6c72;
        break;
      default:
        geometry = new BoxGeometry(0.4, 0.3, 0.3);
        color = 0x50525a;
    }
    const material = new MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.1, flatShading: true });
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(at);
    mesh.position.y += 0.18;
    const n = dir.clone().normalize();
    if (kind === 'L' || kind === 'D') {
      mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), n);
    } else {
      mesh.lookAt(mesh.position.clone().add(n));
      mesh.rotateY(Math.PI / 2);
    }
    return { mesh, material };
  }

  function pathLength(points: Vector3[]): number {
    let l = 0;
    for (let i = 1; i < points.length; i++) l += points[i].distanceTo(points[i - 1]);
    return l;
  }

  function pointAt(points: Vector3[], u: number): Vector3 {
    const total = pathLength(points);
    let target = Math.max(0, Math.min(1, u)) * total;
    for (let i = 1; i < points.length; i++) {
      const seg = points[i].distanceTo(points[i - 1]);
      if (target <= seg || i === points.length - 1) {
        const t = seg > 1e-9 ? target / seg : 0;
        return new Vector3().lerpVectors(points[i - 1], points[i], Math.min(1, t));
      }
      target -= seg;
    }
    return points[points.length - 1].clone();
  }

  function build(ctx: RenderContext): void {
    clearScene();
    const cp = readCircuitParams(ctx.params);
    const spec = getTopology(cp.topology);
    const { net } = buildNetlist(ctx.params);
    const layout = spec.layout;
    const byId = new Map(net.components.map((c) => [c.id, c]));

    // Przewody i korpusy elementow
    for (const edge of layout.edges) {
      const comp = byId.get(edge.id);
      const points = edge.path.map((p) => toWorld(layout, p));
      for (let i = 1; i < points.length; i++) root.add(segment(points[i - 1], points[i]));

      const mid = pointAt(points, 0.5);
      const dirIdx = Math.max(1, Math.floor(points.length / 2));
      const dir = new Vector3().subVectors(points[dirIdx], points[dirIdx - 1]);
      const kind: Component['kind'] = comp?.kind ?? 'R';
      const { mesh, material } = componentBody(kind, mid, dir.lengthSq() > 1e-9 ? dir : new Vector3(1, 0, 0));
      root.add(mesh);

      let glow: Mesh | undefined;
      if (edge.id.startsWith('LAMP')) {
        glow = new Mesh(
          new SphereGeometry(0.42, 14, 12),
          new MeshStandardMaterial({
            color: 0xf2e2bc,
            emissive: new Color(0xf2e2bc),
            emissiveIntensity: 0,
            roughness: 0.4,
            transparent: true,
            opacity: 0.85,
          })
        );
        glow.position.copy(mid);
        glow.position.y += 0.4;
        root.add(glow);
      }

      const markers: Mesh[] = [];
      for (let i = 0; i < MARKERS_PER_EDGE; i++) {
        const m = new Mesh(new SphereGeometry(0.1, 8, 6), markerMat);
        markers.push(m);
        root.add(m);
      }

      edges.push({
        id: edge.id,
        kind,
        path: points,
        length: pathLength(points),
        markers,
        phase: i0(i_ofEdge(edge.id)),
        body: mesh,
        bodyMaterial: material,
        glow,
      });
    }

    // Węzły: słupek, ktorego wysokość odpowiada potencjalowi
    for (const [name, pos] of Object.entries(layout.nodes)) {
      const base = toWorld(layout, pos as [number, number]);
      const material = new MeshStandardMaterial({
        color: VIS.dim,
        emissive: new Color(VIS.dim),
        emissiveIntensity: 0.25,
        roughness: 0.6,
      });
      const pillar = new Mesh(new CylinderGeometry(0.085, 0.085, 1, 8), material);
      pillar.position.copy(base);
      root.add(pillar);
      const cap = new Mesh(new SphereGeometry(0.14, 10, 8), material);
      cap.position.copy(base);
      root.add(cap);
      nodes.push({ name, base, pillar, material, cap });
    }

    builtTopology = cp.topology;
    builtSwitch = String(cp.switchClosed);
    // Dopasowanie kamery do rozmiaru schematu.
    orbit.distance = Math.max(12, Math.max(layout.width, layout.height) * 1.5);
    orbit.target.set(0, 0.6, 0);
    orbit.apply();
  }

  // Deterministyczne, ale zroznicowane przesunięcie fazy startowej znaczników.
  function i_ofEdge(id: string): number {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
    return h;
  }
  function i0(h: number): number {
    return (h % 100) / 100;
  }

  let disposed = false;

  function frame(ctx: RenderContext, dt: number): void {
    const cp = readCircuitParams(ctx.params);
    if (cp.topology !== builtTopology || String(cp.switchClosed) !== builtSwitch) build(ctx);

    const o = ctx.observables;
    const vars = ctx.state.vars;
    const maxV = Math.max(1, Math.abs(cp.vSource), Math.abs(cp.vSource2));

    // Węzły: wysokość słupka = potencjał.
    for (const n of nodes) {
      const v = n.name === '0' ? 0 : vars[`rv:node:${n.name}`] ?? 0;
      const h = Math.max(0.04, (Math.abs(v) / maxV) * 2.4);
      n.pillar.scale.y = h;
      n.pillar.position.y = (v >= 0 ? h / 2 : -h / 2);
      n.cap.position.y = v >= 0 ? h : -h;
      const frac = Math.min(1, Math.abs(v) / maxV);
      n.material.color.copy(new Color(VIS.dim).lerp(new Color(v >= 0 ? VIS.accent : VIS.ok), frac));
      n.material.emissive.copy(n.material.color);
      n.material.emissiveIntensity = 0.2 + 0.7 * frac;
    }

    // Prąd: znaczniki przesuwaja się wzdluz przewodu.
    const refCurrent = Math.max(1e-6, Math.abs(o.iSrc ?? 0) * 1.2, 1e-3);
    for (const e of edges) {
      const current = vars[`ri:${e.id}`] ?? 0;
      const speed = (current / refCurrent) * 0.55;
      e.phase = (e.phase + speed * dt + 1) % 1;
      const visible = Math.abs(current) > refCurrent * 0.002;
      for (let i = 0; i < e.markers.length; i++) {
        const m = e.markers[i];
        m.visible = visible;
        if (!visible) continue;
        const u = (e.phase + i / e.markers.length) % 1;
        m.position.copy(pointAt(e.path, u));
        m.position.y += 0.12;
        const s = 0.7 + 0.5 * Math.min(1, Math.abs(current) / refCurrent);
        m.scale.setScalar(s);
      }

      // Rezystory: barwa według wykorzystania mocy dopuszczalnej.
      if (e.bodyMaterial && (e.id.startsWith('R') || e.id.startsWith('LAMP'))) {
        const power = Math.abs((vars[`rv:${e.id}`] ?? 0) * current);
        const rated = e.id.startsWith('LAMP') ? cp.lampNominalW : cp.resistorRatedW;
        const load = Math.min(1.6, power / Math.max(1e-9, rated));
        e.bodyMaterial.color.copy(new Color(0xa89070).lerp(new Color(VIS.accent), Math.min(1, load)));
        e.bodyMaterial.emissive.copy(new Color(VIS.accent));
        e.bodyMaterial.emissiveIntensity = Math.max(0, load - 0.7) * 0.9;
      }

      // Żarówki: jasność z mocy chwilowej.
      if (e.glow) {
        const brightness = e.id === 'LAMP2' ? (o.lamp2 ?? 0) : (o.lamp1 ?? 0);
        const mat = e.glow.material as MeshStandardMaterial;
        mat.emissiveIntensity = Math.min(3.2, (brightness / 100) * 2.4);
        mat.opacity = 0.25 + Math.min(0.7, brightness / 160);
        e.glow.scale.setScalar(0.8 + Math.min(0.6, brightness / 200));
      }

      // Kondensator: szerokość szczeliny jako miara naladowania.
      if (e.kind === 'C' && e.body) {
        const charge = Math.min(1, Math.abs(o.vC1 ?? 0) / maxV);
        e.body.scale.set(1 + charge * 0.6, 1, 1);
        if (e.bodyMaterial) {
          e.bodyMaterial.color.copy(new Color(0x59636f).lerp(new Color(0xa8bcd0), charge));
        }
      }

      // Cewka: obrót proporcjonalny do prądu — widoczny strumień.
      if (e.kind === 'L' && e.body) {
        e.body.rotateY(((o.iL1 ?? 0) / refCurrent) * dt * 4);
      }
    }

    renderer.render(scene, orbit.camera);
  }

  let lastElapsed = 0;

  return {
    hint: 'Przeciągnij — obrót · Kółko — przybliżenie · Znaczniki poruszają się w kierunku prądu',
    legend: (ctx) => {
      const spec = getTopology(readCircuitParams(ctx.params).topology);
      return [
        `${spec.name}: ${spec.elements.join(' · ')}`,
        'Wysokość słupka nad węzłem = potencjał względem masy',
        'Prędkość znaczników = natężenie prądu w gałęzi',
      ];
    },
    overlay: (ctx) => {
      const o = ctx.observables;
      const spec = getTopology(readCircuitParams(ctx.params).topology);
      const lines = [
        `U źródła ${(o.vSrc ?? 0).toFixed(3)} V    I ${(o.iSrc ?? 0).toFixed(5)} A`,
        `U wyjścia ${(o.vOut ?? 0).toFixed(3)} V    P ${(o.pTotal ?? 0).toFixed(4)} W`,
      ];
      if (spec.elements.includes('C1')) lines.push(`U na C1 ${(o.vC1 ?? 0).toFixed(3)} V    I ${(o.iC1 ?? 0).toFixed(5)} A`);
      if (spec.elements.includes('L1')) lines.push(`I cewki ${(o.iL1 ?? 0).toFixed(5)} A    U ${(o.vL1 ?? 0).toFixed(3)} V`);
      return { big: `${(o.tms ?? 0).toFixed(2)} ms`, lines };
    },
    update: (ctx) => {
      if (disposed) return;
      if (!builtTopology) build(ctx);
      const dt = Math.min(0.1, Math.max(0, ctx.elapsed - lastElapsed));
      lastElapsed = ctx.elapsed;
      frame(ctx, dt);
    },
    resize: (w, h) => {
      renderer.setSize(w, h, false);
      orbit.setAspect(w / Math.max(1, h));
    },
    dispose: () => {
      disposed = true;
      orbit.dispose();
      clearScene();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
