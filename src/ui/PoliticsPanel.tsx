import { memo, useState, type CSSProperties } from 'react';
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
import type { LeaderBeliefInfo } from '../types/sim.ts';
import type { VarnView } from '../types/simV9.ts';
import {
  fmtPct,
  openEntityRef,
  pushToast,
  sendCommand,
  setGovernmentCoalition,
  setInstitutionLocal,
  useStoreSlice,
} from '../store/gameStore.ts';
import { AtlasButton } from './AtlasButton.tsx';
import { openLeaderDossier } from './EntityInspectorModal.tsx';
import { NestedTooltip, type TooltipContent, type TooltipRow } from './NestedTooltip.tsx';

const CABINET_ROLES: readonly { code: number; key: string; label: string }[] = [
  { code: 0, key: 'ruler', label: 'Head of State' },
  { code: 1, key: 'chancellor', label: 'Chancellor' },
  { code: 2, key: 'treasurer', label: 'Finance Minister' },
  { code: 3, key: 'marshal', label: 'Chief General' },
  { code: 4, key: 'admiral', label: 'Grand Admiral' },
];

/** Unique custom vector medallion per Interest Group (0..7). */
function IgEmblem({ igId, size = 28 }: { igId: number; size?: number }) {
  const def = INTEREST_GROUPS[igId];
  const bg = def?.color ?? '#7a624a';

  let glyph: React.ReactNode;
  switch (igId) {
    case 0: // Landowners — Coronet / Manor Tower
      glyph = (
        <path
          d="M6 17h12v2H6v-2zm0-2L4.5 8.5l4.2 3L12 6.5l3.3 5 4.2-3L18 15H6z"
          fill="#fbf5e8"
        />
      );
      break;
    case 1: // Industrialists — Cogwheel & Smokestack
      glyph = (
        <g fill="#fbf5e8">
          <path d="M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 6.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />
          <path d="M11 4h2v2.4h-2zM11 17.6h2V20h-2zM4 11h2.4v2H4zM17.6 11H20v2h-2.4zM6.2 6.2l1.7 1.7-1.4 1.4-1.7-1.7zM16.1 16.1l1.7 1.7-1.4 1.4-1.7-1.7zM16.1 7.9l1.7-1.7 1.4 1.4-1.7 1.7zM6.2 17.8l1.7-1.7 1.4 1.4-1.7 1.7z" />
        </g>
      );
      break;
    case 2: // Trade Unions — Hammer & Anvil/Gear
      glyph = (
        <path
          d="M5 16h14v2.5H5V16zm2-1.5l1.2-3.2h7.6l1.2 3.2H7zm4.5-9.5h5v2.4h-2v3h-2.2v-3h-2.4L11.5 5z"
          fill="#fbf5e8"
        />
      );
      break;
    case 3: // Intelligentsia — Quill & Compass Dividers
      glyph = (
        <path
          d="M18.8 5.2c-4.5.4-8.4 3.4-10.3 7.8l-.9 2.3-2.1 2.7 1.3 1 2.1-2.5 2.4-.8c4.4-1.9 7.3-5.8 7.5-10.5zm-7.8 9.2l-1.3.4.5-1.3c1.3-2.9 3.6-5 6.4-5.9-.9 2.9-2.8 5.4-5.6 6.8z"
          fill="#fbf5e8"
        />
      );
      break;
    case 4: // Petite Bourgeoisie — Merchant Scales
      glyph = (
        <path
          d="M11 5h2v2h5v1.6h-1.2l2.1 4.9a2.8 2.8 0 0 1-5.4 0l2.1-4.9H13v8.4h3.5V19h-9v-2H11V8.6H8.4l2.1 4.9a2.8 2.8 0 0 1-5.4 0l2.1-4.9H6V7h5V5z"
          fill="#fbf5e8"
        />
      );
      break;
    case 5: // Rural Folk — Wheat Sheaf
      glyph = (
        <path
          d="M11.3 19.5V5.2h1.4v14.3h-1.4zM11 8.5C8.5 8 7.2 6.5 7 4.7c2 .4 3.5 1.7 4 3.8zm2 0c.5-2.1 2-3.4 4-3.8-.2 1.8-1.5 3.3-4 3.8zm-2 4.1c-2.5-.5-3.8-2-4-3.8 2 .4 3.5 1.7 4 3.8zm2 0c.5-2.1 2-3.4 4-3.8-.2 1.8-1.5 3.3-4 3.8zm-2 4.1c-2.4-.5-3.6-1.9-3.8-3.6 1.9.4 3.3 1.6 3.8 3.6zm2 0c.5-2 1.9-3.2 3.8-3.6-.2 1.7-1.4 3.1-3.8 3.6z"
          fill="#fbf5e8"
        />
      );
      break;
    case 6: // Armed Forces — Crossed Sabers
      glyph = (
        <path
          d="M5.4 6.8L6.8 5.4 13 11.6l5.6-5.6 1.4 1.4-5.6 5.6 3.1 3.1-1.4 1.4-3.1-3.1-3.1 3.1-1.4-1.4 3.1-3.1-6.2-6.2zm-.4 9.7l2.5-2.5 1.4 1.4-2.5 2.5-1.4-1.4z"
          fill="#fbf5e8"
        />
      );
      break;
    case 7: // Traditionalists — Cathedral Arch & Bell
    default:
      glyph = (
        <path
          d="M12 4.5a5 5 0 0 0-5 5v4.6L5.5 16v1.2h13V16L17 14.1V9.5a5 5 0 0 0-5-5zm-1.8 13.7a2 2 0 0 0 3.6 0h-3.6z"
          fill="#fbf5e8"
        />
      );
      break;
  }

  return (
    <span
      className="ig-emblem-medallion"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 35% 30%, ${bg}, #241911 135%)`,
      }}
      aria-hidden="true"
    >
      <svg width={Math.round(size * 0.72)} height={Math.round(size * 0.72)} viewBox="0 0 24 24">
        {glyph}
      </svg>
    </span>
  );
}

function EnactmentRing({ progress, chance }: { progress: number; chance: number }) {
  const r = 28;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progress));
  const dash = clamped * circ;
  const stage = Math.min(3, Math.floor(clamped * 3) + 1);

  return (
    <svg width={70} height={70} viewBox="0 0 70 70" style={{ flexShrink: 0 }}>
      <circle cx={35} cy={35} r={r} fill="none" stroke="rgba(74,53,36,0.2)" strokeWidth={6} />
      <circle
        cx={35}
        cy={35}
        r={r}
        fill="none"
        stroke="#9d7738"
        strokeWidth={6}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 35 35)"
      />
      <text
        x={35}
        y={32}
        textAnchor="middle"
        fill="#241a12"
        fontSize={12}
        fontWeight={700}
        fontFamily="ui-monospace, monospace"
      >
        {Math.round(chance * 100)}%
      </text>
      <text
        x={35}
        y={45}
        textAnchor="middle"
        fill="#574434"
        fontSize={8}
        fontFamily="system-ui, sans-serif"
      >
        STAGE {stage}/3
      </text>
    </svg>
  );
}

