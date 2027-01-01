import { memo, useEffect, useMemo, useState } from 'react';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { ENVOY_TASKS, getEnvoyTask } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { WAR_GOALS, WarGoalId } from '../data/warGoals.ts';
import { CommandOpcode, DiplomaticKind } from '../types/commands.ts';
import {
  backDownPlay,
  congressIntervene,
  doDiplomaticAction,
  fmtCompact,
  locateStateOnGlobe,
  openDiplomacyWith,
  openEntityRef,
  sendCommand,
  setActiveDrawer,
  setEnvoyTask,
  setGlobeMapMode,
  startDiplomaticPlay,
  useStoreSlice,
} from '../store/gameStore.ts';
import { EnvoyTaskIcon, LawCategoryIcon, UiIcon } from './icons/index.tsx';
import { EmptyActionState } from './primitives/index.ts';
import { NestedTooltip } from './NestedTooltip.tsx';

function MiniDiploFlag({ spec, width = 22, height = 15 }: { spec: FlagSpec; width?: number; height?: number }) {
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
      {spec.emblem === 'fleur_de_lis_field' ? (
        <g fill={spec.emblemColor}>
          <circle cx={9} cy={6.5} r={1.8} />
          <circle cx={21} cy={6.5} r={1.8} />
          <circle cx={15} cy={13.5} r={1.8} />
        </g>
      ) : spec.emblem !== 'none' ? (
        <circle cx={15} cy={10} r={3.1} fill={spec.emblemColor} opacity={0.92} />
      ) : null}
      <rect x={0.5} y={0.5} width={29} height={19} fill="none" stroke="rgba(34,22,12,0.55)" strokeWidth={1} />
    </svg>
  );
}

const PLAY_STAGES = ['Opening Moves', 'Congress', 'Countdown'];

type DiploMainTab = 'actions' | 'plays' | 'realms';
type ActionGroupKey = 'alliance' | 'influence' | 'economy' | 'warfare';
type RosterFilter = 'neighbors' | 'great' | 'all';
type RosterSort = 'gdp' | 'relation';

function attitudeMeta(rel: number, atWar: boolean, rival: boolean): { text: string; cls: string } {
  if (atWar) return { text: 'At War', cls: 'badge-terracotta' };
  if (rival) return { text: 'Rival', cls: 'badge-terracotta' };
  if (rel >= 50) return { text: 'Cordial', cls: 'badge-sage' };
  if (rel >= 15) return { text: 'Friendly', cls: 'badge-cobalt' };
  if (rel <= -35) return { text: 'Hostile', cls: 'badge-terracotta' };
  if (rel <= -10) return { text: 'Wary', cls: 'badge-ochre' };
  return { text: 'Neutral', cls: '' };
}

