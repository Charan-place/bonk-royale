import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { CATALOG } from './shared/catalog.js';

const page = (p) => resolve(__dirname, 'client', p);
// every page of the site; game pages come from the catalog so none can be forgotten
const pages = ['', 'games/', 'leaderboards/', 'profile/', ...CATALOG.map((g) => g.path.slice(1))];

export default defineConfig({
  root: 'client',
  publicDir: '../public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    target: 'es2022',
    rollupOptions: {
      input: Object.fromEntries(pages.map((p) => [p.replace(/\/$/, '').replace(/\//g, '-') || 'home', page(`${p}index.html`)])),
    },
  },
  server: { port: 5173, fs: { allow: ['..'] } },
});