function SkillBar({ label, value, color }: { label: string; value: number; color: string }) {
  const pct = Math.max(0, Math.min(100, (value / 10) * 100));
  return (
    <div style={{ flex: 1 }}>
      <div className="row-between" style={{ fontSize: 9 }}>
        <span className="muted">{label}</span>
        <span className="num">{value}</span>
      </div>
      <div className="meter" style={{ height: 4 }}>
        <div className="meter-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

function stanceStyle(stance: InstitutionStance): { bg: string; border: string; badgeCls: string } {
  switch (stance) {
    case 'free':
      return { bg: '#2c6b4f', border: '#1d4c37', badgeCls: 'badge-sage' };
    case 'civic':
      return { bg: '#215670', border: '#153a4d', badgeCls: 'badge-cobalt' };
    case 'structured':
      return { bg: '#916d2d', border: '#664a1a', badgeCls: 'badge-brass' };
    case 'stern':
      return { bg: '#7d3b26', border: '#522214', badgeCls: 'badge-ochre' };
    case 'totalitarian':
      return { bg: '#6e1919', border: '#380b0b', badgeCls: 'badge-terracotta' };
    default:
      return { bg: '#6a5d4e', border: '#463d33', badgeCls: '' };
  }
}

function LawCategoryEmblem({ catId }: { catId: number }) {
  const palette: Record<number, { bg: string; border: string }> = {
    0: { bg: '#6e2024', border: '#461215' },
    1: { bg: '#264d78', border: '#173252' },
    2: { bg: '#256140', border: '#163d28' },
    3: { bg: '#20636e', border: '#123e46' },
    4: { bg: '#8f6920', border: '#5c4211' },
    5: { bg: '#3c4373', border: '#24294a' },
    6: { bg: '#8a4326', border: '#572814' },
    7: { bg: '#5a6e2d', border: '#38461a' }, // Land & Estates
    8: { bg: '#6b3e6e', border: '#442447' }, // Church & State
    9: { bg: '#7a2626', border: '#4d1414' }, // Army & Conscription
    10: { bg: '#2c5b6e', border: '#1a3946' }, // Press & Speech
    11: { bg: '#735128', border: '#4a3216' }, // Serfdom & Freedom
    12: { bg: '#2d5c4e', border: '#1a3b31' }, // Education & Schools
    13: { bg: '#265378', border: '#15334d' }, // Overseas Policy
    14: { bg: '#825634', border: '#52341d' }, // Public Relief
    15: { bg: '#8c6b24', border: '#594213' }, // Banking & Credit
  };
  const pal = palette[catId] ?? palette[0];
  let glyph: React.ReactNode;
  switch (catId % 7) {
    case 0:
      glyph = <path d="M3.5 14h13l1-7-4 2.8L10 4.5 6.5 9.8l-4-2.8 1 7zM4 16h12" fill="none" stroke="#fbf5e8" strokeWidth="1.45" strokeLinejoin="round" />;
      break;
    case 1:
      glyph = (
        <g fill="none" stroke="#fbf5e8" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="8.5" width="12" height="7.5" rx="1" />
          <path d="M7.5 8.5V4.5h5v4M6.5 11.5h7" />
        </g>
      );
      break;
    case 2:
      glyph = (
        <g fill="none" stroke="#fbf5e8" strokeWidth="1.45" strokeLinecap="round">
          <circle cx="10" cy="10" r="3.6" />
          <path d="M10 3.8v2M10 14.2v2M3.8 10h2M14.2 10h2M5.6 5.6l1.4 1.4M13 13l1.4 1.4M14.4 5.6L13 7M7 13l-1.4 1.4" />
        </g>
      );
      break;
    case 3:
      glyph = (
        <g fill="none" stroke="#fbf5e8" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 13.5h13L15 16.5H5l-1.5-3z" />
          <path d="M10 4v9.5M10 4.5l5 7H10" />
        </g>
      );
      break;
    case 4:
      glyph = (
        <g fill="none" stroke="#fbf5e8" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 3.5v13M6.5 16.5h7M4.5 6.5h11" />
          <path d="M4.5 6.5L3 11a2 2 0 0 0 3 0l-1.5-4.5zM15.5 6.5L14 11a2 2 0 0 0 3 0l-1.5-4.5z" />
        </g>
      );
      break;
    case 5:
      glyph = (
        <g fill="none" stroke="#fbf5e8" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15.5 4c-3.5.5-6.4 2.8-7.7 6.2l-1.1 3.1-1.9 1.9 1.9-.9 3.1-1.1c3.4-1.3 5.7-4.2 6.2-7.7z" />
          <path d="M8 12l4.5-4.5" />
        </g>
      );
      break;
    default:
      glyph = (
        <path d="M10 3.5L4.5 5.8v4.5c0 3.4 2.4 5.4 5.5 6.4 3.1-1 5.5-3 5.5-6.4V5.8L10 3.5z" fill="none" stroke="#fbf5e8" strokeWidth="1.45" strokeLinejoin="round" />
      );
      break;
  }

  return (
    <span
      className="law-cat-emblem"
      style={{
        background: `linear-gradient(180deg, ${pal.bg}, ${pal.border})`,
        borderColor: pal.border,
      }}
      aria-hidden="true"
    >
      <svg width={14} height={14} viewBox="0 0 20 20">
        {glyph}
      </svg>
    </span>
  );
}

const CHAMBER_PALETTE = ['#3b70a3', '#9d7738', '#599869', '#8a639d', '#c85a4a', '#3f8f96'];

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

function LawOptionGlyph({ catId, optIdx }: { catId: number; optIdx: number }) {
  return (
    <svg
      width={11}
      height={11}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, opacity: 0.85 }}
      aria-hidden="true"
    >
      {catId === 0 ? (
        optIdx <= 2 ? (
          <path d="M2.5 11.5h11l.8-5.5-3.2 2.2L8 4 4.9 8.2 1.7 6l.8 5.5z" />
        ) : (
          <path d="M3 13h10M4.5 13V7h7v6M2.5 7L8 3.5 13.5 7" />
        )
      ) : catId === 1 ? (
        <path d="M3 7h10v6H3V7zM5.5 7V4h5v3" />
      ) : catId === 2 ? (
        <circle cx={8} cy={8} r={4.5} />
      ) : catId === 3 ? (
        <path d="M2.5 11h11l-1 2.5h-9l-1-2.5zM8 3v8M8 3.5l4 5.5H8" />
      ) : catId === 4 ? (
        <path d="M8 2.5v11M5 13.5h6M3.5 5.5h9" />
      ) : catId === 5 ? (
        <path d="M12.5 3.5c-2.8.5-5 2.4-6 5.2l-1 2.8 2.8-1c2.8-1 4.7-3.2 5.2-6z" />
      ) : (
        <path d="M8 2.5l4.5 2v3.5c0 2.6-1.9 4.3-4.5 5.2C5.4 12.3 3.5 10.6 3.5 8V4.5l4.5-2z" />
      )}
    </svg>
  );
}

