import { memo, type ReactNode } from 'react';
import { HISTORICAL_MONUMENTS, getMonumentById, type MonumentArchetype } from '../../data/monuments.ts';
import { TECH_COUNT, type TechBranch } from '../../data/techTree.ts';
import { SvgFrame, type BaseIconProps } from './types.tsx';

export const TECH_ICON_IDS: readonly number[] = Array.from({ length: TECH_COUNT }, (_, i) => i);
export const TECH_DISCIPLINE_KEYS = ['production', 'logistics', 'statecraft'] as const;
export type TechDisciplineKey = TechBranch | 'military' | 'society';

export const MONUMENT_ICON_IDS: readonly string[] = HISTORICAL_MONUMENTS.map((m) => m.id);

export interface TechIconProps extends BaseIconProps {
  techId: number;
}

export interface TechDisciplineIconProps extends BaseIconProps {
  branch: TechDisciplineKey;
}

export interface MonumentIconProps extends BaseIconProps {
  monumentId?: string;
  archetype?: MonumentArchetype;
}

/** 30 distinct meaningful engraved silhouettes for every technology in `TECH_TREE` (0..29). */
function renderTechPaths(techId: number): ReactNode {
  switch (techId) {
    // ---- Production (0..9) ----
    case 0: // Guild Standardization — Caliper & seal
      return (
        <>
          <path d="M12 4l6 15M12 4L6 19M7.5 14h9" />
          <circle cx={12} cy={6.5} r={2} fill="currentColor" fillOpacity={0.28} />
        </>
      );
    case 1: // Four-Field Crop Rotation — 4-quadrant field wheel
      return (
        <>
          <circle cx={12} cy={12} r={8} fill="currentColor" fillOpacity={0.14} />
          <path d="M12 4v16M4 12h16M7 7l3 3M14 14l3 3" />
        </>
      );
    case 2: // Coke Blast Furnaces — Blast furnace & flame
      return (
        <>
          <path d="M6 20V10l3-5.5h6L18 10v10H6z" fill="currentColor" fillOpacity={0.2} />
          <path d="M12 11c-1.8 2-2.2 3.6-1 5a2 2 0 0 0 3-1c0-1.5-.8-2.8-2-4z" fill="currentColor" fillOpacity={0.35} />
        </>
      );
    case 3: // Atmospheric Steam Engine — Piston beam & steam cloud
      return (
        <>
          <rect x={5} y={11} width={6} height={8.5} rx={1} fill="currentColor" fillOpacity={0.22} />
          <path d="M8 11V6.5l10 3M18 9.5v9.5M4 19.5h16" />
        </>
      );
    case 4: // Mechanical Power Looms — Loom frame & shuttle weave
      return (
        <>
          <rect x={4.5} y={5} width={15} height={14} rx={1.5} fill="currentColor" fillOpacity={0.14} />
          <path d="M8.5 5v14M12 5v14M15.5 5v14M4.5 10h15M4.5 14.5h15" />
        </>
      );
    case 5: // Puddling & Rolling Mills — Twin rollers & steel bar
      return (
        <>
          <circle cx={9} cy={8.5} r={3} fill="currentColor" fillOpacity={0.24} />
          <circle cx={9} cy={16} r={3} fill="currentColor" fillOpacity={0.24} />
          <path d="M3 12.2h18M17 9.5l3 2.7-3 2.8" />
        </>
      );
    case 6: // Bessemer Steelworks — Tilting Bessemer converter
      return (
        <>
          <path d="M7.5 19.5V10l2.5-5.5h4L16.5 10v9.5H7.5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M12 2.5v2M8.5 3.5l1 1.5M15.5 3.5l-1 1.5M4 19.5h16" />
        </>
      );
    case 7: // Industrial Chemistry — Retort flask & bubbles
      return (
        <>
          <path d="M9.5 4h5v4.5l4.5 7.5a3 3 0 0 1-2.6 4.5H7.6A3 3 0 0 1 5 16l4.5-7.5V4z" fill="currentColor" fillOpacity={0.22} />
          <path d="M8 15.5h8" />
        </>
      );
    case 8: // Polyphase Electrification — Dynamo coil & lightning
      return (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
          <polygon points="13,5.5 8,12.5 12,12.5 11,18.5 16,11.5 12,11.5" fill="currentColor" fillOpacity={0.34} />
        </>
      );
    case 9: // Automated Assembly — Conveyor & twin cogs
      return (
        <>
          <circle cx={8} cy={9} r={3} fill="currentColor" fillOpacity={0.24} />
          <circle cx={16} cy={9} r={3} fill="currentColor" fillOpacity={0.24} />
          <rect x={4} y={15} width={16} height={4} rx={2} fill="currentColor" fillOpacity={0.2} />
        </>
      );

    // ---- Logistics & Commerce (10..19) ----
    case 10: // Double-Entry Bookkeeping — Open twin-column ledger
      return (
        <>
          <path d="M3.5 5.5h7a2 2 0 0 1 1.5 1 2 2 0 0 1 1.5-1h7v13h-7a2 2 0 0 0-1.5 1 2 2 0 0 0-1.5-1h-7v-13z" fill="currentColor" fillOpacity={0.18} />
          <path d="M12 6.5v13M6 9.5h3.5M14.5 9.5H18M6 13h3.5M14.5 13H18" />
        </>
      );
    case 11: // Turnpike Trusts — Tollgate & milestone road
      return (
        <>
          <path d="M6.5 20L10 6h4l3.5 14" fill="currentColor" fillOpacity={0.18} />
          <path d="M4 11h16M12 8.5v2M12 13.5v2.5" />
        </>
      );
    case 12: // Lock & Summit Canals — Stepped lock gates
      return (
        <>
          <path d="M3.5 7.5h5v11.5h-5M15.5 7.5h5v11.5h-5" fill="currentColor" fillOpacity={0.2} />
          <path d="M8.5 11.5l3.5 2 3.5-2M8.5 16l3.5 2 3.5-2" />
        </>
      );
    case 13: // Chartered Commodity Bourses — Arcade bourse & bell
      return (
        <>
          <path d="M3.5 10L12 4.5 20.5 10h-17z" fill="currentColor" fillOpacity={0.24} />
          <path d="M6 10v9M12 10v9M18 10v9M3.5 19h17" />
        </>
      );
    case 14: // Joint-Stock Banking — Vault & share certificate
      return (
        <>
          <rect x={4} y={5} width={16} height={14} rx={2} fill="currentColor" fillOpacity={0.18} />
          <circle cx={12} cy={12} r={3.5} fill="currentColor" fillOpacity={0.26} />
          <path d="M12 8.5v7M8.5 12h7" />
        </>
      );
    case 15: // Steam Navigation & Docks — Paddle-steamer funnel
      return (
        <>
          <path d="M3.5 15h17l-2 4H5.5l-2-4z" fill="currentColor" fillOpacity={0.26} />
          <path d="M9.5 15V7.5h3V15M14.5 15v-5h2.5v5M11 5.5c1-1.2 3-1.2 4 0" />
        </>
      );
    case 16: // Trunk Railway Networks — Locomotive & iron rails
      return (
        <>
          <rect x={6} y={5} width={12} height={10} rx={2} fill="currentColor" fillOpacity={0.22} />
          <path d="M8.5 15L6 20M15.5 15L18 20M7.2 18h9.6M9 9.5h6" />
        </>
      );
    case 17: // Telegraph Clearing — Telegraph pole & signal waves
      return (
        <>
          <path d="M12 20V5M6 8h12M8 11.5h8" />
          <path d="M4.5 5.5a3 3 0 0 1 0 5M19.5 5.5a3 3 0 0 0 0 5" />
        </>
      );
    case 18: // Central Reserve Banking — Bullion vault & crown
      return (
        <>
          <polygon points="4,18 6.5,12.5 17.5,12.5 20,18" fill="currentColor" fillOpacity={0.24} />
          <polygon points="7,12.5 9,7.5 15,7.5 17,12.5" fill="currentColor" fillOpacity={0.18} />
          <path d="M12 4v2" />
        </>
      );
    case 19: // Oil Tankers & Grid Logistics — Tanker hull & grid
      return (
        <>
          <path d="M3 14.5h18l-2 4.5H5l-2-4.5z" fill="currentColor" fillOpacity={0.24} />
          <rect x={6.5} y={9} width={11} height={5.5} rx={1} fill="currentColor" fillOpacity={0.16} />
          <path d="M10 9V6.5h4V9" />
        </>
      );

    // ---- Statecraft & Society (20..29) ----
    case 20: // Cadastral Land Surveys — Theodolite & survey grid
      return (
        <>
          <rect x={4.5} y={4.5} width={15} height={15} rx={1.5} fill="currentColor" fillOpacity={0.14} />
          <path d="M4.5 11.5h15M11.5 4.5v15M14.5 14.5l3 3" />
        </>
      );
    case 21: // Printing & Political Press — Printing press & broadsheet
      return (
        <>
          <rect x={5} y={4.5} width={14} height={15} rx={1.5} fill="currentColor" fillOpacity={0.18} />
          <path d="M8 8.5h8M8 12h8M8 15.5h5" />
        </>
      );
    case 22: // Statistical Bureaus — Bar chart & dossier
      return (
        <>
          <path d="M4 19h16M7 19v-6M12 19V9M17 19V6" strokeWidth={2} />
          <path d="M6 10l5-3.5 6-2" />
        </>
      );
    case 23: // Public Primary Schooling — Open schoolbook & lantern
      return (
        <>
          <path d="M3.5 6.5h6.5a2 2 0 0 1 2 2v10.5a2 2 0 0 0-2-2H3.5V6.5z" fill="currentColor" fillOpacity={0.22} />
          <path d="M20.5 6.5H14a2 2 0 0 0-2 2v10.5a2 2 0 0 1 2-2h6.5V6.5z" fill="currentColor" fillOpacity={0.14} />
        </>
      );
    case 24: // Constitutional Charters — Unrolled charter & wax seal
      return (
        <>
          <path d="M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 6 4.5z" fill="currentColor" fillOpacity={0.16} />
          <path d="M8 9h8M8 12.5h5" />
          <circle cx={15} cy={15.5} r={2.2} fill="currentColor" fillOpacity={0.35} />
        </>
      );
    case 25: // Meritocratic Civil Service — Laurels & quill
      return (
        <>
          <circle cx={12} cy={10} r={5.5} fill="currentColor" fillOpacity={0.2} />
          <path d="M9.5 15l-1.5 5.5 4-2 4 2-1.5-5.5M12 7.5v5M9.8 10h4.4" />
        </>
      );
    case 26: // Trade Union Recognition — Clasped hands / solidarity gear
      return (
        <>
          <circle cx={12} cy={12} r={7.5} fill="currentColor" fillOpacity={0.16} />
          <path d="M8.5 12.5l2.5 2.5 5-5.5" strokeWidth={2} />
        </>
      );
    case 27: // Polytechnic Universities — Telescope / observatory dome
      return (
        <>
          <path d="M5 17a7 7 0 0 1 14 0H5z" fill="currentColor" fillOpacity={0.24} />
          <path d="M3.5 19.5h17M14 9l5-4" />
        </>
      );
    case 28: // Mass Franchise & Parties — Ballot box & crowd
      return (
        <>
          <rect x={4.5} y={10.5} width={15} height={9} rx={1.5} fill="currentColor" fillOpacity={0.2} />
          <path d="M9 10.5l2-5.5h4l-1.5 5.5M8.5 14h7" />
        </>
      );
    case 29: // Social Insurance State — Protective shield & heart
    default:
      return (
        <>
          <path d="M12 3.5l7.5 3v5c0 4.5-3.2 7.5-7.5 9-4.3-1.5-7.5-4.5-7.5-9v-5l7.5-3z" fill="currentColor" fillOpacity={0.2} />
          <path d="M12 15.5s-3.5-2.2-3.5-4.6a2 2 0 0 1 3.5-1.3 2 2 0 0 1 3.5 1.3c0 2.4-3.5 4.6-3.5 4.6z" fill="currentColor" fillOpacity={0.35} />
        </>
      );
  }
}

