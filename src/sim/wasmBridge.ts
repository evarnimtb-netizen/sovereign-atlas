import { ASIA_POLITY_BY_KEY } from '../data/asiaPolities.ts';
import { assignMonumentsToStates } from '../data/monuments.ts';
import {
  getBookmarkCountries,
  getBookmarkEndowments,
  getBookmarkStartYear,
  resolveStateOwnerKey,
  type CountrySeed1836,
} from '../data/scenario1836.ts';
import { CommandOpcode, type SimCommand } from '../types/commands.ts';
import type { EdgeKind, EuropeGraphData, RiverName, TerrainKind } from '../types/map.ts';
import type {
  BookmarkId,
  BuildLensDetailsView,
  CountryProfileView,
  DiplomacyView,
  GoodDetailView,
  JournalView,
  LeaderView,
  LedgerView,
  LensKind,
  MapMode,
  MarketView,
  ParadoxMapMode,
  PoliticsView,
  SimClock,
  SimSpeed,
  StateInspectorData,
  TechTreeView,
  TradeLensDetailsView,
  UiSnapshot,
  WarRoomView,
} from '../types/sim.ts';
import type { AutomationView, FiscalView, MilitaryView, VarnView } from '../types/simV9.ts';
import type { ColonizationView } from '../types/colonization.ts';
import type { DaughtersView } from '../types/daughters.ts';
import type { CampView, GovMechanicsView, WorldNewsItem } from '../types/worldLife.ts';
import type { MapModeBuffers } from '../types/worker.ts';

interface WasmExports {
  memory: WebAssembly.Memory;
  sim_alloc(len: number): number;
  sim_free(ptr: number, len: number): void;
  sim_init(nStates: number, nCountries: number, seed: number): number;
  sim_init_binary(ptr: number, len: number): number;
  sim_step_week(): number;
  sim_apply_command(opcode: number, arg1: number, arg2: number, val: number): number;
  sim_set_envoy_task?: (countryId: number, slot: number, taskMode: number) => number;
  sim_set_government_coalition?: (countryId: number, coalitionMask: number) => number;
  sim_set_ig_stance?: (countryId: number, igId: number, stance: number) => number;
  sim_set_party_stance?: (countryId: number, partyId: number, stance: number) => number;
  sim_set_activist_stance?: (countryId: number, movementId: number, stance: number) => number;
  sim_set_state_decree?: (stateId: number, countryId: number, decreeId: number) => number;
  sim_set_free_port?: (stateId: number, countryId: number, enabled: number) => number;
  sim_set_institution_level?: (countryId: number, instId: number, level: number) => number;
  sim_set_theater_meta?: (theaterId: number, priority: number, generalIdx: number) => number;
  sim_register_state_monument?: (
    stateId: number,
    prestigePct: number,
    researchPct: number,
    authorityPct: number,
    tradePct: number,
    milQualityPct: number,
    stateGdpPct: number,
    defensePct: number,
  ) => number;
  sim_register_state_monument_ext?: (
    stateId: number,
    prestigePct: number,
    researchPct: number,
    authorityPct: number,
    tradePct: number,
    milQualityPct: number,
    stateGdpPct: number,
    defensePct: number,
    literacyGain: number,
  ) => number;
  sim_total_weeks(): number;
  sim_state_count(): number;
  sim_country_count(): number;
  sim_export_version(): number;
  sim_set_focus_country(countryId: number): void;
  sim_fill_map_mode(mode: number): number;
  sim_metric_min(): number;
  sim_metric_max(): number;
  sim_fill_lens(lensKind: number, paramId: number, countryId: number): number;
  sim_lens_ptr(): number;
  sim_lens_elig_ptr(): number;
  sim_lens_min(): number;
  sim_lens_max(): number;
  sim_owners_ptr(): number;
  sim_metric_ptr(): number;
  sim_arcs_ptr(): number;
  sim_arcs_len(): number;
  sim_rail_edges_ptr(): number;
  sim_rail_edges_len(): number;
  sim_save(): number;
  sim_last_save_ptr(): number;
  sim_load(ptr: number, len: number): number;
  sim_get_player_country_id?: () => number;
  sim_get_start_year?: () => number;
  sim_last_json_ptr(): number;
  sim_get_snapshot_json(countryId: number): number;
  sim_get_country_profile_json(countryId: number): number;
  sim_get_state_inspector_json(stateId: number): number;
  sim_get_market_json(countryId: number): number;
  sim_get_politics_json(countryId: number): number;
  sim_get_leaders_json(countryId: number): number;
  sim_get_war_room_json(): number;
  sim_offer_peace_deal(
    warId: number,
    fromCountryId: number,
    termFlags: number,
    statesPtr: number,
    statesLen: number,
  ): number;
  sim_get_tech_tree_json(countryId: number): number;
  sim_get_journal_json(countryId: number): number;
  sim_get_diplomacy_json(countryId: number, targetCountryId: number): number;
  sim_get_good_detail_json(countryId: number, goodId: number): number;
  sim_get_build_lens_details_json(countryId: number, buildingId: number): number;
  sim_get_trade_lens_details_json(countryId: number, goodFilter: number): number;
  sim_get_ledger_json(countryId: number): number;
  sim_get_fiscal_json(countryId: number): number;
  sim_get_automation_json(countryId: number): number;
  sim_get_colonization_json(countryId: number): number;
  sim_get_daughters_json?(countryId: number): number;
  sim_spawn_daughter_country?(
    parentId: number,
    tier: number,
    statesPtr: number,
    statesLen: number,
    namePtr: number,
    nameLen: number,
  ): number;
  sim_get_military_json(countryId: number): number;
  sim_get_varn_json(countryId: number): number;
  sim_get_gov_mechanics_json?: (countryId: number) => number;
  sim_get_camps_json?: () => number;
  sim_set_camp_name?: (countryId: number, namePtr: number, nameLen: number) => number;
  sim_get_world_news_json?: (sinceId: number) => number;
  sim_get_country_nickname?: (countryId: number) => number;
}

const TERRAIN_MAP: Record<TerrainKind, number> = {
  plains: 0,
  hills: 1,
  mountains: 2,
  marsh: 3,
  forest: 4,
  steppe: 5,
};

const EDGE_KIND_MAP: Record<EdgeKind, number> = {
  land: 0,
  river: 1,
  sea: 2,
  strait: 3,
};

const RIVER_MAP: Record<RiverName, number> = {
  Rhine: 1,
  Danube: 2,
  Po: 3,
  Rhone: 4,
  Seine: 5,
  Thames: 6,
  Elbe: 7,
  Vistula: 8,
  Volga: 9,
};

const ROLE_TO_NUM: Record<string, number> = {
  ruler: 0,
  chancellor: 1,
  treasurer: 2,
  marshal: 3,
  admiral: 4,
};

/**
 * Maps polity keys to the 9 regional cultural leader name pools in `crates/sim-core/src/leaders.rs`:
 * 0=French, 1=Iberian, 2=British, 3=Italian, 4=Germanic, 5=Nordic, 6=Polish/Slavic, 7=Russian, 8=Ottoman/Balkan.
 */
