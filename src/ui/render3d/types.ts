/**
 * Kontrakt warstwy wizualizacji 3D.
 *
 * Każdy świat dostarcza własny renderer. Widok dostaje gotowe obserwable
 * z silnika i tylko je przedstawia — nie liczy nic samodzielnie.
 */

import type { Observables, ParamBag, SimState } from '@core/types';

export interface RenderContext {
  state: SimState;
  observables: Observables;
  params: ParamBag;
  /** Czas rzeczywisty od uruchomienia widoku [s] — do animacji pomocniczych. */
  elapsed: number;
}

export interface WorldRenderer {
  /** Krotki opis sterowania pokazywany w naroznym napisie. */
  readonly hint: string;
  /** Legenda objasniajaca, co widac na scenie. */
  legend(ctx: RenderContext): string[];
  /** Tekst nakladki w lewym gornym naroznu. */
  overlay(ctx: RenderContext): { big: string; lines: string[] };
  update(ctx: RenderContext): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

/** Paleta wizualizacji — ta sama, co w interfejsie. */
export const VIS = {
  bg: 0x0a0a0b,
  ground: 0x6a5240,
  groundDark: 0x473628,
  structure: 0x8d8d8a,
  structureDark: 0x4a4a48,
  glass: 0x9fb2b8,
  accent: 0xc4552d,
  ok: 0x7d8f7e,
  wire: 0x6f7073,
  text: 0xe7e7e5,
  dim: 0x4a4b4e,
} as const;
