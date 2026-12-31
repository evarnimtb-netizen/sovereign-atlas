import { memo, type ReactNode } from 'react';
import {
  ENVOY_TASK_COUNT,
  IG_COUNT,
  INTEREST_GROUPS,
  PERSONAL_IDEOLOGY_COUNT,
  PROFESSIONS,
  PROFESSION_COUNT,
} from '../../data/politics.ts';
import { SvgFrame, type BaseIconProps } from './types.tsx';
import { UI_ATLAS_CARDS, uiAtlasStyle } from './uiAtlas.ts';

export const IG_ICON_IDS: readonly number[] = Array.from({ length: IG_COUNT }, (_, i) => i);
export const PROFESSION_ICON_IDS: readonly number[] = Array.from({ length: PROFESSION_COUNT }, (_, i) => i);
export const PERSONAL_IDEOLOGY_ICON_IDS: readonly number[] = Array.from(
  { length: PERSONAL_IDEOLOGY_COUNT },
  (_, i) => i,
);
export const ENVOY_TASK_ICON_IDS: readonly number[] = Array.from({ length: ENVOY_TASK_COUNT }, (_, i) => i);

export const ACTIVIST_ICON_KEYS = [
  'reform',
  'trade',
  'peasant',
  'labor',
  'tradition',
  'guild',
] as const;
export type ActivistIconKey = (typeof ACTIVIST_ICON_KEYS)[number];

export const STANCE_SEAL_KEYS = ['bolster', 'suppress'] as const;
export type StanceSealKey = (typeof STANCE_SEAL_KEYS)[number];

export interface IgEmblemProps extends BaseIconProps {
  igId: number;
  /** If true (with `variant="svg"`), renders as bare SVG without the colored medallion badge. */
  bare?: boolean;
  /** Default `'png'` renders the 96x96 studio brass medallion PNG; `'svg'` renders the inline 24x24 vector glyph. */
  variant?: 'png' | 'svg';
}

export interface ProfessionIconProps extends BaseIconProps {
  professionId: number;
  /** Default `'png'` renders the 96x96 oil portrait medallion PNG; `'svg'` renders the inline 24x24 vector glyph. */
  variant?: 'png' | 'svg';
}

export interface ActivistIconProps extends BaseIconProps {
  movementId: number;
}

export interface StanceSealIconProps extends BaseIconProps {
  kind: StanceSealKey;
}

export interface PersonalIdeologyIconProps extends BaseIconProps {
  ideologyId: number;
}

export interface EnvoyTaskIconProps extends BaseIconProps {
  taskMode: number;
}