function nameCultureCodeForCountry(key: string): number {
  switch (key) {
    case 'france':
    case 'belgium':
    case 'burgundy':
    case 'savoy':
    case 'lorraine':
    case 'switzerland':
      return 0;
    case 'spain':
    case 'portugal':
    case 'castile':
    case 'aragon':
      return 1;
    case 'britain':
    case 'england':
    case 'scotland':
    case 'ireland':
      return 2;
    case 'venice':
    case 'piedmont':
    case 'sardinia':
    case 'papal':
    case 'naples':
    case 'sicily':
    case 'two_sicilies':
    case 'tuscany':
    case 'milan':
    case 'genoa':
    case 'italy':
      return 3;
    case 'austria':
    case 'prussia':
    case 'bavaria':
    case 'saxony':
    case 'hanover':
    case 'brandenburg':
    case 'wurttemberg':
    case 'baden':
    case 'netherlands':
    case 'dutch':
    case 'bohemia':
    case 'germany':
    case 'hre':
      return 4;
    case 'sweden':
    case 'denmark':
    case 'norway':
    case 'finland':
      return 5;
    case 'poland':
    case 'lithuania':
    case 'hungary':
    case 'croatia':
    case 'czechia':
      return 6;
    case 'russia':
    case 'muscovy':
    case 'novgorod':
    case 'ukraine':
      return 7;
    case 'ottoman':
    case 'greece':
    case 'serbia':
    case 'wallachia':
    case 'moldavia':
    case 'bulgaria':
    case 'romania':
    case 'morocco':
    case 'algiers':
    case 'tunis':
      return 8;
    default: {
      const asia = ASIA_POLITY_BY_KEY.get(key);
      return asia ? asia.cultureCode : 0;
    }
  }
}

/** Maps polity keys to Varn `CulturePack` codes: 0=WesternCentral, 1=EasternOrthodox, 2=OttomanIslamic. */
function culturePackCodeForCountry(key: string): number {
  switch (key) {
    case 'ottoman':
    case 'morocco':
    case 'algiers':
    case 'tunis':
    case 'persia':
    case 'mamluk':
      return 2;
    case 'russia':
    case 'muscovy':
    case 'greece':
    case 'serbia':
    case 'wallachia':
    case 'moldavia':
    case 'bulgaria':
      return 1;
    default: {
      const asia = ASIA_POLITY_BY_KEY.get(key);
      if (!asia) return 0;
      if (asia.key === 'kartli' || asia.key === 'erevan') return 1;
      if (asia.region === 'middle_east' || asia.region === 'central_asia' || asia.region === 'se_asia_maritime') return 2;
      return 0;
    }
  }
}

/** Unified 10 Paradox Map Modes (0..9) + legacy MapMode aliases. */
export const MAP_MODE_TO_NUM: Record<MapMode | ParadoxMapMode, number> = {
  political: 0,
  terrain: 1,
  market: 2,
  market_access: 2,
  trade_volume: 2,
  control: 3,
  gdp: 4,
  wealth: 4,
  sol: 5,
  literacy: 5,
  ideology: 6,
  unrest: 6,
  resources: 7,
  diplomatic: 8,
  warfare: 9,
  war: 9,
};

export const LENS_KIND_TO_NUM: Record<LensKind, number> = {
  none: 0,
  build: 1,
  trade: 2,
  politics: 3,
  diplomacy: 4,
  warfare: 5,
};

const textDecoder = new TextDecoder();

/**
 * Encodes `EuropeGraphData` + selected bookmark (`1667` or `1836`) into the `"SINI"` v2
 * little-endian binary buffer consumed by Rust `engine::init_from_binary`.
 */
