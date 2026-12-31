import { memo, type ReactNode } from 'react';
import { LAW_GROUPS_16, type LawDomainId } from '../../data/laws.ts';
import { SvgFrame, type BaseIconProps } from './types.tsx';
import { UI_ATLAS_CARDS, uiAtlasStyle } from './uiAtlas.ts';

export const LAW_ICON_KEYS = [
  'crown',
  'ballot',
  'gear',
  'anchor',
  'coin',
  'quill',
  'anvil',
  'wheat',
  'pillar',
  'shield',
  'scroll',
  'chains',
  'book',
  'compass',
  'heart',
  'bank',
] as const;

export type LawIconKey = (typeof LAW_ICON_KEYS)[number];

export const LAW_DOMAIN_KEYS = ['all', 'power', 'economy', 'society'] as const;
export type LawDomainIconKey = 'all' | LawDomainId;

export interface LawCategoryIconProps extends BaseIconProps {
  /** Exact `icon` key from `LAW_GROUPS_16[i].icon`, OR pass `categoryId` (0..15). */
  icon?: string;
  categoryId?: number;
  /** Default `'png'` renders the 96x96 studio brass medallion PNG; `'svg'` renders the inline 24x24 vector glyph. */
  variant?: 'png' | 'svg';
}

export interface LawDomainIconProps extends BaseIconProps {
  domain: LawDomainIconKey;
}

/**
 * All 16 unique constitutional law category icons — zero `catId % 7` recycling!
 */
function renderLawKey(key: string): ReactNode {
  switch (key) {
    case 'crown': // 0 Governance
      return (
        <>
          <path d="M3.5 17.5h17l1-9.5-4.8 3.6L12 5.5l-4.7 6.1L2.5 8l1 9.5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M4.5 20h15" />
        </>
      );
    case 'ballot': // 1 Voting
      return (
        <>
          <rect x={4} y={10.5} width={16} height={9.5} rx={1.5} fill="currentColor" fillOpacity={0.2} />
          <path d="M8.5 10.5l2.5-6h4.5l-1.8 6M8 14h8" />
        </>
      );
    case 'gear': // 2 Economic System
      return (
        <>
          <circle cx={12} cy={12} r={4.2} fill="currentColor" fillOpacity={0.22} />
          <path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18" />
        </>
      );
    case 'anchor': // 3 Trade Policy
      return (
        <>
          <circle cx={12} cy={5.5} r={2} fill="currentColor" fillOpacity={0.24} />
          <path d="M12 7.5v12.5M8 10.5h8M5.5 14.5a6.5 6.5 0 0 0 13 0" />
        </>
      );
    case 'coin': // 4 Taxation
      return (
        <>
          <ellipse cx={12} cy={7.5} rx={7} ry={3} fill="currentColor" fillOpacity={0.24} />
          <path d="M5 7.5v4.5c0 1.7 3.1 3 7 3s7-1.3 7-3V7.5" />
          <path d="M5 12v4.5c0 1.7 3.1 3 7 3s7-1.3 7-3V12" />
        </>
      );
    case 'quill': // 5 Civil Administration
      return (
        <>
          <path d="M19.5 4.5c-4.8.6-9 4-10.8 8.8l-1.5 4.2-2.7 2.5 2.6-1.2 4.3-1.5c4.8-1.8 8.1-6 8.1-12.8z" fill="currentColor" fillOpacity={0.22} />
          <path d="M9 15l6.5-6.5" />
        </>
      );
    case 'anvil': // 6 Labor & Welfare
      return (
        <>
          <path d="M3.5 9.5h15c1.5 0 2.5 1 2.5 2.2s-1 2.3-2.5 2.3h-2.5l1.5 5.5h-11L8 14H5.5L3.5 9.5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M9 6.5h6" />
        </>
      );
    case 'wheat': // 7 Land & Estates
      return (
        <>
          <path d="M12 20.5V4.5" />
          <path d="M12 9c-2.8-.4-4.5-2-4.5-4.5 2.5.4 4.2 2 4.5 4.5zm0 0c.3-2.5 2-4.1 4.5-4.5 0 2.5-1.7 4.1-4.5 4.5zm0 5c-2.8-.4-4.5-2-4.5-4.5 2.5.4 4.2 2 4.5 4.5zm0 0c.3-2.5 2-4.1 4.5-4.5 0 2.5-1.7 4.1-4.5 4.5z" fill="currentColor" fillOpacity={0.24} />
        </>
      );
    case 'pillar': // 8 Church & State
      return (
        <>
          <path d="M4.5 7.5L12 3.5l7.5 4h-15z" fill="currentColor" fillOpacity={0.24} />
          <path d="M7.5 7.5V18M12 7.5V18M16.5 7.5V18M4.5 18h15M4 20.5h16" />
        </>
      );
    case 'shield': // 9 Army & Conscription
      return (
        <>
          <path d="M12 3l7.5 3v5.5c0 4.6-3.2 7.8-7.5 9.5-4.3-1.7-7.5-4.9-7.5-9.5V6L12 3z" fill="currentColor" fillOpacity={0.22} />
          <path d="M12 7.5v8.5M8.5 11.5h7" />
        </>
      );
    case 'scroll': // 10 Press & Speech
      return (
        <>
          <path d="M6.5 4.5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z" fill="currentColor" fillOpacity={0.18} />
          <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4.5" />
        </>
      );
    case 'chains': // 11 Serfdom & Freedom
      return (
        <>
          <path d="M9.5 14.5l-2 2a3 3 0 1 1-4.2-4.2l2-2a3 3 0 0 1 4.2 0" />
          <path d="M14.5 9.5l2-2a3 3 0 1 1 4.2 4.2l-2 2a3 3 0 0 1-4.2 0" />
          <path d="M9.5 14.5l5-5" />
        </>
      );
    case 'book': // 12 Education & Schools
      return (
        <>
          <path d="M3.5 5.5h6a2.5 2.5 0 0 1 2.5 2.5v11a2 2 0 0 0-2-2h-6.5V5.5z" fill="currentColor" fillOpacity={0.2} />
          <path d="M20.5 5.5h-6A2.5 2.5 0 0 0 12 8v11a2 2 0 0 1 2-2h6.5V5.5z" fill="currentColor" fillOpacity={0.14} />
        </>
      );
    case 'compass': // 13 Colonial & Imperial Policy
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
          <polygon points="15.8,8.2 13.4,13.4 8.2,15.8 10.6,10.6" fill="currentColor" fillOpacity={0.32} />
        </>
      );
    case 'heart': // 14 Social Safety Net
      return (
        <path
          d="M12 20s-7.5-4.7-7.5-10.2A4.4 4.4 0 0 1 12 6.8a4.4 4.4 0 0 1 7.5 3C19.5 15.3 12 20 12 20z"
          fill="currentColor"
          fillOpacity={0.24}
        />
      );
    case 'bank': // 15 Banking & Currency
    default:
      return (
        <>
          <rect x={4} y={5.5} width={16} height={13} rx={2} fill="currentColor" fillOpacity={0.18} />
          <circle cx={12} cy={12} r={3} fill="currentColor" fillOpacity={0.24} />
          <path d="M7 9v6M17 9v6" />
        </>
      );
  }
}

