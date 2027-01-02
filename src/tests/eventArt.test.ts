import { describe, expect, it } from 'vitest';
import { EVENT_KIND_ART } from '../data/eventArt.ts';

interface FsLike {
  existsSync(p: string): boolean;
}
interface PathLike {
  resolve(...parts: string[]): string;
  join(...parts: string[]): string;
}

describe('EVENT_KIND_ART bespoke oil painting coverage', () => {
  it('maps all 4 core decrees and all 100 catalog events (10..=109) to existing WebP files', async () => {
    const fsModName = 'node:fs';
    const pathModName = 'node:path';
    const fs = (await import(/* @vite-ignore */ fsModName)) as FsLike;
    const path = (await import(/* @vite-ignore */ pathModName)) as PathLike;
    const proc = (globalThis as { process?: { cwd(): string } }).process;
    const publicDir = path.resolve(proc ? proc.cwd() : '.', 'public');
    const uniqueFiles = new Set<string>();

    for (let k = 0; k <= 3; k++) {
      const rel = EVENT_KIND_ART[k];
      expect(rel, `missing art for core decree kind=${k}`).toBeTruthy();
      expect(fs.existsSync(path.join(publicDir, rel)), `missing file: ${rel}`).toBe(true);
      uniqueFiles.add(rel);
    }

    for (let k = 10; k <= 109; k++) {
      const rel = EVENT_KIND_ART[k];
      expect(rel, `missing art for catalog event kind=${k}`).toBeTruthy();
      expect(fs.existsSync(path.join(publicDir, rel)), `missing file: ${rel}`).toBe(true);
      uniqueFiles.add(rel);
    }

    for (let k = 110; k <= 117; k++) {
      const rel = EVENT_KIND_ART[k];
      expect(rel, `missing art for universal Eurasian event kind=${k}`).toBeTruthy();
      expect(rel.startsWith('assets/ui/'), `unexpected art root for kind=${k}: ${rel}`).toBe(true);
      expect(fs.existsSync(path.join(publicDir, rel)), `missing file: ${rel}`).toBe(true);
      uniqueFiles.add(rel);
    }

    for (let k = 120; k <= 137; k++) {
      const rel = EVENT_KIND_ART[k];
      expect(rel, `missing art for crisis chain Stage II variant kind=${k}`).toBeTruthy();
      expect(fs.existsSync(path.join(publicDir, rel)), `missing file: ${rel}`).toBe(true);
      uniqueFiles.add(rel);
    }

    for (let k = 140; k <= 145; k++) {
      const rel = EVENT_KIND_ART[k];
      expect(rel, `missing art for crisis chain Stage III climax kind=${k}`).toBeTruthy();
      expect(fs.existsSync(path.join(publicDir, rel)), `missing file: ${rel}`).toBe(true);
      uniqueFiles.add(rel);
    }

    expect(uniqueFiles.size).toBeGreaterThanOrEqual(40);
  });
});