export function encodeScenarioInitBuffer(
  graph: EuropeGraphData,
  playerCountryId: number,
  seed: number,
  bookmark: BookmarkId = '1667',
): Uint8Array {
  const countries = getBookmarkCountries(bookmark);
  const endowments = getBookmarkEndowments(bookmark);
  const startYear = getBookmarkStartYear(bookmark);
  const countryByKey = new Map(countries.map((c) => [c.key, c]));

  const nStates = graph.states.length;
  const nCountries = countries.length;
  const nEdges = graph.edges.length;

  const stateIdByName = new Map<string, number>();
  for (const s of graph.states) {
    stateIdByName.set(s.name, s.id);
  }

  const buildingSeeds: Array<{ stateId: number; buildingId: number; pm: number; level: number }> = [];
  for (const s of graph.states) {
    const end = endowments[s.name];
    if (!end) continue;
    for (const b of end.buildings) {
      buildingSeeds.push({
        stateId: s.id,
        buildingId: b.buildingId,
        pm: b.pm ?? 0,
        level: b.level,
      });
    }
  }

  const leaderSeeds: Array<{
    countryId: number;
    role: number;
    igId: number;
    ideologyId: number;
    age: number;
    admin: number;
    econ: number;
    diplo: number;
    military: number;
    nameSeed: number;
  }> = [];
  for (const c of countries) {
    for (const m of c.cabinet) {
      const role = ROLE_TO_NUM[m.role] ?? 0;
      const nameSeed = (0x8000_0000 | (c.id << 4) | role) >>> 0;
      leaderSeeds.push({
        countryId: c.id,
        role,
        igId: m.igId,
        ideologyId: m.ideologyId,
        age: m.age,
        admin: m.admin,
        econ: m.econ,
        diplo: m.diplo,
        military: m.military,
        nameSeed,
      });
    }
  }

  const totalBytes =
    36 +
    nStates * 48 +
    nEdges * 16 +
    nCountries * 36 +
    4 +
    buildingSeeds.length * 8 +
    leaderSeeds.length * 16;

  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  let off = 0;

  // Header: "SINI" v2 (36 bytes)
  view.setUint8(off++, 0x53); // S
  view.setUint8(off++, 0x49); // I
  view.setUint8(off++, 0x4e); // N
  view.setUint8(off++, 0x49); // I
  view.setUint32(off, 2, true); off += 4;
  view.setUint32(off, nStates, true); off += 4;
  view.setUint32(off, nCountries, true); off += 4;
  view.setUint32(off, nEdges, true); off += 4;
  view.setUint32(off, seed >>> 0, true); off += 4;
  view.setUint32(off, playerCountryId >>> 0, true); off += 4;
  view.setUint32(off, leaderSeeds.length, true); off += 4;
  view.setUint32(off, startYear >>> 0, true); off += 4;

  // States (48 bytes each)
  for (const s of graph.states) {
    const resolvedOwnerKey = resolveStateOwnerKey(s.name, s.initialCountryId, bookmark);
    const isUnowned =
      resolvedOwnerKey === 'antarctica_unclaimed' ||
      resolvedOwnerKey === 'unowned' ||
      resolvedOwnerKey === 'none';
    const ownerSeed = isUnowned ? undefined : (countryByKey.get(resolvedOwnerKey) ?? countries[0]);
    const ownerId = isUnowned ? -1 : ownerSeed!.id;
    const end = endowments[s.name];
    const popMult = end?.popMult ?? 1.0;
    const basePop = isUnowned
      ? 10_000
      : 140_000 *
        ownerSeed!.popScale *
        popMult *
        (0.75 + Math.sqrt(Math.max(s.areaKm2, 5000) / 30_000) * 0.45);
    const lit = isUnowned ? 0.25 : (end?.literacy ?? ownerSeed!.baseLiteracy);

    view.setInt32(off, ownerId, true); off += 4;
    view.setUint8(off++, TERRAIN_MAP[s.terrain] ?? 0);
    view.setUint8(off++, s.coastal ? 1 : 0);
    view.setUint8(off++, s.riverId ? (RIVER_MAP[s.riverId] ?? 0) : 0);
    // Byte +7: geographic climate zone (0=temperate, 1=arid/steppe, 2=subtropical/monsoon, 3=tropical/equatorial, 4=boreal/polar)
    const absLat = Math.abs(s.lat);
    let climateZone = 0;
    if (s.lat <= -54 || s.lat >= 57 || (s.lat >= 55 && s.lon >= 45)) {
      climateZone = 4; // Boreal taiga, Arctic, Greenland, Antarctica
    } else if (absLat <= 19) {
      // Equatorial / tropical belt (Amazon, Congo, SE Asia, Caribbean, Central America, PNG, Pacific)
      climateZone =
        (s.lon >= 36 && s.lon <= 60 && s.lat >= 12) || // Arabia / Horn desert edge
        (s.lon <= -68 && s.lat <= -12) // Atacama edge
          ? 1
          : 3;
    } else if (absLat <= 34) {
      // Subtropical belt: major deserts (Sahara, Arabia, Namibia, Outback, Sonoran, Atacama) vs monsoon/humid subtropical
      const inSahara = s.lon >= -18 && s.lon <= 36 && s.lat >= 16 && s.lat <= 33;
      const inArabia = s.lon >= 34 && s.lon <= 62 && s.lat >= 16 && s.lat <= 34;
      const inOutback = s.lon >= 114 && s.lon <= 142 && s.lat <= -19 && s.lat >= -32;
      const inNamib = s.lon >= 12 && s.lon <= 25 && s.lat <= -19 && s.lat >= -33;
      const inSwUs = s.lon >= -120 && s.lon <= -100 && s.lat >= 22 && s.lat <= 36;
      const inAtacama = s.lon >= -76 && s.lon <= -65 && s.lat <= -18 && s.lat >= -29;
      if (inSahara || inArabia || inOutback || inNamib || inSwUs || inAtacama || s.terrain === 'mountains' || s.terrain === 'steppe') {
        climateZone = 1;
      } else {
        climateZone = 2; // Warm humid subtropical / monsoon (India, China, Japan, SE US, S Brazil, SE Africa)
      }
    } else if (s.lat <= 41 && s.lon >= 115) {
      climateZone = 2; // Warm East Asian coastal belt (North China, Korea, Honshu)
    } else if (s.lat <= 46 && s.lon >= 26 && s.lon < 96) {
      climateZone = 1; // Arid / Mediterranean / Silk Road steppe
    }
    view.setUint8(off++, climateZone);
    view.setFloat32(off, s.harborQuality, true); off += 4;
    view.setFloat32(off, s.areaKm2, true); off += 4;
    view.setFloat32(off, s.resources.grainCap, true); off += 4;
    view.setFloat32(off, s.resources.woodCap, true); off += 4;
    view.setFloat32(off, s.resources.coalCap, true); off += 4;
    view.setFloat32(off, s.resources.ironCap, true); off += 4;
    view.setFloat32(off, s.resources.fiberCap, true); off += 4;
    view.setFloat32(off, s.resources.oilCap, true); off += 4;
    view.setFloat32(off, basePop, true); off += 4;
    view.setFloat32(off, lit, true); off += 4;
  }

  // Edges (16 bytes each)
  for (const e of graph.edges) {
    view.setUint16(off, e.from, true); off += 2;
    view.setUint16(off, e.to, true); off += 2;
    view.setUint8(off++, EDGE_KIND_MAP[e.kind] ?? 0);
    view.setUint8(off++, 0);
    view.setUint8(off++, 0);
    view.setUint8(off++, 0);
    view.setFloat32(off, e.distanceKm, true); off += 4;
    view.setFloat32(off, e.terrainMultiplier, true); off += 4;
  }

  // Countries (36 bytes each; last 4 bytes = u32 startingTechMask in v2)
  for (const c of countries) {
    const capId = stateIdByName.get(c.capitalHubName) ?? 0;
    const mask = 'startingTechMask' in c ? (c as CountrySeed1836).startingTechMask : 0;
    const startLaws = [...c.laws];
    if (bookmark === '1667') {
      if (c.key === 'venice') {
        startLaws[0] = 6; // Serene Doge & Council of Ten
        startLaws[1] = 5; // Venetian Sortition (Ballot by Lot, allowsParties=false)
      } else if (c.key === 'poland') {
        startLaws[0] = 5; // Noble Sejm & Liberum Veto
      } else if (c.key === 'france') {
        startLaws[2] = 5; // Colbertist Royal Manufactories
        startLaws[5] = 4; // Venality of Offices (Paulette)
      }
    }
    view.setUint16(off, capId, true); off += 2;
    view.setUint8(off++, c.techLevel);
    for (let cat = 0; cat < 7; cat++) {
      view.setUint8(off++, startLaws[cat]);
    }
    view.setUint8(off++, culturePackCodeForCountry(c.key));
    view.setUint8(off++, nameCultureCodeForCountry(c.key));
    view.setFloat32(off, c.treasury, true); off += 4;
    view.setFloat32(off, c.taxRate, true); off += 4;
    view.setFloat32(off, c.tariffLevel, true); off += 4;
    view.setFloat32(off, c.baseLiteracy, true); off += 4;
    view.setFloat32(off, c.popScale, true); off += 4;
    view.setUint32(off, mask >>> 0, true); off += 4;
  }

  // Buildings
  view.setUint32(off, buildingSeeds.length, true); off += 4;
  for (const b of buildingSeeds) {
    view.setUint16(off, b.stateId, true); off += 2;
    view.setUint8(off++, b.buildingId);
    view.setUint8(off++, b.pm);
    view.setFloat32(off, b.level, true); off += 4;
  }

  // Leaders (16 bytes each)
  for (const l of leaderSeeds) {
    view.setUint16(off, l.countryId, true); off += 2;
    view.setUint8(off++, l.role);
    view.setUint8(off++, l.igId);
    view.setUint8(off++, l.ideologyId);
    view.setUint8(off++, l.age);
    view.setUint8(off++, l.admin);
    view.setUint8(off++, l.econ);
    view.setUint8(off++, l.diplo);
    view.setUint8(off++, l.military);
    view.setUint16(off, 0, true); off += 2;
    view.setUint32(off, l.nameSeed, true); off += 4;
  }

  return new Uint8Array(buf);
}

function hashInt32(arr: Int32Array): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < arr.length; i++) {
    h = Math.imul(h ^ (arr[i] | 0), 16777619) >>> 0;
  }
  return h;
}

function hashFloat32View(arr: Float32Array): number {
  const u32 = new Uint32Array(arr.buffer, arr.byteOffset, arr.length);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < u32.length; i++) {
    h = Math.imul(h ^ u32[i], 16777619) >>> 0;
  }
  return h;
}

/**
 * Clean reusable wrapper around the zero-dependency Rust/WASM simulation kernel.
 * Works identically in browser Web Workers and Node/Vitest integration tests.
 */
export class SimWasmBridge {
  private exports!: WasmExports;
  private graph!: EuropeGraphData;
  private playerCountryId = 0;
  private bookmark: BookmarkId = '1667';
  private scenarioLeaderNames = new Map<number, string>();
  private lastOwnersHash = 0;
  private lastOwnersLen = -1;
  private lastRailHash = 0;
  private lastRailLen = -1;
  private lastArcsHash = 0;
  private lastArcsLen = -1;
  private lastDevYear = -1;

  private resetBufferCaches(): void {
    this.lastOwnersHash = 0;
    this.lastOwnersLen = -1;
    this.lastRailHash = 0;
    this.lastRailLen = -1;
    this.lastArcsHash = 0;
    this.lastArcsLen = -1;
    this.lastDevYear = -1;
  }

