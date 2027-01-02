import { memo, useState } from 'react';
import {
  LAW_DOMAINS,
  LAW_GROUPS_16,
  type LawDomainId,
} from '../data/laws.ts';
import {
  getPersonalIdeology,
  IDEOLOGIES,
  INSTITUTIONS,
  INTEREST_GROUPS,
  LAW_CATEGORIES,
  PROFESSIONS,
  type InstitutionStance,
} from '../data/politics.ts';
import { CommandOpcode } from '../types/commands.ts';
import type {
  ActivistMovementView,
  LeaderBeliefInfo,
  PartyPoliticsView,
  PoliticalStance,
} from '../types/sim.ts';
import type { VarnView } from '../types/simV9.ts';
import {
  fmtPct,
  fmtSignedMoney,
  openEntityRef,
  pushToast,
  sendCommand,
  setActivistStance,
  setGovernmentCoalition,
  setIgStance,
  setInstitutionLevel,
  setPartyStance,
  useStoreSlice,
} from '../store/gameStore.ts';
import {
  ActivistIcon,
  IgEmblem,
  LawCategoryIcon,
  LawDomainIcon,
  PersonalIdeologyIcon,
  ProfessionIcon,
  UiIcon,
  type UiIconName,
} from './icons/index.tsx';
import { AtlasButton, EmptyActionState, ThresholdBar } from './primitives/index.ts';
import { openLeaderDossier } from './EntityInspectorModal.tsx';
import { NestedTooltip, type TooltipContent, type TooltipRow } from './NestedTooltip.tsx';
import { GovMechanicsTab } from './GovMechanicsTab.tsx';
import { GOV_FAMILY_META } from '../data/govMechanics.ts';
import type { GovFamilyId } from '../types/worldLife.ts';

const CABINET_ROLES: readonly { code: number; key: string; label: string }[] = [
  { code: 0, key: 'ruler', label: 'Head of State' },
  { code: 1, key: 'chancellor', label: 'Chancellor' },
  { code: 2, key: 'treasurer', label: 'Finance Minister' },
  { code: 3, key: 'marshal', label: 'Chief General' },
  { code: 4, key: 'admiral', label: 'Grand Admiral' },
];

type SkillTone = 'adm' | 'fin' | 'trd' | 'mil';
type CenterTab = 'parties' | 'activists';
type RightTab = 'laws' | 'institutions' | 'regime';

interface EnactmentFactor {
  label: string;
  delta: number;
}

function EnactmentRing({ progress, chance }: { progress: number; chance: number }) {
  const r = 33;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progress));
  const dash = clamped * circ;
  const stage = Math.min(3, Math.floor(clamped * 3) + 1);

  return (
    <svg
      width={82}
      height={82}
      viewBox="0 0 82 82"
      className="pol-enact-ring"
      aria-label={`Enactment chance ${Math.round(chance * 100)}%, Stage ${stage} of 3`}
    >
      <circle cx={41} cy={41} r={r} fill="none" className="pol-enact-track" strokeWidth={7} />
      <circle
        cx={41}
        cy={41}
        r={r}
        fill="none"
        className="pol-enact-arc"
        strokeWidth={7}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 41 41)"
      />
      <text x={41} y={38} textAnchor="middle" className="pol-enact-pct">
        {Math.round(chance * 100)}%
      </text>
      <text x={41} y={53} textAnchor="middle" className="pol-enact-stage">
        STAGE {stage}/3
      </text>
    </svg>
  );
}

