import { describe, expect, it } from 'vitest';

interface DirentLike {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

interface StatLike {
  size: number;
  isFile(): boolean;
  isDirectory(): boolean;
}

interface NodeFsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string, encoding: 'utf8'): string;
  readdirSync(p: string, opts: { withFileTypes: true }): DirentLike[];
  statSync(p: string): StatLike;
}

interface NodePathLike {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
  extname(p: string): string;
}

interface NodeUrlLike {
  fileURLToPath(url: URL): string;
}

const REPO_ROOT_URL = new URL('../../', import.meta.url);

async function getNodeModules(): Promise<{
  fs: NodeFsLike;
  path: NodePathLike;
  repoRoot: string;
}> {
  const fsMod = 'node:fs';
  const pathMod = 'node:path';
  const urlMod = 'node:url';
  const fs = (await import(/* @vite-ignore */ fsMod)) as NodeFsLike;
  const path = (await import(/* @vite-ignore */ pathMod)) as NodePathLike;
  const url = (await import(/* @vite-ignore */ urlMod)) as NodeUrlLike;
  return { fs, path, repoRoot: url.fileURLToPath(REPO_ROOT_URL) };
}

/**
 * Strips JS/TS comments (`// ...` and `/* ... *\/`) while preserving string and
 * template literal contents (including URLs like `https://...`).
 */
function stripJsComments(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;
  let quote: "'" | '"' | '`' | null = null;

  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : '';

    if (quote !== null) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && source[i] !== '\n') i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

function collectSrcFiles(
  fs: NodeFsLike,
  path: NodePathLike,
  dir: string,
  excludeDirs: ReadonlySet<string>,
  out: string[] = [],
): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeDirs.has(full)) continue;
      collectSrcFiles(fs, path, full, excludeDirs, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.jsx' || ext === '.css') {
        out.push(full);
      }
    }
  }
  return out;
}