  static async loadFromUrl(wasmUrl: string): Promise<SimWasmBridge> {
    const resp = await fetch(wasmUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch WASM (${resp.status}): ${wasmUrl}`);
    }
    const bytes = await resp.arrayBuffer();
    return SimWasmBridge.loadFromBytes(bytes);
  }

  static async loadFromBytes(bytes: ArrayBuffer | Uint8Array): Promise<SimWasmBridge> {
    const ab: ArrayBuffer =
      bytes instanceof Uint8Array ? (bytes.slice().buffer as ArrayBuffer) : bytes;
    const { instance } = await WebAssembly.instantiate(ab, {});
    const bridge = new SimWasmBridge();
    bridge.exports = instance.exports as unknown as WasmExports;
    bridge.rebuildLeaderNameTable('1667');
    return bridge;
  }

  private rebuildLeaderNameTable(bookmark: BookmarkId): void {
    this.scenarioLeaderNames.clear();
    for (const c of getBookmarkCountries(bookmark)) {
      for (const m of c.cabinet) {
        const role = ROLE_TO_NUM[m.role] ?? 0;
        const key = (0x8000_0000 | (c.id << 4) | role) >>> 0;
        this.scenarioLeaderNames.set(key, m.name);
      }
    }
  }

  initScenario(
    graph: EuropeGraphData,
    playerCountryId: number,
    seed: number,
    bookmark: BookmarkId = '1667',
  ): void {
    this.graph = graph;
    this.playerCountryId = playerCountryId;
    this.bookmark = bookmark;
    this.resetBufferCaches();
    this.rebuildLeaderNameTable(bookmark);

    const initBuf = encodeScenarioInitBuffer(graph, playerCountryId, seed, bookmark);
    const ptr = this.exports.sim_alloc(initBuf.byteLength);
    if (!ptr) {
      throw new Error('sim_alloc returned null during init');
    }
    try {
      new Uint8Array(this.exports.memory.buffer, ptr, initBuf.byteLength).set(initBuf);
      const ok = this.exports.sim_init_binary(ptr, initBuf.byteLength);
      if (!ok) {
        throw new Error('sim_init_binary failed');
      }
    } finally {
      this.exports.sim_free(ptr, initBuf.byteLength);
    }

    // Register active Historical Monuments for the selected bookmark so their buffs
    // apply genuinely inside the Rust/WASM simulation and transfer dynamically on conquest.
    const registerExt = this.exports.sim_register_state_monument_ext;
    const registerBase = this.exports.sim_register_state_monument;
    if (registerExt || registerBase) {
      const startYear = getBookmarkStartYear(bookmark);
      const byState = assignMonumentsToStates(graph.states, startYear);
      for (const [stateId, monuments] of byState) {
        for (let i = 0; i < monuments.length; i++) {
          const b = monuments[i].buffs;
          const prestige = (b.prestigePct ?? 0) * 0.01;
          const research = (b.researchPct ?? 0) * 0.01;
          const authority = (b.authorityPct ?? 0) * 0.01;
          const trade = (b.tradePct ?? 0) * 0.01;
          const milQuality = (b.militaryQualityPct ?? 0) * 0.01;
          const stateGdp = (b.stateGdpPct ?? 0) * 0.01;
          const defense = (b.defensePct ?? 0) * 0.01;
          const litGain = (b.literacyGain ?? 0) * 0.25;
          if (registerExt) {
            registerExt(stateId, prestige, research, authority, trade, milQuality, stateGdp, defense, litGain);
          } else if (registerBase) {
            registerBase(stateId, prestige, research, authority, trade, milQuality, stateGdp, defense);
          }
        }
      }
    }
  }

  get stateCount(): number {
    return this.exports.sim_state_count();
  }

  get countryCount(): number {
    return this.exports.sim_country_count();
  }

  get totalWeeks(): number {
    return this.exports.sim_total_weeks();
  }

  getPlayerCountryId(): number {
    return this.playerCountryId;
  }

  getBookmark(): BookmarkId {
    return this.bookmark;
  }

  stepWeek(): number {
    return this.exports.sim_step_week();
  }

  setEnvoyTask(countryId: number, slot: number, taskMode: number): boolean {
    if (this.exports.sim_set_envoy_task) {
      return this.exports.sim_set_envoy_task(countryId, slot, taskMode) === 1;
    }
    return this.exports.sim_apply_command(CommandOpcode.SetEnvoyTask, countryId, slot, taskMode) === 1;
  }

  setGovernmentCoalition(countryId: number, coalitionMask: number): boolean {
    if (this.exports.sim_set_government_coalition) {
      return this.exports.sim_set_government_coalition(countryId, coalitionMask & 0xff) === 1;
    }
    return (
      this.exports.sim_apply_command(
        CommandOpcode.SetGovernmentCoalition,
        countryId,
        coalitionMask & 0xff,
        0,
      ) === 1
    );
  }

  setIgStance(countryId: number, igId: number, stance: -1 | 0 | 1): boolean {
    if (this.exports.sim_set_ig_stance) {
      return this.exports.sim_set_ig_stance(countryId, igId, stance) === 1;
    }
    return this.exports.sim_apply_command(CommandOpcode.SetIgStance, countryId, igId, stance) === 1;
  }

  setPartyStance(countryId: number, partyId: number, stance: -1 | 0 | 1): boolean {
    if (this.exports.sim_set_party_stance) {
      return this.exports.sim_set_party_stance(countryId, partyId, stance) === 1;
    }
    return (
      this.exports.sim_apply_command(CommandOpcode.SetPartyStance, countryId, partyId, stance) === 1
    );
  }

  setActivistStance(countryId: number, movementId: number, stance: -1 | 0 | 1): boolean {
    if (this.exports.sim_set_activist_stance) {
      return this.exports.sim_set_activist_stance(countryId, movementId, stance) === 1;
    }
    return (
      this.exports.sim_apply_command(
        CommandOpcode.SetActivistStance,
        countryId,
        movementId,
        stance,
      ) === 1
    );
  }

  setStateDecree(countryId: number, stateId: number, decreeId: number): boolean {
    if (this.exports.sim_set_state_decree) {
      return this.exports.sim_set_state_decree(stateId, countryId, decreeId) === 1;
    }
    return (
      this.exports.sim_apply_command(CommandOpcode.SetStateDecree, stateId, countryId, decreeId) ===
      1
    );
  }

  setFreePort(countryId: number, stateId: number, enabled: boolean): boolean {
    if (this.exports.sim_set_free_port) {
      return this.exports.sim_set_free_port(stateId, countryId, enabled ? 1 : 0) === 1;
    }
    return (
      this.exports.sim_apply_command(
        CommandOpcode.SetFreePort,
        stateId,
        countryId,
        enabled ? 1 : 0,
      ) === 1
    );
  }

  setInstitutionLevel(countryId: number, instId: number, level: number): boolean {
    if (this.exports.sim_set_institution_level) {
      return this.exports.sim_set_institution_level(countryId, instId, level) === 1;
    }
    return (
      this.exports.sim_apply_command(
        CommandOpcode.SetInstitutionLevel,
        countryId,
        instId,
        level,
      ) === 1
    );
  }

  setTheaterMeta(theaterId: number, priority: number, generalIdx: number): boolean {
    if (this.exports.sim_set_theater_meta) {
      return this.exports.sim_set_theater_meta(theaterId, priority, generalIdx) === 1;
    }
    return (
      this.exports.sim_apply_command(
        CommandOpcode.SetTheaterMeta,
        theaterId,
        priority,
        generalIdx,
      ) === 1
    );
  }

  dispatchCommand(cmd: SimCommand): void {
    let arg1 = 0;
    let arg2 = 0;
    let val = 0;
    switch (cmd.op) {
      case CommandOpcode.Build:
      case CommandOpcode.Demolish:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = cmd.levels;
        break;
      case CommandOpcode.SetPM:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = cmd.pmIndex;
        break;
      case CommandOpcode.SetTaxRate:
        arg1 = cmd.countryId;
        val = cmd.rate;
        break;
      case CommandOpcode.SetTariff:
        arg1 = cmd.countryId;
        arg2 = cmd.goodId;
        val = cmd.level;
        break;
      case CommandOpcode.AddTradeRoute:
        arg1 = cmd.fromCountryId;
        arg2 = (cmd.toCountryId & 0xffff) | ((cmd.goodId & 0xffff) << 16);
        val = cmd.volume;
        break;
      case CommandOpcode.CancelTradeRoute:
        arg1 = cmd.routeId;
        break;
      case CommandOpcode.StartLawEnactment:
        arg1 = cmd.countryId;
        arg2 = (cmd.category & 0xff) | ((cmd.targetLaw & 0xff) << 8);
        break;
      case CommandOpcode.CancelLawEnactment:
        arg1 = cmd.countryId;
        break;
      case CommandOpcode.SetIgGovernment:
        arg1 = cmd.countryId;
        arg2 = cmd.igId;
        val = cmd.inGovernment ? 1 : 0;
        break;
      case CommandOpcode.AppointLeader:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.role & 0xff) << 16);
        arg2 = cmd.leaderId;
        break;
      case CommandOpcode.HirePoolLeader:
        arg1 = cmd.countryId;
        arg2 = cmd.leaderId;
        break;
      case CommandOpcode.ResolveEvent:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.choiceIndex & 0xff) << 16);
        arg2 = cmd.eventId;
        break;
      case CommandOpcode.CreateAgreement:
      case CommandOpcode.BreakAgreement:
        arg1 = cmd.countryA;
        arg2 = (cmd.countryB & 0xffff) | ((cmd.kind & 0xff) << 16);
        break;
      case CommandOpcode.DeclareWar:
        arg1 = (cmd.attackerId & 0xffff) | ((cmd.defenderId & 0xffff) << 16);
        arg2 = (cmd.goalKind & 0xff) | ((cmd.goalStateId & 0xffff) << 8);
        break;
      case CommandOpcode.OfferPeace:
        arg1 = cmd.warId;
        arg2 = cmd.fromCountryId;
        val = cmd.whitePeace ? 1 : 0;
        break;
      case CommandOpcode.SetTheaterPosture:
        arg1 = cmd.theaterId;
        arg2 = cmd.countryId;
        val = cmd.posture;
        break;
      case CommandOpcode.SetSubsidy:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = cmd.enabled ? 1 : 0;
        break;
      case CommandOpcode.SetBudgetSliders: {
        arg1 = cmd.countryId;
        const a = Math.round(Math.min(Math.max(cmd.adminScale, 0), 10) * 100) & 0x3ff;
        const m = Math.round(Math.min(Math.max(cmd.militaryScale, 0), 10) * 100) & 0x3ff;
        const inf = Math.round(Math.min(Math.max(cmd.infraScale, 0), 10) * 100) & 0x3ff;
        arg2 = a | (m << 10) | (inf << 20);
        break;
      }
      case CommandOpcode.SetPlayerCountry:
        arg1 = cmd.countryId;
        this.playerCountryId = cmd.countryId;
        break;
      case CommandOpcode.BatchSetBuildingPm:
        arg1 = cmd.countryId;
        arg2 = cmd.buildingId;
        val = cmd.pm;
        break;
      case CommandOpcode.SelectTech:
        arg1 = cmd.countryId;
        arg2 = cmd.techId;
        break;
      case CommandOpcode.DiplomaticAction:
        arg1 = cmd.actorCountryId;
        arg2 = (cmd.targetCountryId & 0xffff) | ((cmd.actionKind & 0xff) << 16);
        break;
      case CommandOpcode.StartDiplomaticPlay:
        arg1 = (cmd.initiator & 0xffff) | ((cmd.target & 0xffff) << 16);
        arg2 = (cmd.goalKind & 0xff) | ((cmd.goalStateId & 0xffff) << 8);
        break;
      case CommandOpcode.BackDownPlay:
        arg1 = cmd.playId;
        arg2 = cmd.countryId;
        break;
      case CommandOpcode.SupportPlaySide:
        arg1 = cmd.playId;
        arg2 = cmd.countryId;
        val = cmd.side;
        break;
      case CommandOpcode.TriggerJournalDecision:
        arg1 = cmd.countryId;
        arg2 = (cmd.templateId & 0xff) | ((cmd.choiceIdx & 0xff) << 8);
        break;
      case CommandOpcode.NationalizeBuilding:
      case CommandOpcode.PrivatizeBuilding:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = 0;
        break;
      case CommandOpcode.ForeignInvestBuilding:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = cmd.levels ?? 1;
        break;
      case CommandOpcode.SetConsumptionTax:
        arg1 = cmd.countryId;
        arg2 = cmd.goodId;
        val = cmd.rate;
        break;
      case CommandOpcode.SetBulkTariff:
        arg1 = cmd.countryId;
        arg2 = cmd.category & 0xff;
        val = cmd.level;
        break;
      case CommandOpcode.SetExportTariff:
        arg1 = cmd.countryId;
        arg2 = cmd.goodId;
        val = cmd.level;
        break;
      case CommandOpcode.SetBulkExportTariff:
        arg1 = cmd.countryId;
        arg2 = cmd.category & 0xff;
        val = cmd.level;
        break;
      case CommandOpcode.CancelConstruction:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = cmd.fromPrivate === undefined ? -1 : cmd.fromPrivate ? 1 : 0;
        break;
      case CommandOpcode.DeclareBankruptcy:
        arg1 = cmd.countryId;
        break;
      case CommandOpcode.SetMilitaryFactors: {
        arg1 = cmd.countryId;
        const mp = Math.round(Math.min(Math.max(cmd.manpower, 0.4), 2.0) * 100) & 0x3ff;
        const q = Math.round(Math.min(Math.max(cmd.quality, 0.4), 2.0) * 100) & 0x3ff;
        const s = Math.round(Math.min(Math.max(cmd.supply, 0.4), 2.0) * 100) & 0x3ff;
        arg2 = mp | (q << 10) | (s << 20);
        break;
      }
      case CommandOpcode.SetAiAutomation:
        arg1 = cmd.countryId;
        arg2 = cmd.mask & 0xffff;
        break;
      case CommandOpcode.SetBuildingLock:
        arg1 = (cmd.stateId & 0xffff) | ((cmd.buildingId & 0xffff) << 16);
        arg2 = cmd.countryId;
        val = cmd.locked ? 1 : 0;
        break;
      case CommandOpcode.SetRouteLock:
        arg1 = cmd.routeId;
        arg2 = cmd.countryId;
        val = cmd.locked ? 1 : 0;
        break;
      case CommandOpcode.FundRivalWing:
        arg1 = cmd.countryId;
        arg2 = cmd.wingId;
        val = cmd.amount;
        break;
      case CommandOpcode.SponsorPressOnIssue:
        arg1 = cmd.countryId;
        arg2 = cmd.axis;
        val = cmd.pole;
        break;
      case CommandOpcode.CallEarlyAssembly:
        arg1 = cmd.countryId;
        arg2 = cmd.partyId;
        break;
      case CommandOpcode.EnforceDisciplinePurge:
        arg1 = cmd.countryId;
        arg2 = cmd.wingId;
        break;
      case CommandOpcode.SetEnvoyTask:
        arg1 = cmd.countryId;
        arg2 = cmd.slot;
        val = cmd.taskMode;
        break;
      case CommandOpcode.SetGovernmentCoalition:
        arg1 = cmd.countryId;
        arg2 = cmd.coalitionMask & 0xff;
        break;
      case CommandOpcode.SetIgStance:
        arg1 = cmd.countryId;
        arg2 = cmd.igId;
        val = cmd.stance;
        break;
      case CommandOpcode.SetPartyStance:
        arg1 = cmd.countryId;
        arg2 = cmd.partyId;
        val = cmd.stance;
        break;
      case CommandOpcode.SetActivistStance:
        arg1 = cmd.countryId;
        arg2 = cmd.movementId;
        val = cmd.stance;
        break;
      case CommandOpcode.SetStateDecree:
        arg1 = cmd.stateId;
        arg2 = cmd.countryId;
        val = cmd.decreeId;
        break;
      case CommandOpcode.SetFreePort:
        arg1 = cmd.stateId;
        arg2 = cmd.countryId;
        val = cmd.enabled ? 1 : 0;
        break;
      case CommandOpcode.SetInstitutionLevel:
        arg1 = cmd.countryId;
        arg2 = cmd.instId;
        val = cmd.level;
        break;
      case CommandOpcode.SetTheaterMeta:
        arg1 = cmd.theaterId;
        arg2 = cmd.priority;
        val = cmd.generalIdx;
        break;
      case CommandOpcode.SetMobilization:
        arg1 = cmd.countryId;
        val = cmd.enabled ? 1 : 0;
        break;
      case CommandOpcode.ResolveLawVote:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.choice & 0xff) << 16);
        arg2 = cmd.voteId;
        break;
      case CommandOpcode.NegotiateLawIg:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.igId & 0xff) << 16) | ((cmd.action & 0xff) << 24);
        break;
      case CommandOpcode.ColonyFound:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.frontierId & 0xff) << 16);
        arg2 = cmd.policy;
        break;
      case CommandOpcode.ColonyPolicy:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.policy & 0xff) << 16);
        arg2 = cmd.colonyId;
        break;
      case CommandOpcode.ColonyInvest:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.mode & 0xff) << 16);
        arg2 = cmd.colonyId;
        break;
      case CommandOpcode.ColonyDispute:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.targetCountryId & 0xffff) << 16);
        arg2 = cmd.frontierId;
        break;
      case CommandOpcode.CongressIntervene:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.action & 0xff) << 16);
        arg2 = cmd.playId;
        break;
      case CommandOpcode.CreateDaughter:
        arg1 =
          (cmd.countryId & 0xffff) |
          ((cmd.tier & 0xff) << 16) |
          (cmd.autoCluster ? 1 << 24 : 0);
        arg2 = cmd.stateId;
        break;
      case CommandOpcode.SetDaughterTier:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.childId & 0xffff) << 16);
        val = cmd.tier;
        break;
      case CommandOpcode.AnnexDaughter:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.childId & 0xffff) << 16);
        break;
      case CommandOpcode.GovAction:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.actionKind & 0xff) << 16);
        arg2 = cmd.param;
        val = cmd.value ?? 0;
        break;
      case CommandOpcode.CampFound:
        arg1 =
          (cmd.countryId & 0xffff) |
          ((cmd.archetype & 0xff) << 16) |
          (((cmd.mode ?? 0) & 0xff) << 24);
        arg2 = cmd.hostStateId;
        break;
      case CommandOpcode.CampMove:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.travelMode & 0xff) << 16);
        arg2 = cmd.targetStateId;
        break;
      case CommandOpcode.CampUpgrade:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.moduleId & 0xff) << 16);
        val = cmd.delta ?? 1;
        break;
      case CommandOpcode.CampAction:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.actionCode & 0xff) << 16);
        arg2 = cmd.targetId;
        val = cmd.extra ?? 0;
        break;
      case CommandOpcode.CampSettle:
        arg1 = (cmd.countryId & 0xffff) | ((cmd.conquest ? 1 : 0) << 16);
        arg2 = cmd.targetStateId;
        break;
    }
    this.exports.sim_apply_command(cmd.op, arg1, arg2, val);
  }

  private readJson(len: number): string {
    if (len === 0) {
      throw new Error('WASM JSON query returned length 0');
    }
    const ptr = this.exports.sim_last_json_ptr();
    const view = new Uint8Array(this.exports.memory.buffer, ptr, len);
    return textDecoder.decode(view);
  }

  getSnapshot(speed: SimSpeed = 1, paused = true): UiSnapshot {
    const raw = JSON.parse(this.readJson(this.exports.sim_get_snapshot_json(this.playerCountryId))) as UiSnapshot;
    const countries = getBookmarkCountries(this.bookmark);
    const cMeta = countries[raw.country.countryId] ?? countries[0];
    raw.clock.speed = speed;
    raw.clock.paused = paused;
    raw.country.key = cMeta.key;
    raw.country.name = cMeta.name;
    raw.country.color = cMeta.color;
    if (raw.country.envoys) {
      for (const e of raw.country.envoys) {
        e.targetName = e.targetCountryId >= 0 ? (countries[e.targetCountryId]?.name ?? null) : null;
      }
    }
    if (raw.country.constructionQueue) {
      for (const q of raw.country.constructionQueue) {
        q.stateName = this.graph.states[q.stateId]?.name ?? `State #${q.stateId}`;
      }
    }
    return raw;
  }

  getClock(speed: SimSpeed = 1, paused = true): SimClock {
    return this.getSnapshot(speed, paused).clock;
  }

  getCountryProfile(countryId: number): CountryProfileView {
    type RawProfile = CountryProfileView & { rulerNameSeed?: number };
    const raw = JSON.parse(
      this.readJson(this.exports.sim_get_country_profile_json(countryId)),
    ) as RawProfile;
    const countries = getBookmarkCountries(this.bookmark);
    const meta = countries[raw.countryId] ?? countries[0];
    const overlayName =
      raw.rulerNameSeed !== undefined
        ? this.scenarioLeaderNames.get(raw.rulerNameSeed >>> 0)
        : undefined;
    const { rulerNameSeed: _seed, ...clean } = raw;
    return {
      ...clean,
      key: meta.key,
      name: meta.name,
      color: meta.color,
      rulerName: overlayName ?? raw.rulerName,
    };
  }

  getStateInspector(stateId: number): StateInspectorData {
    const raw = JSON.parse(this.readJson(this.exports.sim_get_state_inspector_json(stateId))) as Omit<
      StateInspectorData,
      'name' | 'ownerKey' | 'ownerName' | 'riverId'
    > & { riverId: boolean };
    const countries = getBookmarkCountries(this.bookmark);
    const stMeta = this.graph.states[stateId] ?? this.graph.states[0];
    const ownerMeta = countries[raw.ownerId] ?? countries[0];
    return {
      ...raw,
      name: stMeta.name,
      ownerKey: ownerMeta.key,
      ownerName: ownerMeta.name,
      riverId: stMeta.riverId,
    };
  }

  getMarket(countryId: number): MarketView {
    return JSON.parse(this.readJson(this.exports.sim_get_market_json(countryId))) as MarketView;
  }

  getPolitics(countryId: number): PoliticsView {
    return JSON.parse(this.readJson(this.exports.sim_get_politics_json(countryId))) as PoliticsView;
  }

  getLeaders(countryId: number): { countryId: number; cabinet: LeaderView[]; pool: LeaderView[] } {
    type RawLeader = LeaderView & { nameSeed?: number };
    const parsed = JSON.parse(this.readJson(this.exports.sim_get_leaders_json(countryId))) as {
      countryId: number;
      cabinet: RawLeader[];
      pool: RawLeader[];
    };
    const applyName = (l: RawLeader): LeaderView => {
      const overlay = l.nameSeed !== undefined ? this.scenarioLeaderNames.get(l.nameSeed >>> 0) : undefined;
      return {
        leaderId: l.leaderId,
        name: overlay ?? l.name,
        role: l.role,
        igId: l.igId,
        ideologyId: l.ideologyId,
        personalIdeologyId: l.personalIdeologyId,
        age: l.age,
        admin: l.admin,
        econ: l.econ,
        diplo: l.diplo,
        military: l.military,
        loyalty: l.loyalty,
        traitFlags: l.traitFlags,
        traitId: l.traitId,
        traitName: l.traitName,
        traitEffect: l.traitEffect,
        assignedCountryId: l.assignedCountryId,
      };
    };
    return {
      countryId: parsed.countryId,
      cabinet: parsed.cabinet.map(applyName),
      pool: parsed.pool.map(applyName),
    };
  }

  getWarRoom(): WarRoomView {
    return JSON.parse(this.readJson(this.exports.sim_get_war_room_json())) as WarRoomView;
  }

  offerPeaceDeal(warId: number, fromCountryId: number, termFlags: number, cededStates: number[]): boolean {
    const clean = cededStates.slice(0, 5);
    if (clean.length === 0) {
      return this.exports.sim_offer_peace_deal(warId, fromCountryId, termFlags, 0, 0) === 1;
    }
    const byteLen = clean.length * 2;
    const ptr = this.exports.sim_alloc(byteLen);
    if (!ptr) return false;
    try {
      const view = new Uint16Array(this.exports.memory.buffer, ptr, clean.length);
      for (let i = 0; i < clean.length; i++) view[i] = clean[i] & 0xffff;
      return this.exports.sim_offer_peace_deal(warId, fromCountryId, termFlags, ptr, clean.length) === 1;
    } finally {
      this.exports.sim_free(ptr, byteLen);
    }
  }

  getTechTree(countryId: number): TechTreeView {
    return JSON.parse(this.readJson(this.exports.sim_get_tech_tree_json(countryId))) as TechTreeView;
  }

  getJournal(countryId: number): JournalView {
    return JSON.parse(this.readJson(this.exports.sim_get_journal_json(countryId))) as JournalView;
  }

  getDiplomacy(actorCountryId: number, targetCountryId = -1): DiplomacyView {
    const raw = JSON.parse(
      this.readJson(this.exports.sim_get_diplomacy_json(actorCountryId, targetCountryId)),
    ) as DiplomacyView;
    if (raw.envoys) {
      const countries = getBookmarkCountries(this.bookmark);
      for (const e of raw.envoys) {
        e.targetName = e.targetCountryId >= 0 ? (countries[e.targetCountryId]?.name ?? null) : null;
      }
    }
    return raw;
  }

  getGoodDetail(countryId: number, goodId: number): GoodDetailView {
    return JSON.parse(
      this.readJson(this.exports.sim_get_good_detail_json(countryId, goodId)),
    ) as GoodDetailView;
  }

  getBuildLensDetails(countryId: number, buildingId: number): BuildLensDetailsView {
    return JSON.parse(
      this.readJson(this.exports.sim_get_build_lens_details_json(countryId, buildingId)),
    ) as BuildLensDetailsView;
  }

  getTradeLensDetails(countryId: number, goodFilter = -1): TradeLensDetailsView {
    return JSON.parse(
      this.readJson(this.exports.sim_get_trade_lens_details_json(countryId, goodFilter)),
    ) as TradeLensDetailsView;
  }

  getLedger(countryId: number = this.playerCountryId): LedgerView {
    return JSON.parse(this.readJson(this.exports.sim_get_ledger_json(countryId))) as LedgerView;
  }

  getFiscalJson(countryId: number = this.playerCountryId): FiscalView {
    return JSON.parse(this.readJson(this.exports.sim_get_fiscal_json(countryId))) as FiscalView;
  }

  getAutomationJson(countryId: number = this.playerCountryId): AutomationView {
    return JSON.parse(
      this.readJson(this.exports.sim_get_automation_json(countryId)),
    ) as AutomationView;
  }

  getColonizationJson(countryId: number = this.playerCountryId): ColonizationView {
    return JSON.parse(
      this.readJson(this.exports.sim_get_colonization_json(countryId)),
    ) as ColonizationView;
  }

  getDaughtersJson(countryId: number = this.playerCountryId): DaughtersView {
    if (!this.exports.sim_get_daughters_json) {
      return {
        countryId,
        nCountries: 0,
        maxCountries: 512,
        daughters: [],
        asSubject: null,
        allDynamic: [],
        suggestions: [],
      };
    }
    const len = this.exports.sim_get_daughters_json(countryId);
    if (len <= 0) {
      return {
        countryId,
        nCountries: 0,
        maxCountries: 512,
        daughters: [],
        asSubject: null,
        allDynamic: [],
        suggestions: [],
      };
    }
    return JSON.parse(this.readJson(len)) as DaughtersView;
  }

  spawnDaughterCountry(
    parentId: number,
    tier: 0 | 1 | 2 | 3,
    stateIds: readonly number[],
    customName?: string,
  ): number {
    if (!this.exports.sim_spawn_daughter_country || stateIds.length === 0) {
      return -1;
    }
    const sByteLen = stateIds.length * 2;
    const sPtr = this.exports.sim_alloc(sByteLen);
    if (!sPtr) return -1;
    const nameBytes = customName?.trim()
      ? new TextEncoder().encode(customName.trim().slice(0, 48))
      : null;
    const nPtr = nameBytes && nameBytes.byteLength > 0
      ? this.exports.sim_alloc(nameBytes.byteLength)
      : 0;
    try {
      const sView = new Uint8Array(this.exports.memory.buffer, sPtr, sByteLen);
      for (let i = 0; i < stateIds.length; i++) {
        const sid = stateIds[i] & 0xffff;
        sView[i * 2] = sid & 0xff;
        sView[i * 2 + 1] = (sid >> 8) & 0xff;
      }
      if (nPtr && nameBytes) {
        new Uint8Array(this.exports.memory.buffer, nPtr, nameBytes.byteLength).set(nameBytes);
      }
      return this.exports.sim_spawn_daughter_country(
        parentId,
        tier,
        sPtr,
        stateIds.length,
        nPtr,
        nameBytes ? nameBytes.byteLength : 0,
      );
    } finally {
      this.exports.sim_free(sPtr, sByteLen);
      if (nPtr && nameBytes) {
        this.exports.sim_free(nPtr, nameBytes.byteLength);
      }
    }
  }

  getMilitaryJson(countryId: number = this.playerCountryId): MilitaryView {
    return JSON.parse(this.readJson(this.exports.sim_get_military_json(countryId))) as MilitaryView;
  }

  getVarnJson(countryId: number = this.playerCountryId): VarnView {
    return JSON.parse(this.readJson(this.exports.sim_get_varn_json(countryId))) as VarnView;
  }

  getGovMechanics(countryId: number = this.playerCountryId): GovMechanicsView | null {
    if (!this.exports.sim_get_gov_mechanics_json) return null;
    try {
      const len = this.exports.sim_get_gov_mechanics_json(countryId);
      if (len <= 0) return null;
      return JSON.parse(this.readJson(len)) as GovMechanicsView;
    } catch {
      return null;
    }
  }

  getCamps(): CampView[] {
    if (!this.exports.sim_get_camps_json) return [];
    try {
      const len = this.exports.sim_get_camps_json();
      if (len <= 0) return [];
      const parsed = JSON.parse(this.readJson(len)) as CampView[] | { camps?: CampView[] };
      if (Array.isArray(parsed)) return parsed;
      return Array.isArray(parsed?.camps) ? parsed.camps : [];
    } catch {
      return [];
    }
  }

  getWorldNews(sinceId = 0): WorldNewsItem[] {
    if (!this.exports.sim_get_world_news_json) return [];
    try {
      const len = this.exports.sim_get_world_news_json(sinceId);
      if (len <= 0) return [];
      const parsed = JSON.parse(this.readJson(len)) as WorldNewsItem[] | { items?: WorldNewsItem[] };
      if (Array.isArray(parsed)) return parsed;
      return Array.isArray(parsed?.items) ? parsed.items : [];
    } catch {
      return [];
    }
  }

  setCampName(countryId: number, name: string): boolean {
    if (!this.exports.sim_set_camp_name) return false;
    const trimmed = name.trim().slice(0, 64);
    if (!trimmed) return false;
    const encoded = new TextEncoder().encode(trimmed);
    const ptr = this.exports.sim_alloc(encoded.length);
    if (!ptr) return false;
    try {
      new Uint8Array(this.exports.memory.buffer, ptr, encoded.length).set(encoded);
      return this.exports.sim_set_camp_name(countryId, ptr, encoded.length) === 1;
    } finally {
      this.exports.sim_free(ptr, encoded.length);
    }
  }

  getCountryNicknameCode(countryId: number = this.playerCountryId): number {
    if (!this.exports.sim_get_country_nickname) return 0;
    try {
      return this.exports.sim_get_country_nickname(countryId) | 0;
    } catch {
      return 0;
    }
  }

  getCountryNickname(countryId: number = this.playerCountryId): string {
    const code = this.getCountryNicknameCode(countryId);
    return code > 0 ? String(code) : '';
  }

  getRailEdges(): Float32Array {
    const len = this.exports.sim_rail_edges_len();
    if (len === 0) return new Float32Array(0);
    const ptr = this.exports.sim_rail_edges_ptr();
    return new Float32Array(this.exports.memory.buffer, ptr, len).slice();
  }

  buildMapModeBuffers(
    mode: MapMode | ParadoxMapMode,
    options?: { skipUnchanged?: boolean; year?: number },
  ): MapModeBuffers & { arcsUnchanged?: boolean; ownersUnchanged?: boolean; railsUnchanged?: boolean } {
    const modeIdx = MAP_MODE_TO_NUM[mode] ?? 0;
    const skipUnchanged = options?.skipUnchanged === true;
    const year = options?.year;
    this.exports.sim_set_focus_country(this.playerCountryId);

    const nStates = this.exports.sim_state_count();
    const len = this.exports.sim_fill_map_mode(modeIdx);
    const metricPtr = this.exports.sim_metric_ptr();
    const stateMetric = new Float32Array(this.exports.memory.buffer, metricPtr, len).slice();
    const stateMetricMin = this.exports.sim_metric_min();
    const stateMetricMax = this.exports.sim_metric_max();

    // Only refresh live per-state GDP development (mode 4) when needed:
    // - On forced/full builds (init, load, mode switch, test callers)
    // - Once per calendar year (matching renderer.ts's annual visual tier sync)
    // - Or reuse `stateMetric` directly when active mode is already `gdp` (modeIdx === 4)!
    let stateDevelopment: Float32Array | undefined;
    if (modeIdx === 4) {
      if (!skipUnchanged || year === undefined || year !== this.lastDevYear) {
        stateDevelopment = stateMetric.slice();
        if (year !== undefined) this.lastDevYear = year;
      }
    } else if (!skipUnchanged || year === undefined || year !== this.lastDevYear) {
      const devLen = this.exports.sim_fill_map_mode(4);
      const devPtr = this.exports.sim_metric_ptr();
      stateDevelopment =
        devLen > 0
          ? new Float32Array(this.exports.memory.buffer, devPtr, devLen).slice()
          : new Float32Array(0);
      if (year !== undefined) this.lastDevYear = year;
    }

    const ownersPtr = this.exports.sim_owners_ptr();
    const ownersView = new Int32Array(this.exports.memory.buffer, ownersPtr, nStates);
    const ownersHash = hashInt32(ownersView);
    const ownersUnchanged =
      skipUnchanged && this.lastOwnersLen === nStates && this.lastOwnersHash === ownersHash;
    let stateOwners: Int32Array;
    if (ownersUnchanged) {
      stateOwners = new Int32Array(0);
    } else {
      stateOwners = ownersView.slice();
      this.lastOwnersLen = nStates;
      this.lastOwnersHash = ownersHash;
    }

    const arcsPtr = this.exports.sim_arcs_ptr();
    const arcsLen = this.exports.sim_arcs_len();
    let activeArcs: Float32Array;
    let arcsUnchanged = false;
    if (arcsLen === 0) {
      arcsUnchanged = skipUnchanged && this.lastArcsLen === 0;
      activeArcs = new Float32Array(0);
      this.lastArcsLen = 0;
      this.lastArcsHash = 0;
    } else {
      const arcsView = new Float32Array(this.exports.memory.buffer, arcsPtr, arcsLen);
      const arcsHash = hashFloat32View(arcsView);
      if (skipUnchanged && this.lastArcsLen === arcsLen && this.lastArcsHash === arcsHash) {
        arcsUnchanged = true;
        activeArcs = new Float32Array(0);
      } else {
        activeArcs = arcsView.slice();
        this.lastArcsLen = arcsLen;
        this.lastArcsHash = arcsHash;
      }
    }

    const railLen = this.exports.sim_rail_edges_len();
    let railEdges: Float32Array | undefined;
    let railsUnchanged = false;
    if (railLen === 0) {
      if (skipUnchanged && this.lastRailLen === 0) {
        railsUnchanged = true;
      } else {
        railEdges = new Float32Array(0);
        this.lastRailLen = 0;
        this.lastRailHash = 0;
      }
    } else {
      const railPtr = this.exports.sim_rail_edges_ptr();
      const railView = new Float32Array(this.exports.memory.buffer, railPtr, railLen);
      const railHash = hashFloat32View(railView);
      if (skipUnchanged && this.lastRailLen === railLen && this.lastRailHash === railHash) {
        railsUnchanged = true;
      } else {
        railEdges = railView.slice();
        this.lastRailLen = railLen;
        this.lastRailHash = railHash;
      }
    }

    return {
      mode: mode as MapMode,
      stateOwners,
      stateMetric,
      stateMetricMin,
      stateMetricMax,
      activeArcs,
      railEdges,
      stateDevelopment,
      version: this.exports.sim_export_version(),
      ...(skipUnchanged ? { ownersUnchanged, arcsUnchanged, railsUnchanged } : {}),
    };
  }

  buildLensData(
    lensKind: LensKind,
    buildingId?: number,
    goodId?: number,
  ): {
    lensKind: LensKind;
    buildingId?: number;
    goodId?: number;
    scores: Float32Array;
    eligible: Uint8Array;
    min: number;
    max: number;
  } {
    const kindNum = LENS_KIND_TO_NUM[lensKind] ?? 0;
    const paramId = lensKind === 'build' ? (buildingId ?? 0) : (goodId ?? 0);
    const nStates = this.exports.sim_state_count();
    if (kindNum === 0) {
      return {
        lensKind,
        buildingId,
        goodId,
        scores: new Float32Array(nStates),
        eligible: new Uint8Array(nStates),
        min: 0,
        max: 1,
      };
    }
    this.exports.sim_fill_lens(kindNum, paramId, this.playerCountryId);
    const scoresPtr = this.exports.sim_lens_ptr();
    const eligPtr = this.exports.sim_lens_elig_ptr();
    const scores = new Float32Array(this.exports.memory.buffer, scoresPtr, nStates).slice();
    const eligible = new Uint8Array(this.exports.memory.buffer, eligPtr, nStates).slice();
    return {
      lensKind,
      buildingId,
      goodId,
      scores,
      eligible,
      min: this.exports.sim_lens_min(),
      max: this.exports.sim_lens_max(),
    };
  }

  save(): Uint8Array {
    const len = this.exports.sim_save();
    if (len === 0) return new Uint8Array(0);
    const ptr = this.exports.sim_last_save_ptr();
    return new Uint8Array(this.exports.memory.buffer, ptr, len).slice();
  }

  load(bytes: Uint8Array): boolean {
    if (bytes.byteLength === 0) return false;
    const ptr = this.exports.sim_alloc(bytes.byteLength);
    if (!ptr) return false;
    try {
      new Uint8Array(this.exports.memory.buffer, ptr, bytes.byteLength).set(bytes);
      const ok = this.exports.sim_load(ptr, bytes.byteLength) === 1;
      if (ok) {
        if (this.exports.sim_get_player_country_id) {
          this.playerCountryId = this.exports.sim_get_player_country_id();
        }
        if (this.exports.sim_get_start_year) {
          this.bookmark = this.exports.sim_get_start_year() === 1836 ? '1836' : '1667';
        }
        this.rebuildLeaderNameTable(this.bookmark);
        this.resetBufferCaches();
      }
      return ok;
    } finally {
      this.exports.sim_free(ptr, bytes.byteLength);
    }
  }
}
