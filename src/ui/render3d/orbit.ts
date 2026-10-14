/**
 * Minimalna kamera orbitujaca.
 *
 * Wlasna implementacja zamiast OrbitControls — potrzebujemy tylko obrotu,
 * przyblizania i opcjonalnego przesuniecia, a chcemy miec pelna kontrole
 * nad zachowaniem przy wylaczonym wskazniku myszy.
 */

import { PerspectiveCamera, Vector3 } from 'three';

export interface OrbitOptions {
  /** Kat widzenia kamery [stopnie]; mniejszy = mniej perspektywy. */
  fov?: number;
  target?: Vector3;
  distance?: number;
  minDistance?: number;
  maxDistance?: number;
  azimuth?: number;
  polar?: number;
  minPolar?: number;
  maxPolar?: number;
  /** Czy pozwolic na przesuwanie celu prawym przyciskiem. */
  allowPan?: boolean;
}

export class OrbitCamera {
  readonly camera: PerspectiveCamera;
  target: Vector3;
  distance: number;
  azimuth: number;
  polar: number;
  private readonly min: number;
  private readonly max: number;
  private readonly minPolar: number;
  private readonly maxPolar: number;
  private readonly allowPan: boolean;
  private dragging: 0 | 1 | 2 = 0;
  private lastX = 0;
  private lastY = 0;
  private readonly detach: () => void;

  constructor(private readonly element: HTMLElement, aspect: number, opts: OrbitOptions = {}) {
    this.camera = new PerspectiveCamera(opts.fov ?? 45, aspect, 0.1, 4000);
    this.target = opts.target?.clone() ?? new Vector3(0, 0, 0);
    this.distance = opts.distance ?? 40;
    this.min = opts.minDistance ?? 4;
    this.max = opts.maxDistance ?? 400;
    this.azimuth = opts.azimuth ?? Math.PI * 0.25;
    this.polar = opts.polar ?? Math.PI * 0.32;
    this.minPolar = opts.minPolar ?? 0.08;
    this.maxPolar = opts.maxPolar ?? Math.PI * 0.49;
    this.allowPan = opts.allowPan ?? true;

    const onDown = (e: PointerEvent) => {
      this.dragging = e.button === 2 ? 2 : 1;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      element.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (this.dragging === 2 && this.allowPan) {
        const scale = this.distance * 0.0016;
        const right = new Vector3(Math.cos(this.azimuth), 0, -Math.sin(this.azimuth));
        this.target.addScaledVector(right, -dx * scale);
        this.target.y = Math.max(0, this.target.y + dy * scale);
      } else {
        this.azimuth -= dx * 0.006;
        this.polar = Math.min(this.maxPolar, Math.max(this.minPolar, this.polar - dy * 0.005));
      }
      this.apply();
    };
    const onUp = (e: PointerEvent) => {
      this.dragging = 0;
      if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.distance = Math.min(this.max, Math.max(this.min, this.distance * (1 + Math.sign(e.deltaY) * 0.1)));
      this.apply();
    };
    const onContext = (e: Event) => e.preventDefault();

    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('contextmenu', onContext);

    this.detach = () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('contextmenu', onContext);
    };

    this.apply();
  }

  apply(): void {
    const sp = Math.sin(this.polar);
    this.camera.position.set(
      this.target.x + this.distance * sp * Math.sin(this.azimuth),
      this.target.y + this.distance * Math.cos(this.polar),
      this.target.z + this.distance * sp * Math.cos(this.azimuth)
    );
    this.camera.lookAt(this.target);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.detach();
    void this.element;
  }
}
