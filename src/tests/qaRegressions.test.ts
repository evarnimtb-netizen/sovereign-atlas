import { describe, expect, it } from 'vitest';

import { ASIA_CAPITAL_BUILDING_BONUS, ASIA_POLITY_BY_KEY } from '../data/asiaPolities.ts';
import { BuildingId } from '../data/buildings.ts';
import { getCountryChronicle } from '../data/countryChronicles.ts';
import { COUNTRIES_1667, STATE_ENDOWMENTS_1667 } from '../data/scenario1667.ts';
import { COUNTRIES_1836, STATE_ENDOWMENTS_1836 } from '../data/scenario1836.ts';
import { mergeEurasiaGraphs, type AsiaGraphData } from '../map/eurasiaMerge.ts';
import { SimWasmBridge } from '../sim/wasmBridge.ts';
import type { EuropeGraphData } from '../types/map.ts';

interface NodeFsLike {
  readFileSync(fileUrl: URL): Uint8Array;
  readFileSync(fileUrl: URL, encoding: 'utf8'): string;
}

const WASM_URL = new URL('../../public/wasm/sim_core.wasm', import.meta.url);
const EUROPE_GRAPH_URL = new URL('../../public/maps/europe-graph.json', import.meta.url);
const ASIA_GRAPH_URL = new URL('../../public/maps/asia-graph.json', import.meta.url);

async function getNodeFs(): Promise<NodeFsLike> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsLike;
}

function popcount32(x: number): number {
  let v = x >>> 0;
  let c = 0;
  while (v !== 0) {
    v &= v - 1;
    c++;
  }
  return c;
}