function renderIgGlyph(igId: number): ReactNode {
  switch (igId) {
    case 0: // Landowners — Crown
      return (
        <path
          d="M4 17.5h16l1.2-9-4.7 3.4L12 5.5 7.5 11.9 2.8 8.5 4 17.5zm.5 2h15v-1.2h-15v1.2z"
          fill="currentColor"
        />
      );
    case 1: // Industrialists — Cogwheel
      return (
        <g fill="currentColor">
          <path d="M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 6.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />
          <path d="M11 4h2v2.4h-2zM11 17.6h2V20h-2zM4 11h2.4v2H4zM17.6 11H20v2h-2.4zM6.2 6.2l1.7 1.7-1.4 1.4-1.7-1.7zM16.1 16.1l1.7 1.7-1.4 1.4-1.7-1.7zM16.1 7.9l1.7-1.7 1.4 1.4-1.7 1.7zM6.2 17.8l1.7-1.7 1.4 1.4-1.7 1.7z" />
        </g>
      );
    case 2: // Trade Unions — Anvil & Hammer
      return (
        <path
          d="M5 16h14v2.5H5V16zm2-1.5l1.2-3.2h7.6l1.2 3.2H7zm4.5-9.5h5v2.4h-2v3h-2.2v-3h-2.4L11.5 5z"
          fill="currentColor"
        />
      );
    case 3: // Intelligentsia — Quill
      return (
        <path
          d="M18.8 5.2c-4.5.4-8.4 3.4-10.3 7.8l-.9 2.3-2.1 2.7 1.3 1 2.1-2.5 2.4-.8c4.4-1.9 7.3-5.8 7.5-10.5zm-7.8 9.2l-1.3.4.5-1.3c1.3-2.9 3.6-5 6.4-5.9-.9 2.9-2.8 5.4-5.6 6.8z"
          fill="currentColor"
        />
      );
    case 4: // Petite Bourgeoisie — Merchant Scales
      return (
        <path
          d="M11 5h2v2h5v1.6h-1.2l2.1 4.9a2.8 2.8 0 0 1-5.4 0l2.1-4.9H13v8.4h3.5V19h-9v-2H11V8.6H8.4l2.1 4.9a2.8 2.8 0 0 1-5.4 0l2.1-4.9H6V7h5V5z"
          fill="currentColor"
        />
      );
    case 5: // Rural Folk — Wheat Sheaf
      return (
        <path
          d="M11.3 19.5V5.2h1.4v14.3h-1.4zM11 8.5C8.5 8 7.2 6.5 7 4.7c2 .4 3.5 1.7 4 3.8zm2 0c.5-2.1 2-3.4 4-3.8-.2 1.8-1.5 3.3-4 3.8zm-2 4.1c-2.5-.5-3.8-2-4-3.8 2 .4 3.5 1.7 4 3.8zm2 0c.5-2.1 2-3.4 4-3.8-.2 1.8-1.5 3.3-4 3.8zm-2 4.1c-2.4-.5-3.6-1.9-3.8-3.6 1.9.4 3.3 1.6 3.8 3.6zm2 0c.5-2 1.9-3.2 3.8-3.6-.2 1.7-1.4 3.1-3.8 3.6z"
          fill="currentColor"
        />
      );
    case 6: // Armed Forces — Crossed Sabers
      return (
        <path
          d="M5.4 6.8L6.8 5.4 13 11.6l5.6-5.6 1.4 1.4-5.6 5.6 3.1 3.1-1.4 1.4-3.1-3.1-3.1 3.1-1.4-1.4 3.1-3.1-6.2-6.2zm-.4 9.7l2.5-2.5 1.4 1.4-2.5 2.5-1.4-1.4z"
          fill="currentColor"
        />
      );
    case 7: // Traditionalists — Cathedral Bell
    default:
      return (
        <path
          d="M12 4.5a5 5 0 0 0-5 5v4.6L5.5 16v1.2h13V16L17 14.1V9.5a5 5 0 0 0-5-5zm-1.8 13.7a2 2 0 0 0 3.6 0h-3.6z"
          fill="currentColor"
        />
      );
  }
}

export const IgEmblemSvg = memo(function IgEmblemSvg({
  igId,
  size = 24,
  bare = false,
  className,
  title,
}: Omit<IgEmblemProps, 'variant'>) {
  const def = INTEREST_GROUPS[igId];
  const bg = def?.color ?? '#755622';
  if (bare) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={['atlas-icon', className ?? ''].filter(Boolean).join(' ')}
        aria-hidden={title ? undefined : true}
        role={title ? 'img' : undefined}
      >
        {title ? <title>{title}</title> : null}
        {renderIgGlyph(igId)}
      </svg>
    );
  }
  const innerSize = Math.max(10, Math.round(size * 0.72));
  return (
    <span
      className={['ig-emblem-medallion', className ?? ''].filter(Boolean).join(' ')}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 35% 30%, ${bg}, #241911 135%)`,
        color: '#fbf5e8',
      }}
      title={title ?? def?.name}
      aria-hidden={title ? undefined : true}
    >
      <svg width={innerSize} height={innerSize} viewBox="0 0 24 24">
        {renderIgGlyph(igId)}
      </svg>
    </span>
  );
});

