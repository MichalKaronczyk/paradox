/**
 * Budowa procesu glownego i preloadu Electrona.
 *
 * Uzywamy esbuild zamiast tsc, bo potrzebujemy jednego pliku CommonJS
 * z wbudowanymi zaleznosciami (warstwa AI jest wspoldzielona z oknem),
 * a sciezki `@core/*` musza zostac rozwiazane zgodnie z tsconfig.
 */

import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: false,
  minify: false,
  external: ['electron'],
  tsconfig: path.join(root, 'tsconfig.json'),
  logLevel: 'info',
};

await build({
  ...common,
  entryPoints: [path.join(root, 'electron', 'main.ts')],
  outfile: path.join(root, 'dist', 'electron', 'main.cjs'),
});

await build({
  ...common,
  entryPoints: [path.join(root, 'electron', 'preload.ts')],
  outfile: path.join(root, 'dist', 'electron', 'preload.cjs'),
});

console.log('Proces glowny i preload zbudowane w dist/electron.');
