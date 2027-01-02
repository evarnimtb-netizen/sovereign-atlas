import { memo, type ReactNode } from 'react';
import type { ParadoxMapMode } from '../../types/sim.ts';
import { SvgFrame, type BaseIconProps } from './types.tsx';

export const MAP_MODE_ICON_KEYS: readonly ParadoxMapMode[] = [
  'political',
  'terrain',
  'market',
  'control',
  'gdp',
  'sol',
  'ideology',
  'resources',
  'diplomatic',
  'warfare',
];

export const LENS_ICON_KEYS = ['build', 'trade'] as const;
export type LensIconKey = (typeof LENS_ICON_KEYS)[number];

export const RAIL_TAB_KEYS = [
  'state',
  'war',
  'journal',
  'diplomacy',
  'market',
  'trade',
  'politics',
  'tech',
  'ledger',
] as const;
export type RailTabIconKey = (typeof RAIL_TAB_KEYS)[number];

export const UI_ICON_NAMES = [
  'treasury',
  'gdp',
  'legitimacy',
  'control',
  'access',
  'population',
  'sol',
  'literacy',
  'envoys',
  'prestige',
  'construction',
  'tax',
  'wage',
  'debt',
  'trade',
  'supply',
  'manpower',
  'warscore',
  'search',
  'close',
  'lock',
  'unlock',
  'check',
  'cross',
  'warn',
  'arrow-up',
  'arrow-down',
  'chevron-down',
  'chevron-right',
  'play',
  'pause',
  'star',
  'pin',
  'filter',
  'globe',
  'europe',
  'build',
  'alliance',
  'defensive-pact',
  'trade-pact',
  'customs-union',
  'rival',
  'embargo',
  'war',
  'truce',
  'spy',
  'decree',
  'radicals',
  'loyalists',
  'trade-rail',
  'sun',
  'dusk',
  'moon',
  'menu',
  'cabinet',
  'info',
  'locate',
  'reset',
] as const;

export type UiIconName = (typeof UI_ICON_NAMES)[number];

export interface MapModeIconProps extends BaseIconProps {
  mode: ParadoxMapMode;
}

export interface LensIconProps extends BaseIconProps {
  lens: LensIconKey;
}

export interface RailTabIconProps extends BaseIconProps {
  tab: RailTabIconKey;
}

export interface UiIconProps extends BaseIconProps {
  name: UiIconName;
}

export const MapModeIcon = memo(function MapModeIcon({
  mode,
  size = 16,
  className,
  title,
  tone,
}: MapModeIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {mode === 'political' && (
        <path d="M3.5 18.5L5.5 7.5l4.2 3.8L12 5l2.3 6.3 4.2-3.8 2 11h-17z" fill="currentColor" fillOpacity={0.24} />
      )}
      {mode === 'terrain' && (
        <path d="M2.5 19.5L9 6.5l4.5 7.2 3.5-4.7 4.5 10.5h-19z" fill="currentColor" fillOpacity={0.22} />
      )}
      {mode === 'market' && (
        <>
          <circle cx={12} cy={12} r={8} fill="currentColor" fillOpacity={0.18} />
          <path d="M8.5 12h7M12 8v8" />
        </>
      )}
      {mode === 'control' && (
        <path d="M12 3.2l7.5 3v5.5c0 4.6-3.2 7.6-7.5 9.1-4.3-1.5-7.5-4.5-7.5-9.1V6.2l7.5-3z" fill="currentColor" fillOpacity={0.24} />
      )}
      {mode === 'gdp' && (
        <>
          <path d="M3.5 19.5h17M6 19.5v-5M12 19.5V10M18 19.5V5.5" strokeWidth={2} />
          <path d="M5.5 12l6-4.5 6.5-2.5" />
        </>
      )}
      {mode === 'sol' && (
        <>
          <circle cx={12} cy={12} r={4.2} fill="currentColor" fillOpacity={0.24} />
          <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
        </>
      )}
      {mode === 'ideology' && (
        <>
          <path d="M12 4v16M5.5 7.5h13M8.5 20h7" />
          <path d="M5.5 7.5L3.5 13a2.2 2.2 0 0 0 4 0l-2-5.5zM18.5 7.5L16.5 13a2.2 2.2 0 0 0 4 0l-2-5.5z" fill="currentColor" fillOpacity={0.22} />
        </>
      )}
      {mode === 'resources' && (
        <>
          <path d="M5.5 19l9.5-9.5M12.5 5.2c3 0 5.6 2.1 6.7 5.2l-3.3 1.8c-1.4-2.1-3-3.2-5.2-3.8l1.8-3.2z" fill="currentColor" fillOpacity={0.24} />
        </>
      )}
      {mode === 'diplomatic' && (
        <>
          <path d="M5.5 20V4.5" />
          <path d="M5.5 5h12.5l-2.8 4.2 2.8 4.3H5.5V5z" fill="currentColor" fillOpacity={0.24} />
        </>
      )}
      {mode === 'warfare' && (
        <path d="M4.5 19.5L19 5M14.5 5H19v4.5M19.5 19.5L5 5M9.5 5H5v4.5" />
      )}
    </SvgFrame>
  );
});

