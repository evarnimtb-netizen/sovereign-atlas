import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ASIA_POLITY_BY_KEY } from '../data/asiaPolities.ts';
import { WORLD_POLITY_BY_KEY } from '../data/worldPolities.ts';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { PEACE_CLAUSES, WAR_GOALS, WarGoalId } from '../data/warGoals.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  fmtPct,
  offerPeaceDeal,
  openEntityRef,
  openGoodDetail,
  pushToast,
  sendCommand,
  setActiveDrawer,
  setMilitaryFactorsLocal,
  setTheaterMeta,
  setTheaterMetaLocal,
  useStoreSlice,
} from '../store/gameStore.ts';
import {
  GoodIcon,
  IgEmblem,
  ProfessionIcon,
  UiIcon,
  type UiIconName,
} from './icons/index.tsx';
import { EmptyActionState, ThresholdBar } from './primitives/index.ts';
import { NestedTooltip, type TooltipRow } from './NestedTooltip.tsx';

const MAJOR_RIVERS = new Set(['Rhine', 'Danube', 'Volga', 'Vistula', 'Rhone', 'Po', 'Elbe']);
const REGIONAL_RIVERS = new Set(['Seine', 'Thames']);

const ROLE_LABELS: Readonly<Record<string, string>> = {
  ruler: 'Ruler',
  chancellor: 'Chancellor',
  treasurer: 'Treasurer',
  marshal: 'Marshal',
  admiral: 'Admiral',
};

interface PeaceBreakdownEntry {
  acceptance: number;
  willAccept: boolean;
  reasons: Array<{ label: string; delta: number }>;
}

interface WarRoomExtFields {
  totalTroops?: number;
  totalRegiments?: number;
  peaceBreakdown?: Record<number, PeaceBreakdownEntry>;
  theaterMeta?: Array<{ theaterId: number; priority: number; generalIdx: number }>;
  battleModifiers?: {
    riverPenaltyPct: number;
    supplyRatio: number;
    weeklyDrainA: number;
    weeklyDrainB: number;
  };
}

function riverCrossingBadge(riverId: string | null | undefined): {
  label: string;
  cls: string;
} {
  if (riverId && MAJOR_RIVERS.has(riverId)) {
    return { label: `Major River (${riverId}) · −28% Atk`, cls: 'badge-terracotta' };
  }
  if (riverId && REGIONAL_RIVERS.has(riverId)) {
    return { label: `Regional River (${riverId}) · −12% Atk`, cls: 'badge-ochre' };
  }
  return { label: 'Minor Stream · −2% Atk', cls: 'badge-cobalt' };
}

function MiniWarFlag({ spec, width = 20, height = 13 }: { spec: FlagSpec; width?: number; height?: number }) {
  const [c0, c1, c2] = spec.colors;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 30 20"
      className="diplo-flag-svg"
      aria-hidden="true"
    >
      {spec.pattern === 'h-bicolor' ? (
        <>
          <rect x={0} y={0} width={30} height={10} fill={c0} />
          <rect x={0} y={10} width={30} height={10} fill={c1} />
        </>
      ) : spec.pattern === 'v-bicolor' ? (
        <>
          <rect x={0} y={0} width={15} height={20} fill={c0} />
          <rect x={15} y={0} width={15} height={20} fill={c1} />
        </>
      ) : spec.pattern === 'h-tricolor' || spec.pattern === 'fess' ? (
        <>
          <rect x={0} y={0} width={30} height={6.7} fill={c0} />
          <rect x={0} y={6.7} width={30} height={6.7} fill={c1} />
          <rect x={0} y={13.3} width={30} height={6.7} fill={c2} />
        </>
      ) : spec.pattern === 'v-tricolor' ? (
        <>
          <rect x={0} y={0} width={10} height={20} fill={c0} />
          <rect x={10} y={0} width={10} height={20} fill={c1} />
          <rect x={20} y={0} width={10} height={20} fill={c2} />
        </>
      ) : spec.pattern === 'cross' || spec.pattern === 'greek-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={12.5} y={0} width={5} height={20} fill={c1} />
          <rect x={0} y={7.5} width={30} height={5} fill={c1} />
        </>
      ) : spec.pattern === 'nordic-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={9} y={0} width={4.2} height={20} fill={c1} />
          <rect x={0} y={7.9} width={30} height={4.2} fill={c1} />
        </>
      ) : spec.pattern === 'saltire' || spec.pattern === 'union-jack' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <path d="M0,0 L30,20 M30,0 L0,20" stroke={c1} strokeWidth={3.6} />
          {spec.pattern === 'union-jack' && (
            <>
              <rect x={12.5} y={0} width={5} height={20} fill="#f4efe4" />
              <rect x={0} y={7.5} width={30} height={5} fill="#f4efe4" />
              <rect x={13.5} y={0} width={3} height={20} fill={c2} />
              <rect x={0} y={8.5} width={30} height={3} fill={c2} />
            </>
          )}
        </>
      ) : (
        <rect x={0} y={0} width={30} height={20} fill={c0} />
      )}
      {spec.emblem !== 'none' ? (
        <circle cx={15} cy={10} r={3} fill={spec.emblemColor} opacity={0.9} />
      ) : null}
      <rect x={0.5} y={0.5} width={29} height={19} fill="none" stroke="rgba(34,22,12,0.55)" strokeWidth={1} />
    </svg>
  );
}

