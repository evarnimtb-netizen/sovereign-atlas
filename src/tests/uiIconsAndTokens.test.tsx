import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

interface NodeFsLike {
  existsSync(fileUrl: URL): boolean;
}

async function getNodeFs(): Promise<NodeFsLike> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsLike;
}

import { BUILDINGS, BUILDING_COUNT } from '../data/buildings.ts';
import { GOODS, GOOD_COUNT } from '../data/goods.ts';
import { LAW_DOMAINS, LAW_GROUPS_16 } from '../data/laws.ts';
import { HISTORICAL_MONUMENTS } from '../data/monuments.ts';
import {
  ENVOY_TASKS,
  INTEREST_GROUPS,
  PERSONAL_IDEOLOGIES,
  PROFESSIONS,
} from '../data/politics.ts';
import { TECH_TREE, TECH_COUNT } from '../data/techTree.ts';
import {
  PROVINCE_BANNER_KEYS,
  resolveSettlementTier,
} from '../ui/ProvinceSceneArt.tsx';
import {
  ACTIVIST_ICON_KEYS,
  ActivistIcon,
  BuildingIcon,
  BuildingIconSvg,
  EnvoyTaskIcon,
  GoodIcon,
  GoodIconSvg,
  IgEmblem,
  IgEmblemSvg,
  LAW_DOMAIN_KEYS,
  LAW_ICON_KEYS,
  LENS_ICON_KEYS,
  LawCategoryIcon,
  LawCategoryIconSvg,
  LawDomainIcon,
  LensIcon,
  MAP_MODE_ICON_KEYS,
  MapModeIcon,
  MonumentIcon,
  PersonalIdeologyIcon,
  ProfessionIcon,
  ProfessionIconSvg,
  RAIL_TAB_KEYS,
  RailTabIcon,
  STANCE_SEAL_KEYS,
  StanceSealIcon,
  TECH_DISCIPLINE_KEYS,
  TechDisciplineIcon,
  TechIcon,
  UI_ICON_NAMES,
  UiIcon,
} from '../ui/icons/index.tsx';
import {
  EmptyActionState,
  FlowStrip,
  MetricChip,
  PriceHeatBar,
  ThresholdBar,
} from '../ui/primitives/index.ts';