export const LensIcon = memo(function LensIcon({
  lens,
  size = 16,
  className,
  title,
  tone,
}: LensIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {lens === 'build' ? (
        <>
          {/* Stepped stone plinth & foundation */}
          <path d="M2.6 20h18.8v1.6H2.6z" fill="currentColor" fillOpacity={0.55} strokeWidth={1.1} />
          {/* Grand guildhall side wings */}
          <path d="M3.8 19.8v-7.4h3.7v7.4M16.5 19.8v-7.4h3.7v7.4" fill="currentColor" fillOpacity={0.28} strokeWidth={1.25} />
          {/* Central hall & pediment */}
          <path d="M6.8 19.8V10.6h10.4v9.2z" fill="currentColor" fillOpacity={0.22} strokeWidth={1.3} />
          <path d="M5.4 10.7L12 5.4l6.6 5.3z" fill="currentColor" fillOpacity={0.46} strokeWidth={1.35} />
          {/* Cupola lantern & finial */}
          <path d="M10.1 5.6V4.2a1.9 1.9 0 0 1 3.8 0v1.4" fill="currentColor" fillOpacity={0.35} strokeWidth={1.15} />
          <path d="M12 1.8v1.6" strokeWidth={1.25} />
          {/* Arched portal & flanking columns */}
          <path d="M10.2 19.8v-4.1a1.8 1.8 0 0 1 3.6 0v4.1z" fill="currentColor" fillOpacity={0.72} strokeWidth={1.1} />
          <path d="M8.5 11.8v6.8M15.5 11.8v6.8" strokeWidth={1.1} strokeOpacity={0.85} />
          {/* Wing windows */}
          <path d="M5.65 14.3v1.6M18.35 14.3v1.6" strokeWidth={1.25} />
          {/* Pediment crest dot */}
          <circle cx={12} cy={8.5} r={0.95} fill="currentColor" stroke="none" />
        </>
      ) : (
        <>
          {/* Stylized ocean swell */}
          <path
            d="M2.2 19.6c1.8-.9 3.6-.9 5.4 0s3.6.9 5.4 0 3.6-.9 5.4 0 2.5.6 3.4 0"
            fill="none"
            strokeWidth={1.25}
            strokeOpacity={0.78}
          />
          {/* Carved caravel hull */}
          <path
            d="M3.2 14.6h14.4l2.7-2.6 1 1.6-2.4 4.2H5.6l-2.4-3.2z"
            fill="currentColor"
            fillOpacity={0.48}
            strokeWidth={1.3}
          />
          {/* Hull strake highlight & stern lantern */}
          <path d="M4.8 16.2h12.2" strokeWidth={0.95} strokeOpacity={0.62} />
          <circle cx={3.6} cy={13.1} r={0.75} fill="currentColor" stroke="none" />
          {/* Main mast & bowsprit */}
          <path d="M11.6 14.5V3.4M17.6 14.2L21.5 10" strokeWidth={1.35} />
          {/* Masthead pennant */}
          <path d="M11.6 3.4l3.9 1.1-3.9 1.2z" fill="currentColor" fillOpacity={0.82} stroke="none" />
          {/* Billowing fore & main square sails */}
          <path
            d="M11.6 6.2c3.2.1 5.6 1.2 6.7 3.8-1.4 1.4-4 1.8-6.7 1.6z"
            fill="currentColor"
            fillOpacity={0.34}
            strokeWidth={1.25}
          />
          <path
            d="M11.6 7.4C8.9 7.8 7 9 6 11.4c1.6 1.1 3.6 1.5 5.6 1.3z"
            fill="currentColor"
            fillOpacity={0.22}
            strokeWidth={1.15}
          />
          {/* Subtle upper compass star */}
          <path
            d="M6.4 3.2l.55 1.45 1.45.55-1.45.55-.55 1.45-.55-1.45-1.45-.55 1.45-.55z"
            fill="currentColor"
            stroke="none"
            opacity={0.88}
          />
        </>
      )}
    </SvgFrame>
  );
});

