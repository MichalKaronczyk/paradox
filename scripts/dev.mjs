/**
 * Tryb deweloperski: serwer Vite + Electron wskazujacy na ten serwer.
 * Zatrzymanie jednego procesu zatrzymuje oba.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import electronPath from 'electron';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const server = await createServer({ configFile: path.join(root, 'vite.config.ts') });
await server.listen();
server.printUrls();

await import('./build-electron.mjs');

const child = spawn(electronPath, [path.join(root, 'dist', 'electron', 'main.cjs')], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'development', PARADOX_DEV: '1' },
});

const shutdown = async () => {
  try {
    child.kill();
  } catch {
    /* proces juz nie zyje */
  }
  await server.close();
  process.exit(0);
};

child.on('close', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
