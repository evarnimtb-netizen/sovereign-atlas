import { describe, expect, it } from 'vitest';

import { GOODS } from '../data/goods.ts';
import { COUNTRIES_1667 } from '../data/scenario1667.ts';
import { SimWasmBridge } from '../sim/wasmBridge.ts';
import { CommandOpcode, DiplomaticKind } from '../types/commands.ts';
import type { EuropeGraphData } from '../types/map.ts';
import { PARADOX_MAP_MODES, type BookmarkId } from '../types/sim.ts';

interface NodeFsLike {
  readFileSync(fileUrl: URL): Uint8Array;
  readFileSync(fileUrl: URL, encoding: 'utf8'): string;
}

const WASM_URL = new URL('../../public/wasm/sim_core.wasm', import.meta.url);
const GRAPH_URL = new URL('../../public/maps/europe-graph.json', import.meta.url);

async function getNodeFs(): Promise<NodeFsLike> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsLike;
}

async function loadGraph(): Promise<EuropeGraphData> {
  const fs = await getNodeFs();
  return JSON.parse(fs.readFileSync(GRAPH_URL, 'utf8')) as EuropeGraphData;
}

async function createInitializedBridge(
  seed = 1667,
  bookmark: BookmarkId = '1667',
): Promise<{
  bridge: SimWasmBridge;
  graph: EuropeGraphData;
}> {
  const fs = await getNodeFs();
  const wasmBytes = fs.readFileSync(WASM_URL);
  const bridge = await SimWasmBridge.loadFromBytes(wasmBytes);
  const graph = await loadGraph();
  bridge.initScenario(graph, 0, seed, bookmark);
  return { bridge, graph };
}