export const RailTabIcon = memo(function RailTabIcon({
  tab,
  size = 20,
  className,
  title,
  tone,
}: RailTabIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {tab === 'state' && (
        <>
          <path d="M4 19.5V10l8-5.5 8 5.5v9.5H4z" fill="currentColor" fillOpacity={0.22} />
          <path d="M9.5 19.5v-5.5h5v5.5" />
        </>
      )}
      {tab === 'war' && <path d="M4.5 19.5L19 5M14.5 5H19v4.5M19.5 19.5L5 5M9.5 5H5v4.5" />}
      {tab === 'journal' && (
        <>
          <path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5z" fill="currentColor" fillOpacity={0.2} />
          <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" />
        </>
      )}
      {tab === 'diplomacy' && (
        <>
          <rect x={3.5} y={6} width={17} height={12} rx={2} fill="currentColor" fillOpacity={0.18} />
          <path d="M4 7l8 5.8L20 7" />
        </>
      )}
      {tab === 'market' && (
        <>
          <ellipse cx={12} cy={7.5} rx={6.5} ry={2.8} fill="currentColor" fillOpacity={0.26} />
          <path d="M5.5 7.5v9c0 1.6 2.9 2.8 6.5 2.8s6.5-1.2 6.5-2.8v-9" />
        </>
      )}
      {tab === 'trade' && (
        <>
          <path d="M4 15.5h16l-2 4H6l-2-4z" fill="currentColor" fillOpacity={0.26} />
          <path d="M12 4.5v11M12 5.5l6 7.5h-6M12 8.2L7 13h5" fill="currentColor" fillOpacity={0.16} />
        </>
      )}
      {tab === 'politics' && (
        <>
          <path d="M4 10L12 4.5 20 10H4z" fill="currentColor" fillOpacity={0.24} />
          <path d="M6.5 10v8.5M12 10v8.5M17.5 10v8.5M4 18.5h16" />
        </>
      )}
      {tab === 'tech' && (
        <>
          <circle cx={12} cy={10} r={5} fill="currentColor" fillOpacity={0.22} />
          <path d="M9.5 15.5h5M10 18.5h4M12 2.5v1.5M4.5 10H6M18 10h1.5" />
        </>
      )}
      {tab === 'ledger' && (
        <>
          <path d="M3.5 19h17M6.5 19v-6M12 19V9M17.5 19V5.5" strokeWidth={2} />
          <path d="M5.5 10.5l6.5-4 5.5-2" />
        </>
      )}
    </SvgFrame>
  );
});