export const IgEmblem = memo(function IgEmblem({
  igId,
  size = 24,
  bare = false,
  className,
  title,
  variant = 'png',
}: IgEmblemProps) {
  const def = INTEREST_GROUPS[igId];
  const key = def?.key;
  if (variant === 'svg' || !key) {
    return (
      <IgEmblemSvg
        igId={igId}
        size={size}
        bare={bare}
        className={className}
        title={title}
      />
    );
  }
  const cls = ['atlas-icon', 'atlas-ig-icon', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  const atlasStyle = uiAtlasStyle(UI_ATLAS_CARDS, `igs/ig_${key}`, size);
  if (!atlasStyle) {
    return (
      <IgEmblemSvg
        igId={igId}
        size={size}
        bare={bare}
        className={className}
        title={title}
      />
    );
  }
  return (
    <span
      className={cls}
      style={atlasStyle}
      aria-hidden="true"
      title={title ?? def.name}
      data-atlas-sprite={`igs/ig_${key}`}
    />
  );
});

/** 12 Profession / Social Stratum Icons (0..11) */
function renderProfessionPaths(professionId: number): ReactNode {
  switch (professionId) {
    case 0: // Aristocrats — Coronet & signet
      return (
        <>
          <path d="M4.5 15.5h15l1-7.5-4.5 3-4-5.5-4 5.5-4.5-3 1 7.5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M5 19h14" />
        </>
      );
    case 1: // Capitalists — Top hat & coin
      return (
        <>
          <path d="M7.5 13V6.5h9V13" fill="currentColor" fillOpacity={0.24} />
          <path d="M4.5 13h15M8 17.5h8" />
        </>
      );
    case 2: // Merchants — Balance scales & ledger
      return (
        <>
          <path d="M12 4.5v15M6 7.5h12M8.5 19.5h7" />
          <path d="M6 7.5L4 13a2.4 2.4 0 0 0 4 0L6 7.5zM18 7.5L16 13a2.4 2.4 0 0 0 4 0L18 7.5z" fill="currentColor" fillOpacity={0.22} />
        </>
      );
    case 3: // Bureaucrats — Wax-sealed folio
      return (
        <>
          <rect x={5} y={4} width={14} height={16} rx={1.5} fill="currentColor" fillOpacity={0.18} />
          <path d="M8.5 8.5h7M8.5 12h5" />
          <circle cx={14.5} cy={15.5} r={2.2} fill="currentColor" fillOpacity={0.32} />
        </>
      );
    case 4: // Academics — Mortarboard & scroll
      return (
        <>
          <path d="M12 4.5l8 4-8 4-8-4 8-4z" fill="currentColor" fillOpacity={0.26} />
          <path d="M7 10.8V16c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-5.2M19 9.5v5.5" />
        </>
      );
    case 5: // Clergy — Mitre & cross
      return (
        <>
          <path d="M12 3.5c-4 2.2-6 5.5-6 9.5v4.5h12V13c0-4-2-7.3-6-9.5z" fill="currentColor" fillOpacity={0.2} />
          <path d="M12 8.5v6M9.5 11.5h5M5 20h14" />
        </>
      );
    case 6: // Officers & Soldiers — Shako helmet & sabre
      return (
        <>
          <path d="M7 14V8a5 5 0 0 1 10 0v6H7z" fill="currentColor" fillOpacity={0.24} />
          <path d="M5 14h14M12 3v2M8 18.5l8-2.5" />
        </>
      );
    case 7: // Artisans — Calipers & mallet
      return (
        <>
          <circle cx={12} cy={6.5} r={2} fill="currentColor" fillOpacity={0.26} />
          <path d="M10.5 8.2L6 19.5M13.5 8.2L18 19.5M7.5 15.5h9" />
        </>
      );
    case 8: // Clerks — Fountain nib & inkwell
      return (
        <>
          <path d="M12 4l4.5 7.5L12 18l-4.5-6.5L12 4z" fill="currentColor" fillOpacity={0.22} />
          <path d="M12 4v7.5M6 20h12" />
          <circle cx={12} cy={12} r={1.2} />
        </>
      );
    case 9: // Machinists — Wrench & sprocket
      return (
        <>
          <path d="M14.5 6.5a4 4 0 0 0-4.9 4.9L4.8 16.2a1.8 1.8 0 0 0 2.5 2.5l4.8-4.8a4 4 0 0 0 4.9-4.9l-2.3 2.3-2.5-2.5 2.3-2.3z" fill="currentColor" fillOpacity={0.24} />
        </>
      );
    case 10: // Farmers — Scythe & wheat
      return (
        <>
          <path d="M6.5 19.5L15 5.5M15 5.5c-4.5 0-8 1.8-9.5 5 3.5-1 6.5-.8 9.5-.2" fill="currentColor" fillOpacity={0.2} />
          <path d="M15 19.5v-6M13 15.5l2-2 2 2" />
        </>
      );
    case 11: // Laborers — Pickaxe & shovel
    default:
      return (
        <>
          <path d="M5 19l11-11M11 4.5c3.2.5 6.2 2.7 8 6" />
          <path d="M14.5 6.5l3 3-2 2-3-3z" fill="currentColor" fillOpacity={0.28} />
        </>
      );
  }
}

export const ProfessionIconSvg = memo(function ProfessionIconSvg({
  professionId,
  size = 24,
  className,
  title,
  tone,
}: Omit<ProfessionIconProps, 'variant'>) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderProfessionPaths(professionId)}
    </SvgFrame>
  );
});