describe('WASM integration (real public/wasm/sim_core.wasm)', () => {
  it('initializes full 1667 Europe scenario and steps 52 weekly ticks cleanly', async () => {
    const { bridge, graph } = await createInitializedBridge(1667);

    expect(bridge.stateCount).toBe(graph.states.length);
    expect(bridge.stateCount).toBeGreaterThanOrEqual(260);
    expect(bridge.stateCount).toBeLessThanOrEqual(360);
    expect(bridge.countryCount).toBe(COUNTRIES_1667.length);
    expect(bridge.countryCount).toBe(398);
    expect(bridge.totalWeeks).toBe(0);

    for (let w = 0; w < 52; w++) {
      bridge.stepWeek();
    }
    expect(bridge.totalWeeks).toBe(52);

    const snap = bridge.getSnapshot(1, false);
    expect(snap.clock.totalWeeks).toBe(52);
    // 52 * 7 = 364 days -> Dec 31, 1667; week 53 crosses into 1668.
    expect(snap.clock.year).toBe(1667);
    expect(snap.clock.month).toBe(12);
    expect(Number.isFinite(snap.country.gdp)).toBe(true);
    expect(snap.country.gdp).toBeGreaterThan(0);
    expect(Number.isFinite(snap.country.treasury)).toBe(true);
    expect(Number.isFinite(snap.country.population)).toBe(true);
    expect(snap.country.population).toBeGreaterThan(0);
    expect(Number.isFinite(snap.country.sol)).toBe(true);
    expect(Number.isFinite(snap.country.literacy)).toBe(true);
    expect(snap.countriesCompact.length).toBe(bridge.countryCount);

    // Enriched v2 Nested-Tooltip breakdowns
    expect(snap.country.taxBreakdown).toBeDefined();
    expect(Number.isFinite(snap.country.taxBreakdown!.baseTax)).toBe(true);
    expect(Number.isFinite(snap.country.taxBreakdown!.taxWastePct)).toBe(true);
    expect(Number.isFinite(snap.country.taxBreakdown!.adminEfficiency)).toBe(true);
    expect(Number.isFinite(snap.country.taxBreakdown!.effectiveTax)).toBe(true);
    expect(Number.isFinite(snap.country.taxBreakdown!.tariffIncome)).toBe(true);
    expect(Number.isFinite(snap.country.taxBreakdown!.interestCost)).toBe(true);

    expect(snap.country.creditBreakdown).toBeDefined();
    expect(Number.isFinite(snap.country.creditBreakdown!.debtToGdp)).toBe(true);
    expect(Number.isFinite(snap.country.creditBreakdown!.baseRate)).toBe(true);
    expect(Number.isFinite(snap.country.creditBreakdown!.bankReduction)).toBe(true);
    expect(Number.isFinite(snap.country.creditBreakdown!.ministerReduction)).toBe(true);
    expect(Number.isFinite(snap.country.creditBreakdown!.turmoilPremium)).toBe(true);
    expect(Number.isFinite(snap.country.creditBreakdown!.effectiveApr)).toBe(true);

    // Market view & Victoria 3 bounded prices [-75%, +75%]
    const market = bridge.getMarket(0);
    expect(market.countryId).toBe(0);
    expect(market.goods.length).toBe(GOODS.length);
    for (const row of market.goods) {
      const base = GOODS[row.goodId].basePrice;
      expect(Number.isFinite(row.price)).toBe(true);
      expect(row.price).toBeGreaterThanOrEqual(0.25 * base - 1e-3);
      expect(row.price).toBeLessThanOrEqual(1.75 * base + 1e-3);
      expect(Number.isFinite(row.supply)).toBe(true);
      expect(Number.isFinite(row.demand)).toBe(true);
    }
  });

  it('executes all major commands and parses JSON inspector/politics/leader/war views', async () => {
    const { bridge } = await createInitializedBridge(4242);

    // 1. Queue building, swap PM, batch PM upgrade (opcode 22), set tax & tariff
    bridge.dispatchCommand({
      op: CommandOpcode.Build,
      countryId: 0,
      stateId: 0,
      buildingId: 15, // Road Depot
      levels: 1,
    });
    bridge.dispatchCommand({
      op: CommandOpcode.SetPM,
      countryId: 0,
      stateId: 0,
      buildingId: 0, // Grain Farm
      pmIndex: 1,
    });
    bridge.dispatchCommand({
      op: CommandOpcode.BatchSetBuildingPm,
      countryId: 0,
      buildingId: 0, // Grain Farm empire-wide
      pm: 1,
    });
    bridge.dispatchCommand({
      op: CommandOpcode.SetTaxRate,
      countryId: 0,
      rate: 0.2,
    });
    bridge.dispatchCommand({
      op: CommandOpcode.SetTariff,
      countryId: 0,
      goodId: 0,
      level: 0.05,
    });

    // 2. Open trade route & diplomatic trade pact
    bridge.dispatchCommand({
      op: CommandOpcode.AddTradeRoute,
      fromCountryId: 0,
      toCountryId: 2,
      goodId: 10,
      volume: 8,
    });
    bridge.dispatchCommand({
      op: CommandOpcode.CreateAgreement,
      countryA: 0,
      countryB: 2,
      kind: DiplomaticKind.TradePact,
    });

    // 3. Propose law enactment
    bridge.dispatchCommand({
      op: CommandOpcode.StartLawEnactment,
      countryId: 0,
      category: 5, // Bureaucracy
      targetLaw: 3, // Meritocratic
    });

    // 4. Hire a leader from the talent pool
    const leadersBefore = bridge.getLeaders(0);
    expect(leadersBefore.cabinet.length).toBeGreaterThan(0);
    if (leadersBefore.pool.length > 0) {
      bridge.dispatchCommand({
        op: CommandOpcode.HirePoolLeader,
        countryId: 0,
        leaderId: leadersBefore.pool[0].leaderId,
      });
    }

    // 5. Declare war & set theater stance
    bridge.dispatchCommand({
      op: CommandOpcode.DeclareWar,
      attackerId: 3, // France
      defenderId: 5, // Spain (contiguous border in graph)
      goalKind: 0,
      goalStateId: 32, // Flanders
    });

    const warBefore = bridge.getWarRoom();
    expect(warBefore.activeWars.length).toBeGreaterThanOrEqual(1);
    if (warBefore.theaters.length > 0) {
      bridge.dispatchCommand({
        op: CommandOpcode.SetTheaterPosture,
        theaterId: warBefore.theaters[0].theaterId,
        countryId: 3,
        posture: 1, // Advance
      });
    }

    for (let w = 0; w < 12; w++) {
      bridge.stepWeek();
    }

    // Verify State Inspector & 5-factor Richness breakdown JSON
    const inspector = bridge.getStateInspector(0);
    expect(inspector.stateId).toBe(0);
    expect(inspector.name.length).toBeGreaterThan(0);
    expect(inspector.ownerName.length).toBeGreaterThan(0);
    expect(Number.isFinite(inspector.gdp)).toBe(true);
    expect(Number.isFinite(inspector.gdpPerCapita)).toBe(true);
    expect(Number.isFinite(inspector.marketAccess)).toBe(true);
    expect(Number.isFinite(inspector.control)).toBe(true);
    expect(inspector.control).toBeGreaterThanOrEqual(0);
    expect(inspector.control).toBeLessThanOrEqual(1);
    expect(inspector.proximity).toBeDefined();
    expect(Number.isFinite(inspector.proximity!)).toBe(true);
    expect(inspector.proximity!).toBeGreaterThanOrEqual(0);
    expect(inspector.proximity!).toBeLessThanOrEqual(1);
    expect(inspector.marketBottleneck).toBeDefined();
    expect(inspector.marketBottleneck!.primaryIssue.length).toBeGreaterThan(0);
    expect(Number.isFinite(inspector.marketBottleneck!.suggestedBuildingId)).toBe(true);
    expect(Number.isFinite(inspector.marketBottleneck!.marketAccess)).toBe(true);
    expect(Number.isFinite(inspector.marketBottleneck!.infraBalance)).toBe(true);
    expect(Number.isFinite(inspector.marketBottleneck!.qualRatio)).toBe(true);
    expect(inspector.richness.factors.length).toBeGreaterThanOrEqual(4);
    for (const f of inspector.richness.factors) {
      expect(f.label.length).toBeGreaterThan(0);
      expect(Number.isFinite(f.value)).toBe(true);
      expect(Number.isFinite(f.share)).toBe(true);
    }
    expect(inspector.pops.length).toBe(12);
    expect(inspector.buildings.length).toBeGreaterThan(0);

    // Verify Politics view JSON (16 law groups in v9.0)
    const politics = bridge.getPolitics(0);
    expect(politics.countryId).toBe(0);
    expect(politics.laws.length).toBe(16);
    expect(politics.igs.length).toBe(8);
    expect(Number.isFinite(politics.legitimacy)).toBe(true);

    // Verify Market routes populated
    const market = bridge.getMarket(0);
    expect(market.routes.length).toBeGreaterThan(0);

    // Verify War Room JSON & peace close
    const warRoom = bridge.getWarRoom();
    expect(warRoom.activeWars.length).toBeGreaterThanOrEqual(1);
    bridge.dispatchCommand({
      op: CommandOpcode.OfferPeace,
      warId: warRoom.activeWars[0].warId,
      fromCountryId: 3,
      whitePeace: true,
    });
    const warAfter = bridge.getWarRoom();
    expect(warAfter.activeWars.length).toBe(0);
  });

  it('fills finite Float32Array buffers across all map modes', async () => {
    const { bridge } = await createInitializedBridge(1667);
    for (let w = 0; w < 8; w++) {
      bridge.stepWeek();
    }

    const modes = PARADOX_MAP_MODES;
    expect(modes.length).toBe(10);

    for (const mode of modes) {
      const buf = bridge.buildMapModeBuffers(mode);
      expect(buf.mode).toBe(mode);
      expect(buf.stateOwners).toBeInstanceOf(Int32Array);
      expect(buf.stateOwners.length).toBe(bridge.stateCount);
      expect(buf.stateMetric).toBeInstanceOf(Float32Array);
      expect(buf.stateMetric.length).toBe(bridge.stateCount);
      expect(Number.isFinite(buf.stateMetricMin)).toBe(true);
      expect(Number.isFinite(buf.stateMetricMax)).toBe(true);
      expect(buf.stateMetricMin).toBeLessThanOrEqual(buf.stateMetricMax);
      for (let i = 0; i < buf.stateMetric.length; i++) {
        expect(Number.isFinite(buf.stateMetric[i])).toBe(true);
      }
      expect(buf.activeArcs).toBeInstanceOf(Float32Array);
    }
  });

  it('boots 1836 Age of Steam bookmark with unlocked techs and visible rail edges', async () => {
    const { bridge } = await createInitializedBridge(1836, '1836');
    expect(bridge.getBookmark()).toBe('1836');
    bridge.stepWeek();

    const snap = bridge.getSnapshot(1, true);
    expect(snap.clock.year).toBe(1836);

    // Britain (id 4) starts 1836 industrialized with Era 0..2 techs unlocked
    const ukTech = bridge.getTechTree(4);
    expect(ukTech.nodes.length).toBe(30);
    expect(ukTech.unlockedMask).toBeGreaterThan(0);
    expect(ukTech.techLevel).toBeGreaterThanOrEqual(1);

    // Visible built railways immediately exported on 1836 globe
    const rails = bridge.getRailEdges();
    expect(rails).toBeInstanceOf(Float32Array);
    expect(rails.length).toBeGreaterThan(0);
    expect(rails.length % 2).toBe(0);
  });

  it('exercises v5 opcodes (23..28) and parses all 5 v5 JSON views cleanly', async () => {
    const { bridge } = await createInitializedBridge(2025, '1667');

    // SelectTech (23) -> root tech 0
    bridge.dispatchCommand({ op: CommandOpcode.SelectTech, countryId: 0, techId: 0 });
    // DiplomaticAction (24) -> improve relations 0 <-> 2
    bridge.dispatchCommand({
      op: CommandOpcode.DiplomaticAction,
      actorCountryId: 0,
      targetCountryId: 2,
      actionKind: 0,
    });
    // StartDiplomaticPlay (25) -> France (3) vs Spain (5)
    bridge.dispatchCommand({
      op: CommandOpcode.StartDiplomaticPlay,
      initiator: 3,
      target: 5,
      goalKind: 1, // reparations/open market
      goalStateId: -1,
    });

    for (let w = 0; w < 14; w++) {
      bridge.stepWeek();
    }

    // 1. TechTreeView
    const tech = bridge.getTechTree(0);
    expect(tech.countryId).toBe(0);
    expect(tech.nodes.length).toBe(30);
    expect(Number.isFinite(tech.innovationWeekly)).toBe(true);
    expect(Number.isFinite(tech.currentPoints)).toBe(true);

    // 2. JournalView
    const journal = bridge.getJournal(0);
    expect(journal.countryId).toBe(0);
    expect(Array.isArray(journal.entries)).toBe(true);
    expect(Array.isArray(journal.chronicle)).toBe(true);

    // 3. DiplomacyView + BackDownPlay (26)
    const diplo = bridge.getDiplomacy(3, 5);
    expect(diplo.actorCountryId).toBe(3);
    expect(diplo.relations.length).toBe(398);
    expect(diplo.plays.length).toBeGreaterThanOrEqual(1);
    const activePlay = diplo.plays.find((p) => p.active);
    expect(activePlay).toBeDefined();
    bridge.dispatchCommand({
      op: CommandOpcode.BackDownPlay,
      playId: activePlay!.id,
      countryId: 5,
    });
    const diploAfter = bridge.getDiplomacy(3, 5);
    expect(diploAfter.plays.some((p) => p.id === activePlay!.id && p.active)).toBe(false);

    // 4. GoodDetailView
    const grain = bridge.getGoodDetail(0, 0);
    expect(grain.goodId).toBe(0);
    expect(Number.isFinite(grain.price)).toBe(true);
    expect(grain.price).toBeGreaterThan(0);
    expect(grain.topProducers.length).toBeGreaterThan(0);

    // 5. LedgerView
    const ledger = bridge.getLedger(0);
    expect(ledger.countries.length).toBe(398);
    expect(ledger.playerHistory.length).toBeGreaterThanOrEqual(1);
    for (const row of ledger.countries) {
      expect(Number.isFinite(row.gdp)).toBe(true);
      expect(Number.isFinite(row.population)).toBe(true);
      expect(Number.isFinite(row.sol)).toBe(true);
    }
  });

  it('computes finite owned-only build lens ROI overlay buffers', async () => {
    const { bridge } = await createInitializedBridge(1667);
    for (let w = 0; w < 4; w++) {
      bridge.stepWeek();
    }
    const owners = bridge.buildMapModeBuffers('political').stateOwners;
    const playerCountry = bridge.getPlayerCountryId();

    for (const buildingId of [0, 16]) { // Grain Farm & coastal Port Dock
      const lens = bridge.buildLensData('build', buildingId);
      expect(lens.lensKind).toBe('build');
      expect(lens.scores).toBeInstanceOf(Float32Array);
      expect(lens.eligible).toBeInstanceOf(Uint8Array);
      expect(lens.scores.length).toBe(bridge.stateCount);
      expect(lens.eligible.length).toBe(bridge.stateCount);
      expect(Number.isFinite(lens.min)).toBe(true);
      expect(Number.isFinite(lens.max)).toBe(true);
      expect(lens.min).toBeLessThanOrEqual(lens.max);

      let eligCount = 0;
      for (let i = 0; i < bridge.stateCount; i++) {
        expect(Number.isFinite(lens.scores[i])).toBe(true);
        if (lens.eligible[i] === 1) {
          eligCount++;
          expect(owners[i]).toBe(playerCountry);
        }
      }
      expect(eligCount).toBeGreaterThan(0);
    }
  });

  it('round-trips Save/Load Uint8Array snapshots accurately', async () => {
    const { bridge } = await createInitializedBridge(9001);
    for (let w = 0; w < 10; w++) {
      bridge.stepWeek();
    }

    const saveBytes = bridge.save();
    expect(saveBytes).toBeInstanceOf(Uint8Array);
    expect(saveBytes.byteLength).toBeGreaterThan(24);
    const snapAt10 = bridge.getSnapshot(1, true);
    const ownersAt10 = bridge.buildMapModeBuffers('political').stateOwners;

    // Advance 10 more weeks and mutate state
    for (let w = 0; w < 10; w++) {
      bridge.stepWeek();
    }
    expect(bridge.totalWeeks).toBe(20);

    // Reload saved snapshot and verify restoration
    const ok = bridge.load(saveBytes);
    expect(ok).toBe(true);
    expect(bridge.totalWeeks).toBe(10);

    const loadedSnap = bridge.getSnapshot(1, true);
    const loadedOwners = bridge.buildMapModeBuffers('political').stateOwners;
    expect(loadedSnap.clock.totalWeeks).toBe(snapAt10.clock.totalWeeks);
    expect(loadedSnap.country.treasury).toBeCloseTo(snapAt10.country.treasury, 3);
    expect(Array.from(loadedOwners)).toEqual(Array.from(ownersAt10));
  });

  it('exercises v8.0 building ownership (Nationalize/Privatize/ForeignInvest) and real 1836 Congress of Vienna borders', async () => {
    const { bridge: b1667 } = await createInitializedBridge(1667, '1667');
    const { bridge: b1836 } = await createInitializedBridge(1836, '1836');

    const owners1667 = b1667.buildMapModeBuffers('political').stateOwners;
    const owners1836 = b1836.buildMapModeBuffers('political').stateOwners;
    expect(owners1667.length).toBe(owners1836.length);

    let changedStates = 0;
    const counts1836 = new Map<number, number>();
    for (let i = 0; i < owners1836.length; i++) {
      if (owners1667[i] !== owners1836[i]) changedStates++;
      counts1836.set(owners1836[i], (counts1836.get(owners1836[i]) ?? 0) + 1);
    }
    // Congress of Vienna transfers ~80 states while preserving all 28 European polities
    expect(changedStates).toBeGreaterThanOrEqual(60);
    expect(counts1836.size).toBe(28);

    // Inspect a state belonging to country 0 and verify normalized ownership breakdown
    b1667.stepWeek();
    let homeStateId = -1;
    let foreignStateId = -1;
    for (let i = 0; i < owners1667.length; i++) {
      if (owners1667[i] === 0 && homeStateId === -1) homeStateId = i;
      if (owners1667[i] !== 0 && foreignStateId === -1) foreignStateId = i;
    }
    expect(homeStateId).toBeGreaterThanOrEqual(0);
    expect(foreignStateId).toBeGreaterThanOrEqual(0);

    const inspBefore = b1667.getStateInspector(homeStateId);
    expect(inspBefore.buildings.length).toBeGreaterThan(0);
    const targetBld = inspBefore.buildings.find((b) => b.level > 0 && b.ownership) ?? inspBefore.buildings[0];
    expect(targetBld.ownership).toBeDefined();
    const ownSum =
      targetBld.ownership!.aristocracy +
      targetBld.ownership!.merchants +
      targetBld.ownership!.capitalists +
      targetBld.ownership!.state +
      targetBld.ownership!.foreign;
    expect(ownSum).toBeCloseTo(1.0, 2);

    // NationalizeBuilding (29) -> raises state ownership share
    b1667.dispatchCommand({
      op: CommandOpcode.NationalizeBuilding,
      countryId: 0,
      stateId: homeStateId,
      buildingId: targetBld.buildingId,
    });
    const afterNat = b1667
      .getStateInspector(homeStateId)
      .buildings.find((b) => b.buildingId === targetBld.buildingId)!;
    expect(afterNat.ownership!.state).toBeGreaterThanOrEqual(targetBld.ownership!.state);

    // PrivatizeBuilding (30) -> lowers state ownership share
    b1667.dispatchCommand({
      op: CommandOpcode.PrivatizeBuilding,
      countryId: 0,
      stateId: homeStateId,
      buildingId: targetBld.buildingId,
    });
    const afterPriv = b1667
      .getStateInspector(homeStateId)
      .buildings.find((b) => b.buildingId === targetBld.buildingId)!;
    expect(afterPriv.ownership!.state).toBeLessThan(afterNat.ownership!.state + 0.001);

    // ForeignInvestBuilding (31) -> country 0 invests in a foreign state building
    const foreignInsp = b1667.getStateInspector(foreignStateId);
    const foreignBld = foreignInsp.buildings.find((b) => b.level > 0) ?? foreignInsp.buildings[0];
    b1667.dispatchCommand({
      op: CommandOpcode.ForeignInvestBuilding,
      countryId: 0,
      stateId: foreignStateId,
      buildingId: foreignBld.buildingId,
      levels: 1,
    });
    const afterForeign = b1667
      .getStateInspector(foreignStateId)
      .buildings.find((b) => b.buildingId === foreignBld.buildingId)!;
    expect(afterForeign.ownership!.foreign).toBeGreaterThan(0);
    expect(afterForeign.ownership!.foreignCountryId).toBe(0);
  });

  it('exercises v9.0 44 goods, fiscal/military/automation views, and Varn 16-law politics via WASM', async () => {
    const { bridge } = await createInitializedBridge(1667, '1667');
    for (let w = 0; w < 6; w++) {
      bridge.stepWeek();
    }

    // 1. 68 goods with era gating in 1667 (new agricultural goods 54..67 + exportTariff field)
    const market = bridge.getMarket(0);
    expect(market.goods.length).toBe(68);
    expect(typeof market.goods[0].exportTariff).toBe('number');
    expect((market.goods[54] as typeof market.goods[0] & { active?: boolean }).active).toBe(true); // Wheat
    expect((market.goods[64] as typeof market.goods[0] & { active?: boolean }).active).toBe(true); // Cannabis
    expect((market.goods[65] as typeof market.goods[0] & { active?: boolean }).active).toBe(true); // Opium
    expect((market.goods[58] as typeof market.goods[0] & { active?: boolean }).active).toBe(false); // Potatoes (Era 1)
    expect((market.goods[67] as typeof market.goods[0] & { active?: boolean }).active).toBe(false); // Cotton (Era 1)
    const g0 = market.goods[0] as typeof market.goods[0] & { active?: boolean };
    const g5 = market.goods[5] as typeof market.goods[0] & { active?: boolean };
    const g9 = market.goods[9] as typeof market.goods[0] & { active?: boolean };
    const g36 = market.goods[36] as typeof market.goods[0] & { active?: boolean };
    const g41 = market.goods[41] as typeof market.goods[0] & { active?: boolean };
    const g43 = market.goods[43] as typeof market.goods[0] & { active?: boolean };
    const g44 = market.goods[44] as typeof market.goods[0] & { active?: boolean };
    const g51 = market.goods[51] as typeof market.goods[0] & { active?: boolean };
    expect(g0.active).toBe(true);
    expect(g5.active).toBe(false);
    expect(g9.active).toBe(false);
    expect(g36.active).toBe(false);
    expect(g41.active).toBe(false);
    expect(g43.active).toBe(false);
    expect(g44.active).toBe(false);
    expect(g51.active).toBe(false);

    // 2. Fiscal, Military, Automation opcodes (32..38) + JSON getters
    bridge.dispatchCommand({ op: CommandOpcode.SetConsumptionTax, countryId: 0, goodId: 0, rate: 0.12 });
    bridge.dispatchCommand({ op: CommandOpcode.SetBulkTariff, countryId: 0, category: 0, level: 0.25 });
    bridge.dispatchCommand({ op: CommandOpcode.SetMilitaryFactors, countryId: 0, manpower: 1.1, quality: 1.2, supply: 1.0 });
    bridge.dispatchCommand({ op: CommandOpcode.SetAiAutomation, countryId: 0, mask: (1 << 0) | (1 << 8) | (1 << 9) });
    bridge.stepWeek();

    const fiscal = bridge.getFiscalJson(0);
    expect(Number.isFinite(fiscal.consumptionIncome)).toBe(true);
    expect(Number.isFinite(fiscal.creditLimit)).toBe(true);
    expect(fiscal.consumptionTaxes.length).toBe(68);
    expect(fiscal.consumptionTaxes[0]).toBeCloseTo(0.12, 2);

    const military = bridge.getMilitaryJson(0);
    expect(military.manpowerScale).toBeCloseTo(1.1, 2);
    expect(military.qualityScale).toBeCloseTo(1.2, 2);
    expect(Number.isFinite(military.supplyLogistics)).toBe(true);

    const auto = bridge.getAutomationJson(0);
    expect(auto.mask & 1).toBe(1);
    expect(auto.guardrails.noAutoDebt).toBe(true);
    expect(auto.guardrails.noAutoWar).toBe(true);

    // 3. Varn Political Engine JSON + player verb opcodes (39..42)
    const varn = bridge.getVarnJson(0);
    expect(varn.countryId).toBe(0);
    expect(varn.totalSeats).toBe(120);
    expect(varn.parties.length).toBeGreaterThan(0);
    expect(varn.topFlashpoints.length).toBeGreaterThan(0);
    expect(Number.isFinite(varn.coalitionStrain)).toBe(true);

    bridge.dispatchCommand({ op: CommandOpcode.SponsorPressOnIssue, countryId: 0, axis: 0, pole: 1 });
    bridge.dispatchCommand({ op: CommandOpcode.CallEarlyAssembly, countryId: 0, partyId: varn.parties[0].id });
    bridge.stepWeek();

    const varnAfter = bridge.getVarnJson(0);
    expect(varnAfter.parties.length).toBeGreaterThan(0);
  });

  it('round-trips Save/Load across country & bookmark switches (1667 <-> 1836) with exact KPI restoration', async () => {
    const fs = await getNodeFs();
    const wasmBytes = fs.readFileSync(WASM_URL);
    const graph = await loadGraph();
    const bridge = await SimWasmBridge.loadFromBytes(wasmBytes);

    // 1. Start 1667 as France (countryId = 3), step 12 weeks, and save
    bridge.initScenario(graph, 3, 1667, '1667');
    for (let w = 0; w < 12; w++) {
      bridge.stepWeek();
    }
    const snap1667 = bridge.getSnapshot(1, true);
    const save1667 = bridge.save();
    expect(save1667.byteLength).toBeGreaterThan(24);
    expect(snap1667.country.countryId).toBe(3);

    // 2. Switch to 1836 as Britain (countryId = 4), step 10 weeks, and save
    bridge.initScenario(graph, 4, 1836, '1836');
    for (let w = 0; w < 10; w++) {
      bridge.stepWeek();
    }
    expect(bridge.getBookmark()).toBe('1836');
    expect(bridge.getPlayerCountryId()).toBe(4);
    const snap1836 = bridge.getSnapshot(1, true);
    const save1836 = bridge.save();

    // 3. Load 1667 France save while live WASM holds 1836 Britain
    expect(bridge.load(save1667)).toBe(true);
    expect(bridge.getPlayerCountryId()).toBe(3);
    expect(bridge.getBookmark()).toBe('1667');
    expect(bridge.totalWeeks).toBe(12);

    const restored1667 = bridge.getSnapshot(1, true);
    expect(restored1667.clock.year).toBe(snap1667.clock.year);
    expect(restored1667.country.countryId).toBe(3);
    expect(restored1667.country.treasury).toBeCloseTo(snap1667.country.treasury, 3);
    expect(restored1667.country.weeklyBalance).toBeCloseTo(snap1667.country.weeklyBalance, 3);
    expect(restored1667.country.gdp).toBeCloseTo(snap1667.country.gdp, 3);
    expect(restored1667.country.legitimacy).toBeCloseTo(snap1667.country.legitimacy, 4);

    // 4. Switch back to 1667 Austria (countryId = 6), step 6 weeks, then load 1836 Britain save
    bridge.initScenario(graph, 6, 42, '1667');
    for (let w = 0; w < 6; w++) {
      bridge.stepWeek();
    }
    expect(bridge.load(save1836)).toBe(true);
    expect(bridge.getPlayerCountryId()).toBe(4);
    expect(bridge.getBookmark()).toBe('1836');
    expect(bridge.totalWeeks).toBe(10);

    const restored1836 = bridge.getSnapshot(1, true);
    expect(restored1836.clock.year).toBe(snap1836.clock.year);
    expect(restored1836.country.countryId).toBe(4);
    expect(restored1836.country.treasury).toBeCloseTo(snap1836.country.treasury, 3);
    expect(restored1836.country.weeklyBalance).toBeCloseTo(snap1836.country.weeklyBalance, 3);
    expect(restored1836.country.gdp).toBeCloseTo(snap1836.country.gdp, 3);
    expect(restored1836.country.legitimacy).toBeCloseTo(snap1836.country.legitimacy, 4);
  });
});
