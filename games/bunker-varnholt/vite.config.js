import { defineConfig } from 'vite';

// Rapier's package imports its .wasm file as if it were a module, which browsers
// cannot do yet. Drop that import: src/physics.js fetches and starts the wasm itself.
const rapierWasm = {
  name: 'rapier-wasm',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/rapier_wasm3d.js')) return null;
    return { code: 'export * from "./rapier_wasm3d_bg.js";', map: null };
  },
};

export default defineConfig({
  base: '/bunker-varnholt/',
  plugins: [rapierWasm],
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  build: { license: { fileName: 'licenses.txt' }, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2500 },
});