describe('QA regression & acceptance guards (1836 parity, Asia ports, chronicles, Eurasia copy, WASM)', () => {
  it('removes anachronistic 1667 titles from COUNTRIES_1836 and aligns startingTechMask with techLevel', () => {
    expect(COUNTRIES_1667.length).toBe(398);
    expect(COUNTRIES_1836.length).toBe(398);

    const forbidden1836Names = [
      'Republic of Venice',
      'Republic of Genoa',
      'Republic of Ragusa',
      'Pingxi Feudatory',
      'Pingnan Feudatory',
      'Jingnan Feudatory',
      'Kingdom of Tungning',
    ];
    const names1836 = new Set(COUNTRIES_1836.map((c) => c.name));
    for (const stale of forbidden1836Names) {
      expect(names1836.has(stale), `COUNTRIES_1836 still uses anachronistic 1667 name "${stale}"`).toBe(false);
    }

    for (const c of COUNTRIES_1836) {
      if (c.techLevel >= 1) {
        expect(c.startingTechMask, `${c.key} techLevel=${c.techLevel} must have non-zero startingTechMask`).toBeGreaterThan(0);
      }
      if (c.techLevel >= 2) {
        const minTechs = ASIA_POLITY_BY_KEY.has(c.key) ? 14 : 10;
        expect(
          popcount32(c.startingTechMask),
          `${c.key} techLevel=${c.techLevel} should unlock >= ${minTechs} techs`,
        ).toBeGreaterThanOrEqual(minTechs);
      }
    }
  });

  it('seeds Asian PortDock endowments on verified asia-graph.json hubs with zero invalid Guangzhou/Banten keys', async () => {
    const fs = await getNodeFs();
    const euGraph = JSON.parse(fs.readFileSync(EUROPE_GRAPH_URL, 'utf8')) as EuropeGraphData;
    const asiaGraph = JSON.parse(fs.readFileSync(ASIA_GRAPH_URL, 'utf8')) as AsiaGraphData;
    const { graph: merged } = mergeEurasiaGraphs(euGraph, asiaGraph, 0);
    const validStateNames = new Set(merged.states.map((s) => s.name));

    for (const invalidKey of ['Guangzhou', 'Banten']) {
      expect(invalidKey in STATE_ENDOWMENTS_1667, `Invalid key "${invalidKey}" in STATE_ENDOWMENTS_1667`).toBe(false);
      expect(invalidKey in STATE_ENDOWMENTS_1836, `Invalid key "${invalidKey}" in STATE_ENDOWMENTS_1836`).toBe(false);
      expect(invalidKey in ASIA_CAPITAL_BUILDING_BONUS, `Invalid key "${invalidKey}" in ASIA_CAPITAL_BUILDING_BONUS`).toBe(false);
    }

    for (const key of Object.keys(STATE_ENDOWMENTS_1667)) {
      expect(validStateNames.has(key), `Unknown 1667 endowment state "${key}"`).toBe(true);
    }
    for (const key of Object.keys(STATE_ENDOWMENTS_1836)) {
      expect(validStateNames.has(key), `Unknown 1836 endowment state "${key}"`).toBe(true);
    }

    const requiredAsianPortHubs = [
      'Canton',
      'Tianjin',
      'Shanghai',
      'Ningbo',
      'Edo',
      'Osaka',
      'Nagasaki',
      'Surat',
      'Gujarat',
      'Bombay',
      'Calcutta',
      'Bangkok',
      'Muscat',
      'Batavia',
      'Manila',
    ];
    for (const hub of requiredAsianPortHubs) {
      expect(validStateNames.has(hub), `Missing state "${hub}" in asia-graph.json`).toBe(true);
      const e1667 = STATE_ENDOWMENTS_1667[hub];
      const e1836 = STATE_ENDOWMENTS_1836[hub];
      expect(e1667, `Missing 1667 endowment for Asian port hub "${hub}"`).toBeDefined();
      expect(e1836, `Missing 1836 endowment for Asian port hub "${hub}"`).toBeDefined();
      const port1667 = e1667!.buildings.find((b) => b.buildingId === BuildingId.PortDock);
      const port1836 = e1836!.buildings.find((b) => b.buildingId === BuildingId.PortDock);
      expect(port1667?.level ?? 0, `Missing 1667 PortDock on "${hub}"`).toBeGreaterThanOrEqual(1);
      expect(port1836?.level ?? 0, `Missing 1836 PortDock on "${hub}"`).toBeGreaterThanOrEqual(1);
    }
  });

  it('provides bespoke Asian historical chronicles and updated 1836 dossiers without Eurocentric fallback copy', () => {
    const fallback = getCountryChronicle('__unknown_polity_key__', '1667');
    expect(fallback.prose).not.toMatch(/\bEurope(an)?\b/i);

    const asianKeys = [
      'qing',
      'tokugawa',
      'mughal',
      'maratha',
      'joseon',
      'safavid',
      'ayutthaya',
      'dai_viet_trinh',
      'toungoo',
      'oman',
      'banten',
      'aceh',
      'manila',
      'kazakh',
      'tibet',
      'mysore',
      'bengal',
    ];
    const seenProse = new Set<string>();
    for (const key of asianKeys) {
      const ch = getCountryChronicle(key, '1667');
      expect(ch.prose.length, `empty chronicle for ${key}`).toBeGreaterThan(40);
      expect(ch.prose, `${key} fell back to DEFAULT_CHRONICLE`).not.toBe(fallback.prose);
      expect(seenProse.has(ch.prose), `duplicate chronicle prose for ${key}`).toBe(false);
      seenProse.add(ch.prose);
    }

    expect(getCountryChronicle('venice', '1836').prose).not.toMatch(/Most Serene Republic/i);
    expect(getCountryChronicle('ragusa', '1836').prose).not.toMatch(/Republic of Ragusa/i);
  });

  it('removes Eurocentric UI copy leaks and Side Panel dev jargon across React panels', async () => {
    const fs = await getNodeFs();
    const checks: Array<{ rel: string; forbidden: RegExp[] }> = [
      { rel: '../App.tsx', forbidden: [/\bSide Panels?\b/] },
      {
        rel: '../ui/LobbyScreen.tsx',
        forbidden: [/Click any European Realm/i, /Pick a random European polity/i],
      },
      {
        rel: '../ui/LedgerPanel.tsx',
        forbidden: [
          /Top European Powers/i,
          /European Rank/i,
          /European powers rankings/i,
          /European Powers Ledger/i,
          /Filter European ledger/i,
          /\bEuropean Powers\b/,
        ],
      },
      {
        rel: '../ui/DiplomacyPanel.tsx',
        forbidden: [/Search any European realm/i, /Filter European powers/i],
      },
      { rel: '../ui/StateInspector.tsx', forbidden: [/Click any European province/i] },
      { rel: '../ui/TopBar.tsx', forbidden: [/Ranks your standing in Europe/i] },
      { rel: '../ui/AlertBar.tsx', forbidden: [/across Europe\./i] },
      { rel: '../ui/WarRoomPanel.tsx', forbidden: [/Europe Is at Peace/i] },
      { rel: '../ui/TimeTelegraph.tsx', forbidden: [/across Europe\./i] },
    ];

    for (const { rel, forbidden } of checks) {
      const raw = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
      const content = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const re of forbidden) {
        expect(content, `${rel} matched forbidden copy ${re}`).not.toMatch(re);
      }
    }
  });

  it('localizes WASM leader pool to player culture and preserves Asia PortDock & Save/Load KPIs on full Eurasia map', async () => {
    const fs = await getNodeFs();
    const wasmBytes = fs.readFileSync(WASM_URL);
    const euGraph = JSON.parse(fs.readFileSync(EUROPE_GRAPH_URL, 'utf8')) as EuropeGraphData;
    const asiaGraph = JSON.parse(fs.readFileSync(ASIA_GRAPH_URL, 'utf8')) as AsiaGraphData;
    const { graph: merged } = mergeEurasiaGraphs(euGraph, asiaGraph, 0);

    const qingIdx = COUNTRIES_1667.findIndex((c) => c.key === 'qing');
    expect(qingIdx).toBeGreaterThanOrEqual(28);
    const cantonState = merged.states.find((s) => s.name === 'Canton');
    expect(cantonState).toBeDefined();

    const bridge = await SimWasmBridge.loadFromBytes(wasmBytes);
    bridge.initScenario(merged, qingIdx, 1667, '1667');
    expect(bridge.countryCount).toBe(398);
    expect(bridge.stateCount).toBe(merged.states.length);

    for (let w = 0; w < 6; w++) {
      bridge.stepWeek();
    }

    // Qing/Canton must have PortDock > 0
    const cantonInsp = bridge.getStateInspector(cantonState!.id);
    const portSlot = cantonInsp.buildings.find((b) => b.buildingId === BuildingId.PortDock);
    expect(portSlot?.level ?? 0).toBeGreaterThanOrEqual(1);

    // Hiring pool for Qing must be localized (no foreign European surname leakage like Potemkin / de Aragon)
    const leaders = bridge.getLeaders(qingIdx);
    for (const candidate of leaders.pool) {
      expect(candidate.name).not.toMatch(/Potemkin|de Aragon|Bakhtiari|Colbert|Wellington/i);
    }

    // Save Qing 1667, overwrite live WASM with 1836 England, reload Qing 1667
    const qingSnap = bridge.getSnapshot(1, true);
    const qingSave = bridge.save();

    bridge.initScenario(merged, 4, 1836, '1836');
    for (let w = 0; w < 8; w++) {
      bridge.stepWeek();
    }
    expect(bridge.getBookmark()).toBe('1836');
    expect(bridge.getPlayerCountryId()).toBe(4);

    expect(bridge.load(qingSave)).toBe(true);
    expect(bridge.getPlayerCountryId()).toBe(qingIdx);
    expect(bridge.getBookmark()).toBe('1667');
    expect(bridge.totalWeeks).toBe(6);

    const restored = bridge.getSnapshot(1, true);
    expect(restored.country.weeklyBalance).toBeCloseTo(qingSnap.country.weeklyBalance, 3);
    expect(restored.country.gdp).toBeCloseTo(qingSnap.country.gdp, 3);
    expect(restored.country.legitimacy).toBeCloseTo(qingSnap.country.legitimacy, 4);
  });
});
