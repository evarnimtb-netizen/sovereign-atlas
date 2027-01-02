import { memo, useEffect, useMemo, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import {
  assignMonumentsToStates,
  formatMonumentBuffBadges,
  type HistoricalMonument,
} from '../data/monuments.ts';
import {
  getPersonalIdeology,
  INTEREST_GROUPS,
  PROFESSIONS,
} from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode } from '../types/commands.ts';
import type { BuildingOwnership } from '../types/sim.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  fmtPct,
  fmtSignedMoney,
  inspectCountry,
  openDiplomacyWith,
  openEntityRef,
  openGoodDetail,
  sendCommand,
  setActiveDrawer,
  setFreePort,
  setLens,
  setSelectedState,
  setStateDecree,
  useStoreSlice,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { openLeaderDossier, openMonumentDossier } from './EntityInspectorModal.tsx';
import {
  BuildingIcon,
  GoodIcon,
  IgEmblem,
  LawCategoryIcon,
  MonumentIcon,
  PersonalIdeologyIcon,
  ProfessionIcon,
  UiIcon,
} from './icons/index.tsx';
import { EmptyActionState, FlowStrip, ThresholdBar } from './primitives/index.ts';
import { NestedTooltip } from './NestedTooltip.tsx';
import { ProvinceSceneArt, resolveSettlementTier } from './ProvinceSceneArt.tsx';
import { goodMetricTone, toneTextClass } from './semanticTone.ts';
import { resolveAtlasSkin, resolveFlagForm } from './skinResolver.ts';

const EMPTY_MONUMENTS: readonly HistoricalMonument[] = [];

const PILLARS: readonly { id: BuildingPillar; label: string; shortLabel: string; sampleBuildingId: number }[] = [
  { id: 'extraction', label: 'Extraction', shortLabel: 'Raw', sampleBuildingId: 0 },
  { id: 'industry', label: 'Industry', shortLabel: 'Industry', sampleBuildingId: 9 },
  { id: 'logistics', label: 'Logistics', shortLabel: 'Transit', sampleBuildingId: 15 },
  { id: 'commerce', label: 'Commerce', shortLabel: 'Trade', sampleBuildingId: 19 },
  { id: 'civic', label: 'Civic', shortLabel: 'Civic', sampleBuildingId: 23 },
];

/** 8 key constitutional pillars shown on the Country sidebar tab. */
const KEY_LAW_IDS: readonly number[] = [0, 1, 2, 3, 4, 5, 7, 10];

const DECREES: readonly { id: number; label: string; upkeep: number; chip: string }[] = [
  { id: 0, label: 'No Decree', upkeep: 0, chip: '' },
  { id: 1, label: 'Road Maintenance (+15% Access · £200/wk)', upkeep: 200, chip: '+15% Access · −£200/wk' },
  { id: 2, label: 'Encourage Industry (+12% Output · £300/wk)', upkeep: 300, chip: '+12% Output · −£300/wk' },
  { id: 3, label: 'Martial Law (−25% Unrest · £240/wk)', upkeep: 240, chip: '−25% Unrest · −£240/wk' },
  { id: 4, label: 'Promote Literacy (+25% Literacy · £200/wk)', upkeep: 200, chip: '+25% Literacy · −£200/wk' },
  { id: 5, label: 'Tax Relief (+1.2 Living Std · £240/wk)', upkeep: 240, chip: '+1.2 Living Std · −£240/wk' },
];

const BOTTLENECK_LABELS: Readonly<Record<string, string>> = {
  low_infrastructure: 'Low Infrastructure',
  isolated_market: 'Isolated Market',
  low_qualifications: 'Need Skilled Workers',
  input_shortage: 'Input Shortage',
  war_devastation: 'War Devastation',
};

