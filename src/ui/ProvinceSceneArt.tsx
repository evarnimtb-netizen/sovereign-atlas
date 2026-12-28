import React, { memo } from 'react';

export interface ProvinceSceneArtProps {
  terrain: string; // 'plains' | 'farmland' | 'hills' | 'mountains' | 'forest' | 'marsh' | 'steppe' | ...
  isCoastal: boolean;
  urbanization: number; // 0..1
  gdpPerCapita?: number;
  lat?: number;
  stateName: string;
  height?: number;
}

type TerrainKind = 'mountains' | 'hills' | 'forest' | 'marsh' | 'steppe' | 'farmland';

function classifyTerrain(raw: string): TerrainKind {
  const t = (raw || '').toLowerCase();
  if (t.includes('mount') || t.includes('alp') || t.includes('peak') || t.includes('highland')) {
    return 'mountains';
  }
  if (t.includes('marsh') || t.includes('swamp') || t.includes('wetland') || t.includes('polder') || t.includes('delta')) {
    return 'marsh';
  }
  if (t.includes('forest') || t.includes('wood') || t.includes('taiga') || t.includes('pine')) {
    return 'forest';
  }
  if (t.includes('hill') || t.includes('upland') || t.includes('vine')) {
    return 'hills';
  }
  if (t.includes('steppe') || t.includes('prairie') || t.includes('savanna')) {
    return 'steppe';
  }
  return 'farmland';
}