const VALID_LAW_ICON_SET: ReadonlySet<string> = new Set(LAW_ICON_KEYS);

export const LawCategoryIconSvg = memo(function LawCategoryIconSvg({
  icon,
  categoryId,
  size = 24,
  className,
  title,
  tone,
}: Omit<LawCategoryIconProps, 'variant'>) {
  const resolvedKey =
    icon ??
    (categoryId !== undefined ? LAW_GROUPS_16[categoryId]?.icon : undefined) ??
    'scroll';
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderLawKey(resolvedKey)}
    </SvgFrame>
  );
});

export const LawCategoryIcon = memo(function LawCategoryIcon({
  icon,
  categoryId,
  size = 24,
  className,
  title,
  tone,
  variant = 'png',
}: LawCategoryIconProps) {
  const resolvedKey =
    icon ??
    (categoryId !== undefined ? LAW_GROUPS_16[categoryId]?.icon : undefined) ??
    'scroll';
  if (variant === 'svg' || !VALID_LAW_ICON_SET.has(resolvedKey)) {
    return (
      <LawCategoryIconSvg
        icon={resolvedKey}
        size={size}
        className={className}
        title={title}
        tone={tone}
      />
    );
  }
  const cls = ['atlas-icon', 'atlas-law-icon', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  const atlasStyle = uiAtlasStyle(UI_ATLAS_CARDS, `laws/law_${resolvedKey}`, size);
  if (!atlasStyle) {
    return (
      <LawCategoryIconSvg
        icon={resolvedKey}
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
      title={title}
      data-atlas-sprite={`laws/law_${resolvedKey}`}
    />
  );
});

export const LawDomainIcon = memo(function LawDomainIcon({
  domain,
  size = 14,
  className,
  title,
  tone,
}: LawDomainIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {domain === 'power' ? (
        <path d="M4 17.5h16l1-9-4.5 3.3L12 6l-4.5 5.8L3 8.5l1 9z" fill="currentColor" fillOpacity={0.24} />
      ) : domain === 'economy' ? (
        <>
          <ellipse cx={12} cy={7.5} rx={6.5} ry={2.8} fill="currentColor" fillOpacity={0.24} />
          <path d="M5.5 7.5v9c0 1.6 2.9 2.8 6.5 2.8s6.5-1.2 6.5-2.8v-9" />
        </>
      ) : domain === 'society' ? (
        <>
          <circle cx={9} cy={7.5} r={2.8} fill="currentColor" fillOpacity={0.22} />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <circle cx={16.5} cy={9} r={2.2} />
          <path d="M15 19a4 4 0 0 1 5.5-2" />
        </>
      ) : (
        <>
          <rect x={4} y={4} width={6.5} height={6.5} rx={1} fill="currentColor" fillOpacity={0.22} />
          <rect x={13.5} y={4} width={6.5} height={6.5} rx={1} />
          <rect x={4} y={13.5} width={6.5} height={6.5} rx={1} />
          <rect x={13.5} y={13.5} width={6.5} height={6.5} rx={1} fill="currentColor" fillOpacity={0.22} />
        </>
      )}
    </SvgFrame>
  );
});