export const DiplomacyPanel = memo(function DiplomacyPanel() {
  const diplomacy = useStoreSlice((s) => s.diplomacyView);
  const ledger = useStoreSlice((s) => s.ledgerView);
  const countriesCompact = useStoreSlice((s) => s.snapshot?.countriesCompact ?? []);
  const targetId = useStoreSlice((s) => s.diplomacyTargetId);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const graph = useStoreSlice((s) => s.graph);
  const owners = useStoreSlice((s) => s.mapBuffers?.stateOwners ?? null);
  const globeMode = useStoreSlice((s) => s.globeMode);

  const [mainTab, setMainTab] = useState<DiploMainTab>('actions');
  const [openGroups, setOpenGroups] = useState<Record<ActionGroupKey, boolean>>({
    alliance: true,
    influence: true,
    economy: true,
    warfare: false,
  });
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('neighbors');
  const [rosterSort, setRosterSort] = useState<RosterSort>('gdp');
  const [goalKind, setGoalKind] = useState<number>(0);
  const [goalStateId, setGoalStateId] = useState<number>(0);
  const [confirmingWar, setConfirmingWar] = useState<boolean>(false);

  const diploExt = (diplomacy ?? null) as (typeof diplomacy & {
    actionThresholds?: Record<number, { allianceMinRel: number; pactMinRel: number; currentRel: number }>;
  }) | null;
  const targetThreshold = diploExt?.actionThresholds?.[targetId];
  const allianceMinRel = targetThreshold?.allianceMinRel ?? 25;
  const pactMinRel = targetThreshold?.pactMinRel ?? 10;

  const countries = getBookmarkCountries(bookmark);
  const targetSeed = countries[targetId] ?? countries[0];
  const relByCountry = useMemo(
    () => new Map((diplomacy?.relations ?? []).map((r) => [r.countryId, r])),
    [diplomacy],
  );
  const relRow = relByCountry.get(targetId);
  const relVal = relRow?.relation ?? 0;
  const att = attitudeMeta(relVal, !!relRow?.atWar, !!relRow?.rival);

  const rankedLedger = useMemo(
    () => (ledger ? [...ledger.countries].sort((a, b) => b.gdp - a.gdp) : []),
    [ledger],
  );
  const statsByCountry = useMemo(() => {
    const map = new Map<number, { rank: number; row: (typeof rankedLedger)[number] }>();
    rankedLedger.forEach((row, idx) => map.set(row.countryId, { rank: idx + 1, row }));
    return map;
  }, [rankedLedger]);

  const compactByCountry = useMemo(() => {
    const map = new Map<number, (typeof countriesCompact)[number]>();
    for (const c of countriesCompact) map.set(c.countryId, c);
    return map;
  }, [countriesCompact]);

  const targetEntry = statsByCountry.get(targetId);
  const targetStats = targetEntry?.row ?? null;
  const targetRank = targetEntry?.rank ?? null;
  const targetCompact = compactByCountry.get(targetId);
  const playerStats = statsByCountry.get(playerCountryId)?.row ?? null;
  const targetGovLaw = LAW_GROUPS_16[0]?.options[targetSeed.laws[0]]?.name ?? 'Monarchy';
  const targetEconLaw = LAW_GROUPS_16[2]?.options[targetSeed.laws[2]]?.name ?? 'Mercantile';

  const targetStates = useMemo(() => {
    if (!graph) return [];
    if (owners) return graph.states.filter((st) => owners[st.id] === targetId);
    return graph.states.slice(0, 20);
  }, [graph, owners, targetId]);

  useEffect(() => {
    if (targetStates.length > 0 && !targetStates.some((s) => s.id === goalStateId)) {
      setGoalStateId(targetStates[0].id);
    }
  }, [targetStates, goalStateId]);

  useEffect(() => {
    setConfirmingWar(false);
  }, [targetId, goalKind, goalStateId]);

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

  // Quick-switch ribbon: active ties + top neighbors/great powers (max 9 flags for 1-click browsing)
  const quickSwitchRealms = useMemo(() => {
    const priority: Array<(typeof countries)[number]> = [];
    const seen = new Set<number>([playerCountryId]);
    const pushIfNew = (c: (typeof countries)[number]) => {
      if (seen.has(c.id)) return;
      seen.add(c.id);
      priority.push(c);
    };
    if (targetSeed && targetSeed.id !== playerCountryId) pushIfNew(targetSeed);
    for (const c of countries) {
      const r = relByCountry.get(c.id);
      if (r?.atWar || r?.allied || r?.defensivePact || r?.rival || r?.tradePact || r?.customsUnion) {
        pushIfNew(c);
      }
    }
    for (const c of countries) {
      if (neighborIds.has(c.id)) pushIfNew(c);
    }
    for (const row of rankedLedger) {
      const c = countries[row.countryId];
      if (c) pushIfNew(c);
      if (priority.length >= 9) break;
    }
    return priority.slice(0, 9);
  }, [countries, playerCountryId, targetSeed, relByCountry, neighborIds, rankedLedger]);

  const rosterRows = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    const sorted = countries
      .filter((c) => c.id !== playerCountryId)
      .sort((a, b) => {
        if (rosterSort === 'relation') {
          const ra = relByCountry.get(a.id)?.relation ?? 0;
          const rb = relByCountry.get(b.id)?.relation ?? 0;
          return rb - ra;
        }
        const ga = statsByCountry.get(a.id)?.row.gdp ?? 0;
        const gb = statsByCountry.get(b.id)?.row.gdp ?? 0;
        return gb - ga;
      });

    if (q) {
      return sorted.filter(
        (c) => c.name.toLowerCase().includes(q) || c.shortName.toLowerCase().includes(q),
      );
    }
    if (rosterFilter === 'neighbors') {
      const nb = sorted.filter((c) => neighborIds.has(c.id));
      return nb.length > 0 ? nb : sorted.slice(0, 10);
    }
    if (rosterFilter === 'great') {
      return sorted.slice(0, 10);
    }
    return sorted;
  }, [countries, playerCountryId, rosterSearch, rosterFilter, rosterSort, relByCountry, statsByCountry, neighborIds]);

  const activePlays = useMemo(
    () => (diplomacy?.plays ?? []).filter((p) => p.active),
    [diplomacy],
  );

  // Transparent Diplomatic Acceptance Formula
  const computeAcceptance = (
    title: string,
    baseReluctance: number,
    minRel: number,
    desc: string,
  ) => {
    const relScore = Math.round(relVal * 0.85);
    const rivalPen = relRow?.rival ? -50 : 0;
    const warPen = relRow?.atWar ? -100 : 0;
    const tradeBonus = relRow?.tradePact ? 12 : 0;
    const powerBonus =
      playerStats && targetStats && targetStats.gdp > 0
        ? Math.max(-15, Math.min(20, Math.round(((playerStats.gdp / targetStats.gdp) - 1) * 14)))
        : 0;
    const total = baseReluctance + relScore + rivalPen + warPen + tradeBonus + powerBonus;
    const willAccept = relVal >= minRel && !relRow?.atWar && !relRow?.rival && total >= 0;
    const rows: Array<{ label: string; value: string; tone?: 'pos' | 'neg' | 'warn' | 'muted' | 'neutral' }> = [
      { label: 'Base Reluctance', value: `${baseReluctance}`, tone: 'neg' },
      {
        label: `Opinion (${relVal >= 0 ? '+' : ''}${Math.round(relVal)})`,
        value: `${relScore >= 0 ? '+' : ''}${relScore}`,
        tone: relScore >= 0 ? 'pos' : 'neg',
      },
    ];
    if (tradeBonus !== 0) rows.push({ label: 'Active Trade Pact', value: `+${tradeBonus}`, tone: 'pos' });
    if (powerBonus !== 0) {
      rows.push({
        label: 'Economic Clout',
        value: `${powerBonus >= 0 ? '+' : ''}${powerBonus}`,
        tone: powerBonus >= 0 ? 'pos' : 'warn',
      });
    }
    if (rivalPen !== 0) rows.push({ label: 'Declared Rival', value: `${rivalPen}`, tone: 'neg' });
    if (warPen !== 0) rows.push({ label: 'At War', value: `${warPen}`, tone: 'neg' });
    if (minRel > -100) {
      rows.push({
        label: 'Required Opinion',
        value: `≥ ${minRel >= 0 ? '+' : ''}${minRel}`,
        tone: relVal >= minRel ? 'pos' : 'warn',
      });
    }
    const summaryText = rows.map((r) => `${r.label}: ${r.value}`).join(' · ');
    return {
      total,
      willAccept,
      scoreText: `${total >= 0 ? '+' : ''}${total}`,
      titleAttr: `${title} (${willAccept ? 'Will Accept' : 'Will Refuse'} ${total >= 0 ? '+' : ''}${total}) — ${summaryText}`,
      tooltip: {
        title,
        value: willAccept ? `Will Accept (+${total})` : `Will Refuse (${total})`,
        category: 'diplomacy' as const,
        description: desc,
        rows,
      },
    };
  };

  const allyAcc = computeAcceptance(
    relRow?.allied ? 'Dissolve Alliance' : 'Offer Alliance',
    -20,
    allianceMinRel,
    'Binds both realms into mutual offensive and defensive military solidarity.',
  );
  const defAcc = computeAcceptance(
    relRow?.defensivePact ? 'End Defensive Pact' : 'Offer Defensive Pact',
    -8,
    pactMinRel,
    'Commits both crowns to defend each other if attacked by a hostile power.',
  );
  const tradeAcc = computeAcceptance(
    relRow?.tradePact ? 'Cancel Trade Pact' : 'Sign Trade Pact',
    -5,
    -10,
    'Waives bilateral customs duties and accelerates merchant convoy volumes.',
  );
  const unionAcc = computeAcceptance(
    relRow?.customsUnion ? 'Leave Customs Union' : 'Form Customs Union',
    -18,
    10,
    'Merges both national markets into a single tariff-free continental trade bloc.',
  );

  const toggleTreaty = (kind: DiplomaticKind, active: boolean) => {
    sendCommand({
      op: active ? CommandOpcode.BreakAgreement : CommandOpcode.CreateAgreement,
      countryA: playerCountryId,
      countryB: targetId,
      kind,
    });
  };

  const toggleGroup = (key: ActionGroupKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const targetCapital =
    graph?.states.find((s) => s.name === targetSeed.capitalHubName) ?? targetStates[0] ?? null;

  const snapshotEnvoys = useStoreSlice((s) => s.snapshot?.country.envoys ?? null);
  const envoys = (diplomacy?.envoys ?? snapshotEnvoys ?? []).filter((e) => e.unlocked);
  const activeEnvoyCount = envoys.filter((e) => e.taskMode > 0).length;

  // Normalized opinion gauge position (-100..+100 -> 0%..100%)
  const opinionPct = Math.max(0, Math.min(100, ((relVal + 100) / 200) * 100));
  const estTroops = Math.round(
    ((targetCompact as { militaryPower?: number } | undefined)?.militaryPower ??
      Math.sqrt((targetStats?.population ?? 1500000) / 1400)) * 1150,
  );
  const allianceLocked = !relRow?.allied && (relVal < allianceMinRel || !!relRow?.atWar || !!relRow?.rival);
  const pactLocked = !relRow?.defensivePact && (relVal < pactMinRel || !!relRow?.atWar || !!relRow?.rival);

  return (
    <div className="eu-diplo-root">
      {/* 1. Quick-Switch Realm Flag Strip */}
      <div className="eu-diplo-strip" aria-label="Quick switch target realm">
        {quickSwitchRealms.map((c) => {
          const r = relByCountry.get(c.id);
          const isSel = c.id === targetId;
          const spec = getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);
          return (
            <button
              key={c.id}
              type="button"
              className={`eu-diplo-flag-pill ${isSel ? 'active' : ''} ${r?.atWar ? 'at-war' : r?.allied ? 'allied' : ''}`}
              onClick={() => openDiplomacyWith(c.id)}
              title={`${c.name} (${(r?.relation ?? 0) >= 0 ? '+' : ''}${Math.round(r?.relation ?? 0)} Opinion)`}
            >
              <MiniDiploFlag spec={spec} width={26} height={17} />
              <span className="eu-diplo-flag-code">
                {c.key === 'geneva' ? 'GNV' : c.shortName.slice(0, 3).toUpperCase()}
              </span>
            </button>
          );
        })}
      </div>

      {/* 1B. Automated Diplomatic Corps with EnvoyTaskIcon badges & visual quick-mode selector */}
      <div className="card card-brass envoy-corps-card">
        <div className="pd-between pd-mb-1">
          <strong className="pd-row pd-title-sm">
            <span className="pd-icon-badge">
              <UiIcon name="envoys" size={22} tone="brass" />
            </span>
            <span>Automated Diplomatic Corps</span>
          </strong>
          <span className="badge badge-sage num pd-badge-md">
            {activeEnvoyCount}/{envoys.length || 3} Active
          </span>
        </div>
        <div className="envoy-slot-list">
          {(envoys.length > 0
            ? envoys
            : [
                { slot: 0, unlocked: true, taskMode: 0, targetCountryId: -1, targetName: '', monthlyDelta: 0, status: 'Idle' },
                { slot: 1, unlocked: true, taskMode: 0, targetCountryId: -1, targetName: '', monthlyDelta: 0, status: 'Idle' },
                { slot: 2, unlocked: true, taskMode: 0, targetCountryId: -1, targetName: '', monthlyDelta: 0, status: 'Idle' },
              ]
          ).map((env) => {
            const taskDef = getEnvoyTask(env.taskMode);
            const hasTarget = env.taskMode > 0 && env.targetCountryId >= 0 && env.targetCountryId !== playerCountryId;
            const targetLabel =
              env.targetName ||
              (hasTarget ? countries[env.targetCountryId]?.shortName ?? `Realm ${env.targetCountryId}` : '');
            const isHostileTask = env.taskMode === 5;
            return (
              <div key={env.slot} className="envoy-slot-row">
                <div className="envoy-slot-top">
                  <span
                    className={`envoy-task-pill ${env.taskMode > 0 ? (isHostileTask ? 'is-hostile' : 'is-active') : ''}`}
                    title={taskDef.label}
                  >
                    <EnvoyTaskIcon taskMode={env.taskMode} size={26} />
                  </span>
                  <span className="envoy-slot-tag">Envoy {env.slot + 1}</span>
                  <select
                    className="atlas-select envoy-slot-select"
                    value={env.taskMode}
                    aria-label={`Envoy ${env.slot + 1} automatic task`}
                    onChange={(e) => setEnvoyTask(env.slot, Number(e.target.value))}
                  >
                    {ENVOY_TASKS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="envoy-mode-quick" role="group" aria-label={`Quick task selector for Envoy ${env.slot + 1}`}>
                  {ENVOY_TASKS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`envoy-mode-btn ${env.taskMode === t.id ? 'active' : ''} ${t.id === 5 ? 'is-hostile' : ''}`}
                      onClick={() => setEnvoyTask(env.slot, t.id)}
                      title={`${t.label} — ${t.effect}`}
                      aria-label={t.label}
                      aria-pressed={env.taskMode === t.id}
                    >
                      <EnvoyTaskIcon taskMode={t.id} size={24} />
                    </button>
                  ))}
                </div>
                <div className="envoy-slot-status">
                  {hasTarget ? (
                    <button
                      type="button"
                      className={`badge num pd-badge-md u-clickable u-shrink-0 ${env.monthlyDelta >= 0 ? 'badge-sage' : 'badge-terracotta'}`}
                      onClick={() => openDiplomacyWith(env.targetCountryId)}
                      title={`Jump to ${targetLabel}`}
                    >
                      <EnvoyTaskIcon taskMode={env.taskMode} size={18} />
                      <span>
                        → {targetLabel} {env.monthlyDelta >= 0 ? '+' : ''}
                        {env.monthlyDelta.toFixed(1)}/mo
                      </span>
                    </button>
                  ) : (
                    <span className="badge pd-badge-md u-shrink-0">
                      <EnvoyTaskIcon taskMode={env.taskMode} size={18} />
                      <span>{env.status || 'Idle'}</span>
                    </span>
                  )}
                  <span className="envoy-slot-effect muted">{taskDef.effect}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Target Nation Dossier Banner */}
      <div className="card card-brass eu-diplo-header-card">
        <div className="pd-between-top">
          <div className="pd-row-lg u-min-w-0">
            <MiniDiploFlag
              spec={getRegimeFlagSpec(targetSeed.key, targetSeed.laws[0], bookmark, targetSeed.laws[2])}
              width={48}
              height={32}
            />
            <div className="u-min-w-0">
              <button
                type="button"
                className="entity-link pd-title-lg"
                onClick={() => openEntityRef({ kind: 'country', countryId: targetId })}
                title={`Open full Sovereign Realm Dossier for ${targetSeed.name}`}
              >
                {targetSeed.name}
              </button>
              <div className="pd-row-tight pd-wrap pd-mt-1">
                <span className={`badge pd-badge-md ${att.cls}`}>{att.text}</span>
                <button
                  type="button"
                  className="entity-chip diplo-law-chip"
                  onClick={() => openEntityRef({ kind: 'law', categoryId: 0 })}
                >
                  <LawCategoryIcon categoryId={0} size={20} />
                  <span>{targetGovLaw}</span>
                </button>
                <button
                  type="button"
                  className="entity-chip diplo-law-chip"
                  onClick={() => openEntityRef({ kind: 'law', categoryId: 2 })}
                >
                  <LawCategoryIcon categoryId={2} size={20} />
                  <span>{targetEconLaw}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="pd-row-tight u-shrink-0">
            <button
              type="button"
              className={`btn btn-xs ${globeMode === 'diplomatic' ? 'btn-active' : ''}`}
              onClick={() => setGlobeMapMode(globeMode === 'diplomatic' ? 'political' : 'diplomatic')}
              title="Toggle Diplomatic Map Mode (Allies, Rivals & Enemies on the globe)"
              aria-label="Toggle Diplomatic Map Mode"
            >
              <UiIcon name="globe" size={20} />
            </button>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              disabled={!targetCapital}
              onClick={() => {
                if (targetCapital) locateStateOnGlobe(targetCapital.id);
              }}
              title="Center globe on capital"
              aria-label="Center globe on capital"
            >
              <UiIcon name="locate" size={20} />
            </button>
          </div>
        </div>

        {/* Opinion Gauge (-100 .. +100) */}
        <div className="eu-opinion-row">
          <div className="pd-between pd-muted-sm">
            <span className="muted pd-row u-fw-bold">
              <UiIcon name="loyalists" size={18} tone={relVal >= 15 ? 'pos' : relVal <= -15 ? 'neg' : 'muted'} />
              <span>Opinion of Us</span>
            </span>
            <span className={`num u-fw-bold ${relVal >= 15 ? 'pos' : relVal <= -15 ? 'neg' : ''}`}>
              {relVal >= 0 ? '+' : ''}
              {Math.round(relVal)} / 100
            </span>
          </div>
          <div className="eu-opinion-track">
            <div className="eu-opinion-mid" />
            <div
              className="eu-opinion-fill"
              style={{
                left: relVal >= 0 ? '50%' : `${opinionPct}%`,
                width: `${Math.abs(opinionPct - 50)}%`,
                background: relVal >= 0 ? 'var(--laurel)' : 'var(--oxblood)',
              }}
            />
          </div>
        </div>

        {/* 4-Metric Power Comparison Bar with Framed 24px Icons */}
        <div className="eu-power-strip">
          <div className="eu-power-cell">
            <span className="pd-icon-badge">
              <UiIcon name="gdp" size={22} tone="brass" />
            </span>
            <span className="eu-power-lbl">Rank / GDP</span>
            <span className="eu-power-val num">
              {targetStats && targetRank ? `#${targetRank} · ${fmtCompact(targetStats.gdp)}` : '—'}
            </span>
          </div>
          <div className="eu-power-cell">
            <span className="pd-icon-badge">
              <UiIcon name="manpower" size={22} tone="neg" />
            </span>
            <span className="eu-power-lbl">Army</span>
            <span className="eu-power-val num">{fmtCompact(estTroops)}</span>
          </div>
          <div className="eu-power-cell">
            <span className="pd-icon-badge">
              <UiIcon name="population" size={22} tone="info" />
            </span>
            <span className="eu-power-lbl">Pop</span>
            <span className="eu-power-val num">
              {targetStats ? fmtCompact(targetStats.population) : '—'}
            </span>
          </div>
          <div className="eu-power-cell">
            <span className="pd-icon-badge">
              <UiIcon name="prestige" size={22} tone="brass" />
            </span>
            <span className="eu-power-lbl">Prestige</span>
            <span className="eu-power-val num">
              {targetStats ? Math.round(targetStats.prestige) : '—'}
            </span>
          </div>
        </div>

        {/* Active Bilateral Treaties & Status Strip */}
        {(relRow?.atWar ||
          relRow?.allied ||
          relRow?.defensivePact ||
          relRow?.tradePact ||
          relRow?.customsUnion ||
          relRow?.embargoed ||
          relRow?.rival) && (
          <div className="badge-row pd-mt-2">
            {relRow?.atWar && (
              <span className="badge badge-terracotta pd-badge-md">
                <UiIcon name="war" size={18} />
                <span>At War</span>
              </span>
            )}
            {relRow?.allied && (
              <span className="badge badge-sage pd-badge-md">
                <UiIcon name="alliance" size={18} />
                <span>Alliance</span>
              </span>
            )}
            {relRow?.defensivePact && (
              <span className="badge badge-cobalt pd-badge-md">
                <UiIcon name="defensive-pact" size={18} />
                <span>Def. Pact</span>
              </span>
            )}
            {relRow?.tradePact && (
              <span className="badge badge-brass pd-badge-md">
                <UiIcon name="trade-pact" size={18} />
                <span>Trade Pact</span>
              </span>
            )}
            {relRow?.customsUnion && (
              <span className="badge badge-plum pd-badge-md">
                <UiIcon name="customs-union" size={18} />
                <span>Customs Union</span>
              </span>
            )}
            {relRow?.embargoed && (
              <span className="badge badge-terracotta pd-badge-md">
                <UiIcon name="embargo" size={18} />
                <span>Embargoed</span>
              </span>
            )}
            {relRow?.rival && (
              <span className="badge badge-terracotta pd-badge-md">
                <UiIcon name="rival" size={18} />
                <span>Rival</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* 3. Sub-Navigation Tabs: Diplomatic Actions | Active Plays | All Realms */}
      <div className="subtabs" role="tablist" aria-label="Diplomacy Views">
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'actions'}
          className={`subtab-btn diplo-subtab-btn ${mainTab === 'actions' ? 'active' : ''}`}
          onClick={() => setMainTab('actions')}
        >
          <UiIcon name="envoys" size={20} />
          <span>Actions</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'plays'}
          className={`subtab-btn diplo-subtab-btn ${mainTab === 'plays' ? 'active' : ''}`}
          onClick={() => setMainTab('plays')}
        >
          <UiIcon name="war" size={20} />
          <span>Plays {activePlays.length > 0 ? `(${activePlays.length})` : ''}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'realms'}
          className={`subtab-btn diplo-subtab-btn ${mainTab === 'realms' ? 'active' : ''}`}
          onClick={() => setMainTab('realms')}
        >
          <UiIcon name="globe" size={20} />
          <span>Realms ({countries.length - 1})</span>
        </button>
      </div>

      {/* 4A. Collapsible Diplomatic Action Categories */}
      {mainTab === 'actions' && (
        <div className="eu-accordion-list">
          {/* Category 1: Alliance & Security */}
          <div className="eu-acc-group">
            <button
              type="button"
              className={`eu-acc-head ${openGroups.alliance ? 'open' : ''}`}
              onClick={() => toggleGroup('alliance')}
            >
              <span className="pd-row">
                <span className="pd-icon-badge">
                  <UiIcon name="alliance" size={22} />
                </span>
                <span>Alliance &amp; Security</span>
              </span>
              <span className="eu-acc-caret" aria-hidden="true">
                <UiIcon name={openGroups.alliance ? 'chevron-down' : 'chevron-right'} size={20} />
              </span>
            </button>
            {openGroups.alliance && (
              <div className="eu-acc-body">
                <NestedTooltip content={allyAcc.tooltip}>
                  <button
                    type="button"
                    className={`eu-action-row ${relRow?.allied ? 'is-active' : ''}`}
                    disabled={allianceLocked}
                    title={allyAcc.titleAttr}
                    onClick={() => doDiplomaticAction(targetId, 4)}
                  >
                    <span className="pd-row">
                      <UiIcon name="alliance" size={22} />
                      <span>{relRow?.allied ? 'Dissolve Alliance' : 'Offer Alliance'}</span>
                    </span>
                    {relRow?.allied ? (
                      <span className="eu-acc-score num pos">
                        <UiIcon name="check" size={16} />
                        <span>Active</span>
                      </span>
                    ) : allianceLocked ? (
                      <span className="eu-lock-hint num">
                        <UiIcon name="lock" size={13} />
                        <span>
                          {relRow?.atWar
                            ? 'At War'
                            : relRow?.rival
                              ? 'Rival'
                              : `Need +${allianceMinRel} (${relVal >= 0 ? '+' : ''}${Math.round(relVal)})`}
                        </span>
                      </span>
                    ) : (
                      <span className={`eu-acc-score num ${allyAcc.willAccept ? 'pos' : 'neg'}`}>
                        <UiIcon name={allyAcc.willAccept ? 'check' : 'cross'} size={16} />
                        <span>{allyAcc.scoreText}</span>
                      </span>
                    )}
                  </button>
                </NestedTooltip>

                <NestedTooltip content={defAcc.tooltip}>
                  <button
                    type="button"
                    className={`eu-action-row ${relRow?.defensivePact ? 'is-active' : ''}`}
                    disabled={pactLocked}
                    title={defAcc.titleAttr}
                    onClick={() => doDiplomaticAction(targetId, 5)}
                  >
                    <span className="pd-row">
                      <UiIcon name="defensive-pact" size={22} />
                      <span>{relRow?.defensivePact ? 'End Defensive Pact' : 'Offer Defensive Pact'}</span>
                    </span>
                    {relRow?.defensivePact ? (
                      <span className="eu-acc-score num pos">
                        <UiIcon name="check" size={16} />
                        <span>Active</span>
                      </span>
                    ) : pactLocked ? (
                      <span className="eu-lock-hint num">
                        <UiIcon name="lock" size={13} />
                        <span>
                          {relRow?.atWar
                            ? 'At War'
                            : relRow?.rival
                              ? 'Rival'
                              : `Need +${pactMinRel} (${relVal >= 0 ? '+' : ''}${Math.round(relVal)})`}
                        </span>
                      </span>
                    ) : (
                      <span className={`eu-acc-score num ${defAcc.willAccept ? 'pos' : 'neg'}`}>
                        <UiIcon name={defAcc.willAccept ? 'check' : 'cross'} size={16} />
                        <span>{defAcc.scoreText}</span>
                      </span>
                    )}
                  </button>
                </NestedTooltip>

                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => doDiplomaticAction(targetId, 6)}
                >
                  <span className="pd-row">
                    <UiIcon name="truce" size={22} />
                    <span>Proclaim Guarantee</span>
                  </span>
                  <span className="eu-acc-score muted">Unilateral</span>
                </button>
              </div>
            )}
          </div>

          {/* Category 2: Relations & Envoys */}
          <div className="eu-acc-group">
            <button
              type="button"
              className={`eu-acc-head ${openGroups.influence ? 'open' : ''}`}
              onClick={() => toggleGroup('influence')}
            >
              <span className="pd-row">
                <span className="pd-icon-badge">
                  <UiIcon name="spy" size={22} />
                </span>
                <span>Relations &amp; Envoys</span>
              </span>
              <span className="eu-acc-caret" aria-hidden="true">
                <UiIcon name={openGroups.influence ? 'chevron-down' : 'chevron-right'} size={20} />
              </span>
            </button>
            {openGroups.influence && (
              <div className="eu-acc-body">
                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => doDiplomaticAction(targetId, 0)}
                >
                  <span className="pd-row">
                    <UiIcon name="arrow-up" size={22} tone="pos" />
                    <span>Improve Relations</span>
                  </span>
                  <span className="eu-acc-score pos num">+15 Rel</span>
                </button>

                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => doDiplomaticAction(targetId, 1)}
                >
                  <span className="pd-row">
                    <UiIcon name="arrow-down" size={22} tone="neg" />
                    <span>Send Diplomatic Insult</span>
                  </span>
                  <span className="eu-acc-score neg num">−20 Rel</span>
                </button>

                <button
                  type="button"
                  className={`eu-action-row ${relRow?.rival ? 'is-danger' : ''}`}
                  onClick={() => doDiplomaticAction(targetId, relRow?.rival ? 3 : 2)}
                >
                  <span className="pd-row">
                    <UiIcon name="rival" size={22} tone={relRow?.rival ? 'neg' : undefined} />
                    <span>{relRow?.rival ? 'End Rivalry' : 'Declare Rival'}</span>
                  </span>
                  <span className={`eu-acc-score ${relRow?.rival ? 'neg' : 'muted'}`}>
                    {relRow?.rival ? 'Rivaled' : '+Prestige'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Category 3: Economic & Trade Actions */}
          <div className="eu-acc-group">
            <button
              type="button"
              className={`eu-acc-head ${openGroups.economy ? 'open' : ''}`}
              onClick={() => toggleGroup('economy')}
            >
              <span className="pd-row">
                <span className="pd-icon-badge">
                  <UiIcon name="trade-pact" size={22} />
                </span>
                <span>Economic &amp; Trade</span>
              </span>
              <span className="eu-acc-caret" aria-hidden="true">
                <UiIcon name={openGroups.economy ? 'chevron-down' : 'chevron-right'} size={20} />
              </span>
            </button>
            {openGroups.economy && (
              <div className="eu-acc-body">
                <NestedTooltip content={tradeAcc.tooltip}>
                  <button
                    type="button"
                    className={`eu-action-row ${relRow?.tradePact ? 'is-active' : ''}`}
                    title={tradeAcc.titleAttr}
                    onClick={() => toggleTreaty(DiplomaticKind.TradePact, !!relRow?.tradePact)}
                  >
                    <span className="pd-row">
                      <UiIcon name="trade-pact" size={22} />
                      <span>{relRow?.tradePact ? 'Cancel Trade Pact' : 'Sign Trade Pact'}</span>
                    </span>
                    <span className={`eu-acc-score num ${relRow?.tradePact ? 'pos' : tradeAcc.willAccept ? 'pos' : 'neg'}`}>
                      {relRow?.tradePact ? (
                        <>
                          <UiIcon name="check" size={16} />
                          <span>Active</span>
                        </>
                      ) : (
                        <>
                          <UiIcon name={tradeAcc.willAccept ? 'check' : 'cross'} size={16} />
                          <span>{tradeAcc.scoreText}</span>
                        </>
                      )}
                    </span>
                  </button>
                </NestedTooltip>

                <NestedTooltip content={unionAcc.tooltip}>
                  <button
                    type="button"
                    className={`eu-action-row ${relRow?.customsUnion ? 'is-active' : ''}`}
                    title={unionAcc.titleAttr}
                    onClick={() => toggleTreaty(DiplomaticKind.CustomsUnion, !!relRow?.customsUnion)}
                  >
                    <span className="pd-row">
                      <UiIcon name="customs-union" size={22} />
                      <span>{relRow?.customsUnion ? 'Leave Customs Union' : 'Form Customs Union'}</span>
                    </span>
                    <span className={`eu-acc-score num ${relRow?.customsUnion ? 'pos' : unionAcc.willAccept ? 'pos' : 'neg'}`}>
                      {relRow?.customsUnion ? (
                        <>
                          <UiIcon name="check" size={16} />
                          <span>Active</span>
                        </>
                      ) : (
                        <>
                          <UiIcon name={unionAcc.willAccept ? 'check' : 'cross'} size={16} />
                          <span>{unionAcc.scoreText}</span>
                        </>
                      )}
                    </span>
                  </button>
                </NestedTooltip>

                <button
                  type="button"
                  className={`eu-action-row ${relRow?.embargoed ? 'is-danger' : ''}`}
                  onClick={() => toggleTreaty(DiplomaticKind.Embargo, !!relRow?.embargoed)}
                >
                  <span className="pd-row">
                    <UiIcon name="embargo" size={22} />
                    <span>{relRow?.embargoed ? 'Lift Trade Embargo' : 'Issue Trade Embargo'}</span>
                  </span>
                  <span className={`eu-acc-score ${relRow?.embargoed ? 'neg' : 'muted'}`}>
                    {relRow?.embargoed ? 'Embargoed' : 'Halt Trade'}
                  </span>
                </button>

                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => setActiveDrawer('trade', true)}
                >
                  <span className="pd-row">
                    <UiIcon name="trade" size={22} />
                    <span>Manage Bilateral Trade Routes…</span>
                  </span>
                  <span className="eu-acc-score muted">Trade →</span>
                </button>
              </div>
            )}
          </div>

          {/* Category 4: Warfare & Diplomatic Plays */}
          <div className="eu-acc-group">
            <button
              type="button"
              className={`eu-acc-head ${openGroups.warfare ? 'open' : ''}`}
              onClick={() => toggleGroup('warfare')}
            >
              <span className="pd-row">
                <span className="pd-icon-badge">
                  <UiIcon name="war" size={22} />
                </span>
                <span>Warfare &amp; Demands</span>
              </span>
              <span className="eu-acc-caret" aria-hidden="true">
                <UiIcon name={openGroups.warfare ? 'chevron-down' : 'chevron-right'} size={20} />
              </span>
            </button>
            {openGroups.warfare && (
              <div className="eu-acc-body eu-acc-body-pad">
                <div className="pd-between-tight">
                  <select
                    className="atlas-select u-flex-1"
                    value={goalKind}
                    onChange={(e) => setGoalKind(Number(e.target.value))}
                    aria-label="War or play goal"
                  >
                    {WAR_GOALS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  {goalKind === WarGoalId.StateCession && (
                    <select
                      className="atlas-select u-flex-1"
                      value={goalStateId}
                      onChange={(e) => setGoalStateId(Number(e.target.value))}
                      aria-label="Target province"
                    >
                      {targetStates.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {confirmingWar ? (
                  <div className="war-confirm-card">
                    <div className="war-confirm-head">
                      <span className="pd-row">
                        <UiIcon name="warn" size={18} tone="neg" />
                        <span>Declare War on {targetSeed.shortName}?</span>
                      </span>
                      <span className="badge badge-terracotta pd-badge-xs">
                        {WAR_GOALS[goalKind]?.label ?? 'War'}
                      </span>
                    </div>
                    <div className="pd-muted-xs">
                      Enemy Army: <strong className="num">{fmtCompact(estTroops)}</strong>
                      {relRow?.allied || relRow?.defensivePact ? ' · Warning: breaks active treaty!' : ''}
                    </div>
                    <div className="war-confirm-actions">
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        onClick={() => {
                          sendCommand({
                            op: CommandOpcode.DeclareWar,
                            attackerId: playerCountryId,
                            defenderId: targetId,
                            goalKind,
                            goalStateId: goalKind === WarGoalId.StateCession ? goalStateId || (targetStates[0]?.id ?? 0) : 0,
                          });
                          setConfirmingWar(false);
                          setActiveDrawer('war');
                        }}
                      >
                        <UiIcon name="war" size={14} />
                        <span>Confirm War</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setConfirmingWar(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pd-between-tight">
                    <button
                      type="button"
                      className="btn btn-xs btn-primary u-flex-1"
                      onClick={() => {
                        startDiplomaticPlay(
                          targetId,
                          goalKind,
                          goalKind === WarGoalId.StateCession ? goalStateId || (targetStates[0]?.id ?? 0) : -1,
                        );
                        setMainTab('plays');
                      }}
                    >
                      <UiIcon name="envoys" size={16} />
                      <span>Open Diplomatic Play</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-danger u-flex-1"
                      onClick={() => setConfirmingWar(true)}
                    >
                      <UiIcon name="war" size={16} />
                      <span>Declare War</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4B. Active Diplomatic Plays & Crises */}
      {mainTab === 'plays' && (
        <div className="col-gap-sm">
          {activePlays.length === 0 ? (
            <EmptyActionState
              icon="war"
              title="No Active Diplomatic Plays"
              hint="Press a commercial or territorial claim under Warfare & Demands to start a crisis."
              actionLabel="Prepare Diplomatic Play →"
              onAction={() => {
                setMainTab('actions');
                setOpenGroups((prev) => ({ ...prev, warfare: true }));
              }}
            />
          ) : (
            activePlays.map((pl) => {
              const initName = countries[pl.initiator]?.shortName ?? `C${pl.initiator}`;
              const targName = countries[pl.target]?.shortName ?? `C${pl.target}`;
              const isParticipant = pl.initiator === playerCountryId || pl.target === playerCountryId;
              const goal = WAR_GOALS[pl.goalKind]?.label ?? 'Demand';
              const initBackers = pl.backersInitCount ?? 1;
              const targBackers = pl.backersTargCount ?? 1;
              const totalBackers = Math.max(1, initBackers + targBackers);
              const playerIsGp =
                (Array.isArray(diplomacy?.greatPowerIds)
                  ? diplomacy!.greatPowerIds!.includes(playerCountryId)
                  : playerCountryId < 32 && (((diplomacy?.greatPowerMask ?? 0) & (1 << playerCountryId)) !== 0));
              return (
                <div key={pl.id} className="building-card congress-card">
                  <div className="pd-between">
                    <strong className="pd-row-tight">
                      <button
                        type="button"
                        className="entity-link"
                        onClick={() => openDiplomacyWith(pl.initiator)}
                      >
                        {initName}
                      </button>
                      <span className="muted">→</span>
                      <button
                        type="button"
                        className="entity-link"
                        onClick={() => openDiplomacyWith(pl.target)}
                      >
                        {targName}
                      </button>
                    </strong>
                    <span className="pd-row-tight">
                      {pl.congressOpen && <span className="badge badge-brass pd-badge-xs">Congress</span>}
                      <span className="badge badge-terracotta num">
                        {goal} · {pl.weeksLeft}w
                      </span>
                    </span>
                  </div>
                  <div className="play-stage-track">
                    {PLAY_STAGES.map((stName, idx) => (
                      <div
                        key={stName}
                        className={`play-stage-seg ${
                          idx === 2 && pl.stage >= 2
                            ? 'critical'
                            : pl.stage >= idx
                              ? 'reached'
                              : ''
                        }`}
                      >
                        {stName}
                      </div>
                    ))}
                  </div>
                  <div className="pd-between muted num pd-muted-xs">
                    <span>Escalation</span>
                    <span>{Math.round(pl.escalation)}%</span>
                  </div>
                  <div className="meter pd-meter-sm">
                    <div
                      className={`meter-fill ${pl.escalation > 70 ? 'diplo-play-fill-high' : 'diplo-play-fill-mid'}`}
                      style={{ width: `${Math.min(100, pl.escalation)}%` }}
                    />
                  </div>
                  <div className="congress-balance-row">
                    <span className="muted pd-muted-xs num">{initName} ({initBackers})</span>
                    <div className="congress-balance-bar">
                      <div
                        className="congress-balance-init"
                        style={{ width: `${Math.round((initBackers / totalBackers) * 100)}%` }}
                      />
                    </div>
                    <span className="muted pd-muted-xs num">{targName} ({targBackers})</span>
                  </div>
                  <div className="congress-action-grid">
                    {isParticipant ? (
                      <button
                        type="button"
                        className="btn btn-xs u-flex-1"
                        onClick={() => backDownPlay(pl.id)}
                      >
                        Back Down (Concede &amp; Avoid War)
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs u-flex-1"
                          title="Spend £250 diplomacy to cut escalation −18% and add +4 wks"
                          onClick={() => congressIntervene(pl.id, 0)}
                        >
                          Mediate
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-sage u-flex-1"
                          onClick={() => congressIntervene(pl.id, 1)}
                        >
                          Back {initName}
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary u-flex-1"
                          onClick={() => congressIntervene(pl.id, 2)}
                        >
                          Back {targName}
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs u-flex-1"
                          disabled={!playerIsGp}
                          title={
                            playerIsGp
                              ? 'Great Power decree: cut escalation −10% and strip −8 initiator prestige'
                              : 'Requires Top-6 Great Power status'
                          }
                          onClick={() => congressIntervene(pl.id, 3)}
                        >
                          {playerIsGp ? 'Demand Concession' : 'Concession (GP)'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 4C. Searchable All-Realms Directory */}
      {mainTab === 'realms' && (
        <div className="card diplo-roster-card">
          <div className="pd-between-tight">
            <input
              type="text"
              className="atlas-input u-flex-1"
              placeholder="Search any European realm…"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              aria-label="Filter European powers"
            />
            <button
              type="button"
              className={`btn btn-xs ${rosterSort === 'gdp' ? 'btn-active' : ''}`}
              onClick={() => setRosterSort('gdp')}
            >
              GDP
            </button>
            <button
              type="button"
              className={`btn btn-xs ${rosterSort === 'relation' ? 'btn-active' : ''}`}
              onClick={() => setRosterSort('relation')}
            >
              Rel
            </button>
          </div>

          <div className="subtabs">
            {(
              [
                { id: 'neighbors', label: 'Neighbors' },
                { id: 'great', label: 'Great Powers' },
                { id: 'all', label: `All (${countries.length - 1})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`subtab-btn pd-muted-sm ${rosterFilter === f.id ? 'active' : ''}`}
                onClick={() => setRosterFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {rosterRows.length === 0 ? (
            <div className="empty-state pol-card-compact">
              No realms match this filter.
            </div>
          ) : (
            <div className="diplo-flag-grid">
              {rosterRows.map((c) => {
                const r = relByCountry.get(c.id);
                const val = Math.round(r?.relation ?? 0);
                const isSelected = c.id === targetId;
                const spec = getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`diplo-flag-tile ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      openDiplomacyWith(c.id);
                      setMainTab('actions');
                    }}
                  >
                    <div className="pd-between-tight">
                      <MiniDiploFlag spec={spec} width={26} height={17} />
                      <span
                        className={`badge num pd-badge-sm ${
                          val >= 15 ? 'badge-sage' : val <= -15 ? 'badge-terracotta' : ''
                        }`}
                      >
                        {val >= 0 ? '+' : ''}
                        {val}
                      </span>
                    </div>
                    <div className="diplo-flag-name">{c.shortName}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