export const WarRoomPanel = memo(function WarRoomPanel() {
  const warRoom = useStoreSlice((s) => s.warRoomView);
  const diplomacy = useStoreSlice((s) => s.diplomacyView);
  const countriesCompact = useStoreSlice((s) => s.snapshot?.countriesCompact ?? []);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const cabinet = useStoreSlice((s) => s.cabinet);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const graph = useStoreSlice((s) => s.graph);
  const owners = useStoreSlice((s) => s.mapBuffers?.stateOwners ?? null);
  const theaterMeta = useStoreSlice((s) => s.prefs.theaterMeta);
  const prefs = useStoreSlice((s) => s.prefs);
  const countries = getBookmarkCountries(bookmark);

  const warExt = (warRoom ?? null) as (typeof warRoom & WarRoomExtFields) | null;

  const [targetCountryId, setTargetCountryId] = useState<number>(playerCountryId === 7 ? 3 : 7);
  const [targetPickerOpen, setTargetPickerOpen] = useState<boolean>(false);
  const [targetSearch, setTargetSearch] = useState<string>('');
  const [targetRegion, setTargetRegion] = useState<'all' | 'neighbors' | 'europe' | 'asia' | 'africa' | 'americas' | 'oceania'>('all');
  const targetPickerRef = useRef<HTMLDivElement | null>(null);
  const [goalKind, setGoalKind] = useState<number>(WarGoalId.Reparations);
  const [goalStateId, setGoalStateId] = useState<number>(0);
  const [confirmingWar, setConfirmingWar] = useState<boolean>(false);
  const [peaceOpenWarId, setPeaceOpenWarId] = useState<number | null>(null);
  const [peaceTermMask, setPeaceTermMask] = useState<number>(0);
  const [peaceStates, setPeaceStates] = useState<number[]>([]);

  useEffect(() => {
    if (targetCountryId === playerCountryId) {
      const fallback = countries.find((c) => c.id !== playerCountryId)?.id ?? 0;
      setTargetCountryId(fallback);
    }
  }, [playerCountryId, targetCountryId, countries]);

  useEffect(() => {
    if (!targetPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (targetPickerRef.current && !targetPickerRef.current.contains(e.target as Node)) {
        setTargetPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [targetPickerOpen]);

  // Debounced military sliders (commit WASM + SFX on pointer-up / blur / key-up)
  const [draftManpower, setDraftManpower] = useState<number>(prefs.milManpower);
  const [draftQuality, setDraftQuality] = useState<number>(prefs.milQuality);
  const [draftSupply, setDraftSupply] = useState<number>(prefs.milSupply);
  const [draftTheaterPrio, setDraftTheaterPrio] = useState<Record<number, number>>({});

  useEffect(() => {
    setDraftManpower(prefs.milManpower);
    setDraftQuality(prefs.milQuality);
    setDraftSupply(prefs.milSupply);
  }, [prefs.milManpower, prefs.milQuality, prefs.milSupply]);

  // Filter State Cession targets strictly to `targetCountryId`'s owned states
  const targetOwnedStates = useMemo(() => {
    if (!graph) return [];
    if (owners) return graph.states.filter((st) => owners[st.id] === targetCountryId);
    return graph.states.slice(0, 60);
  }, [graph, owners, targetCountryId]);

  useEffect(() => {
    if (targetOwnedStates.length > 0 && !targetOwnedStates.some((s) => s.id === goalStateId)) {
      setGoalStateId(targetOwnedStates[0].id);
    }
  }, [targetOwnedStates, goalStateId]);

  // Reset war confirmation if target or goal changes
  useEffect(() => {
    setConfirmingWar(false);
  }, [targetCountryId, goalKind, goalStateId]);

  const commitMilitaryFactors = (mp: number, q: number, sup: number) => {
    setMilitaryFactorsLocal(mp, q, sup);
  };

  const neighborIds = useMemo(() => {
    const set = new Set<number>();
    if (!graph || !owners) return set;
    for (const e of graph.edges) {
      const ca = owners[e.from];
      const cb = owners[e.to];
      if (ca === playerCountryId && cb !== playerCountryId && cb >= 0) set.add(cb);
      if (cb === playerCountryId && ca !== playerCountryId && ca >= 0) set.add(ca);
    }
    return set;
  }, [graph, owners, playerCountryId]);

  const generals = cabinet;
  const targetSeed = countries[targetCountryId] ?? countries[0];
  const filteredTargetCountries = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    const relMap = new Map((diplomacy?.relations ?? []).map((r) => [r.countryId, r]));
    return countries.filter((c) => {
      if (c.id === playerCountryId) return false;
      const isAsia = ASIA_POLITY_BY_KEY.has(c.key);
      const wm = WORLD_POLITY_BY_KEY.get(c.key);
      if (targetRegion === 'europe' && (isAsia || wm)) return false;
      if (targetRegion === 'asia' && !isAsia) return false;
      if (targetRegion === 'africa' && wm?.continent !== 'africa') return false;
      if (targetRegion === 'americas' && wm?.continent !== 'namerica' && wm?.continent !== 'samerica') return false;
      if (targetRegion === 'oceania' && wm?.continent !== 'oceania') return false;
      if (targetRegion === 'neighbors') {
        const rel = relMap.get(c.id);
        if (!neighborIds.has(c.id) && !rel?.rival && !rel?.atWar) return false;
      }
      if (!q) return true;
      return (
        c.shortName.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.capitalHubName.toLowerCase().includes(q)
      );
    });
  }, [countries, playerCountryId, neighborIds, targetSearch, targetRegion, diplomacy?.relations]);
  const targetRel = diplomacy?.relations.find((r) => r.countryId === targetCountryId);
  const targetCompact = countriesCompact.find((c) => c.countryId === targetCountryId);

  // Unified Army Count matching `[Country]` tab (uses WASM `totalTroops`/`totalRegiments` when exported)
  const fallbackPower = country?.militaryPower ?? 30;
  const totalTroops = warExt?.totalTroops ?? Math.round(fallbackPower * 1150);
  const totalRegiments = warExt?.totalRegiments ?? Math.max(1, Math.round(totalTroops / 1000));
  const estUpkeep = (country?.weeklyExpense ?? 0) * 0.28;
  const estWarUpkeep = estUpkeep * 1.45;
  const enemyPower =
    (targetCompact as { militaryPower?: number } | undefined)?.militaryPower ?? 35;
  const enemyEstTroops = Math.round(enemyPower * 1150);

  // Known diplomatic allies/warnings for war confirmation
  const ourAlliesWithTarget = targetRel?.allied || targetRel?.defensivePact;
  const targetGoalLabel = WAR_GOALS[goalKind]?.label ?? 'Humiliate';
  const targetStateName =
    goalKind === WarGoalId.StateCession
      ? targetOwnedStates.find((s) => s.id === goalStateId)?.name ?? 'Border Province'
      : null;

  const confirmAndDeclareWar = () => {
    sendCommand({
      op: CommandOpcode.DeclareWar,
      attackerId: playerCountryId,
      defenderId: targetCountryId,
      goalKind,
      goalStateId: goalKind === WarGoalId.StateCession ? goalStateId : 0,
    });
    setConfirmingWar(false);
    pushToast(`Declared war on ${targetSeed.shortName} (${targetGoalLabel})`, 'warn');
  };

  const getCountryFlagSpec = (cid: number): FlagSpec => {
    const c = countries[cid] ?? countries[0];
    return getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);
  };

  const hasActiveWars = (warRoom?.activeWars.length ?? 0) > 0;
  const hasTheaters = (warRoom?.theaters.length ?? 0) > 0;
  const battleMods = warExt?.battleModifiers;

  const wasmTheaterMetaById = useMemo(() => {
    const map = new Map<number, { priority: number; generalIdx: number }>();
    for (const tm of warExt?.theaterMeta ?? []) {
      map.set(tm.theaterId, { priority: tm.priority, generalIdx: tm.generalIdx });
    }
    return map;
  }, [warExt?.theaterMeta]);

  const activeWarsSection = (
    <div className="card">
      <div className="card-title">
        <span className="pd-row">
          <span className="pd-icon-badge">
            <UiIcon name="war" size={22} tone="neg" />
          </span>
          <span>Active Wars ({warRoom?.activeWars.length ?? 0})</span>
        </span>
      </div>
      {!warRoom || warRoom.activeWars.length === 0 ? (
        <EmptyActionState
          icon={<UiIcon name="envoys" size={24} tone="brass" />}
          title="The Continent Is at Peace"
          hint="Prepare a diplomatic play or rally allies before opening theaters."
          actionLabel="Open Diplomacy →"
          onAction={() => setActiveDrawer('diplomacy', true)}
          className="war-empty-peace"
        />
      ) : (
        <div className="col-gap-sm">
          {warRoom.activeWars.map((w) => {
            const atk = countries[w.attackerId]?.shortName ?? `C${w.attackerId}`;
            const def = countries[w.defenderId]?.shortName ?? `C${w.defenderId}`;
            const isMine = w.attackerId === playerCountryId || w.defenderId === playerCountryId;
            const goal = WAR_GOALS[w.goalKind]?.label ?? 'Conquest';
            const supportAPct = Math.max(0, Math.min(100, (w.warSupportA + 100) / 2));
            const supportBPct = Math.max(0, Math.min(100, (w.warSupportB + 100) / 2));
            const pb = warExt?.peaceBreakdown?.[w.warId];
            const peaceRows: TooltipRow[] = pb
              ? pb.reasons.map((r) => ({
                  label: r.label,
                  value: `${r.delta >= 0 ? '+' : ''}${Math.round(r.delta)}`,
                  tone: r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : 'muted',
                }))
              : [
                  { label: `${atk} War Support`, value: `${Math.round(w.warSupportA)}`, tone: 'neutral' },
                  { label: `${def} War Support`, value: `${Math.round(w.warSupportB)}`, tone: 'neutral' },
                ];
            const peaceBadgeText = pb
              ? `${pb.willAccept ? 'Accept' : 'Refuse'} ${pb.acceptance >= 0 ? '+' : ''}${Math.round(pb.acceptance)}`
              : null;
            const peaceWillAccept = pb ? pb.willAccept && pb.acceptance >= 0 : false;
            const peaceWillRefuse = pb ? !pb.willAccept || pb.acceptance < 0 : false;

            return (
              <div key={w.warId} className="building-card">
                <div className="pd-between">
                  <strong className="pd-row u-fs-md">
                    <MiniWarFlag spec={getCountryFlagSpec(w.attackerId)} width={18} height={12} />
                    <button
                      type="button"
                      className="entity-link"
                      onClick={() => openEntityRef({ kind: 'country', countryId: w.attackerId })}
                    >
                      {atk}
                    </button>
                    <UiIcon name="war" size={11} tone="muted" />
                    <MiniWarFlag spec={getCountryFlagSpec(w.defenderId)} width={18} height={12} />
                    <button
                      type="button"
                      className="entity-link"
                      onClick={() => openEntityRef({ kind: 'country', countryId: w.defenderId })}
                    >
                      {def}
                    </button>
                  </strong>
                  <span className="badge badge-terracotta">{goal}</span>
                </div>

                <div className="pd-between muted pd-muted-sm">
                  <span>{atk} Support</span>
                  <span className="num">{Math.round(w.warSupportA)}</span>
                </div>
                <div className="meter pd-meter-sm">
                  <div className="meter-fill war-support-a" style={{ width: `${supportAPct}%` }} />
                </div>

                <div className="pd-between muted pd-muted-sm">
                  <span>{def} Support</span>
                  <span className="num">{Math.round(w.warSupportB)}</span>
                </div>
                <div className="meter pd-meter-sm">
                  <div className="meter-fill war-support-b" style={{ width: `${supportBPct}%` }} />
                </div>

                {isMine && (() => {
                  const isOpenBuilder = peaceOpenWarId === w.warId;
                  const budget = w.warScoreBudget ?? 0;
                  const maxStates = w.maxCessionStates ?? 1;
                  const candidates = w.cessionCandidates ?? [];
                  const selectedCost =
                    PEACE_CLAUSES.reduce((acc, cl) => acc + ((peaceTermMask & cl.flag) !== 0 ? cl.cost : 0), 0) +
                    peaceStates.reduce((acc, sid) => {
                      const c = candidates.find((x) => x.stateId === sid);
                      return acc + (c?.cost ?? 20);
                    }, 0);
                  const enemyWs = w.attackerId === playerCountryId ? w.warSupportB : w.warSupportA;
                  const canAcceptCustom =
                    (peaceTermMask === 0 && peaceStates.length === 0) ||
                    (peaceStates.length <= maxStates &&
                      (selectedCost <= budget || (enemyWs < 10 && selectedCost <= budget + 15)));
                  const scaleReasons: string[] = [];
                  if ((w.casBonus ?? 0) > 0) scaleReasons.push(`+${w.casBonus} casualties`);
                  if ((w.durBonus ?? 0) > 0) scaleReasons.push(`+${w.durBonus} duration`);
                  if ((w.scaleBonus ?? 0) > 0) scaleReasons.push(`+${w.scaleBonus} scale`);

                  const enemyName = w.attackerId === playerCountryId ? def : atk;
                  const topNegativeReason = pb?.reasons?.find((r) => r.delta < 0)?.label;
                  const notifyPeaceRefusal = (actionLabel: string) => {
                    if (!pb || pb.willAccept || pb.acceptance >= 0) return false;
                    const detail = topNegativeReason ? ` · ${topNegativeReason}` : '';
                    pushToast(
                      `${enemyName} refuses ${actionLabel} (Acceptance ${Math.round(pb.acceptance)}${detail} — capture the war goal or raise war score)`,
                      'warn',
                    );
                    return true;
                  };

                  return (
                    <>
                      <div className="pd-between-tight pd-mt-1">
                        <NestedTooltip
                          content={{
                            title: 'Offer White Peace',
                            value: pb ? `${pb.willAccept ? 'Will Accept' : 'Will Refuse'} (${pb.acceptance >= 0 ? '+' : ''}${Math.round(pb.acceptance)})` : 'Negotiate',
                            category: 'military',
                            description: 'Ends the war with status quo borders and no reparations.',
                            rows: peaceRows,
                          }}
                        >
                          <button
                            type="button"
                            className={`btn btn-xs u-flex-1 ${peaceWillAccept ? 'btn-sage' : ''}`}
                            onClick={() => {
                              sendCommand({
                                op: CommandOpcode.OfferPeace,
                                warId: w.warId,
                                fromCountryId: playerCountryId,
                                whitePeace: true,
                              });
                              notifyPeaceRefusal('White Peace');
                            }}
                          >
                            <UiIcon
                              name={peaceWillRefuse ? 'cross' : 'truce'}
                              size={14}
                              tone={peaceWillRefuse ? 'neg' : undefined}
                            />
                            <span>White Peace</span>
                          </button>
                        </NestedTooltip>
                        <button
                          type="button"
                          className={`btn btn-xs u-flex-1 ${isOpenBuilder ? 'btn-primary' : ''}`}
                          onClick={() => {
                            if (isOpenBuilder) {
                              setPeaceOpenWarId(null);
                            } else {
                              setPeaceOpenWarId(w.warId);
                              setPeaceTermMask(w.primaryGoalFlag ?? 0);
                              setPeaceStates(
                                w.goalKind === WarGoalId.StateCession && w.goalStateId >= 0
                                  ? [w.goalStateId]
                                  : [],
                              );
                            }
                          }}
                        >
                          <UiIcon name="decree" size={14} />
                          <span>{isOpenBuilder ? 'Close Treaty' : 'Peace Treaty'}</span>
                        </button>
                        <NestedTooltip
                          content={{
                            title: `Enforce ${goal}`,
                            value: peaceBadgeText ?? 'Press Demand',
                            category: 'military',
                            description:
                              'Demands primary war goal immediately. Enemy accepts once war support and front progress tip decisively in your favor.',
                            rows: peaceRows,
                          }}
                        >
                          <button
                            type="button"
                            className={`btn btn-xs u-flex-1 ${peaceWillAccept ? 'btn-sage' : ''}`}
                            onClick={() => {
                              sendCommand({
                                op: CommandOpcode.OfferPeace,
                                warId: w.warId,
                                fromCountryId: playerCountryId,
                                whitePeace: false,
                              });
                              notifyPeaceRefusal(goal);
                            }}
                          >
                            <UiIcon
                              name={peaceWillAccept ? 'check' : 'cross'}
                              size={14}
                              tone={peaceWillAccept ? undefined : 'neg'}
                            />
                            <span>{peaceBadgeText ? `Enforce (${peaceBadgeText})` : 'Enforce'}</span>
                          </button>
                        </NestedTooltip>
                      </div>

                      {isOpenBuilder && (
                        <div className="peace-builder-box">
                          <div className="pd-between">
                            <span className="peace-builder-title">Multi-Province Treaty Builder</span>
                            <span className={`badge num ${selectedCost > budget ? 'badge-terracotta' : 'badge-sage'}`}>
                              Score {selectedCost} / {budget}
                            </span>
                          </div>
                          <div className="meter pd-meter-sm">
                            <div
                              className={`meter-fill ${selectedCost > budget ? 'is-danger' : 'is-sage'}`}
                              style={{ width: `${Math.min(100, budget > 0 ? (selectedCost / budget) * 100 : selectedCost > 0 ? 100 : 0)}%` }}
                            />
                          </div>
                          <div className="peace-clause-grid">
                            {PEACE_CLAUSES.map((cl) => {
                              const checked = (peaceTermMask & cl.flag) !== 0;
                              return (
                                <button
                                  key={cl.flag}
                                  type="button"
                                  className={`peace-clause-chip ${checked ? 'is-active' : ''}`}
                                  title={cl.hint}
                                  onClick={() => setPeaceTermMask((m) => m ^ cl.flag)}
                                >
                                  <span>{cl.label}</span>
                                  <span className="num">{cl.cost}</span>
                                </button>
                              );
                            })}
                          </div>
                          <div className="pd-between muted pd-muted-xs">
                            <span>
                              Provinces: <strong className="num">{peaceStates.length} / {maxStates}</strong>
                              {scaleReasons.length > 0 ? ` (${scaleReasons.join(', ')})` : ' (small war cap)'}
                            </span>
                            <span>Occupied: −20% cost</span>
                          </div>
                          {candidates.length === 0 ? (
                            <div className="muted pd-muted-xs">No non-capital enemy provinces eligible for cession.</div>
                          ) : (
                            <div className="peace-state-list">
                              {candidates.map((cc) => {
                                const stName = graph?.states[cc.stateId]?.name ?? `State ${cc.stateId}`;
                                const picked = peaceStates.includes(cc.stateId);
                                const atCap = !picked && peaceStates.length >= maxStates;
                                return (
                                  <button
                                    key={cc.stateId}
                                    type="button"
                                    disabled={atCap}
                                    className={`peace-state-row ${picked ? 'is-selected' : ''}`}
                                    onClick={() =>
                                      setPeaceStates((prev) =>
                                        prev.includes(cc.stateId)
                                          ? prev.filter((id) => id !== cc.stateId)
                                          : prev.length < maxStates
                                            ? [...prev, cc.stateId]
                                            : prev,
                                      )
                                    }
                                  >
                                    <span className="peace-state-name">
                                      <span>{stName}</span>
                                      {cc.occupied && <span className="peace-occ-tag">Occupied −20%</span>}
                                    </span>
                                    <span className="num peace-state-cost">{cc.cost} ws</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <div className="pd-between-tight pd-mt-1">
                            <button
                              type="button"
                              className="btn btn-xs btn-sage u-flex-1"
                              disabled={!canAcceptCustom}
                              onClick={() => {
                                offerPeaceDeal(w.warId, peaceTermMask, peaceStates);
                                const refused = notifyPeaceRefusal('peace treaty');
                                if (!refused) {
                                  pushToast(
                                    peaceStates.length > 0 || peaceTermMask > 0
                                      ? `Sent treaty (${selectedCost} ws, ${peaceStates.length} province${peaceStates.length === 1 ? '' : 's'})`
                                      : 'Offered white peace',
                                    'info',
                                  );
                                  setPeaceOpenWarId(null);
                                }
                              }}
                            >
                              {canAcceptCustom ? `Send Treaty (${selectedCost} ws)` : 'Exceeds War Score'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs"
                              onClick={() => {
                                setPeaceTermMask(0);
                                setPeaceStates([]);
                              }}
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const strategicTheatersSection = hasTheaters && warRoom ? (
    <div className="card">
      <div className="card-title">
        <span className="pd-row">
          <span className="pd-icon-badge">
            <UiIcon name="globe" size={20} tone="brass" />
          </span>
          <span>Strategic Theaters ({warRoom.theaters.length})</span>
        </span>
      </div>
      <div className="col-gap-sm">
        {warRoom.theaters.map((th) => {
          const localMeta = theaterMeta[th.theaterId] ?? {
            generalId: null,
            targetStateId: th.focusStateId,
            supplyPriority: 1.0,
            posture: 1 as 0 | 1 | 2,
          };
          const wasmMeta = wasmTheaterMetaById.get(th.theaterId);
          const effectivePriority =
            draftTheaterPrio[th.theaterId] ?? wasmMeta?.priority ?? localMeta.supplyPriority;
          const assignedGeneralIdx =
            wasmMeta && wasmMeta.generalIdx >= 0
              ? wasmMeta.generalIdx
              : localMeta.generalId !== null
                ? generals.findIndex((g) => g.leaderId === localMeta.generalId)
                : -1;
          const isAtk = th.attackerId === playerCountryId;
          const supply = isAtk ? th.attackerSupply : th.defenderSupply;
          const supplyToneCls =
            supply >= 0.75 ? 'tone-pos' : supply >= 0.45 ? 'tone-warn' : 'tone-neg';
          const focusState = graph?.states[th.focusStateId];
          const focusName = focusState?.name ?? `State ${th.focusStateId}`;
          const crossing = riverCrossingBadge(focusState?.riverId);
          const frontPct = Math.max(4, Math.min(96, Math.round(th.frontProgress * 100)));
          const atkName = countries[th.attackerId]?.shortName ?? `C${th.attackerId}`;
          const defName = countries[th.defenderId]?.shortName ?? `C${th.defenderId}`;

          return (
            <div key={th.theaterId} className="building-card">
              <div className="pd-between">
                <button
                  type="button"
                  className="entity-link pd-row u-fs-sm u-fw-bold"
                  onClick={() => flyToState(th.focusStateId)}
                  title={`Center globe on ${focusName}`}
                >
                  <UiIcon name="locate" size={14} tone="brass" />
                  <span>Theater #{th.theaterId} · {focusName}</span>
                </button>
                <span className="badge badge-ochre num">
                  Front {Math.round(th.frontProgress * 100)}%
                </span>
              </div>

              {/* Visual Front Tug-of-War Bar */}
              <div className="war-tug-box">
                <div className="war-tug-sides">
                  <span className="war-tug-side">
                    <MiniWarFlag spec={getCountryFlagSpec(th.attackerId)} width={18} height={12} />
                    <strong>{atkName}</strong>
                    <UiIcon name="manpower" size={12} tone="info" />
                    <span className="num">{fmtCompact(th.attackerStrength)}</span>
                    <UiIcon name="supply" size={12} tone="brass" />
                    <span className="num">{Math.round(th.attackerSupply * 100)}%</span>
                  </span>
                  <span className="war-tug-side war-tug-side-right">
                    <span className="num">{Math.round(th.defenderSupply * 100)}%</span>
                    <UiIcon name="supply" size={12} tone="brass" />
                    <span className="num">{fmtCompact(th.defenderStrength)}</span>
                    <UiIcon name="manpower" size={12} tone="neg" />
                    <strong>{defName}</strong>
                    <MiniWarFlag spec={getCountryFlagSpec(th.defenderId)} width={18} height={12} />
                  </span>
                </div>
                <div
                  className="war-tug-track"
                  role="img"
                  aria-label={`Front line progress ${frontPct}% (${atkName} vs ${defName})`}
                >
                  <div className="war-tug-atk" style={{ width: `${frontPct}%` }} />
                  <div className="war-tug-def" />
                  <div className="war-tug-mid" aria-hidden="true" />
                  <span className="war-tug-marker" style={{ left: `${frontPct}%` }} aria-hidden="true">
                    <UiIcon name="war" size={14} />
                  </span>
                </div>
              </div>

              <div className="war-battle-mods">
                <NestedTooltip
                  content={{
                    title: 'Hydrological River Crossing',
                    value: crossing.label,
                    description:
                      focusState?.riverId && MAJOR_RIVERS.has(focusState.riverId)
                        ? `Advancing across a major navigable river (${focusState.riverId}) heavily penalizes attacker combat projection.`
                        : focusState?.riverId && REGIONAL_RIVERS.has(focusState.riverId)
                          ? `Crossing a regional river (${focusState.riverId}) imposes a moderate tactical penalty on advancing troops.`
                          : 'Minor streams and creeks offer negligible resistance to advancing armies.',
                    rows: [
                      {
                        label: 'Attacker Strength (Advance)',
                        value:
                          battleMods && battleMods.riverPenaltyPct > 0
                            ? `−${Math.round(battleMods.riverPenaltyPct)}%`
                            : focusState?.riverId && MAJOR_RIVERS.has(focusState.riverId)
                              ? '−28% (0.72×)'
                              : focusState?.riverId && REGIONAL_RIVERS.has(focusState.riverId)
                                ? '−12% (0.88×)'
                                : '−2% (0.98×)',
                        tone:
                          focusState?.riverId && MAJOR_RIVERS.has(focusState.riverId)
                            ? 'neg'
                            : focusState?.riverId && REGIONAL_RIVERS.has(focusState.riverId)
                              ? 'warn'
                              : 'pos',
                      },
                      { label: 'Applies To', value: 'Advance posture only', tone: 'muted' },
                    ],
                  }}
                >
                  <span className={`badge pd-badge-sm u-help ${crossing.cls}`}>
                    <UiIcon name="access" size={12} />
                    <span>{crossing.label}</span>
                  </span>
                </NestedTooltip>
                <span className="badge num pd-badge-sm">
                  Cas {fmtCompact(th.casualtiesA)}/{fmtCompact(th.casualtiesB)}
                </span>
                {th.isBlockadingA && (
                  <span
                    className="badge badge-cobalt num pd-badge-sm"
                    title="Port-weighted naval blockade cutting enemy supply, treasury, and war support"
                  >
                    <UiIcon name="trade" size={11} />
                    <span>{atkName} Blockade {Math.round((th.blockadeStrengthA ?? 0) * 100)}%</span>
                  </span>
                )}
                {th.isBlockadingB && (
                  <span
                    className="badge badge-cobalt num pd-badge-sm"
                    title="Port-weighted naval blockade cutting attacker supply, treasury, and war support"
                  >
                    <UiIcon name="trade" size={11} />
                    <span>{defName} Blockade {Math.round((th.blockadeStrengthB ?? 0) * 100)}%</span>
                  </span>
                )}
                {th.isAmphibious && (
                  <span
                    className="badge badge-terracotta num pd-badge-sm"
                    title="Overseas amphibious landing across sea/strait mitigated by port capacity & tech"
                  >
                    <UiIcon name="globe" size={11} />
                    <span>Amphibious −{Math.round((1 - (th.amphibiousMult ?? 1)) * 100)}%</span>
                  </span>
                )}
                {battleMods && (
                  <span className="badge badge-ochre num pd-badge-sm">
                    Drain {battleMods.weeklyDrainA.toFixed(1)}/{battleMods.weeklyDrainB.toFixed(1)}/w
                  </span>
                )}
              </div>

              <NestedTooltip
                content={{
                  title: 'Theater Supply Health',
                  value: fmtPct(supply),
                  description:
                    'Measures frontline Arms, Grain, and Steel deliveries along your national market logistics.',
                  rows: [
                    {
                      label: 'Effect',
                      value: supply >= 0.75 ? 'Full combat strength' : 'Severe attrition & collapse',
                      tone: supply >= 0.75 ? 'pos' : 'neg',
                    },
                    ...(battleMods
                      ? [{ label: 'Logistics Ratio', value: fmtPct(battleMods.supplyRatio), tone: 'neutral' as const }]
                      : []),
                  ],
                }}
              >
                <div className="u-full-w u-help">
                  <div className="pd-between pd-muted-sm">
                    <span className="pd-row-tight muted nt-term">
                      <UiIcon name="supply" size={14} />
                      <span>Supply Health</span>
                    </span>
                    <span className={`num war-supply-val ${supplyToneCls}`}>
                      {fmtPct(supply)}
                    </span>
                  </div>
                  <ThresholdBar
                    value={supply}
                    normalized
                    thresholds={[45, 75]}
                    ariaLabel="Theater Supply Health"
                  />
                </div>
              </NestedTooltip>

              <div className="pd-between-tight">
                {(() => {
                  const livePosture =
                    th.attackerId === playerCountryId
                      ? (th.attackerPosture ?? localMeta.posture)
                      : th.defenderId === playerCountryId
                        ? (th.defenderPosture ?? localMeta.posture)
                        : localMeta.posture;
                  const occUs =
                    th.attackerId === playerCountryId
                      ? (th.occupiedByAttacker ?? 0)
                      : (th.occupiedByDefender ?? 0);
                  const occThem =
                    th.attackerId === playerCountryId
                      ? (th.occupiedByDefender ?? 0)
                      : (th.occupiedByAttacker ?? 0);
                  return (
                    <>
                      {(occUs > 0 || occThem > 0) && (
                        <div className="pd-muted-xs u-w-full" style={{ flexBasis: '100%', marginBottom: 4 }}>
                          Frontline Occupied: <strong className="pos">{occUs} enemy</strong> · <strong className="neg">{occThem} ours</strong>
                        </div>
                      )}
                      {(
                        [
                          {
                            id: 0 as const,
                            label: 'Hold',
                            icon: 'defensive-pact' as UiIconName,
                            desc: 'Entrench along rivers & fortifications (+24% defense, −32% casualties, slows enemy advance).',
                          },
                          {
                            id: 1 as const,
                            label: 'Advance',
                            icon: 'war' as UiIconName,
                            desc: 'All-out offensive (+22% attack, +35% faster border capture, +28% casualties & supply draw).',
                          },
                          {
                            id: 2 as const,
                            label: 'Raid',
                            icon: 'radicals' as UiIconName,
                            desc: 'Harass enemy logistics (−24% enemy supply, +devastation, −22% own casualties).',
                          },
                        ]
                      ).map((st) => (
                        <NestedTooltip
                          key={st.id}
                          content={{
                            title: `Order: ${st.label}`,
                            category: 'military',
                            description: st.desc,
                          }}
                        >
                          <button
                            type="button"
                            className={`btn btn-xs war-posture-btn ${livePosture === st.id ? 'btn-active' : ''}`}
                            onClick={() => {
                              setTheaterMetaLocal(th.theaterId, { posture: st.id });
                              sendCommand({
                                op: CommandOpcode.SetTheaterPosture,
                                theaterId: th.theaterId,
                                countryId: playerCountryId,
                                posture: st.id,
                              });
                            }}
                          >
                            <UiIcon name={st.icon} size={22} />
                            <span>{st.label}</span>
                          </button>
                        </NestedTooltip>
                      ))}
                    </>
                  );
                })()}
              </div>

              <div className="war-select-wrap">
                <UiIcon name="cabinet" size={20} tone="brass" />
                <select
                  className="atlas-select u-flex-1"
                  value={assignedGeneralIdx >= 0 ? String(assignedGeneralIdx) : ''}
                  aria-label={`Assign general to theater ${th.theaterId}`}
                  onChange={(e) => {
                    const idx = e.target.value === '' ? -1 : Number(e.target.value);
                    const gen = idx >= 0 ? generals[idx] : null;
                    setTheaterMetaLocal(th.theaterId, {
                      generalId: gen ? gen.leaderId : null,
                    });
                    setTheaterMeta(th.theaterId, effectivePriority, idx);
                  }}
                >
                  <option value="">Assign Cabinet Commander…</option>
                  {generals.map((g, idx) => (
                    <option key={g.leaderId} value={idx}>
                      {g.name} · {ROLE_LABELS[g.role] ?? g.role} · {g.military} Mil
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="pd-between pd-muted-xs">
                  <span className="muted pd-row-tight">
                    <UiIcon name="supply" size={14} />
                    <span>Supply Priority</span>
                  </span>
                  <span className="num">{Math.round(effectivePriority * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.1}
                  value={effectivePriority}
                  className="atlas-slider"
                  aria-label={`Supply priority for theater ${th.theaterId}`}
                  onChange={(e) => {
                    const nextPrio = Number(e.target.value);
                    setDraftTheaterPrio((prev) => ({ ...prev, [th.theaterId]: nextPrio }));
                  }}
                  onPointerUp={(e) => {
                    const nextPrio = Number((e.target as HTMLInputElement).value);
                    setTheaterMetaLocal(th.theaterId, { supplyPriority: nextPrio });
                    setTheaterMeta(th.theaterId, nextPrio, assignedGeneralIdx);
                  }}
                  onBlur={(e) => {
                    const nextPrio = Number(e.target.value);
                    setTheaterMetaLocal(th.theaterId, { supplyPriority: nextPrio });
                    setTheaterMeta(th.theaterId, nextPrio, assignedGeneralIdx);
                  }}
                  onKeyUp={(e) => {
                    const nextPrio = Number((e.target as HTMLInputElement).value);
                    setTheaterMetaLocal(th.theaterId, { supplyPriority: nextPrio });
                    setTheaterMeta(th.theaterId, nextPrio, assignedGeneralIdx);
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  ) : null;

  const skirmishLog = warRoom?.skirmishLog ?? [];

  const skirmishLogSection =
    skirmishLog.length > 0 ? (
      <div className="card">
        <div className="card-title">
          <span className="pd-row">
            <span className="pd-icon-badge">
              <UiIcon name="war" size={20} tone="brass" />
            </span>
            <span>Recent Skirmishes ({skirmishLog.length})</span>
          </span>
        </div>
        <div className="col-gap-xs">
          {skirmishLog.slice(0, 8).map((sk, idx) => {
            const stName = graph?.states[sk.stateId]?.name ?? `State ${sk.stateId}`;
            const attName = countries[sk.attackerId]?.name ?? `Realm ${sk.attackerId}`;
            const defName = countries[sk.defenderId]?.name ?? `Realm ${sk.defenderId}`;
            return (
              <div key={`${sk.warId}-${sk.week}-${sk.stateId}-${idx}`} className="row-between building-card">
                <div className="u-min-w-0">
                  <div className="pd-row-tight">
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => flyToState(sk.stateId)}
                    >
                      {stName}
                    </button>
                    <span className="dim u-fs-xs num">{sk.year} · Wk {sk.week}</span>
                    {sk.captured && <span className="badge badge-sage">Captured</span>}
                    {sk.riverPenaltyPct >= 12 && (
                      <span className="badge badge-ochre num">River -{sk.riverPenaltyPct}%</span>
                    )}
                  </div>
                  <div className="dim u-fs-xs">
                    {attName} vs {defName} · Casualties{' '}
                    <span className="num">{fmtCompact(sk.casA)}</span> /{' '}
                    <span className="num">{fmtCompact(sk.casB)}</span>
                  </div>
                </div>
                <span className={`badge num ${sk.frontDelta >= 0 ? 'badge-sage' : 'badge-terracotta'}`}>
                  {sk.frontDelta >= 0 ? '+' : ''}
                  {sk.frontDelta.toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>
    ) : null;

  return (
    <div className="war-room-root">
      {/* When at war, Active Wars & Strategic Theaters come FIRST (immediately above the fold!) */}
      {hasActiveWars && activeWarsSection}
      {hasActiveWars && strategicTheatersSection}
      {skirmishLogSection}

      {/* Standing Forces Summary & Direct Entity Links */}
      <div className="card">
        <div className="card-title">
          <span className="pd-row">
            <span className="pd-icon-badge">
              <UiIcon name="war" size={22} tone="brass" />
            </span>
            <span>Standing Forces &amp; Logistics</span>
          </span>
          <span className="badge badge-brass num pd-badge-md">
            <UiIcon name="warscore" size={16} />
            <span>Power {Math.round(country?.militaryPower ?? 0)}</span>
          </span>
        </div>

        {/* Active Reserve Mobilization Control (ramping troops up to 1.65× over 6 weeks at +45% wartime upkeep) */}
        <div className="pd-between-tight" style={{ marginBottom: 8 }}>
          <NestedTooltip
            content={{
              title: warRoom?.mobilized ? 'Reserves Mobilized' : 'Peacetime Standing Army',
              category: 'military',
              description:
                'Mobilizing reserves swells your army up to +65% strength over 6 weeks at +45% military upkeep. Demobilize in peacetime to save treasury.',
              rows: [
                { label: 'Mobilization', value: `${Math.round((warRoom?.mobProgress ?? 0) * 100)}%`, tone: warRoom?.mobilized ? 'pos' : 'muted' },
                { label: 'Troop Surge', value: `×${(1 + 0.65 * (warRoom?.mobProgress ?? 0)).toFixed(2)}`, tone: 'pos' },
                { label: 'Upkeep Cost', value: `+${Math.round(45 * (warRoom?.mobProgress ?? 0))}%`, tone: warRoom?.mobilized ? 'warn' : 'muted' },
              ],
            }}
          >
            <button
              type="button"
              className={`btn btn-sm u-w-full ${warRoom?.mobilized ? 'btn-crimson' : 'btn-primary'}`}
              onClick={() => {
                const nextMob = !(warRoom?.mobilized ?? false);
                sendCommand({
                  op: CommandOpcode.SetMobilization,
                  countryId: playerCountryId,
                  enabled: nextMob,
                });
                pushToast(
                  nextMob ? 'Reserves Mobilized (+65% troops over 6w)' : 'Standing Down Reserves',
                  nextMob ? 'warn' : 'info',
                );
              }}
            >
              <UiIcon name="war" size={16} />
              <span>
                {warRoom?.mobilized
                  ? `Demobilize Reserves (${Math.round((warRoom?.mobProgress ?? 0) * 100)}% Ready)`
                  : 'Mobilize Reserves (+65% Troops · +45% Upkeep)'}
              </span>
            </button>
          </NestedTooltip>
        </div>

        <div className="war-kpi-grid">
          <div className="stat-box war-kpi-box">
            <span className="pd-icon-badge">
              <UiIcon name="manpower" size={24} tone="info" />
            </span>
            <div className="war-kpi-meta">
              <div className="war-stat-label">Troops</div>
              <div className="war-stat-val num">{fmtCompact(totalTroops)}</div>
              <div className="war-stat-sub num">{totalRegiments} reg.</div>
            </div>
          </div>
          <div className="stat-box war-kpi-box">
            <span className="pd-icon-badge">
              <UiIcon name="supply" size={24} tone="brass" />
            </span>
            <div className="war-kpi-meta">
              <div className="war-stat-label">Upkeep</div>
              <div className="war-stat-val num">£{fmtMoney(estUpkeep)}/wk</div>
            </div>
          </div>
          <div className="stat-box war-kpi-box">
            <span className="pd-icon-badge">
              <UiIcon name="war" size={24} tone="neg" />
            </span>
            <div className="war-kpi-meta">
              <div className="war-stat-label">Wars</div>
              <div className="war-stat-val num">{warRoom?.activeWars.length ?? 0}</div>
            </div>
          </div>
        </div>
        <div className="war-entity-grid">
          <button
            type="button"
            className="entity-chip war-entity-chip"
            onClick={() => openEntityRef({ kind: 'pop', professionId: 6 })}
            title="Inspect Military stratum (Officers & Soldiers)"
          >
            <ProfessionIcon professionId={6} size={28} />
            <span>Military Stratum</span>
          </button>
          <button
            type="button"
            className="entity-chip war-entity-chip"
            onClick={() => openEntityRef({ kind: 'ig', igId: 6 })}
            title="Inspect Armed Forces interest group"
          >
            <IgEmblem igId={6} size={28} />
            <span>Armed Forces</span>
          </button>
          <button
            type="button"
            className="entity-chip war-entity-chip"
            onClick={() => openGoodDetail(13)}
            title="Inspect Arms market & supply"
          >
            <GoodIcon goodId={13} size={28} />
            <span>Arms Supply</span>
          </button>
          <button
            type="button"
            className="entity-chip war-entity-chip"
            onClick={() => openGoodDetail(0)}
            title="Inspect Grain ration supply"
          >
            <GoodIcon goodId={0} size={28} />
            <span>Grain Rations</span>
          </button>
        </div>
      </div>

      {/* 3-Factor Military Split: Manpower Size / Troop Quality / Supply & Logistics (Debounced on Pointer-Up) */}
      <div className="card card-brass">
        <div className="card-title">
          <span className="pd-row">
            <span className="pd-icon-badge">
              <UiIcon name="defensive-pact" size={22} tone="brass" />
            </span>
            <span>Military Doctrine &amp; Readiness</span>
          </span>
          <span className="badge badge-brass pd-badge-sm">3 Factors</span>
        </div>
        <div className="war-doctrine-list">
          <NestedTooltip
            className="nt-block"
            content={{
              title: 'Manpower Size',
              value: `${Math.round(draftManpower * 100)}%`,
              category: 'military',
              description: 'Levies & conscription depth — allows mass armies even with modest industry.',
            }}
          >
            <div className="war-doctrine-row u-full-w">
              <span className="pd-icon-badge">
                <UiIcon name="manpower" size={24} tone="info" />
              </span>
              <div className="war-doctrine-body">
                <div className="pd-between">
                  <span className="war-doctrine-label">Manpower Size</span>
                  <span className="num war-doctrine-pct">{Math.round(draftManpower * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={2.0}
                  step={0.05}
                  value={draftManpower}
                  className="atlas-slider"
                  aria-label="Manpower Size"
                  onChange={(e) => setDraftManpower(Number(e.target.value))}
                  onPointerUp={(e) => commitMilitaryFactors(Number((e.target as HTMLInputElement).value), draftQuality, draftSupply)}
                  onBlur={(e) => commitMilitaryFactors(Number(e.target.value), draftQuality, draftSupply)}
                  onKeyUp={(e) => commitMilitaryFactors(Number((e.target as HTMLInputElement).value), draftQuality, draftSupply)}
                />
              </div>
            </div>
          </NestedTooltip>

          <NestedTooltip
            className="nt-block"
            content={{
              title: 'Troop Quality',
              value: `${Math.round(draftQuality * 100)}%`,
              category: 'military',
              description: 'Officer corps, drill, equipment & pay — boosts combat efficiency & morale.',
            }}
          >
            <div className="war-doctrine-row u-full-w">
              <span className="pd-icon-badge">
                <UiIcon name="war" size={24} tone="brass" />
              </span>
              <div className="war-doctrine-body">
                <div className="pd-between">
                  <span className="war-doctrine-label">Troop Quality</span>
                  <span className="num war-doctrine-pct">{Math.round(draftQuality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={2.0}
                  step={0.05}
                  value={draftQuality}
                  className="atlas-slider"
                  aria-label="Troop Quality"
                  onChange={(e) => setDraftQuality(Number(e.target.value))}
                  onPointerUp={(e) => commitMilitaryFactors(draftManpower, Number((e.target as HTMLInputElement).value), draftSupply)}
                  onBlur={(e) => commitMilitaryFactors(draftManpower, Number(e.target.value), draftSupply)}
                  onKeyUp={(e) => commitMilitaryFactors(draftManpower, Number((e.target as HTMLInputElement).value), draftSupply)}
                />
              </div>
            </div>
          </NestedTooltip>

          <NestedTooltip
            className="nt-block"
            content={{
              title: 'Supply & Logistics',
              value: `${Math.round(draftSupply * 100)}%`,
              category: 'military',
              description: 'Arms, grain, roads, rail & ports — sustains fronts and prevents attrition.',
            }}
          >
            <div className="war-doctrine-row u-full-w">
              <span className="pd-icon-badge">
                <UiIcon name="supply" size={24} tone="pos" />
              </span>
              <div className="war-doctrine-body">
                <div className="pd-between">
                  <span className="war-doctrine-label">Supply &amp; Logistics</span>
                  <span className="num war-doctrine-pct">{Math.round(draftSupply * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={2.0}
                  step={0.05}
                  value={draftSupply}
                  className="atlas-slider"
                  aria-label="Supply and Logistics"
                  onChange={(e) => setDraftSupply(Number(e.target.value))}
                  onPointerUp={(e) => commitMilitaryFactors(draftManpower, draftQuality, Number((e.target as HTMLInputElement).value))}
                  onBlur={(e) => commitMilitaryFactors(draftManpower, draftQuality, Number(e.target.value))}
                  onKeyUp={(e) => commitMilitaryFactors(draftManpower, draftQuality, Number((e.target as HTMLInputElement).value))}
                />
              </div>
            </div>
          </NestedTooltip>
        </div>
      </div>

      {/* Declare Diplomatic Play / War (with 2-Step Confirmation Preview!) */}
      <div className="card card-brass">
        <div className="card-title">
          <span className="pd-row">
            <span className="pd-icon-badge">
              <UiIcon name="warscore" size={22} tone="neg" />
            </span>
            <span>Diplomatic Play / Declare War</span>
          </span>
        </div>
        <div className="col-gap-sm">
          <div className="pd-between-tight">
            <div ref={targetPickerRef} className="war-select-wrap war-picker-anchor">
              <button
                type="button"
                className="atlas-select atlas-picker-trigger u-flex-1"
                aria-label="Target nation"
                aria-expanded={targetPickerOpen}
                onClick={() => setTargetPickerOpen((v) => !v)}
              >
                {targetSeed && (
                  <MiniWarFlag
                    spec={getRegimeFlagSpec(targetSeed.key, targetSeed.laws[0], bookmark, targetSeed.laws[2])}
                    width={22}
                    height={14}
                  />
                )}
                <span className="u-trunc">{targetSeed?.shortName ?? 'Select Nation'}</span>
                <UiIcon name="chevron-down" size={12} />
              </button>
              {targetPickerOpen && (
                <div className="card atlas-picker-popover" role="listbox" aria-label="Target nations">
                  <input
                    type="text"
                    className="atlas-input atlas-picker-search"
                    placeholder="Search nation or capital…"
                    value={targetSearch}
                    onChange={(e) => setTargetSearch(e.target.value)}
                    autoFocus
                  />
                  <div className="atlas-picker-tabs">
                    {(
                      [
                        ['all', 'All'],
                        ['neighbors', 'Neighbors/Rivals'],
                        ['europe', 'Europe'],
                        ['asia', 'Asia'],
                        ['africa', 'Africa'],
                        ['americas', 'Americas'],
                        ['oceania', 'Oceania'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={`btn btn-xs ${targetRegion === id ? 'btn-active' : ''}`}
                        onClick={() => setTargetRegion(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="atlas-picker-list">
                    {filteredTargetCountries.length === 0 ? (
                      <div className="muted u-fs-xs atlas-picker-empty">No matching nations</div>
                    ) : (
                      filteredTargetCountries.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          role="option"
                          aria-selected={c.id === targetCountryId}
                          className={`atlas-picker-item ${c.id === targetCountryId ? 'is-selected' : ''}`}
                          onClick={() => {
                            setTargetCountryId(c.id);
                            setTargetPickerOpen(false);
                          }}
                        >
                          <MiniWarFlag
                            spec={getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2])}
                            width={18}
                            height={12}
                          />
                          <span className="u-trunc">{c.shortName}</span>
                          <span className="muted u-fs-xs u-trunc">{c.capitalHubName}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="war-select-wrap war-select-wrap-wide">
              <UiIcon name="decree" size={22} tone="brass" />
              <select
                className="atlas-select u-flex-1"
                value={goalKind}
                aria-label="War goal"
                onChange={(e) => setGoalKind(Number(e.target.value))}
              >
                {WAR_GOALS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {goalKind === WarGoalId.StateCession && targetOwnedStates.length > 0 && (
            <div className="war-select-wrap">
              <UiIcon name="pin" size={22} tone="brass" />
              <select
                className="atlas-select u-flex-1"
                value={goalStateId}
                aria-label="Target province"
                onChange={(e) => setGoalStateId(Number(e.target.value))}
              >
                {targetOwnedStates.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {confirmingWar ? (
            <div className="war-confirm-card">
              <div className="war-confirm-head">
                <span className="pd-row">
                  <UiIcon name="warn" size={18} tone="neg" />
                  <span>Confirm War vs {targetSeed.shortName}</span>
                </span>
                <span className="badge badge-terracotta pd-badge-xs">
                  {targetStateName ? `${targetGoalLabel}: ${targetStateName}` : targetGoalLabel}
                </span>
              </div>
              <div className="war-confirm-stats">
                <div className="war-confirm-stat">
                  <span className="muted">Force Balance</span>
                  <strong className="num">
                    {fmtCompact(totalTroops)} vs {fmtCompact(enemyEstTroops)}
                  </strong>
                </div>
                <div className="war-confirm-stat">
                  <span className="muted">Est. Wartime Upkeep</span>
                  <strong className="num">£{fmtMoney(estWarUpkeep)}/wk</strong>
                </div>
              </div>
              {ourAlliesWithTarget && (
                <div className="badge badge-terracotta pd-badge-sm">
                  <UiIcon name="warn" size={13} />
                  <span>Warning: Breaks active Alliance / Pact with {targetSeed.shortName}!</span>
                </div>
              )}
              <div className="war-confirm-actions">
                <button type="button" className="btn btn-danger war-btn-cta" onClick={confirmAndDeclareWar}>
                  <UiIcon name="war" size={18} />
                  <span>Confirm War</span>
                </button>
                <button type="button" className="btn" onClick={() => setConfirmingWar(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-danger war-btn-cta"
              onClick={() => setConfirmingWar(true)}
            >
              <UiIcon name="war" size={22} />
              <span>Launch Campaign</span>
            </button>
          )}
        </div>
      </div>

      {/* When at peace, show Active Wars (0) EmptyActionState cleanly below Declare War */}
      {!hasActiveWars && activeWarsSection}
      {!hasActiveWars && strategicTheatersSection}
    </div>
  );
});
