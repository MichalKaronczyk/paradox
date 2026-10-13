/**
 * Rejestracja swiatow dostepnych w PARADOX.
 *
 * Dodanie nowej dziedziny nauki sprowadza sie do zaimportowania modulu
 * i dopisania go do tablicy ponizej. Zadna inna czesc systemu nie wymaga zmian.
 */

import { registerWorld, hasWorld, listWorlds } from '@core/registry';
import type { WorldModule } from '@core/types';
import { marsWorld } from './mars';
import { circuitsWorld } from './circuits';

export const WORLD_MODULES: WorldModule[] = [marsWorld, circuitsWorld];

let done = false;

/** Idempotentna rejestracja — bezpieczna przy wielokrotnym wywolaniu w testach. */
export function registerAllWorlds(): WorldModule[] {
  if (!done) {
    for (const w of WORLD_MODULES) {
      if (!hasWorld(w.id)) registerWorld(w);
    }
    done = true;
  }
  return listWorlds();
}

export { marsWorld, circuitsWorld };