export const TechIcon = memo(function TechIcon({
  techId,
  size = 16,
  className,
  title,
  tone,
}: TechIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {renderTechPaths(techId)}
    </SvgFrame>
  );
});

export const TechDisciplineIcon = memo(function TechDisciplineIcon({
  branch,
  size = 16,
  className,
  title,
  tone,
}: TechDisciplineIconProps) {
  return (
    <SvgFrame size={size} className={className} title={title} tone={tone}>
      {branch === 'production' ? (
        <>
          <circle cx={12} cy={12} r={4.2} fill="currentColor" fillOpacity={0.24} />
          <path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18" />
        </>
      ) : branch === 'logistics' ? (
        <>
          <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
          <polygon points="15.8,8.2 13.4,13.4 8.2,15.8 10.6,10.6" fill="currentColor" fillOpacity={0.32} />
        </>
      ) : branch === 'military' ? (
        <path d="M5 19L19 5M14.5 5H19v4.5M19 19L5 5M9.5 5H5v4.5" />
      ) : (
        <>
          <path d="M4.5 9.5L12 4.5l7.5 5h-15z" fill="currentColor" fillOpacity={0.24} />
          <path d="M7 9.5V18M12 9.5V18M17 9.5V18M4 18h16M3.5 20.5h17" />
        </>
      )}
    </SvgFrame>
  );
});

