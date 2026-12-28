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
  },
});
