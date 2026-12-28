import { memo, useMemo, useState } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import {
  assignMonumentsToStates,
  formatMonumentBuffBadges,
  type HistoricalMonument,
} from '../data/monuments.ts';
import { PROFESSIONS } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode } from '../types/commands.ts';
import type { BuildingOwnership } from '../types/sim.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  openDiplomacyWith,
  openEntityRef,
  openGoodDetail,
  sendCommand,
  setLens,
  setStateDecreeLocal,
  toggleFreePortLocal,
  useStoreSlice,
} from '../store/gameStore.ts';
import { openMonumentDossier } from './EntityInspectorModal.tsx';
import { NestedTooltip } from './NestedTooltip.tsx';
import { ProvinceSceneArt } from './ProvinceSceneArt.tsx';

const EMPTY_MONUMENTS: readonly HistoricalMonument[] = [];

const PILLARS: readonly { id: BuildingPillar; label: string; color: string }[] = [
  { id: 'extraction', label: 'Extraction', color: '#b89242' },
  { id: 'industry', label: 'Industry', color: '#c85a4a' },
  { id: 'logistics', label: 'Logistics', color: '#3f8f96' },
  { id: 'commerce', label: 'Commerce', color: '#8a639d' },
  { id: 'civic', label: 'Civic', color: '#3b70a3' },
];

