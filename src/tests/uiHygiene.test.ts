import { describe, expect, it } from 'vitest';

interface DirentLike {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

interface NodeFsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string, encoding: 'utf8'): string;
  readdirSync(p: string, opts: { withFileTypes: true }): DirentLike[];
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

function collectFiles(
  fs: NodeFsLike,
  path: NodePathLike,
  dir: string,
  extensions: ReadonlySet<string>,
  recursive: boolean,
  out: string[] = [],
): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) collectFiles(fs, path, full, extensions, true, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (extensions.has(ext)) out.push(full);
    }
  }
  return out;
}

describe('Permanent UI Hygiene CI Guardrails', () => {
  it('keeps total inline style={{ count across src/App.tsx + src/ui/*.tsx strictly < 120', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const appPath = path.join(repoRoot, 'src/App.tsx');
    const uiDir = path.join(repoRoot, 'src/ui');
    const topUiTsx = collectFiles(fs, path, uiDir, new Set(['.tsx']), false);

    expect(topUiTsx.length).toBeGreaterThan(15);

    let totalInlineStyles = 0;
    const perFile: string[] = [];

    for (const filePath of [appPath, ...topUiTsx]) {
      const clean = stripJsComments(fs.readFileSync(filePath, 'utf8'));
      const count = (clean.match(/style=\{\{/g) ?? []).length;
      totalInlineStyles += count;
      if (count > 0) {
        perFile.push(`${path.relative(repoRoot, filePath)}: ${count}`);
      }
    }

    expect(
      totalInlineStyles,
      `Inline style={{ budget exceeded (${totalInlineStyles} >= 120):\n${perFile.join('\n')}`,
    ).toBeLessThan(120);
  });

  it('forbids raw Unicode icon stand-ins in src/ui/*.tsx (must use unified src/ui/icons/)', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const uiDir = path.join(repoRoot, 'src/ui');
    const uiTsxFiles = collectFiles(fs, path, uiDir, new Set(['.tsx']), true);

    expect(uiTsxFiles.length).toBeGreaterThan(15);

    // ⚙ ★ ⚖ ⚔ 🕊 🏛 📜 ⛵ ⚠ 🔒
    const bannedUnicodeRe = /[\u2699\u2605\u2696\u2694\u{1F54A}\u{1F3DB}\u{1F4DC}\u26F5\u26A0\u{1F512}]/gu;
    const violations: string[] = [];

    for (const filePath of uiTsxFiles) {
      const rel = path.relative(repoRoot, filePath);
      const clean = stripJsComments(fs.readFileSync(filePath, 'utf8'));
      const lines = clean.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const matches = lines[i].match(bannedUnicodeRe);
        if (matches) {
          violations.push(`${rel}:${i + 1} raw Unicode stand-in [${matches.join(', ')}]`);
        }
      }
    }

    expect(
      violations,
      `Found raw Unicode icon stand-ins in src/ui/:\n${violations.join('\n')}`,
    ).toEqual([]);
  });

  it('forbids leftover mana spendable/label strings (Authority, Bureaucracy) in src/ui/*.tsx', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const uiDir = path.join(repoRoot, 'src/ui');
    const topUiTsx = collectFiles(fs, path, uiDir, new Set(['.tsx']), false);

    expect(topUiTsx.length).toBeGreaterThan(15);

    const manaTermRe = /\b(Authority|Bureaucracy)\b/;
    const flavorQuoteLineRe = /^\s*quote\s*:/;
    const violations: string[] = [];

    for (const filePath of topUiTsx) {
      const rel = path.relative(repoRoot, filePath);
      const clean = stripJsComments(fs.readFileSync(filePath, 'utf8'));
      const lines = clean.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!manaTermRe.test(line)) continue;
        // Historical flavor epigraph quotes (e.g. EventModal) are not player-facing mana labels
        if (flavorQuoteLineRe.test(line)) continue;
        violations.push(`${rel}:${i + 1} leftover mana label/spendable: ${line.trim()}`);
      }
    }

    expect(
      violations,
      `Found leftover mana spendable/label strings in src/ui/*.tsx:\n${violations.join('\n')}`,
    ).toEqual([]);
  });

  it('forbids hardcoded root-relative /assets/ui/ paths in TS/TSX (must use import.meta.env.BASE_URL)', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const appPath = path.join(repoRoot, 'src/App.tsx');
    const uiDir = path.join(repoRoot, 'src/ui');
    const uiFiles = collectFiles(fs, path, uiDir, new Set(['.ts', '.tsx']), true);

    const hardcodedUiAssetRe = /(['"`])\/assets\/ui\//g;
    const violations: string[] = [];

    for (const filePath of [appPath, ...uiFiles]) {
      const rel = path.relative(repoRoot, filePath);
      const clean = stripJsComments(fs.readFileSync(filePath, 'utf8'));
      const lines = clean.split('\n');
      for (let i = 0; i < lines.length; i++) {
        hardcodedUiAssetRe.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = hardcodedUiAssetRe.exec(lines[i])) !== null) {
          violations.push(`${rel}:${i + 1} hardcoded root-relative UI asset "${match[0]}"`);
        }
      }
    }

    expect(
      violations,
      `Found hardcoded root-relative /assets/ui/ paths (breaks /sovereign-atlas/):\n${violations.join('\n')}`,
    ).toEqual([]);
  });

  it('ensures deprecated src/ui/MapModeDock.tsx does not exist and is not imported anywhere', async () => {
    const { fs, path, repoRoot } = await getNodeModules();
    const deadFilePath = path.join(repoRoot, 'src/ui/MapModeDock.tsx');
    expect(fs.existsSync(deadFilePath)).toBe(false);

    const srcDir = path.join(repoRoot, 'src');
    const srcFiles = collectFiles(fs, path, srcDir, new Set(['.ts', '.tsx']), true).filter(
      (p) => !p.includes(`${path.join(repoRoot, 'src/tests')}`),
    );
    const importers: string[] = [];
    for (const filePath of srcFiles) {
      const clean = stripJsComments(fs.readFileSync(filePath, 'utf8'));
      if (/\bMapModeDock\b/.test(clean)) {
        importers.push(path.relative(repoRoot, filePath));
      }
    }
    expect(importers, `Found dangling MapModeDock references: ${importers.join(', ')}`).toEqual([]);
  });
});