function SkillBar({ label, value, tone }: { label: string; value: number; tone: SkillTone }) {
  const pct = Math.max(0, Math.min(100, (value / 10) * 100));
  return (
    <div className="pol-skill-item">
      <div className="pol-skill-head">
        <span className="muted">{label}</span>
        <span className="num">{value}</span>
      </div>
      <div className="meter pd-meter-xs">
        <div className={`meter-fill pol-skill-fill-${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function stanceBadgeClass(stance: InstitutionStance): string {
  switch (stance) {
    case 'free':
      return 'badge-sage';
    case 'civic':
      return 'badge-cobalt';
    case 'structured':
      return 'badge-brass';
    case 'stern':
      return 'badge-ochre';
    case 'totalitarian':
      return 'badge-terracotta';
    default:
      return '';
  }
}

function institutionIconName(instId: number, stance: InstitutionStance): UiIconName {
  if (instId === 2 && (stance === 'stern' || stance === 'totalitarian')) return 'spy';
  if (instId === 4 && (stance === 'stern' || stance === 'totalitarian')) return 'control';
  if (instId === 0) return 'literacy';
  if (instId === 1) return 'loyalists';
  if (instId === 2) return 'legitimacy';
  if (instId === 3) return 'alliance';
  return 'cabinet';
}

function InstitutionTierBadge({ instId, stance }: { instId: number; stance: InstitutionStance }) {
  const stanceKey =
    stance === 'free' ||
    stance === 'civic' ||
    stance === 'structured' ||
    stance === 'stern' ||
    stance === 'totalitarian'
      ? stance
      : 'neutral';
  return (
    <span className={`inst-tier-badge inst-stance-${stanceKey}`} aria-hidden="true">
      <UiIcon name={institutionIconName(instId, stance)} size={28} />
    </span>
  );
}

const CHAMBER_PALETTE = ['#3b70a3', '#9d7738', '#599869', '#8a639d', '#c85a4a', '#3f8f96'];

function fmtWeeklyCost(cost: number | undefined): string {
  const v = Math.max(0, cost ?? 0);
  if (v >= 100) return `£${Math.round(v)}/w`;
  return `£${v.toFixed(0)}/w`;
}

function fmtFlatCost(cost: number | undefined): string {
  return `£${Math.round(Math.max(0, cost ?? 0))}`;
}

function maskToIgIds(mask: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < INTEREST_GROUPS.length; i++) {
    if ((mask & (1 << i)) !== 0) out.push(i);
  }
  return out;
}

function buildFallbackVarnView(
  countryId: number,
  laws: readonly number[],
  legitimacy: number,
  igs: readonly { igId: number; clout: number; approval: number; inGovernment: boolean }[],
): VarnView {
  const govLaw = laws[0] ?? 0;
  const regimeMode: VarnView['regimeMode'] =
    govLaw <= 1 ? 'court' : govLaw === 3 ? 'oligarchic' : govLaw === 2 ? 'constitutional' : 'mass';
  const regimeLabel =
    regimeMode === 'court'
      ? 'Royal Court'
      : regimeMode === 'oligarchic'
        ? 'Oligarchic Diet'
        : regimeMode === 'constitutional'
          ? 'Constitutional Chamber'
          : 'Mass Era Parliament';
  const regimeNouns =
    regimeMode === 'court'
      ? { chamber: 'Royal Court', bloc: 'Court Faction', assembly: 'Estates Council' }
      : regimeMode === 'oligarchic'
        ? { chamber: 'Oligarchic Diet', bloc: 'Patrician House', assembly: 'Grand Diet' }
        : regimeMode === 'constitutional'
          ? { chamber: 'Parliament', bloc: 'Parliamentary Bloc', assembly: 'Session' }
          : { chamber: 'National Assembly', bloc: 'Party', assembly: 'Congress' };

  const totalSeats = 120;
  const parties = igs
    .filter((ig) => ig.clout >= 0.04)
    .slice(0, 6)
    .map((ig, idx) => {
      const def = INTEREST_GROUPS[ig.igId];
      const seats = Math.max(4, Math.round(ig.clout * totalSeats));
      return {
        id: idx,
        name: def?.name ?? `Bloc ${idx + 1}`,
        pressName: def?.name ?? `Bloc ${idx + 1}`,
        slur: ig.inGovernment ? 'Courtmen' : 'Agitators',
        stateName: def?.name ?? `Bloc ${idx + 1}`,
        seats,
        inGov: ig.inGovernment,
        sizePct: ig.clout,
        nextCongressWeeks: 26 + idx * 8,
      };
    });
  const govSeats = parties.filter((p) => p.inGov).reduce((a, p) => a + p.seats, 0);
  const strain = Math.max(0, Math.min(1, (100 - legitimacy) / 100));

  return {
    countryId,
    tier: 'full',
    regimeMode,
    regimeLabel,
    regimeNouns,
    totalSeats,
    govSeats,
    govMinority: govSeats < totalSeats / 2,
    coalitionStrain: strain,
    polarization: 0.25,
    nextCongressWeeks: 34,
    parties,
    activeWings: [],
    topFlashpoints: [
      {
        axis: 8,
        lawCategory: 4,
        label: 'Taxation',
        intensity: 0.62,
        publicLean: -0.25,
        cabinetLean: 0.2,
        causeText: 'Crown tax burden & living costs press households toward tax reform.',
      },
      {
        axis: 5,
        lawCategory: 3,
        label: 'Trade Policy',
        intensity: 0.54,
        publicLean: 0.3,
        cabinetLean: -0.1,
        causeText: 'Port merchants and guild workshops clash over border customs duties.',
      },
      {
        axis: 0,
        lawCategory: 7,
        label: 'Land & Estates',
        intensity: 0.48,
        publicLean: -0.2,
        cabinetLean: 0.35,
        causeText: 'Estate rents and rural grain prices stir pressure for tenure reform.',
      },
      {
        axis: 11,
        lawCategory: 12,
        label: 'Education & Schools',
        intensity: 0.41,
        publicLean: 0.4,
        cabinetLean: 0.05,
        causeText: 'Growing workshops need literate clerks and broader schooling.',
      },
    ],
  };
}

function buildInstitutionTooltip(
  inst: (typeof INSTITUTIONS)[number],
  lvl: number,
  previewLvl?: number,
): TooltipContent {
  const cur = inst.tiers[lvl] ?? inst.tiers[0];
  const target = previewLvl !== undefined ? inst.tiers[previewLvl] : undefined;
  const rows: TooltipRow[] = [
    ...cur.effects.map((e) => ({
      label: target ? `Current (Lv.${lvl})` : 'Effect',
      value: e.label,
      tone: (e.warning ? 'neg' : e.positive ? 'pos' : 'muted') as TooltipRow['tone'],
    })),
    {
      label: 'Treasury Upkeep',
      value: `£${cur.weeklyUpkeep}/wk`,
      tone: 'muted',
    },
  ];
  if (target && target.level !== lvl) {
    const costDelta = target.weeklyUpkeep - cur.weeklyUpkeep;
    rows.push({
      label: `Next: Lv.${target.level} ${target.name}`,
      value: fmtSignedMoney(costDelta, '£', '/wk'),
      tone: costDelta > 0 ? 'warn' : 'pos',
    });
    for (const eff of target.effects) {
      rows.push({
        label: '→ Changes to',
        value: eff.label,
        tone: eff.warning ? 'neg' : eff.positive ? 'pos' : 'neutral',
      });
    }
  }
  return {
    title: target ? `${inst.name}: ${target.name}` : `${inst.name} · ${cur.name}`,
    value: `Lv.${target ? target.level : lvl}/5`,
    description: target ? target.summary : cur.summary,
    rows,
    termKeys: ['control'],
  };
}

export const PoliticsPanel = memo(function PoliticsPanel() {
  const politics = useStoreSlice((s) => s.politicsView);
  const cabinet = useStoreSlice((s) => s.cabinet);
  const pool = useStoreSlice((s) => s.leaderPool);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const treasury = useStoreSlice((s) => s.snapshot?.country.treasury ?? 0);
  const countryGdp = useStoreSlice((s) => s.snapshot?.country.gdp ?? 0);
  const instLevels = useStoreSlice((s) => s.prefs.institutions);
  const igDisplayName = (igId: number) =>
    igId === 1 && techLevel < 2
      ? 'Mercantile Guilds'
      : (INTEREST_GROUPS[igId]?.name ?? `IG ${igId}`);

  const [selectedIgId, setSelectedIgId] = useState<number | null>(null);
  const [confirmCancelLaw, setConfirmCancelLaw] = useState(false);
  const [voteNegotiateIgId, setVoteNegotiateIgId] = useState<number | null>(null);
  const [enactNegotiateIgId, setEnactNegotiateIgId] = useState<number | null>(null);
  const [centerTab, setCenterTab] = useState<CenterTab>('parties');
  const [rightTab, setRightTab] = useState<RightTab>('laws');
  const [lawDomain, setLawDomain] = useState<LawDomainId | 'all'>('power');
  const [highlightedLawId, setHighlightedLawId] = useState<number | null>(null);
  const liveVarn = useStoreSlice(
    (s) => (s as unknown as { varnView?: VarnView | null }).varnView ?? null,
  );
  const govMechanics = useStoreSlice((s) => s.govMechanics);
  const govLawForTab = useStoreSlice((s) => s.snapshot?.country.laws?.[0] ?? 0);
  const regimeFamilyId: GovFamilyId =
    govMechanics?.familyId ??
    (govLawForTab === 5
      ? 'sejm'
      : govLawForTab === 3 || govLawForTab === 4 || govLawForTab === 6
        ? 'republic'
        : govLawForTab === 7 || govLawForTab === 8
          ? 'ideological'
          : 'monarchy');
  const regimeTabLabel =
    regimeFamilyId === 'monarchy'
      ? 'Regime & Court'
      : (GOV_FAMILY_META[regimeFamilyId]?.label ?? 'Regime & Court');

  if (!politics) {
    return <div className="empty-state">Waiting for Council Chamber snapshot…</div>;
  }

  const polExt = politics as typeof politics & {
    allowsParties?: boolean;
    institutions?: number[];
    enactmentBreakdown?: EnactmentFactor[];
  };

  const toPct100 = (v: number) => Math.round(Math.abs(v) <= 1.001 ? v * 100 : v);
  const legPct = Math.max(0, Math.min(100, toPct100(politics.legitimacy)));
  const legToneCls =
    legPct >= 70 ? 'tone-pos' : legPct >= 45 ? 'tone-warn' : 'tone-neg';

  const legBreakdown = politics.legitimacyBreakdown ?? [];
  const legActionHint =
    legBreakdown.find((f) => f.delta < -0.02)?.hint ??
    legBreakdown.find((f) => f.label.toLowerCase().includes('clout') && f.delta < 0.25)?.hint ??
    (legPct < 65
      ? 'Choose a higher-legitimacy coalition below or lower taxes in Economy.'
      : 'Strong mandate — laws debate quickly and unrest stays low.');

  // Strictly deduplicated Top-3 Recommended Government Coalitions
  const recommendedGovs = (() => {
    const raw = politics.recommendedGovernments ?? [];
    const seenMasks = new Set<number>();
    const out: Array<NonNullable<typeof politics.recommendedGovernments>[number] & { uniqueIgIds: number[] }> = [];
    for (const rec of raw) {
      if (seenMasks.has(rec.coalitionMask)) continue;
      const uniqueIgIds = Array.from(new Set(rec.igIds)).filter((id) => id >= 0 && id < INTEREST_GROUPS.length);
      if (uniqueIgIds.length === 0) continue;
      seenMasks.add(rec.coalitionMask);
      out.push({ ...rec, uniqueIgIds });
      if (out.length >= 3) break;
    }
    return out;
  })();

  const allLeaders = [...cabinet, ...pool];

  const openBeliefLeader = (
    info: LeaderBeliefInfo,
    igId: number,
    partyName?: string,
  ) => {
    const match = allLeaders.find((l) => l.leaderId === info.leaderId);
    openLeaderDossier({
      leaderId: info.leaderId,
      name: info.name,
      age: info.age,
      role: match?.role ?? 'ig_leader',
      igId,
      partyName,
      personalIdeologyId: info.personalIdeologyId,
      traitName: info.traitName,
      traitEffect: info.traitEffect,
      admin: match?.admin,
      econ: match?.econ,
      diplo: match?.diplo,
      military: match?.military,
      supportsLaws: info.supportsLaws,
      opposesLaws: info.opposesLaws,
    });
  };

  const openActivistLeader = (m: ActivistMovementView) => {
    const pIdeo = getPersonalIdeology(m.personalIdeologyId);
    const backingIds = maskToIgIds(m.backingIgMask);
    const targetLaw = LAW_GROUPS_16[m.targetLawCategory]?.options[m.targetLawOption]?.name;
    openLeaderDossier({
      leaderId: 9000 + m.id,
      name: m.leaderName,
      age: m.leaderAge,
      role: 'ig_leader',
      igId: backingIds[0] ?? 3,
      partyName: m.name,
      personalIdeologyId: m.personalIdeologyId,
      supportsLaws: targetLaw ? [targetLaw, ...pIdeo.supports] : [...pIdeo.supports],
      opposesLaws: [...pIdeo.opposes],
    });
  };

  const activeEnact = politics.activeEnactment;
  const activeCat = activeEnact ? LAW_GROUPS_16[activeEnact.category] ?? LAW_CATEGORIES[activeEnact.category] : null;
  const activeLaw = activeCat && activeEnact ? activeCat.options[activeEnact.targetLaw] : null;
  const varn: VarnView =
    liveVarn && liveVarn.countryId === playerCountryId
      ? liveVarn
      : buildFallbackVarnView(playerCountryId, politics.laws, legPct, politics.igs);

  const earlyCouncilCost = politics.earlyCouncilCost ?? 62.5;
  const sponsorPressCost = politics.sponsorPressCost ?? 39.0;
  const enforceDisciplineCost = politics.enforceDisciplineCost ?? 80.0;
  const totalStanceCost = politics.totalPoliticalStanceCost ?? 0;

  const activists: readonly ActivistMovementView[] = politics.activists ?? [];
  const hasHighRadicalism = activists.some((m) => m.radicalism >= 0.4);
  const maxRadicalismPct = activists.reduce((mx, m) => Math.max(mx, Math.round(m.radicalism * 100)), 0);

  // Electoral-Law Party Gating: Parties exist ONLY when Voting/Selection law allows them (not Autocracy 0 or Sortition 5)
  const votingLawIdx = politics.laws[1] ?? 0;
  const varnExt = varn as VarnView & { allowsParties?: boolean; courtLabel?: string };
  const allowsParties =
    polExt.allowsParties ??
    varnExt.allowsParties ??
    (votingLawIdx !== 0 && votingLawIdx !== 5);
  const votingLawName = LAW_GROUPS_16[1]?.options[votingLawIdx]?.name ?? 'No Voting';
  const courtDisplayTitle = !allowsParties
    ? (varnExt.courtLabel ?? (votingLawIdx === 5 ? 'Serene Council' : 'Crown Council'))
    : varn.regimeNouns.chamber;

  const visibleLawGroups =
    lawDomain === 'all'
      ? LAW_GROUPS_16
      : LAW_GROUPS_16.filter((g) => g.domain === lawDomain);

  const jumpToLaw = (lawCatId: number) => {
    const grp = LAW_GROUPS_16[lawCatId];
    setRightTab('laws');
    if (grp) {
      setLawDomain(grp.domain);
      setHighlightedLawId(lawCatId);
      window.setTimeout(() => {
        document.getElementById(`law-group-${lawCatId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
    }
  };

  const pSuccess = activeEnact ? Math.max(0.05, Math.min(0.85, activeEnact.chance)) : 0;
  const pAdvance = activeEnact ? Math.max(0.05, (1 - pSuccess) * 0.45) : 0;
  const pDebate = activeEnact ? Math.max(0.05, (1 - pSuccess) * 0.32) : 0;
  const pStall = activeEnact ? Math.max(0, 1 - pSuccess - pAdvance - pDebate) : 0;
  const enactmentBreakdown: EnactmentFactor[] = polExt.enactmentBreakdown ?? [];

  const sortedIgsByClout = [...politics.igs].sort((a, b) => b.clout - a.clout);
  const govIgs = sortedIgsByClout.filter((ig) => ig.inGovernment);
  const oppIgs = sortedIgsByClout.filter((ig) => !ig.inGovernment);
  const govClout = govIgs.reduce((acc, ig) => acc + ig.clout, 0);
  const oppClout = Math.max(0, 1 - govClout);

  // Sync Crown Council seat balance directly to live IG clout when !allowsParties
  const effectiveGovSeats = allowsParties
    ? varn.govSeats
    : Math.round(govClout * varn.totalSeats);
  const effectiveMinority = effectiveGovSeats < Math.floor(varn.totalSeats / 2) + 1;
  const courtSeatSegments = allowsParties
    ? varn.parties.map((p, idx) => ({
        key: `p-${p.id}`,
        name: p.name,
        seats: p.seats,
        inGov: p.inGov,
        color: CHAMBER_PALETTE[idx % CHAMBER_PALETTE.length],
      }))
    : sortedIgsByClout
        .filter((ig) => ig.clout >= 0.03)
        .map((ig) => ({
          key: `ig-${ig.igId}`,
          name: igDisplayName(ig.igId),
          seats: Math.max(2, Math.round(ig.clout * varn.totalSeats)),
          inGov: ig.inGovernment,
          color: INTEREST_GROUPS[ig.igId]?.color ?? '#9d7738',
        }));

  // Partition Interest Groups inside their framed Party boxes using `party.memberIgMask`
  const partyBlocks = (() => {
    const parties: readonly PartyPoliticsView[] = politics.parties ?? [];
    const assignedIds = new Set<number>();
    const blocks = parties.map((party) => {
      const mask =
        party.memberIgMask && party.memberIgMask > 0
          ? party.memberIgMask
          : 1 << party.dominantIgId;
      const members = sortedIgsByClout.filter((ig) => (mask & (1 << ig.igId)) !== 0);
      for (const m of members) assignedIds.add(m.igId);
      const combinedClout =
        members.length > 0
          ? members.reduce((sum, ig) => sum + ig.clout, 0)
          : party.sizePct;
      const bolsterCost = members.reduce((s, ig) => s + (ig.bolsterCostPreview ?? 12), 0);
      const suppressCost = members.reduce((s, ig) => s + (ig.suppressCostPreview ?? 14), 0);
      return { party, members, combinedClout, bolsterCost, suppressCost };
    });
    const independentIgs = sortedIgsByClout.filter((ig) => !assignedIds.has(ig.igId));
    return { blocks, independentIgs };
  })();

  const selectedIg =
    selectedIgId !== null
      ? politics.igs.find((g) => g.igId === selectedIgId) ?? null
      : null;
  const selectedIgDef = selectedIg ? INTEREST_GROUPS[selectedIg.igId] : null;
  const selectedIdeo = selectedIg ? IDEOLOGIES[selectedIg.ideologyId] : null;

  const selectedLeader = selectedIg
    ? allLeaders.find((l) => l.leaderId === selectedIg.leaderId) ??
      cabinet.find((l) => l.igId === selectedIg.igId) ??
      pool.find((l) => l.igId === selectedIg.igId) ??
      null
    : null;

  const constituentProfs = selectedIg
    ? PROFESSIONS.filter(
        (p) => p.primaryIg === selectedIg.igId || p.secondaryIg === selectedIg.igId,
      )
    : [];

  /** Computes pre-click IG supporters, opposers & vote risk for any law option across all 16 categories. */
  const getLawOptionStances = (catId: number, optIdx: number, optName: string) => {
    const curOpt = politics.laws[catId] ?? 0;
    const supporters: number[] = [];
    const opposers: number[] = [];
    let forW = 0;
    let againstW = 0;
    let abstainW = 0;
    let govBlocker = false;
    for (const ig of sortedIgsByClout) {
      const ideo = IDEOLOGIES[ig.ideologyId];
      const ldr = ig.leader;
      const pIdeo = ldr ? getPersonalIdeology(ldr.personalIdeologyId) : null;
      const leaderSupports = ldr?.supportsLaws?.length ? ldr.supportsLaws : (pIdeo?.supports ?? []);
      const leaderOpposes = ldr?.opposesLaws?.length ? ldr.opposesLaws : (pIdeo?.opposes ?? []);

      const pref = ideo?.preferredLaws[catId] ?? -1;
      const opp = ideo?.opposedLaws[catId] ?? -1;
      const stanceOf = (lv: number) =>
        pref === lv ? 1 : opp === lv ? -1 : pref >= 0 && Math.abs(pref - lv) === 1 ? 0.35 : opp >= 0 && Math.abs(opp - lv) === 1 ? -0.3 : 0;
      const wantsByLeader = leaderSupports.includes(optName);
      const hatesByLeader = leaderOpposes.includes(optName);
      const wantsByIg = pref === optIdx;
      const hatesByIg = opp === optIdx;

      if (wantsByIg || wantsByLeader) {
        supporters.push(ig.igId);
      } else if (hatesByIg || hatesByLeader) {
        opposers.push(ig.igId);
      }
      if (!ig.marginalized) {
        const w = ig.clout * (ig.inGovernment ? 1.35 : 0.85);
        const targetS = wantsByLeader ? 0.9 : hatesByLeader ? -0.9 : stanceOf(optIdx);
        const delta = targetS - stanceOf(curOpt);
        if (delta > 0.14) forW += w;
        else if (delta < -0.14) {
          againstW += w;
          if (ig.inGovernment && ig.clout >= 0.14 && delta <= -0.75) govBlocker = true;
        } else abstainW += w;
      }
    }
    const tot = Math.max(0.001, forW + againstW + abstainW);
    const fs = forW / tot;
    const as = againstW / tot;
    const votingLaw = politics.laws[1] ?? 0;
    const govLaw = politics.laws[0] ?? 0;
    const isConst = [0, 1, 8, 10, 11].includes(catId) || (catId === 2 && optIdx === 7);
    let riskLabel: 'Smooth' | 'Contested' | 'Veto Risk' | 'Referendum' = 'Smooth';
    if (isConst && votingLaw >= 2 && as >= 0.28 && Math.abs(fs - as) < 0.24) riskLabel = 'Referendum';
    else if (as > fs + 0.06 || govBlocker || (govLaw === 5 && as >= 0.18)) riskLabel = 'Veto Risk';
    else if (as >= 0.22) riskLabel = 'Contested';
    return { supporters, opposers, riskLabel };
  };

  const toggleIgStance = (igId: number, current: PoliticalStance | undefined, target: -1 | 1) => {
    const next: PoliticalStance = current === target ? 0 : target;
    setIgStance(igId, next);
    const label = igDisplayName(igId);
    pushToast(
      next === 1
        ? `Bolstering ${label}`
        : next === -1
          ? `Suppressing ${label}`
          : `Ended stance on ${label}`,
    );
  };

  const togglePartyStance = (party: PartyPoliticsView, target: -1 | 1) => {
    const next: PoliticalStance = party.stance === target ? 0 : target;
    setPartyStance(party.partyId, next);
    pushToast(
      next === 1
        ? `Bolstering ${party.name}`
        : next === -1
          ? `Suppressing ${party.name}`
          : `Ended stance on ${party.name}`,
    );
  };

  const toggleActivistStance = (m: ActivistMovementView, target: -1 | 1) => {
    const next: PoliticalStance = m.stance === target ? 0 : target;
    setActivistStance(m.id, next);
    pushToast(
      next === 1
        ? `Bolstering ${m.name}`
        : next === -1
          ? `Suppressing ${m.name}`
          : `Ended stance on ${m.name}`,
    );
  };

  const renderIgTile = (ig: (typeof politics.igs)[number]) => {
    const def = INTEREST_GROUPS[ig.igId];
    const displayName = igDisplayName(ig.igId);
    const apprCls =
      ig.approval >= 5 ? 'badge-sage' : ig.approval <= -5 ? 'badge-terracotta' : 'badge-ochre';
    const ldr = ig.leader;
    const pIdeo = ldr ? getPersonalIdeology(ldr.personalIdeologyId) : null;
    const backs = ldr?.supportsLaws?.[0] ?? pIdeo?.supports[0] ?? null;
    const opposes = ldr?.opposesLaws?.[0] ?? pIdeo?.opposes[0] ?? null;
    const igStance = ig.stance ?? 0;
    const bolsterPreview = ig.bolsterCostPreview ?? 12;
    const suppressPreview = ig.suppressCostPreview ?? 14;

    return (
      <div
        key={ig.igId}
        role="button"
        tabIndex={0}
        className={`ig-tile ${ig.inGovernment ? 'in-gov' : ''} ${ig.marginalized ? 'marginalized' : ''}`}
        onClick={() => setSelectedIgId(ig.igId)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedIgId(ig.igId);
          }
        }}
        title={`Inspect ${displayName} — view leader, ideology stances, traits & coalition controls`}
      >
        <div className="ig-tile-top">
          <span className="pol-ig-crest-frame">
            <IgEmblem igId={ig.igId} size={38} />
          </span>
          <div className="ig-tile-meta">
            <div className="ig-tile-name">{displayName}</div>
            <div className="ig-tile-nums">
              <span className="num ig-tile-clout">{fmtPct(ig.clout)}</span>
              <span className={`badge num pd-badge-sm ${apprCls}`}>
                {ig.approval >= 0 ? '+' : ''}
                {ig.approval.toFixed(0)}
              </span>
              {ig.inGovernment && (
                <span className="badge badge-sage pd-badge-xs">Gov</span>
              )}
              {igStance === 1 && (
                <span className="badge badge-sage pd-badge-xs">Bolstered</span>
              )}
              {igStance === -1 && (
                <span className="badge badge-terracotta pd-badge-xs">Suppressed</span>
              )}
            </div>
          </div>
        </div>
        <div className="ig-tile-bar">
          <div
            className="ig-tile-bar-fill"
            style={{
              width: `${Math.min(100, Math.max(4, ig.clout * 100))}%`,
              background: def?.color ?? '#9d7738',
            }}
          />
        </div>
        {ldr && pIdeo && (
          <div className="ig-leader-row">
            <button
              type="button"
              className="ig-leader-link"
              onClick={(e) => {
                e.stopPropagation();
                openBeliefLeader(ldr, ig.igId);
              }}
              title={`${ldr.name} (${ldr.age}) · ${pIdeo.name}: ${pIdeo.shortSummary}`}
            >
              {ldr.name} ({ldr.age})
            </button>
            <button
              type="button"
              className="ideo-pill ideo-pill-btn"
              style={{ background: pIdeo.color }}
              onClick={(e) => {
                e.stopPropagation();
                openBeliefLeader(ldr, ig.igId);
              }}
              title={`Inspect ${ldr.name}'s ${pIdeo.name} beliefs & law stances`}
            >
              <PersonalIdeologyIcon ideologyId={pIdeo.id} size={20} />
              <span>{pIdeo.name}</span>
            </button>
          </div>
        )}
        {(backs || opposes) && (
          <div className="badge-row pd-row-tight">
            {backs && (
              <span className="badge badge-sage pd-badge-xs">
                <UiIcon name="arrow-up" size={12} />
                <span>{backs}</span>
              </span>
            )}
            {opposes && (
              <span className="badge badge-terracotta pd-badge-xs">
                <UiIcon name="arrow-down" size={12} />
                <span>{opposes}</span>
              </span>
            )}
          </div>
        )}

        {/* IG-Level Bolster / Suppress Toggle Bar */}
        <div className="pol-stance-bar" onClick={(e) => e.stopPropagation()}>
          <NestedTooltip
            content={{
              title: igStance === 1 ? `Stop Bolstering ${displayName}` : `Bolster ${displayName}`,
              value: fmtWeeklyCost(bolsterPreview),
              category: 'politics',
              description:
                'Channels weekly state patronage to grow this estate’s political clout and approval.',
              rows: [
                { label: 'Clout Momentum', value: '+22%', tone: 'pos' },
                { label: 'Approval Target', value: '+1.5', tone: 'pos' },
                { label: 'Treasury Cost', value: `−${fmtWeeklyCost(bolsterPreview)}`, tone: 'warn' },
              ],
            }}
          >
            <button
              type="button"
              className={`pol-stance-btn pol-stance-btn-bolster ${igStance === 1 ? 'active' : ''}`}
              aria-pressed={igStance === 1}
              onClick={(e) => {
                e.stopPropagation();
                toggleIgStance(ig.igId, igStance, 1);
              }}
            >
              <UiIcon name="arrow-up" size={16} />
              <span>Bolster {fmtWeeklyCost(bolsterPreview)}</span>
            </button>
          </NestedTooltip>
          <NestedTooltip
            content={{
              title: igStance === -1 ? `Stop Suppressing ${displayName}` : `Suppress ${displayName}`,
              value: fmtWeeklyCost(suppressPreview),
              category: 'politics',
              description:
                'Deploys policing and censorship to shrink this estate’s clout at the risk of unrest.',
              rows: [
                { label: 'Clout Momentum', value: '−24%', tone: 'neg' },
                { label: 'Approval & Unrest', value: '−2.5 Appr · +Unrest', tone: 'neg' },
                { label: 'Treasury Cost', value: `−${fmtWeeklyCost(suppressPreview)}`, tone: 'warn' },
              ],
            }}
          >
            <button
              type="button"
              className={`pol-stance-btn pol-stance-btn-suppress ${igStance === -1 ? 'active' : ''}`}
              aria-pressed={igStance === -1}
              onClick={(e) => {
                e.stopPropagation();
                toggleIgStance(ig.igId, igStance, -1);
              }}
            >
              <UiIcon name="arrow-down" size={16} />
              <span>Suppress {fmtWeeklyCost(suppressPreview)}</span>
            </button>
          </NestedTooltip>
        </div>
      </div>
    );
  };

  return (
    <div className="folio-grid-3 pol-folio-grid">
      {/* COL 1: Government & Royal Court (OR Layer 2 Dedicated IG Dossier) */}
      <div className="folio-col">
        {selectedIg && selectedIgDef ? (
          <>
            {/* Layer 2 Top Bar: Back + 8-Emblem Quick-Switcher */}
            <div className="ig-dossier-nav">
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setSelectedIgId(null)}
              >
                ← Back to Court
              </button>
              <div className="ig-switcher-strip" role="tablist" aria-label="Switch interest group">
                {INTEREST_GROUPS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`ig-switcher-btn ${selectedIg.igId === g.id ? 'active' : ''}`}
                    onClick={() => setSelectedIgId(g.id)}
                    title={g.name}
                  >
                    <IgEmblem igId={g.id} size={28} />
                  </button>
                ))}
              </div>
            </div>

            {/* Sovereign IG Header Card */}
            <div className="card card-brass">
              <div className="pd-row-lg pd-mb-2">
                <span className="pol-ig-crest-frame">
                  <IgEmblem igId={selectedIg.igId} size={54} />
                </span>
                <div className="u-flex-1 u-min-w-0">
                  <div className="pd-between-tight">
                    <strong className="pd-title-lg">{selectedIgDef.name}</strong>
                    <span
                      className={`badge num ${
                        selectedIg.approval >= 5
                          ? 'badge-sage'
                          : selectedIg.approval <= -5
                            ? 'badge-terracotta'
                            : 'badge-ochre'
                      }`}
                    >
                      {selectedIg.approval >= 0 ? '+' : ''}
                      {selectedIg.approval.toFixed(0)} Appr.
                    </span>
                  </div>
                  <div className="badge-row pd-mt-1">
                    <span
                      className={`badge ${
                        selectedIg.inGovernment
                          ? 'badge-sage'
                          : selectedIg.marginalized
                            ? 'badge-terracotta'
                            : ''
                      }`}
                    >
                      {selectedIg.inGovernment
                        ? 'In Government'
                        : selectedIg.marginalized
                          ? 'Marginalized'
                          : 'In Opposition'}
                    </span>
                    <span className="badge badge-brass num">Clout {fmtPct(selectedIg.clout)}</span>
                    {selectedIdeo && <span className="badge badge-plum">{selectedIdeo.name}</span>}
                  </div>
                </div>
              </div>

              <div className="muted pd-muted-md pd-mb-3">
                {selectedIgDef.description}
              </div>

              <button
                type="button"
                className={`btn u-full-w pd-mb-2 ${selectedIg.inGovernment ? 'btn-danger' : 'btn-sage'}`}
                onClick={() =>
                  sendCommand({
                    op: CommandOpcode.SetIgGovernment,
                    countryId: playerCountryId,
                    igId: selectedIg.igId,
                    inGovernment: !selectedIg.inGovernment,
                  })
                }
              >
                {selectedIg.inGovernment
                  ? `Remove ${selectedIgDef.name} from Government`
                  : `Invite ${selectedIgDef.name} into Government`}
              </button>

              <div className="pol-stance-bar">
                <button
                  type="button"
                  className={`pol-stance-btn pol-stance-btn-bolster ${(selectedIg.stance ?? 0) === 1 ? 'active' : ''}`}
                  onClick={() => toggleIgStance(selectedIg.igId, selectedIg.stance, 1)}
                >
                  <UiIcon name="arrow-up" size={17} />
                  <span>
                    {(selectedIg.stance ?? 0) === 1 ? 'Bolstering' : 'Bolster'}{' '}
                    {fmtWeeklyCost(selectedIg.bolsterCostPreview ?? 12)}
                  </span>
                </button>
                <button
                  type="button"
                  className={`pol-stance-btn pol-stance-btn-suppress ${(selectedIg.stance ?? 0) === -1 ? 'active' : ''}`}
                  onClick={() => toggleIgStance(selectedIg.igId, selectedIg.stance, -1)}
                >
                  <UiIcon name="arrow-down" size={17} />
                  <span>
                    {(selectedIg.stance ?? 0) === -1 ? 'Suppressing' : 'Suppress'}{' '}
                    {fmtWeeklyCost(selectedIg.suppressCostPreview ?? 14)}
                  </span>
                </button>
              </div>
            </div>

            {/* IG Leader Card */}
            <div className="card">
              <div className="card-title">
                <span className="pd-row">
                  <span className="pd-icon-badge">
                    <UiIcon name="cabinet" size={22} tone="brass" />
                  </span>
                  <span>Faction Leader</span>
                </span>
                {(selectedIg.leader || selectedLeader) && (
                  <span className="badge num pd-badge-md">
                    Age {selectedIg.leader?.age ?? selectedLeader?.age}
                  </span>
                )}
              </div>
              {selectedIg.leader ? (() => {
                const ldr = selectedIg.leader;
                const pIdeo = getPersonalIdeology(ldr.personalIdeologyId);
                return (
                  <div className="col-gap-sm">
                    <div className="pd-between">
                      <div className="u-min-w-0">
                        <button
                          type="button"
                          className="atlas-inline-link pd-title-display"
                          onClick={() => openBeliefLeader(ldr, selectedIg.igId)}
                        >
                          <span>{ldr.name}</span>
                          <UiIcon name="chevron-right" size={14} />
                        </button>
                        <div className="muted pd-muted-sm">
                          {pIdeo.shortSummary}
                        </div>
                      </div>
                      <span className="ideo-pill ig-leader-pill-lg" style={{ background: pIdeo.color }}>
                        <PersonalIdeologyIcon ideologyId={pIdeo.id} size={22} />
                        <span>{pIdeo.name}</span>
                      </span>
                    </div>
                    <div className="badge-row pd-row-tight">
                      {(ldr.supportsLaws.length > 0 ? ldr.supportsLaws : pIdeo.supports).slice(0, 3).map((s) => (
                        <span key={s} className="badge badge-sage pd-badge-sm">
                          <UiIcon name="arrow-up" size={11} />
                          <span>{s}</span>
                        </span>
                      ))}
                      {(ldr.opposesLaws.length > 0 ? ldr.opposesLaws : pIdeo.opposes).slice(0, 2).map((o) => (
                        <span key={o} className="badge badge-terracotta pd-badge-sm">
                          <UiIcon name="arrow-down" size={11} />
                          <span>{o}</span>
                        </span>
                      ))}
                    </div>
                    {selectedLeader && (
                      <div className="pol-skill-row">
                        <SkillBar label="ADM" value={selectedLeader.admin} tone="adm" />
                        <SkillBar label="FIN" value={selectedLeader.econ} tone="fin" />
                        <SkillBar label="TRD" value={selectedLeader.diplo} tone="trd" />
                        <SkillBar label="MIL" value={selectedLeader.military} tone="mil" />
                      </div>
                    )}
                  </div>
                );
              })() : selectedLeader ? (
                <div className="col-gap-sm">
                  <div className="pd-between">
                    <div>
                      <strong className="pd-title-display">{selectedLeader.name}</strong>
                      <div className="muted pd-muted-sm">
                        {selectedLeader.role.replace('_', ' ')} ·{' '}
                        {IDEOLOGIES[selectedLeader.ideologyId]?.name ?? 'Moderate'}
                      </div>
                    </div>
                  </div>
                  <div className="pol-skill-row">
                    <SkillBar label="ADM" value={selectedLeader.admin} tone="adm" />
                    <SkillBar label="FIN" value={selectedLeader.econ} tone="fin" />
                    <SkillBar label="TRD" value={selectedLeader.diplo} tone="trd" />
                    <SkillBar label="MIL" value={selectedLeader.military} tone="mil" />
                  </div>
                </div>
              ) : (
                <div className="muted pd-muted-md">
                  Parliamentary Spokesperson · Guided by {selectedIdeo?.name ?? 'faction'} orthodoxy.
                </div>
              )}
            </div>

            {/* Ideology & Law Stances */}
            {selectedIdeo && (
              <div className="card">
                <div className="card-title">
                  <span>{selectedIdeo.name}</span>
                </div>
                <div className="section-label pd-row-tight">
                  <UiIcon name="arrow-up" size={12} tone="pos" />
                  <span>Endorses</span>
                </div>
                <div className="badge-row pd-mb-2">
                  {LAW_CATEGORIES.map((cat) => {
                    const idx = selectedIdeo.preferredLaws[cat.id];
                    const opt = idx >= 0 ? cat.options[idx] : null;
                    if (!opt) return null;
                    return (
                      <button
                        key={`pref-${cat.id}`}
                        type="button"
                        className="badge badge-sage u-clickable"
                        onClick={() => openEntityRef({ kind: 'law', categoryId: cat.id })}
                        title={`Inspect ${cat.name} statute`}
                      >
                        <UiIcon name="arrow-up" size={11} />
                        <span>{opt.name}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="section-label pd-row-tight">
                  <UiIcon name="arrow-down" size={12} tone="neg" />
                  <span>Opposes</span>
                </div>
                <div className="badge-row">
                  {LAW_CATEGORIES.map((cat) => {
                    const idx = selectedIdeo.opposedLaws[cat.id];
                    const opt = idx >= 0 ? cat.options[idx] : null;
                    if (!opt) return null;
                    return (
                      <button
                        key={`opp-${cat.id}`}
                        type="button"
                        className="badge badge-terracotta u-clickable"
                        onClick={() => openEntityRef({ kind: 'law', categoryId: cat.id })}
                        title={`Inspect ${cat.name} statute`}
                      >
                        <UiIcon name="arrow-down" size={11} />
                        <span>{opt.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Approval Traits */}
            <div className="card">
              <div className="card-title">
                <span>Approval Traits</span>
              </div>
              <div className="col-gap-sm">
                <div
                  className={`ig-trait-card ${selectedIg.approval >= 5 ? 'trait-active-loyal' : 'trait-inactive'}`}
                >
                  <div className="pd-between-tight">
                    <strong>{selectedIgDef.traits.loyal.name}</strong>
                    <span className="badge badge-sage pd-badge-sm">
                      {selectedIg.approval >= 5 ? 'ACTIVE (+5)' : 'Needs +5'}
                    </span>
                  </div>
                  <div className="muted pd-muted-sm">
                    {selectedIgDef.traits.loyal.effect}
                  </div>
                </div>
                <div
                  className={`ig-trait-card ${selectedIg.approval <= -5 ? 'trait-active-angry' : 'trait-inactive'}`}
                >
                  <div className="pd-between-tight">
                    <strong>{selectedIgDef.traits.angry.name}</strong>
                    <span className="badge badge-terracotta pd-badge-sm">
                      {selectedIg.approval <= -5 ? 'ACTIVE (-5)' : 'Triggers ≤ -5'}
                    </span>
                  </div>
                  <div className="muted pd-muted-sm">
                    {selectedIgDef.traits.angry.effect}
                  </div>
                </div>
              </div>
            </div>

            {/* Constituent Professions */}
            <div className="card">
              <div className="card-title">
                <span>Constituent Professions</span>
                <span className="muted pd-muted-sm">Click any stratum</span>
              </div>
              <div className="badge-row">
                {constituentProfs.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`badge u-clickable pol-prof-chip ${p.primaryIg === selectedIg.igId ? 'badge-brass' : ''}`}
                    onClick={() => openEntityRef({ kind: 'pop', professionId: p.id })}
                    title={`Inspect ${p.name} statistics, assets, consumption & opinion`}
                  >
                    <ProfessionIcon professionId={p.id} size={30} />
                    <span>{p.name}</span>
                    {p.primaryIg === selectedIg.igId && <UiIcon name="star" size={15} />}
                    <UiIcon name="chevron-right" size={14} />
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* 1. Government Legitimacy Breakdown */}
            <div className="card">
              <div className="pol-leg-head">
                <span className="card-title">
                  <span className="pd-icon-badge">
                    <UiIcon name="legitimacy" size={22} tone="brass" />
                  </span>
                  <span>Government Legitimacy</span>
                </span>
                <span className={`num pol-leg-val ${legToneCls}`}>
                  {legPct}%
                </span>
              </div>
              <ThresholdBar
                value={legPct}
                thresholds={[25, 50, 75]}
                ariaLabel="Government Legitimacy"
                className="pd-mb-2"
              />
              {legBreakdown.length > 0 ? (
                <div className="badge-row pd-row-tight pd-mb-1">
                  {legBreakdown.map((f) => {
                    const pct = toPct100(f.delta);
                    const cls = pct > 0 ? 'badge-sage' : pct < 0 ? 'badge-terracotta' : '';
                    return (
                      <span key={f.label} className={`badge num pd-badge-sm ${cls}`} title={f.hint}>
                        {f.label} {pct >= 0 ? '+' : ''}
                        {pct}%
                      </span>
                    );
                  })}
                  {totalStanceCost > 0.1 && (
                    <span className="badge badge-ochre num pd-badge-sm">
                      Stances −{fmtWeeklyCost(totalStanceCost)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="pd-between-tight pd-muted-sm pd-mb-1">
                  <span className="badge badge-sage num">Gov {fmtPct(govClout)}</span>
                  <span className="badge num">Opp {fmtPct(oppClout)}</span>
                </div>
              )}
              <div className="muted pd-muted-sm">
                {legActionHint}
              </div>
            </div>

            {/* 2. One-Click "Choose Government" — Top 3 Recommended Coalitions */}
            {recommendedGovs.length > 0 && (
              <div className="card card-brass">
                <div className="card-title">
                  <span className="pd-row">
                    <span className="pd-icon-badge">
                      <UiIcon name="cabinet" size={22} tone="brass" />
                    </span>
                    <span>Choose Government (Top 3)</span>
                  </span>
                  <span className="badge badge-brass num">{recommendedGovs.length}</span>
                </div>
                <div className="coalition-rec-list">
                  {recommendedGovs.map((rec) => {
                    const predPct = toPct100(rec.legitimacy);
                    const deltaPct = toPct100(rec.deltaLegitimacy);
                    const predTone = predPct >= 65 ? 'tone-pos' : predPct >= 45 ? 'tone-warn' : 'tone-neg';
                    return (
                      <div
                        key={rec.coalitionMask}
                        className={`coalition-rec-card ${rec.isCurrent ? 'is-current' : ''}`}
                      >
                        <div className="pd-between">
                          <div className="pd-row">
                            <span className="coalition-crest-strip" aria-label="Coalition interest groups">
                              {rec.uniqueIgIds.map((igId) => (
                                <IgEmblem key={igId} igId={igId} size={28} title={igDisplayName(igId)} />
                              ))}
                            </span>
                            <strong className={`num coalition-pred-val ${predTone}`}>
                              {predPct}%
                            </strong>
                            {!rec.isCurrent && deltaPct !== 0 && (
                              <span className={`badge num pd-badge-sm ${deltaPct > 0 ? 'badge-sage' : 'badge-terracotta'}`}>
                                {deltaPct > 0 ? '+' : ''}
                                {deltaPct}%
                              </span>
                            )}
                          </div>
                          {rec.isCurrent ? (
                            <span className="badge badge-sage pd-badge-md">
                              <UiIcon name="check" size={15} />
                              <span>Current</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-xs btn-primary"
                              onClick={() => setGovernmentCoalition(rec.coalitionMask)}
                            >
                              Form Government
                            </button>
                          )}
                        </div>
                        <div className="badge-row pd-row-tight">
                          {rec.uniqueIgIds.map((igId) => {
                            const liveIg = politics.igs.find((g) => g.igId === igId);
                            const pIdeo = liveIg?.leader ? getPersonalIdeology(liveIg.leader.personalIdeologyId) : null;
                            return (
                              <span key={igId} className="badge coalition-ig-badge">
                                <IgEmblem igId={igId} size={22} />
                                <span>{igDisplayName(igId)}</span>
                                {pIdeo && (
                                  <>
                                    <PersonalIdeologyIcon ideologyId={pIdeo.id} size={18} />
                                    <span>{pIdeo.name}</span>
                                  </>
                                )}
                              </span>
                            );
                          })}
                        </div>
                        <div className="muted pd-muted-xs">
                          {rec.summary} · Clout {toPct100(rec.cloutPct)}%
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Self-Explanatory Royal Court / Crown Council Card */}
            <div className="card card-brass">
              <div className="pd-between pd-mb-1">
                <strong className="pd-row pd-title-display">
                  <span className="pd-icon-badge">
                    <UiIcon name="prestige" size={20} tone="brass" />
                  </span>
                  <span>{courtDisplayTitle}</span>
                </strong>
                <NestedTooltip
                  content={{
                    title: `${courtDisplayTitle} Standing`,
                    value: `${effectiveGovSeats}/${varn.totalSeats} (${effectiveMinority ? 'Minority' : 'Majority'})`,
                    category: 'politics',
                    description: allowsParties
                      ? 'Seats reflect the clout of every political party. Holding at least 61 of 120 seats (Majority) speeds up constitutional law enactment and stabilizes Legitimacy.'
                      : 'Reflects the combined clout of estates seated in your Crown Council. Backing from 61+ of 120 council weight speeds up decrees and stabilizes Legitimacy.',
                    rows: [
                      { label: 'Majority Threshold', value: `${Math.floor(varn.totalSeats / 2) + 1}+ weight`, tone: 'pos' },
                      {
                        label: 'Current Standing',
                        value: effectiveMinority ? 'Minority (slower laws)' : 'Majority (faster laws)',
                        tone: effectiveMinority ? 'neg' : 'pos',
                      },
                    ],
                  }}
                >
                  <span className={`badge num pd-badge-md u-help ${effectiveMinority ? 'badge-terracotta' : 'badge-sage'}`}>
                    {effectiveGovSeats}/{varn.totalSeats} {effectiveMinority ? 'Minority' : 'Majority'}
                  </span>
                </NestedTooltip>
              </div>

              <div className="pol-court-explainer">
                {allowsParties ? (
                  <>
                    Shows which parties hold seats in your {courtDisplayTitle}. Holding{' '}
                    <strong>{Math.floor(varn.totalSeats / 2) + 1}+/{varn.totalSeats}</strong> speeds up laws &amp; raises Legitimacy.
                  </>
                ) : (
                  <>
                    Estates advise the realm under <strong>{votingLawName}</strong> without electoral parties. Holding{' '}
                    <strong>{Math.floor(varn.totalSeats / 2) + 1}+/{varn.totalSeats}</strong> estate clout speeds up laws &amp; raises Legitimacy.
                  </>
                )}
              </div>

              <div className="varn-chamber-bar" role="img" aria-label={`${courtDisplayTitle} balance`}>
                {courtSeatSegments.map((seg) => (
                  <div
                    key={seg.key}
                    className={`varn-seat-seg ${seg.inGov ? 'in-gov' : 'in-opp'}`}
                    style={{
                      width: `${Math.max(4, (seg.seats / Math.max(1, varn.totalSeats)) * 100)}%`,
                      background: seg.color,
                    }}
                    title={`${seg.name} (${seg.inGov ? 'Government' : 'Opposition'}): ${seg.seats}/${varn.totalSeats}`}
                  />
                ))}
              </div>

              <div className="pd-between pd-muted-sm pd-mt-2 pd-mb-2">
                <NestedTooltip
                  content={{
                    title: 'Coalition Strain',
                    value: `${Math.round(varn.coalitionStrain * 100)}%`,
                    category: 'politics',
                    description:
                      'Measures ideological friction inside your ruling coalition. High strain slows reforms and sparks rebellious splinter wings.',
                  }}
                >
                  <span className="muted nt-term u-help">
                    Coalition Strain:{' '}
                    <strong className={`num ${varn.coalitionStrain > 0.6 ? 'neg' : varn.coalitionStrain > 0.35 ? 'warn-txt' : 'pos'}`}>
                      {Math.round(varn.coalitionStrain * 100)}%
                    </strong>
                  </span>
                </NestedTooltip>
                {allowsParties ? (
                  <NestedTooltip
                    content={{
                      title: `Next ${varn.regimeNouns.assembly}`,
                      value: `${varn.nextCongressWeeks} weeks`,
                      category: 'politics',
                      description:
                        'Scheduled session when all 120 seats are recalculated from live Interest Group clout and party standing.',
                    }}
                  >
                    <span className="muted num nt-term u-help">
                      Next {varn.regimeNouns.assembly}: {varn.nextCongressWeeks}w
                    </span>
                  </NestedTooltip>
                ) : (
                  <NestedTooltip
                    content={{
                      title: votingLawIdx === 5 ? 'Lot-Drawn Council' : 'Crown Council',
                      value: 'No Elections',
                      category: 'politics',
                      description: `Under ${votingLawName}, electoral parties and scheduled elections are inactive. Pass a Voting Franchise law to open party politics.`,
                    }}
                  >
                    <span className="badge pd-badge-xs u-help">
                      <UiIcon name="lock" size={11} />
                      <span>{votingLawIdx === 5 ? 'Sortition · No Parties' : 'Crown Estates · No Elections'}</span>
                    </span>
                  </NestedTooltip>
                )}
              </div>

              <div className={`pol-court-actions ${allowsParties ? '' : 'pol-court-actions-single'}`}>
                {allowsParties && (
                  <NestedTooltip
                    content={{
                      title: `Call Early ${varn.regimeNouns.assembly}`,
                      value: fmtFlatCost(earlyCouncilCost),
                      category: 'politics',
                      description:
                        'Convenes the assembly immediately to recalculate all 120 seats from current Interest Group clout.',
                      rows: [
                        { label: 'Treasury Cost', value: `−${fmtFlatCost(earlyCouncilCost)}`, tone: 'warn' },
                        { label: 'Effect', value: `Recalculates ${varn.totalSeats} seats now`, tone: 'pos' },
                      ],
                    }}
                  >
                    <button
                      type="button"
                      className="pol-court-btn u-full-w"
                      onClick={() => {
                        sendCommand({
                          op: 41 as CommandOpcode,
                          countryId: playerCountryId,
                          partyId: varn.parties[0]?.id ?? 0,
                        } as unknown as Parameters<typeof sendCommand>[0]);
                        pushToast(`Called early ${varn.regimeNouns.assembly} (−${fmtFlatCost(earlyCouncilCost)})`);
                      }}
                    >
                      <span className="pol-court-btn-top">
                        <span className="pd-row-tight">
                          <UiIcon name="cabinet" size={16} tone="brass" />
                          <span>Call Early {varn.regimeNouns.assembly}</span>
                        </span>
                        <span className="badge badge-ochre num pd-badge-xs">{fmtFlatCost(earlyCouncilCost)}</span>
                      </span>
                      <span className="pol-court-btn-sub">Recalculates {varn.totalSeats} seats now</span>
                    </button>
                  </NestedTooltip>
                )}

                <NestedTooltip
                  content={{
                    title: 'Sponsor Press',
                    value: fmtFlatCost(sponsorPressCost),
                    category: 'politics',
                    description:
                      'Funds broadsheets and royal pamphlets on the top national flashpoint to rally support for the ruling coalition.',
                    rows: [
                      { label: 'Treasury Cost', value: `−${fmtFlatCost(sponsorPressCost)}`, tone: 'warn' },
                      { label: 'Effect', value: 'Boosts ruling coalition clout', tone: 'pos' },
                    ],
                  }}
                >
                  <button
                    type="button"
                    className="pol-court-btn pol-court-btn-primary u-full-w"
                    onClick={() => {
                      const topAxis = varn.topFlashpoints[0]?.axis ?? 8;
                      sendCommand({
                        op: 40 as CommandOpcode,
                        countryId: playerCountryId,
                        axis: topAxis,
                        pole: 1,
                      } as unknown as Parameters<typeof sendCommand>[0]);
                      pushToast(`Sponsored press & pamphlets (−${fmtFlatCost(sponsorPressCost)})`);
                    }}
                  >
                    <span className="pol-court-btn-top">
                      <span className="pd-row-tight">
                        <UiIcon name="decree" size={16} tone="brass" />
                        <span>Sponsor Press</span>
                      </span>
                      <span className="badge badge-brass num pd-badge-xs">{fmtFlatCost(sponsorPressCost)}</span>
                    </span>
                    <span className="pol-court-btn-sub">Boosts ruling coalition clout</span>
                  </button>
                </NestedTooltip>
              </div>

              {/* Compact Jump Bar to Political Activists */}
              <button
                type="button"
                className="pol-activist-jump-bar"
                onClick={() => setCenterTab('activists')}
              >
                <span className="pd-row">
                  <UiIcon name="radicals" size={18} tone={hasHighRadicalism ? 'neg' : 'warn'} />
                  <span>Political Activists ({activists.length})</span>
                  {hasHighRadicalism && <span className="pol-rad-dot" aria-label="High radicalism" />}
                </span>
                <span className="pd-row-tight">
                  {maxRadicalismPct > 0 && (
                    <span className={`badge num pd-badge-xs ${hasHighRadicalism ? 'badge-terracotta' : 'badge-ochre'}`}>
                      Max Rad {maxRadicalismPct}%
                    </span>
                  )}
                  <UiIcon name="chevron-right" size={16} />
                </span>
              </button>
            </div>

            {/* 5. Top Live Flashpoints */}
            {varn.topFlashpoints.length > 0 && (
              <div className="card">
                <div className="card-title">
                  <span className="pd-row">
                    <span className="pd-icon-badge">
                      <UiIcon name="warn" size={22} tone="warn" />
                    </span>
                    <span>Live Flashpoints</span>
                  </span>
                  <span className="badge badge-ochre num">{Math.min(5, varn.topFlashpoints.length)}</span>
                </div>
                <div className="col-gap-sm">
                  {varn.topFlashpoints.slice(0, 5).map((fp) => (
                    <div key={`${fp.axis}-${fp.lawCategory}`} className="varn-flashpoint">
                      <div className="pd-between-tight">
                        <strong className="pd-row pd-muted-md">
                          <LawCategoryIcon categoryId={fp.lawCategory} size={24} tone="brass" />
                          <span>{fp.label}</span>
                        </strong>
                        <span className="pd-row-tight">
                          <span className={`badge num pd-badge-sm ${fp.intensity >= 0.65 ? 'badge-terracotta' : 'badge-ochre'}`}>
                            {Math.round(fp.intensity * 100)}%
                          </span>
                          <AtlasButton size="sm" variant="ghost" onClick={() => jumpToLaw(fp.lawCategory)}>
                            Law →
                          </AtlasButton>
                        </span>
                      </div>
                      <div className="muted pd-muted-sm">
                        {fp.causeText}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 6. Active Splinter Wings */}
            {varn.activeWings.length === 0 ? (
              <div className="card pol-card-compact">
                <div className="pd-between pd-muted-sm">
                  <span className="muted">
                    <strong>Active Wings:</strong> None splintering
                  </span>
                  <span className="badge num pd-badge-sm">0</span>
                </div>
              </div>
            ) : (
              <div className="card">
                <div className="card-title">
                  <span className="pd-row">
                    <span className="pd-icon-badge">
                      <UiIcon name="radicals" size={20} tone="neg" />
                    </span>
                    <span>Active Wings</span>
                  </span>
                  <span className="badge num badge-terracotta">
                    {varn.activeWings.length}
                  </span>
                </div>
                <div className="col-gap-sm">
                  {varn.activeWings.map((w) => {
                    const angerPct = Math.min(100, Math.round((w.anger / Math.max(1, w.maxAnger)) * 100));
                    return (
                      <div key={w.id} className="varn-wing-card">
                        <div className="pd-between-tight">
                          <div className="u-min-w-0">
                            <strong className="pd-muted-md">{w.name}</strong>{' '}
                            {w.slur && (
                              <span className="muted pol-wing-slur">
                                (“{w.slur}”)
                              </span>
                            )}
                          </div>
                          <span className="num muted pd-muted-xs u-shrink-0">
                            {Math.round(w.delegatesPct * 100)}% · {w.congressWeeksLeft}w
                          </span>
                        </div>
                        <div className="meter pd-meter-xs pd-mt-1 pd-mb-1">
                          <div
                            className={`meter-fill ${angerPct > 70 ? 'pol-wing-fill-high' : 'pol-wing-fill-mid'}`}
                            style={{ width: `${angerPct}%` }}
                          />
                        </div>
                        <div className="pd-between-tight">
                          <AtlasButton
                            size="sm"
                            className="u-flex-1"
                            onClick={() => {
                              sendCommand({
                                op: 39 as CommandOpcode,
                                countryId: playerCountryId,
                                wingId: w.id,
                                amount: 150,
                              } as unknown as Parameters<typeof sendCommand>[0]);
                              pushToast(`Funded ${w.name}`);
                            }}
                          >
                            Fund Rival Wing (£150)
                          </AtlasButton>
                          <AtlasButton
                            size="sm"
                            variant="danger"
                            className="u-flex-1"
                            onClick={() => {
                              sendCommand({
                                op: 42 as CommandOpcode,
                                countryId: playerCountryId,
                                wingId: w.id,
                              } as unknown as Parameters<typeof sendCommand>[0]);
                              pushToast(`Enforced discipline on ${w.name} (−${fmtFlatCost(enforceDisciplineCost)})`, 'warn');
                            }}
                          >
                            Discipline ({fmtFlatCost(enforceDisciplineCost)})
                          </AtlasButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* COL 2: Framed Party Boxes (when allowsParties) OR Estates & Groups (!allowsParties) | Political Activists */}
      <div className="folio-col">
        <div className="pol-col-switch" role="tablist" aria-label="Political Factions and Activists">
          <button
            type="button"
            role="tab"
            aria-selected={centerTab === 'parties'}
            className={`pol-col-switch-btn ${centerTab === 'parties' ? 'active' : ''}`}
            onClick={() => setCenterTab('parties')}
          >
            <UiIcon name="cabinet" size={18} />
            <span>{allowsParties ? 'Parties & Groups' : 'Estates & Groups'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={centerTab === 'activists'}
            className={`pol-col-switch-btn ${centerTab === 'activists' ? 'active' : ''}`}
            onClick={() => setCenterTab('activists')}
          >
            <UiIcon name="radicals" size={18} tone={hasHighRadicalism ? 'neg' : undefined} />
            <span>Political Activists ({activists.length})</span>
            {hasHighRadicalism && <span className="pol-rad-dot" aria-label="High radicalism alert" />}
          </button>
        </div>

        {centerTab === 'parties' ? (
          !allowsParties ? (
            <div className="party-group-list">
              {/* Crisp Electoral-Law Party Gating Banner */}
              <div className="pol-no-parties-banner">
                <div className="pd-row-md u-min-w-0">
                  <span className="pd-icon-badge">
                    <UiIcon name="lock" size={20} tone="brass" />
                  </span>
                  <div className="pol-no-parties-text">
                    <strong>Political Parties are dormant</strong> under{' '}
                    <strong>{votingLawName}</strong> — pass an electoral franchise law to unlock parties.
                  </div>
                </div>
                <AtlasButton size="sm" variant="primary" className="u-shrink-0" onClick={() => jumpToLaw(1)}>
                  View Voting Laws →
                </AtlasButton>
              </div>

              {/* Governing Estates */}
              <div className="party-group-box in-gov">
                <div className="party-group-head">
                  <div className="party-group-title-row">
                    <strong className="pd-title-sm">In Government</strong>
                    <span className="badge badge-sage num pd-badge-sm">
                      {govIgs.length} estates · {fmtPct(govClout)} clout
                    </span>
                  </div>
                </div>
                {govIgs.length === 0 ? (
                  <div className="muted pd-muted-md">
                    No estate in government — invite a group below or choose a Top-3 coalition.
                  </div>
                ) : (
                  <div className="party-ig-grid">
                    {govIgs.map(renderIgTile)}
                  </div>
                )}
              </div>

              {/* Opposition Estates */}
              <div className="party-group-box">
                <div className="party-group-head">
                  <div className="party-group-title-row">
                    <strong className="pd-title-sm">In Opposition</strong>
                    <span className="badge num pd-badge-sm">
                      {oppIgs.length} estates · {fmtPct(oppClout)} clout
                    </span>
                  </div>
                </div>
                <div className="party-ig-grid">
                  {oppIgs.map(renderIgTile)}
                </div>
              </div>
            </div>
          ) : (
            <div className="party-group-list">
              {partyBlocks.blocks.map(({ party, members, combinedClout, bolsterCost, suppressCost }) => {
                const pIdeo = getPersonalIdeology(party.leader.personalIdeologyId);
                const partyStance = party.stance ?? 0;
                return (
                  <div
                    key={party.partyId}
                    className={`party-group-box party-accent-${party.dominantIgId % 8} ${party.inGov ? 'in-gov' : ''}`}
                  >
                    <div className="party-group-head">
                      <div className="party-group-title-row">
                        <div className="pd-row u-min-w-0">
                          <span className="pol-ig-crest-frame">
                            <IgEmblem igId={party.dominantIgId} size={32} />
                          </span>
                          <div className="u-min-w-0">
                            <div className="pd-row pd-wrap">
                              <strong className="pd-title-sm">{party.name}</strong>
                              <span className={`badge num pd-badge-sm ${party.inGov ? 'badge-sage' : ''}`}>
                                {party.seats} seats
                              </span>
                              <span className="badge badge-brass num pd-badge-sm">
                                {fmtPct(combinedClout)} clout
                              </span>
                              {partyStance === 1 && (
                                <span className="badge badge-sage pd-badge-xs">
                                  Bolstered {fmtWeeklyCost(party.weeklyStanceCost ?? bolsterCost)}
                                </span>
                              )}
                              {partyStance === -1 && (
                                <span className="badge badge-terracotta pd-badge-xs">
                                  Suppressed {fmtWeeklyCost(party.weeklyStanceCost ?? suppressCost)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="party-group-leader-row">
                        <button
                          type="button"
                          className="ig-leader-link u-flex-1"
                          onClick={() => openBeliefLeader(party.leader, party.dominantIgId, party.name)}
                        >
                          Leader: {party.leader.name} ({party.leader.age}) ›
                        </button>
                        <button
                          type="button"
                          className="ideo-pill ideo-pill-btn"
                          style={{ background: pIdeo.color }}
                          onClick={() => openBeliefLeader(party.leader, party.dominantIgId, party.name)}
                          title={`Inspect ${party.leader.name}'s ${pIdeo.name} beliefs`}
                        >
                          <PersonalIdeologyIcon ideologyId={pIdeo.id} size={20} />
                          <span>{pIdeo.name}</span>
                        </button>
                      </div>

                      {/* Party-Level Bolster / Suppress Controls */}
                      <div className="pol-stance-bar">
                        <NestedTooltip
                          content={{
                            title: partyStance === 1 ? `Stop Bolstering ${party.name}` : `Bolster ${party.name}`,
                            value: fmtWeeklyCost(bolsterCost),
                            category: 'politics',
                            description:
                              'Bolsters every Interest Group united inside this party, lifting their collective clout and approval.',
                            rows: [
                              { label: 'Member Groups', value: `${members.length} estates`, tone: 'neutral' },
                              { label: 'Clout Momentum', value: '+22% each', tone: 'pos' },
                              { label: 'Weekly Patronage', value: `−${fmtWeeklyCost(bolsterCost)}`, tone: 'warn' },
                            ],
                          }}
                        >
                          <button
                            type="button"
                            className={`pol-stance-btn pol-stance-btn-bolster ${partyStance === 1 ? 'active' : ''}`}
                            aria-pressed={partyStance === 1}
                            onClick={() => togglePartyStance(party, 1)}
                          >
                            <UiIcon name="arrow-up" size={16} />
                            <span>Bolster Party ({fmtWeeklyCost(bolsterCost)})</span>
                          </button>
                        </NestedTooltip>

                        <NestedTooltip
                          content={{
                            title: partyStance === -1 ? `Stop Suppressing ${party.name}` : `Suppress ${party.name}`,
                            value: fmtWeeklyCost(suppressCost),
                            category: 'politics',
                            description:
                              'Suppresses every Interest Group inside this party, shrinking their seat share at the risk of unrest.',
                            rows: [
                              { label: 'Member Groups', value: `${members.length} estates`, tone: 'neutral' },
                              { label: 'Clout Momentum', value: '−24% each', tone: 'neg' },
                              { label: 'Weekly Policing', value: `−${fmtWeeklyCost(suppressCost)}`, tone: 'warn' },
                            ],
                          }}
                        >
                          <button
                            type="button"
                            className={`pol-stance-btn pol-stance-btn-suppress ${partyStance === -1 ? 'active' : ''}`}
                            aria-pressed={partyStance === -1}
                            onClick={() => togglePartyStance(party, -1)}
                          >
                            <UiIcon name="arrow-down" size={16} />
                            <span>Suppress Party ({fmtWeeklyCost(suppressCost)})</span>
                          </button>
                        </NestedTooltip>
                      </div>
                    </div>

                    {/* Nested Member Interest Group Cards */}
                    {members.length > 0 && (
                      <div className="party-ig-grid">
                        {members.map(renderIgTile)}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Any Independent / Unassigned Interest Groups */}
              {partyBlocks.independentIgs.length > 0 && (
                <div className="party-group-box">
                  <div className="party-group-head">
                    <div className="party-group-title-row">
                      <strong className="pd-title-sm">Independent Estates</strong>
                      <span className="badge num pd-badge-sm">
                        {partyBlocks.independentIgs.length} groups
                      </span>
                    </div>
                  </div>
                  <div className="party-ig-grid">
                    {partyBlocks.independentIgs.map(renderIgTile)}
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          /* Political Activists Menu (6 Dynamic Organic Movements) */
          <div className="activist-list">
            {activists.length === 0 ? (
              <EmptyActionState
                icon={<UiIcon name="radicals" size={24} tone="brass" />}
                title="No Active Political Movements"
                hint="Organic activist movements emerge as citizens debate constitutional reforms and taxation."
                actionLabel="View Parties & Groups"
                onAction={() => setCenterTab('parties')}
              />
            ) : (
              activists.map((m) => {
                const pIdeo = getPersonalIdeology(m.personalIdeologyId);
                const targetCat = LAW_GROUPS_16[m.targetLawCategory];
                const targetOpt = targetCat?.options[m.targetLawOption];
                const targetLawName = targetOpt?.name ?? `Law #${m.targetLawOption}`;
                const backingIgs = maskToIgIds(m.backingIgMask);
                const supportPct = Math.round(m.support * 100);
                const radPct = Math.round(m.radicalism * 100);
                const isAlreadyEnacted = (politics.laws[m.targetLawCategory] ?? -1) === m.targetLawOption;
                const isCurrentlyDebating =
                  activeEnact?.category === m.targetLawCategory &&
                  activeEnact.targetLaw === m.targetLawOption;
                const bolsterCost = m.bolsterCostPreview ?? 12;
                const suppressCost = m.suppressCostPreview ?? 15;
                const enactBonusPct = Math.round(m.support * (m.stance === 1 ? 35 : 25));

                return (
                  <div
                    key={m.id}
                    className={`activist-card ${m.radicalism >= 0.4 ? 'is-radical' : ''} ${m.stance === 1 ? 'is-bolstered' : ''}`}
                  >
                    <div className="pd-between-top">
                      <div className="pd-row-md u-min-w-0">
                        <span className="pol-activist-emblem" title={m.name}>
                          <ActivistIcon movementId={m.id} size={42} title={m.name} />
                        </span>
                        <div className="u-min-w-0">
                          <div className="pd-row pd-wrap">
                            <strong className="pd-title-sm">{m.name}</strong>
                            {m.stance === 1 && (
                              <span className="badge badge-sage pd-badge-xs">
                                Bolstered {fmtWeeklyCost(m.weeklyCost || bolsterCost)}
                              </span>
                            )}
                            {m.stance === -1 && (
                              <span className="badge badge-terracotta pd-badge-xs">
                                Suppressed {fmtWeeklyCost(m.weeklyCost || suppressCost)}
                              </span>
                            )}
                          </div>
                          <div className="pd-row pd-wrap pd-mt-1">
                            <button
                              type="button"
                              className="entity-chip pd-badge-sm"
                              onClick={() => jumpToLaw(m.targetLawCategory)}
                              title={`Inspect ${targetCat?.name ?? 'Law'}: ${targetLawName}`}
                            >
                              <LawCategoryIcon categoryId={m.targetLawCategory} size={15} />
                              <span>Demands: {targetLawName}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Clickable Activist Leader + Ideology + Backing IG Crests */}
                    <div className="party-group-leader-row">
                      <div className="pd-row pd-wrap">
                        <button
                          type="button"
                          className="ig-leader-link"
                          onClick={() => openActivistLeader(m)}
                        >
                          {m.leaderName} ({m.leaderAge}) ›
                        </button>
                        <button
                          type="button"
                          className="ideo-pill ideo-pill-btn"
                          style={{ background: pIdeo.color }}
                          onClick={() => openActivistLeader(m)}
                          title={`${m.leaderName} · ${pIdeo.name}: ${pIdeo.shortSummary}`}
                        >
                          <PersonalIdeologyIcon ideologyId={pIdeo.id} size={18} />
                          <span>{pIdeo.name}</span>
                        </button>
                      </div>
                      {backingIgs.length > 0 && (
                        <span className="coalition-crest-strip" title="Backing Interest Groups">
                          {backingIgs.map((igId) => (
                            <IgEmblem key={igId} igId={igId} size={22} title={igDisplayName(igId)} />
                          ))}
                        </span>
                      )}
                    </div>

                    {/* Dual Support & Radicalism Meters */}
                    <div className="activist-meters-grid">
                      <div className="activist-meter-col">
                        <div className="pd-between pd-muted-xs">
                          <span className="muted u-fw-bold">Support</span>
                          <span className="num u-fw-bold">{supportPct}%</span>
                        </div>
                        <ThresholdBar
                          value={m.support}
                          normalized
                          tone="info"
                          thresholds={[25, 50, 75]}
                          ariaLabel={`${m.name} support`}
                        />
                      </div>
                      <div className="activist-meter-col">
                        <div className="pd-between pd-muted-xs">
                          <span className="muted u-fw-bold">Radicalism</span>
                          <span className={`num u-fw-bold ${radPct >= 40 ? 'neg' : radPct >= 20 ? 'warn-txt' : 'pos'}`}>
                            {radPct}%
                          </span>
                        </div>
                        <ThresholdBar
                          value={m.radicalism}
                          normalized
                          tone={radPct >= 40 ? 'neg' : radPct >= 20 ? 'warn' : 'pos'}
                          thresholds={[25, 50, 75]}
                          ariaLabel={`${m.name} radicalism`}
                        />
                      </div>
                    </div>

                    {/* 3 Action Buttons: Bolster | Suppress | Enact Demand -> */}
                    <div className="activist-actions-row">
                      <NestedTooltip
                        content={{
                          title: m.stance === 1 ? `Stop Bolstering ${m.name}` : `Bolster ${m.name}`,
                          value: fmtWeeklyCost(bolsterCost),
                          category: 'politics',
                          description:
                            'Grows movement support and lifts passage odds when enacting its demanded law.',
                          rows: [
                            { label: 'Law Enactment Bonus', value: `+${enactBonusPct}% odds`, tone: 'pos' },
                            { label: 'Weekly Patronage', value: `−${fmtWeeklyCost(bolsterCost)}`, tone: 'warn' },
                          ],
                        }}
                      >
                        <button
                          type="button"
                          className={`pol-stance-btn pol-stance-btn-bolster u-full-w ${m.stance === 1 ? 'active' : ''}`}
                          aria-pressed={m.stance === 1}
                          onClick={() => toggleActivistStance(m, 1)}
                        >
                          <UiIcon name="arrow-up" size={16} />
                          <span>Bolster {fmtWeeklyCost(bolsterCost)}</span>
                        </button>
                      </NestedTooltip>

                      <NestedTooltip
                        content={{
                          title: m.stance === -1 ? `Stop Suppressing ${m.name}` : `Suppress ${m.name}`,
                          value: fmtWeeklyCost(suppressCost),
                          category: 'politics',
                          description:
                            'Drains movement support over time through policing; sparks short-term radicalism tension.',
                          rows: [
                            { label: 'Support Drain', value: 'Steady decline', tone: 'pos' },
                            { label: 'Tension Risk', value: '+Short-term radicalism', tone: 'neg' },
                            { label: 'Weekly Policing', value: `−${fmtWeeklyCost(suppressCost)}`, tone: 'warn' },
                          ],
                        }}
                      >
                        <button
                          type="button"
                          className={`pol-stance-btn pol-stance-btn-suppress u-full-w ${m.stance === -1 ? 'active' : ''}`}
                          aria-pressed={m.stance === -1}
                          onClick={() => toggleActivistStance(m, -1)}
                        >
                          <UiIcon name="arrow-down" size={16} />
                          <span>Suppress {fmtWeeklyCost(suppressCost)}</span>
                        </button>
                      </NestedTooltip>

                      <NestedTooltip
                        content={{
                          title: `Enact ${targetLawName}`,
                          value: isAlreadyEnacted ? 'Enacted' : isCurrentlyDebating ? 'In Debate' : `+${enactBonusPct}% backing`,
                          category: 'politics',
                          description:
                            isAlreadyEnacted
                              ? 'This movement’s demanded statute is already enacted.'
                              : `Introduces ${targetLawName} directly to the floor with +${enactBonusPct}% activist enactment momentum.`,
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-xs btn-primary activist-enact-btn u-full-w"
                          disabled={isAlreadyEnacted || isCurrentlyDebating}
                          onClick={() => {
                            sendCommand({
                              op: CommandOpcode.StartLawEnactment,
                              countryId: playerCountryId,
                              category: m.targetLawCategory,
                              targetLaw: m.targetLawOption,
                            });
                            pushToast(`Started debating ${targetLawName}`);
                          }}
                        >
                          {isAlreadyEnacted ? (
                            <>
                              <UiIcon name="check" size={14} />
                              <span>Enacted</span>
                            </>
                          ) : isCurrentlyDebating ? (
                            <span>Debating…</span>
                          ) : (
                            <>
                              <LawCategoryIcon categoryId={m.targetLawCategory} size={15} />
                              <span>Enact →</span>
                            </>
                          )}
                        </button>
                      </NestedTooltip>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* COL 3: Constitutional Laws (16) | State Institutions & Cabinet */}
      <div className="folio-col">
        <div className="pol-col-switch" role="tablist" aria-label="Laws and State Institutions">
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'laws'}
            className={`pol-col-switch-btn ${rightTab === 'laws' ? 'active' : ''}`}
            onClick={() => setRightTab('laws')}
          >
            <UiIcon name="decree" size={18} />
            <span>Laws (16)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'institutions'}
            className={`pol-col-switch-btn ${rightTab === 'institutions' ? 'active' : ''}`}
            onClick={() => setRightTab('institutions')}
          >
            <UiIcon name="control" size={18} />
            <span>Institutions &amp; Cabinet</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'regime'}
            className={`pol-col-switch-btn ${rightTab === 'regime' ? 'active' : ''}`}
            onClick={() => setRightTab('regime')}
            title="Bespoke regime mechanics, decrees, succession & transitions"
          >
            <UiIcon name="legitimacy" size={18} />
            <span>{regimeTabLabel}</span>
          </button>
        </div>

        {rightTab === 'regime' ? (
          <GovMechanicsTab />
        ) : rightTab === 'laws' ? (
          <>
            {/* STATE WILL: Active Parliamentary Veto Vote or Constitutional Referendum */}
            {politics.pendingVote && (() => {
              const pv = politics.pendingVote;
              const pvCat = LAW_GROUPS_16[pv.category];
              const pvPrev = pvCat?.options[pv.prevLaw];
              const pvTarget = pvCat?.options[pv.targetLaw];
              const isRef = pv.kind === 2;
              const totW = Math.max(0.001, pv.forClout + pv.againstClout + pv.abstainClout);
              const forPct = Math.round((pv.forClout / totW) * 100);
              const agPct = Math.round((pv.againstClout / totW) * 100);
              const pubPct = Math.round(pv.publicSupport * 100);
              const canEscalateRef = (politics.laws[1] ?? 0) >= 1;
              const voteSubCost = pv.negotiateCost ?? Math.min(32000, Math.max(2000, Math.max(1000, countryGdp) * 1.4));
              const compromiseCost = pv.compromiseCost ?? Math.min(60000, Math.max(4000, Math.max(1000, countryGdp) * 2.5));
              const campaignCost = Math.round(Math.min(80000, Math.max(5000, Math.max(1000, countryGdp) * 3.0)));
              const canAffordVoteSub = treasury >= voteSubCost;
              const canAffordCompromise = treasury >= compromiseCost;
              const canAffordCampaign = treasury >= campaignCost;
              return (
                <div className={`card pol-enact-hero ${isRef ? 'card-ochre' : 'card-terracotta'}`} role="alertdialog" aria-label={isRef ? 'Constitutional Referendum' : 'Parliamentary Veto Vote'}>
                  <div className="pd-between pd-mb-1">
                    <span className={`badge ${isRef ? 'badge-ochre' : 'badge-terracotta'} pd-badge-xs`}>
                      {isRef ? 'POPULAR REFERENDUM' : 'PARLIAMENTARY VETO'}
                    </span>
                    {pv.isRepeal && <span className="badge badge-terracotta pd-badge-xs">REPEAL PROTEST</span>}
                  </div>
                  <div className="pd-title-display pd-mb-1">
                    {pvCat?.name ?? 'Law'}: {pvPrev?.name ?? pv.prevLaw} → {pvTarget?.name ?? pv.targetLaw}
                  </div>
                  <div className="muted pd-muted-xs pd-mb-1">
                    {isRef
                      ? `Public support stands at ${pubPct}% (50% needed to pass peacefully). Click any faction below to negotiate before the ballot.`
                      : `Opposing factions hold ${agPct}% of voting clout vs ${forPct}% in favor. Click any faction below to negotiate & sway its vote!`}
                  </div>
                  <div className="badge-row pd-row-tight pd-mb-2 pol-chip-wrap">
                    {pv.igVotes.map((v, igId) => {
                      const isSel = voteNegotiateIgId === igId;
                      return (
                        <button
                          key={igId}
                          type="button"
                          className={`badge pd-badge-xs pol-chip-btn ${v > 0 ? 'badge-sage' : v < 0 ? 'badge-terracotta' : ''} ${isSel ? 'is-selected' : ''}`}
                          onClick={() => setVoteNegotiateIgId(isSel ? null : igId)}
                        >
                          {igDisplayName(igId)}: {v > 0 ? 'FOR' : v < 0 ? 'AGAINST' : 'ABSTAIN'}
                        </button>
                      );
                    })}
                  </div>
                  {voteNegotiateIgId !== null && (
                    <div className="pol-negotiate-box pd-mb-2">
                      <div className="pd-between pd-mb-1">
                        <span className="pd-muted-xs">
                          Negotiate with <strong>{igDisplayName(voteNegotiateIgId)}</strong> ({pv.igVotes[voteNegotiateIgId] > 0 ? 'Supporting' : pv.igVotes[voteNegotiateIgId] < 0 ? 'Opposing' : 'Neutral'})
                        </span>
                        <button
                          type="button"
                          className="btn btn-xs"
                          aria-label="Close faction negotiation"
                          onClick={() => setVoteNegotiateIgId(null)}
                        >
                          ×
                        </button>
                      </div>
                      <div className="pd-row-tight pol-chip-wrap">
                        <button
                          type="button"
                          className="btn btn-xs"
                          disabled={!canAffordVoteSub}
                          title={
                            canAffordVoteSub
                              ? `Spend £${Math.round(voteSubCost).toLocaleString()} to sway vote and raise approval`
                              : `Insufficient treasury (needs £${Math.round(voteSubCost).toLocaleString()}, have £${Math.round(treasury).toLocaleString()})`
                          }
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.NegotiateLawIg, countryId: playerCountryId, igId: voteNegotiateIgId, action: 0 });
                            pushToast(`Subsidized ${igDisplayName(voteNegotiateIgId)} to sway vote`, 'info');
                          }}
                        >
                          Subsidy (£{Math.round(voteSubCost).toLocaleString()}, Sway +10% App.)
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.NegotiateLawIg, countryId: playerCountryId, igId: voteNegotiateIgId, action: 1 });
                            pushToast(`Offered patronage to ${igDisplayName(voteNegotiateIgId)}`, 'info');
                          }}
                        >
                          Patronage (-4% Legit., Sway Vote)
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.NegotiateLawIg, countryId: playerCountryId, igId: voteNegotiateIgId, action: 2 });
                            pushToast(`Rallied public pressure against/with ${igDisplayName(voteNegotiateIgId)}`, 'warn');
                          }}
                        >
                          Rally Pressure (+1.5% Unrest, +Public)
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="pd-row-tight pol-chip-wrap">
                    {isRef ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 0 });
                            pushToast(pv.publicSupport >= 0.5 ? 'Referendum passed!' : 'Referendum rejected the bill', pv.publicSupport >= 0.5 ? 'info' : 'warn');
                          }}
                        >
                          Honor Ballot ({pubPct >= 50 ? 'Passes, +8% Legit.' : 'Fails, +4% Legit.'})
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          disabled={!canAffordCampaign}
                          title={
                            canAffordCampaign
                              ? `Spend £${campaignCost.toLocaleString()} for +14% public support`
                              : `Insufficient treasury (needs £${campaignCost.toLocaleString()}, have £${Math.round(treasury).toLocaleString()})`
                          }
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 1 });
                            pushToast('Launched referendum campaign (+14% support)', 'info');
                          }}
                        >
                          Campaign (+14% Support, £{campaignCost.toLocaleString()})
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 2 });
                            pushToast('Overrode referendum by decree (-26% Legit., +15% Unrest)', 'warn');
                          }}
                        >
                          Override Voters (-26% Legit., +15% Unrest)
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 0 });
                            pushToast('Accepted veto (+4% Legitimacy, opponents calmed)', 'info');
                          }}
                        >
                          Accept Veto (+4% Legit.)
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          disabled={!canAffordCompromise}
                          title={
                            canAffordCompromise
                              ? `Spend £${Math.round(compromiseCost).toLocaleString()} to advance bill to 2nd Reading at 45%`
                              : `Insufficient treasury (needs £${Math.round(compromiseCost).toLocaleString()}, have £${Math.round(treasury).toLocaleString()})`
                          }
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 1 });
                            pushToast('Concessions made — bill enters 2nd Reading at 45%', 'info');
                          }}
                        >
                          Compromise (Start 45%, £{Math.round(compromiseCost).toLocaleString()}, −6% Legit.)
                        </button>
                        {canEscalateRef && (
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => {
                              sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 2 });
                              pushToast('Called a popular referendum!', 'info');
                            }}
                          >
                            Call Referendum ({pubPct}% Est.)
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={() => {
                            sendCommand({ op: CommandOpcode.ResolveLawVote, countryId: playerCountryId, voteId: pv.id, choice: 3 });
                            pushToast('Overrode veto by decree (-18% Legit., +9% Unrest)', 'warn');
                          }}
                        >
                          Force Override (-18% Legit., +9% Unrest)
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* ABOVE THE FOLD: Active Law Enactment Hero Card (Progress + Chance % + Causal Breakdown + 2-Step Cancel) */}
            {activeEnact && activeCat && activeLaw && (
              <div className="card card-brass pol-enact-hero">
                <div className="pol-enact-top">
                  <EnactmentRing progress={activeEnact.progress} chance={activeEnact.chance} />
                  <div className="u-flex-1 u-min-w-0">
                    <div className="pd-between">
                      <div className="muted pd-kicker">
                        Enacting {activeCat.name}
                      </div>
                      <span className="badge badge-brass num pd-badge-xs">
                        {Math.round(activeEnact.progress * 100)}% Progress
                      </span>
                    </div>
                    <div className="pd-title-display pd-mb-1">
                      {activeLaw.name}
                    </div>
                    <div className="badge-row pd-row-tight pd-mb-1" style={{ gap: 4 }}>
                      {['1st: Draft', '2nd: Amendments', '3rd: Final Assent'].map((lbl, idx) => {
                        const r = activeEnact.reading ?? (activeEnact.progress >= 0.67 ? 2 : activeEnact.progress >= 0.34 ? 1 : 0);
                        const cls = idx < r ? 'badge-sage' : idx === r ? 'badge-brass' : '';
                        return (
                          <span key={lbl} className={`badge pd-badge-xs ${cls}`}>
                            {idx < r ? '✓ ' : ''}{lbl}
                          </span>
                        );
                      })}
                    </div>
                    <ThresholdBar
                      value={activeEnact.progress}
                      normalized
                      tone="brass"
                      thresholds={[33, 66]}
                      ariaLabel="Law enactment progress"
                      className="pd-mb-1"
                    />
                    <div className="badge-row pd-row-tight">
                      <span className="badge badge-sage pd-badge-xs">Pass {fmtPct(pSuccess)}</span>
                      <span className="badge badge-teal pd-badge-xs">Advance {fmtPct(pAdvance)}</span>
                      <span className="badge badge-ochre pd-badge-xs">Debate {fmtPct(pDebate)}</span>
                      <span className="badge badge-terracotta pd-badge-xs">Stall {fmtPct(pStall)}</span>
                    </div>
                  </div>
                </div>

                {enactmentBreakdown.length > 0 && (
                  <div className="pol-enact-breakdown">
                    {enactmentBreakdown.map((f) => {
                      const pct = toPct100(f.delta);
                      const cls = pct > 0 ? 'badge-sage' : pct < 0 ? 'badge-terracotta' : '';
                      return (
                        <span key={f.label} className={`badge num pd-badge-xs ${cls}`}>
                          {f.label} {pct >= 0 ? '+' : ''}
                          {pct}%
                        </span>
                      );
                    })}
                    {(activeEnact.igBonus ?? 0) > 0.005 && (
                      <span className="badge num pd-badge-xs badge-sage">
                        Negotiated Support +{Math.round((activeEnact.igBonus ?? 0) * 100)}%
                      </span>
                    )}
                  </div>
                )}

                <div className="pol-negotiate-box pd-mb-2">
                  <div className="muted pd-muted-xs pd-mb-1">
                    Negotiate with any faction (Opposing, Neutral, or Supporting) to sway readings:
                  </div>
                  <div className="badge-row pd-row-tight pd-mb-1 pol-chip-wrap">
                    {sortedIgsByClout.map((ig) => {
                      const swayed = ((activeEnact.swayedForMask ?? 0) & (1 << ig.igId)) !== 0;
                      const pressured = ((activeEnact.pressuredMask ?? 0) & (1 << ig.igId)) !== 0;
                      const isSel = enactNegotiateIgId === ig.igId;
                      const statusTip = swayed ? 'Swayed' : pressured ? 'Pressured' : 'Click to negotiate';
                      return (
                        <button
                          key={ig.igId}
                          type="button"
                          className={`badge pd-badge-xs pol-chip-btn ${swayed ? 'badge-sage' : pressured ? 'badge-ochre' : ''} ${isSel ? 'is-selected' : ''}`}
                          title={`${igDisplayName(ig.igId)} — ${statusTip}`}
                          onClick={() => setEnactNegotiateIgId(isSel ? null : ig.igId)}
                        >
                          <span>{igDisplayName(ig.igId)}</span>
                          {swayed && <span title="Swayed"> ✓</span>}
                          {!swayed && pressured && <span title="Pressured"> !</span>}
                        </button>
                      );
                    })}
                  </div>
                  {enactNegotiateIgId !== null && (() => {
                    const enactSubCost = activeEnact.negotiateCost ?? Math.min(32000, Math.max(2000, Math.max(1000, countryGdp) * 1.4));
                    const canAffordEnactSub = treasury >= enactSubCost;
                    const alreadySwayed = ((activeEnact.swayedForMask ?? 0) & (1 << enactNegotiateIgId)) !== 0;
                    const alreadyPressured = ((activeEnact.pressuredMask ?? 0) & (1 << enactNegotiateIgId)) !== 0;
                    return (
                      <div className="pol-negotiate-sub">
                        <div className="pd-between pd-mb-1">
                          <span className="pd-muted-xs">
                            Target: <strong>{igDisplayName(enactNegotiateIgId)}</strong>
                          </span>
                          <button
                            type="button"
                            className="btn btn-xs"
                            aria-label="Close faction negotiation"
                            onClick={() => setEnactNegotiateIgId(null)}
                          >
                            ×
                          </button>
                        </div>
                        <div className="pd-row-tight pol-chip-wrap">
                          <button
                            type="button"
                            className="btn btn-xs"
                            disabled={alreadySwayed || !canAffordEnactSub}
                            title={
                              alreadySwayed
                                ? 'Already swayed during this reading'
                                : !canAffordEnactSub
                                  ? `Insufficient treasury (needs £${Math.round(enactSubCost).toLocaleString()}, have £${Math.round(treasury).toLocaleString()})`
                                  : `Spend £${Math.round(enactSubCost).toLocaleString()} for +12% odds and +10% progress`
                            }
                            onClick={() => {
                              sendCommand({ op: CommandOpcode.NegotiateLawIg, countryId: playerCountryId, igId: enactNegotiateIgId, action: 0 });
                              pushToast(`Subsidized ${igDisplayName(enactNegotiateIgId)} (+12% odds, +10% progress)`, 'info');
                            }}
                          >
                            Subsidy (£{Math.round(enactSubCost).toLocaleString()}, +12% Odds)
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs"
                            disabled={alreadySwayed}
                            onClick={() => {
                              sendCommand({ op: CommandOpcode.NegotiateLawIg, countryId: playerCountryId, igId: enactNegotiateIgId, action: 1 });
                              pushToast(`Offered patronage to ${igDisplayName(enactNegotiateIgId)} (+9% odds)`, 'info');
                            }}
                          >
                            Patronage (-4% Legit., +9% Odds)
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs btn-danger"
                            disabled={alreadyPressured}
                            onClick={() => {
                              sendCommand({ op: CommandOpcode.NegotiateLawIg, countryId: playerCountryId, igId: enactNegotiateIgId, action: 2 });
                              pushToast(`Rallied pressure (+11% odds, +14% progress, +1.5% unrest)`, 'warn');
                            }}
                          >
                            Rally (+14% Prog., +1.5% Unrest)
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {confirmCancelLaw ? (
                  <div className="pol-confirm-inline">
                    <span>Abandon <strong>{activeLaw.name}</strong> debate?</span>
                    <span className="pd-row-tight">
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        onClick={() => {
                          sendCommand({
                            op: CommandOpcode.CancelLawEnactment,
                            countryId: playerCountryId,
                          });
                          setConfirmCancelLaw(false);
                          pushToast(`Cancelled ${activeLaw.name} enactment`, 'warn');
                        }}
                      >
                        Confirm Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setConfirmCancelLaw(false)}
                      >
                        Keep
                      </button>
                    </span>
                  </div>
                ) : (
                  <div className="pd-between">
                    <span className="muted pd-muted-xs">
                      Passage rolls advance every council cycle.
                    </span>
                    <button
                      type="button"
                      className="btn btn-xs btn-danger"
                      onClick={() => setConfirmCancelLaw(true)}
                    >
                      Cancel Bill
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="card">
              <div className="card-title pd-mb-2">
                <span className="pd-row">
                  <span className="pd-icon-badge">
                    <UiIcon name="decree" size={22} tone="brass" />
                  </span>
                  <span>Constitutional Laws (16)</span>
                </span>
                {selectedIgDef && (
                  <span className="badge badge-brass pd-badge-md">
                    <IgEmblem igId={selectedIgDef.id} size={22} />
                    <span>{selectedIgDef.name}</span>
                    <UiIcon name="arrow-up" size={13} />
                    <UiIcon name="arrow-down" size={13} />
                  </span>
                )}
              </div>

            <div className="subtabs pd-mb-3">
              {LAW_DOMAINS.map((dom) => (
                <button
                  key={dom.id}
                  type="button"
                  className={`subtab-btn pol-law-domain-btn ${lawDomain === dom.id ? 'active' : ''}`}
                  onClick={() => setLawDomain(dom.id)}
                >
                  <LawDomainIcon domain={dom.id} size={20} />
                  <span>{dom.label}</span>
                </button>
              ))}
              <button
                type="button"
                className={`subtab-btn pol-law-domain-btn ${lawDomain === 'all' ? 'active' : ''}`}
                onClick={() => setLawDomain('all')}
              >
                <LawDomainIcon domain="all" size={20} />
                <span>All</span>
              </button>
            </div>

            <div className="col-gap-sm">
              {visibleLawGroups.map((cat) => {
                const currentIdx = politics.laws[cat.id] ?? 0;
                const currentOpt = cat.options[currentIdx] ?? cat.options[0];
                const legacyCat = LAW_CATEGORIES[cat.id];
                const prefIdx = selectedIdeo ? (selectedIdeo.preferredLaws[cat.id] ?? -1) : -1;
                const oppIdx = selectedIdeo ? (selectedIdeo.opposedLaws[cat.id] ?? -1) : -1;
                const catCooldown = politics.lawCooldowns?.[cat.id] ?? 0;
                const isHighlighted = highlightedLawId === cat.id;

                return (
                  <div
                    key={cat.id}
                    id={`law-group-${cat.id}`}
                    className={`building-card law-cat-card ${isHighlighted ? 'law-cat-highlight' : ''}`}
                  >
                    <div className="pd-between">
                      <div className="pd-row-md u-min-w-0">
                        <span className={`law-cat-emblem law-cat-pal-${cat.id}`} aria-hidden="true">
                          <LawCategoryIcon icon={cat.icon} categoryId={cat.id} size={32} />
                        </span>
                        <div className="u-min-w-0">
                          <div className="pol-law-cat-name">
                            {cat.name}
                            {catCooldown > 0 && (
                              <span className="badge badge-ochre pd-badge-xs" style={{ marginLeft: 6 }}>
                                Cooldown {catCooldown}w
                              </span>
                            )}
                          </div>
                          <div className="muted pd-muted-xs">
                            {currentOpt.summary}
                          </div>
                          {currentOpt.effects && currentOpt.effects.length > 0 && (
                            <div className="badge-row pd-row-tight pd-mt-1">
                              {currentOpt.effects.map((ef) => (
                                <span
                                  key={ef.label}
                                  className={`badge pd-badge-xs ${ef.tone === 'pos' ? 'badge-sage' : ef.tone === 'neg' ? 'badge-terracotta' : ''}`}
                                >
                                  {ef.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="pm-pills law-opt-grid">
                      {cat.options.map((opt) => {
                        const isCur = opt.index === currentIdx;
                        const isEnacting =
                          activeEnact?.category === cat.id && activeEnact.targetLaw === opt.index;
                        const endorsed = prefIdx === opt.index;
                        const opposed = oppIdx === opt.index;
                        const stanceCls = endorsed
                          ? 'ig-endorses'
                          : opposed
                            ? 'ig-opposes'
                            : '';
                        const stances = getLawOptionStances(cat.id, opt.index, opt.name);
                        const isEsoteric = Boolean((opt as { esoteric?: boolean }).esoteric);
                        const votingUnlocksParties = cat.id === 1 && opt.index !== 0 && opt.index !== 5;
                        const legacyOpt = legacyCat?.options[opt.index];
                        const lawRows: TooltipRow[] = [];
                        if (isEsoteric) {
                          lawRows.push({
                            label: 'Historical Structure',
                            value: 'Esoteric / Unique Polity',
                            tone: 'warn',
                          });
                        }
                        if (cat.id === 1) {
                          lawRows.push({
                            label: 'Political Parties',
                            value: votingUnlocksParties ? 'Unlocks Electoral Parties' : 'Parties Dormant (No Elections)',
                            tone: votingUnlocksParties ? 'pos' : 'muted',
                          });
                        }
                        if (legacyOpt) {
                          if (legacyOpt.taxEfficiency !== 0) {
                            lawRows.push({
                              label: 'Tax Efficiency',
                              value: `${legacyOpt.taxEfficiency > 0 ? '+' : ''}${Math.round(legacyOpt.taxEfficiency * 100)}%`,
                              tone: legacyOpt.taxEfficiency > 0 ? 'pos' : 'neg',
                            });
                          }
                          if (legacyOpt.investmentPoolRate !== 0) {
                            lawRows.push({
                              label: 'Private Investment Pool',
                              value: `${legacyOpt.investmentPoolRate > 0 ? '+' : ''}${Math.round(legacyOpt.investmentPoolRate * 100)}%`,
                              tone: legacyOpt.investmentPoolRate > 0 ? 'pos' : 'warn',
                            });
                          }
                          if (legacyOpt.literacyMod !== 0) {
                            lawRows.push({
                              label: 'Literacy Modifier',
                              value: `${legacyOpt.literacyMod > 0 ? '+' : ''}${Math.round(legacyOpt.literacyMod * 100)}%`,
                              tone: legacyOpt.literacyMod > 0 ? 'pos' : 'neg',
                            });
                          }
                          if (legacyOpt.mobilityMod !== 0) {
                            lawRows.push({
                              label: 'Social Mobility',
                              value: `${legacyOpt.mobilityMod > 0 ? '+' : ''}${Math.round(legacyOpt.mobilityMod * 100)}%`,
                              tone: legacyOpt.mobilityMod > 0 ? 'pos' : 'neg',
                            });
                          }
                        }
                        if (opt.effects) {
                          for (const ef of opt.effects) {
                            lawRows.push({
                              label: 'Effect',
                              value: ef.label,
                              tone: ef.tone === 'pos' ? 'pos' : ef.tone === 'neg' ? 'neg' : 'neutral',
                            });
                          }
                        }
                        if (stances.supporters.length > 0) {
                          lawRows.push({
                            label: 'Backed By',
                            value: stances.supporters.map((id) => igDisplayName(id)).join(', '),
                            tone: 'pos',
                          });
                        }
                        if (stances.opposers.length > 0) {
                          lawRows.push({
                            label: 'Opposed By',
                            value: stances.opposers.map((id) => igDisplayName(id)).join(', '),
                            tone: 'neg',
                          });
                        }
                        if (!isCur) {
                          lawRows.push({
                            label: 'Passage Risk',
                            value: stances.riskLabel,
                            tone: stances.riskLabel === 'Smooth' ? 'pos' : stances.riskLabel === 'Contested' ? 'warn' : 'neg',
                          });
                        }
                        const isEraLocked = (opt.minTechEra ?? 0) > techLevel && !isCur;
                        if (isEraLocked) {
                          lawRows.push({
                            label: 'Requires Tech Era',
                            value: `Era ${opt.minTechEra} (Current: Era ${techLevel})`,
                            tone: 'warn',
                          });
                        }
                        if (endorsed && selectedIgDef) {
                          lawRows.push({ label: selectedIgDef.name, value: 'Endorses', tone: 'pos' });
                        } else if (opposed && selectedIgDef) {
                          lawRows.push({ label: selectedIgDef.name, value: 'Opposes', tone: 'neg' });
                        }
                        return (
                          <NestedTooltip
                            key={opt.index}
                            content={{
                              title: `${cat.name}: ${opt.name}`,
                              value: isCur ? 'Enacted' : isEnacting ? 'In Debate' : isEraLocked ? `Era ${opt.minTechEra} Locked` : 'Reform',
                              description: opt.summary,
                              rows: lawRows,
                            }}
                          >
                            <span className={isCur || isEnacting || isEraLocked || catCooldown > 0 || Boolean(politics.pendingVote) ? 'nt-disabled-wrap' : ''}>
                            <button
                              type="button"
                              className={`pm-pill law-opt-chip ${isCur ? 'active' : ''} ${stanceCls} ${isEnacting ? 'pol-law-opt-enacting' : ''} ${isEraLocked ? 'is-era-locked' : ''}`}
                              disabled={isCur || isEnacting || isEraLocked || catCooldown > 0 || Boolean(politics.pendingVote)}
                              onClick={() =>
                                sendCommand({
                                  op: CommandOpcode.StartLawEnactment,
                                  countryId: playerCountryId,
                                  category: cat.id,
                                  targetLaw: opt.index,
                                })
                              }
                            >
                              {isCur ? (
                                <UiIcon name="check" size={16} />
                              ) : isEraLocked ? (
                                <UiIcon name="lock" size={15} />
                              ) : (
                                <LawCategoryIcon icon={cat.icon} categoryId={cat.id} size={18} />
                              )}
                              <span>{opt.name}</span>
                              {isEraLocked && (
                                <span className="badge badge-ochre pd-badge-xs">Era {opt.minTechEra}</span>
                              )}
                              {isCur && <span className="law-active-dot" aria-hidden="true" />}
                              {!isCur && !isEnacting && stances.riskLabel !== 'Smooth' && (
                                <span
                                  className={`badge pd-badge-xs ${stances.riskLabel === 'Contested' ? 'badge-ochre' : 'badge-terracotta'}`}
                                  style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                                >
                                  {stances.riskLabel}
                                </span>
                              )}
                              {isEsoteric && (
                                <span className="pol-esoteric-tag">
                                  <UiIcon name="star" size={11} />
                                  <span>Esoteric</span>
                                </span>
                              )}
                              {cat.id === 1 && (
                                <span className={`pol-voting-party-tag ${votingUnlocksParties ? 'unlocks-parties' : 'no-parties'}`}>
                                  {votingUnlocksParties ? 'Unlocks Parties' : 'No Parties'}
                                </span>
                              )}
                              {(stances.supporters.length > 0 || stances.opposers.length > 0) && (
                                <span className="law-opt-stances" aria-hidden="true">
                                  {stances.supporters.slice(0, 2).map((igId) => (
                                    <span key={`s-${igId}`} className="law-stance-pair" title={`${igDisplayName(igId)} supports`}>
                                      <IgEmblem igId={igId} size={22} />
                                      <UiIcon name="arrow-up" size={12} className="ig-stance-up" />
                                    </span>
                                  ))}
                                  {stances.opposers.slice(0, 2).map((igId) => (
                                    <span key={`o-${igId}`} className="law-stance-pair" title={`${igDisplayName(igId)} opposes`}>
                                      <IgEmblem igId={igId} size={22} />
                                      <UiIcon name="arrow-down" size={12} className="ig-stance-down" />
                                    </span>
                                  ))}
                                </span>
                              )}
                              {isEnacting && (
                                <span className="badge badge-brass num pd-badge-xs">
                                  Debating · {Math.round((activeEnact?.chance ?? 0) * 100)}%
                                </span>
                              )}
                            </button>
                            </span>
                          </NestedTooltip>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            </div>
          </>
        ) : (
          <>
            {/* Expressive 5-Tier State Institutions */}
            <div className="card">
              <div className="card-title">
                <span className="pd-row">
                  <span className="pd-icon-badge">
                    <UiIcon name="control" size={22} tone="brass" />
                  </span>
                  <span>State Institutions</span>
                </span>
              </div>
              <div className="col-gap-sm">
                {INSTITUTIONS.map((inst) => {
                  const lvl =
                    polExt.institutions?.[inst.id] ??
                    instLevels[inst.id] ??
                    0;
                  const tier = inst.tiers[lvl] ?? inst.tiers[0];
                  const badgeCls = stanceBadgeClass(tier.stance);
                  const setLvl = (next: number) => {
                    const clamped = Math.max(0, Math.min(5, next));
                    setInstitutionLevel(inst.id, clamped);
                  };

                  return (
                    <div key={inst.key} className="building-card">
                      <div className="pd-between">
                        <NestedTooltip content={buildInstitutionTooltip(inst, lvl)}>
                          <div className="pd-row-md u-min-w-0 u-help">
                            <InstitutionTierBadge instId={inst.id} stance={tier.stance} />
                            <div className="u-min-w-0">
                              <div className="pd-row-tight">
                                <span className="inst-name-lbl">{inst.name}</span>
                                <span className={`badge pd-badge-sm ${badgeCls}`}>
                                  Lv.{lvl}
                                </span>
                                <span className="muted num pd-muted-xs">
                                  £{tier.weeklyUpkeep}/wk
                                </span>
                              </div>
                              <div
                                className={`nt-term inst-tier-title ${tier.stance === 'totalitarian' || tier.stance === 'stern' ? 'is-stern' : ''}`}
                              >
                                {tier.name}
                              </div>
                            </div>
                          </div>
                        </NestedTooltip>

                        <div className="pd-row-tight u-shrink-0">
                          <NestedTooltip
                            content={buildInstitutionTooltip(inst, lvl, Math.max(0, lvl - 1))}
                          >
                            <button
                              type="button"
                              className="btn btn-xs"
                              disabled={lvl <= 0}
                              onClick={() => setLvl(lvl - 1)}
                              aria-label={`Decrease ${inst.name}`}
                            >
                              −
                            </button>
                          </NestedTooltip>
                          <NestedTooltip
                            content={buildInstitutionTooltip(inst, lvl, Math.min(5, lvl + 1))}
                          >
                            <button
                              type="button"
                              className="btn btn-xs btn-primary"
                              disabled={lvl >= 5}
                              onClick={() => setLvl(lvl + 1)}
                              aria-label={`Increase ${inst.name}`}
                            >
                              +
                            </button>
                          </NestedTooltip>
                        </div>
                      </div>

                      <div className="badge-row pd-row-tight">
                        {tier.effects.map((eff) => (
                          <span
                            key={eff.label}
                            className={`badge pd-badge-sm ${eff.warning ? 'badge-terracotta' : eff.positive ? 'badge-sage' : ''}`}
                          >
                            {eff.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Cabinet */}
            <div className="card">
              <div className="card-title">
                <span className="pd-row">
                  <span className="pd-icon-badge">
                    <UiIcon name="cabinet" size={22} tone="brass" />
                  </span>
                  <span>Active Cabinet</span>
                </span>
              </div>
              <div className="col-gap-sm">
                {CABINET_ROLES.map((slot) => {
                  const leader = cabinet.find((l) => l.role === slot.key);
                  return (
                    <NestedTooltip
                      key={slot.key}
                      content={{
                        title: `${slot.label}: ${leader ? leader.name : 'Vacant'}`,
                        value: leader ? `Age ${leader.age}` : 'Empty Seat',
                        description: leader
                          ? 'Cabinet ratings boost tax collection, trade profits, and army combat power.'
                          : 'Hire a candidate from the Talent Pool to fill this ministry.',
                        rows: leader
                          ? [
                              { label: 'Administration', value: `${leader.admin}/10`, tone: leader.admin >= 7 ? 'pos' : 'neutral' },
                              { label: 'Finance', value: `${leader.econ}/10`, tone: leader.econ >= 7 ? 'pos' : 'neutral' },
                              { label: 'Diplomacy & Trade', value: `${leader.diplo}/10`, tone: leader.diplo >= 7 ? 'pos' : 'neutral' },
                              { label: 'Military Command', value: `${leader.military}/10`, tone: leader.military >= 7 ? 'pos' : 'neutral' },
                            ]
                          : undefined,
                      }}
                    >
                      <div className="building-card u-full-w">
                        <div className="pd-between">
                          <div>
                            <div className="muted pd-kicker">
                              {slot.label}
                            </div>
                            <div className="pd-title-sm">
                              {leader ? leader.name : 'Vacant'}
                            </div>
                          </div>
                          {leader && (
                            <div className="pd-row-tight">
                              <span className="badge badge-plum pd-badge-md">
                                <IgEmblem igId={leader.igId} size={24} />
                                <span>{igDisplayName(leader.igId)}</span>
                              </span>
                              <span className="badge num pd-badge-sm">
                                Age {leader.age}
                              </span>
                            </div>
                          )}
                        </div>
                        {leader && (
                          <div className="pol-skill-row pd-mt-1">
                            <SkillBar label="Admin" value={leader.admin} tone="adm" />
                            <SkillBar label="Finance" value={leader.econ} tone="fin" />
                            <SkillBar label="Trade" value={leader.diplo} tone="trd" />
                            <SkillBar label="Military" value={leader.military} tone="mil" />
                          </div>
                        )}
                      </div>
                    </NestedTooltip>
                  );
                })}
              </div>
            </div>

            {/* Universal Talent Pool */}
            <div className="card card-brass">
              <div className="card-title">
                <span className="pd-row">
                  <span className="pd-icon-badge">
                    <UiIcon name="population" size={22} tone="brass" />
                  </span>
                  <span>Talent Pool</span>
                </span>
                <span className="badge badge-brass num">{pool.length}</span>
              </div>
              {pool.length === 0 ? (
                <div className="empty-state pol-card-compact">
                  No candidates waiting. Expand Universities or adopt Meritocratic Civil Service.
                </div>
              ) : (
                <div className="col-gap-sm">
                  {pool.map((cand) => (
                    <div key={cand.leaderId} className="building-card">
                      <div className="pd-between">
                        <div>
                          <strong className="pd-muted-md">{cand.name}</strong>{' '}
                          <span className="muted pd-muted-xs">
                            ({IDEOLOGIES[cand.ideologyId]?.name ?? 'Moderate'}, {cand.age})
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          onClick={() =>
                            sendCommand({
                              op: CommandOpcode.HirePoolLeader,
                              countryId: playerCountryId,
                              leaderId: cand.leaderId,
                            })
                          }
                        >
                          Hire
                        </button>
                      </div>
                      <div className="pol-skill-row">
                        <SkillBar label="ADM" value={cand.admin} tone="adm" />
                        <SkillBar label="FIN" value={cand.econ} tone="fin" />
                        <SkillBar label="TRD" value={cand.diplo} tone="trd" />
                        <SkillBar label="MIL" value={cand.military} tone="mil" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
});
