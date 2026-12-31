import { memo, type ReactNode } from 'react';
import { BUILDINGS, BUILDING_COUNT } from '../../data/buildings.ts';
import { SvgFrame, type BaseIconProps } from './types.tsx';
import { UI_ATLAS_CARDS, uiAtlasStyle } from './uiAtlas.ts';

export const BUILDING_ICON_IDS: readonly number[] = Array.from({ length: BUILDING_COUNT }, (_, i) => i);

export interface BuildingIconProps extends BaseIconProps {
  buildingId: number;
  /** Default `'png'` renders the 96x96 studio brass medallion PNG; `'svg'` renders the inline 24x24 vector silhouette. */
  variant?: 'png' | 'svg';
}

/**
 * Distinct 24x24 architectural & industrial duotone silhouettes for all 27 buildings (0..26).
 * Uses `currentColor` + subtle translucent fill so every icon stays crisp across all 5 skins & Night mode.
 */
function renderBuildingPaths(buildingId: number): ReactNode {
  switch (buildingId) {
    case 0: // Grain Farm — Farmhouse & furrow rows
      return (
        <>
          <path d="M3 14.5l4.5-4.5L12 14.5V19H3v-4.5z" fill="currentColor" fillOpacity={0.2} />
          <path d="M12 14.5h9M12 17h9M12 19.5h9M16.5 6.5v5M14.5 8.5L16.5 6.5l2 2" />
        </>
      );
    case 1: // Timber Camp — Conifer & logging axe
      return (
        <>
          <path d="M9 3.5l-5 8h3l-3.5 5.5h11L11 11.5h3L9 3.5z" fill="currentColor" fillOpacity={0.22} />
          <path d="M9 17v3.5M15.5 20.5l4-9.5M18 11.5l3 1.5-1.2 2.5-3-1.5" />
        </>
      );
    case 2: // Coal Mine — Adit tunnel & coal cart
      return (
        <>
          <path d="M4 19V10a8 8 0 0 1 16 0v9" fill="currentColor" fillOpacity={0.18} />
          <path d="M8 19v-5a4 4 0 0 1 8 0v5M3 19h18M10 15.5h4" />
        </>
      );
    case 3: // Iron Mine — Shaft headframe & pickaxe
      return (
        <>
          <path d="M5 19.5L10.5 5h3L19 19.5M7.5 14h9M3.5 19.5h17" />
          <circle cx={12} cy={7.5} r={2} fill="currentColor" fillOpacity={0.28} />
        </>
      );
    case 4: // Fiber Estate — Manor barn & flax sheaf
      return (
        <>
          <path d="M4 12.5l8-6 8 6V19H4v-6.5z" fill="currentColor" fillOpacity={0.18} />
          <path d="M9 19v-4.5h6V19M12 6.5v-3" />
        </>
      );
    case 5: // Oil Well — Tall lattice derrick & drop
      return (
        <>
          <path d="M8 20L11 4h2l3 16M9 14h6M10 9.5h4M5 20h14" />
          <path d="M18.5 7.5c0 0-2 2.4-2 3.8a2 2 0 0 0 4 0c0-1.4-2-3.8-2-3.8z" fill="currentColor" fillOpacity={0.32} />
        </>
      );
    case 6: // Sawmill — Mill shed & circular saw blade
      return (
        <>
          <path d="M3.5 11l6-5 6 5v8.5h-12V11z" fill="currentColor" fillOpacity={0.18} />
          <circle cx={17} cy={15} r={4.2} fill="currentColor" fillOpacity={0.22} />
          <circle cx={17} cy={15} r={1.2} />
        </>
      );
    case 7: // Textile Mill — Sawtooth factory roof & chimney
      return (
        <>
          <path d="M3 19.5v-8l4.5-3v3l4.5-3v3l4.5-3v11H3z" fill="currentColor" fillOpacity={0.22} />
          <path d="M17.5 19.5V5h3v14.5M7 15h2M11.5 15h2" />
        </>
      );
    case 8: // Furniture Workshop — Gabled guildhall & plane
      return (
        <>
          <path d="M4 11l8-6 8 6v8.5H4V11z" fill="currentColor" fillOpacity={0.18} />
          <path d="M8.5 15h7M9.5 15v4.5M14.5 15v4.5M9.5 11.5h5" />
        </>
      );
    case 9: // Tool Workshop — Forge roof & gear/anvil
      return (
        <>
          <path d="M3.5 10.5l5-4.5h7l5 4.5V19h-17v-8.5z" fill="currentColor" fillOpacity={0.18} />
          <path d="M8 14.5h8l-1.5 2.5h-5L8 14.5zM12 10.5v4" />
        </>
      );
    case 10: // Steel Foundry — Twin blast furnaces & molten pour
      return (
        <>
          <path d="M4 19.5V8l3-3.5h2.5V19.5M11.5 19.5V7l3-2.5H17V19.5M3 19.5h18" fill="currentColor" fillOpacity={0.22} />
          <path d="M18 11h2.5v8.5M6.5 13h2M14 13h2" />
        </>
      );
    case 11: // Paper Mill — Waterwheel mill & sheet
      return (
        <>
          <path d="M4 19V9.5l5.5-4.5L15 9.5V19H4z" fill="currentColor" fillOpacity={0.18} />
          <circle cx={18} cy={15.5} r={3.5} fill="currentColor" fillOpacity={0.22} />
          <path d="M7.5 12h4M7.5 15h4" />
        </>
      );
    case 12: // Precision Guild — Clocktower atelier
      return (
        <>
          <path d="M7 19.5V9l5-5.5L17 9v10.5H7z" fill="currentColor" fillOpacity={0.2} />
          <circle cx={12} cy={11.5} r={3} />
          <path d="M12 10v1.6l1.2.8M4 19.5h16" />
        </>
      );
    case 13: // Arms Foundry — Arsenal hall & cannon barrel
      return (
        <>
          <path d="M4 19.5v-9h16v9M4 10.5l3-4.5h10l3 4.5" fill="currentColor" fillOpacity={0.18} />
          <path d="M8 15.5l8-2.5M9.5 17.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />
        </>
      );
    case 14: // Power Plant — Turbine hall & lightning bolt
      return (
        <>
          <path d="M3.5 19.5V10h17v9.5H3.5z" fill="currentColor" fillOpacity={0.18} />
          <path d="M6.5 10V5h3v5M14.5 10V5h3v5" />
          <path d="M12.8 11.5l-2.8 3.6h2.2l-.8 3.4 2.8-3.6H12l.8-3.4z" fill="currentColor" fillOpacity={0.35} />
        </>
      );
    case 15: // Road Depot — Cobblestone highway & milestone
      return (
        <>
          <path d="M6 20L10 4h4l4 16H6z" fill="currentColor" fillOpacity={0.2} />
          <path d="M12 6.5v2.5M12 11.5v2.5M12 16.5v2" />
        </>
      );
    case 16: // Port Dock — Crane, quay & waves
      return (
        <>
          <path d="M4 16h16M7 16V6l9 3M15 8.8V13" />
          <path d="M3 19.5c2-1.2 4-1.2 6 0s4 1.2 6 0 4-1.2 6 0" />
          <rect x={12.5} y={13} width={4.5} height={3} fill="currentColor" fillOpacity={0.25} />
        </>
      );
    case 17: // Canal Lock — Lock gates & stepped water
      return (
        <>
          <path d="M3 7h6v12H3M15 7h6v12h-6" fill="currentColor" fillOpacity={0.18} />
          <path d="M9 11l3 2 3-2M9 16l3 2 3-2M9 7v12M15 7v12" />
        </>
      );
    case 18: // Rail Depot — Iron train shed & track
      return (
        <>
          <path d="M4 16V10a8 8 0 0 1 16 0v6H4z" fill="currentColor" fillOpacity={0.2} />
          <path d="M6 20l2-4M18 20l-2-4M7.2 18h9.6M10 11h4v3h-4z" />
        </>
      );
    case 19: // Urban Market — Covered market arcade
      return (
        <>
          <path d="M3.5 10l2-4.5h13l2 4.5H3.5z" fill="currentColor" fillOpacity={0.26} />
          <path d="M5 10v9.5M12 10v9.5M19 10v9.5M3.5 19.5h17M8.5 14h7" />
        </>
      );
    case 20: // Warehouse — Bonded brick storehouse & crates
      return (
        <>
          <path d="M3.5 9.5L12 4.5l8.5 5V19.5h-17V9.5z" fill="currentColor" fillOpacity={0.18} />
          <rect x={7.5} y={13} width={4} height={4} fill="currentColor" fillOpacity={0.24} />
          <rect x={12.5} y={13} width={4} height={4} fill="currentColor" fillOpacity={0.24} />
          <rect x={10} y={9.2} width={4} height={3.8} />
        </>
      );
    case 21: // Bank Exchange — Classical pillared bourse
      return (
        <>
          <path d="M3 9.5L12 4l9 5.5H3z" fill="currentColor" fillOpacity={0.24} />
          <path d="M5.5 9.5V18M9.8 9.5V18M14.2 9.5V18M18.5 9.5V18M3.5 18h17M3 20.5h18" />
        </>
      );
    case 22: // Trade Company — Chartered galleon hull & sails
      return (
        <>
          <path d="M4 15.5h16l-2 4H6l-2-4z" fill="currentColor" fillOpacity={0.28} />
          <path d="M12 4v11.5M12 5l6 7.5h-6M12 7.5L7 13h5" fill="currentColor" fillOpacity={0.16} />
        </>
      );
    case 23: // Admin Center — Domed chancery hall
      return (
        <>
          <path d="M7.5 10.5a4.5 4.5 0 0 1 9 0" fill="currentColor" fillOpacity={0.26} />
          <path d="M12 4v2M4 10.5h16v9H4v-9zM7 14v5.5M12 14v5.5M17 14v5.5" />
        </>
      );
    case 24: // University — Collegiate spire & open book
      return (
        <>
          <path d="M12 3.5l7.5 3.8L12 11l-7.5-3.7L12 3.5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M6.5 9.5v5.5c0 1.8 2.5 3.2 5.5 3.2s5.5-1.4 5.5-3.2V9.5M19.5 7.5v5.5" />
        </>
      );
    case 25: // Barracks — Star-fort garrison bastion
      return (
        <>
          <path d="M4 19.5V7h3v2.5h3V7h4v2.5h3V7h3v12.5H4z" fill="currentColor" fillOpacity={0.22} />
          <path d="M10 19.5v-4.5a2 2 0 0 1 4 0v4.5" />
        </>
      );
    case 26: // Press & Hospital — Civic infirmary cross & news sheet
    default:
      return (
        <>
          <rect x={4} y={5} width={16} height={14.5} rx={2} fill="currentColor" fillOpacity={0.16} />
          <path d="M12 8.5v7.5M8.2 12.2h7.6" strokeWidth={2.2} />
        </>
      );
  }
}


export const BuildingIconSvg = memo(function BuildingIconSvg({
  buildingId,
  size = 24,
  className,
  title,
  tone,
}: Omit<BuildingIconProps, 'variant'>) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderBuildingPaths(buildingId)}
    </SvgFrame>
  );
});

export const BuildingIcon = memo(function BuildingIcon({
  buildingId,
  size = 24,
  className,
  title,
  tone,
  variant = 'png',
}: BuildingIconProps) {
  const key = BUILDINGS[buildingId]?.key;
  if (variant === 'svg' || !key) {
    return (
      <BuildingIconSvg
        buildingId={buildingId}
        size={size}
        className={className}
        title={title}
        tone={tone}
      />
    );
  }
  const cls = ['atlas-icon', 'atlas-building-icon', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  const atlasStyle = uiAtlasStyle(UI_ATLAS_CARDS, `buildings/bld_${key}`, size);
  if (!atlasStyle) {
    return (
      <BuildingIconSvg
        buildingId={buildingId}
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
      data-atlas-sprite={`buildings/bld_${key}`}
    />
  );
});
