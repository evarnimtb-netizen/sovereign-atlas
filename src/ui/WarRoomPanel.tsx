import { memo, useState } from 'react';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  flyToState,
  fmtCompact,
  fmtMoney,
  fmtPct,
  openEntityRef,
  openGoodDetail,
  sendCommand,
  setTheaterMetaLocal,
  useStoreSlice,
} from '../store/gameStore.ts';
import { NestedTooltip } from './NestedTooltip.tsx';

const WAR_GOALS = [
  { id: 0, label: 'Open Market' },
  { id: 1, label: 'Tariff Cap' },
  { id: 2, label: 'War Reparations' },
  { id: 3, label: 'Forced Customs Union' },
  { id: 4, label: 'State Cession' },
];

const MAJOR_RIVERS = new Set(['Rhine', 'Danube', 'Volga', 'Vistula', 'Rhone', 'Po', 'Elbe']);
const REGIONAL_RIVERS = new Set(['Seine', 'Thames']);

function riverCrossingBadge(riverId: string | null | undefined): {
  label: string;
  cls: string;
} {
  if (riverId && MAJOR_RIVERS.has(riverId)) {
    return { label: `Major River (${riverId}) · -28% Atk`, cls: 'badge-terracotta' };
  }
  if (riverId && REGIONAL_RIVERS.has(riverId)) {
    return { label: `Regional River (${riverId}) · -12% Atk`, cls: 'badge-ochre' };
  }
  return { label: 'Minor Stream · -2% Atk', cls: 'badge-cobalt' };
}

function WarIcon({ kind }: { kind: 'shield' | 'swords' | 'raid' | 'river' | 'supply' }) {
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
      {kind === 'shield' && (
        <path d="M8 2L3 4v4c0 3 2.1 4.9 5 5.8 2.9-.9 5-2.8 5-5.8V4L8 2z" />
      )}
      {kind === 'swords' && (
        <path d="M3 13L12.5 3.5M10 3l3 3M3.5 3.5L13 13M3 6l3-3" />
      )}
      {kind === 'raid' && (
        <path d="M8 2.5C6.2 5 5 6.8 5 9a3 3 0 0 0 6 0c0-1.6-.8-2.9-1.7-4-.3 1.2-1 1.6-1.3 1.6.4-1.4.4-2.8 0-4.1z" />
      )}
      {kind === 'river' && (
        <path d="M2 6c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 2.5-1.2 3 0M2 10.5c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 2.5-1.2 3 0" />
      )}
      {kind === 'supply' && (
        <>
          <rect x={2.5} y={4.5} width={11} height={8} rx={1} />
          <path d="M2.5 8.5h11M8 4.5v8" />
        </>
      )}
    </svg>
  );
}