export const ProfessionIcon = memo(function ProfessionIcon({
  professionId,
  size = 24,
  className,
  title,
  tone,
  variant = 'png',
}: ProfessionIconProps) {
  const def = PROFESSIONS[professionId];
  const key = def?.key;
  if (variant === 'svg' || !key) {
    return (
      <ProfessionIconSvg
        professionId={professionId}
        size={size}
        className={className}
        title={title}
        tone={tone}
      />
    );
  }
  const cls = ['atlas-icon', 'atlas-pop-icon', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  const atlasStyle = uiAtlasStyle(UI_ATLAS_CARDS, `pops/pop_${key}`, size);
  if (!atlasStyle) {
    return (
      <ProfessionIconSvg
        professionId={professionId}
        size={size}
        className={className}
        title={title}
        tone={tone}
      />
    );
  }
  return (
    <span
      className={cls}
      style={atlasStyle}
      aria-hidden="true"
      title={title ?? def.name}
      data-atlas-sprite={`pops/pop_${key}`}
    />
  );
});

/** 12 Personal Ideology Icons (0..11) — crisp SVGs replacing raw Unicode glyphs */
function renderPersonalIdeologyPaths(ideologyId: number): ReactNode {
  switch (ideologyId) {
    case 0: // Technocrat — Precision Gear & Atom/Compass
      return (
        <>
          <circle cx={12} cy={12} r={3.8} fill="currentColor" fillOpacity={0.26} />
          <path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2L18 18M18 6l-1.8 1.8M7.8 16.2L6 18" />
        </>
      );
    case 1: // Reformer — Rising Beacon Star
      return (
        <path
          d="M12 3l2.4 6.2L21 12l-6.6 2.8L12 21l-2.4-6.2L3 12l6.6-2.8L12 3z"
          fill="currentColor"
          fillOpacity={0.26}
        />
      );
    case 2: // Absolutist — Sovereign Imperial Crown
      return (
        <>
          <path d="M4 17h16l1-9-4.5 3.2L12 5.5l-4.5 5.7L3 8l1 9z" fill="currentColor" fillOpacity={0.28} />
          <path d="M5 19.8h14" />
        </>
      );
    case 3: // Radical — Revolutionary Pennant Flag
      return (
        <>
          <path d="M6 20V4.5" />
          <path d="M6 5h12.5l-2.5 4.2 2.5 4.3H6V5z" fill="currentColor" fillOpacity={0.28} />
        </>
      );
    case 4: // Market Liberal — Open Scales of Commerce
      return (
        <>
          <path d="M12 4.5v15M5.5 7.5h13M8.5 19.5h7" />
          <path d="M5.5 7.5L3.5 13a2.2 2.2 0 0 0 4 0l-2-5.5zM18.5 7.5L16.5 13a2.2 2.2 0 0 0 4 0l-2-5.5z" fill="currentColor" fillOpacity={0.24} />
        </>
      );
    case 5: // Protectionist — Tariff Fortress Shield
      return (
        <>
          <path d="M12 3.5l7.5 2.8v5.5c0 4.5-3.2 7.5-7.5 9.2-4.3-1.7-7.5-4.7-7.5-9.2V6.3L12 3.5z" fill="currentColor" fillOpacity={0.26} />
          <path d="M9 11.5h6M12 8.5v6" />
        </>
      );
    case 6: // Traditionalist — Heraldic Lozenge Crest
      return (
        <>
          <polygon points="12,3.5 19.5,12 12,20.5 4.5,12" fill="currentColor" fillOpacity={0.22} />
          <polygon points="12,8 15.5,12 12,16 8.5,12" fill="currentColor" fillOpacity={0.35} />
        </>
      );
    case 7: // Jingoist — Crossed Sabers
      return (
        <>
          <path d="M4.5 19.5L18.5 5.5M14.5 5.5h4v4M19.5 19.5L5.5 5.5M9.5 5.5h-4v4" />
          <path d="M7.5 16.5l-2-2M16.5 16.5l2-2" />
        </>
      );
    case 8: // Pacifist — Olive Branch / Dove Leaf
      return (
        <>
          <path d="M5 19C7 12.5 11.5 7.5 19 5c-1.5 7.5-6.5 12-14 14z" fill="currentColor" fillOpacity={0.24} />
          <path d="M5 19l9.5-9.5M10 14h4M13 11V7.5" />
        </>
      );
    case 9: // Socialist — Industrial Hammer & Cog
      return (
        <>
          <path d="M5.5 18.5l8.5-8.5" strokeWidth={2} />
          <path d="M11 4.5l6 6-2.5 2.5-6-6L11 4.5z" fill="currentColor" fillOpacity={0.3} />
          <path d="M14.5 14.5l4 4" />
        </>
      );
    case 10: // Theocrat — Ornate Cathedral Cross
      return (
        <>
          <path d="M10.2 3.5h3.6v5.2h5.2v3.6h-5.2v8.2h-3.6v-8.2H5V8.7h5.2V3.5z" fill="currentColor" fillOpacity={0.26} />
        </>
      );
    case 11: // Agrarian Populist — Sheaf & Plow Leaf
    default:
      return (
        <>
          <path d="M12 20V5" />
          <path d="M12 10.5c-3.5-.5-5.5-2.5-5.5-5.5 3 .5 5 2.5 5.5 5.5zm0 0c.5-3 2.5-5 5.5-5.5 0 3-2 5-5.5 5.5zM12 16.5c-3.2-.5-5-2.2-5-5 2.8.5 4.5 2.2 5 5zm0 0c.5-2.8 2.2-4.5 5-5 0 2.8-1.8 4.5-5 5z" fill="currentColor" fillOpacity={0.26} />
        </>
      );
  }
}

export const PersonalIdeologyIcon = memo(function PersonalIdeologyIcon({
  ideologyId,
  size = 14,
  className,
  title,
  tone,
}: PersonalIdeologyIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderPersonalIdeologyPaths(ideologyId)}
    </SvgFrame>
  );
});

