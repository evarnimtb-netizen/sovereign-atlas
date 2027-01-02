import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../data/buildings.ts';
import { GOOD_COUNT, GOODS } from '../data/goods.ts';
import { LAW_CATEGORY_COUNT_V9, LAW_DOMAINS, LAW_GROUPS_16 } from '../data/laws.ts';
import { fmtSignedMoney } from '../store/gameStore.ts';

async function getNodeFs(): Promise<{
  readFileSync: (url: URL, enc: 'utf8') => string;
  readdirSync: (url: URL) => string[];
}> {
  const spec = 'node:' + 'fs';
  return (await import(/* @vite-ignore */ spec)) as {
    readFileSync: (url: URL, enc: 'utf8') => string;
    readdirSync: (url: URL) => string[];
  };
}

describe('UI polish, laws & catalog integrity audit', () => {
  it('covers all 16 law categories cleanly with zero ASCII minus signs in effect chips', () => {
    expect(LAW_GROUPS_16.length).toBe(LAW_CATEGORY_COUNT_V9);
    const domainIds = LAW_DOMAINS.flatMap((d) => d.lawIds).sort((a, b) => a - b);
    expect(domainIds).toEqual(Array.from({ length: LAW_CATEGORY_COUNT_V9 }, (_, i) => i));

    for (const grp of LAW_GROUPS_16) {
      for (const opt of grp.options) {
        expect(opt.summary).not.toMatch(/\(-[0-9]/);
        for (const eff of opt.effects) {
          expect(eff.label, `${grp.key}.${opt.key}: ${eff.label}`).not.toMatch(/^-[A-Za-z0-9]/);
          expect(eff.label, `${grp.key}.${opt.key}: ${eff.label}`).not.toMatch(/\bto -[0-9]+%/);
        }
      }
    }
  });

  it('keeps balanced tariffs historically attributed to Zollverein, not Cobden-Chevalier', () => {
    const tradePolicy = LAW_GROUPS_16[3];
    const balanced = tradePolicy.options.find((o) => o.key === 'balanced_tariffs');
    expect(balanced).toBeDefined();
    expect(balanced!.summary).toMatch(/Zollverein/i);
    expect(balanced!.summary).not.toMatch(/Cobden-Chevalier/i);
  });

  it('keeps the 68-good and building catalogs contiguous with positive base values', () => {
    expect(GOODS.length).toBe(GOOD_COUNT);
    GOODS.forEach((g, idx) => {
      expect(g.id).toBe(idx);
      expect(g.basePrice).toBeGreaterThan(0);
      expect(g.name.length).toBeGreaterThan(0);
    });
    BUILDINGS.forEach((b, idx) => {
      expect(b.id).toBe(idx);
      expect(b.constructionCost).toBeGreaterThan(0);
      expect(b.pms.length).toBeGreaterThan(0);
    });
  });

  it('formats signed money cleanly across pounds, FX credits, zero, and NaN', () => {
    expect(fmtSignedMoney(-1, '£', '/wk')).toBe('−£1/wk');
    expect(fmtSignedMoney(-0.4, '£', '/wk')).toBe('£0/wk');
    expect(fmtSignedMoney(0.4, '₠')).toBe('₠0');
    expect(fmtSignedMoney(-420, '₠')).toBe('−₠420');
    expect(fmtSignedMoney(420, '₠', '/wk')).toBe('+₠420/wk');
    expect(fmtSignedMoney(Number.POSITIVE_INFINITY, '£')).toBe('£0');
  });

  it('keeps modular stylesheets free of sub-10px unreadable font sizes', async () => {
    const fs = await getNodeFs();
    const files = [
      '../styles/politics-diplo.css',
      '../styles/folios-modals.css',
      '../styles/hud-chrome.css',
      '../styles/econ-panels.css',
      '../styles/game-chrome.css',
    ];
    for (const rel of files) {
      const text = fs.readFileSync(new URL(rel, import.meta.url), 'utf8') as string;
      expect(text, rel).not.toMatch(/font-size:\s*[0-9](\.[0-9]+)?px/);
    }
  });

  it('prevents broken £- / ₠- / ASCII -£ currency templates across audited UI components', async () => {
    const fs = await getNodeFs();
    const uiDirUrl = new URL('../ui/', import.meta.url);
    const files = (fs.readdirSync(uiDirUrl) as string[]).filter(
      (f: string) => f.endsWith('.tsx') && f !== 'DiplomacyPanel.tsx',
    );
    for (const f of files) {
      const text = fs.readFileSync(new URL(f, uiDirUrl), 'utf8') as string;
      // Forbid `${cond ? '+' : ''}[£₠]${fmtMoney(` (produces `£-12` / `₠-12`)
      expect(text, f).not.toMatch(/\$\{[^}]*\?\s*'\+'\s*:\s*''\}[£₠]\$\{fmtMoney\(/);
      // Forbid ASCII hyphen before £ / ₠ when paired with fmtMoney
      expect(text, f).not.toMatch(/-[£₠]\$\{fmtMoney\(/);
    }
  });

  it('preserves high-contrast active folio tab styling across all 5 era skins and fixes modern-bakelite selector', async () => {
    const fs = await getNodeFs();
    const gameChrome = fs.readFileSync(new URL('../styles/game-chrome.css', import.meta.url), 'utf8');
    const atlasCss = fs.readFileSync(new URL('../styles/atlas.css', import.meta.url), 'utf8');

    // No blanket `color: ... !important;` inside any `.folio-tab-btn.active` rule that overrides dark-tab skins
    const activeTabBlocks = gameChrome.match(/[^\n{}]*\.folio-tab-btn\.active\s*\{[^}]*\}/g) ?? [];
    expect(activeTabBlocks.length).toBeGreaterThanOrEqual(1);
    for (const block of activeTabBlocks) {
      expect(block, block).not.toMatch(/color\s*:\s*[^;]*!important/i);
    }
    expect(gameChrome).toMatch(/\[data-skin=['"]victorian-monarchy['"]\]\s+\.folio-tab-btn\.active\s*\{[^}]*color\s*:/);
    expect(gameChrome).toMatch(/\[data-skin=['"]vanguard-steel['"]\]\s+\.folio-tab-btn\.active\s*\{[^}]*color\s*:/);
    expect(gameChrome).toMatch(/\[data-skin=['"]modern-bakelite['"]\]\s+\.folio-tab-btn\.active\s*\{[^}]*color\s*:/);

    // Fix typo `[data-skin="modern"]` -> `[data-skin="modern-bakelite"]`
    expect(atlasCss).not.toMatch(/\[data-skin=['"]modern['"]\]/);
    expect(atlasCss).toMatch(/\[data-skin=['"]modern-bakelite['"]\]/);
  });

  it('keeps UI/map code free of Side Panel dev jargon, pool generals in WarRoom, <64 flag cap, and inline yearHint', async () => {
    const fs = await getNodeFs();
    const appTsx = fs.readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    const warRoomTsx = fs.readFileSync(new URL('../ui/WarRoomPanel.tsx', import.meta.url), 'utf8');
    const topBarTsx = fs.readFileSync(new URL('../ui/TopBar.tsx', import.meta.url), 'utf8');
    const rendererTs = fs.readFileSync(new URL('../map/renderer.ts', import.meta.url), 'utf8');

    expect(stripComments(appTsx)).not.toMatch(/\bSide Panels?\b/);
    expect(warRoomTsx).not.toMatch(/\[\.\.\.cabinet,\s*\.\.\.pool\]/);
    expect(rendererTs).not.toMatch(/for\s*\(\s*let\s+cid\s*=\s*0\s*;\s*cid\s*<\s*64\b/);
    expect(rendererTs).toMatch(/sampleTerrainRadialBoost[\s\S]{0,450}asiaTerrain/);
    expect(topBarTsx).not.toMatch(/·\s*\{techEra\.yearHint\}/);
  });
});

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
}