export const WarRoomPanel = memo(function WarRoomPanel() {
  const warRoom = useStoreSlice((s) => s.warRoomView);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const cabinet = useStoreSlice((s) => s.cabinet);
  const pool = useStoreSlice((s) => s.leaderPool);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const graph = useStoreSlice((s) => s.graph);
  const theaterMeta = useStoreSlice((s) => s.prefs.theaterMeta);
  const countries = getBookmarkCountries(bookmark);

  const [targetCountryId, setTargetCountryId] = useState<number>(playerCountryId === 7 ? 3 : 7);
  const [goalKind, setGoalKind] = useState<number>(0);
  const [goalStateId, setGoalStateId] = useState<number>(0);
  const [manpowerScale, setManpowerScale] = useState<number>(1.0);
  const [qualityScale, setQualityScale] = useState<number>(1.0);
  const [supplyScale, setSupplyScale] = useState<number>(1.0);

  const applyMilitaryFactors = (mp: number, q: number, sup: number) => {
    setManpowerScale(mp);
    setQualityScale(q);
    setSupplyScale(sup);
    sendCommand({
      op: 35 as CommandOpcode,
      countryId: playerCountryId,
      manpower: mp,
      quality: q,
      supply: sup,
    } as unknown as Parameters<typeof sendCommand>[0]);
  };

  const generals = [...cabinet, ...pool];

  const handleDeclareWar = () => {
    sendCommand({
      op: CommandOpcode.DeclareWar,
      attackerId: playerCountryId,
      defenderId: targetCountryId,
      goalKind,
      goalStateId,
    });
  };

  return (
    <div className="col-gap-md">
      {/* Standing Forces Summary & Direct Entity Links */}
      <div className="card">
        <div className="card-title">
          <span>Standing Forces &amp; Logistics</span>
          <span className="badge badge-brass num">
            Power {Math.round(country?.militaryPower ?? 0)}
          </span>
        </div>
        <div className="stat-grid-3" style={{ marginBottom: 6 }}>
          <div className="stat-box">
            <div className="stat-box-label">Active Troops</div>
            <div className="stat-box-val" style={{ fontSize: 12 }}>
              {fmtCompact(Math.round((country?.militaryPower ?? 30) * 140))}
            </div>
          </div>
          <div className="stat-box">
            <div className="stat-box-label">Est. Upkeep</div>
            <div className="stat-box-val" style={{ fontSize: 12 }}>
              {fmtMoney((country?.weeklyExpense ?? 0) * 0.28)}/wk
            </div>
          </div>
          <div className="stat-box">
            <div className="stat-box-label">Theaters</div>
            <div className="stat-box-val" style={{ fontSize: 12 }}>
              {warRoom?.theaters.length ?? 0}
            </div>
          </div>
        </div>
        <div className="badge-row" style={{ gap: 4 }}>
          <button
            type="button"
            className="entity-chip"
            onClick={() => openEntityRef({ kind: 'pop', professionId: 6 })}
            title="Inspect Military stratum (Officers & Soldiers)"
          >
            Military Stratum
          </button>
          <button
            type="button"
            className="entity-chip"
            onClick={() => openEntityRef({ kind: 'ig', igId: 6 })}
            title="Inspect Armed Forces interest group"
          >
            Armed Forces
          </button>
          <button
            type="button"
            className="entity-chip"
            onClick={() => openGoodDetail(13)}
            title="Inspect Arms market & supply"
          >
            Arms
          </button>
          <button
            type="button"
            className="entity-chip"
            onClick={() => openGoodDetail(0)}
            title="Inspect Grain ration supply"
          >
            Grain
          </button>
        </div>
      </div>

      {/* 3-Factor Military Split: Manpower Size / Troop Quality / Supply & Logistics */}
      <div className="card card-brass">
        <div className="card-title">
          <span>Military Doctrine &amp; Readiness</span>
          <span className="badge badge-brass">3 Factors</span>
        </div>
        <div className="col-gap-sm">
          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="row-center" style={{ gap: 4, fontWeight: 600 }}>
                <WarIcon kind="shield" />
                <span>Manpower Size</span>
              </span>
              <span className="num">{Math.round(manpowerScale * 100)}%</span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              Levies &amp; conscription depth — allows mass armies even with modest industry
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={manpowerScale}
              className="atlas-slider"
              onChange={(e) => applyMilitaryFactors(Number(e.target.value), qualityScale, supplyScale)}
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="row-center" style={{ gap: 4, fontWeight: 600 }}>
                <WarIcon kind="swords" />
                <span>Troop Quality</span>
              </span>
              <span className="num">{Math.round(qualityScale * 100)}%</span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              Officer corps, drill, equipment &amp; pay — boosts combat efficiency &amp; morale
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={qualityScale}
              className="atlas-slider"
              onChange={(e) => applyMilitaryFactors(manpowerScale, Number(e.target.value), supplyScale)}
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="row-center" style={{ gap: 4, fontWeight: 600 }}>
                <WarIcon kind="supply" />
                <span>Supply &amp; Logistics</span>
              </span>
              <span className="num">{Math.round(supplyScale * 100)}%</span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              Arms, grain, roads, rail &amp; ports — sustains fronts and prevents attrition
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={supplyScale}
              className="atlas-slider"
              onChange={(e) => applyMilitaryFactors(manpowerScale, qualityScale, Number(e.target.value))}
            />
          </div>
        </div>
      </div>

      {/* Declare Diplomatic Play / War */}
      <div className="card card-brass">
        <div className="card-title">
          <span>Diplomatic Play / Declare War</span>
        </div>
        <div className="col-gap-sm">
          <div className="row-between" style={{ gap: 5 }}>
            <select
              className="atlas-select"
              style={{ flex: 1 }}
              value={targetCountryId}
              onChange={(e) => setTargetCountryId(Number(e.target.value))}
            >
              {countries.filter((c) => c.id !== playerCountryId).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortName}
                </option>
              ))}
            </select>
            <select
              className="atlas-select"
              style={{ flex: 1.2 }}
              value={goalKind}
              onChange={(e) => setGoalKind(Number(e.target.value))}
            >
              {WAR_GOALS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          {goalKind === 4 && graph && (
            <select
              className="atlas-select"
              value={goalStateId}
              onChange={(e) => setGoalStateId(Number(e.target.value))}
            >
              {graph.states.slice(0, 120).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="btn btn-danger" onClick={handleDeclareWar}>
            Launch Campaign
          </button>
        </div>
      </div>

      {/* Active Wars */}
      <div className="card">
        <div className="card-title">
          <span>Active Wars ({warRoom?.activeWars.length ?? 0})</span>
        </div>
        {!warRoom || warRoom.activeWars.length === 0 ? (
          <div className="empty-state" style={{ padding: 10 }}>
            Europe is at peace. Wars use strategic theaters and real supply lines—no unit micromanagement.
          </div>
        ) : (
          <div className="col-gap-sm">
            {warRoom.activeWars.map((w) => {
              const atk = countries[w.attackerId]?.shortName ?? `C${w.attackerId}`;
              const def = countries[w.defenderId]?.shortName ?? `C${w.defenderId}`;
              const isMine = w.attackerId === playerCountryId || w.defenderId === playerCountryId;
              const goal = WAR_GOALS[w.goalKind]?.label ?? 'Conquest';
              return (
                <div key={w.warId} className="building-card">
                  <div className="row-between">
                    <strong style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="entity-link"
                        onClick={() => openEntityRef({ kind: 'country', countryId: w.attackerId })}
                      >
                        {atk}
                      </button>
                      <span className="muted" style={{ fontWeight: 400 }}>vs</span>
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

                  <div className="row-between muted" style={{ fontSize: 10 }}>
                    <span>{atk} Support</span>
                    <span className="num">{Math.round(w.warSupportA)}</span>
                  </div>
                  <div className="meter" style={{ height: 5 }}>
                    <div
                      className="meter-fill"
                      style={{
                        width: `${Math.max(0, Math.min(100, (w.warSupportA + 100) / 2))}%`,
                        background: '#3b70a3',
                      }}
                    />
                  </div>

                  <div className="row-between muted" style={{ fontSize: 10 }}>
                    <span>{def} Support</span>
                    <span className="num">{Math.round(w.warSupportB)}</span>
                  </div>
                  <div className="meter" style={{ height: 5 }}>
                    <div
                      className="meter-fill"
                      style={{
                        width: `${Math.max(0, Math.min(100, (w.warSupportB + 100) / 2))}%`,
                        background: '#c85a4a',
                      }}
                    />
                  </div>

                  {isMine && (
                    <div className="row-between" style={{ gap: 5, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-xs"
                        style={{ flex: 1 }}
                        onClick={() =>
                          sendCommand({
                            op: CommandOpcode.OfferPeace,
                            warId: w.warId,
                            fromCountryId: playerCountryId,
                            whitePeace: true,
                          })
                        }
                      >
                        White Peace
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-sage"
                        style={{ flex: 1 }}
                        onClick={() =>
                          sendCommand({
                            op: CommandOpcode.OfferPeace,
                            warId: w.warId,
                            fromCountryId: playerCountryId,
                            whitePeace: false,
                          })
                        }
                      >
                        Enforce Goal
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Strategic Theaters */}
      {warRoom && warRoom.theaters.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>Strategic Theaters ({warRoom.theaters.length})</span>
          </div>
          <div className="col-gap-sm">
            {warRoom.theaters.map((th) => {
              const meta = theaterMeta[th.theaterId] ?? {
                generalId: null,
                targetStateId: th.focusStateId,
                supplyPriority: 1.0,
                posture: 1 as 0 | 1 | 2,
              };
              const isAtk = th.attackerId === playerCountryId;
              const supply = isAtk ? th.attackerSupply : th.defenderSupply;
              const supplyColor =
                supply >= 0.75 ? '#1f5937' : supply >= 0.45 ? '#824f0e' : '#8c241d';
              const focusState = graph?.states[th.focusStateId];
              const focusName = focusState?.name ?? `State ${th.focusStateId}`;
              const crossing = riverCrossingBadge(focusState?.riverId);

              return (
                <div key={th.theaterId} className="building-card">
                  <div className="row-between">
                    <button
                      type="button"
                      className="entity-link"
                      style={{ fontSize: 11.5, fontWeight: 700 }}
                      onClick={() => flyToState(th.focusStateId)}
                      title={`Center globe on ${focusName}`}
                    >
                      Theater #{th.theaterId} · {focusName}
                    </button>
                    <span className="badge badge-ochre">
                      Front {Math.round(th.frontProgress * 100)}%
                    </span>
                  </div>

                  <div className="badge-row" style={{ marginTop: 1 }}>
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
                              focusState?.riverId && MAJOR_RIVERS.has(focusState.riverId)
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
                      <span className={`badge ${crossing.cls}`} style={{ fontSize: 9.5, cursor: 'help', gap: 4 }}>
                        <WarIcon kind="river" />
                        <span>{crossing.label}</span>
                      </span>
                    </NestedTooltip>
                  </div>

                  <div className="row-between muted num" style={{ fontSize: 9.5 }}>
                    <span>ATK {fmtCompact(th.attackerStrength)}</span>
                    <span>DEF {fmtCompact(th.defenderStrength)}</span>
                    <span>
                      Cas {fmtCompact(th.casualtiesA)}/{fmtCompact(th.casualtiesB)}
                    </span>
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
                      ],
                    }}
                  >
                    <div style={{ width: '100%', cursor: 'help' }}>
                      <div className="row-between" style={{ fontSize: 10 }}>
                        <span className="row-center muted nt-term" style={{ gap: 4 }}>
                          <WarIcon kind="supply" />
                          <span>Supply Health</span>
                        </span>
                        <span className="num" style={{ color: supplyColor, fontWeight: 600 }}>
                          {fmtPct(supply)}
                        </span>
                      </div>
                      <div className="meter" style={{ height: 5 }}>
                        <div
                          className="meter-fill"
                          style={{ width: `${Math.min(100, supply * 100)}%`, background: supplyColor }}
                        />
                      </div>
                    </div>
                  </NestedTooltip>

                  <div className="row-between" style={{ gap: 4 }}>
                    {([
                      { id: 0 as const, label: 'Hold', icon: 'shield' as const, desc: 'Entrench along natural rivers and fortifications (+5% defense, lower casualties).' },
                      { id: 1 as const, label: 'Advance', icon: 'swords' as const, desc: 'Push the frontline forward (+15% attack projection, subject to river crossing debuffs).' },
                      { id: 2 as const, label: 'Raid', icon: 'raid' as const, desc: 'Disrupt enemy supply lines (-20% enemy supply health, -10% direct combat strength).' },
                    ]).map((st) => (
                      <NestedTooltip
                        key={st.id}
                        content={{
                          title: `Posture: ${st.label}`,
                          category: 'military',
                          description: st.desc,
                        }}
                      >
                        <button
                          type="button"
                          className={`btn btn-xs ${meta.posture === st.id ? 'btn-active' : ''}`}
                          style={{ flex: 1, fontSize: 9.5, width: '100%', gap: 4 }}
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
                          <WarIcon kind={st.icon} />
                          <span>{st.label}</span>
                        </button>
                      </NestedTooltip>
                    ))}
                  </div>

                  <div className="row-between" style={{ gap: 5 }}>
                    <select
                      className="atlas-select"
                      style={{ flex: 1 }}
                      value={meta.generalId ?? ''}
                      onChange={(e) =>
                        setTheaterMetaLocal(th.theaterId, {
                          generalId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    >
                      <option value="">Assign General…</option>
                      {generals.map((g) => (
                        <option key={g.leaderId} value={g.leaderId}>
                          {g.name} (MIL {g.military})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="row-between" style={{ fontSize: 9.5 }}>
                      <span className="muted">Supply Priority</span>
                      <span className="num">{Math.round(meta.supplyPriority * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.5}
                      step={0.1}
                      value={meta.supplyPriority}
                      className="atlas-slider"
                      onChange={(e) =>
                        setTheaterMetaLocal(th.theaterId, {
                          supplyPriority: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
