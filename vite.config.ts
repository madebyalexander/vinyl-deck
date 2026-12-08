import { defineConfig } from 'vitest/config';
import { cpSync, existsSync, statSync } from 'node:fs';

// Static files the component loads at runtime, next to the bundle: deck renders and click sounds.
const STATIC = /\.(webp|png|svg|json|wav|txt)$/i;

export default defineConfig({
  publicDir: false,
  build: {
    target: 'es2020',
    sourcemap: true,
    lib: { entry: 'src/index.ts', name: 'VinylDeck', formats: ['es', 'iife'], fileName: (f) => (f === 'es' ? 'vinyl-deck.js' : 'vinyl-deck.iife.js') },
  },
  plugins: [{
    name: 'copy-static',
    closeBundle() {
      for (const d of ['assets', 'sfx']) if (existsSync(d)) cpSync(d, 'dist/' + d, { recursive: true, filter: (p) => statSync(p).isDirectory() || STATIC.test(p) });
    },
  }],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