/**
 * Architectural landmark silhouettes for all 26 historical European monuments.
 * Tailors signature features (twin gothic spires, grand dome, triumphal gate, kremlin towers, baroque wings)
 * while maintaining consistent 24x24 engraved duotone weight.
 */
function renderMonumentPaths(monumentId: string | undefined, archetype: MonumentArchetype): ReactNode {
  switch (monumentId) {
    case 'hagia_sophia': // Grand dome + twin minarets
      return (
        <>
          <path d="M7.5 12a4.5 4.5 0 0 1 9 0" fill="currentColor" fillOpacity={0.28} />
          <path d="M4.5 20V6l1-2 1 2v14M17.5 20V6l1-2 1 2v14M7 12h10v8H7v-8zM3 20h18" />
        </>
      );
    case 'moscow_kremlin': // Spasskaya clock tower & crenelated wall
      return (
        <>
          <path d="M12 3l2.5 5h-5L12 3z" fill="currentColor" fillOpacity={0.32} />
          <path d="M9.5 8h5v12h-5V8z" fill="currentColor" fillOpacity={0.2} />
          <path d="M3.5 20v-7h2v1.5h2V13h2M14.5 13h2v1.5h2V13h2v7M3 20h18" />
        </>
      );
    case 'brandenburg_gate': // Quadriga pediment + 5 colonnade bays
      return (
        <>
          <rect x={4} y={7.5} width={16} height={3} fill="currentColor" fillOpacity={0.28} />
          <path d="M9.5 7.5V5h5v2.5M5.5 10.5v9M9 10.5v9M12 10.5v9M15 10.5v9M18.5 10.5v9M3.5 19.5h17" />
        </>
      );
    case 'acropolis_parthenon': // Stepped stylobate + triangular pediment
      return (
        <>
          <path d="M3.5 9.5L12 4.5l8.5 5h-17z" fill="currentColor" fillOpacity={0.28} />
          <path d="M6 9.5v8M10 9.5v8M14 9.5v8M18 9.5v8M4 17.5h16M3 20h18" />
        </>
      );
    case 'mont_saint_michel': // Stepped tidal mount + soaring abbey spire
      return (
        <>
          <path d="M3.5 20l4-6.5h9l4 6.5h-17z" fill="currentColor" fillOpacity={0.24} />
          <path d="M8.5 13.5V9.5h7v4M12 3.5l2 6h-4l2-6z" fill="currentColor" fillOpacity={0.3} />
        </>
      );
    case 'belem_tower': // River bastion + Moorish bartizan turrets
      return (
        <>
          <path d="M6 20V8h12v12H6z" fill="currentColor" fillOpacity={0.22} />
          <path d="M5 8V6h2.5v2M16.5 8V6H19v2M9.5 8V5h5v3M3 20h18M9.5 15.5a2.5 2.5 0 0 1 5 0V20" />
        </>
      );
    default:
      break;
  }

  switch (archetype) {
    case 0: // Grand Dome Basilica (St. Peter's, Duomo di Firenze, St. Paul's)
      return (
        <>
          <path d="M7 11.5a5 5 0 0 1 10 0" fill="currentColor" fillOpacity={0.28} />
          <path d="M12 4v2.5M4.5 11.5h15V20h-15v-8.5zM8 15v5M12 15v5M16 15v5M3 20h18" />
        </>
      );
    case 1: // Royal Baroque Palace (Versailles, Schönbrunn, Winter Palace, Doge's Palace, Escorial, Bourse)
      return (
        <>
          <path d="M8.5 9.5L12 6.5l3.5 3h-7z" fill="currentColor" fillOpacity={0.3} />
          <path d="M3.5 12h5v8h-5v-8zM15.5 12h5v8h-5v-8zM8.5 9.5h7V20h-7V9.5z" fill="currentColor" fillOpacity={0.2} />
          <path d="M3 20h18M11 16h2v4h-2z" />
        </>
      );
    case 2: // Gothic Cathedral (Notre-Dame, Cologne, St. Vitus, Duomo di Milano)
      return (
        <>
          <path d="M5 20V8.5L7.5 4l2.5 4.5V20M14 20V8.5L16.5 4l2.5 4.5V20" fill="currentColor" fillOpacity={0.24} />
          <path d="M10 12h4v8h-4v-8zM12 7v5M3.5 20h17" />
        </>
      );
    case 3: // Fortress Citadel / Keep (Tower of London, Alhambra, Wawel, Kronborg, Edinburgh)
      return (
        <>
          <path d="M4.5 20V7h3v2.5h3V7h3v2.5h3V7h3v13h-15z" fill="currentColor" fillOpacity={0.24} />
          <path d="M10 20v-4.5a2 2 0 0 1 4 0V20M3 20h18" />
        </>
      );
    case 5: // East Asian Pagoda
      return (
        <>
          <path d="M5 19h14M7.5 19v-3h9v3M8.5 16v-2.5h7V16M9.5 13.5v-2.5h5v2.5M10.5 11V8.5h3V11" fill="currentColor" fillOpacity={0.22} />
          <path d="M6 16l6-1.5 6 1.5M7 13.5L12 12l5 1.5M8.5 11L12 9.5l3.5 1.5M12 4.5v4" />
        </>
      );
    case 6: // Stepped Temple Mountain
      return (
        <>
          <path d="M3 19h18v-2.5H3V19zm2.5-2.5h13V14h-13v2.5zm3-2.5h7v-2.5h-7V14z" fill="currentColor" fillOpacity={0.24} />
          <path d="M10.5 11.5L12 6l1.5 5.5M7 11.5L8 8.5l1 3M15 11.5l1-3 1 3M12 4.5V6" />
        </>
      );
    case 4: // Classical / Collegiate Landmark (Oxford, Bologna)
    default:
      return (
        <>
          <path d="M4 10L12 5l8 5H4z" fill="currentColor" fillOpacity={0.26} />
          <path d="M6.5 10v9M10.5 10v9M13.5 10v9M17.5 10v9M3.5 19h17" />
        </>
      );
  }
}

export const MonumentIcon = memo(function MonumentIcon({
  monumentId,
  archetype,
  size = 16,
  className,
  title,
  tone,
}: MonumentIconProps) {
  const def = monumentId ? getMonumentById(monumentId) : undefined;
  const resolvedArch: MonumentArchetype = archetype ?? def?.archetype ?? 1;
  return (
    <SvgFrame size={size} className={className} title={title ?? def?.name} tone={tone}>
      {renderMonumentPaths(monumentId, resolvedArch)}
    </SvgFrame>
  );
});