function InstitutionTierIcon({ instId, stance }: { instId: number; stance: InstitutionStance }) {
  const st = stanceStyle(stance);
  let glyph: React.ReactNode;
  if (instId === 2 && (stance === 'stern' || stance === 'totalitarian')) {
    // Watching panopticon eye for secret police / 1984 surveillance
    glyph = (
      <g fill="none" stroke="#fbf5e8" strokeWidth="1.5">
        <path d="M2.5 10C4.6 6.2 7.2 4.8 10 4.8s5.4 1.4 7.5 5.2c-2.1 3.8-4.7 5.2-7.5 5.2S4.6 13.8 2.5 10z" />
        <circle cx="10" cy="10" r="2.3" fill="#fbf5e8" />
      </g>
    );
  } else if (instId === 4 && (stance === 'stern' || stance === 'totalitarian')) {
    // Iron fortress gate for occupational directorate / assimilation
    glyph = (
      <path d="M3 16V6h3v2h2V6h4v2h2V6h3v10h-4v-4.5a3 3 0 0 0-6 0V16H3z" fill="#fbf5e8" />
    );
  } else if (instId === 0) {
    // Open book for Education
    glyph = (
      <path d="M3.5 5.5C6 4.8 8.2 5.2 10 6.5c1.8-1.3 4-1.7 6.5-1v9.5c-2.4-.7-4.5-.3-6.5 1-2-1.3-4.1-1.7-6.5-1V5.5z" fill="#fbf5e8" />
    );
  } else if (instId === 1) {
    // Medical cross for Healthcare
    glyph = (
      <path d="M8 3.5h4V8h4.5v4H12v4.5H8V12H3.5V8H8V3.5z" fill="#fbf5e8" />
    );
  } else if (instId === 2) {
    // Scales of civic justice for free/impartial law enforcement
    glyph = (
      <path d="M9.2 4h1.6v1.6h4.2v1.3h-1l1.6 3.7a2.1 2.1 0 0 1-4.1 0l1.6-3.7h-2.3v7.4h2.8V16H6.4v-1.7h2.8V6.9H6.9l1.6 3.7a2.1 2.1 0 0 1-4.1 0L6 6.9H5V5.6h4.2V4z" fill="#fbf5e8" />
    );
  } else if (instId === 3) {
    // Hearth / helping hands shield for Welfare
    glyph = (
      <path d="M10 16.5S4 12.6 4 8.2a3.5 3.5 0 0 1 6-2.4 3.5 3.5 0 0 1 6 2.4c0 4.4-6 8.3-6 8.3z" fill="#fbf5e8" />
    );
  } else {
    // Civic dome / hall for Home Affairs
    glyph = (
      <path d="M4 15.5h12V17H4v-1.5zm1-1V9.5h2v5H5zm4 0V9.5h2v5H9zm4 0V9.5h2v5h-2zM3.5 8.5L10 4l6.5 4.5h-13z" fill="#fbf5e8" />
    );
  }

  return (
    <span
      style={{
        width: 26,
        height: 26,
        borderRadius: 3,
        background: `linear-gradient(180deg, ${st.bg}, ${st.border})`,
        border: `1px solid ${st.border}`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <svg width={16} height={16} viewBox="0 0 20 20">
        {glyph}
      </svg>
    </span>
  );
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
      value: `${costDelta >= 0 ? '+' : '-'}£${Math.abs(costDelta)}/wk`,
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
  const instLevels = useStoreSlice((s) => s.prefs.institutions);
  const igDisplayName = (igId: number) =>
    igId === 1 && techLevel < 2
      ? 'Mercantile Guilds'
      : (INTEREST_GROUPS[igId]?.name ?? `IG ${igId}`);

  const [selectedIgId, setSelectedIgId] = useState<number | null>(null);
  const [homeAffairsLvl, setHomeAffairsLvl] = useState<number>(2);
  const [lawDomain, setLawDomain] = useState<LawDomainId | 'all'>('power');
  const [highlightedLawId, setHighlightedLawId] = useState<number | null>(null);
  const liveVarn = useStoreSlice(
    (s) => (s as unknown as { varnView?: VarnView | null }).varnView ?? null,
  );

  if (!politics) {
    return <div className="empty-state">Waiting for Council Chamber snapshot…</div>;
  }

  const toPct100 = (v: number) => Math.round(Math.abs(v) <= 1.001 ? v * 100 : v);
  const legPct = Math.max(0, Math.min(100, toPct100(politics.legitimacy)));
  const legColor =
    legPct >= 70
      ? 'var(--laurel)'
      : legPct >= 45
        ? 'var(--ochre)'
        : 'var(--oxblood)';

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

  const activeEnact = politics.activeEnactment;
  const activeCat = activeEnact ? LAW_GROUPS_16[activeEnact.category] ?? LAW_CATEGORIES[activeEnact.category] : null;
  const activeLaw = activeCat && activeEnact ? activeCat.options[activeEnact.targetLaw] : null;
  const varn: VarnView =
    liveVarn && liveVarn.countryId === playerCountryId
      ? liveVarn
      : buildFallbackVarnView(playerCountryId, politics.laws, legPct, politics.igs);

  const visibleLawGroups =
    lawDomain === 'all'
      ? LAW_GROUPS_16
      : LAW_GROUPS_16.filter((g) => g.domain === lawDomain);

  const jumpToLaw = (lawCatId: number) => {
    const grp = LAW_GROUPS_16[lawCatId];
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

  const govIgs = politics.igs
    .filter((ig) => ig.inGovernment)
    .sort((a, b) => b.clout - a.clout);
  const oppIgs = politics.igs
    .filter((ig) => !ig.inGovernment)
    .sort((a, b) => b.clout - a.clout);

  const govClout = govIgs.reduce((acc, ig) => acc + ig.clout, 0);
  const oppClout = Math.max(0, 1 - govClout);

  const selectedIg =
    selectedIgId !== null
      ? politics.igs.find((g) => g.igId === selectedIgId) ?? null
      : null;
  const selectedIgDef = selectedIg ? INTEREST_GROUPS[selectedIg.igId] : null;
  const selectedIdeo = selectedIg ? IDEOLOGIES[selectedIg.ideologyId] : null;

  const allLeaders = [...cabinet, ...pool];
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

  const gridStyle = { '--folio-cols': '1.08fr 1.24fr 0.96fr' } as CSSProperties;

  const renderIgTile = (ig: (typeof politics.igs)[number]) => {
    const def = INTEREST_GROUPS[ig.igId];
    const displayName = igDisplayName(ig.igId);
    const apprCls =
      ig.approval >= 5 ? 'badge-sage' : ig.approval <= -5 ? 'badge-terracotta' : 'badge-ochre';
    const ldr = ig.leader;
    const pIdeo = ldr ? getPersonalIdeology(ldr.personalIdeologyId) : null;
    const backs = ldr?.supportsLaws?.[0] ?? pIdeo?.supports[0] ?? null;
    const opposes = ldr?.opposesLaws?.[0] ?? pIdeo?.opposes[0] ?? null;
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
          <IgEmblem igId={ig.igId} size={26} />
          <div className="ig-tile-meta">
            <div className="ig-tile-name">{displayName}</div>
            <div className="ig-tile-nums">
              <span className="num ig-tile-clout">{fmtPct(ig.clout)}</span>
              <span className={`badge num ${apprCls}`} style={{ fontSize: 9, padding: '0 4px' }}>
                {ig.approval >= 0 ? '+' : ''}
                {ig.approval.toFixed(0)}
              </span>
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
              {pIdeo.icon} {pIdeo.name}
            </button>
          </div>
        )}
        {(backs || opposes) && (
          <div className="badge-row" style={{ gap: 2 }}>
            {backs && (
              <span className="badge badge-sage" style={{ fontSize: 8.5, padding: '0 4px', minHeight: 14 }}>
                ▲ {backs}
              </span>
            )}
            {opposes && (
              <span className="badge badge-terracotta" style={{ fontSize: 8.5, padding: '0 4px', minHeight: 14 }}>
                ▼ {opposes}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="folio-grid-3" style={gridStyle}>
      {/* COL 1: Progressive Disclosure — Layer 1 Summary Tiles OR Layer 2 Dedicated IG Dossier */}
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
                ← All Groups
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
                    <IgEmblem igId={g.id} size={22} />
                  </button>
                ))}
              </div>
            </div>

            {/* Sovereign IG Header Card */}
            <div className="card card-brass">
              <div className="row-center" style={{ gap: 10, marginBottom: 7 }}>
                <IgEmblem igId={selectedIg.igId} size={44} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row-between" style={{ gap: 4 }}>
                    <strong style={{ fontFamily: 'var(--font-display)', fontSize: 17 }}>
                      {selectedIgDef.name}
                    </strong>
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
                  <div className="badge-row" style={{ marginTop: 3 }}>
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

              <div className="muted" style={{ fontSize: 11, marginBottom: 8, lineHeight: 1.38 }}>
                {selectedIgDef.description}
              </div>

              <button
                type="button"
                className={`btn ${selectedIg.inGovernment ? 'btn-danger' : 'btn-sage'}`}
                style={{ width: '100%' }}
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
            </div>

            {/* IG Leader Card (with Personal Ideology & clickable Leader Dossier) */}
            <div className="card">
              <div className="card-title">
                <span>Faction Leader</span>
                {(selectedIg.leader || selectedLeader) && (
                  <span className="badge num" style={{ fontSize: 9.5 }}>
                    Age {selectedIg.leader?.age ?? selectedLeader?.age}
                  </span>
                )}
              </div>
              {selectedIg.leader ? (() => {
                const ldr = selectedIg.leader;
                const pIdeo = getPersonalIdeology(ldr.personalIdeologyId);
                return (
                  <div className="col-gap-sm">
                    <div className="row-between" style={{ gap: 6 }}>
                      <div style={{ minWidth: 0 }}>
                        <button
                          type="button"
                          className="atlas-inline-link"
                          style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700 }}
                          onClick={() => openBeliefLeader(ldr, selectedIg.igId)}
                        >
                          {ldr.name} ›
                        </button>
                        <div className="muted" style={{ fontSize: 10 }}>
                          {pIdeo.shortSummary}
                        </div>
                      </div>
                      <span className="ideo-pill" style={{ background: pIdeo.color, fontSize: 9.5, padding: '2px 6px' }}>
                        {pIdeo.icon} {pIdeo.name}
                      </span>
                    </div>
                    <div className="badge-row" style={{ gap: 3 }}>
                      {(ldr.supportsLaws.length > 0 ? ldr.supportsLaws : pIdeo.supports).slice(0, 3).map((s) => (
                        <span key={s} className="badge badge-sage" style={{ fontSize: 9 }}>▲ {s}</span>
                      ))}
                      {(ldr.opposesLaws.length > 0 ? ldr.opposesLaws : pIdeo.opposes).slice(0, 2).map((o) => (
                        <span key={o} className="badge badge-terracotta" style={{ fontSize: 9 }}>▼ {o}</span>
                      ))}
                    </div>
                    {selectedLeader && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <SkillBar label="ADM" value={selectedLeader.admin} color="#1f4c66" />
                        <SkillBar label="FIN" value={selectedLeader.econ} color="#9d7738" />
                        <SkillBar label="TRD" value={selectedLeader.diplo} color="#2b6b70" />
                        <SkillBar label="MIL" value={selectedLeader.military} color="#8c241d" />
                      </div>
                    )}
                  </div>
                );
              })() : selectedLeader ? (
                <div className="col-gap-sm">
                  <div className="row-between">
                    <div>
                      <strong style={{ fontFamily: 'var(--font-display)', fontSize: 14 }}>
                        {selectedLeader.name}
                      </strong>
                      <div className="muted" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                        {selectedLeader.role.replace('_', ' ')} ·{' '}
                        {IDEOLOGIES[selectedLeader.ideologyId]?.name ?? 'Moderate'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <SkillBar label="ADM" value={selectedLeader.admin} color="#1f4c66" />
                    <SkillBar label="FIN" value={selectedLeader.econ} color="#9d7738" />
                    <SkillBar label="TRD" value={selectedLeader.diplo} color="#2b6b70" />
                    <SkillBar label="MIL" value={selectedLeader.military} color="#8c241d" />
                  </div>
                </div>
              ) : (
                <div className="muted" style={{ fontSize: 11 }}>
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
                <div className="section-label">Endorses (▲)</div>
                <div className="badge-row" style={{ marginBottom: 6 }}>
                  {LAW_CATEGORIES.map((cat) => {
                    const idx = selectedIdeo.preferredLaws[cat.id];
                    const opt = idx >= 0 ? cat.options[idx] : null;
                    if (!opt) return null;
                    return (
                      <button
                        key={`pref-${cat.id}`}
                        type="button"
                        className="badge badge-sage"
                        style={{ cursor: 'pointer' }}
                        onClick={() => openEntityRef({ kind: 'law', categoryId: cat.id })}
                        title={`Inspect ${cat.name} statute`}
                      >
                        ▲ {opt.name}
                      </button>
                    );
                  })}
                </div>
                <div className="section-label">Opposes (▼)</div>
                <div className="badge-row">
                  {LAW_CATEGORIES.map((cat) => {
                    const idx = selectedIdeo.opposedLaws[cat.id];
                    const opt = idx >= 0 ? cat.options[idx] : null;
                    if (!opt) return null;
                    return (
                      <button
                        key={`opp-${cat.id}`}
                        type="button"
                        className="badge badge-terracotta"
                        style={{ cursor: 'pointer' }}
                        onClick={() => openEntityRef({ kind: 'law', categoryId: cat.id })}
                        title={`Inspect ${cat.name} statute`}
                      >
                        ▼ {opt.name}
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
                  <div className="row-between">
                    <strong>{selectedIgDef.traits.loyal.name}</strong>
                    <span className="badge badge-sage" style={{ fontSize: 9 }}>
                      {selectedIg.approval >= 5 ? 'ACTIVE (+5)' : 'Needs +5'}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 10.5 }}>
                    {selectedIgDef.traits.loyal.effect}
                  </div>
                </div>
                <div
                  className={`ig-trait-card ${selectedIg.approval <= -5 ? 'trait-active-angry' : 'trait-inactive'}`}
                >
                  <div className="row-between">
                    <strong>{selectedIgDef.traits.angry.name}</strong>
                    <span className="badge badge-terracotta" style={{ fontSize: 9 }}>
                      {selectedIg.approval <= -5 ? 'ACTIVE (-5)' : 'Triggers ≤ -5'}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 10.5 }}>
                    {selectedIgDef.traits.angry.effect}
                  </div>
                </div>
              </div>
            </div>

            {/* Constituent Professions */}
            <div className="card">
              <div className="card-title">
                <span>Constituent Professions</span>
                <span className="muted" style={{ fontSize: 10 }}>Click any stratum</span>
              </div>
              <div className="badge-row">
                {constituentProfs.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`badge ${p.primaryIg === selectedIg.igId ? 'badge-brass' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => openEntityRef({ kind: 'pop', professionId: p.id })}
                    title={`Inspect ${p.name} statistics, assets, consumption & opinion`}
                  >
                    {p.name}
                    {p.primaryIg === selectedIg.igId ? ' ★' : ''} ›
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* TOP OF COL 1: Government Legitimacy Breakdown + One-Click Top-3 Coalitions (Zero Scroll!) */}
            <div className="card">
              <div className="row-between" style={{ marginBottom: 4 }}>
                <span className="card-title" style={{ margin: 0, border: 'none', padding: 0 }}>
                  Government Legitimacy
                </span>
                <span className="num" style={{ color: legColor, fontWeight: 700, fontSize: 14 }}>
                  {legPct}%
                </span>
              </div>
              <div className="meter" style={{ height: 7, marginBottom: 6 }}>
                <div
                  className="meter-fill"
                  style={{ width: `${legPct}%`, background: legColor }}
                />
              </div>
              {legBreakdown.length > 0 ? (
                <div className="badge-row" style={{ gap: 3, marginBottom: 5 }}>
                  {legBreakdown.map((f) => {
                    const pct = toPct100(f.delta);
                    const cls = pct > 0 ? 'badge-sage' : pct < 0 ? 'badge-terracotta' : '';
                    return (
                      <span key={f.label} className={`badge num ${cls}`} style={{ fontSize: 9 }} title={f.hint}>
                        {f.label} {pct >= 0 ? '+' : ''}
                        {pct}%
                      </span>
                    );
                  })}
                </div>
              ) : (
                <div className="row-between" style={{ fontSize: 10, marginBottom: 5 }}>
                  <span className="badge badge-sage num">Gov {fmtPct(govClout)}</span>
                  <span className="badge num">Opp {fmtPct(oppClout)}</span>
                </div>
              )}
              <div className="muted" style={{ fontSize: 10, lineHeight: 1.25 }}>
                {legActionHint}
              </div>
            </div>

            {/* One-Click "Choose Government" — Top 3 Distinct Recommended Coalitions */}
            {recommendedGovs.length > 0 && (
              <div className="card card-brass">
                <div className="card-title">
                  <span>Choose Government (Top 3)</span>
                  <span className="badge badge-brass num">{recommendedGovs.length}</span>
                </div>
                <div className="coalition-rec-list">
                  {recommendedGovs.map((rec) => {
                    const predPct = toPct100(rec.legitimacy);
                    const deltaPct = toPct100(rec.deltaLegitimacy);
                    return (
                      <div
                        key={rec.coalitionMask}
                        className={`coalition-rec-card ${rec.isCurrent ? 'is-current' : ''}`}
                      >
                        <div className="row-between" style={{ gap: 6 }}>
                          <div className="row-center" style={{ gap: 4 }}>
                            <strong className="num" style={{ fontSize: 12.5, color: predPct >= 65 ? 'var(--laurel)' : 'var(--ochre)' }}>
                              {predPct}% Legit.
                            </strong>
                            {!rec.isCurrent && deltaPct !== 0 && (
                              <span className={`badge num ${deltaPct > 0 ? 'badge-sage' : 'badge-terracotta'}`} style={{ fontSize: 9 }}>
                                {deltaPct > 0 ? '+' : ''}
                                {deltaPct}%
                              </span>
                            )}
                          </div>
                          {rec.isCurrent ? (
                            <span className="badge badge-sage" style={{ fontSize: 9.5 }}>
                              ✓ Current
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
                        <div className="badge-row" style={{ gap: 3 }}>
                          {rec.uniqueIgIds.map((igId) => {
                            const liveIg = politics.igs.find((g) => g.igId === igId);
                            const pIdeo = liveIg?.leader ? getPersonalIdeology(liveIg.leader.personalIdeologyId) : null;
                            return (
                              <span key={igId} className="badge" style={{ fontSize: 9, gap: 3 }}>
                                {igDisplayName(igId)}
                                {pIdeo ? ` · ${pIdeo.icon} ${pIdeo.name}` : ''}
                              </span>
                            );
                          })}
                        </div>
                        <div className="muted" style={{ fontSize: 9.5, lineHeight: 1.2 }}>
                          {rec.summary} · Clout {toPct100(rec.cloutPct)}%
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Living Chamber / Royal Court Bar + Coalition Strain + Party Leaders */}
            <div className="card card-brass">
              <div className="row-between" style={{ marginBottom: 4 }}>
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: 14 }}>
                  {varn.regimeNouns.chamber}
                </strong>
                <span className={`badge num ${varn.govMinority ? 'badge-terracotta' : 'badge-sage'}`}>
                  {varn.govSeats}/{varn.totalSeats} {varn.govMinority ? 'Minority' : 'Majority'}
                </span>
              </div>

              <div className="varn-chamber-bar" role="img" aria-label={`${varn.regimeNouns.chamber} seat balance`}>
                {varn.parties.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`varn-seat-seg ${p.inGov ? 'in-gov' : 'in-opp'}`}
                    style={{
                      width: `${Math.max(4, (p.seats / Math.max(1, varn.totalSeats)) * 100)}%`,
                      background: CHAMBER_PALETTE[idx % CHAMBER_PALETTE.length],
                    }}
                    title={`${p.name} (${p.inGov ? 'Government' : 'Opposition'}): ${p.seats} seats`}
                  />
                ))}
              </div>

              <div className="row-between" style={{ fontSize: 10, marginTop: 5, marginBottom: 6 }}>
                <span className="muted">
                  Coalition Strain:{' '}
                  <strong className={`num ${varn.coalitionStrain > 0.6 ? 'neg' : varn.coalitionStrain > 0.35 ? 'warn-txt' : 'pos'}`}>
                    {Math.round(varn.coalitionStrain * 100)}%
                  </strong>
                </span>
                <span className="muted num">
                  Next {varn.regimeNouns.assembly}: {varn.nextCongressWeeks}w
                </span>
              </div>

              <div className="row-between" style={{ gap: 4 }}>
                <AtlasButton
                  size="sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    sendCommand({
                      op: 41 as CommandOpcode,
                      countryId: playerCountryId,
                      partyId: varn.parties[0]?.id ?? 0,
                    } as unknown as Parameters<typeof sendCommand>[0]);
                    pushToast(`Called early ${varn.regimeNouns.assembly}`);
                  }}
                >
                  Call Early {varn.regimeNouns.assembly}
                </AtlasButton>
                <AtlasButton
                  size="sm"
                  variant="primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const topAxis = varn.topFlashpoints[0]?.axis ?? 8;
                    sendCommand({
                      op: 40 as CommandOpcode,
                      countryId: playerCountryId,
                      axis: topAxis,
                      pole: 1,
                    } as unknown as Parameters<typeof sendCommand>[0]);
                    pushToast('Sponsored press & pamphlets on top issue');
                  }}
                >
                  Sponsor Press
                </AtlasButton>
              </div>

              {/* Political Parties & Party Leaders with Personal Beliefs */}
              {politics.parties && politics.parties.length > 0 && (
                <div className="party-leader-list">
                  {politics.parties.slice(0, 4).map((party) => {
                    const pIdeo = getPersonalIdeology(party.leader.personalIdeologyId);
                    return (
                      <div key={party.partyId} className="party-leader-row">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="row-center" style={{ gap: 4 }}>
                            <strong style={{ fontSize: 10.5 }}>{party.name}</strong>
                            <span className={`badge num ${party.inGov ? 'badge-sage' : ''}`} style={{ fontSize: 8.5, padding: '0 4px', minHeight: 14 }}>
                              {party.seats} seats
                            </span>
                          </div>
                          <button
                            type="button"
                            className="ig-leader-link"
                            style={{ fontSize: 9.5 }}
                            onClick={() => openBeliefLeader(party.leader, party.dominantIgId, party.name)}
                          >
                            {party.leader.name} ({party.leader.age}) ›
                          </button>
                        </div>
                        <button
                          type="button"
                          className="ideo-pill ideo-pill-btn"
                          style={{ background: pIdeo.color }}
                          onClick={() => openBeliefLeader(party.leader, party.dominantIgId, party.name)}
                          title={`Inspect ${party.leader.name}'s ${pIdeo.name} beliefs`}
                        >
                          {pIdeo.icon} {pIdeo.name}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top 4-5 Live Flashpoints */}
            {varn.topFlashpoints.length > 0 && (
              <div className="card">
                <div className="card-title">
                  <span>Live Flashpoints</span>
                  <span className="badge badge-ochre num">{Math.min(5, varn.topFlashpoints.length)}</span>
                </div>
                <div className="col-gap-sm">
                  {varn.topFlashpoints.slice(0, 5).map((fp) => (
                    <div key={`${fp.axis}-${fp.lawCategory}`} className="varn-flashpoint">
                      <div className="row-between" style={{ gap: 4 }}>
                        <strong style={{ fontSize: 11 }}>{fp.label}</strong>
                        <span className="row-center" style={{ gap: 3 }}>
                          <span className={`badge num ${fp.intensity >= 0.65 ? 'badge-terracotta' : 'badge-ochre'}`} style={{ fontSize: 9 }}>
                            {Math.round(fp.intensity * 100)}%
                          </span>
                          <AtlasButton size="sm" variant="ghost" onClick={() => jumpToLaw(fp.lawCategory)}>
                            Law →
                          </AtlasButton>
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 10, lineHeight: 1.25 }}>
                        {fp.causeText}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Active Wings — compact 1-line bar when 0 so Government + Opposition tiles fit above the fold */}
            {varn.activeWings.length === 0 ? (
              <div className="card" style={{ padding: '5px 9px' }}>
                <div className="row-between" style={{ gap: 6, fontSize: 10.5 }}>
                  <span className="muted">
                    <strong>Active Wings:</strong> None splintering
                  </span>
                  <span className="badge num" style={{ fontSize: 9 }}>0</span>
                </div>
              </div>
            ) : (
            <div className="card">
              <div className="card-title">
                <span>Active Wings</span>
                <span className="badge num badge-terracotta">
                  {varn.activeWings.length}
                </span>
              </div>
                <div className="col-gap-sm">
                  {varn.activeWings.map((w) => {
                    const angerPct = Math.min(100, Math.round((w.anger / Math.max(1, w.maxAnger)) * 100));
                    return (
                      <div key={w.id} className="varn-wing-card">
                        <div className="row-between" style={{ gap: 4 }}>
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: 11 }}>{w.name}</strong>{' '}
                            {w.slur && (
                              <span className="muted" style={{ fontSize: 9.5, fontStyle: 'italic' }}>
                                (“{w.slur}”)
                              </span>
                            )}
                          </div>
                          <span className="num muted" style={{ fontSize: 9.5, flexShrink: 0 }}>
                            {Math.round(w.delegatesPct * 100)}% · {w.congressWeeksLeft}w
                          </span>
                        </div>
                        <div className="meter" style={{ height: 4, margin: '4px 0' }}>
                          <div
                            className="meter-fill"
                            style={{
                              width: `${angerPct}%`,
                              background: angerPct > 70 ? '#8c241d' : '#b37f32',
                            }}
                          />
                        </div>
                        <div className="row-between" style={{ gap: 4 }}>
                          <AtlasButton
                            size="sm"
                            style={{ flex: 1 }}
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
                            Fund Rival Wing
                          </AtlasButton>
                          <AtlasButton
                            size="sm"
                            variant="danger"
                            style={{ flex: 1 }}
                            onClick={() => {
                              sendCommand({
                                op: 42 as CommandOpcode,
                                countryId: playerCountryId,
                                wingId: w.id,
                              } as unknown as Parameters<typeof sendCommand>[0]);
                              pushToast(`Enforced discipline on ${w.name}`, 'warn');
                            }}
                          >
                            Discipline / Purge
                          </AtlasButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
            </div>
            )}

            {/* Active Enactment + Clean 2-Column IG Tile Grid */}

            {activeEnact && activeCat && activeLaw ? (
              <div className="card card-brass">
                <div className="row-between" style={{ gap: 8 }}>
                  <EnactmentRing progress={activeEnact.progress} chance={activeEnact.chance} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="muted" style={{ fontSize: 9.5, textTransform: 'uppercase', fontWeight: 700 }}>
                      Enacting {activeCat.name}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, fontFamily: 'var(--font-display)', marginBottom: 4 }}>
                      {activeLaw.name}
                    </div>
                    <div className="badge-row" style={{ gap: 3 }}>
                      <span className="badge badge-sage">Pass {fmtPct(pSuccess)}</span>
                      <span className="badge badge-teal">Adv {fmtPct(pAdvance)}</span>
                      <span className="badge badge-ochre">Deb {fmtPct(pDebate)}</span>
                      <span className="badge badge-terracotta">Stall {fmtPct(pStall)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    onClick={() =>
                      sendCommand({
                        op: CommandOpcode.CancelLawEnactment,
                        countryId: playerCountryId,
                      })
                    }
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="card card-brass" style={{ padding: '6px 10px' }}>
                <div className="row-between">
                  <strong style={{ fontFamily: 'var(--font-display)', fontSize: 13 }}>
                    {varn.regimeNouns.chamber} Floor
                  </strong>
                  <span className="badge">No Bill Pending</span>
                </div>
              </div>
            )}

            {/* In Government Tiles */}
            <div className="card">
              <div className="card-title">
                <span>In Government</span>
                <span className="badge badge-sage num">{govIgs.length}</span>
              </div>
              {govIgs.length === 0 ? (
                <div className="muted" style={{ fontSize: 11 }}>
                  No faction in government — click any group below to form a coalition.
                </div>
              ) : (
                <div className="ig-tile-grid">{govIgs.map(renderIgTile)}</div>
              )}
            </div>

            {/* In Opposition Tiles */}
            <div className="card">
              <div className="card-title">
                <span>In Opposition</span>
                <span className="badge num">{oppIgs.length}</span>
              </div>
              <div className="ig-tile-grid">{oppIgs.map(renderIgTile)}</div>
            </div>
          </>
        )}
      </div>

      {/* COL 2: All 16 Constitutional Law Groups (Grouped by 3 Clean Domains) */}
      <div className="folio-col">
        <div className="card">
          <div className="card-title" style={{ marginBottom: 6 }}>
            <span>Constitutional Laws (16)</span>
            {selectedIgDef && (
              <span className="badge badge-brass" style={{ fontSize: 9.5 }}>
                {selectedIgDef.name} ▲/▼
              </span>
            )}
          </div>

          <div className="subtabs" style={{ marginBottom: 8 }}>
            {LAW_DOMAINS.map((dom) => (
              <button
                key={dom.id}
                type="button"
                className={`subtab-btn ${lawDomain === dom.id ? 'active' : ''}`}
                style={{ fontSize: 9.5 }}
                onClick={() => setLawDomain(dom.id)}
              >
                {dom.label}
              </button>
            ))}
            <button
              type="button"
              className={`subtab-btn ${lawDomain === 'all' ? 'active' : ''}`}
              style={{ fontSize: 9.5 }}
              onClick={() => setLawDomain('all')}
            >
              All
            </button>
          </div>

          <div className="col-gap-sm">
            {visibleLawGroups.map((cat) => {
              const currentIdx = politics.laws[cat.id] ?? 0;
              const currentOpt = cat.options[currentIdx] ?? cat.options[0];
              const legacyCat = LAW_CATEGORIES[cat.id];
              const prefIdx = selectedIdeo && cat.id < 7 ? selectedIdeo.preferredLaws[cat.id] : -1;
              const oppIdx = selectedIdeo && cat.id < 7 ? selectedIdeo.opposedLaws[cat.id] : -1;
              const isHighlighted = highlightedLawId === cat.id;

              return (
                <div
                  key={cat.id}
                  id={`law-group-${cat.id}`}
                  className={`building-card law-cat-card ${isHighlighted ? 'law-cat-highlight' : ''}`}
                >
                  <div className="row-between" style={{ gap: 6 }}>
                    <div className="row-center" style={{ gap: 7, minWidth: 0 }}>
                      <LawCategoryEmblem catId={cat.id} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 11.5,
                            textTransform: 'uppercase',
                            letterSpacing: '0.03em',
                            lineHeight: 1.15,
                          }}
                        >
                          {cat.name}
                        </div>
                        <div className="muted" style={{ fontSize: 9.5, lineHeight: 1.2 }}>
                          {currentOpt.summary}
                        </div>
                        {currentOpt.effects && currentOpt.effects.length > 0 && (
                          <div className="badge-row" style={{ gap: 3, marginTop: 3 }}>
                            {currentOpt.effects.map((ef) => (
                              <span
                                key={ef.label}
                                className={`badge ${ef.tone === 'pos' ? 'badge-sage' : ef.tone === 'neg' ? 'badge-terracotta' : ''}`}
                                style={{ fontSize: 8.5, padding: '0 4px', minHeight: 14 }}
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
                      const legacyOpt = legacyCat?.options[opt.index];
                      const lawRows: TooltipRow[] = [];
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
                      if (endorsed && selectedIgDef) {
                        lawRows.push({ label: selectedIgDef.name, value: '▲ Endorses', tone: 'pos' });
                      } else if (opposed && selectedIgDef) {
                        lawRows.push({ label: selectedIgDef.name, value: '▼ Opposes', tone: 'neg' });
                      }
                      return (
                        <NestedTooltip
                          key={opt.index}
                          content={{
                            title: `${cat.name}: ${opt.name}`,
                            value: isCur ? 'Enacted' : isEnacting ? 'In Debate' : 'Reform',
                            description: opt.summary,
                            rows: lawRows,
                          }}
                        >
                          <button
                            type="button"
                            className={`pm-pill law-opt-chip ${isCur ? 'active' : ''} ${stanceCls}`}
                            style={
                              isEnacting
                                ? { borderColor: '#9d7738', background: '#eee0be', color: '#664815' }
                                : undefined
                            }
                            disabled={isCur || isEnacting}
                            onClick={() =>
                              sendCommand({
                                op: CommandOpcode.StartLawEnactment,
                                countryId: playerCountryId,
                                category: cat.id,
                                targetLaw: opt.index,
                              })
                            }
                          >
                            <LawOptionGlyph catId={cat.id} optIdx={opt.index} />
                            <span>{opt.name}</span>
                            {isCur && <span className="law-active-dot" aria-hidden="true" />}
                            {endorsed && <span className="ig-stance-up">▲</span>}
                            {opposed && <span className="ig-stance-down">▼</span>}
                            {isEnacting ? ' …' : ''}
                          </button>
                        </NestedTooltip>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* COL 3: Characterful 5-Tier Institutions, Active Cabinet & Talent Pool */}
      <div className="folio-col">
        {/* Expressive 5-Tier State Institutions */}
        <div className="card">
          <div className="card-title">
            <span>State Institutions</span>
          </div>
          <div className="col-gap-sm">
            {INSTITUTIONS.map((inst) => {
              const lvl = inst.id < 4 ? (instLevels[inst.id as 0 | 1 | 2 | 3] ?? 0) : homeAffairsLvl;
              const tier = inst.tiers[lvl] ?? inst.tiers[0];
              const st = stanceStyle(tier.stance);
              const setLvl = (next: number) => {
                const clamped = Math.max(0, Math.min(5, next));
                if (inst.id < 4) setInstitutionLocal(inst.id as 0 | 1 | 2 | 3, clamped);
                else setHomeAffairsLvl(clamped);
              };

              return (
                <div key={inst.key} className="building-card">
                  <div className="row-between" style={{ gap: 6 }}>
                    <NestedTooltip content={buildInstitutionTooltip(inst, lvl)}>
                      <div className="row-center" style={{ gap: 7, minWidth: 0, cursor: 'help' }}>
                        <InstitutionTierIcon instId={inst.id} stance={tier.stance} />
                        <div style={{ minWidth: 0 }}>
                          <div className="row-center" style={{ gap: 4 }}>
                            <span style={{ fontWeight: 700, fontSize: 11 }}>{inst.name}</span>
                            <span className={`badge ${st.badgeCls}`} style={{ fontSize: 9, padding: '0 4px' }}>
                              Lv.{lvl}
                            </span>
                            <span className="muted num" style={{ fontSize: 9 }}>
                              £{tier.weeklyUpkeep}/wk
                            </span>
                          </div>
                          <div
                            className="nt-term"
                            style={{
                              fontSize: 10.5,
                              fontWeight: 600,
                              color: tier.stance === 'totalitarian' || tier.stance === 'stern' ? '#8c241d' : 'var(--ink-muted)',
                            }}
                          >
                            {tier.name}
                          </div>
                        </div>
                      </div>
                    </NestedTooltip>

                    <div className="row-center" style={{ gap: 3, flexShrink: 0 }}>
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

                  <div className="badge-row" style={{ gap: 3 }}>
                    {tier.effects.map((eff) => (
                      <span
                        key={eff.label}
                        className={`badge ${eff.warning ? 'badge-terracotta' : eff.positive ? 'badge-sage' : ''}`}
                        style={{ fontSize: 9, padding: '1px 5px' }}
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

        <div className="card">
          <div className="card-title">
            <span>Active Cabinet</span>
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
                  <div className="building-card" style={{ width: '100%' }}>
                    <div className="row-between">
                      <div>
                        <div className="muted" style={{ fontSize: 9, textTransform: 'uppercase', fontWeight: 700 }}>
                          {slot.label}
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-display)' }}>
                          {leader ? leader.name : 'Vacant'}
                        </div>
                      </div>
                      {leader && (
                        <div className="row-center" style={{ gap: 4 }}>
                          <span className="badge badge-plum" style={{ fontSize: 9 }}>
                            {igDisplayName(leader.igId)}
                          </span>
                          <span className="badge num" style={{ fontSize: 9 }}>
                            Age {leader.age}
                          </span>
                        </div>
                      )}
                    </div>
                    {leader && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                        <SkillBar label="Admin" value={leader.admin} color="#1f4c66" />
                        <SkillBar label="Finance" value={leader.econ} color="#9d7738" />
                        <SkillBar label="Trade" value={leader.diplo} color="#2b6b70" />
                        <SkillBar label="Military" value={leader.military} color="#8c241d" />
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
            <span>Talent Pool</span>
            <span className="badge badge-brass num">{pool.length}</span>
          </div>
          {pool.length === 0 ? (
            <div className="empty-state" style={{ padding: 10 }}>
              No candidates waiting. Expand Universities or adopt Meritocratic Civil Service.
            </div>
          ) : (
            <div className="col-gap-sm">
              {pool.map((cand) => (
                <div key={cand.leaderId} className="building-card">
                  <div className="row-between">
                    <div>
                      <strong style={{ fontSize: 11.5 }}>{cand.name}</strong>{' '}
                      <span className="muted" style={{ fontSize: 9.5 }}>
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
                  <div style={{ display: 'flex', gap: 6 }}>
                    <SkillBar label="ADM" value={cand.admin} color="#1f4c66" />
                    <SkillBar label="FIN" value={cand.econ} color="#9d7738" />
                    <SkillBar label="TRD" value={cand.diplo} color="#2b6b70" />
                    <SkillBar label="MIL" value={cand.military} color="#8c241d" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