const DECREES: readonly { id: string; label: string; upkeep: number; chip: string }[] = [
  { id: 'none', label: 'No Decree (£0/wk)', upkeep: 0, chip: '' },
  { id: 'road_maintenance', label: 'Road Maintenance (+15% Access · £10/wk)', upkeep: 10, chip: '+15% Access · -£10/wk' },
  { id: 'encourage_industry', label: 'Encourage Workshops (+12% Output · £12/wk)', upkeep: 12, chip: '+12% Output · -£12/wk' },
  { id: 'social_mobility', label: 'Public Schooling (+25% Literacy · £10/wk)', upkeep: 10, chip: '+25% Literacy · -£10/wk' },
  { id: 'emergency_relief', label: 'Grain Relief (+1.2 SoL · £15/wk)', upkeep: 15, chip: '+1.2 SoL · -£15/wk' },
  { id: 'violent_suppression', label: 'Garrison Order (-25% Unrest · £12/wk)', upkeep: 12, chip: '-25% Unrest · -£12/wk' },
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

function OwnershipIcon({ kind }: { kind: 'nat' | 'priv' | 'foreign' }) {
  return (
    <svg
      width={11}
      height={11}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
      aria-hidden="true"
    >
      {kind === 'nat' && <path d="M2.5 13.5h11M4 13.5V7h2v6.5M10 13.5V7h2v6.5M2 7L8 3l6 4H2z" />}
      {kind === 'priv' && (
        <>
          <circle cx={8} cy={8} r={5.5} />
          <path d="M8 5v6M6.2 6.8c0-.7.8-1.1 1.8-1.1s1.8.4 1.8 1.1-.7 1-1.8 1.2-1.8.6-1.8 1.3.8 1.2 1.8 1.2 1.8-.5 1.8-1.2" />
        </>
      )}
      {kind === 'foreign' && (
        <>
          <circle cx={8} cy={8} r={5.5} />
          <path d="M2.8 8h10.4M8 2.5a8.5 8.5 0 0 1 0 11M8 2.5a8.5 8.5 0 0 0 0 11" />
        </>
      )}
    </svg>
  );
}

export const StateInspector = memo(function StateInspector() {
  const data = useStoreSlice((s) => s.stateInspector);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const year = useStoreSlice((s) => s.clock.year);
  const graph = useStoreSlice((s) => s.graph);
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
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
  const isFreePort = useStoreSlice((s) =>
    data ? !!s.prefs.freePortStates[data.stateId] : false,
  );
  const activeDecree = useStoreSlice((s) =>
    data ? s.prefs.stateDecrees[data.stateId] ?? 'none' : 'none',
  );
  const [sectionTab, setSectionTab] = useState<'overview' | 'buildings' | 'pops'>('overview');
  const [userPillar, setUserPillar] = useState<BuildingPillar | null>(null);
  const [lockedBuildings, setLockedBuildings] = useState<Record<string, boolean>>({});

  if (!data) {
    return (
      <div className="empty-state">
        Click any European province on the globe to inspect its economy, causality, buildings, and population.
      </div>
    );
  }

  const countries = getBookmarkCountries(bookmark);
  const ownerSeed = countries[data.ownerId];
  const isOwned = data.ownerId === playerCountryId;
  const slotMap = new Map(data.buildings.map((b) => [b.buildingId, b]));
  const pillarHasBuildings = (p: BuildingPillar) =>
    BUILDINGS.some((b) => b.pillar === p && (slotMap.get(b.id)?.level ?? 0) > 0);
  const firstPopulatedPillar = PILLARS.find((p) => pillarHasBuildings(p.id))?.id ?? 'extraction';
  const activePillar: BuildingPillar = userPillar ?? firstPopulatedPillar;
  const setActivePillar = (p: BuildingPillar) => setUserPillar(p);
  const isCapitalState = !!ownerSeed && stateNode?.name === ownerSeed.capitalHubName;
  const infraDeficit = Math.round(data.infrastructure - data.infrastructureUsed);
  const hasInfraShortage = infraDeficit < 0;
  const accessPct = Math.round(data.marketAccess * 100);
  const accessColor =
    hasInfraShortage
      ? 'var(--ochre)'
      : data.marketAccess >= 0.8
        ? 'var(--laurel)'
        : data.marketAccess >= 0.55
          ? 'var(--ochre)'
          : 'var(--oxblood)';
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

  // Bottleneck hints derived causally from live state metrics
  const clerksPop = data.pops.find((p) => p.professionId === 8)?.population ?? 0;

  return (
    <div className="col-gap-sm state-inspector-compact">
      {/* Compact Header Card — always visible, zero scroll */}
      <div className="card state-header-card">
        <div className="row-between" style={{ marginBottom: 4 }}>
          <button
            type="button"
            className="atlas-inline-link row-center"
            style={{ gap: 6 }}
            onClick={() => openEntityRef({ kind: 'country', countryId: data.ownerId })}
            title={`Inspect ${data.ownerName} dossier`}
          >
            <span
              className="nation-crest"
              style={{ background: ownerSeed?.color ?? '#64748b', width: 13, height: 13 }}
            />
            <strong style={{ fontSize: 12.5 }}>{data.ownerName}</strong>
          </button>
          <div className="row-center" style={{ gap: 5 }}>
            {!isOwned && (
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => openDiplomacyWith(data.ownerId)}
              >
                Diplomacy
              </button>
            )}
            <span className="badge badge-ochre">Pop {fmtCompact(data.population)}</span>
          </div>
        </div>

        <div className="badge-row" style={{ marginBottom: 5, gap: 4 }}>
          {isCapitalState && (
            <span className="badge badge-brass">Royal Capital</span>
          )}
          {isCityState && !isCapitalState && (
            <span className="badge badge-brass">
              {data.coastal ? 'Coastal City-State' : 'Free City'}
            </span>
          )}
          <span className="badge">{capFirstWord(data.terrain)}</span>
          {data.coastal && (
            <span className="badge badge-teal">Harbor {Math.round(data.harborQuality * 100)}%</span>
          )}
          {data.riverId && <span className="badge badge-cobalt">River: {data.riverId}</span>}
          {data.unrest > 0.25 && (
            <span className="badge badge-terracotta">Unrest {fmtPct(data.unrest)}</span>
          )}
          {data.constructionQueueLen > 0 && (
            <span className="badge badge-ochre">Queue: {data.constructionQueueLen}</span>
          )}
        </div>

        <div className="stat-grid-3" style={{ gap: 5 }}>
          <NestedTooltip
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
            <div className="stat-box" style={{ width: '100%', cursor: 'help', padding: '4px 6px' }}>
              <div className="stat-box-label nt-term">GDP / cap</div>
              <div className="stat-box-val">£{data.gdpPerCapita.toFixed(1)}</div>
            </div>
          </NestedTooltip>
          <NestedTooltip
            content={{
              title: 'Standard of Living (SoL)',
              value: data.sol.toFixed(1),
              description:
                'Measures how comfortably local pops afford staple and luxury goods; higher SoL drives population growth and lowers unrest.',
              rows: [
                { label: 'Local Unrest', value: fmtPct(data.unrest), tone: data.unrest > 0.25 ? 'neg' : 'pos' },
              ],
              termKeys: ['sol'],
            }}
          >
            <div className="stat-box" style={{ width: '100%', cursor: 'help', padding: '4px 6px' }}>
              <div className="stat-box-label nt-term">SoL</div>
              <div className="stat-box-val">{data.sol.toFixed(1)}</div>
            </div>
          </NestedTooltip>
          <NestedTooltip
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
            <div className="stat-box" style={{ width: '100%', cursor: 'help', padding: '4px 6px' }}>
              <div className="stat-box-label nt-term">Literacy</div>
              <div className="stat-box-val">{fmtPct(data.literacy)}</div>
            </div>
          </NestedTooltip>
        </div>
      </div>

      {/* Zero-Scroll Lower Section Tabs */}
      <div className="subtabs" role="tablist" aria-label="Province sections">
        <button
          type="button"
          className={`subtab-btn ${sectionTab === 'overview' ? 'active' : ''}`}
          onClick={() => setSectionTab('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          className={`subtab-btn ${sectionTab === 'buildings' ? 'active' : ''}`}
          onClick={() => setSectionTab('buildings')}
        >
          Buildings ({builtCount})
        </button>
        <button
          type="button"
          className={`subtab-btn ${sectionTab === 'pops' ? 'active' : ''}`}
          onClick={() => setSectionTab('pops')}
        >
          Population
        </button>
      </div>

      {/* TAB 1: OVERVIEW (Compact, fits cleanly without scrolling on 900p/1080p) */}
      {sectionTab === 'overview' && (
        <div className="card state-overview-card">
          <div className="state-scene-frame">
            <ProvinceSceneArt
              terrain={selectedLoc?.terrain ?? data.terrain}
              isCoastal={data.coastal}
              urbanization={urbanization}
              gdpPerCapita={data.gdpPerCapita}
              lat={stateNode?.lat}
              stateName={data.name}
              height={stateMonuments.length > 0 ? 68 : 78}
            />
          </div>

          {/* Historical Landmarks & Active Buffs (click to inspect in Dossier) */}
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
                        <span className="state-monument-star" aria-hidden="true">★</span>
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

        {/* Selected EU5 Location Sub-Bar */}
        {selectedLoc && (
          <div className="state-loc-strip">
            <div className="row-between" style={{ marginBottom: 2 }}>
              <strong style={{ color: 'var(--ink)' }}>
                {selectedLoc.name}
                {selectedLoc.isCityState ? ' ★' : ''}
              </strong>
              <span className="num muted">
                {Math.round(selectedLoc.areaKm2).toLocaleString('en-US')} km²
              </span>
            </div>
            <div className="badge-row" style={{ gap: 4 }}>
              <button
                type="button"
                className="badge badge-brass"
                style={{ fontSize: 9.5, cursor: 'pointer' }}
                onClick={() => openGoodDetail(selectedLoc.rgoGoodId)}
                title="Open commodity detail ledger"
              >
                RGO: {GOODS[selectedLoc.rgoGoodId]?.name ?? `Good ${selectedLoc.rgoGoodId}`}
              </button>
              <span className="badge" style={{ fontSize: 9.5 }}>
                {selectedLoc.terrain ? capFirstWord(selectedLoc.terrain) : ''}
              </span>
              {selectedLoc.coastal && (
                <span className="badge badge-teal" style={{ fontSize: 9.5 }}>
                  Harbor {Math.round(selectedLoc.harborQuality * 100)}%
                </span>
              )}
            </div>
          </div>
        )}

        {/* Dual-Column Compact Instrument Strip: Control/Proximity + Market Access */}
        <div className="state-meter-grid">
          {(() => {
            const ctrl = Math.max(0, Math.min(1, data.control ?? 0.85));
            const prox = Math.max(0, Math.min(1, data.proximity ?? ctrl));
            const ctrlPct = Math.round(ctrl * 100);
            const proxPct = Math.round(prox * 100);
            const ctrlColor = ctrl >= 0.8 ? 'var(--laurel)' : ctrl >= 0.55 ? 'var(--ochre)' : 'var(--oxblood)';
            return (
              <NestedTooltip
                content={{
                  title: 'EU5 Control & Capital Proximity',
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
                  ],
                  termKeys: ['market_access', 'tax_waste'],
                }}
              >
                <div className="state-meter-cell">
                  <div className="row-between" style={{ fontSize: 10, marginBottom: 3 }}>
                    <span className="muted nt-term">Control</span>
                    <span className="num" style={{ color: ctrlColor, fontWeight: 700 }}>
                      {ctrlPct}% · {proxPct}%
                    </span>
                  </div>
                  <div className="meter" style={{ height: 5 }}>
                    <div className="meter-fill" style={{ width: `${ctrlPct}%`, background: ctrlColor }} />
                  </div>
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
              <div className="row-between" style={{ fontSize: 10, marginBottom: 3 }}>
                <span className="muted nt-term">Access</span>
                <span className="num" style={{ color: accessColor, fontWeight: 700 }}>
                  {accessPct}% ({Math.round(data.infrastructure)}/{Math.round(data.infrastructureUsed)})
                </span>
              </div>
              <div className="meter" style={{ height: 5 }}>
                <div
                  className="meter-fill"
                  style={{
                    width: `${hasInfraShortage ? Math.min(92, Math.max(18, Math.round((data.infrastructure / Math.max(1, data.infrastructureUsed)) * 100))) : accessPct}%`,
                    background: accessColor,
                  }}
                />
              </div>
            </div>
          </NestedTooltip>
        </div>

        {/* Live Bottleneck Suggestion CTA */}
        {hasBottleneckCta && data.marketBottleneck && (
            <div
              className="row-between"
              style={{
                padding: '4px 7px',
                marginBottom: 6,
                borderRadius: 2,
                background: 'var(--ochre-bg)',
                border: '1px solid var(--ochre-border)',
                fontSize: 10.5,
              }}
            >
              <span className="warn-txt">
                ⚠ {BOTTLENECK_LABELS[data.marketBottleneck.primaryIssue] ?? data.marketBottleneck.primaryIssue}
              </span>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => setLens('build', data.marketBottleneck!.suggestedBuildingId)}
              >
                + Build {suggestedBldName}
              </button>
            </div>
          )}

        {/* Free Port Toggle, Decree & Single Primary Construction CTA */}
        <div className="state-action-row">
          {data.coastal && (
            <button
              type="button"
              className={`btn btn-xs ${isFreePort ? 'btn-active' : ''}`}
              disabled={!isOwned}
              onClick={() => toggleFreePortLocal(data.stateId)}
              title="Toggle zero-duty Free Port Zone to attract entrepôt trade"
            >
              {isFreePort ? '★ Free Port' : 'Free Port'}
            </button>
          )}
          <select
            className="atlas-select"
            style={{ flex: 1 }}
            value={activeDecree}
            disabled={!isOwned}
            onChange={(e) => setStateDecreeLocal(data.stateId, e.target.value)}
            aria-label="State decree"
            title={
              DECREES.find((d) => d.id === activeDecree)?.chip ||
              'Funded from weekly treasury — no mana cost'
            }
          >
            {DECREES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          {isOwned && !hasBottleneckCta && (
            <button
              type="button"
              className="btn btn-xs btn-primary"
              onClick={() => setLens('build', 0)}
              title={`Open Construction Lens in ${data.name}`}
            >
              + Construct
            </button>
          )}
        </div>
      </div>
      )}

      {/* TAB 2: EXISTING BUILDINGS ONLY (Construction delegated to bottom-right Build Dock!) */}
      {sectionTab === 'buildings' && (
      <div className="card" style={{ padding: '8px 10px' }}>
        <div className="card-title" style={{ marginBottom: 6 }}>
          <span>Active Industries</span>
          {isOwned && (
            <button
              type="button"
              className="btn btn-xs btn-primary"
              onClick={() => setLens('build', 0)}
            >
              Build Lens ↗
            </button>
          )}
        </div>

        <div className="subtabs" style={{ marginBottom: 6 }}>
          {PILLARS.map((p) => {
            const cnt = BUILDINGS.filter((b) => b.pillar === p.id && (slotMap.get(b.id)?.level ?? 0) > 0).length;
            return (
              <button
                key={p.id}
                type="button"
                className={`subtab-btn ${activePillar === p.id ? 'active' : ''}`}
                onClick={() => setActivePillar(p.id)}
                style={{ fontSize: 9.5, padding: '3px 2px', opacity: cnt > 0 ? 1 : 0.55 }}
              >
                {p.label.slice(0, 5)} {cnt > 0 ? `(${cnt})` : ''}
              </button>
            );
          })}
        </div>

        <div className="col-gap-sm">
          {visibleBuildings.length === 0 && (
            <div className="muted" style={{ fontSize: 11, padding: '10px 4px', textAlign: 'center' }}>
              No built {activePillar} structures here. Use the bottom-right Build Lens to construct.
            </div>
          )}
          {visibleBuildings.map((b) => {
            const slot = slotMap.get(b.id);
            const level = slot?.level ?? 0;
            const activePm = slot?.activePm ?? 0;
            const emp = slot?.employmentRatio ?? 0;
            const profit = slot?.profitWeekly ?? 0;
            const blockedCoastal = b.requiresCoastal && !data.coastal;
            const blockedRiver = b.requiresRiver && !data.riverId;

            // Dynamic causal bottleneck hint
            let hint: string | null = null;
            if (level > 0 && data.marketAccess < 0.72) hint = 'Low Access → Roads/Rail';
            else if (level > 0 && emp < 0.6 && data.literacy < 0.35 && clerksPop < 300)
              hint = 'Need Clerks → Schools';
            else if (b.id === 16 && level >= 3 && data.marketAccess < 0.85)
              hint = 'Port Full → Expand Port';
            else if (level > 0 && emp < 0.5) hint = 'Understaffed → Hire/SoL';

            return (
              <div key={b.id} className="building-card">
                <div className="building-head">
                  <div>
                    <div className="building-name">
                      <button
                        type="button"
                        className="atlas-inline-link"
                        style={{ fontWeight: 700 }}
                        onClick={() =>
                          openEntityRef({
                            kind: 'building',
                            buildingId: b.id,
                            stateId: data.stateId,
                          })
                        }
                        title={`Inspect ${b.name} production methods, inputs, workforce & ownership`}
                      >
                        {b.name}
                      </button>{' '}
                      <span className="num muted" style={{ fontWeight: 500 }}>
                        Lv.{level}
                      </span>
                    </div>
                    {level > 0 && (
                      <div className="muted" style={{ fontSize: 9.5 }}>
                        Staff {fmtPct(emp)} ·{' '}
                        <span className={profit >= 0 ? 'pos' : 'neg'}>
                          {fmtMoney(profit, true)}/wk
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="row-center" style={{ gap: 4 }}>
                    {isOwned && level > 0 && (() => {
                      const lockKey = `${data.stateId}:${b.id}`;
                      const isLocked = !!lockedBuildings[lockKey];
                      return (
                        <button
                          type="button"
                          className={`btn btn-xs ${isLocked ? 'btn-active' : ''}`}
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
                          {isLocked ? 'Locked' : 'Lock'}
                        </button>
                      );
                    })()}
                    {isOwned && level > 0 && (
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        title="Downsize level"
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
                        -1
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      disabled={!isOwned || blockedCoastal || blockedRiver}
                      title={
                        blockedCoastal
                          ? 'Requires coastal state'
                          : blockedRiver
                            ? 'Requires navigable river'
                            : `Queue ${b.name} (${b.constructionCost} pts)`
                      }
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
                      +1
                    </button>
                  </div>
                </div>

                {hint && (
                  <span className="badge badge-ochre" style={{ alignSelf: 'flex-start', fontSize: 9 }}>
                    ⚠ {hint}
                  </span>
                )}

                <div className="pm-pills">
                  {b.pms.map((pm) => {
                    const locked = pm.techReq > techLevel;
                    return (
                      <button
                        key={pm.index}
                        type="button"
                        className={`pm-pill ${activePm === pm.index ? 'active' : ''}`}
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
                        E{pm.era} {pm.name.split(' ')[0]}
                        {locked ? ' 🔒' : ''}
                      </button>
                    );
                  })}
                </div>

                {/* Victoria 3 Building Ownership Composition & Nationalize / Privatize / Foreign Invest */}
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
                        <>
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
                            <div style={{ width: '100%', cursor: 'help' }}>
                              <div className="ownership-bar">
                                {aristoPct > 0 && <div className="own-seg-aristo" style={{ width: `${aristoPct}%` }} />}
                                {merchPct > 0 && <div className="own-seg-merch" style={{ width: `${merchPct}%` }} />}
                                {capPct > 0 && <div className="own-seg-capit" style={{ width: `${capPct}%` }} />}
                                {statePct > 0 && <div className="own-seg-state" style={{ width: `${statePct}%` }} />}
                                {foreignPct > 0 && <div className="own-seg-foreign" style={{ width: `${foreignPct}%` }} />}
                              </div>
                              <div className="ownership-chips" style={{ marginTop: 4 }}>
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
                        </>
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
                              className="btn btn-xs"
                              style={{ gap: 4 }}
                              onClick={() =>
                                sendCommand({
                                  op: CommandOpcode.NationalizeBuilding,
                                  countryId: playerCountryId,
                                  stateId: data.stateId,
                                  buildingId: b.id,
                                })
                              }
                            >
                              <OwnershipIcon kind="nat" />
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
                              className="btn btn-xs"
                              style={{ gap: 4 }}
                              onClick={() =>
                                sendCommand({
                                  op: CommandOpcode.PrivatizeBuilding,
                                  countryId: playerCountryId,
                                  stateId: data.stateId,
                                  buildingId: b.id,
                                })
                              }
                            >
                              <OwnershipIcon kind="priv" />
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
                              className="btn btn-xs btn-sage"
                              style={{ gap: 4 }}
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
                              <OwnershipIcon kind="foreign" />
                              <span>Foreign Invest</span>
                            </button>
                          </NestedTooltip>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* TAB 3: POPULATION (Compact, fits cleanly without scrolling — every row opens full Stratum Dossier) */}
      {sectionTab === 'pops' && (
      <div className="card" style={{ padding: '8px 10px' }}>
        <div className="card-title" style={{ marginBottom: 4 }}>
          <span>Population Strata</span>
          <span className="num muted" style={{ fontSize: 10 }}>
            {fmtCompact(data.population)} · click row for dossier
          </span>
        </div>
        <table className="atlas-table" style={{ fontSize: 10.5 }}>
          <thead>
            <tr>
              <th>Profession</th>
              <th>Pop</th>
              <th>SoL</th>
              <th>Lit</th>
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
                  <td style={{ padding: '3px 4px' }}>
                    <span className="atlas-ref-text">
                      {def?.name ?? `Prof ${p.professionId}`}
                      <span className="atlas-ref-chev"> ›</span>
                    </span>
                  </td>
                  <td className="num" style={{ padding: '3px 4px' }}>{fmtCompact(p.population)}</td>
                  <td className="num" style={{ padding: '3px 4px' }}>{p.sol.toFixed(1)}</td>
                  <td className="num" style={{ padding: '3px 4px' }}>{fmtPct(p.literacy)}</td>
                  <td className={`num ${p.unrest > 0.3 ? 'neg' : 'muted'}`} style={{ padding: '3px 4px' }}>
                    {fmtPct(p.unrest)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
});