/** 7 Automated Diplomacy Envoy Task Icons (0..6) */
function renderEnvoyTaskPaths(taskMode: number): ReactNode {
  switch (taskMode) {
    case 0: // Manual (Idle) — Resting sealed letter
      return (
        <>
          <rect x={3.5} y={6} width={17} height={12} rx={2} fill="currentColor" fillOpacity={0.16} />
          <path d="M4 7l8 6 8-6" />
        </>
      );
    case 1: // Improve with Neighbors — Border handshake / twin flags
      return (
        <>
          <path d="M4 18V6l6 2.5L4 11M14 18V6l6 2.5L14 11" fill="currentColor" fillOpacity={0.22} />
          <path d="M8.5 15h7M13.5 13l2 2-2 2" />
        </>
      );
    case 2: // Improve with Allies & Subjects — Shield & Laurel Heart
      return (
        <>
          <path d="M12 3.5l7 2.8v5.2c0 4.3-3 7.3-7 9-4-1.7-7-4.7-7-9V6.3l7-2.8z" fill="currentColor" fillOpacity={0.2} />
          <path d="M9 12l2 2 4-4" />
        </>
      );
    case 3: // Improve with Great Powers — Crown & Star
      return (
        <>
          <path d="M4 17h16l1-8-4.5 3L12 6l-4.5 6L3 9l1 8z" fill="currentColor" fillOpacity={0.24} />
          <path d="M12 3v1.5M5 19.8h14" />
        </>
      );
    case 4: // Calm Outraged Realms — Olive / Peace Dove
      return (
        <>
          <path d="M5 18.5C7 12 11.5 7 19 5c-1.5 7-6.5 11.5-14 13.5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M5 18.5l8.5-8.5" />
        </>
      );
    case 5: // Undermine Rivals — Dagger & Downward Arrow
      return (
        <>
          <path d="M5 5l14 14M19 5l-5.5 5.5M5 19l4-4" />
          <path d="M14 19h5v-5" />
        </>
      );
    case 6: // Promote Trade Partners — Merchant Ship & Coin
    default:
      return (
        <>
          <path d="M4 15.5h16l-2 4H6l-2-4z" fill="currentColor" fillOpacity={0.24} />
          <path d="M12 4.5v11M12 5.5l5.5 7H12" fill="currentColor" fillOpacity={0.18} />
        </>
      );
  }
}