function hashName(name: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < name.length; i++) {
    h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

function terrainLabel(kind: TerrainKind, isCoastal: boolean, lat?: number): string {
  if (kind === 'marsh') return lat !== undefined && lat >= 50.5 && lat <= 54.0 ? 'Polders & Marsh' : 'Marshland';
  if (kind === 'mountains') return 'Alpine Mountains';
  if (kind === 'hills') return lat !== undefined && lat <= 49.5 ? 'Vineyard Hills' : 'Rolling Hills';
  if (kind === 'forest') return 'Woodland';
  if (kind === 'steppe') return 'Fertile Steppe';
  return isCoastal ? 'Coastal Plains' : 'Farmland';
}

function settlementTierInfo(urbanization: number, gdpPerCapita?: number): {
  tier: 0 | 1 | 2 | 3;
  label: string;
} {
  const u = Math.max(0, Math.min(1, urbanization));
  const richBoost = gdpPerCapita !== undefined && gdpPerCapita >= 2.2 ? 0.06 : 0;
  const eff = u + richBoost;
  if (eff >= 0.42) return { tier: 3, label: 'Grand City' };
  if (eff >= 0.22) return { tier: 2, label: 'Market Town' };
  if (eff >= 0.10) return { tier: 1, label: 'Village' };
  return { tier: 0, label: 'Hamlet' };
}

export const ProvinceSceneArt: React.FC<ProvinceSceneArtProps> = memo(function ProvinceSceneArt({
  terrain,
  isCoastal,
  urbanization,
  gdpPerCapita,
  lat = 48,
  stateName,
  height = 94,
}) {
  const kind = classifyTerrain(terrain);
  const seed = hashName(stateName || 'Province');
  const { tier, label: tierLabel } = settlementTierInfo(urbanization, gdpPerCapita);
  const tLabel = terrainLabel(kind, isCoastal, lat);
  const uid = `psa-${seed.toString(36)}`;

  const isMed = lat < 44.5;
  const isNordic = lat > 57.0;
  const roofMain = isMed ? '#b85334' : isNordic ? '#3f4954' : '#8b3e2b';
  const roofAlt = isMed ? '#c96a3f' : '#4a5665';
  const wallCol = isMed ? '#f1e5cc' : '#e6d8bc';
  const wallShadow = isMed ? '#cab99b' : '#bda988';

  // Sky palette adapts delicately to latitude & terrain
  const skyTop = isMed ? '#5d84a6' : isNordic ? '#4a6884' : '#587b99';
  const skyMid = isMed ? '#c4b89c' : '#a7b6b2';
  const skyHoriz = isMed ? '#eed7a8' : '#e4d5b4';

  const sunX = 62 + (seed % 56);
  const sunY = 20 + ((seed >> 4) % 10);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height,
        borderRadius: 6,
        overflow: 'hidden',
        border: '1px solid var(--border, rgba(180, 148, 92, 0.45))',
        boxShadow: 'inset 0 1px 0 rgba(255,244,214,0.22), 0 2px 6px rgba(0,0,0,0.28)',
        marginBottom: 0,
        background: '#1e272e',
      }}
      aria-label={`${stateName}: ${tLabel}, ${tierLabel}`}
    >
      <svg
        viewBox="0 0 360 94"
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
        style={{ display: 'block' }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skyTop} />
            <stop offset="56%" stopColor={skyMid} />
            <stop offset="100%" stopColor={skyHoriz} />
          </linearGradient>
          <radialGradient id={`${uid}-sun`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff7d6" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#f6d58b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f6d58b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-sea`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2c7b91" />
            <stop offset="55%" stopColor="#1c5c75" />
            <stop offset="100%" stopColor="#123d54" />
          </linearGradient>
          <linearGradient id={`${uid}-vig`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(16,12,8,0)" />
            <stop offset="60%" stopColor="rgba(16,12,8,0.12)" />
            <stop offset="100%" stopColor="rgba(16,12,8,0.72)" />
          </linearGradient>
        </defs>

        {/* 1. Handcrafted Antique Sky & Sun Glow */}
        <rect x={0} y={0} width={360} height={94} fill={`url(#${uid}-sky)`} />
        <circle cx={sunX} cy={sunY} r={28} fill={`url(#${uid}-sun)`} />
        <circle cx={sunX} cy={sunY} r={6.5} fill="#fff7da" opacity={0.85} />

        {/* Soft engraved clouds */}
        <path
          d={`M ${170 + (seed % 25)} 17 Q ${188 + (seed % 25)} 10 ${208 + (seed % 25)} 16 Q ${220 + (seed % 25)} 13 ${232 + (seed % 25)} 19 L ${166 + (seed % 25)} 19 Z`}
          fill="#f8eed7"
          opacity={0.42}
        />
        <path
          d={`M ${262 + (seed % 18)} 26 Q ${278 + (seed % 18)} 20 ${295 + (seed % 18)} 25 Q ${308 + (seed % 18)} 22 ${318 + (seed % 18)} 28 L ${258 + (seed % 18)} 28 Z`}
          fill="#f5ead2"
          opacity={0.34}
        />

        {/* 2. Distant Terrain Horizon */}
        {kind === 'mountains' && (
          <g>
            {/* Distant alpine massifs with crisp glacier snow caps */}
            <path d="M 0 64 L 46 22 L 88 52 L 138 14 L 186 48 L 236 18 L 286 50 L 330 24 L 360 44 L 360 94 L 0 94 Z" fill="#5b6676" />
            <path d="M 46 22 L 62 36 L 52 34 L 42 40 L 32 34 Z" fill="#f3f1ea" />
            <path d="M 138 14 L 160 34 L 148 31 L 136 39 L 122 30 Z" fill="#f7f5ef" />
            <path d="M 236 18 L 256 36 L 244 33 L 232 40 L 218 32 Z" fill="#f3f1ea" />
            <path d="M 330 24 L 344 37 L 332 35 L 322 39 L 316 33 Z" fill="#efeae0" />
            {/* Closer sculpted granite & alpine meadow foothills */}
            <path d="M 0 70 Q 74 44 156 62 Q 248 42 360 66 L 360 94 L 0 94 Z" fill="#5e724a" />
            <path d="M 0 78 Q 110 66 220 76 Q 296 70 360 80 L 360 94 L 0 94 Z" fill="#4f643e" />
          </g>
        )}

        {kind === 'hills' && (
          <g>
            <path d="M 0 58 Q 68 32 146 50 Q 230 28 314 48 Q 340 42 360 50 L 360 94 L 0 94 Z" fill="#758557" />
            <path d="M 0 68 Q 92 48 188 64 Q 278 46 360 64 L 360 94 L 0 94 Z" fill="#889352" />
            {/* Terraced hillside vineyard rows */}
            <path d="M 18 68 Q 84 56 154 66" stroke="#486132" strokeWidth={2} fill="none" strokeDasharray="5 3" opacity={0.75} />
            <path d="M 12 74 Q 84 62 162 72" stroke="#536d37" strokeWidth={2} fill="none" strokeDasharray="6 3" opacity={0.72} />
            <path d="M 8 80 Q 88 69 168 79" stroke="#3f572b" strokeWidth={2} fill="none" strokeDasharray="5 3" opacity={0.68} />
            {/* Slender Mediterranean cypress accents */}
            {isMed && (
              <g fill="#2e4a27">
                <ellipse cx={36} cy={62} rx={2.2} ry={7.5} />
                <ellipse cx={43} cy={64} rx={1.9} ry={6.5} />
                <ellipse cx={148} cy={63} rx={2.1} ry={7} />
              </g>
            )}
          </g>
        )}

        {kind === 'forest' && (
          <g>
            <path d="M 0 60 Q 100 44 210 56 Q 290 46 360 58 L 360 94 L 0 94 Z" fill="#4c6b45" />
            <path d="M 0 70 Q 120 58 240 68 Q 310 62 360 72 L 360 94 L 0 94 Z" fill="#3a5935" />
            {/* Layered miniature pine & oak woodland silhouettes */}
            {[16, 32, 48, 66, 86, 108, 250, 272, 294, 316, 338].map((tx, idx) => {
              const th = 14 + ((seed + idx * 13) % 9);
              const ty = 67 + (idx % 3) * 4;
              return isMed || idx % 3 === 1 ? (
                <g key={tx}>
                  <rect x={tx - 1} y={ty - 2} width={2} height={6} fill="#3a2819" />
                  <circle cx={tx} cy={ty - 6} r={5.5} fill="#2d522c" />
                  <circle cx={tx - 3} cy={ty - 4} r={4} fill="#3c6633" />
                  <circle cx={tx + 3} cy={ty - 4} r={3.8} fill="#234224" />
                </g>
              ) : (
                <g key={tx}>
                  <rect x={tx - 1} y={ty - 1} width={2} height={5} fill="#3a2819" />
                  <polygon points={`${tx},${ty - th} ${tx - 6},${ty} ${tx + 6},${ty}`} fill="#24472e" />
                  <polygon points={`${tx},${ty - th} ${tx - 4.5},${ty - 4} ${tx + 1},${ty - 4}`} fill="#3b6840" opacity={0.6} />
                </g>
              );
            })}
          </g>
        )}

        {kind === 'marsh' && (
          <g>
            <path d="M 0 60 Q 120 55 240 59 L 360 57 L 360 94 L 0 94 Z" fill="#648353" />
            {/* Glistening tidal reed pools & Dutch polder drainage canals */}
            <path d="M 0 68 Q 76 63 148 70 Q 230 76 360 66 L 360 78 Q 228 84 140 78 Q 68 72 0 78 Z" fill="#2c7288" opacity={0.82} />
            <path d="M 28 73 L 116 73" stroke="#8fd0dc" strokeWidth={0.9} opacity={0.55} />
            <path d="M 192 75 L 288 73" stroke="#8fd0dc" strokeWidth={0.9} opacity={0.5} />
            {/* Earthen polder dike & windmills */}
            <path d="M 0 65 L 138 66" stroke="#96815b" strokeWidth={2.5} />
            <g transform="translate(56, 56)">
              <polygon points="-4,10 -2,-4 2,-4 4,10" fill="#d9cbb0" stroke="#4f4130" strokeWidth={0.7} />
              <path d="M -9,-8 L 9,4 M -9,4 L 9,-8" stroke="#4d3724" strokeWidth={1.3} />
            </g>
            {/* Reeds */}
            {[22, 26, 30, 128, 132, 312, 316].map((rx) => (
              <line key={rx} x1={rx} y1={82} x2={rx + 1.5} y2={71} stroke="#36542c" strokeWidth={1.2} />
            ))}
          </g>
        )}

        {(kind === 'farmland' || kind === 'steppe') && (
          <g>
            <path
              d="M 0 58 Q 100 48 196 56 Q 286 48 360 56 L 360 94 L 0 94 Z"
              fill={kind === 'steppe' ? '#7b9549' : '#7ea04f'}
            />
            <path
              d="M 0 68 Q 112 60 220 68 Q 295 62 360 70 L 360 94 L 0 94 Z"
              fill={kind === 'steppe' ? '#95a551' : '#b79e54'}
            />
            {/* Sunlit golden wheat furrows & fertile green strips */}
            <path d="M 0 88 L 96 68 L 166 68 L 94 94 Z" fill="#c9ad59" opacity={0.85} />
            <path d="M 18 88 L 106 69 M 44 90 L 124 69 M 70 92 L 144 69" stroke="#8c7233" strokeWidth={0.9} opacity={0.55} />
            <path d="M 110 94 L 176 68 L 240 69 L 204 94 Z" fill="#6f9044" opacity={0.85} />
            {/* Windmill on gentle grain knoll */}
            <g transform="translate(52, 56)">
              <polygon points="-4,12 -2.2,-4 2.2,-4 4,12" fill="#eadec4" stroke="#5b4832" strokeWidth={0.7} />
              <polygon points="-3,-4 0,-8 3,-4" fill={roofMain} />
              <path d="M -9,-10 L 9,2 M -9,2 L 9,-10" stroke="#4d3724" strokeWidth={1.3} />
            </g>
          </g>
        )}

        {/* 3. Coastal Turquoise Harbor Bay + Stone Pier, Striped Lighthouse & Sailing Vessel */}
        {isCoastal && (
          <g>
            <path d="M 232 62 Q 272 58 360 58 L 360 94 L 210 94 Q 218 76 232 62 Z" fill={`url(#${uid}-sea)`} />
            {/* Sparkling shoreline ripples */}
            <path d="M 244 68 L 284 68 M 298 74 L 346 74 M 234 81 L 274 81" stroke="#9be0ec" strokeWidth={0.9} opacity={0.48} />
            {/* Stone breakwater pier */}
            <rect x={236} y={71} width={44} height={5} rx={1} fill="#9c8f78" stroke="#4a4033" strokeWidth={0.7} />
            {/* Red-and-white striped pierhead lighthouse */}
            <g transform="translate(278, 56)">
              <polygon points="-2.8,16 -1.8,0 1.8,0 2.8,16" fill="#f5f0e4" stroke="#4a3d30" strokeWidth={0.6} />
              <rect x={-2.2} y={4} width={4.4} height={3.2} fill="#bd362c" />
              <rect x={-2.5} y={10.5} width={5.0} height={3.2} fill="#bd362c" />
              <circle cx={0} cy={-1.5} r={2.2} fill="#ffe17d" />
              <polygon points="-2.4,-2.5 0,-5.5 2.4,-2.5" fill="#bd362c" />
            </g>
            {/* Miniature sailing ship on the bay */}
            <g transform="translate(318, 69)">
              <path d="M -8,3 L 8,3 L 5,7 L -5,7 Z" fill="#593a23" />
              <line x1={0} y1={3} x2={0} y2={-9} stroke="#3c2616" strokeWidth={1} />
              <path d="M 0,-8 Q 7,-4 1,2 Z" fill="#f8f2e2" />
              <path d="M -1,-6 Q -6,-3 -1,2 Z" fill="#e6dec8" />
            </g>
          </g>
        )}

        {/* 4. Foreground Settlement Skyline Scaled by Live Urbanization Tier */}
        {tier === 0 && (
          <g transform="translate(154, 62)">
            {/* Humble 2-cottage hamlet + barn */}
            <rect x={0} y={8} width={14} height={9} fill={wallCol} stroke="#4e3d2b" strokeWidth={0.6} />
            <polygon points="-2,8 7,1 16,8" fill={roofMain} />
            <rect x={20} y={10} width={12} height={8} fill={wallShadow} stroke="#4e3d2b" strokeWidth={0.6} />
            <polygon points="18,10 26,4 34,10" fill={roofAlt} />
            <rect x={-18} y={11} width={11} height={7} fill={wallCol} stroke="#4e3d2b" strokeWidth={0.6} />
            <polygon points="-20,11 -12.5,5 -5,11" fill={roofMain} />
          </g>
        )}

        {tier === 1 && (
          <g transform="translate(136, 56)">
            {/* Village cluster with parish church steeple */}
            <rect x={30} y={2} width={8} height={22} fill={wallCol} stroke="#4a3b2a" strokeWidth={0.6} />
            <polygon points="29,2 34,-11 39,2" fill={roofAlt} />
            <rect x={16} y={12} width={16} height={12} fill={wallShadow} stroke="#4a3b2a" strokeWidth={0.6} />
            <polygon points="14,12 24,5 34,12" fill={roofMain} />
            <rect x={-2} y={15} width={14} height={9} fill={wallCol} stroke="#4a3b2a" strokeWidth={0.6} />
            <polygon points="-4,15 5,8 14,15" fill={roofMain} />
            <rect x={42} y={14} width={15} height={10} fill={wallCol} stroke="#4a3b2a" strokeWidth={0.6} />
            <polygon points="40,14 49.5,7 59,14" fill={roofAlt} />
            <rect x={60} y={16} width={12} height={8} fill={wallShadow} stroke="#4a3b2a" strokeWidth={0.6} />
            <polygon points="58,16 66,10 74,16" fill={roofMain} />
          </g>
        )}

        {tier === 2 && (
          <g transform="translate(114, 52)">
            {/* Market town skyline with cathedral spire, guildhall & terracotta/slate roofs */}
            <rect x={54} y={0} width={12} height={28} fill={wallCol} stroke="#473728" strokeWidth={0.7} />
            <polygon points="52,0 60,-17 68,0" fill={roofAlt} />
            <rect x={34} y={10} width={22} height={18} fill={wallShadow} stroke="#473728" strokeWidth={0.7} />
            <polygon points="32,10 45,1 58,10" fill={roofMain} />
            <rect x={70} y={12} width={20} height={16} fill={wallCol} stroke="#473728" strokeWidth={0.7} />
            <polygon points="68,12 80,4 92,12" fill={roofMain} />
            <rect x={10} y={16} width={18} height={12} fill={wallCol} stroke="#473728" strokeWidth={0.6} />
            <polygon points="8,16 19,8 30,16" fill={roofAlt} />
            <rect x={94} y={15} width={18} height={13} fill={wallShadow} stroke="#473728" strokeWidth={0.6} />
            <polygon points="92,15 103,7 114,15" fill={roofMain} />
            <rect x={-8} y={18} width={14} height={10} fill={wallShadow} stroke="#473728" strokeWidth={0.6} />
            <polygon points="-10,18 -1,11 8,18" fill={roofMain} />
            {/* Warm lit windows */}
            <g fill="#f6cb64" opacity={0.85}>
              <rect x={40} y={15} width={2.2} height={3} />
              <rect x={46} y={15} width={2.2} height={3} />
              <rect x={76} y={17} width={2.2} height={3} />
              <rect x={82} y={17} width={2.2} height={3} />
            </g>
          </g>
        )}

        {tier === 3 && (
          <g transform="translate(88, 48)">
            {/* Grand Metropolis skyline: domed basilica, soaring gothic spire, palaces & brick chimneys */}
            {/* Grand Dome */}
            <path d="M 68 12 A 16 14 0 0 1 100 12 Z" fill={isMed ? '#c45b35' : '#43645b'} stroke="#3a2d20" strokeWidth={0.7} />
            <rect x={82} y={-7} width={4} height={6} fill="#e8c35f" />
            <rect x={64} y={12} width={40} height={20} fill={wallCol} stroke="#3a2d20" strokeWidth={0.7} />
            {/* Twin Gothic Spires */}
            <rect x={46} y={2} width={10} height={30} fill={wallShadow} stroke="#3a2d20" strokeWidth={0.7} />
            <polygon points="44,2 51,-16 58,2" fill={roofAlt} />
            <rect x={108} y={5} width={9} height={27} fill={wallShadow} stroke="#3a2d20" strokeWidth={0.7} />
            <polygon points="106,5 112.5,-10 119,5" fill={roofAlt} />
            {/* Flanking Urban Blocks */}
            <rect x={18} y={14} width={24} height={18} fill={wallCol} stroke="#3a2d20" strokeWidth={0.6} />
            <polygon points="16,14 30,5 44,14" fill={roofMain} />
            <rect x={120} y={15} width={24} height={17} fill={wallCol} stroke="#3a2d20" strokeWidth={0.6} />
            <polygon points="118,15 132,6 146,15" fill={roofMain} />
            <rect x={-4} y={18} width={18} height={14} fill={wallShadow} stroke="#3a2d20" strokeWidth={0.6} />
            <polygon points="-6,18 5,10 16,18" fill={roofAlt} />
            {/* Industrial Brick Chimney */}
            <rect x={148} y={6} width={5} height={26} fill="#7d4132" stroke="#3a261e" strokeWidth={0.6} />
            <circle cx={153} cy={2} r={3.5} fill="#e8e2d6" opacity={0.5} />
            <circle cx={159} cy={-2} r={4.5} fill="#e8e2d6" opacity={0.35} />
            {/* Warm lit city windows */}
            <g fill="#fad06a" opacity={0.9}>
              <rect x={72} y={18} width={2.4} height={3.5} />
              <rect x={79} y={18} width={2.4} height={3.5} />
              <rect x={86} y={18} width={2.4} height={3.5} />
              <rect x={93} y={18} width={2.4} height={3.5} />
              <rect x={24} y={20} width={2.2} height={3} />
              <rect x={31} y={20} width={2.2} height={3} />
              <rect x={126} y={20} width={2.2} height={3} />
              <rect x={133} y={20} width={2.2} height={3} />
            </g>
          </g>
        )}

        {/* 5. Bottom Vignette for Clean Pill Contrast */}
        <rect x={0} y={0} width={360} height={94} fill={`url(#${uid}-vig)`} />
      </svg>

      {/* Crisp Terrain & Settlement Tier Chips */}
      <div
        style={{
          position: 'absolute',
          left: 8,
          right: 8,
          bottom: 6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 7px',
            borderRadius: 999,
            background: 'rgba(18, 14, 10, 0.72)',
            border: '1px solid rgba(218, 186, 122, 0.42)',
            color: '#f5ead2',
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: '0.02em',
            lineHeight: 1.2,
          }}
        >
          <svg width={11} height={11} viewBox="0 0 16 16" fill="none" stroke="#e2be74" strokeWidth={1.6} aria-hidden="true">
            {kind === 'mountains' ? (
              <path d="M1.5 13L6.5 4l3.2 5.2L11.8 6l2.7 7H1.5z" />
            ) : kind === 'marsh' ? (
              <path d="M1.5 10.5c2-1.5 4 1.5 6 0s4 1.5 7 0M3 6.5h10" />
            ) : kind === 'forest' ? (
              <path d="M8 2L3.5 9h3L4 13h8l-2.5-4h3L8 2z" />
            ) : (
              <path d="M1.5 12.5c4-3 9-3 13 0M4 8.5c3-2 6-2 9 0" />
            )}
          </svg>
          <span>{tLabel}</span>
          {isCoastal && (
            <span style={{ color: '#8ad4e2', fontWeight: 700 }}>· Port</span>
          )}
        </span>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 7px',
            borderRadius: 999,
            background: 'rgba(18, 14, 10, 0.72)',
            border: '1px solid rgba(218, 186, 122, 0.42)',
            color: '#f3d997',
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: '0.02em',
            lineHeight: 1.2,
          }}
        >
          <svg width={11} height={11} viewBox="0 0 16 16" fill="none" stroke="#f0c869" strokeWidth={1.5} aria-hidden="true">
            <path d="M2.5 13.5V7l3-2.5L8.5 7v6.5M8.5 13.5V4.5l2.5-2 2.5 2v9" />
          </svg>
          <span>{tierLabel}</span>
        </span>
      </div>
    </div>
  );
});
