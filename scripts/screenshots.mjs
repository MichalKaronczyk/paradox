/**
 * Generowanie zrzutow ekranu z dzialajacej aplikacji.
 *
 * Uruchomienie: node scripts/screenshots.mjs [katalog]
 * Domyslny katalog: docs/zrzuty
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.resolve(root, process.argv[2] ?? 'docs/zrzuty');

const child = spawn(electronPath, [path.join(root, 'dist', 'electron', 'main.cjs')], {
  env: { ...process.env, PARADOX_SCREENSHOT: outDir, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

child.stdout.on('data', (d) => process.stdout.write(d));
let stderr = '';
child.stderr.on('data', (d) => (stderr += d.toString()));

const code = await new Promise((r) => child.on('close', r));
if (code !== 0) {
  console.error(`Nie udalo sie wygenerowac zrzutow (kod ${code}).`);
  if (stderr.trim()) console.error(stderr.split('\n').slice(0, 20).join('\n'));
  process.exit(1);
}
console.log(`\nZrzuty zapisane w: ${outDir}`);