function capFirstWord(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function defaultOwnershipForPillar(pillar: BuildingPillar): BuildingOwnership {
  switch (pillar) {
    case 'extraction':
      return { aristocracy: 0.72, merchants: 0.13, capitalists: 0.05, state: 0.1, foreign: 0, foreignCountryId: null };
    case 'industry':
      return { aristocracy: 0.1, merchants: 0.3, capitalists: 0.5, state: 0.1, foreign: 0, foreignCountryId: null };
    case 'commerce':
    case 'logistics':
      return { aristocracy: 0.05, merchants: 0.65, capitalists: 0.15, state: 0.15, foreign: 0, foreignCountryId: null };
    case 'civic':
    default:
      return { aristocracy: 0, merchants: 0, capitalists: 0, state: 1, foreign: 0, foreignCountryId: null };
  }
}

export const StateInspector = memo(function StateInspector() {
  const data = useStoreSlice((s) => s.stateInspector);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const year = useStoreSlice((s) => s.clock.year);
  const graph = useStoreSlice((s) => s.graph);
  const cabinet = useStoreSlice((s) => s.cabinet);
  const snapshot = useStoreSlice((s) => s.snapshot);
  const inspectedCountryProfile = useStoreSlice((s) => s.inspectedCountryProfile);
  const techLevel = snapshot?.country.techLevel ?? 0;

  const stateNode = data && graph ? graph.states[data.stateId] ?? null : null;
  const monumentsByState = useMemo(
    () => (graph ? assignMonumentsToStates(graph.states, year) : null),
    [graph, year],
  );
  const stateMonuments = data
    ? (monumentsByState?.get(data.stateId) ?? EMPTY_MONUMENTS)
    : EMPTY_MONUMENTS;
  const ownerStateCount = useStoreSlice((s) => {
    if (!data || !s.mapBuffers?.stateOwners) return 2;
    let cnt = 0;
    const arr = s.mapBuffers.stateOwners;
    for (let i = 0; i < arr.length; i++) if (arr[i] === data.ownerId) cnt++;
    return cnt;
  });
  const isCityState = !!stateNode?.isCityState && ownerStateCount <= 1;
  const selectedLoc = useStoreSlice((s) =>
    data && s.selectedLocation && s.selectedLocation.stateId === data.stateId
      ? s.selectedLocation
      : null,
  );
  const prefFreePort = useStoreSlice((s) =>
    data ? !!s.prefs.freePortStates[data.stateId] : false,
  );
  const prefDecree = useStoreSlice((s) =>
    data ? s.prefs.stateDecrees[data.stateId] : undefined,
  );
  const isFreePort = data?.freePort ?? prefFreePort;
  const activeDecreeId: number =
    typeof data?.decreeId === 'number'
      ? data.decreeId
      : typeof prefDecree === 'number'
        ? prefDecree
        : 0;

  // Wave F primary split: local Province view vs owning Country realm overview
  const [sidebarMode, setSidebarMode] = useState<'province' | 'country'>('province');
  const [sectionTab, setSectionTab] = useState<'overview' | 'buildings' | 'pops'>('overview');
  const [userPillar, setUserPillar] = useState<BuildingPillar | null>(null);
  const [lockedBuildings, setLockedBuildings] = useState<Record<string, boolean>>({});
  const [expandedBuildings, setExpandedBuildings] = useState<Record<string, boolean>>({});

  // Request live country profile whenever inspected owner changes or Country tab is opened
  useEffect(() => {
    if (data && data.ownerId >= 0) {
      inspectCountry(data.ownerId);
    }
  }, [data?.ownerId, sidebarMode]);

  if (!data) {
    const capCountries = getBookmarkCountries(bookmark);
    const capName = capCountries[playerCountryId]?.capitalHubName;
    const capState = capName ? graph?.states.find((s) => s.name === capName) : undefined;
    return (
      <EmptyActionState
        icon="globe"
        title="Select a Province"
        hint="Click any Eurasian province on the globe to inspect its local economy, buildings, population, or ruling country."
        actionLabel={capState ? `Inspect Capital (${capState.name})` : undefined}
        onAction={
          capState
            ? () => {
                setSelectedState(capState.id);
                flyToState(capState.id);
              }
            : undefined
        }
      />
    );
  }

  const countries = getBookmarkCountries(bookmark);
  const isUnowned =
    data.ownerId < 0 || stateNode?.initialCountryId === 'antarctica_unclaimed';
  const isPolarUnclaimed =
    isUnowned &&
    (stateNode?.initialCountryId === 'antarctica_unclaimed' ||
      (stateNode?.lat ?? 0) <= -52 ||
      /^(ice_sheet|tundra|glacier)$/i.test(String(selectedLoc?.terrain ?? data.terrain)));
  const ownerSeed = isUnowned ? undefined : countries[data.ownerId];
  const isOwned = !isUnowned && data.ownerId === playerCountryId;
  const countryProfile =
    !isUnowned && inspectedCountryProfile && inspectedCountryProfile.countryId === data.ownerId
      ? inspectedCountryProfile
      : null;
  const compactRow = !isUnowned
    ? snapshot?.countriesCompact?.find((c) => c.countryId === data.ownerId) ?? null
    : null;

  // Resolve Head of State / Province Ruler for direct 1-click Leader Dossier access
  const livePlayerRuler = isOwned ? cabinet.find((l) => l.role === 'ruler') ?? null : null;
  const seedRuler = ownerSeed?.cabinet.find((c) => c.role === 'ruler') ?? ownerSeed?.cabinet[0] ?? null;
  const ownerRuler = livePlayerRuler
    ? {
        leaderId: livePlayerRuler.leaderId,
        name: livePlayerRuler.name,
        age: livePlayerRuler.age,
        role: 'ruler',
        igId: livePlayerRuler.igId,
        personalIdeologyId: livePlayerRuler.personalIdeologyId ?? livePlayerRuler.ideologyId,
        traitName: livePlayerRuler.traitName,
        traitEffect: livePlayerRuler.traitEffect,
        admin: livePlayerRuler.admin,
        econ: livePlayerRuler.econ,
        diplo: livePlayerRuler.diplo,
        military: livePlayerRuler.military,
      }
    : countryProfile
      ? {
          leaderId: data.ownerId * 100 + 1,
          name: countryProfile.rulerName || seedRuler?.name || 'Sovereign',
          age: countryProfile.rulerAge || seedRuler?.age || 40,
          role: 'ruler',
          igId: seedRuler?.igId ?? 0,
          personalIdeologyId: countryProfile.rulerIdeologyId ?? seedRuler?.ideologyId ?? 0,
          admin: seedRuler?.admin,
          econ: seedRuler?.econ,
          diplo: seedRuler?.diplo,
          military: seedRuler?.military,
        }
      : seedRuler
        ? {
            leaderId: data.ownerId * 100 + 1,
            name: seedRuler.name,
            age: seedRuler.age,
            role: 'ruler',
            igId: seedRuler.igId,
            personalIdeologyId: seedRuler.ideologyId,
            admin: seedRuler.admin,
            econ: seedRuler.econ,
            diplo: seedRuler.diplo,
            military: seedRuler.military,
          }
        : null;

  const slotMap = new Map(data.buildings.map((b) => [b.buildingId, b]));
  const pillarHasBuildings = (p: BuildingPillar) =>
    BUILDINGS.some((b) => b.pillar === p && (slotMap.get(b.id)?.level ?? 0) > 0);
  const firstPopulatedPillar = PILLARS.find((p) => pillarHasBuildings(p.id))?.id ?? 'extraction';
  const activePillar: BuildingPillar = userPillar ?? firstPopulatedPillar;
  const setActivePillar = (p: BuildingPillar) => setUserPillar(p);
  const isCapitalState = !!ownerSeed && stateNode?.name === ownerSeed.capitalHubName;
  const hasPortBuilding = (slotMap.get(16)?.level ?? 0) > 0;
  const infraDeficit = Math.round(data.infrastructure - data.infrastructureUsed);
  const hasInfraShortage = infraDeficit < 0;
  const accessPct = Math.round(data.marketAccess * 100);
  const accessToneCls =
    hasInfraShortage
      ? 'is-warn'
      : data.marketAccess >= 0.8
        ? 'is-pos'
        : data.marketAccess >= 0.55
          ? 'is-warn'
          : 'is-neg';
  const hasBottleneckCta =
    isOwned &&
    !!data.marketBottleneck &&
    data.marketBottleneck.primaryIssue !== 'balanced' &&
    data.marketBottleneck.suggestedBuildingId >= 0;
  const suggestedBldName =
    hasBottleneckCta && data.marketBottleneck
      ? BUILDINGS[data.marketBottleneck.suggestedBuildingId]?.name ?? 'Infrastructure'
      : null;

  const pillarBuildings = BUILDINGS.filter((b) => b.pillar === activePillar);
  const visibleBuildings = pillarBuildings.filter((b) => (slotMap.get(b.id)?.level ?? 0) > 0);
  const builtCount = data.buildings.filter((b) => b.level > 0).length;

  const nonPeasantPop = data.pops
    .filter((p) => p.professionId !== 0 && p.professionId !== 1)
    .reduce((acc, p) => acc + p.population, 0);
  const derivedUrb = data.population > 0 ? nonPeasantPop / data.population : 0.18;
  const urbanization = Math.max(
    0.05,
    Math.min(1, isCityState ? Math.max(0.62, derivedUrb) : derivedUrb),
  );

  const settlementTier = resolveSettlementTier({
    population: data.population,
    buildingCount: builtCount,
    isCapital: isCapitalState,
    lon: stateNode?.lon,
    urbanization,
  });

  // Bottleneck hints derived causally from live state metrics
  const clerksPop = data.pops.find((p) => p.professionId === 8)?.population ?? 0;

  // Country tab resolved metrics (live WASM CountryProfileView -> snapshot fallback)
  const ownSnapCountry = isOwned ? snapshot?.country ?? null : null;
  const cLaws = countryProfile?.laws?.length ? countryProfile.laws : (ownerSeed?.laws ?? [0, 0, 0, 0, 0, 0, 0]);
  const cTech = countryProfile?.techLevel ?? ownSnapCountry?.techLevel ?? 0;
  const cGovLaw = cLaws[0] ?? 0;
  const cEconLaw = cLaws[2] ?? 0;
  const cGovName = LAW_GROUPS_16[0]?.options[cGovLaw]?.name ?? 'Monarchy';
  const cGdp = countryProfile?.gdp ?? compactRow?.gdp ?? ownSnapCountry?.gdp ?? 0;
  const cPop = countryProfile?.population ?? compactRow?.population ?? ownSnapCountry?.population ?? data.population;
  const cGdpCap = countryProfile?.gdpPerCapita ?? (cPop > 0 ? (cGdp * 1000) / cPop : data.gdpPerCapita);
  const cTreasury = countryProfile?.treasury ?? ownSnapCountry?.treasury ?? 0;
  const cDebt = countryProfile?.debt ?? ownSnapCountry?.debt ?? 0;
  const cWeeklyNet = countryProfile
    ? countryProfile.weeklyIncome - countryProfile.weeklyExpense
    : (ownSnapCountry?.weeklyBalance ?? 0);
  const cArmyTroops = countryProfile?.armyTroops ?? Math.round((countryProfile?.militaryPower ?? compactRow?.militaryPower ?? 20) * 180);
  const cRegiments = countryProfile?.regiments ?? Math.max(1, Math.round(cArmyTroops / 1000));
  const cMilPower = countryProfile?.militaryPower ?? compactRow?.militaryPower ?? 0;
  const cAvgSol = countryProfile?.avgSol ?? ownSnapCountry?.sol ?? data.sol;
  const cLiteracy = countryProfile?.literacy ?? ownSnapCountry?.literacy ?? data.literacy;
  const cRank = countryProfile?.rank ?? 1;
  const cPrestige = countryProfile?.prestige ?? ownSnapCountry?.prestige ?? 0;
  const cStateCount = countryProfile?.stateCount ?? ownerStateCount;
  const cLegitimacy = countryProfile?.legitimacy ?? ownSnapCountry?.legitimacy ?? 0.65;
  const cOpinion = countryProfile?.opinionOfPlayer ?? 0;
  const cSkin = resolveAtlasSkin(year, cTech, cLaws, false, 0);
  const cFlagForm = resolveFlagForm(cSkin, year, cLaws);
  const rulerIdeo = ownerRuler ? getPersonalIdeology(ownerRuler.personalIdeologyId) : null;

  return (
    <div className="col-gap-sm state-inspector-compact">
      {/* Primary Wave F Sidebar Mode Switcher: [ Province ] | [ Country ] */}
      <div className="sidebar-mode-switcher" role="tablist" aria-label="Inspector scope">
        <button
          type="button"
          role="tab"
          aria-selected={sidebarMode === 'province'}
          className={`sidebar-mode-btn ${sidebarMode === 'province' ? 'active' : ''}`}
          onClick={() => setSidebarMode('province')}
        >
          <UiIcon name="locate" size={16} />
          <span>Province</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sidebarMode === 'country'}
          className={`sidebar-mode-btn ${sidebarMode === 'country' ? 'active' : ''}`}
          onClick={() => setSidebarMode('country')}
        >
          <UiIcon name="prestige" size={16} />
          <span>Country</span>
        </button>
      </div>

      {/* =====================================================================
          MODE A: PROVINCE (Strictly Local Area — Settlement, Terrain, RGO,
          Local KPIs, Control/Access, Decree, Monuments, Buildings, Pops)
         ===================================================================== */}
      {sidebarMode === 'province' && (
        <>
          <div className="card state-header-card">
            {/* Hero 12-Biome / 5-Tier Panoramic Province Banner */}
            <div className="state-scene-frame">
              <ProvinceSceneArt
                terrain={selectedLoc?.terrain ?? data.terrain}
                isCoastal={data.coastal}
                urbanization={urbanization}
                gdpPerCapita={data.gdpPerCapita}
                population={data.population}
                buildingCount={builtCount}
                hasPortBuilding={hasPortBuilding}
                isCapital={isCapitalState}
                lat={stateNode?.lat}
                lon={stateNode?.lon}
                stateName={selectedLoc?.name ?? data.name}
                height={116}
              />
            </div>

            {/* Local Settlement Name, Tier & Area + Clickable Owning Realm Chip */}
            <div className="state-settlement-banner-meta">
              <div className="state-settlement-title">
                <UiIcon name={settlementTier.icon} size={16} tone="brass" />
                <span className="u-trunc">
                  {selectedLoc?.name ?? data.name} · {settlementTier.label}
                </span>
              </div>
              {selectedLoc && (
                <span className="num muted state-settlement-area">
                  {Math.round(selectedLoc.areaKm2).toLocaleString('en-US')} km²
                </span>
              )}
            </div>

            <div className="row-between state-header-row">
              {isUnowned ? (
                <span className="row-center state-owner-btn">
                  <span
                    className="nation-crest state-owner-crest"
                    style={{ background: isPolarUnclaimed ? '#b9d1e0' : '#94a3b8' }}
                  />
                  <strong className="state-owner-name">
                    {isPolarUnclaimed ? 'Unclaimed Polar Territory' : 'Unclaimed Territory'}
                  </strong>
                </span>
              ) : (
                <button
                  type="button"
                  className="atlas-inline-link row-center state-owner-btn"
                  onClick={() => setSidebarMode('country')}
                  title={`Switch to ${data.ownerName} Country overview`}
                >
                  <span
                    className="nation-crest state-owner-crest"
                    style={{ background: ownerSeed?.color ?? '#64748b' }}
                  />
                  <strong className="state-owner-name">{data.ownerName}</strong>
                  <UiIcon name="chevron-right" size={14} tone="muted" />
                </button>
              )}
              <div className="row-center u-gap-1">
                {!isUnowned && ownerRuler && (
                  <button
                    type="button"
                    className="state-ruler-chip"
                    onClick={() => openLeaderDossier(ownerRuler)}
                    title={`Open ${ownerRuler.name} Leader Dossier (Head of State)`}
                  >
                    <UiIcon name="prestige" size={15} tone="brass" />
                    <span className="state-ruler-name">{ownerRuler.name}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Local Geography, RGO Painted Medallion & Status Chips */}
            <div className="badge-row state-badges-row">
              {isUnowned ? (
                <span className="badge badge-cobalt">
                  {isPolarUnclaimed
                    ? 'Glacial Ice Shelf · Unclaimed Polar Territory'
                    : `${capFirstWord(selectedLoc?.terrain ?? data.terrain)} · Unclaimed Territory`}
                </span>
              ) : (
                <>
                  {selectedLoc && (
                    <button
                      type="button"
                      className="badge badge-brass state-rgo-badge"
                      onClick={() => openGoodDetail(selectedLoc.rgoGoodId)}
                      title="Open local resource commodity ledger"
                    >
                      <GoodIcon goodId={selectedLoc.rgoGoodId} size={26} />
                      <span>Local Resource: {GOODS[selectedLoc.rgoGoodId]?.name ?? `Good ${selectedLoc.rgoGoodId}`}</span>
                    </button>
                  )}
                  <span className="badge badge-ochre u-row u-gap-1">
                    <UiIcon name="population" size={14} />
                    <span>{fmtCompact(data.population)}</span>
                  </span>
                  <span className="badge">{capFirstWord(selectedLoc?.terrain ?? data.terrain)}</span>
                </>
              )}
              {data.coastal && (
                <span className="badge badge-teal u-row u-gap-1">
                  <UiIcon name="trade" size={13} />
                  <span>Harbor {Math.round(data.harborQuality * 100)}%</span>
                </span>
              )}
              {data.riverId && <span className="badge badge-cobalt">River: {data.riverId}</span>}
              {data.unrest > 0.25 && (
                <span className="badge badge-terracotta u-row u-gap-1">
                  <UiIcon name="radicals" size={13} />
                  <span>Unrest {fmtPct(data.unrest)}</span>
                </span>
              )}
              {data.constructionQueueLen > 0 && (
                <span className="badge badge-ochre u-row u-gap-1">
                  <UiIcon name="construction" size={13} />
                  <span>Queue: {data.constructionQueueLen}</span>
                </span>
              )}
            </div>

            <div className="stat-grid-3 state-kpi-grid">
              <NestedTooltip
                className="nt-block"
                content={{
                  title: 'Provincial GDP per Capita',
                  value: `£${data.gdpPerCapita.toFixed(1)}`,
                  description:
                    'Value added per resident from local buildings, ports, finance, and trade; raises tax base and urban growth.',
                  rows: [
                    { label: 'Population', value: fmtCompact(data.population), tone: 'neutral' },
                    { label: 'Market Access', value: `${accessPct}%`, tone: data.marketAccess >= 0.8 ? 'pos' : 'warn' },
                  ],
                }}
              >
                <div className="stat-box state-kpi-box">
                  <div className="stat-box-label nt-term state-kpi-label">
                    <span className="econ-icon-badge-sm econ-badge-brass">
                      <UiIcon name="gdp" size={18} />
                    </span>
                    <span>GDP / cap</span>
                  </div>
                  <div className="stat-box-val">£{data.gdpPerCapita.toFixed(1)}</div>
                </div>
              </NestedTooltip>
              <NestedTooltip
                className="nt-block"
                content={{
                  title: 'Standard of Living',
                  value: data.sol.toFixed(1),
                  description:
                    'How comfortably local residents afford food and household goods. Higher living standards boost population growth and lower unrest.',
                  rows: [
                    { label: 'Local Unrest', value: fmtPct(data.unrest), tone: data.unrest > 0.25 ? 'neg' : 'pos' },
                    ...(data.unrestDrivers ?? []).slice(0, 4).map((d) => ({
                      label: d.label,
                      value: `${d.delta >= 0 ? '+' : ''}${Math.round(d.delta * 100)}%`,
                      tone: (d.delta > 0.005 ? 'neg' : 'pos') as 'neg' | 'pos',
                    })),
                    ...(data.topExpensiveGoods ?? []).slice(0, 3).map((g) => ({
                      label: `Costly: ${g.name}`,
                      value: `+${Math.round(g.premiumPct)}%`,
                      tone: 'warn' as const,
                    })),
                  ],
                  termKeys: ['sol'],
                }}
              >
                <div className="stat-box state-kpi-box">
                  <div className="stat-box-label nt-term state-kpi-label">
                    <span className="econ-icon-badge-sm econ-badge-pos">
                      <UiIcon name="sol" size={18} />
                    </span>
                    <span>Living Std</span>
                  </div>
                  <div className={`stat-box-val ${toneTextClass(goodMetricTone(data.sol, 14, 10, 7))}`}>{data.sol.toFixed(1)}</div>
                </div>
              </NestedTooltip>
              <NestedTooltip
                className="nt-block"
                content={{
                  title: 'Provincial Literacy',
                  value: fmtPct(data.literacy),
                  description:
                    'Share of residents able to read and train as clerks, engineers, or academics; accelerates research and factory staffing.',
                  rows: [
                    { label: 'Boosted by', value: 'Schools, Universities & Education', tone: 'pos' },
                  ],
                  termKeys: ['literacy'],
                }}
              >
                <div className="stat-box state-kpi-box">
                  <div className="stat-box-label nt-term state-kpi-label">
                    <span className="econ-icon-badge-sm econ-badge-info">
                      <UiIcon name="literacy" size={18} />
                    </span>
                    <span>Literacy</span>
                  </div>
                  <div className={`stat-box-val ${toneTextClass(goodMetricTone(data.literacy, 0.55, 0.3, 0.15))}`}>{fmtPct(data.literacy)}</div>
                </div>
              </NestedTooltip>
            </div>
          </div>

          {/* Local Province Subtabs */}
          <div className="subtabs" role="tablist" aria-label="Province sections">
            <button
              type="button"
              className={`subtab-btn econ-tab-btn ${sectionTab === 'overview' ? 'active' : ''}`}
              onClick={() => setSectionTab('overview')}
            >
              <UiIcon name="globe" size={18} />
              <span>Overview</span>
            </button>
            <button
              type="button"
              className={`subtab-btn econ-tab-btn ${sectionTab === 'buildings' ? 'active' : ''}`}
              onClick={() => setSectionTab('buildings')}
            >
              <UiIcon name="build" size={18} />
              <span>Buildings ({builtCount})</span>
            </button>
            <button
              type="button"
              className={`subtab-btn econ-tab-btn ${sectionTab === 'pops' ? 'active' : ''}`}
              onClick={() => setSectionTab('pops')}
            >
              <UiIcon name="population" size={18} />
              <span>Population</span>
            </button>
          </div>

          {/* PROVINCE TAB 1: LOCAL OVERVIEW */}
          {sectionTab === 'overview' && (
            <div className="card state-overview-card">
              {/* Historical Landmarks & Active Buffs */}
              {stateMonuments.length > 0 && (
                <div className="state-monument-strip" aria-label="Historical Landmarks">
                  {stateMonuments.map((mon) => {
                    const badges = formatMonumentBuffBadges(mon.buffs);
                    return (
                      <NestedTooltip
                        key={mon.id}
                        content={{
                          title: `${mon.name} (${mon.eraBuilt})`,
                          value: 'Landmark',
                          description: mon.lore,
                          rows: badges.map((txt) => ({
                            label: 'Active Buff',
                            value: txt,
                            tone: 'pos' as const,
                          })),
                        }}
                      >
                        <button
                          type="button"
                          className="state-monument-btn"
                          onClick={() => openMonumentDossier(mon.id, data.stateId)}
                          title={`Inspect ${mon.name} dossier`}
                        >
                          <span className="state-monument-head">
                            <span className="state-monument-tile">
                              <MonumentIcon
                                monumentId={mon.id}
                                archetype={mon.archetype}
                                size={34}
                              />
                            </span>
                            <span className="state-monument-name">{mon.name}</span>
                            <span className="state-monument-era">{mon.eraBuilt}</span>
                          </span>
                          <span className="state-monument-buffs">
                            {badges.slice(0, 3).map((b) => (
                              <span key={b} className="badge badge-sage state-monument-pill">
                                {b}
                              </span>
                            ))}
                          </span>
                        </button>
                      </NestedTooltip>
                    );
                  })}
                </div>
              )}

              {/* Dual-Column Local Instrument Strip: Control/Proximity + Market Access */}
              <div className="state-meter-grid">
                {(() => {
                  const ctrl = Math.max(0, Math.min(1, data.control ?? 0.85));
                  const prox = Math.max(0, Math.min(1, data.proximity ?? ctrl));
                  const ctrlPct = Math.round(ctrl * 100);
                  const proxPct = Math.round(prox * 100);
                  const ctrlToneCls = ctrl >= 0.8 ? 'is-pos' : ctrl >= 0.55 ? 'is-warn' : 'is-neg';
                  return (
                    <NestedTooltip
                      content={{
                        title: 'Control & Capital Proximity',
                        value: `${ctrlPct}%`,
                        description:
                          'Roads, Canals, Ports, and Railways reduce transit distance from your capital to raise Proximity; local Admin Centers convert Proximity into higher tax Control.',
                        rows: [
                          {
                            label: 'State Control',
                            value: `${ctrlPct}%`,
                            tone: ctrl >= 0.75 ? 'pos' : ctrl >= 0.5 ? 'warn' : 'neg',
                            termKey: 'control',
                          },
                          {
                            label: 'Capital Proximity',
                            value: `${proxPct}%`,
                            tone: prox >= 0.7 ? 'pos' : 'muted',
                            termKey: 'proximity',
                          },
                          ...(data.controlBreakdown ?? []).slice(0, 5).map((f) => ({
                            label: f.label,
                            value: `${f.delta >= 0 ? '+' : ''}${Math.round(f.delta * 100)}%`,
                            tone: (f.delta >= 0 ? 'pos' : 'neg') as 'pos' | 'neg',
                          })),
                        ],
                        termKeys: ['market_access', 'tax_waste'],
                      }}
                    >
                      <div className="state-meter-cell">
                        <div className="row-between state-meter-head">
                          <span className="muted nt-term state-meter-label">
                            <UiIcon name="control" size={18} tone="brass" />
                            <span>Control</span>
                          </span>
                          <span className={`num state-meter-val ${ctrlToneCls}`}>
                            {ctrlPct}% · {proxPct}%
                          </span>
                        </div>
                        <ThresholdBar value={ctrlPct} height={6} ariaLabel="Provincial control" />
                      </div>
                    </NestedTooltip>
                  );
                })()}

                <NestedTooltip
                  content={{
                    title: 'Market Access & Bottlenecks',
                    value: `${accessPct}%`,
                    description:
                      data.marketBottleneck?.primaryIssue ??
                      'Local transport capacity connects goods prices to the national market.',
                    rows: [
                      {
                        label: 'Infra Balance',
                        value: `${Math.round(data.infrastructure - data.infrastructureUsed)}`,
                        tone: data.infrastructure >= data.infrastructureUsed ? 'pos' : 'neg',
                        termKey: 'infra_balance',
                      },
                      {
                        label: 'Qualification Ratio',
                        value: fmtPct(data.marketBottleneck?.qualRatio ?? data.literacy),
                        tone: 'neutral',
                        termKey: 'qual_ratio',
                      },
                    ],
                    termKeys: ['market_access'],
                  }}
                >
                  <div className="state-meter-cell">
                    <div className="row-between state-meter-head">
                      <span className="muted nt-term state-meter-label">
                        <UiIcon name="access" size={18} tone="info" />
                        <span>Access</span>
                      </span>
                      <span className={`num state-meter-val ${accessToneCls}`}>
                        {accessPct}% ({Math.round(data.infrastructure)}/{Math.round(data.infrastructureUsed)})
                      </span>
                    </div>
                    <ThresholdBar
                      value={
                        hasInfraShortage
                          ? Math.min(
                              92,
                              Math.max(18, Math.round((data.infrastructure / Math.max(1, data.infrastructureUsed)) * 100)),
                            )
                          : accessPct
                      }
                      tone={hasInfraShortage ? 'warn' : 'auto'}
                      height={6}
                      ariaLabel="Market access"
                    />
                  </div>
                </NestedTooltip>
              </div>

              {/* Causal Living Cost & Unrest Drivers (real WASM telemetry) */}
              {((data.topExpensiveGoods && data.topExpensiveGoods.length > 0) ||
                (data.unrestDrivers && data.unrestDrivers.length > 0 && data.unrest > 0.12)) && (
                <div className="state-causal-strip">
                  {data.topExpensiveGoods && data.topExpensiveGoods.length > 0 && (
                    <>
                      <span className="state-causal-head">
                        <UiIcon name="warn" size={14} tone="warn" />
                        <span>Costly Local Goods (Lowering Living Standard)</span>
                      </span>
                      <div className="state-causal-chips">
                        {data.topExpensiveGoods.slice(0, 3).map((g) => (
                          <button
                            key={g.goodId}
                            type="button"
                            className="state-expensive-chip"
                            onClick={() => openGoodDetail(g.goodId)}
                            title={`Inspect ${g.name} shortage & build producers`}
                          >
                            <GoodIcon goodId={g.goodId} size={20} />
                            <span>
                              {g.name} +{Math.round(g.premiumPct)}%
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {data.unrestDrivers && data.unrestDrivers.length > 0 && data.unrest > 0.12 && (
                    <>
                      <span className="state-causal-head">
                        <UiIcon name="radicals" size={14} tone="neg" />
                        <span>Unrest Drivers</span>
                      </span>
                      <div className="state-causal-chips">
                        {data.unrestDrivers.slice(0, 3).map((d) => (
                          <span
                            key={d.label}
                            className={`badge num ${d.delta > 0 ? 'badge-terracotta' : 'badge-sage'}`}
                          >
                            {d.label} {d.delta >= 0 ? '+' : ''}
                            {Math.round(d.delta * 100)}%
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Live Bottleneck Suggestion CTA */}
              {hasBottleneckCta && data.marketBottleneck && (
                <div className="row-between state-bottleneck-banner">
                  <span className="warn-txt state-bottleneck-msg">
                    <UiIcon name="warn" size={16} tone="warn" />
                    <span>{BOTTLENECK_LABELS[data.marketBottleneck.primaryIssue] ?? data.marketBottleneck.primaryIssue}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-xs btn-primary u-row u-gap-1"
                    onClick={() => setLens('build', data.marketBottleneck!.suggestedBuildingId)}
                  >
                    <UiIcon name="build" size={14} />
                    <span>Build {suggestedBldName}</span>
                  </button>
                </div>
              )}

              {/* Local Free Port Toggle, Decree & Construction CTA — wired to real WASM commands */}
              <div className="state-action-row">
                {data.coastal && (
                  <button
                    type="button"
                    className={`btn btn-xs u-row u-gap-1 ${isFreePort ? 'btn-active' : ''}`}
                    disabled={!isOwned}
                    onClick={() => setFreePort(data.stateId, !isFreePort)}
                    title="Charter a zero-duty Free Port Zone in WASM to boost coastal trade and market access"
                  >
                    <UiIcon name={isFreePort ? 'star' : 'trade'} size={15} />
                    <span>Free Port</span>
                  </button>
                )}
                <div className="state-decree-wrap">
                  <span className="econ-icon-badge econ-badge-brass">
                    <UiIcon name="decree" size={22} />
                  </span>
                  <select
                    className="atlas-select state-decree-select decree-select"
                    value={activeDecreeId}
                    disabled={!isOwned}
                    onChange={(e) => setStateDecree(data.stateId, Number(e.target.value))}
                    aria-label="State decree"
                    title={
                      DECREES.find((d) => d.id === activeDecreeId)?.chip ||
                      'Funded from weekly treasury — applies live provincial modifiers'
                    }
                  >
                    {DECREES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                {isOwned && !hasBottleneckCta && (
                  <button
                    type="button"
                    className="btn btn-xs btn-primary u-row u-gap-1"
                    onClick={() => setLens('build', 0)}
                    title={`Open Construction Lens in ${data.name}`}
                  >
                    <UiIcon name="build" size={14} />
                    <span>Construct</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* PROVINCE TAB 2: LOCAL BUILDINGS */}
          {sectionTab === 'buildings' && (
            <div className="card state-section-card">
              <div className="card-title state-section-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge econ-badge-brass">
                    <UiIcon name="build" size={22} />
                  </span>
                  <span>Active Industries</span>
                </span>
                {isOwned && (
                  <button
                    type="button"
                    className="btn btn-xs btn-primary u-row u-gap-1"
                    onClick={() => setLens('build', 0)}
                  >
                    <UiIcon name="locate" size={14} />
                    <span>Build Lens</span>
                  </button>
                )}
              </div>

              <div className="subtabs state-pillar-tabs">
                {PILLARS.map((p) => {
                  const cnt = BUILDINGS.filter((b) => b.pillar === p.id && (slotMap.get(b.id)?.level ?? 0) > 0).length;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`subtab-btn state-pillar-btn ${activePillar === p.id ? 'active' : ''} ${cnt === 0 ? 'is-empty' : ''}`}
                      onClick={() => setActivePillar(p.id)}
                      title={`${p.label} (${cnt} built)`}
                    >
                      <BuildingIcon buildingId={p.sampleBuildingId} size={20} />
                      <span>
                        {p.shortLabel}
                        {cnt > 0 ? ` (${cnt})` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="col-gap-sm">
                {visibleBuildings.length === 0 && (
                  <EmptyActionState
                    icon="build"
                    title={`No ${activePillar} structures built`}
                    hint="Open the Construction Lens to evaluate profitability and build directly on the map."
                    actionLabel={isOwned ? 'Open Build Lens' : undefined}
                    onAction={isOwned ? () => setLens('build', pillarBuildings[0]?.id ?? 0) : undefined}
                  />
                )}
                {visibleBuildings.map((b) => {
                  const slot = slotMap.get(b.id);
                  const level = slot?.level ?? 0;
                  const activePm = slot?.activePm ?? 0;
                  const currentPm = b.pms[activePm] ?? b.pms[0];
                  const emp = slot?.employmentRatio ?? 0;
                  const profit = slot?.profitWeekly ?? 0;
                  const blockedCoastal = b.requiresCoastal && !data.coastal;
                  const blockedRiver = b.requiresRiver && !data.riverId;

                  let hint: string | null = null;
                  if (level > 0 && data.marketAccess < 0.72) hint = 'Low Access → Roads/Rail';
                  else if (level > 0 && emp < 0.6 && data.literacy < 0.35 && clerksPop < 300)
                    hint = 'Need Clerks → Schools';
                  else if (b.id === 16 && level >= 3 && data.marketAccess < 0.85)
                    hint = 'Port Full → Expand Port';
                  else if (level > 0 && emp < 0.5) hint = 'Short on workers → Raise wages';

                  const bldKey = `${data.stateId}:${b.id}`;
                  const isBldExpanded = !!expandedBuildings[bldKey];
                  const toggleBldExpand = () =>
                    setExpandedBuildings((prev) => ({ ...prev, [bldKey]: !prev[bldKey] }));

                  return (
                    <div key={b.id} className={`building-card is-compact ${isBldExpanded ? 'is-expanded' : ''}`}>
                      <div className="building-head state-bld-head-compact">
                        <div className="state-bld-head-left">
                          <span className="econ-icon-tile state-bld-tile-sm">
                            <BuildingIcon buildingId={b.id} size={26} />
                          </span>
                          <div className="state-bld-name-stack">
                            <div className="building-name">
                              <button
                                type="button"
                                className="atlas-inline-link state-bld-link"
                                onClick={() =>
                                  openEntityRef({
                                    kind: 'building',
                                    buildingId: b.id,
                                    stateId: data.stateId,
                                  })
                                }
                                title={`Inspect ${b.name} dossier`}
                              >
                                {b.name}
                              </button>{' '}
                              <span className="num muted state-bld-lv">Lv.{level}</span>
                            </div>
                          </div>
                        </div>

                        <div className="row-center state-bld-actions">
                          {level > 0 && (
                            <span
                              className={`num state-bld-profit-pill ${profit >= 0 ? 'pos' : 'neg'}`}
                              title={`Staff ${fmtPct(emp)} · Weekly profit ${fmtSignedMoney(profit, '£', '/wk')}`}
                            >
                              {fmtSignedMoney(profit, '£')}
                            </span>
                          )}
                          {isOwned && (
                            <button
                              type="button"
                              className="btn btn-xs btn-danger state-bld-step-btn"
                              disabled={level <= 0}
                              title={level > 0 ? `Downsize ${b.name} (−1 instant)` : 'No built levels'}
                              aria-label={`Downsize ${b.name}`}
                              onClick={() =>
                                sendCommand({
                                  op: CommandOpcode.Demolish,
                                  countryId: playerCountryId,
                                  stateId: data.stateId,
                                  buildingId: b.id,
                                  levels: 1,
                                })
                              }
                            >
                              −
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-xs btn-primary state-bld-step-btn"
                            disabled={!isOwned || blockedCoastal || blockedRiver}
                            title={
                              blockedCoastal
                                ? 'Requires coastal state'
                                : blockedRiver
                                  ? 'Requires navigable river'
                                  : `Queue +1 ${b.name} (${b.constructionCost} pts)`
                            }
                            aria-label={`Build ${b.name}`}
                            onClick={() =>
                              sendCommand({
                                op: CommandOpcode.Build,
                                countryId: playerCountryId,
                                stateId: data.stateId,
                                buildingId: b.id,
                                levels: 1,
                              })
                            }
                          >
                            +
                          </button>
                          <button
                            type="button"
                            className={`state-bld-expand-btn ${isBldExpanded ? 'is-open' : ''}`}
                            onClick={toggleBldExpand}
                            aria-expanded={isBldExpanded}
                            title={isBldExpanded ? 'Hide methods & ownership' : 'Methods, inputs & ownership'}
                            aria-label={`${isBldExpanded ? 'Collapse' : 'Expand'} ${b.name} details`}
                          >
                            <UiIcon name="chevron-down" size={12} />
                          </button>
                        </div>
                      </div>

                      {isBldExpanded && (
                        <div className="state-bld-details">
                          <div className="row-between state-bld-detail-meta">
                            <span className="muted num">
                              Staff {fmtPct(emp)} · {currentPm.name}
                            </span>
                            {isOwned && level > 0 && (() => {
                              const lockKey = `${data.stateId}:${b.id}`;
                              const isLocked = !!lockedBuildings[lockKey];
                              return (
                                <button
                                  type="button"
                                  className={`btn btn-xs u-row u-gap-1 ${isLocked ? 'btn-active' : ''}`}
                                  title={isLocked ? 'Locked from AI Minister automation' : 'Lock building from AI Minister'}
                                  onClick={() => {
                                    const next = !isLocked;
                                    setLockedBuildings((prev) => ({ ...prev, [lockKey]: next }));
                                    sendCommand({
                                      op: 37 as CommandOpcode,
                                      countryId: playerCountryId,
                                      stateId: data.stateId,
                                      buildingId: b.id,
                                      locked: next,
                                    } as unknown as Parameters<typeof sendCommand>[0]);
                                  }}
                                >
                                  <UiIcon name={isLocked ? 'lock' : 'unlock'} size={12} />
                                  <span>{isLocked ? 'Locked' : 'Lock'}</span>
                                </button>
                              );
                            })()}
                          </div>

                          {(currentPm.inputs.length > 0 || currentPm.outputs.length > 0) && (
                            <FlowStrip
                              inputs={currentPm.inputs}
                              outputs={currentPm.outputs}
                              iconSize={24}
                              onClickGood={openGoodDetail}
                              className="state-bld-flow"
                            />
                          )}

                          {hint && (
                            <span className="badge badge-ochre state-bld-hint">
                              <UiIcon name="warn" size={14} tone="warn" />
                              <span>{hint}</span>
                            </span>
                          )}

                          <div className="pm-pills">
                            {b.pms.map((pm) => {
                              const locked = pm.techReq > techLevel;
                              return (
                                <button
                                  key={pm.index}
                                  type="button"
                                  className={`pm-pill state-pm-btn ${activePm === pm.index ? 'active' : ''}`}
                                  disabled={!isOwned || level === 0 || locked}
                                  title={
                                    locked
                                      ? `Requires Era ${pm.techReq}`
                                      : `Era ${pm.era}: ${pm.name}`
                                  }
                                  onClick={() =>
                                    sendCommand({
                                      op: CommandOpcode.SetPM,
                                      countryId: playerCountryId,
                                      stateId: data.stateId,
                                      buildingId: b.id,
                                      pmIndex: pm.index,
                                    })
                                  }
                                >
                                  <span>E{pm.era} {pm.name.split(' ')[0]}</span>
                                  {locked && <UiIcon name="lock" size={12} />}
                                </button>
                              );
                            })}
                          </div>

                      {(level > 0 || !isOwned) && (() => {
                        const own = slot?.ownership ?? defaultOwnershipForPillar(b.pillar);
                        const totalShare =
                          own.aristocracy + own.merchants + own.capitalists + own.state + own.foreign;
                        const norm = totalShare > 0.001 ? totalShare : 1;
                        const aristoPct = Math.round((own.aristocracy / norm) * 100);
                        const merchPct = Math.round((own.merchants / norm) * 100);
                        const capPct = Math.round((own.capitalists / norm) * 100);
                        const statePct = Math.round((own.state / norm) * 100);
                        const foreignPct = Math.round((own.foreign / norm) * 100);
                        const foreignOwner =
                          own.foreignCountryId !== null ? countries[own.foreignCountryId] : null;
                        const privateOrForeignShare =
                          (own.aristocracy + own.merchants + own.capitalists + own.foreign) / norm;

                        return (
                          <div className="ownership-block">
                            {level > 0 && (
                              <NestedTooltip
                                content={{
                                  title: `${b.name} · Ownership & Dividends`,
                                  value: `Lv.${level}`,
                                  category: 'economy',
                                  description:
                                    'Building profits flow directly to its owners: State shares enter your Treasury, domestic classes reinvest into the Private Pool & clout, and Foreign Investment repatriates dividends abroad.',
                                  rows: [
                                    ...(aristoPct > 0 ? [{ label: 'Aristocracy', value: `${aristoPct}%`, tone: 'neutral' as const }] : []),
                                    ...(merchPct > 0 ? [{ label: 'Merchants', value: `${merchPct}%`, tone: 'neutral' as const }] : []),
                                    ...(capPct > 0 ? [{ label: 'Capitalists', value: `${capPct}%`, tone: 'neutral' as const }] : []),
                                    ...(statePct > 0 ? [{ label: 'State-Owned', value: `${statePct}%`, tone: 'pos' as const }] : []),
                                    ...(foreignPct > 0
                                      ? [{ label: `${foreignOwner?.shortName ?? 'Foreign'} Investment`, value: `${foreignPct}%`, tone: 'warn' as const }]
                                      : []),
                                  ],
                                }}
                              >
                                <div className="state-own-wrap">
                                  <div className="ownership-bar">
                                    {aristoPct > 0 && <div className="own-seg-aristo" style={{ width: `${aristoPct}%` }} />}
                                    {merchPct > 0 && <div className="own-seg-merch" style={{ width: `${merchPct}%` }} />}
                                    {capPct > 0 && <div className="own-seg-capit" style={{ width: `${capPct}%` }} />}
                                    {statePct > 0 && <div className="own-seg-state" style={{ width: `${statePct}%` }} />}
                                    {foreignPct > 0 && <div className="own-seg-foreign" style={{ width: `${foreignPct}%` }} />}
                                  </div>
                                  <div className="ownership-chips state-own-chips">
                                    {aristoPct > 0 && (
                                      <button
                                        type="button"
                                        className="ownership-chip ownership-chip-link"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openEntityRef({ kind: 'pop', professionId: 0, stateId: data.stateId });
                                        }}
                                        title="Inspect Aristocrats stratum, holdings & opinion"
                                      >
                                        <span className="ownership-dot own-seg-aristo" />
                                        Aristocracy {aristoPct}%
                                      </button>
                                    )}
                                    {merchPct > 0 && (
                                      <button
                                        type="button"
                                        className="ownership-chip ownership-chip-link"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openEntityRef({ kind: 'pop', professionId: 2, stateId: data.stateId });
                                        }}
                                        title="Inspect Merchants stratum, holdings & opinion"
                                      >
                                        <span className="ownership-dot own-seg-merch" />
                                        Merchants {merchPct}%
                                      </button>
                                    )}
                                    {capPct > 0 && (
                                      <button
                                        type="button"
                                        className="ownership-chip ownership-chip-link"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openEntityRef({ kind: 'pop', professionId: 1, stateId: data.stateId });
                                        }}
                                        title="Inspect Capitalists stratum, holdings & opinion"
                                      >
                                        <span className="ownership-dot own-seg-capit" />
                                        Capitalists {capPct}%
                                      </button>
                                    )}
                                    {statePct > 0 && (
                                      <span className="ownership-chip">
                                        <span className="ownership-dot own-seg-state" />
                                        State {statePct}%
                                      </span>
                                    )}
                                    {foreignPct > 0 && (
                                      <button
                                        type="button"
                                        className="ownership-chip ownership-chip-link"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (own.foreignCountryId !== null) {
                                            openEntityRef({ kind: 'country', countryId: own.foreignCountryId });
                                          }
                                        }}
                                        title="Inspect foreign investor realm"
                                      >
                                        <span
                                          className="ownership-dot"
                                          style={{ background: foreignOwner?.color ?? '#267d5b' }}
                                        />
                                        {foreignOwner?.shortName ?? 'Foreign'} {foreignPct}%
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </NestedTooltip>
                            )}

                            <div className="ownership-actions">
                              {isOwned && level > 0 && privateOrForeignShare > 0.04 && (
                                <NestedTooltip
                                  content={{
                                    title: `Nationalize ${b.name}`,
                                    category: 'economy',
                                    description:
                                      'Buy out private and foreign ownership into 100% State ownership so weekly profits flow straight into the Royal Treasury.',
                                    effects: [
                                      { label: 'State Share → 100%', tone: 'pos' },
                                      { label: 'Requires Treasury Compensation', tone: 'warn' },
                                    ],
                                  }}
                                >
                                  <button
                                    type="button"
                                    className="btn btn-xs state-own-action-btn"
                                    onClick={() =>
                                      sendCommand({
                                        op: CommandOpcode.NationalizeBuilding,
                                        countryId: playerCountryId,
                                        stateId: data.stateId,
                                        buildingId: b.id,
                                      })
                                    }
                                  >
                                    <UiIcon name="control" size={14} />
                                    <span>Nationalize</span>
                                  </button>
                                </NestedTooltip>
                              )}
                              {isOwned && level > 0 && statePct > 4 && (
                                <NestedTooltip
                                  content={{
                                    title: `Privatize ${b.name}`,
                                    category: 'economy',
                                    description:
                                      'Sell state-owned shares to domestic Capitalists & Merchants for an immediate Treasury windfall and higher private investment.',
                                    effects: [
                                      { label: 'Upfront Treasury Windfall', tone: 'pos' },
                                      { label: 'Transfers Dividends to Private Pool', tone: 'neutral' },
                                    ],
                                  }}
                                >
                                  <button
                                    type="button"
                                    className="btn btn-xs state-own-action-btn"
                                    onClick={() =>
                                      sendCommand({
                                        op: CommandOpcode.PrivatizeBuilding,
                                        countryId: playerCountryId,
                                        stateId: data.stateId,
                                        buildingId: b.id,
                                      })
                                    }
                                  >
                                    <UiIcon name="treasury" size={14} />
                                    <span>Privatize</span>
                                  </button>
                                </NestedTooltip>
                              )}
                              {!isOwned && !blockedCoastal && !blockedRiver && (
                                <NestedTooltip
                                  content={{
                                    title: `Foreign Investment · ${b.name}`,
                                    category: 'economy',
                                    description: `Fund +1 level of ${b.name} inside ${data.name} (${data.ownerName}) from your Treasury — your realm owns the new equity and collects weekly repatriated dividends!`,
                                    effects: [
                                      { label: '+1 Foreign-Owned Level', tone: 'pos' },
                                      { label: 'Dividends Repatriate to Your Treasury', tone: 'pos' },
                                    ],
                                  }}
                                >
                                  <button
                                    type="button"
                                    className="btn btn-xs btn-sage state-own-action-btn"
                                    onClick={() =>
                                      sendCommand({
                                        op: CommandOpcode.ForeignInvestBuilding,
                                        countryId: playerCountryId,
                                        stateId: data.stateId,
                                        buildingId: b.id,
                                        levels: 1,
                                      })
                                    }
                                  >
                                    <UiIcon name="globe" size={14} />
                                    <span>Foreign Invest</span>
                                  </button>
                                </NestedTooltip>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PROVINCE TAB 3: LOCAL POPULATION */}
          {sectionTab === 'pops' && (
            <div className="card state-section-card">
              <div className="card-title state-pop-title">
                <span className="econ-card-heading">
                  <span className="econ-icon-badge econ-badge-brass">
                    <UiIcon name="population" size={22} />
                  </span>
                  <span>Population Strata</span>
                </span>
                <span className="num muted econ-meta-xs">
                  {fmtCompact(data.population)} · click row for dossier
                </span>
              </div>
              <table className="atlas-table state-pop-table">
                <thead>
                  <tr>
                    <th>Profession</th>
                    <th>Pop</th>
                    <th>Living</th>
                    <th>Literacy</th>
                    <th>Unrest</th>
                  </tr>
                </thead>
                <tbody>
                  {data.pops.map((p) => {
                    const def = PROFESSIONS[p.professionId];
                    return (
                      <tr
                        key={p.professionId}
                        className="atlas-row-clickable"
                        onClick={() =>
                          openEntityRef({
                            kind: 'pop',
                            professionId: p.professionId,
                            stateId: data.stateId,
                          })
                        }
                        title={`Open ${def?.name ?? `Prof ${p.professionId}`} dossier (stats, owned assets, political & cultural preferences, consumption)`}
                      >
                        <td className="state-pop-cell">
                          <span className="atlas-ref-text state-pop-prof">
                            <span className="econ-icon-tile-sm">
                              <ProfessionIcon professionId={p.professionId} size={32} />
                            </span>
                            <span>{def?.name ?? `Prof ${p.professionId}`}</span>
                            <UiIcon name="chevron-right" size={13} className="atlas-ref-chev" />
                          </span>
                        </td>
                        <td className="num state-pop-cell">{fmtCompact(p.population)}</td>
                        <td className="num state-pop-cell">{p.sol.toFixed(1)}</td>
                        <td className="num state-pop-cell">{fmtPct(p.literacy)}</td>
                        <td className={`num state-pop-cell ${p.unrest > 0.3 ? 'neg' : 'muted'}`}>
                          {fmtPct(p.unrest)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* =====================================================================
          MODE B: COUNTRY (Full Owning Realm Overview — Flag, Ruler, 6 KPI
          Plaques, Legitimacy, IGs, Active Laws, Allies/Rivals/Wars)
         ===================================================================== */}
      {sidebarMode === 'country' && isUnowned && (
        <div className="card">
          <EmptyActionState
            icon="globe"
            title={isPolarUnclaimed ? 'Unclaimed Polar Territory' : 'Unclaimed Territory'}
            hint={
              isPolarUnclaimed
                ? 'Glacial ice shelf with no sovereign government, tax base, or diplomatic standing.'
                : 'No sovereign realm administers this territory.'
            }
            actionLabel="Back to Province"
            onAction={() => setSidebarMode('province')}
          />
        </div>
      )}
      {sidebarMode === 'country' && !isUnowned && (
        <>
          {/* Country Hero Banner & Actions */}
          <div className="card card-brass">
            <div className="country-sidebar-hero">
              <div className="country-sidebar-flag">
                <CountryFlag
                  countryId={data.ownerId}
                  bookmark={bookmark}
                  skin={cSkin}
                  flagForm={cFlagForm}
                  governanceLaw={cGovLaw}
                  econLaw={cEconLaw}
                  size="card"
                  onClick={() => openEntityRef({ kind: 'country', countryId: data.ownerId })}
                  title={`Open full ${data.ownerName} dossier`}
                />
              </div>
              <div className="country-sidebar-identity">
                <div className="country-sidebar-name">
                  {ownerSeed?.name ?? data.ownerName}
                </div>
                <div className="country-sidebar-gov">
                  {cGovName} · {cStateCount} {cStateCount === 1 ? 'Province' : 'Provinces'} · Era {cTech}
                </div>
                {ownerRuler && (
                  <div className="country-sidebar-ruler-row">
                    <button
                      type="button"
                      className="state-ruler-chip"
                      onClick={() => openLeaderDossier(ownerRuler)}
                      title={`Inspect ${ownerRuler.name} Leader Dossier`}
                    >
                      <UiIcon name="prestige" size={16} tone="brass" />
                      <span className="state-ruler-name">
                        {ownerRuler.name} ({ownerRuler.age})
                      </span>
                      <UiIcon name="chevron-right" size={13} tone="muted" />
                    </button>
                    {rulerIdeo && (
                      <span
                        className="country-ideo-pill"
                        style={{ background: rulerIdeo.color }}
                        title={`Personal Ideology: ${rulerIdeo.name}`}
                      >
                        <PersonalIdeologyIcon ideologyId={rulerIdeo.id} size={14} />
                        <span>{rulerIdeo.name}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="country-sidebar-cta-row">
              {!isOwned ? (
                <>
                  <button
                    type="button"
                    className="btn btn-xs btn-primary u-row u-gap-1"
                    onClick={() => openDiplomacyWith(data.ownerId)}
                  >
                    <UiIcon name="envoys" size={15} />
                    <span>Open Diplomacy</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs u-row u-gap-1"
                    onClick={() => openEntityRef({ kind: 'country', countryId: data.ownerId })}
                  >
                    <UiIcon name="info" size={15} />
                    <span>Full Dossier</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-xs btn-primary u-row u-gap-1"
                    onClick={() => setActiveDrawer('politics', true)}
                  >
                    <UiIcon name="legitimacy" size={15} />
                    <span>Politics</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs u-row u-gap-1"
                    onClick={() => setActiveDrawer('market', true)}
                  >
                    <UiIcon name="treasury" size={15} />
                    <span>Economy</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs u-row u-gap-1"
                    onClick={() => setActiveDrawer('trade', true)}
                  >
                    <UiIcon name="trade" size={15} />
                    <span>Trade</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs u-row u-gap-1"
                    onClick={() => setActiveDrawer('war', true)}
                  >
                    <UiIcon name="war" size={15} />
                    <span>War Room</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 6 Bold Realm Metric Plaques */}
          <div className="country-kpi-grid">
            <div className="country-kpi-card">
              <div className="country-kpi-top">
                <span className="econ-icon-badge-sm econ-badge-brass">
                  <UiIcon name="gdp" size={17} />
                </span>
                <span>Total GDP</span>
              </div>
              <div className="country-kpi-val num">£{fmtCompact(cGdp)}</div>
              <div className="country-kpi-sub num">£{cGdpCap.toFixed(1)} per capita</div>
            </div>

            <div className="country-kpi-card">
              <div className="country-kpi-top">
                <span className="econ-icon-badge-sm econ-badge-pos">
                  <UiIcon name="treasury" size={17} />
                </span>
                <span>Treasury</span>
              </div>
              <div className="country-kpi-val num">£{fmtMoney(cTreasury)}</div>
              <div className={`country-kpi-sub num ${cWeeklyNet >= 0 ? 'pos' : 'neg'}`}>
                {fmtSignedMoney(cWeeklyNet, '£', '/wk')}
                {cDebt > 1
                  ? ` · Debt £${fmtCompact(cDebt)}`
                  : countryProfile?.goldReserveCap
                    ? ` · Cap £${fmtMoney(countryProfile.goldReserveCap)}`
                    : ''}
              </div>
            </div>

            <div className="country-kpi-card">
              <div className="country-kpi-top">
                <span className="econ-icon-badge-sm econ-badge-neg">
                  <UiIcon name="war" size={17} />
                </span>
                <span>Army &amp; Strength</span>
              </div>
              <div className="country-kpi-val num">{fmtCompact(cArmyTroops)}</div>
              <div className="country-kpi-sub num">
                {cRegiments} reg. · Power {Math.round(cMilPower)}
              </div>
            </div>

            <div className="country-kpi-card">
              <div className="country-kpi-top">
                <span className="econ-icon-badge-sm econ-badge-info">
                  <UiIcon name="population" size={17} />
                </span>
                <span>Population</span>
              </div>
              <div className="country-kpi-val num">{fmtCompact(cPop)}</div>
              <div className="country-kpi-sub num">{cStateCount} provinces</div>
            </div>

            <div className="country-kpi-card">
              <div className="country-kpi-top">
                <span className="econ-icon-badge-sm econ-badge-pos">
                  <UiIcon name="sol" size={17} />
                </span>
                <span>Living &amp; Literacy</span>
              </div>
              <div className="country-kpi-val num">{cAvgSol.toFixed(1)} Std</div>
              <div className="country-kpi-sub num">{fmtPct(cLiteracy)} Literacy</div>
            </div>

            <div className="country-kpi-card">
              <div className="country-kpi-top">
                <span className="econ-icon-badge-sm econ-badge-brass">
                  <UiIcon name="prestige" size={17} />
                </span>
                <span>Great Power</span>
              </div>
              <div className="country-kpi-val num">Rank #{cRank}</div>
              <div className="country-kpi-sub num">{Math.round(cPrestige)} Prestige</div>
            </div>
          </div>

          {/* Politics & Governance: Legitimacy, Interest Groups & Key Active Laws */}
          <div className="card state-section-card">
            <div className="card-title state-section-title">
              <span className="econ-card-heading">
                <span className="econ-icon-badge econ-badge-brass">
                  <UiIcon name="legitimacy" size={20} />
                </span>
                <span>Politics &amp; Governance</span>
              </span>
              <span className="num badge badge-brass">{Math.round(cLegitimacy * 100)}% Legit.</span>
            </div>

            <div className="country-legit-row">
              <div className="row-between country-legit-head">
                <span className="muted">Government Legitimacy</span>
                <span className="num">{Math.round(cLegitimacy * 100)}%</span>
              </div>
              <ThresholdBar value={cLegitimacy} normalized height={7} ariaLabel="Realm legitimacy" />
            </div>

            {countryProfile && countryProfile.igs.length > 0 && (
              <>
                <div className="section-label">Interest Groups (Governing highlighted)</div>
                <div className="country-ig-list">
                  {countryProfile.igs.slice(0, 6).map((ig) => {
                    const def = INTEREST_GROUPS[ig.igId];
                    return (
                      <button
                        key={ig.igId}
                        type="button"
                        className={`country-ig-row ${ig.inGovernment ? 'in-gov' : ''}`}
                        onClick={() => openEntityRef({ kind: 'ig', igId: ig.igId })}
                        title={`${def?.name ?? `IG ${ig.igId}`} · ${ig.inGovernment ? 'In Government' : 'Opposition'} · Clout ${Math.round(ig.clout * 100)}%`}
                      >
                        <span className="country-ig-left">
                          <IgEmblem igId={ig.igId} size={24} />
                          <span className="country-ig-name">{def?.name ?? `IG ${ig.igId}`}</span>
                        </span>
                        <span className="num">{Math.round(ig.clout * 100)}%</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="section-label econ-section-mt">Key Active Laws</div>
            <div className="country-laws-grid">
              {KEY_LAW_IDS.map((catId) => {
                const grp = LAW_GROUPS_16[catId];
                if (!grp) return null;
                const optIdx = cLaws[catId] ?? 0;
                const opt = grp.options[optIdx] ?? grp.options[0];
                return (
                  <button
                    key={catId}
                    type="button"
                    className="country-law-chip"
                    onClick={() => openEntityRef({ kind: 'law', categoryId: catId })}
                    title={`${grp.name}: ${opt?.name ?? 'Default'}`}
                  >
                    <LawCategoryIcon icon={grp.icon} categoryId={catId} size={24} />
                    <span className="country-law-text">
                      <span className="country-law-cat">{grp.name}</span>
                      <span className="country-law-opt">{opt?.name ?? '—'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Diplomatic Standing: Opinion, Wars, Allies, Rivals */}
          <div className="card state-section-card">
            <div className="card-title state-section-title">
              <span className="econ-card-heading">
                <span className="econ-icon-badge econ-badge-info">
                  <UiIcon name="envoys" size={20} />
                </span>
                <span>Diplomatic Standing</span>
              </span>
              {!isOwned && (
                <span
                  className={`badge num ${
                    cOpinion >= 20 ? 'badge-sage' : cOpinion <= -20 ? 'badge-terracotta' : 'badge-ochre'
                  }`}
                >
                  Opinion {cOpinion >= 0 ? '+' : ''}
                  {Math.round(cOpinion)}
                </span>
              )}
            </div>

            <div className="country-diplo-group">
              {countryProfile && countryProfile.atWarWith.length > 0 && (
                <div>
                  <div className="section-label">Active Wars</div>
                  <div className="country-diplo-chips">
                    {countryProfile.atWarWith.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        className="country-diplo-chip is-war"
                        onClick={() => openDiplomacyWith(cid)}
                      >
                        <UiIcon name="war" size={14} />
                        <span>{countries[cid]?.shortName ?? `Realm ${cid}`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="section-label">Allies</div>
                {countryProfile && countryProfile.allies.length > 0 ? (
                  <div className="country-diplo-chips">
                    {countryProfile.allies.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        className="country-diplo-chip is-ally"
                        onClick={() => openDiplomacyWith(cid)}
                      >
                        <UiIcon name="alliance" size={14} />
                        <span>{countries[cid]?.shortName ?? `Realm ${cid}`}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="muted econ-meta-xs">No formal alliances active.</div>
                )}
              </div>

              <div>
                <div className="section-label">Rivals</div>
                {countryProfile && countryProfile.rivals.length > 0 ? (
                  <div className="country-diplo-chips">
                    {countryProfile.rivals.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        className="country-diplo-chip is-rival"
                        onClick={() => openDiplomacyWith(cid)}
                      >
                        <UiIcon name="rival" size={14} />
                        <span>{countries[cid]?.shortName ?? `Realm ${cid}`}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="muted econ-meta-xs">No declared rivals.</div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
});