describe('GitHub Pages subpath deploy invariants (/sovereign-atlas/)', () => {
  it('scans src/ (excluding src/tests/) for hardcoded root-relative asset URLs bypassing BASE_URL or Vite CSS rewriter', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const srcDir = path.join(repoRoot, 'src');
    const testsDir = path.join(srcDir, 'tests');
    const files = collectSrcFiles(fs, path, srcDir, new Set([testsDir]));

    expect(files.length).toBeGreaterThan(20);

    // Verify vite.config.ts actually implements the CSS `/assets/` base rewriter
    const viteConfig = fs.readFileSync(path.join(repoRoot, 'vite.config.ts'), 'utf8');
    expect(viteConfig).toContain('VITE_BASE');
    expect(viteConfig).toContain('rewritePublicCssUrls');
    expect(viteConfig).toContain(`/url\\((['"]?)\\/assets\\//g`);

    const hardcodedJsAssetRe = /(['"`])\/(textures|maps|wasm|assets)\//g;
    const cssUrlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    const violations: string[] = [];

    for (const filePath of files) {
      const rel = path.relative(repoRoot, filePath);
      const raw = fs.readFileSync(filePath, 'utf8');
      const ext = path.extname(filePath).toLowerCase();

      if (ext === '.css') {
        const cleanCss = stripCssComments(raw);
        const lines = cleanCss.split('\n');
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx];
          cssUrlRe.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = cssUrlRe.exec(line)) !== null) {
            const target = match[2].trim();
            if (!target.startsWith('/')) continue;
            // vite.config.ts's rewritePublicCssUrls ONLY rewrites `/assets/` in `.css` files.
            // Any other root-relative CSS asset URL (`/textures/`, `/maps/`, `/wasm/`, etc.) will 404 under /sovereign-atlas/.
            if (!target.startsWith('/assets/')) {
              violations.push(`${rel}:${idx + 1} unrewritten root-relative CSS url("${target}")`);
            }
          }
        }
      } else {
        const cleanJs = stripJsComments(raw);
        const lines = cleanJs.split('\n');
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx];
          hardcodedJsAssetRe.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = hardcodedJsAssetRe.exec(line)) !== null) {
            violations.push(`${rel}:${idx + 1} hardcoded root-relative URL "${match[0]}"`);
          }
        }
      }
    }

    expect(violations, `Found hardcoded root-relative asset URLs:\n${violations.join('\n')}`).toEqual([]);
  });

  it('verifies vite.config.ts CSS rewriter rewrites every root-relative url() in src/styles/atlas.css under /sovereign-atlas/', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const cssPath = path.join(repoRoot, 'src/styles/atlas.css');
    const rawCss = stripCssComments(fs.readFileSync(cssPath, 'utf8'));

    // Mirror exact rewrite rule from vite.config.ts
    const base = '/sovereign-atlas/';
    const rewritten = rawCss.replace(/url\((['"]?)\/assets\//g, `url($1${base}assets/`);

    expect(rewritten).not.toBe(rawCss);
    expect(rewritten).toContain(`url('${base}assets/`);

    // After rewriting, ZERO root-relative url('/...') outside /sovereign-atlas/ may remain
    const cssUrlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    const unrewritten: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = cssUrlRe.exec(rewritten)) !== null) {
      const target = match[2].trim();
      if (target.startsWith('/') && !target.startsWith(base)) {
        unrewritten.push(target);
      }
    }
    expect(unrewritten).toEqual([]);
  });

  it('verifies core runtime loaders wire import.meta.env.BASE_URL properly', async () => {
    const { fs, path, repoRoot } = await getNodeModules();

    const appTsx = fs.readFileSync(path.join(repoRoot, 'src/App.tsx'), 'utf8');
    expect(appTsx).toContain('import.meta.env.BASE_URL');
    expect(appTsx).toMatch(/mapBaseUrl:\s*`\$\{BASE_URL\}maps`/);

    const webglGlobeTs = fs.readFileSync(path.join(repoRoot, 'src/map/webglGlobe.ts'), 'utf8');
    expect(webglGlobeTs).toContain('import.meta.env.BASE_URL');

    const gameStoreTs = fs.readFileSync(path.join(repoRoot, 'src/store/gameStore.ts'), 'utf8');
    expect(gameStoreTs).toContain('import.meta.env.BASE_URL');
  });

  it('verifies every asset referenced in App.tsx, atlas.css, webglGlobe.ts, renderer.ts, and gameStore.ts exists on disk inside public/', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const publicDir = path.join(repoRoot, 'public');

    const referencedBySource = new Map<string, Set<string>>();
    const record = (sourceFile: string, publicRelPath: string) => {
      const clean = publicRelPath.replace(/^\/+/, '');
      let set = referencedBySource.get(sourceFile);
      if (!set) {
        set = new Set<string>();
        referencedBySource.set(sourceFile, set);
      }
      set.add(clean);
    };

    // 1. src/App.tsx + src/ui/icons/uiAtlas.ts -> packed UI atlases & BASE_URL assets
    {
      const appSrc = stripJsComments(fs.readFileSync(path.join(repoRoot, 'src/App.tsx'), 'utf8'));
      const appRe = /\$\{(?:BASE_URL|import\.meta\.env\.BASE_URL)\}(assets\/[^`'"\s)]+)/g;
      let m: RegExpExecArray | null;
      while ((m = appRe.exec(appSrc)) !== null) {
        record('src/App.tsx', m[1]);
      }
      const atlasSrc = stripJsComments(fs.readFileSync(path.join(repoRoot, 'src/ui/icons/uiAtlas.ts'), 'utf8'));
      const atlasRe = /file:\s*['"](assets\/[^'"]+)['"]/g;
      while ((m = atlasRe.exec(atlasSrc)) !== null) {
        record('src/ui/icons/uiAtlas.ts', m[1]);
      }
      expect(referencedBySource.get('src/App.tsx')?.size ?? 0).toBeGreaterThanOrEqual(1);
      expect(referencedBySource.get('src/ui/icons/uiAtlas.ts')?.size ?? 0).toBeGreaterThanOrEqual(2);
    }

    // 2. src/styles/atlas.css -> url('/assets/...')
    {
      const src = stripCssComments(fs.readFileSync(path.join(repoRoot, 'src/styles/atlas.css'), 'utf8'));
      const re = /url\(\s*['"]?(\/assets\/[^'")]+)['"]?\s*\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        record('src/styles/atlas.css', m[1]);
      }
      expect(referencedBySource.get('src/styles/atlas.css')?.size ?? 0).toBeGreaterThanOrEqual(10);
    }

    // 3. src/map/webglGlobe.ts -> `${baseUrl}textures/...`
    {
      const src = stripJsComments(fs.readFileSync(path.join(repoRoot, 'src/map/webglGlobe.ts'), 'utf8'));
      const re = /\$\{baseUrl\}(textures\/[^`'"\s)]+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        record('src/map/webglGlobe.ts', m[1]);
      }
      expect(referencedBySource.get('src/map/webglGlobe.ts')?.size ?? 0).toBeGreaterThanOrEqual(8);
    }

    // 4. src/map/renderer.ts -> fetch(`${this.mapBaseUrl}/...`)
    {
      const src = stripJsComments(fs.readFileSync(path.join(repoRoot, 'src/map/renderer.ts'), 'utf8'));
      const re = /\$\{this\.mapBaseUrl\}\/([^`'"\s)]+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        if (m[1].includes('${')) continue; // dynamic optional region-pack loop
        record('src/map/renderer.ts', `maps/${m[1]}`);
      }
      expect(referencedBySource.get('src/map/renderer.ts')?.size ?? 0).toBeGreaterThanOrEqual(7);
    }

    // 5. src/store/gameStore.ts -> resolvePublicUrl('...')
    {
      const src = stripJsComments(fs.readFileSync(path.join(repoRoot, 'src/store/gameStore.ts'), 'utf8'));
      const re = /resolvePublicUrl\(\s*['"]([^'"]+)['"]\s*\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        record('src/store/gameStore.ts', m[1]);
      }
      expect(referencedBySource.get('src/store/gameStore.ts')?.size ?? 0).toBeGreaterThanOrEqual(2);
    }

    // Assert every single referenced file exists on disk inside public/ and is non-empty
    const missing: string[] = [];
    let totalChecked = 0;

    for (const [sourceFile, relPaths] of referencedBySource) {
      for (const relPath of relPaths) {
        totalChecked++;
        const fullPath = path.join(publicDir, relPath);
        if (!fs.existsSync(fullPath)) {
          missing.push(`${sourceFile} -> public/${relPath} (MISSING)`);
          continue;
        }
        const stat = fs.statSync(fullPath);
        if (!stat.isFile() || stat.size <= 0) {
          missing.push(`${sourceFile} -> public/${relPath} (EMPTY OR NOT A FILE)`);
        }
      }
    }

    expect(totalChecked).toBeGreaterThanOrEqual(30);
    expect(missing, `Missing or empty public assets:\n${missing.join('\n')}`).toEqual([]);
  });
});
