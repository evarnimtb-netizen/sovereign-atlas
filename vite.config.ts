import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const viteBase =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITE_BASE ?? '/';

function rewritePublicCssUrls(base: string) {
  const norm = base.endsWith('/') ? base : `${base}/`;
  return {
    name: 'rewrite-public-css-urls',
    transform(code: string, id: string) {
      if (norm === '/' || !id.endsWith('.css')) return null;
      const updated = code.replace(/url\((['"]?)\/assets\//g, `url($1${norm}assets/`);
      return updated === code ? null : { code: updated, map: null };
    },
  };
}

export default defineConfig({
  base: viteBase,
  plugins: [react(), rewritePublicCssUrls(viteBase)],
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    // Single-file WebGL2 globe shader+renderer (`map-globe`: ~504 kB min / ~149 kB gzip)
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (
              id.includes('/d3-geo/') ||
              id.includes('/d3-array/') ||
              id.includes('/d3-delaunay/') ||
              id.includes('/topojson-client/') ||
              id.includes('/world-atlas/') ||
              id.includes('/earcut/')
            ) {
              return 'vendor-geo';
            }
            return 'vendor';
          }
          if (id.includes('/src/data/worldStateSeeds.ts')) return 'data-world-seeds';
          if (id.includes('/src/data/')) return 'data-catalogs';
          if (id.includes('/src/map/webglGlobe.ts')) return 'map-globe';
          if (id.includes('/src/map/foliageAtlas.ts') || id.includes('/src/map/trees3d.ts')) return 'map-foliage';
          if (id.includes('/src/sim/')) return 'sim-bridge';
          return undefined;
        },
      },
    },
  },
});