function assertValidSvg(html: string, label: string) {
  expect(html, `${label} must contain <svg`).toContain('<svg');
  expect(html, `${label} must use 24x24 viewBox`).toContain('viewBox="0 0 24 24"');
  expect(
    /<(path|circle|rect|polygon|ellipse|line)\b/.test(html),
    `${label} must render at least one vector primitive`,
  ).toBe(true);
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

describe('Stage 1 UI Icon Library, Primitives & Contrast Guardrails', () => {
  it('removes dead src/ui/MapModeDock.tsx cleanly', async () => {
    const fs = await getNodeFs();
    const deadUrl = new URL('../ui/MapModeDock.tsx', import.meta.url);
    expect(fs.existsSync(deadUrl)).toBe(false);
  });

  it('covers 100% of Trade Goods (36) with medallion PNGs on disk + unique SVG fallbacks', async () => {
    expect(GOODS.length).toBe(GOOD_COUNT);
    const fs = await getNodeFs();
    const tradeRailUrl = new URL('../../public/assets/ui/icons/icon-trade.webp', import.meta.url);
    expect(fs.existsSync(tradeRailUrl), 'public/assets/ui/icons/icon-trade.webp must exist').toBe(true);

    const seenSvg = new Set<string>();
    const seenPng = new Set<string>();
    for (const g of GOODS) {
      const pngUrl = new URL(`../../public/assets/ui/goods/good_${g.key}.webp`, import.meta.url);
      expect(
        fs.existsSync(pngUrl),
        `public/assets/ui/goods/good_${g.key}.webp must exist on disk`,
      ).toBe(true);

      const pngHtml = renderToStaticMarkup(<GoodIcon goodId={g.id} size={18} />);
      expect(pngHtml, `Good ${g.id} (${g.name}) default must render <img>`).toContain('<img');
      expect(pngHtml, `Good ${g.id} (${g.name}) must point to good_${g.key}.webp`).toContain(
        `assets/ui/goods/good_${g.key}.webp`,
      );
      seenPng.add(pngHtml);

      const svgHtml = renderToStaticMarkup(<GoodIcon goodId={g.id} size={18} variant="svg" />);
      assertValidSvg(svgHtml, `Good ${g.id} (${g.name}) SVG fallback`);
      seenSvg.add(svgHtml);

      const directSvg = renderToStaticMarkup(<GoodIconSvg goodId={g.id} size={18} />);
      assertValidSvg(directSvg, `GoodIconSvg ${g.id} (${g.name})`);
    }
    expect(seenPng.size).toBe(GOOD_COUNT);
    expect(seenSvg.size).toBe(GOOD_COUNT);
  });

  it('covers 100% of Buildings (27) with medallion PNGs on disk + unique SVG fallbacks', async () => {
    expect(BUILDINGS.length).toBe(BUILDING_COUNT);
    const fs = await getNodeFs();
    const seenPng = new Set<string>();
    const seenSvg = new Set<string>();
    for (const b of BUILDINGS) {
      const pngUrl = new URL(`../../public/assets/ui/buildings/bld_${b.key}.webp`, import.meta.url);
      expect(
        fs.existsSync(pngUrl),
        `public/assets/ui/buildings/bld_${b.key}.webp must exist on disk`,
      ).toBe(true);

      const pngHtml = renderToStaticMarkup(<BuildingIcon buildingId={b.id} size={24} />);
      expect(pngHtml, `Building ${b.id} (${b.name}) default must render <img>`).toContain('<img');
      expect(pngHtml, `Building ${b.id} (${b.name}) must point to bld_${b.key}.webp`).toContain(
        `assets/ui/buildings/bld_${b.key}.webp`,
      );
      seenPng.add(pngHtml);

      const svgHtml = renderToStaticMarkup(
        <BuildingIcon buildingId={b.id} size={24} variant="svg" />,
      );
      assertValidSvg(svgHtml, `Building ${b.id} (${b.name}) SVG fallback`);
      seenSvg.add(svgHtml);

      const directSvg = renderToStaticMarkup(<BuildingIconSvg buildingId={b.id} size={24} />);
      assertValidSvg(directSvg, `BuildingIconSvg ${b.id} (${b.name})`);
    }
    expect(seenPng.size).toBe(BUILDING_COUNT);
    expect(seenSvg.size).toBe(BUILDING_COUNT);
  });

  it('covers 100% of Professions (12), IGs (8+crown), Activists/Seals (8), Personal Ideologies (12), and Envoy Tasks (7)', async () => {
    const fs = await getNodeFs();

    const profPngSeen = new Set<string>();
    const profSvgSeen = new Set<string>();
    for (const p of PROFESSIONS) {
      const pngUrl = new URL(`../../public/assets/ui/pops/pop_${p.key}.webp`, import.meta.url);
      expect(fs.existsSync(pngUrl), `public/assets/ui/pops/pop_${p.key}.webp must exist`).toBe(true);

      const pngHtml = renderToStaticMarkup(<ProfessionIcon professionId={p.id} size={24} />);
      expect(pngHtml, `Profession ${p.id} default must render <img>`).toContain('<img');
      expect(pngHtml).toContain(`assets/ui/pops/pop_${p.key}.webp`);
      profPngSeen.add(pngHtml);

      const svgHtml = renderToStaticMarkup(
        <ProfessionIcon professionId={p.id} size={16} variant="svg" />,
      );
      assertValidSvg(svgHtml, `Profession ${p.id} (${p.name}) SVG fallback`);
      profSvgSeen.add(svgHtml);
      assertValidSvg(
        renderToStaticMarkup(<ProfessionIconSvg professionId={p.id} size={16} />),
        `ProfessionIconSvg ${p.id}`,
      );
    }
    expect(profPngSeen.size).toBe(12);
    expect(profSvgSeen.size).toBe(12);

    const igPngSeen = new Set<string>();
    const igSvgSeen = new Set<string>();
    for (const ig of INTEREST_GROUPS) {
      const pngUrl = new URL(`../../public/assets/ui/igs/ig_${ig.key}.webp`, import.meta.url);
      expect(fs.existsSync(pngUrl), `public/assets/ui/igs/ig_${ig.key}.webp must exist`).toBe(true);

      const pngHtml = renderToStaticMarkup(<IgEmblem igId={ig.id} size={28} />);
      expect(pngHtml, `IG ${ig.id} default must render <img>`).toContain('<img');
      expect(pngHtml).toContain(`assets/ui/igs/ig_${ig.key}.webp`);
      igPngSeen.add(pngHtml);

      const svgHtml = renderToStaticMarkup(<IgEmblem igId={ig.id} bare size={18} variant="svg" />);
      assertValidSvg(svgHtml, `IG ${ig.id} (${ig.name}) SVG fallback`);
      igSvgSeen.add(svgHtml);
      assertValidSvg(
        renderToStaticMarkup(<IgEmblemSvg igId={ig.id} bare size={18} />),
        `IgEmblemSvg ${ig.id}`,
      );
    }
    expect(igPngSeen.size).toBe(8);
    expect(igSvgSeen.size).toBe(8);
    expect(
      fs.existsSync(new URL('../../public/assets/ui/igs/ig_crown.webp', import.meta.url)),
      'public/assets/ui/igs/ig_crown.webp must exist',
    ).toBe(true);

    const actSeen = new Set<string>();
    ACTIVIST_ICON_KEYS.forEach((key, idx) => {
      const pngUrl = new URL(`../../public/assets/ui/activists/act_${key}.webp`, import.meta.url);
      expect(fs.existsSync(pngUrl), `public/assets/ui/activists/act_${key}.webp must exist`).toBe(true);
      const html = renderToStaticMarkup(<ActivistIcon movementId={idx} size={34} />);
      expect(html).toContain('<img');
      expect(html).toContain(`assets/ui/activists/act_${key}.webp`);
      actSeen.add(html);
    });
    expect(actSeen.size).toBe(6);

    for (const kind of STANCE_SEAL_KEYS) {
      const pngUrl = new URL(`../../public/assets/ui/activists/act_${kind}.webp`, import.meta.url);
      expect(fs.existsSync(pngUrl), `public/assets/ui/activists/act_${kind}.webp must exist`).toBe(true);
      const html = renderToStaticMarkup(<StanceSealIcon kind={kind} size={20} />);
      expect(html).toContain('<img');
      expect(html).toContain(`assets/ui/activists/act_${kind}.webp`);
    }

    const ideoSeen = new Set<string>();
    for (const ideo of PERSONAL_IDEOLOGIES) {
      const html = renderToStaticMarkup(<PersonalIdeologyIcon ideologyId={ideo.id} size={14} />);
      assertValidSvg(html, `PersonalIdeology ${ideo.id} (${ideo.name})`);
      ideoSeen.add(html);
    }
    expect(ideoSeen.size).toBe(12);

    const envoySeen = new Set<string>();
    for (const task of ENVOY_TASKS) {
      const html = renderToStaticMarkup(<EnvoyTaskIcon taskMode={task.id} size={16} />);
      assertValidSvg(html, `EnvoyTask ${task.id} (${task.label})`);
      envoySeen.add(html);
    }
    expect(envoySeen.size).toBe(7);
  });

  it('covers all 16 unique Law Categories (PNG + SVG), 4 Law Domains, 9 Rail Icons, and 12 Province Banners', async () => {
    const fs = await getNodeFs();
    expect(LAW_GROUPS_16.length).toBe(16);
    expect(LAW_ICON_KEYS.length).toBe(16);

    const pngSeen = new Set<string>();
    const svgSeen = new Set<string>();
    for (const grp of LAW_GROUPS_16) {
      const pngUrl = new URL(`../../public/assets/ui/laws/law_${grp.icon}.webp`, import.meta.url);
      expect(fs.existsSync(pngUrl), `public/assets/ui/laws/law_${grp.icon}.webp must exist`).toBe(true);

      const pngHtml = renderToStaticMarkup(<LawCategoryIcon icon={grp.icon} size={24} />);
      expect(pngHtml, `LawCategory ${grp.id} default must render <img>`).toContain('<img');
      expect(pngHtml).toContain(`assets/ui/laws/law_${grp.icon}.webp`);
      pngSeen.add(pngHtml);

      const svgHtml = renderToStaticMarkup(
        <LawCategoryIcon icon={grp.icon} size={16} variant="svg" />,
      );
      assertValidSvg(svgHtml, `LawCategory ${grp.id} (${grp.icon}) SVG fallback`);
      svgSeen.add(svgHtml);
      assertValidSvg(
        renderToStaticMarkup(<LawCategoryIconSvg icon={grp.icon} size={16} />),
        `LawCategoryIconSvg ${grp.id}`,
      );
    }
    expect(pngSeen.size).toBe(16);
    expect(svgSeen.size).toBe(16);

    const railFiles = [
      'icon-state.webp',
      'icon-war.webp',
      'icon-journal.webp',
      'icon-diplo.webp',
      'icon-econ.webp',
      'icon-trade.webp',
      'icon-pol.webp',
      'icon-tech.webp',
      'icon-ledger.webp',
    ];
    for (const f of railFiles) {
      expect(
        fs.existsSync(new URL(`../../public/assets/ui/icons/${f}`, import.meta.url)),
        `public/assets/ui/icons/${f} must exist`,
      ).toBe(true);
    }

    expect(PROVINCE_BANNER_KEYS.length).toBe(12);
    for (const key of PROVINCE_BANNER_KEYS) {
      const f = `prov_${key}.webp`;
      expect(
        fs.existsSync(new URL(`../../public/assets/ui/provinces/${f}`, import.meta.url)),
        `public/assets/ui/provinces/${f} must exist`,
      ).toBe(true);
    }

    // Verify 5-tier European settlement hierarchy (zero "Grand City" anywhere)
    const oldCastile = resolveSettlementTier({ population: 237_800, buildingCount: 2, isCapital: false, lon: -4.7 });
    expect(oldCastile.label).toBe('Village');
    const khutor = resolveSettlementTier({ population: 95_000, buildingCount: 1, isCapital: false, lon: 31.2 });
    expect(khutor.label).toBe('Khutor');
    const hamlet = resolveSettlementTier({ population: 95_000, buildingCount: 1, isCapital: false, lon: 2.1 });
    expect(hamlet.label).toBe('Hamlet');
    const marketTown = resolveSettlementTier({ population: 420_000, buildingCount: 5, isCapital: false, lon: 8.5 });
    expect(marketTown.label).toBe('Market Town');
    const walledCity = resolveSettlementTier({ population: 890_000, buildingCount: 9, isCapital: false, lon: 11.3 });
    expect(walledCity.label).toBe('Walled City');
    const capital = resolveSettlementTier({ population: 980_000, buildingCount: 12, isCapital: true, lon: 2.35 });
    expect(capital.label).toBe('Imperial Capital');
    expect(capital.label).not.toBe('Grand City');

    const domainSeen = new Set<string>();
    for (const dom of LAW_DOMAIN_KEYS) {
      const html = renderToStaticMarkup(<LawDomainIcon domain={dom} size={14} />);
      assertValidSvg(html, `LawDomain ${dom}`);
      domainSeen.add(html);
    }
    expect(domainSeen.size).toBe(LAW_DOMAINS.length + 1);
  });

  it('covers 100% of Tech Tree (30) + Disciplines (3) and Historical Monuments (26)', () => {
    expect(TECH_TREE.length).toBe(TECH_COUNT);
    const techSeen = new Set<string>();
    for (const t of TECH_TREE) {
      const html = renderToStaticMarkup(<TechIcon techId={t.id} size={16} />);
      assertValidSvg(html, `Tech ${t.id} (${t.name})`);
      techSeen.add(html);
    }
    expect(techSeen.size).toBe(TECH_COUNT);

    for (const br of TECH_DISCIPLINE_KEYS) {
      const html = renderToStaticMarkup(<TechDisciplineIcon branch={br} size={16} />);
      assertValidSvg(html, `TechDiscipline ${br}`);
    }

    expect(HISTORICAL_MONUMENTS.length).toBe(26);
    for (const mon of HISTORICAL_MONUMENTS) {
      const html = renderToStaticMarkup(
        <MonumentIcon monumentId={mon.id} archetype={mon.archetype} size={16} />,
      );
      assertValidSvg(html, `Monument ${mon.id} (${mon.name})`);
    }
  });

  it('covers all 10 Map Modes, 2 Lenses, 9 Rail Tabs, and core UiIcons', () => {
    const modeSeen = new Set<string>();
    for (const mode of MAP_MODE_ICON_KEYS) {
      const html = renderToStaticMarkup(<MapModeIcon mode={mode} size={16} />);
      assertValidSvg(html, `MapMode ${mode}`);
      modeSeen.add(html);
    }
    expect(modeSeen.size).toBe(10);

    for (const lens of LENS_ICON_KEYS) {
      assertValidSvg(renderToStaticMarkup(<LensIcon lens={lens} size={16} />), `Lens ${lens}`);
    }

    const railSeen = new Set<string>();
    for (const tab of RAIL_TAB_KEYS) {
      const html = renderToStaticMarkup(<RailTabIcon tab={tab} size={20} />);
      assertValidSvg(html, `RailTab ${tab}`);
      railSeen.add(html);
    }
    expect(railSeen.size).toBe(9);

    for (const name of UI_ICON_NAMES) {
      assertValidSvg(renderToStaticMarkup(<UiIcon name={name} size={16} />), `UiIcon ${name}`);
    }
  });

  it('enforces WCAG 2.1 >= 4.5:1 contrast on all 12 Personal Ideology pill colors', () => {
    for (const ideo of PERSONAL_IDEOLOGIES) {
      const ratio = contrastRatio('#fffaf0', ideo.color);
      expect(
        ratio,
        `Ideology ${ideo.name} (${ideo.color}) contrast vs #fffaf0 is ${ratio.toFixed(2)}:1 (< 4.5:1)`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('renders all 5 shared UI primitives cleanly', () => {
    const chipHtml = renderToStaticMarkup(
      <MetricChip icon="treasury" label="Balance" value="+167" unit="£/wk" tone="pos" />,
    );
    expect(chipHtml).toContain('metric-chip-pos');
    expect(chipHtml).toContain('+167');

    const flowHtml = renderToStaticMarkup(
      <FlowStrip
        inputs={[{ goodId: 1, amount: 2 }]}
        outputs={[{ goodId: 8, amount: 3 }]}
        cashWeekly={14.5}
      />,
    );
    expect(flowHtml).toContain('flow-strip');
    expect(flowHtml).toContain('+£14.5/w');

    const heatHtml = renderToStaticMarkup(<PriceHeatBar deltaRatio={0.36} showLabel />);
    expect(heatHtml).toContain('is-shortage');
    expect(heatHtml).toContain('+36%');

    const barHtml = renderToStaticMarkup(<ThresholdBar value={82} ariaLabel="Legitimacy" />);
    expect(barHtml).toContain('threshold-tone-pos');
    expect(barHtml).toContain('width:82%');

    const emptyHtml = renderToStaticMarkup(
      <EmptyActionState
        icon="war"
        title="At Peace"
        hint="Use Diplomacy to start a play."
        actionLabel="Open Diplomacy"
        onAction={() => {}}
      />,
    );
    expect(emptyHtml).toContain('empty-action-state');
    expect(emptyHtml).toContain('Open Diplomacy');
  });
});