function renderUiPaths(name: UiIconName): ReactNode {
  switch (name) {
    case 'treasury':
    case 'tax':
      return (
        <>
          <ellipse cx={12} cy={7.2} rx={6.8} ry={2.8} fill="currentColor" fillOpacity={0.28} />
          <path d="M5.2 7.2v4.6c0 1.6 3 2.8 6.8 2.8s6.8-1.2 6.8-2.8V7.2" />
          <path d="M5.2 11.8v4.8c0 1.6 3 2.8 6.8 2.8s6.8-1.2 6.8-2.8v-4.8" />
        </>
      );
    case 'gdp':
      return (
        <>
          <path d="M3.5 19.5h17M6.5 19.5v-6M12 19.5V9.5M17.5 19.5V5.5" strokeWidth={1.9} />
          <path d="M5.5 11.5l6-4.5 6.5-2.5" />
        </>
      );
    case 'legitimacy':
      return (
        <>
          <path d="M12 3.5v17M7.5 20.5h9M4.5 7.5h15" />
          <path d="M4.5 7.5L2.8 13a2.4 2.4 0 0 0 3.4 0L4.5 7.5zM19.5 7.5L17.8 13a2.4 2.4 0 0 0 3.4 0l-1.7-5.5z" fill="currentColor" fillOpacity={0.24} />
        </>
      );
    case 'control':
    case 'defensive-pact':
      return (
        <path
          d="M12 3.2l7.5 3v5.5c0 4.6-3.2 7.6-7.5 9.1-4.3-1.5-7.5-4.5-7.5-9.1V6.2l7.5-3z"
          fill="currentColor"
          fillOpacity={0.24}
        />
      );
    case 'access':
      return (
        <>
          <path d="M5.5 20L9.5 4.5h5L18.5 20" fill="currentColor" fillOpacity={0.2} />
          <path d="M12 7v2.5M12 12v2.5M12 17v2" />
        </>
      );
    case 'population':
    case 'manpower':
      return (
        <>
          <circle cx={9.2} cy={7.5} r={3} fill="currentColor" fillOpacity={0.24} />
          <path d="M3.8 19.5a5.4 5.4 0 0 1 10.8 0" />
          <circle cx={16.8} cy={8.8} r={2.3} />
          <path d="M15.2 19a4.2 4.2 0 0 1 5.2-2.2" />
        </>
      );
    case 'sol':
    case 'sun':
      return (
        <>
          <circle cx={12} cy={12} r={4.2} fill="currentColor" fillOpacity={0.26} />
          <path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" />
        </>
      );
    case 'literacy':
      return (
        <>
          <path d="M3.5 5.5h6a2.5 2.5 0 0 1 2.5 2.5v11a2 2 0 0 0-2-2h-6.5V5.5z" fill="currentColor" fillOpacity={0.22} />
          <path d="M20.5 5.5h-6A2.5 2.5 0 0 0 12 8v11a2 2 0 0 1 2-2h6.5V5.5z" fill="currentColor" fillOpacity={0.14} />
        </>
      );
    case 'envoys':
      return (
        <>
          <rect x={3.2} y={5.5} width={17.6} height={13} rx={2} fill="currentColor" fillOpacity={0.18} />
          <path d="M3.8 6.5l8.2 6 8.2-6" />
        </>
      );
    case 'prestige':
      return (
        <>
          <path d="M3.5 17.5h17l1-9.5-4.8 3.6L12 5.5l-4.7 6.1L2.5 8l1 9.5z" fill="currentColor" fillOpacity={0.26} />
          <path d="M4.5 20h15" />
        </>
      );
    case 'construction':
    case 'build':
      return (
        <>
          <path d="M5 19l8.5-8.5" strokeWidth={2.2} />
          <path d="M11 4.5l6.5 6.5-2.6 2.6-6.5-6.5L11 4.5z" fill="currentColor" fillOpacity={0.28} />
        </>
      );
    case 'wage':
      return (
        <>
          <circle cx={12} cy={12} r={8} fill="currentColor" fillOpacity={0.18} />
          <path d="M12 7v10M9.5 9.5c0-1 1.1-1.7 2.5-1.7s2.5.7 2.5 1.7-1.1 1.6-2.5 2-2.5 1-2.5 2 1.1 1.8 2.5 1.8 2.5-.8 2.5-1.8" />
        </>
      );
    case 'debt':
      return (
        <>
          <rect x={4} y={5.5} width={16} height={13} rx={2} fill="currentColor" fillOpacity={0.18} />
          <path d="M4 10h16M8.5 14.5h3M15.5 14.5h1" />
        </>
      );
    case 'trade':
    case 'trade-pact':
    case 'trade-rail':
      return (
        <>
          <path d="M4 15.5h16l-2 4H6l-2-4z" fill="currentColor" fillOpacity={0.28} />
          <path d="M12 4v11.5M12 5l6 7.5h-6M12 7.8L7 13h5" fill="currentColor" fillOpacity={0.16} />
        </>
      );
    case 'customs-union':
      return (
        <>
          <circle cx={9} cy={12} r={5} fill="currentColor" fillOpacity={0.18} />
          <circle cx={15} cy={12} r={5} fill="currentColor" fillOpacity={0.18} />
        </>
      );
    case 'supply':
      return (
        <>
          <rect x={4} y={6} width={16} height={12.5} rx={1.5} fill="currentColor" fillOpacity={0.2} />
          <path d="M4 12h16M12 6v12.5" />
        </>
      );
    case 'warscore':
    case 'war':
      return <path d="M4.5 19.5L19 5M14.5 5H19v4.5M19.5 19.5L5 5M9.5 5H5v4.5" />;
    case 'alliance':
      return (
        <>
          <path d="M4 11l4.5-4.5L12 10l3.5-3.5L20 11l-8 8-8-8z" fill="currentColor" fillOpacity={0.24} />
        </>
      );
    case 'rival':
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.16} />
          <path d="M8.5 9.5l2.5 2-2.5 2M15.5 9.5l-2.5 2 2.5 2M8.5 16h7" />
        </>
      );
    case 'embargo':
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
          <path d="M6.2 6.2l11.6 11.6" strokeWidth={2} />
        </>
      );
    case 'truce':
      return (
        <>
          <path d="M5 19V5h11l-2.5 3.5L16 12H5" fill="currentColor" fillOpacity={0.22} />
        </>
      );
    case 'spy':
      return (
        <>
          <path d="M2.5 12C5 7.5 8.2 5.8 12 5.8s7 1.7 9.5 6.2c-2.5 4.5-5.7 6.2-9.5 6.2S5 16.5 2.5 12z" fill="currentColor" fillOpacity={0.18} />
          <circle cx={12} cy={12} r={2.8} fill="currentColor" fillOpacity={0.35} />
        </>
      );
    case 'decree':
      return (
        <>
          <path d="M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 6 4.5z" fill="currentColor" fillOpacity={0.18} />
          <path d="M8 9h8M8 12.5h5" />
          <circle cx={15} cy={15.5} r={2} fill="currentColor" fillOpacity={0.36} />
        </>
      );
    case 'radicals':
      return (
        <>
          <path d="M12 3.5c-2.5 3-4.5 5.8-4.5 9.2a4.5 4.5 0 0 0 9 0c0-2.5-1.2-4.6-2.8-6.4-.4 1.8-1.4 2.5-2.1 2.5.7-2 .7-3.8.4-5.3z" fill="currentColor" fillOpacity={0.28} />
        </>
      );
    case 'loyalists':
      return (
        <path
          d="M12 19.8s-7-4.4-7-9.6A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7 2.8c0 5.2-7 9.6-7 9.6z"
          fill="currentColor"
          fillOpacity={0.26}
        />
      );
    case 'search':
      return (
        <>
          <circle cx={10.5} cy={10.5} r={6} fill="currentColor" fillOpacity={0.14} />
          <path d="M15 15l4.8 4.8" strokeWidth={2} />
        </>
      );
    case 'close':
    case 'cross':
      return <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" strokeWidth={2.1} />;
    case 'lock':
      return (
        <>
          <rect x={5.5} y={10.5} width={13} height={9.5} rx={2} fill="currentColor" fillOpacity={0.22} />
          <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
        </>
      );
    case 'unlock':
      return (
        <>
          <rect x={5.5} y={10.5} width={13} height={9.5} rx={2} fill="currentColor" fillOpacity={0.22} />
          <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 6.7-1.4" />
        </>
      );
    case 'check':
      return <path d="M4.8 12.6l4.7 4.7 9.7-9.8" strokeWidth={2.2} />;
    case 'warn':
      return (
        <>
          <path d="M12 3.8L21 19.5H3L12 3.8z" fill="currentColor" fillOpacity={0.22} />
          <path d="M12 9.5v4.5M12 16.8v.4" strokeWidth={2} />
        </>
      );
    case 'arrow-up':
      return <path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" strokeWidth={2} />;
    case 'arrow-down':
      return <path d="M12 5v14M6.5 13.5L12 19l5.5-5.5" strokeWidth={2} />;
    case 'chevron-down':
      return <path d="M6 9l6 6 6-6" strokeWidth={2} />;
    case 'chevron-right':
      return <path d="M9 6l6 6-6 6" strokeWidth={2} />;
    case 'play':
      return <polygon points="7,4.8 19.5,12 7,19.2" fill="currentColor" fillOpacity={0.85} />;
    case 'pause':
      return (
        <>
          <rect x={6.5} y={5} width={3.8} height={14} rx={0.8} fill="currentColor" />
          <rect x={13.7} y={5} width={3.8} height={14} rx={0.8} fill="currentColor" />
        </>
      );
    case 'star':
      return (
        <polygon
          points="12,3.5 14.6,8.8 20.5,9.6 16.2,13.8 17.2,19.6 12,16.8 6.8,19.6 7.8,13.8 3.5,9.6 9.4,8.8"
          fill="currentColor"
          fillOpacity={0.28}
        />
      );
    case 'pin':
      return (
        <>
          <path d="M8.5 4.5h7l-1.5 5.5 3 2.5H7l3-2.5-1.5-5.5z" fill="currentColor" fillOpacity={0.26} />
          <path d="M12 12.5V20" />
        </>
      );
    case 'filter':
      return <path d="M4 5.5h16l-6.2 6.8V19l-3.6-1.8v-4.9L4 5.5z" fill="currentColor" fillOpacity={0.22} />;
    case 'globe':
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
          <path d="M3.5 12h17M12 3.5a12 12 0 0 1 0 17M12 3.5a12 12 0 0 0 0 17" />
        </>
      );
    case 'europe':
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
          <path d="M7.5 14.5l2-4 3.5-2 3 1.5-1 3.5-3.5 1.5-4-.5z" fill="currentColor" fillOpacity={0.34} />
        </>
      );
    case 'dusk':
      return (
        <>
          <path d="M3 16.5h18" />
          <path d="M6.5 16.5a5.5 5.5 0 0 1 11 0" fill="currentColor" fillOpacity={0.28} />
          <path d="M12 5v2.5M6.2 7.8l1.6 1.6M17.8 7.8l-1.6 1.6" />
        </>
      );
    case 'moon':
      return (
        <path
          d="M17.2 15.8A7.6 7.6 0 0 1 8.2 6.8a7.6 7.6 0 0 1 1-3.6A8.4 8.4 0 1 0 20.8 14.8a7.6 7.6 0 0 1-3.6 1z"
          fill="currentColor"
          fillOpacity={0.28}
        />
      );
    case 'menu':
      return <path d="M4 6.5h16M4 12h16M4 17.5h16" strokeWidth={2} />;
    case 'cabinet':
      return (
        <>
          <circle cx={12} cy={7.5} r={3} fill="currentColor" fillOpacity={0.26} />
          <path d="M5.5 19.5a6.5 6.5 0 0 1 13 0M4 11.5l2-1.5M20 11.5l-2-1.5" />
        </>
      );
    case 'locate':
      return (
        <>
          <circle cx={12} cy={12} r={5.5} fill="currentColor" fillOpacity={0.18} />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
          <circle cx={12} cy={12} r={1.6} fill="currentColor" />
        </>
      );
    case 'reset':
      return (
        <>
          <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
          <path d="M4.5 4.5V9H9" />
        </>
      );
    case 'info':
    default:
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.16} />
          <path d="M12 10.5v5.5M12 7.5v.5" strokeWidth={2} />
        </>
      );
  }
}

export const UiIcon = memo(function UiIcon({
  name,
  size = 16,
  className,
  title,
  tone,
}: UiIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderUiPaths(name)}
    </SvgFrame>
  );
});

export const StatIcon = UiIcon;
