import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r('./src/ui'),
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@core': r('./src/core'),
      '@worlds': r('./src/worlds'),
      '@ai': r('./src/ai'),
      '@ui': r('./src/ui'),
      '@persistence': r('./src/persistence'),
    },
  },
  build: {
    outDir: r('./dist/renderer'),
    emptyOutDir: true,
    target: 'chrome120',
    sourcemap: false,
    chunkSizeWarningLimit: 2500,
  },
  server: {
    port: 5273,
    strictPort: true,
  },
});
