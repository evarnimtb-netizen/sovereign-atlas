import { memo, useEffect, useMemo, useState } from 'react';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { ENVOY_TASKS, getEnvoyTask } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode, DiplomaticKind } from '../types/commands.ts';
import {
  backDownPlay,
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
  supportPlaySide,
  useStoreSlice,
} from '../store/gameStore.ts';
import { NestedTooltip } from './NestedTooltip.tsx';

function MiniDiploFlag({ spec, width = 22, height = 15 }: { spec: FlagSpec; width?: number; height?: number }) {
  const [c0, c1, c2] = spec.colors;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 30 20"
      style={{ display: 'block', flexShrink: 0, borderRadius: 1.5 }}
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

function DiploIcon({
  kind,
}: {
  kind: 'up' | 'down' | 'rival' | 'ally' | 'shield' | 'seal' | 'ship' | 'union' | 'ban' | 'war' | 'map' | 'pin';
}) {
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
      aria-hidden="true"
    >
      {kind === 'up' && <path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7" />}
      {kind === 'down' && <path d="M8 3.5v9M4.5 9L8 12.5 11.5 9" />}
      {kind === 'rival' && <path d="M3 13L12.5 3.5M10 3l3 3M3.5 3.5L13 13M3 6l3-3" />}
      {kind === 'ally' && <path d="M8 13.5S3 10 3 6.5a2.8 2.8 0 0 1 5-1.7 2.8 2.8 0 0 1 5 1.7c0 3.5-5 7-5 7z" />}
      {kind === 'shield' && <path d="M8 2L3 4v4c0 3 2.1 4.9 5 5.8 2.9-.9 5-2.8 5-5.8V4L8 2z" />}
      {kind === 'seal' && (
        <>
          <circle cx={8} cy={8} r={4.5} />
          <circle cx={8} cy={8} r={1.6} fill="currentColor" stroke="none" />
        </>
      )}
      {kind === 'ship' && <path d="M2.5 11h11l-1 2.5h-9l-1-2.5zM8 3v8M8 3.5l4 5.5H8" />}
      {kind === 'union' && (
        <>
          <circle cx={6} cy={8} r={3.5} />
          <circle cx={10} cy={8} r={3.5} />
        </>
      )}
      {kind === 'ban' && (
        <>
          <circle cx={8} cy={8} r={5.2} />
          <path d="M4.5 4.5l7 7" />
        </>
      )}
      {kind === 'war' && <path d="M3 13L12.5 3.5M10 3l3 3M3.5 3.5L13 13M3 6l3-3" />}
      {kind === 'map' && <path d="M2 4l4-1.5L10 4l4-1.5v9.5L10 13.5 6 12l-4 1.5V4zM6 2.5v9.5M10 4v9.5" />}
      {kind === 'pin' && (
        <>
          <path d="M8 14s4.5-4.1 4.5-7.5a4.5 4.5 0 1 0-9 0C3.5 9.9 8 14 8 14z" />
          <circle cx={8} cy={6.5} r={1.5} />
        </>
      )}
    </svg>
  );
}

const PLAY_GOALS = [
  { id: 0, label: 'Open Market' },
  { id: 1, label: 'Tariff Cap' },
  { id: 2, label: 'War Reparations' },
  { id: 3, label: 'Forced Customs Union' },
  { id: 4, label: 'State Cession' },
];

const PLAY_STAGES = ['Opening Moves', 'Escalation', 'Countdown'];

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

  // Quick-switch ribbon: active ties + top neighbors/great powers (max 8 flags for 1-click EU4 browsing)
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

  // Transparent EU4/EU5 Diplomatic Acceptance Formula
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
      badge: `${willAccept ? '✓' : '✗'} ${total >= 0 ? '+' : ''}${total}`,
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
    25,
    'Binds both realms into mutual offensive and defensive military solidarity.',
  );
  const defAcc = computeAcceptance(
    relRow?.defensivePact ? 'End Defensive Pact' : 'Offer Defensive Pact',
    -8,
    10,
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
  const estTroops = Math.round(((targetCompact as { militaryPower?: number } | undefined)?.militaryPower ?? Math.sqrt((targetStats?.population ?? 1500000) / 1400)) * 140);

  return (
    <div className="eu-diplo-root">
      {/* 1. EU4/EU5 Quick-Switch Realm Flag Strip (bounce between neighbors, allies & rivals in 1 click) */}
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
              <MiniDiploFlag spec={spec} width={22} height={14} />
              <span className="eu-diplo-flag-code">
                {c.key === 'geneva' ? 'GNV' : c.shortName.slice(0, 3).toUpperCase()}
              </span>
            </button>
          );
        })}
      </div>

      {/* 1B. Automated Diplomatic Corps (Assign Envoys — zero mana!) */}
      <div className="card card-brass envoy-corps-card">
        <div className="row-between" style={{ marginBottom: 5 }}>
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: 12.5 }}>
            Automated Diplomatic Corps
          </strong>
          <span className="badge badge-sage num" style={{ fontSize: 9.5 }}>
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
            return (
              <div key={env.slot} className="envoy-slot-row">
                <div className="envoy-slot-top">
                  <span className="envoy-slot-tag">Envoy {env.slot + 1}</span>
                  <select
                    className="atlas-select"
                    style={{ flex: 1, height: 22, fontSize: 10.5 }}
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
                <div className="envoy-slot-status">
                  {hasTarget ? (
                    <button
                      type="button"
                      className={`badge num ${env.monthlyDelta >= 0 ? 'badge-sage' : 'badge-terracotta'}`}
                      style={{ cursor: 'pointer', fontSize: 9.5, flexShrink: 0 }}
                      onClick={() => openDiplomacyWith(env.targetCountryId)}
                      title={`Jump to ${targetLabel}`}
                    >
                      → {targetLabel} {env.monthlyDelta >= 0 ? '+' : ''}
                      {env.monthlyDelta.toFixed(1)}/mo
                    </button>
                  ) : (
                    <span className="badge" style={{ fontSize: 9.5, flexShrink: 0 }}>
                      {env.status || 'Idle'}
                    </span>
                  )}
                  <span className="envoy-slot-effect muted">{taskDef.effect}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. EU4/EU5 Target Nation Dossier Banner */}
      <div className="card card-brass eu-diplo-header-card">
        <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
          <div className="row-center" style={{ gap: 9, minWidth: 0 }}>
            <MiniDiploFlag
              spec={getRegimeFlagSpec(targetSeed.key, targetSeed.laws[0], bookmark, targetSeed.laws[2])}
              width={40}
              height={27}
            />
            <div style={{ minWidth: 0 }}>
              <button
                type="button"
                className="entity-link"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 17,
                  fontWeight: 700,
                  lineHeight: 1.12,
                }}
                onClick={() => openEntityRef({ kind: 'country', countryId: targetId })}
                title={`Open full Sovereign Realm Dossier for ${targetSeed.name}`}
              >
                {targetSeed.name}
              </button>
              <div className="row-center" style={{ gap: 4, marginTop: 3, flexWrap: 'wrap' }}>
                <span className={`badge ${att.cls}`}>{att.text}</span>
                <button
                  type="button"
                  className="entity-chip"
                  style={{ fontSize: 9.5, padding: '1px 5px' }}
                  onClick={() => openEntityRef({ kind: 'law', categoryId: 0 })}
                >
                  {targetGovLaw}
                </button>
                <button
                  type="button"
                  className="entity-chip"
                  style={{ fontSize: 9.5, padding: '1px 5px' }}
                  onClick={() => openEntityRef({ kind: 'law', categoryId: 2 })}
                >
                  {targetEconLaw}
                </button>
              </div>
            </div>
          </div>

          <div className="row-center" style={{ gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              className={`btn btn-xs ${globeMode === 'diplomatic' ? 'btn-active' : ''}`}
              onClick={() => setGlobeMapMode(globeMode === 'diplomatic' ? 'political' : 'diplomatic')}
              title="Toggle EU4 Diplomatic Map Mode (Allies, Rivals & Enemies on the globe)"
              style={{ gap: 3 }}
            >
              <DiploIcon kind="map" />
            </button>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              disabled={!targetCapital}
              onClick={() => {
                if (targetCapital) locateStateOnGlobe(targetCapital.id);
              }}
              title="Center globe on capital"
              style={{ gap: 3 }}
            >
              <DiploIcon kind="pin" />
            </button>
          </div>
        </div>

        {/* EU4 Opinion Gauge (-100 .. +100) */}
        <div className="eu-opinion-row">
          <div className="row-between" style={{ fontSize: 10 }}>
            <span className="muted" style={{ fontWeight: 600 }}>Opinion of Us</span>
            <span className={`num ${relVal >= 15 ? 'pos' : relVal <= -15 ? 'neg' : ''}`} style={{ fontWeight: 700 }}>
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

        {/* Compact 4-Metric EU4 Power Comparison Bar */}
        <div className="eu-power-strip">
          <div className="eu-power-cell">
            <span className="eu-power-lbl">Rank / GDP</span>
            <span className="eu-power-val num">
              {targetStats && targetRank ? `#${targetRank} · ${fmtCompact(targetStats.gdp)}` : '—'}
            </span>
          </div>
          <div className="eu-power-cell">
            <span className="eu-power-lbl">Army</span>
            <span className="eu-power-val num">{fmtCompact(estTroops)}</span>
          </div>
          <div className="eu-power-cell">
            <span className="eu-power-lbl">Pop</span>
            <span className="eu-power-val num">
              {targetStats ? fmtCompact(targetStats.population) : '—'}
            </span>
          </div>
          <div className="eu-power-cell">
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
          <div className="badge-row" style={{ marginTop: 6, gap: 4 }}>
            {relRow?.atWar && <span className="badge badge-terracotta">⚔ At War</span>}
            {relRow?.allied && <span className="badge badge-sage">♥ Alliance</span>}
            {relRow?.defensivePact && <span className="badge badge-cobalt">🛡 Def. Pact</span>}
            {relRow?.tradePact && <span className="badge badge-brass">⛵ Trade Pact</span>}
            {relRow?.customsUnion && <span className="badge badge-plum">◎ Customs Union</span>}
            {relRow?.embargoed && <span className="badge badge-terracotta">⊘ Embargoed</span>}
            {relRow?.rival && <span className="badge badge-terracotta">⚔ Rival</span>}
          </div>
        )}
      </div>

      {/* 3. Sub-Navigation Tabs: Diplomatic Actions | Active Plays | All Realms */}
      <div className="subtabs" role="tablist" aria-label="Diplomacy Views">
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'actions'}
          className={`subtab-btn ${mainTab === 'actions' ? 'active' : ''}`}
          onClick={() => setMainTab('actions')}
        >
          Diplomatic Actions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'plays'}
          className={`subtab-btn ${mainTab === 'plays' ? 'active' : ''}`}
          onClick={() => setMainTab('plays')}
        >
          Plays {activePlays.length > 0 ? `(${activePlays.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'realms'}
          className={`subtab-btn ${mainTab === 'realms' ? 'active' : ''}`}
          onClick={() => setMainTab('realms')}
        >
          Realms ({countries.length - 1})
        </button>
      </div>

      {/* 4A. EU4/EU5 Collapsible Diplomatic Action Categories */}
      {mainTab === 'actions' && (
        <div className="eu-accordion-list">
          {/* Category 1: Alliance & Security */}
          <div className="eu-acc-group">
            <button
              type="button"
              className={`eu-acc-head ${openGroups.alliance ? 'open' : ''}`}
              onClick={() => toggleGroup('alliance')}
            >
              <span className="row-center" style={{ gap: 6 }}>
                <DiploIcon kind="ally" />
                <span>Alliance &amp; Security</span>
              </span>
              <span className="eu-acc-caret">{openGroups.alliance ? '▾' : '▸'}</span>
            </button>
            {openGroups.alliance && (
              <div className="eu-acc-body">
                <NestedTooltip content={allyAcc.tooltip}>
                  <button
                    type="button"
                    className={`eu-action-row ${relRow?.allied ? 'is-active' : ''}`}
                    disabled={!relRow?.allied && relVal < 25}
                    title={allyAcc.titleAttr}
                    onClick={() => doDiplomaticAction(targetId, 4)}
                  >
                    <span className="row-center" style={{ gap: 6 }}>
                      <DiploIcon kind="ally" />
                      <span>{relRow?.allied ? 'Dissolve Alliance' : 'Offer Alliance'}</span>
                    </span>
                    <span className={`eu-acc-score num ${relRow?.allied ? 'pos' : allyAcc.willAccept ? 'pos' : 'neg'}`}>
                      {relRow?.allied ? 'Active' : allyAcc.badge}
                    </span>
                  </button>
                </NestedTooltip>

                <NestedTooltip content={defAcc.tooltip}>
                  <button
                    type="button"
                    className={`eu-action-row ${relRow?.defensivePact ? 'is-active' : ''}`}
                    disabled={!relRow?.defensivePact && relVal < 10}
                    title={defAcc.titleAttr}
                    onClick={() => doDiplomaticAction(targetId, 5)}
                  >
                    <span className="row-center" style={{ gap: 6 }}>
                      <DiploIcon kind="shield" />
                      <span>{relRow?.defensivePact ? 'End Defensive Pact' : 'Offer Defensive Pact'}</span>
                    </span>
                    <span className={`eu-acc-score num ${relRow?.defensivePact ? 'pos' : defAcc.willAccept ? 'pos' : 'neg'}`}>
                      {relRow?.defensivePact ? 'Active' : defAcc.badge}
                    </span>
                  </button>
                </NestedTooltip>

                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => doDiplomaticAction(targetId, 6)}
                >
                  <span className="row-center" style={{ gap: 6 }}>
                    <DiploIcon kind="seal" />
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
              <span className="row-center" style={{ gap: 6 }}>
                <DiploIcon kind="up" />
                <span>Relations &amp; Envoys</span>
              </span>
              <span className="eu-acc-caret">{openGroups.influence ? '▾' : '▸'}</span>
            </button>
            {openGroups.influence && (
              <div className="eu-acc-body">
                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => doDiplomaticAction(targetId, 0)}
                >
                  <span className="row-center" style={{ gap: 6 }}>
                    <DiploIcon kind="up" />
                    <span>Improve Relations</span>
                  </span>
                  <span className="eu-acc-score pos num">+15 Rel</span>
                </button>

                <button
                  type="button"
                  className="eu-action-row"
                  onClick={() => doDiplomaticAction(targetId, 1)}
                >
                  <span className="row-center" style={{ gap: 6 }}>
                    <DiploIcon kind="down" />
                    <span>Send Diplomatic Insult</span>
                  </span>
                  <span className="eu-acc-score neg num">−20 Rel</span>
                </button>

                <button
                  type="button"
                  className={`eu-action-row ${relRow?.rival ? 'is-danger' : ''}`}
                  onClick={() => doDiplomaticAction(targetId, relRow?.rival ? 3 : 2)}
                >
                  <span className="row-center" style={{ gap: 6 }}>
                    <DiploIcon kind="rival" />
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
              <span className="row-center" style={{ gap: 6 }}>
                <DiploIcon kind="ship" />
                <span>Economic &amp; Trade</span>
              </span>
              <span className="eu-acc-caret">{openGroups.economy ? '▾' : '▸'}</span>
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
                    <span className="row-center" style={{ gap: 6 }}>
                      <DiploIcon kind="ship" />
                      <span>{relRow?.tradePact ? 'Cancel Trade Pact' : 'Sign Trade Pact'}</span>
                    </span>
                    <span className={`eu-acc-score num ${relRow?.tradePact ? 'pos' : tradeAcc.willAccept ? 'pos' : 'neg'}`}>
                      {relRow?.tradePact ? 'Active' : tradeAcc.badge}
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
                    <span className="row-center" style={{ gap: 6 }}>
                      <DiploIcon kind="union" />
                      <span>{relRow?.customsUnion ? 'Leave Customs Union' : 'Form Customs Union'}</span>
                    </span>
                    <span className={`eu-acc-score num ${relRow?.customsUnion ? 'pos' : unionAcc.willAccept ? 'pos' : 'neg'}`}>
                      {relRow?.customsUnion ? 'Active' : unionAcc.badge}
                    </span>
                  </button>
                </NestedTooltip>

                <button
                  type="button"
                  className={`eu-action-row ${relRow?.embargoed ? 'is-danger' : ''}`}
                  onClick={() => toggleTreaty(DiplomaticKind.Embargo, !!relRow?.embargoed)}
                >
                  <span className="row-center" style={{ gap: 6 }}>
                    <DiploIcon kind="ban" />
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
                  <span className="row-center" style={{ gap: 6 }}>
                    <DiploIcon kind="ship" />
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
              <span className="row-center" style={{ gap: 6 }}>
                <DiploIcon kind="war" />
                <span>Warfare &amp; Demands</span>
              </span>
              <span className="eu-acc-caret">{openGroups.warfare ? '▾' : '▸'}</span>
            </button>
            {openGroups.warfare && (
              <div className="eu-acc-body" style={{ padding: 7, gap: 6 }}>
                <div className="row-between" style={{ gap: 5 }}>
                  <select
                    className="atlas-select"
                    style={{ flex: 1 }}
                    value={goalKind}
                    onChange={(e) => setGoalKind(Number(e.target.value))}
                    aria-label="War or play goal"
                  >
                    {PLAY_GOALS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  {goalKind === 4 && (
                    <select
                      className="atlas-select"
                      style={{ flex: 1 }}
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
                <div className="row-between" style={{ gap: 5 }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => {
                      startDiplomaticPlay(
                        targetId,
                        goalKind,
                        goalKind === 4 ? goalStateId || (targetStates[0]?.id ?? 0) : -1,
                      );
                      setMainTab('plays');
                    }}
                  >
                    Open Diplomatic Play
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    style={{ flex: 1 }}
                    onClick={() => {
                      sendCommand({
                        op: CommandOpcode.DeclareWar,
                        attackerId: playerCountryId,
                        defenderId: targetId,
                        goalKind,
                        goalStateId: goalKind === 4 ? goalStateId || (targetStates[0]?.id ?? 0) : 0,
                      });
                      setActiveDrawer('war');
                    }}
                  >
                    Declare War
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4B. Active Diplomatic Plays & Crises */}
      {mainTab === 'plays' && (
        <div className="col-gap-sm">
          {activePlays.length === 0 ? (
            <div className="card">
              <div className="empty-state" style={{ padding: 14 }}>
                No active diplomatic plays across Europe. Open <strong>Warfare &amp; Demands</strong> in Diplomatic Actions to press a claim.
              </div>
            </div>
          ) : (
            activePlays.map((pl) => {
              const initName = countries[pl.initiator]?.shortName ?? `C${pl.initiator}`;
              const targName = countries[pl.target]?.shortName ?? `C${pl.target}`;
              const isParticipant = pl.initiator === playerCountryId || pl.target === playerCountryId;
              const goal = PLAY_GOALS[pl.goalKind]?.label ?? 'Demand';
              return (
                <div key={pl.id} className="building-card">
                  <div className="row-between">
                    <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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
                    <span className="badge badge-terracotta num">
                      {goal} · {pl.weeksLeft}w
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
                  <div className="row-between muted num" style={{ fontSize: 9.5 }}>
                    <span>Escalation</span>
                    <span>{Math.round(pl.escalation)}%</span>
                  </div>
                  <div className="meter" style={{ height: 5 }}>
                    <div
                      className="meter-fill"
                      style={{
                        width: `${Math.min(100, pl.escalation)}%`,
                        background: pl.escalation > 70 ? '#8c241d' : '#9f6b1e',
                      }}
                    />
                  </div>
                  <div className="row-between" style={{ gap: 5, marginTop: 4 }}>
                    {isParticipant ? (
                      <button
                        type="button"
                        className="btn btn-xs"
                        style={{ flex: 1 }}
                        onClick={() => backDownPlay(pl.id)}
                      >
                        Back Down (Concede &amp; Avoid War)
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs btn-sage"
                          style={{ flex: 1 }}
                          onClick={() => supportPlaySide(pl.id, 1)}
                        >
                          Back {initName}
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          style={{ flex: 1 }}
                          onClick={() => supportPlaySide(pl.id, 2)}
                        >
                          Back {targName}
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
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="row-between" style={{ gap: 4 }}>
            <input
              type="text"
              className="atlas-input"
              style={{ flex: 1 }}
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
                className={`subtab-btn ${rosterFilter === f.id ? 'active' : ''}`}
                onClick={() => setRosterFilter(f.id)}
                style={{ fontSize: 10 }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {rosterRows.length === 0 ? (
            <div className="empty-state" style={{ padding: 12 }}>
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
                    <div className="row-between" style={{ gap: 4 }}>
                      <MiniDiploFlag spec={spec} width={20} height={13} />
                      <span
                        className={`badge num ${
                          val >= 15 ? 'badge-sage' : val <= -15 ? 'badge-terracotta' : ''
                        }`}
                        style={{ fontSize: 9, padding: '0 4px' }}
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