export const EnvoyTaskIcon = memo(function EnvoyTaskIcon({
  taskMode,
  size = 16,
  className,
  title,
  tone,
}: EnvoyTaskIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderEnvoyTaskPaths(taskMode)}
    </SvgFrame>
  );
});

export const ActivistIcon = memo(function ActivistIcon({
  movementId,
  size = 34,
  className,
  title,
}: ActivistIconProps) {
  const idx = Math.abs(Math.trunc(movementId)) % ACTIVIST_ICON_KEYS.length;
  const key = ACTIVIST_ICON_KEYS[idx] ?? 'reform';
  const cls = ['atlas-icon', 'atlas-activist-icon', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  const atlasStyle = uiAtlasStyle(UI_ATLAS_CARDS, `activists/act_${key}`, size);
  return (
    <span
      className={cls}
      style={atlasStyle}
      aria-hidden="true"
      title={title}
      data-atlas-sprite={`activists/act_${key}`}
    />
  );
});

export const StanceSealIcon = memo(function StanceSealIcon({
  kind,
  size = 20,
  className,
  title,
}: StanceSealIconProps) {
  const cls = ['atlas-icon', 'atlas-stance-seal', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  const atlasStyle = uiAtlasStyle(UI_ATLAS_CARDS, `activists/act_${kind}`, size);
  return (
    <span
      className={cls}
      style={atlasStyle}
      aria-hidden="true"
      title={title}
      data-atlas-sprite={`activists/act_${kind}`}
    />
  );
});
