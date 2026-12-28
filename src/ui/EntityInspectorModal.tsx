import { memo, useEffect, useState, useSyncExternalStore } from 'react';
import { BUILDINGS, type BuildingPillar } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16, LAW_TO_VARN_AXIS } from '../data/laws.ts';
import {
  formatMonumentBuffBadges,
  getMonumentById,
  type HistoricalMonument,
  type MonumentArchetype,
} from '../data/monuments.ts';
import {
  getPersonalIdeology,
  IDEOLOGIES,
  INTEREST_GROUPS,
  PROFESSIONS,
} from '../data/politics.ts';
import {
  POP_NEED_BASKETS,
  PROFESSION_PROFILES,
  resolveCulturalSphere,
  stratumIndex,
} from '../data/popReference.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import type { BuildingOwnership } from '../types/sim.ts';
import type { VarnView } from '../types/simV9.ts';
import {
  closeEntityRef,
  flyToState,
  fmtCompact,
  fmtMoney,
  fmtPct,
  openDiplomacyWith,
  openEntityRef,
  openGoodDetail,
  popEntityRef,
  setActiveDrawer,
  setLens,
  setSelectedState,
  useStoreSlice,
  type EntityRef,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { resolveAtlasSkin, resolveFlagForm } from './skinResolver.ts';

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

function refLabel(ref: EntityRef, bookmark: '1667' | '1836'): string {
  switch (ref.kind) {
    case 'pop':
      return PROFESSIONS[ref.professionId]?.name ?? `Stratum ${ref.professionId}`;
    case 'ig':
      return INTEREST_GROUPS[ref.igId]?.name ?? `Faction ${ref.igId}`;
    case 'building':
      return BUILDINGS[ref.buildingId]?.name ?? `Building ${ref.buildingId}`;
    case 'law':
      return LAW_GROUPS_16[ref.categoryId]?.name ?? `Law ${ref.categoryId}`;
    case 'country':
      return getBookmarkCountries(bookmark)[ref.countryId]?.shortName ?? `Realm ${ref.countryId}`;
  }
}

const MONUMENT_ARCHETYPE_LABELS: Readonly<Record<MonumentArchetype, string>> = {
  0: 'Grand Dome Basilica',
  1: 'Royal Baroque Palace',
  2: 'Gothic Cathedral',
  3: 'Fortress Citadel & Keep',
  4: 'Classical & Collegiate Landmark',
};

interface ActiveMonumentDossier {
  monumentId: string;
  stateId: number | null;
}

let activeMonumentDossier: ActiveMonumentDossier | null = null;
const monumentListeners = new Set<() => void>();

function emitMonumentDossier() {
  for (const fn of monumentListeners) fn();
}

export function openMonumentDossier(monumentId: string, stateId: number | null = null) {
  closeEntityRef();
  activeMonumentDossier = { monumentId, stateId };
  emitMonumentDossier();
}

export function closeMonumentDossier() {
  if (activeMonumentDossier === null) return;
  activeMonumentDossier = null;
  emitMonumentDossier();
}

function useActiveMonumentDossier(): ActiveMonumentDossier | null {
  return useSyncExternalStore(
    (cb) => {
      monumentListeners.add(cb);
      return () => {
        monumentListeners.delete(cb);
      };
    },
    () => activeMonumentDossier,
    () => null,
  );
}

const MonumentDossierModal = memo(function MonumentDossierModal({
  monument,
  stateId,
}: {
  monument: HistoricalMonument;
  stateId: number | null;
}) {
  const graph = useStoreSlice((s) => s.graph);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const owners = useStoreSlice((s) => s.mapBuffers?.stateOwners ?? null);
  const countries = getBookmarkCountries(bookmark);

  const st = stateId !== null && graph ? graph.states[stateId] ?? null : null;
  const ownerId =
    st && owners && owners[st.id] !== undefined
      ? owners[st.id]
      : st
        ? countries.find((c) => c.key === st.initialCountryId)?.id ?? null
        : null;
  const owner = ownerId !== null ? countries[ownerId] ?? null : null;
  const badges = formatMonumentBuffBadges(monument.buffs);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeMonumentDossier();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const buffRows: Array<{ label: string; scope: string; val: string }> = [];
  const b = monument.buffs;
  if (b.prestigePct) buffRows.push({ label: 'National Prestige', scope: 'Realm', val: `+${b.prestigePct}%` });
  if (b.researchPct) buffRows.push({ label: 'Research & Innovation', scope: 'Realm', val: `+${b.researchPct}%` });
  if (b.authorityPct) buffRows.push({ label: 'Government Stability', scope: 'Realm', val: `+${b.authorityPct}%` });
  if (b.tradePct) buffRows.push({ label: 'Trade Capacity', scope: 'Realm', val: `+${b.tradePct}%` });
  if (b.militaryQualityPct) buffRows.push({ label: 'Military & Naval Quality', scope: 'Realm', val: `+${b.militaryQualityPct}%` });
  if (b.stateGdpPct) buffRows.push({ label: 'Provincial GDP Output', scope: 'Local State', val: `+${b.stateGdpPct}%` });
  if (b.literacyGain) buffRows.push({ label: 'Annual Literacy Gain', scope: 'Local State', val: `+${(b.literacyGain * 100).toFixed(0)} bp/yr` });
  if (b.defensePct) buffRows.push({ label: 'Fortification Defense', scope: 'Local State', val: `+${b.defensePct}%` });

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={closeMonumentDossier}>
      <div className="goods-modal-card entity-modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="row-between" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div className="modal-kicker">
                Historical Landmark · {MONUMENT_ARCHETYPE_LABELS[monument.archetype]} · {monument.eraBuilt}
              </div>
              <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: '#e5be63' }} aria-hidden="true">★</span>
                <span>{monument.name}</span>
              </h2>
            </div>
            <button
              type="button"
              className="drawer-close"
              onClick={closeMonumentDossier}
              aria-label="Close"
            >
              <svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>
        </div>

        <div className="modal-body col-gap-sm">
          <div className="card card-brass">
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, fontStyle: 'italic' }}>
              “{monument.lore}”
            </p>
            <div className="badge-row" style={{ marginTop: 8, gap: 5 }}>
              <span className="badge badge-brass">{st?.name ?? monument.cityHint}</span>
              {owner && (
                <button
                  type="button"
                  className="badge"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    closeMonumentDossier();
                    openEntityRef({ kind: 'country', countryId: owner.id });
                  }}
                >
                  Controlled by {owner.name} ›
                </button>
              )}
              <span className="badge num">
                {monument.lat.toFixed(2)}°N, {monument.lon >= 0 ? `${monument.lon.toFixed(2)}°E` : `${Math.abs(monument.lon).toFixed(2)}°W`}
              </span>
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span>Active Landmark Modifiers</span>
              <span className="badge badge-sage num">{badges.length} active</span>
            </div>
            <div className="col-gap-sm" style={{ gap: 4 }}>
              {buffRows.map((row) => (
                <div key={row.label} className="row-between" style={{ fontSize: 11.5 }}>
                  <span>
                    <strong>{row.label}</strong>{' '}
                    <span className="muted" style={{ fontSize: 10 }}>({row.scope})</span>
                  </span>
                  <span className="badge badge-sage num">{row.val}</span>
                </div>
              ))}
            </div>
          </div>

          {st && (
            <div className="row-between" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => {
                  closeMonumentDossier();
                  flyToState(st.id, 18);
                  setSelectedState(st.id);
                }}
              >
                Locate on Map ↗
              </button>
              <span className="muted" style={{ fontSize: 10.5 }}>
                Buffs transfer automatically if {st.name} changes hands.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export interface LeaderDossierPayload {
  leaderId: number;
  name: string;
  age: number;
  role: string;
  igId: number;
  partyName?: string;
  personalIdeologyId: number;
  traitName?: string;
  traitEffect?: string;
  admin?: number;
  econ?: number;
  diplo?: number;
  military?: number;
  supportsLaws?: readonly string[];
  opposesLaws?: readonly string[];
}

let activeLeaderDossier: LeaderDossierPayload | null = null;

export function openLeaderDossier(payload: LeaderDossierPayload) {
  closeEntityRef();
  activeMonumentDossier = null;
  activeLeaderDossier = payload;
  emitMonumentDossier();
}

export function closeLeaderDossier() {
  if (activeLeaderDossier === null) return;
  activeLeaderDossier = null;
  emitMonumentDossier();
}

function useActiveLeaderDossier(): LeaderDossierPayload | null {
  return useSyncExternalStore(
    (cb) => {
      monumentListeners.add(cb);
      return () => {
        monumentListeners.delete(cb);
      };
    },
    () => activeLeaderDossier,
    () => null,
  );
}

function findLawCategoryIdByName(lawName: string): number {
  const norm = lawName.trim().toLowerCase();
  for (const grp of LAW_GROUPS_16) {
    if (grp.name.toLowerCase().includes(norm)) return grp.id;
    for (const opt of grp.options) {
      if (opt.name.toLowerCase() === norm || opt.name.toLowerCase().includes(norm) || norm.includes(opt.name.toLowerCase())) {
        return grp.id;
      }
    }
  }
  if (/suffrage|voting|democracy|election/.test(norm)) return 1;
  if (/republic|monarchy|council|autocracy|parliament/.test(norm)) return 0;
  if (/school|education|university/.test(norm)) return 12;
  if (/church|religion|secular|theocra/.test(norm)) return 2;
  if (/trade|tariff|mercantil/.test(norm)) return 3;
  if (/tax/.test(norm)) return 4;
  if (/civil|service|bureaucr|hereditary|merit/.test(norm)) return 5;
  if (/labor|welfare|serf|homestead/.test(norm)) return 6;
  if (/army|militia|conscript|military/.test(norm)) return 10;
  if (/press|speech|censor/.test(norm)) return 9;
  if (/police/.test(norm)) return 11;
  return 0;
}

const LeaderDossierModal = memo(function LeaderDossierModal({
  leader,
}: {
  leader: LeaderDossierPayload;
}) {
  const ideo = getPersonalIdeology(leader.personalIdeologyId);
  const igDef = INTEREST_GROUPS[leader.igId];
  const supports = leader.supportsLaws && leader.supportsLaws.length > 0 ? leader.supportsLaws : ideo.supports;
  const opposes = leader.opposesLaws && leader.opposesLaws.length > 0 ? leader.opposesLaws : ideo.opposes;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeLeaderDossier();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={closeLeaderDossier}>
      <div className="goods-modal-card entity-modal-card" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="row-between" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div className="modal-kicker">
                Political Leader · {leader.partyName ?? igDef?.name ?? 'Faction'} · Age {leader.age}
              </div>
              <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{leader.name}</span>
                <span
                  className="badge"
                  style={{
                    background: ideo.color,
                    borderColor: ideo.color,
                    color: '#fffaf0',
                    fontSize: 10,
                  }}
                >
                  {ideo.icon} {ideo.name}
                </span>
              </h2>
            </div>
            <button type="button" className="drawer-close" onClick={closeLeaderDossier} aria-label="Close">
              <svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>
        </div>

        <div className="modal-body col-gap-sm">
          <div className="card card-brass">
            <div className="row-between" style={{ marginBottom: 4 }}>
              <strong style={{ fontSize: 12 }}>Personal Belief: {ideo.name}</strong>
              {igDef && (
                <button
                  type="button"
                  className="badge badge-brass"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    closeLeaderDossier();
                    openEntityRef({ kind: 'ig', igId: igDef.id });
                  }}
                >
                  {igDef.name} ›
                </button>
              )}
            </div>
            <div style={{ fontSize: 12, lineHeight: 1.35, marginBottom: 6 }}>
              {ideo.shortSummary}
            </div>
            <div className="badge-row" style={{ gap: 4 }}>
              {ideo.effects.map((eff) => (
                <span key={eff} className="badge" style={{ fontSize: 10 }}>
                  {eff}
                </span>
              ))}
              {leader.traitName && (
                <span className="badge badge-ochre" style={{ fontSize: 10 }}>
                  Trait: {leader.traitName}{leader.traitEffect ? ` (${leader.traitEffect})` : ''}
                </span>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span>Law Stances (Click any law to inspect)</span>
            </div>
            <div className="section-label">Pushes For (▲)</div>
            <div className="badge-row" style={{ marginBottom: 7, gap: 4 }}>
              {supports.map((lawName) => (
                <button
                  key={`sup-${lawName}`}
                  type="button"
                  className="badge badge-sage"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    const catId = findLawCategoryIdByName(lawName);
                    closeLeaderDossier();
                    openEntityRef({ kind: 'law', categoryId: catId });
                  }}
                >
                  ▲ {lawName} ›
                </button>
              ))}
            </div>
            <div className="section-label">Blocks / Opposes (▼)</div>
            <div className="badge-row" style={{ gap: 4 }}>
              {opposes.map((lawName) => (
                <button
                  key={`opp-${lawName}`}
                  type="button"
                  className="badge badge-terracotta"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    const catId = findLawCategoryIdByName(lawName);
                    closeLeaderDossier();
                    openEntityRef({ kind: 'law', categoryId: catId });
                  }}
                >
                  ▼ {lawName} ›
                </button>
              ))}
            </div>
          </div>

          {(leader.admin !== undefined || leader.econ !== undefined) && (
            <div className="card">
              <div className="card-title"><span>Leadership Skills</span></div>
              <div className="stat-grid-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                <div className="stat-box"><div className="stat-box-label">Admin</div><div className="stat-box-val">{leader.admin ?? 5}/10</div></div>
                <div className="stat-box"><div className="stat-box-label">Finance</div><div className="stat-box-val">{leader.econ ?? 5}/10</div></div>
                <div className="stat-box"><div className="stat-box-label">Diplo</div><div className="stat-box-val">{leader.diplo ?? 5}/10</div></div>
                <div className="stat-box"><div className="stat-box-label">Military</div><div className="stat-box-val">{leader.military ?? 5}/10</div></div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export const EntityInspectorModal = memo(function EntityInspectorModal() {
  const stack = useStoreSlice((s) => s.entityRefStack);
  const monumentDossier = useActiveMonumentDossier();
  const leaderDossier = useActiveLeaderDossier();

  if (stack.length === 0) {
    if (leaderDossier) {
      return <LeaderDossierModal leader={leaderDossier} />;
    }
    if (monumentDossier) {
      const m = getMonumentById(monumentDossier.monumentId);
      if (m) return <MonumentDossierModal monument={m} stateId={monumentDossier.stateId} />;
    }
    return null;
  }

  return <EntityInspectorModalInner stack={stack} />;
});

const EntityInspectorModalInner = memo(function EntityInspectorModalInner({
  stack,
}: {
  stack: readonly EntityRef[];
}) {
  const bookmark = useStoreSlice((s) => s.bookmark);
  const stateInspector = useStoreSlice((s) => s.stateInspector);
  const politics = useStoreSlice((s) => s.politicsView);
  const varn = useStoreSlice((s) => (s as unknown as { varnView?: VarnView | null }).varnView ?? null);
  const market = useStoreSlice((s) => s.marketView);
  const ledger = useStoreSlice((s) => s.ledgerView);
  const clockYear = useStoreSlice((s) => s.clock.year);
  const countrySnap = useStoreSlice((s) => s.snapshot?.country ?? null);
  const countriesCompact = useStoreSlice((s) => s.snapshot?.countriesCompact ?? []);
  const cabinet = useStoreSlice((s) => s.cabinet);
  const prefs = useStoreSlice((s) => s.prefs);
  const graph = useStoreSlice((s) => s.graph);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);

  const [popTab, setPopTab] = useState<'politics' | 'assets' | 'consume'>('politics');

  const current = stack.length > 0 ? stack[stack.length - 1] : null;

  useEffect(() => {
    setPopTab('politics');
  }, [current?.kind, current?.kind === 'pop' ? current.professionId : -1]);

  if (!current) return null;

  const countries = getBookmarkCountries(bookmark);
  const techLevel = countrySnap?.techLevel ?? 0;
  const activeLaws = politics?.laws ?? countrySnap?.laws ?? [];
  const marketByGood = new Map((market?.goods ?? []).map((g) => [g.goodId, g]));

  const renderPopView = (professionId: number, stateId?: number | null) => {
    const prof = PROFESSIONS[professionId];
    const profile = PROFESSION_PROFILES[professionId];
    if (!prof || !profile) return null;

    const matchingState =
      stateInspector && (stateId == null || stateInspector.stateId === stateId)
        ? stateInspector
        : stateInspector;
    const popRow = matchingState?.pops.find((p) => p.professionId === professionId) ?? null;
    const statePop = matchingState?.population ?? 0;
    const popSharePct = statePop > 0 && popRow ? (popRow.population / statePop) * 100 : 0;

    const ownerSeed = matchingState ? countries[matchingState.ownerId] : countries[playerCountryId];
    const stateNode = matchingState && graph ? graph.states[matchingState.stateId] : null;
    const culture = resolveCulturalSphere(
      ownerSeed?.key ?? countrySnap?.key ?? 'france',
      stateNode?.lat ?? 48,
      stateNode?.lon ?? 10,
    );

    // Backed Interest Groups & live political opinion
    const primaryIgDef = INTEREST_GROUPS[prof.primaryIg];
    const secondaryIgDef = INTEREST_GROUPS[prof.secondaryIg];
    const primaryIgLive = politics?.igs.find((g) => g.igId === prof.primaryIg) ?? null;
    const secondaryIgLive = politics?.igs.find((g) => g.igId === prof.secondaryIg) ?? null;
    const primaryWeight = 1 - prof.secondaryShare;
    const igApproval =
      (primaryIgLive?.approval ?? 0) * primaryWeight +
      (secondaryIgLive?.approval ?? 0) * prof.secondaryShare;
    const solScore = popRow ? (popRow.sol - 10) * 1.1 : 0;
    const opinionScore = Math.round(Math.max(-25, Math.min(25, igApproval + solScore * 0.45)));
    const opinionLabel =
      opinionScore >= 8
        ? 'Loyal'
        : opinionScore >= 2
          ? 'Content'
          : opinionScore <= -8
            ? 'Hostile'
            : opinionScore <= -2
              ? 'Dissatisfied'
              : 'Neutral';
    const opinionTone =
      opinionScore >= 4 ? 'pos' : opinionScore <= -4 ? 'neg' : 'muted';

    // Ideologies & preferred/opposed laws from backed IGs
    const ideologyIds = new Set<number>([
      ...(primaryIgDef?.defaultIdeologies ?? []),
      ...(secondaryIgDef?.defaultIdeologies ?? []).slice(0, 1),
    ]);
    const lawStances: Array<{
      catId: number;
      catName: string;
      enactedIdx: number;
      enactedName: string;
      preferredIdx: number;
      preferredName: string;
      opposedIdx: number;
      opposedName: string;
      status: 'aligned' | 'opposed' | 'wants_change';
    }> = [];
    for (let catId = 0; catId < 7; catId++) {
      const grp = LAW_GROUPS_16[catId];
      if (!grp) continue;
      let prefIdx = -1;
      let oppIdx = -1;
      for (const idId of ideologyIds) {
        const ide = IDEOLOGIES[idId];
        if (!ide) continue;
        if (prefIdx < 0 && ide.preferredLaws[catId] >= 0) prefIdx = ide.preferredLaws[catId];
        if (oppIdx < 0 && ide.opposedLaws[catId] >= 0) oppIdx = ide.opposedLaws[catId];
      }
      if (prefIdx < 0 && oppIdx < 0) continue;
      const enactedIdx = activeLaws[catId] ?? 0;
      const enactedName = grp.options[enactedIdx]?.name ?? `Option ${enactedIdx}`;
      const preferredName = prefIdx >= 0 ? (grp.options[prefIdx]?.name ?? '') : '';
      const opposedName = oppIdx >= 0 ? (grp.options[oppIdx]?.name ?? '') : '';
      const status: 'aligned' | 'opposed' | 'wants_change' =
        enactedIdx === prefIdx ? 'aligned' : enactedIdx === oppIdx ? 'opposed' : 'wants_change';
      lawStances.push({
        catId,
        catName: grp.name,
        enactedIdx,
        enactedName,
        preferredIdx: prefIdx,
        preferredName,
        opposedIdx: oppIdx,
        opposedName,
        status,
      });
    }

    // Owned buildings in current state (for Aristocrats / Capitalists / Merchants)
    const ownedHoldings: Array<{
      buildingId: number;
      name: string;
      level: number;
      sharePct: number;
      profitWeekly: number;
      estDividend: number;
    }> = [];
    const workplaceHoldings: Array<{
      buildingId: number;
      name: string;
      level: number;
      pmName: string;
      workersPerLevel: number;
      occupancy: number;
    }> = [];

    if (matchingState) {
      for (const slot of matchingState.buildings) {
        if (slot.level <= 0) continue;
        const bDef = BUILDINGS[slot.buildingId];
        if (!bDef) continue;
        const own = slot.ownership ?? defaultOwnershipForPillar(bDef.pillar);
        if (profile.ownershipKey !== 'none') {
          const share = own[profile.ownershipKey] ?? 0;
          if (share > 0.01) {
            ownedHoldings.push({
              buildingId: slot.buildingId,
              name: bDef.name,
              level: slot.level,
              sharePct: Math.round(share * 100),
              profitWeekly: slot.profitWeekly,
              estDividend: Math.max(0, slot.profitWeekly) * share,
            });
          }
        }
        const pm = bDef.pms[slot.activePm] ?? bDef.pms[0];
        const wf = pm.workforce.find((w) => w.professionId === professionId);
        if (wf && wf.workers > 0) {
          workplaceHoldings.push({
            buildingId: slot.buildingId,
            name: bDef.name,
            level: slot.level,
            pmName: pm.name,
            workersPerLevel: wf.workers,
            occupancy: slot.occupancy,
          });
        }
      }
    }
    ownedHoldings.sort((a, b) => b.estDividend - a.estDividend || b.sharePct - a.sharePct);

    // Fallback catalog buildings that employ this profession
    const catalogEmployers = BUILDINGS.filter((b) =>
      b.pms.some((pm) => pm.workforce.some((w) => w.professionId === professionId)),
    ).slice(0, 8);

    const sIdx = stratumIndex(prof.stratum);
    const totalWeeklyDiv = ownedHoldings.reduce((acc, h) => acc + h.estDividend, 0);

    return (
      <>
        <div className="modal-header">
          <div className="row-between">
            <div>
              <div className="modal-kicker">
                Population Stratum · {prof.stratum.toUpperCase()} STRATA
                {matchingState ? ` · ${matchingState.name}` : ''}
              </div>
              <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{prof.name}</span>
                <span className={`badge ${opinionScore >= 4 ? 'badge-sage' : opinionScore <= -4 ? 'badge-terracotta' : 'badge-brass'}`}>
                  {opinionLabel} ({opinionScore >= 0 ? '+' : ''}{opinionScore})
                </span>
              </h2>
            </div>
            <div className="row-center" style={{ gap: 6 }}>
              {stack.length > 1 && (
                <button type="button" className="btn btn-xs" onClick={popEntityRef}>
                  ← Back
                </button>
              )}
              <button type="button" className="drawer-close" onClick={closeEntityRef}>
                ×
              </button>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 11, margin: '4px 0 0', lineHeight: 1.38 }}>
            {profile.roleSummary}
          </p>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto' }}>
          {/* Compact Top Statistics Grid */}
          <div className="entity-stat-strip">
            <div className="stat-box">
              <div className="stat-box-label">Population</div>
              <div className="stat-box-val">
                {popRow ? fmtCompact(popRow.population) : '—'}
                {popRow && (
                  <span className="muted" style={{ fontSize: 10, marginLeft: 4 }}>
                    ({popSharePct.toFixed(1)}%)
                  </span>
                )}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Standard of Living</div>
              <div className="stat-box-val">{popRow ? popRow.sol.toFixed(1) : '—'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Weekly Wage</div>
              <div className="stat-box-val">
                £{popRow ? popRow.wage.toFixed(2) : prof.baseWage.toFixed(2)}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Literacy</div>
              <div className="stat-box-val">
                {popRow ? fmtPct(popRow.literacy) : fmtPct(prof.literacyDrift)}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Unrest / Opinion</div>
              <div className={`stat-box-val ${popRow && popRow.unrest > 0.25 ? 'neg' : opinionTone}`}>
                {popRow ? fmtPct(popRow.unrest) : '—'} · {opinionScore >= 0 ? '+' : ''}{opinionScore}
              </div>
            </div>
          </div>

          {/* 3 Organized Tabs — Zero Walls of Text */}
          <div className="subtabs" role="tablist">
            <button
              type="button"
              className={`subtab-btn ${popTab === 'politics' ? 'active' : ''}`}
              onClick={() => setPopTab('politics')}
            >
              Opinion &amp; Politics
            </button>
            <button
              type="button"
              className={`subtab-btn ${popTab === 'assets' ? 'active' : ''}`}
              onClick={() => setPopTab('assets')}
            >
              {profile.ownershipKey !== 'none'
                ? `Owned Assets (${ownedHoldings.length})`
                : `Workplaces (${workplaceHoldings.length})`}
            </button>
            <button
              type="button"
              className={`subtab-btn ${popTab === 'consume' ? 'active' : ''}`}
              onClick={() => setPopTab('consume')}
            >
              Consumption &amp; Culture
            </button>
          </div>

          {/* TAB 1: OPINION & POLITICAL PREFERENCE */}
          {popTab === 'politics' && (
            <div className="col-gap-sm">
              <div className="card">
                <div className="card-title" style={{ fontSize: 12.5 }}>
                  <span>Political Allegiance &amp; Interest Groups</span>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => {
                      closeEntityRef();
                      setActiveDrawer('politics');
                    }}
                  >
                    Open Politics Folio →
                  </button>
                </div>
                <div className="stat-grid">
                  {[
                    { def: primaryIgDef, live: primaryIgLive, share: Math.round(primaryWeight * 100), role: 'Primary Faction' },
                    { def: secondaryIgDef, live: secondaryIgLive, share: Math.round(prof.secondaryShare * 100), role: 'Secondary Faction' },
                  ].map(({ def, live, share, role }) => (
                    <button
                      key={def.id}
                      type="button"
                      className="entity-link-card"
                      onClick={() => openEntityRef({ kind: 'ig', igId: def.id })}
                    >
                      <div className="row-between" style={{ marginBottom: 3 }}>
                        <span className="row-center" style={{ gap: 6 }}>
                          <span className="ownership-dot" style={{ background: def.color, width: 9, height: 9 }} />
                          <strong>{def.name}</strong>
                        </span>
                        <span className="badge badge-brass">{share}% allegiance</span>
                      </div>
                      <div className="row-between muted" style={{ fontSize: 10.5 }}>
                        <span>{role}</span>
                        <span className="num">
                          {live
                            ? `Clout ${fmtPct(live.clout, 1)} · Opinion ${live.approval >= 0 ? '+' : ''}${live.approval.toFixed(0)} · ${live.inGovernment ? 'In Gov' : 'Opposition'}`
                            : 'Inspect faction →'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="card">
                <div className="card-title" style={{ fontSize: 12.5 }}>
                  <span>Constitutional Law Preferences</span>
                  <span className="muted" style={{ fontSize: 10 }}>Click any law to inspect</span>
                </div>
                <div className="col-gap-sm" style={{ gap: 4 }}>
                  {lawStances.map((ls) => (
                    <button
                      key={ls.catId}
                      type="button"
                      className="outliner-row"
                      style={{ padding: '4px 7px' }}
                      onClick={() => openEntityRef({ kind: 'law', categoryId: ls.catId })}
                    >
                      <span className="row-center" style={{ gap: 6 }}>
                        <strong style={{ fontSize: 11 }}>{ls.catName}</strong>
                        <span className="muted" style={{ fontSize: 10.5 }}>Now: {ls.enactedName}</span>
                      </span>
                      <span
                        className={`badge ${ls.status === 'aligned' ? 'badge-sage' : ls.status === 'opposed' ? 'badge-terracotta' : 'badge-ochre'}`}
                      >
                        {ls.status === 'aligned'
                          ? 'Endorses Current'
                          : ls.status === 'opposed'
                            ? `Opposes · Wants ${ls.preferredName}`
                            : `Prefers ${ls.preferredName}`}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="muted" style={{ fontSize: 10.5, marginTop: 6 }}>
                  {profile.policySensitivity}
                </div>
              </div>

              {varn && varn.topFlashpoints.length > 0 && (
                <div className="card">
                  <div className="card-title" style={{ fontSize: 12.5 }}>
                    <span>Live Chamber Flashpoints ({varn.regimeLabel})</span>
                  </div>
                  <div className="badge-row" style={{ gap: 5 }}>
                    {varn.topFlashpoints.slice(0, 4).map((fp) => (
                      <button
                        key={fp.axis}
                        type="button"
                        className="btn btn-xs"
                        onClick={() => openEntityRef({ kind: 'law', categoryId: fp.lawCategory })}
                      >
                        {fp.label} ({Math.round(fp.intensity * 100)}%) ›
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: THINGS THEY OWN & WORKPLACES */}
          {popTab === 'assets' && (
            <div className="col-gap-sm">
              {profile.ownershipKey !== 'none' && (
                <div className="card card-brass">
                  <div className="card-title" style={{ fontSize: 12.5 }}>
                    <span>
                      Things They Own{matchingState ? ` in ${matchingState.name}` : ''}
                    </span>
                    <span className="num pos" style={{ fontSize: 11 }}>
                      Est. Dividends +£{fmtMoney(totalWeeklyDiv)}/wk
                    </span>
                  </div>
                  {ownedHoldings.length > 0 ? (
                    <table className="atlas-table" style={{ fontSize: 10.5 }}>
                      <thead>
                        <tr>
                          <th>Asset / Building</th>
                          <th>Lvl</th>
                          <th>Equity Share</th>
                          <th>Est. Dividend</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ownedHoldings.map((h) => (
                          <tr
                            key={h.buildingId}
                            className="atlas-row-clickable"
                            onClick={() =>
                              openEntityRef({
                                kind: 'building',
                                buildingId: h.buildingId,
                                stateId: matchingState?.stateId ?? null,
                              })
                            }
                          >
                            <td>
                              <span className="atlas-ref-text">{h.name} ›</span>
                            </td>
                            <td className="num">{h.level}</td>
                            <td className="num">{h.sharePct}%</td>
                            <td className={`num ${h.estDividend > 0 ? 'pos' : 'muted'}`}>
                              +£{fmtMoney(h.estDividend)}/wk
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="muted" style={{ fontSize: 11 }}>
                      No owned buildings recorded in {matchingState?.name ?? 'this province'} yet.
                    </div>
                  )}
                </div>
              )}

              <div className="card">
                <div className="card-title" style={{ fontSize: 12.5 }}>
                  <span>
                    Income &amp; Active Workplaces{matchingState ? ` in ${matchingState.name}` : ''}
                  </span>
                </div>
                <div className="badge-row" style={{ marginBottom: 6 }}>
                  {profile.incomeSources.map((src) => (
                    <span key={src} className="badge">
                      {src}
                    </span>
                  ))}
                </div>
                {workplaceHoldings.length > 0 ? (
                  <div className="col-gap-sm" style={{ gap: 4 }}>
                    {workplaceHoldings.map((w) => (
                      <button
                        key={w.buildingId}
                        type="button"
                        className="outliner-row"
                        onClick={() =>
                          openEntityRef({
                            kind: 'building',
                            buildingId: w.buildingId,
                            stateId: matchingState?.stateId ?? null,
                          })
                        }
                      >
                        <span>
                          <strong className="atlas-ref-text">{w.name}</strong>{' '}
                          <span className="muted" style={{ fontSize: 10 }}>
                            Lv.{w.level} · {w.pmName}
                          </span>
                        </span>
                        <span className="num">
                          {fmtCompact(w.workersPerLevel * w.level)} slots ({Math.round(w.occupancy * 100)}% filled) ›
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="col-gap-sm" style={{ gap: 4 }}>
                    <div className="muted" style={{ fontSize: 10.5 }}>
                      Buildings that employ {prof.name}:
                    </div>
                    <div className="badge-row">
                      {catalogEmployers.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className="btn btn-xs"
                          onClick={() =>
                            openEntityRef({
                              kind: 'building',
                              buildingId: b.id,
                              stateId: matchingState?.stateId ?? null,
                            })
                          }
                        >
                          {b.name} ›
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: CONSUMPTION BASKETS & CULTURAL PREFERENCES */}
          {popTab === 'consume' && (
            <div className="col-gap-sm">
              <div className="card">
                <div className="card-title" style={{ fontSize: 12.5 }}>
                  <span>Household Consumption Baskets ({prof.stratum} stratum)</span>
                  <span className="muted" style={{ fontSize: 10 }}>Click any good for market ledger</span>
                </div>
                <div className="col-gap-sm" style={{ gap: 6 }}>
                  {POP_NEED_BASKETS.map((basket) => {
                    const sharePct = Math.round(basket.shares[sIdx] * 100);
                    const unlockedMembers = basket.members.filter(
                      (m) => (GOODS[m.goodId]?.unlockTech ?? 0) <= techLevel,
                    );
                    return (
                      <div key={basket.id} className="entity-basket-row">
                        <div className="row-between" style={{ fontSize: 11, marginBottom: 3 }}>
                          <strong>{basket.name}</strong>
                          <span className="num muted">{sharePct}% of household spend</span>
                        </div>
                        <div className="meter" style={{ height: 4, marginBottom: 5 }}>
                          <div
                            className="meter-fill"
                            style={{ width: `${Math.min(100, sharePct * 2)}%`, background: 'var(--brass)' }}
                          />
                        </div>
                        <div className="badge-row" style={{ gap: 4 }}>
                          {unlockedMembers.map((m) => {
                            const g = GOODS[m.goodId];
                            const liveG = marketByGood.get(m.goodId);
                            const price = liveG?.price ?? g.basePrice;
                            const deltaPct = g.basePrice > 0 ? Math.round(((price - g.basePrice) / g.basePrice) * 100) : 0;
                            const taxed = !!prefs.consumptionTaxes[m.goodId];
                            return (
                              <button
                                key={m.goodId}
                                type="button"
                                className="entity-good-chip"
                                onClick={() => openGoodDetail(m.goodId)}
                                title={`Open ${g.name} commodity ledger`}
                              >
                                <span
                                  className="ownership-dot"
                                  style={{ background: g.color, width: 7, height: 7 }}
                                />
                                <span>{g.name}</span>
                                <span
                                  className={`num ${deltaPct > 12 ? 'neg' : deltaPct < -12 ? 'pos' : 'muted'}`}
                                  style={{ fontSize: 9.5 }}
                                >
                                  £{price.toFixed(0)}
                                  {deltaPct !== 0 ? ` (${deltaPct > 0 ? '+' : ''}${deltaPct}%)` : ''}
                                </span>
                                {taxed && <span className="badge badge-terracotta" style={{ padding: '0 3px', fontSize: 8.5 }}>Taxed</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="card">
                <div className="card-title" style={{ fontSize: 12.5 }}>
                  <span>Cultural Preferences &amp; Social Mobility</span>
                  <span className="badge badge-cobalt">{culture.name}</span>
                </div>
                <div className="col-gap-sm" style={{ gap: 5, fontSize: 11 }}>
                  <div>
                    <strong className="muted">Heritage:</strong> {culture.heritage} — {culture.civicTradition}
                  </div>
                  <div>
                    <strong className="muted">Estate Ethos:</strong> {profile.culturalEthos}
                  </div>
                  <div className="row-center" style={{ flexWrap: 'wrap', gap: 4 }}>
                    <strong className="muted" style={{ fontSize: 10.5 }}>Cultural Tastes:</strong>
                    {Array.from(new Set([...profile.signatureGoods, ...culture.preferredGoods])).map((gid) => {
                      const g = GOODS[gid];
                      if (!g || g.unlockTech > techLevel) return null;
                      return (
                        <button
                          key={gid}
                          type="button"
                          className="entity-good-chip"
                          onClick={() => openGoodDetail(gid)}
                        >
                          <span className="ownership-dot" style={{ background: g.color, width: 7, height: 7 }} />
                          <span>{g.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    <div className="row-center" style={{ flexWrap: 'wrap', gap: 4 }}>
                      <span className="muted" style={{ fontSize: 10.5 }}>Promotes from:</span>
                      {profile.promotesFrom.length > 0 ? (
                        profile.promotesFrom.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            className="btn btn-xs"
                            onClick={() => openEntityRef({ kind: 'pop', professionId: pid, stateId: matchingState?.stateId ?? null })}
                          >
                            {PROFESSIONS[pid]?.name} ›
                          </button>
                        ))
                      ) : (
                        <span className="muted" style={{ fontSize: 10.5 }}>Entry stratum</span>
                      )}
                    </div>
                    <div className="row-center" style={{ flexWrap: 'wrap', gap: 4 }}>
                      <span className="muted" style={{ fontSize: 10.5 }}>Promotes to:</span>
                      {profile.promotesTo.length > 0 ? (
                        profile.promotesTo.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            className="btn btn-xs"
                            onClick={() => openEntityRef({ kind: 'pop', professionId: pid, stateId: matchingState?.stateId ?? null })}
                          >
                            {PROFESSIONS[pid]?.name} ›
                          </button>
                        ))
                      ) : (
                        <span className="muted" style={{ fontSize: 10.5 }}>Apex stratum</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </>
    );
  };

  const renderIgView = (igId: number) => {
    const def = INTEREST_GROUPS[igId];
    if (!def) return null;
    const live = politics?.igs.find((g) => g.igId === igId) ?? null;
    const leader = cabinet.find((l) => l.igId === igId && l.role === 'ig_leader') ?? null;
    const memberProfs = PROFESSIONS.filter((p) => p.primaryIg === igId || p.secondaryIg === igId);
    const approval = live?.approval ?? 0;

    return (
      <>
        <div className="modal-header">
          <div className="row-between">
            <div>
              <div className="modal-kicker">Political Interest Group</div>
              <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="ownership-dot" style={{ background: def.color, width: 12, height: 12 }} />
                <span>{def.name}</span>
                {live && (
                  <span className={`badge ${live.inGovernment ? 'badge-sage' : 'badge-ochre'}`}>
                    {live.inGovernment ? 'In Government' : live.marginalized ? 'Marginalized' : 'Opposition'}
                  </span>
                )}
              </h2>
            </div>
            <div className="row-center" style={{ gap: 6 }}>
              {stack.length > 1 && (
                <button type="button" className="btn btn-xs" onClick={popEntityRef}>
                  ← Back
                </button>
              )}
              <button type="button" className="drawer-close" onClick={closeEntityRef}>
                ×
              </button>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 11, margin: '4px 0 0' }}>{def.description}</p>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto' }}>
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label">Political Clout</div>
              <div className="stat-box-val">{live ? fmtPct(live.clout, 1) : '—'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Approval</div>
              <div className={`stat-box-val ${approval >= 5 ? 'pos' : approval <= -5 ? 'neg' : ''}`}>
                {live ? `${approval >= 0 ? '+' : ''}${approval.toFixed(0)}` : '—'}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Faction Leader</div>
              <div className="stat-box-val" style={{ fontSize: 12 }}>
                {leader ? leader.name : 'Provincial Spokesman'}
              </div>
            </div>
          </div>

          <div className="stat-grid">
            <div className="card">
              <div className="card-title" style={{ fontSize: 12 }}>
                <span>Loyal Trait (+5 Approval)</span>
                {approval >= 5 && <span className="badge badge-sage">Active</span>}
              </div>
              <strong style={{ fontSize: 11.5 }}>{def.traits.loyal.name}</strong>
              <div className="muted" style={{ fontSize: 10.5, marginTop: 2 }}>{def.traits.loyal.effect}</div>
            </div>
            <div className="card">
              <div className="card-title" style={{ fontSize: 12 }}>
                <span>Angry Trait (-5 Approval)</span>
                {approval <= -5 && <span className="badge badge-terracotta">Active</span>}
              </div>
              <strong style={{ fontSize: 11.5 }}>{def.traits.angry.name}</strong>
              <div className="muted" style={{ fontSize: 10.5, marginTop: 2 }}>{def.traits.angry.effect}</div>
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Member Population Strata</span>
              <span className="muted" style={{ fontSize: 10 }}>Click any stratum to inspect</span>
            </div>
            <div className="badge-row" style={{ gap: 5 }}>
              {memberProfs.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="btn btn-xs"
                  onClick={() => openEntityRef({ kind: 'pop', professionId: p.id, stateId: stateInspector?.stateId ?? null })}
                >
                  {p.name} ({p.primaryIg === igId ? `${Math.round((1 - p.secondaryShare) * 100)}%` : `${Math.round(p.secondaryShare * 100)}%`}) ›
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Ideologies &amp; Key Law Stances</span>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => {
                  closeEntityRef();
                  setActiveDrawer('politics');
                }}
              >
                Open Politics Folio →
              </button>
            </div>
            <div className="badge-row" style={{ marginBottom: 6 }}>
              {def.defaultIdeologies.map((idId) => (
                <span key={idId} className="badge badge-plum">
                  {IDEOLOGIES[idId]?.name}
                </span>
              ))}
            </div>
            <div className="col-gap-sm" style={{ gap: 4 }}>
              {LAW_GROUPS_16.slice(0, 7).map((grp) => {
                const ide = IDEOLOGIES[def.defaultIdeologies[0]];
                const prefIdx = ide?.preferredLaws[grp.id] ?? -1;
                if (prefIdx < 0) return null;
                const enactedIdx = activeLaws[grp.id] ?? 0;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    className="outliner-row"
                    onClick={() => openEntityRef({ kind: 'law', categoryId: grp.id })}
                  >
                    <span>
                      <strong>{grp.name}</strong> · Prefers {grp.options[prefIdx]?.name}
                    </span>
                    <span className={`badge ${enactedIdx === prefIdx ? 'badge-sage' : 'badge-ochre'}`}>
                      Now: {grp.options[enactedIdx]?.name} ›
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </>
    );
  };

  const renderBuildingView = (buildingId: number, stateId?: number | null) => {
    const b = BUILDINGS[buildingId];
    if (!b) return null;
    const slot =
      stateInspector && (stateId == null || stateInspector.stateId === stateId)
        ? stateInspector.buildings.find((s) => s.buildingId === buildingId) ?? null
        : null;
    const own = slot?.ownership ?? defaultOwnershipForPillar(b.pillar);
    const foreignOwner = own.foreignCountryId != null ? countries[own.foreignCountryId] : null;

    return (
      <>
        <div className="modal-header">
          <div className="row-between">
            <div>
              <div className="modal-kicker">
                Building Dossier · {b.pillar.toUpperCase()}
                {stateInspector ? ` · ${stateInspector.name}` : ''}
              </div>
              <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{b.name}</span>
                {slot && slot.level > 0 && (
                  <span className="badge badge-ochre">Level {slot.level}</span>
                )}
              </h2>
            </div>
            <div className="row-center" style={{ gap: 6 }}>
              {stack.length > 1 && (
                <button type="button" className="btn btn-xs" onClick={popEntityRef}>
                  ← Back
                </button>
              )}
              <button type="button" className="drawer-close" onClick={closeEntityRef}>
                ×
              </button>
            </div>
          </div>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto' }}>
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label">Construction Cost</div>
              <div className="stat-box-val">£{b.constructionCost}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Materials</div>
              <div className="stat-box-val" style={{ fontSize: 11 }}>
                {b.constructionWood > 0 && (
                  <button type="button" className="atlas-inline-link" onClick={() => openGoodDetail(1)}>
                    {b.constructionWood} Timber
                  </button>
                )}
                {b.constructionWood > 0 && b.constructionSteel > 0 ? ' · ' : ''}
                {b.constructionSteel > 0 && (
                  <button type="button" className="atlas-inline-link" onClick={() => openGoodDetail(7)}>
                    {b.constructionSteel} Steel
                  </button>
                )}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Weekly Profit</div>
              <div className={`stat-box-val ${slot && slot.profitWeekly >= 0 ? 'pos' : 'neg'}`}>
                {slot && slot.level > 0 ? `${slot.profitWeekly >= 0 ? '+' : ''}£${fmtMoney(slot.profitWeekly)}` : 'Not built'}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Ownership Structure (Click any owner to inspect)</span>
              <button
                type="button"
                className="btn btn-xs btn-sage"
                onClick={() => {
                  closeEntityRef();
                  setLens('build', b.id);
                }}
              >
                Open in Build Lens →
              </button>
            </div>
            <div className="badge-row" style={{ gap: 6 }}>
              {own.aristocracy > 0.01 && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => openEntityRef({ kind: 'pop', professionId: 0, stateId: stateInspector?.stateId ?? null })}
                >
                  <span className="ownership-dot own-seg-arist" /> Aristocrats {Math.round(own.aristocracy * 100)}% ›
                </button>
              )}
              {own.capitalists > 0.01 && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => openEntityRef({ kind: 'pop', professionId: 1, stateId: stateInspector?.stateId ?? null })}
                >
                  <span className="ownership-dot own-seg-capit" /> Capitalists {Math.round(own.capitalists * 100)}% ›
                </button>
              )}
              {own.merchants > 0.01 && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => openEntityRef({ kind: 'pop', professionId: 2, stateId: stateInspector?.stateId ?? null })}
                >
                  <span className="ownership-dot own-seg-merch" /> Merchants {Math.round(own.merchants * 100)}% ›
                </button>
              )}
              {own.state > 0.01 && (
                <span className="badge badge-cobalt">State Treasury {Math.round(own.state * 100)}%</span>
              )}
              {own.foreign > 0.01 && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() =>
                    own.foreignCountryId != null &&
                    openEntityRef({ kind: 'country', countryId: own.foreignCountryId })
                  }
                >
                  {foreignOwner?.shortName ?? 'Foreign'} {Math.round(own.foreign * 100)}% ›
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Production Methods, Goods &amp; Workforce</span>
            </div>
            <div className="col-gap-sm" style={{ gap: 6 }}>
              {b.pms.map((pm) => {
                const isActive = slot && slot.level > 0 && slot.activePm === pm.index;
                return (
                  <div
                    key={pm.key}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 3,
                      border: `1px solid ${isActive ? 'var(--brass)' : 'var(--parchment-line)'}`,
                      background: isActive ? 'rgba(197, 155, 78, 0.12)' : 'transparent',
                    }}
                  >
                    <div className="row-between" style={{ marginBottom: 4 }}>
                      <strong style={{ fontSize: 11.5 }}>
                        PM {pm.index + 1}: {pm.name}
                      </strong>
                      <span className="badge">
                        {isActive ? 'Active' : pm.techReq > techLevel ? `Requires Era ${pm.techReq}` : `Era ${pm.era}`}
                      </span>
                    </div>
                    <div className="badge-row" style={{ gap: 4, marginBottom: 4 }}>
                      {pm.inputs.map((inp) => (
                        <button
                          key={`in-${inp.goodId}`}
                          type="button"
                          className="entity-good-chip"
                          onClick={() => openGoodDetail(inp.goodId)}
                        >
                          <span className="neg">-{inp.amount}</span> {GOODS[inp.goodId]?.name}
                        </button>
                      ))}
                      {pm.outputs.map((out) => (
                        <button
                          key={`out-${out.goodId}`}
                          type="button"
                          className="entity-good-chip"
                          onClick={() => openGoodDetail(out.goodId)}
                        >
                          <span className="pos">+{out.amount}</span> {GOODS[out.goodId]?.name}
                        </button>
                      ))}
                    </div>
                    <div className="badge-row" style={{ gap: 4 }}>
                      <span className="muted" style={{ fontSize: 10 }}>Workforce:</span>
                      {pm.workforce.map((wf) => (
                        <button
                          key={wf.professionId}
                          type="button"
                          className="btn btn-xs"
                          onClick={() =>
                            openEntityRef({
                              kind: 'pop',
                              professionId: wf.professionId,
                              stateId: stateInspector?.stateId ?? null,
                            })
                          }
                        >
                          {PROFESSIONS[wf.professionId]?.name} ({fmtCompact(wf.workers)}) ›
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </>
    );
  };

  const renderLawView = (categoryId: number) => {
    const grp = LAW_GROUPS_16[categoryId];
    if (!grp) return null;
    const enactedIdx = activeLaws[categoryId] ?? 0;
    const varnAxis = LAW_TO_VARN_AXIS[categoryId];
    const fp = varn?.topFlashpoints.find((f) => f.axis === varnAxis || f.lawCategory === categoryId) ?? null;

    // Factions with an opinion on this law (categories 0..6)
    const igOpinions =
      categoryId < 7
        ? INTEREST_GROUPS.map((ig) => {
            const ide = IDEOLOGIES[ig.defaultIdeologies[0]];
            return {
              ig,
              prefIdx: ide?.preferredLaws[categoryId] ?? -1,
              oppIdx: ide?.opposedLaws[categoryId] ?? -1,
            };
          }).filter((x) => x.prefIdx >= 0 || x.oppIdx >= 0)
        : [];

    return (
      <>
        <div className="modal-header">
          <div className="row-between">
            <div>
              <div className="modal-kicker">Constitutional Law &amp; Issue Dossier · {grp.domain.toUpperCase()}</div>
              <h2 className="modal-title">{grp.name}</h2>
            </div>
            <div className="row-center" style={{ gap: 6 }}>
              {stack.length > 1 && (
                <button type="button" className="btn btn-xs" onClick={popEntityRef}>
                  ← Back
                </button>
              )}
              <button type="button" className="drawer-close" onClick={closeEntityRef}>
                ×
              </button>
            </div>
          </div>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto' }}>
          {fp && (
            <div className="card card-brass">
              <div className="card-title" style={{ fontSize: 12.5 }}>
                <span>Live Political Issue Pressure</span>
                <span className="badge badge-ochre">Intensity {Math.round(fp.intensity * 100)}%</span>
              </div>
              <div style={{ fontSize: 11 }}>{fp.causeText}</div>
            </div>
          )}

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Statute Options</span>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => {
                  closeEntityRef();
                  setActiveDrawer('politics');
                }}
              >
                Enact in Politics Folio →
              </button>
            </div>
            <div className="col-gap-sm" style={{ gap: 5 }}>
              {grp.options.map((opt) => {
                const isEnacted = opt.index === enactedIdx;
                return (
                  <div
                    key={opt.key}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 3,
                      border: `1px solid ${isEnacted ? 'var(--laurel)' : 'var(--parchment-line)'}`,
                      background: isEnacted ? 'rgba(31, 89, 55, 0.10)' : 'transparent',
                    }}
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: 11.5 }}>{opt.name}</strong>
                      {isEnacted && <span className="badge badge-sage">Enacted</span>}
                    </div>
                    <div className="muted" style={{ fontSize: 10.5, marginTop: 2 }}>{opt.summary}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {igOpinions.length > 0 && (
            <div className="card">
              <div className="card-title" style={{ fontSize: 12.5 }}>
                <span>Faction Stances (Click any faction)</span>
              </div>
              <div className="col-gap-sm" style={{ gap: 4 }}>
                {igOpinions.map(({ ig, prefIdx, oppIdx }) => (
                  <button
                    key={ig.id}
                    type="button"
                    className="outliner-row"
                    onClick={() => openEntityRef({ kind: 'ig', igId: ig.id })}
                  >
                    <span className="row-center" style={{ gap: 6 }}>
                      <span className="ownership-dot" style={{ background: ig.color, width: 8, height: 8 }} />
                      <strong>{ig.name}</strong>
                    </span>
                    <span className="muted" style={{ fontSize: 10.5 }}>
                      {prefIdx >= 0 ? `Prefers ${grp.options[prefIdx]?.name}` : ''}
                      {prefIdx >= 0 && oppIdx >= 0 ? ' · ' : ''}
                      {oppIdx >= 0 ? `Opposes ${grp.options[oppIdx]?.name}` : ''} ›
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </>
    );
  };

  const renderCountryView = (countryId: number) => {
    const seed = countries[countryId];
    const compact = countriesCompact.find((c) => c.countryId === countryId) ?? null;
    const ledgerRow = ledger?.countries.find((c) => c.countryId === countryId) ?? null;
    const isPlayer = countryId === playerCountryId;
    const culture = resolveCulturalSphere(seed?.key ?? 'france');
    const capitalState =
      graph?.states.find(
        (s) =>
          s.name.toLowerCase() === (seed?.capitalHubName ?? '').toLowerCase() ||
          s.initialCountryId === seed?.key,
      ) ?? null;
    const activeSkin = resolveAtlasSkin(
      clockYear,
      countrySnap?.techLevel ?? 0,
      activeLaws,
      false,
      0,
    );
    const flagForm = resolveFlagForm(activeSkin, clockYear, activeLaws);

    return (
      <>
        <div className="modal-header">
          <div className="row-between">
            <div className="row-center" style={{ gap: 10 }}>
              {seed && (
                <CountryFlag
                  countryId={countryId}
                  bookmark={bookmark}
                  skin={activeSkin}
                  flagForm={flagForm}
                  size="card"
                />
              )}
              <div>
                <div className="modal-kicker">
                  Sovereign Realm Dossier{isPlayer ? ' · YOUR REALM' : ''}
                </div>
                <h2 className="modal-title">{seed?.name ?? `Realm ${countryId}`}</h2>
              </div>
            </div>
            <div className="row-center" style={{ gap: 6 }}>
              {stack.length > 1 && (
                <button type="button" className="btn btn-xs" onClick={popEntityRef}>
                  ← Back
                </button>
              )}
              <button type="button" className="drawer-close" onClick={closeEntityRef}>
                ×
              </button>
            </div>
          </div>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto' }}>
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label">Population</div>
              <div className="stat-box-val">{compact ? fmtCompact(compact.population) : '—'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Annual GDP</div>
              <div className="stat-box-val">{compact ? `£${fmtCompact(compact.gdp)}` : '—'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">{ledgerRow ? 'Standard of Living' : 'Prestige'}</div>
              <div className="stat-box-val">
                {ledgerRow ? ledgerRow.sol.toFixed(1) : compact ? Math.round(compact.prestige) : '—'}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Cultural Sphere &amp; Governance</span>
              <span className="badge badge-cobalt">{culture.name}</span>
            </div>
            <div style={{ fontSize: 11, marginBottom: 6 }}>
              <div><strong>Heritage:</strong> {culture.heritage}</div>
              <div className="muted" style={{ marginTop: 2 }}>{culture.civicTradition}</div>
            </div>
            <div className="row-center" style={{ flexWrap: 'wrap', gap: 6 }}>
              {capitalState && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    closeEntityRef();
                    flyToState(capitalState.id);
                    setSelectedState(capitalState.id);
                  }}
                >
                  Inspect Capital: {capitalState.name} →
                </button>
              )}
              {!isPlayer && (
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => {
                    closeEntityRef();
                    openDiplomacyWith(countryId);
                  }}
                >
                  Open Diplomatic Chancery →
                </button>
              )}
              {isPlayer && (
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => {
                    closeEntityRef();
                    setActiveDrawer('politics');
                  }}
                >
                  Open Politics &amp; Cabinet →
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ fontSize: 12.5 }}>
              <span>Inspect Key Social Strata</span>
            </div>
            <div className="badge-row" style={{ gap: 5 }}>
              {PROFESSIONS.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="btn btn-xs"
                  onClick={() => openEntityRef({ kind: 'pop', professionId: p.id })}
                >
                  {p.name} ›
                </button>
              ))}
            </div>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={closeEntityRef}>
      <div className="goods-modal-card entity-modal-card" onClick={(e) => e.stopPropagation()}>
        {stack.length > 1 && (
          <div className="entity-breadcrumb">
            {stack.map((item, idx) => {
              const isLast = idx === stack.length - 1;
              return (
                <span key={`${item.kind}-${idx}`} className="row-center" style={{ gap: 4 }}>
                  {idx > 0 && <span className="muted">›</span>}
                  {isLast ? (
                    <strong>{refLabel(item, bookmark)}</strong>
                  ) : (
                    <button
                      type="button"
                      className="atlas-inline-link"
                      onClick={() => {
                        for (let k = stack.length - 1; k > idx; k--) popEntityRef();
                      }}
                    >
                      {refLabel(item, bookmark)}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}

        {current.kind === 'pop' && renderPopView(current.professionId, current.stateId)}
        {current.kind === 'ig' && renderIgView(current.igId)}
        {current.kind === 'building' && renderBuildingView(current.buildingId, current.stateId)}
        {current.kind === 'law' && renderLawView(current.categoryId)}
        {current.kind === 'country' && renderCountryView(current.countryId)}
      </div>
    </div>
  );
});
