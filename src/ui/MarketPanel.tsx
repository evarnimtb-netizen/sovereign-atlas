import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import { GOODS } from '../data/goods.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import { CommandOpcode, DiplomaticKind } from '../types/commands.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  openEntityRef,
  openGoodDetail,
  recordAgreementLocal,
  sendCommand,
  useStoreSlice,
} from '../store/gameStore.ts';
import { NestedTooltip } from './NestedTooltip.tsx';
import { Sparkline } from './Sparkline.tsx';

function MiniPartnerFlag({ spec }: { spec: FlagSpec }) {
  const [c0, c1, c2] = spec.colors;
  return (
    <svg
      width={20}
      height={13}
      viewBox="0 0 30 20"
      style={{ display: 'block', flexShrink: 0, borderRadius: 1.5 }}
      aria-hidden="true"
    >
      {spec.pattern === 'h-bicolor' ? (
        <>
          <rect x={0} y={0} width={30} height={10} fill={c0} />
          <rect x={0} y={10} width={30} height={10} fill={c1} />
        </>
      ) : spec.pattern === 'v-bicolor' ? (
        <>
          <rect x={0} y={0} width={15} height={20} fill={c0} />
          <rect x={15} y={0} width={15} height={20} fill={c1} />
        </>
      ) : spec.pattern === 'h-tricolor' || spec.pattern === 'fess' ? (
        <>
          <rect x={0} y={0} width={30} height={6.7} fill={c0} />
          <rect x={0} y={6.7} width={30} height={6.7} fill={c1} />
          <rect x={0} y={13.3} width={30} height={6.7} fill={c2} />
        </>
      ) : spec.pattern === 'v-tricolor' ? (
        <>
          <rect x={0} y={0} width={10} height={20} fill={c0} />
          <rect x={10} y={0} width={10} height={20} fill={c1} />
          <rect x={20} y={0} width={10} height={20} fill={c2} />
        </>
      ) : spec.pattern === 'cross' || spec.pattern === 'greek-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={12.5} y={0} width={5} height={20} fill={c1} />
          <rect x={0} y={7.5} width={30} height={5} fill={c1} />
        </>
      ) : spec.pattern === 'nordic-cross' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <rect x={9} y={0} width={4.2} height={20} fill={c1} />
          <rect x={0} y={7.9} width={30} height={4.2} fill={c1} />
        </>
      ) : spec.pattern === 'saltire' || spec.pattern === 'union-jack' ? (
        <>
          <rect x={0} y={0} width={30} height={20} fill={c0} />
          <path d="M0,0 L30,20 M30,0 L0,20" stroke={c1} strokeWidth={3.6} />
          {spec.pattern === 'union-jack' && (
            <>
              <rect x={12.5} y={0} width={5} height={20} fill="#f4efe4" />
              <rect x={0} y={7.5} width={30} height={5} fill="#f4efe4" />
              <rect x={13.5} y={0} width={3} height={20} fill={c2} />
              <rect x={0} y={8.5} width={30} height={3} fill={c2} />
            </>
          )}
        </>
      ) : (
        <rect x={0} y={0} width={30} height={20} fill={c0} />
      )}
      {spec.emblem === 'fleur_de_lis_field' ? (
        <g fill={spec.emblemColor}>
          <circle cx={9} cy={6.5} r={1.8} />
          <circle cx={21} cy={6.5} r={1.8} />
          <circle cx={15} cy={13.5} r={1.8} />
        </g>
      ) : spec.emblem !== 'none' ? (
        <circle cx={15} cy={10} r={3.1} fill={spec.emblemColor} opacity={0.92} />
      ) : null}
      <rect x={0.5} y={0.5} width={29} height={19} fill="none" stroke="rgba(34,22,12,0.55)" strokeWidth={1} />
    </svg>
  );
}

/** Crisp 18x18 colored inline SVG pictogram for all 36 universal trade goods (0..35). */
function GoodIcon({ goodId, size = 18 }: { goodId: number; size?: number }) {
  switch (goodId) {
    case 0: // Grain
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M10 17V4" stroke="#8a6518" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M9.6 7C7.2 6.6 5.8 5.2 5.6 3.5c2 .3 3.4 1.5 4 3.5zm.8 0c.6-2 2-3.2 4-3.5-.2 1.7-1.6 3.1-4 3.5zm-.8 3.8C7 10.4 5.6 9 5.4 7.3c2 .3 3.5 1.5 4.2 3.5zm.8 0c.7-2 2.2-3.2 4.2-3.5-.2 1.7-1.6 3.1-4.2 3.5zm-.8 3.6c-2.4-.4-3.7-1.7-3.9-3.3 1.9.3 3.3 1.4 3.9 3.3zm.8 0c.6-1.9 2-3 3.9-3.3-.2 1.6-1.5 2.9-3.9 3.3z" fill="#cfa23a" stroke="#7d5a12" strokeWidth="0.5" />
        </svg>
      );
    case 1: // Timber
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="2.5" y="10.5" width="11" height="4.8" rx="2.2" fill="#8b5d34" stroke="#4f3218" strokeWidth="0.8" />
          <circle cx="13.5" cy="12.9" r="2.3" fill="#d8b482" stroke="#4f3218" strokeWidth="0.8" />
          <rect x="5" y="5.5" width="10.5" height="4.8" rx="2.2" fill="#9c6a3d" stroke="#4f3218" strokeWidth="0.8" />
          <circle cx="15.4" cy="7.9" r="2.3" fill="#e2c08e" stroke="#4f3218" strokeWidth="0.8" />
        </svg>
      );
    case 2: // Coal
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="4,15 2.5,9.5 7,5.5 13,5 17.5,9.5 15.5,15.5 9,16.5" fill="#3a3f45" stroke="#1e2124" strokeWidth="0.9" />
          <polygon points="7,5.5 13,5 12,10 6.5,10.5" fill="#5e656e" />
          <polygon points="12,10 17.5,9.5 15.5,15.5 10.5,14" fill="#292d31" />
        </svg>
      );
    case 3: // Iron Ore
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="3.5,15 3,9 7.5,4.5 14,5.5 17,10.5 14.5,15.5" fill="#7c5b52" stroke="#45302a" strokeWidth="0.9" />
          <polygon points="7.5,4.5 14,5.5 12.5,9.5 6.8,9" fill="#a88479" />
          <path d="M6 12.5l3-2.5 2.5 1.5 2.5-2" fill="none" stroke="#d8c3b8" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 4: // Fiber
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="10" cy="7.5" r="3.6" fill="#f3ede0" stroke="#8a7c65" strokeWidth="0.8" />
          <circle cx="6.8" cy="10.8" r="3.3" fill="#ebe3d2" stroke="#8a7c65" strokeWidth="0.8" />
          <circle cx="13.2" cy="10.8" r="3.3" fill="#f5efe2" stroke="#8a7c65" strokeWidth="0.8" />
          <path d="M7 14.5c1.5 1.2 4.5 1.2 6 0l-3 2.5z" fill="#70824a" />
        </svg>
      );
    case 5: // Crude Oil
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M10 2.5C10 2.5 4.5 9.2 4.5 12.6a5.5 5.5 0 0 0 11 0C15.5 9.2 10 2.5 10 2.5z" fill="#2d2925" stroke="#151210" strokeWidth="0.9" />
          <path d="M7.6 12.6a2.6 2.6 0 0 0 2.4 2.6" fill="none" stroke="#8b7d6b" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 6: // Tools
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M4.5 15.5l6.8-6.8" stroke="#6e4b2b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M9.5 4.2l5.8 5.8-2.2 2.2-5.8-5.8z" fill="#5e7688" stroke="#2c3a45" strokeWidth="0.8" />
          <path d="M12.5 4.2l2.6-1.2 1.6 1.6-1.2 2.6z" fill="#89a1b3" />
        </svg>
      );
    case 7: // Steel
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="3,14 5.5,8.5 14.5,8.5 17,14" fill="#556d80" stroke="#2c3b47" strokeWidth="0.9" />
          <polygon points="5.5,8.5 7.5,5.2 12.5,5.2 14.5,8.5" fill="#9fb6c8" stroke="#2c3b47" strokeWidth="0.8" />
          <line x1="6.5" y1="11.2" x2="13.5" y2="11.2" stroke="#c8d8e4" strokeWidth="1" />
        </svg>
      );
    case 8: // Paper
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M5 4h9.5a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 15.5V5.5A1.5 1.5 0 0 1 5 4z" fill="#efe6d2" stroke="#7d684c" strokeWidth="0.9" />
          <path d="M7 7.5h6M7 10.5h6M7 13.5h4" stroke="#8a7456" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case 9: // Electricity
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="11.5,2 4.5,11 9.5,11 8.5,18 15.5,9 10.5,9" fill="#e0ad2e" stroke="#7a560e" strokeWidth="0.9" strokeLinejoin="round" />
        </svg>
      );
    case 10: // Clothes
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M7 4l3 2 3-2 4 3-2 3.2-1.5-.8V16h-7V9.4L5 10.2 3 7z" fill="#964e62" stroke="#4f2230" strokeWidth="0.85" strokeLinejoin="round" />
          <line x1="10" y1="6.2" x2="10" y2="15.5" stroke="#dfb9c3" strokeWidth="0.8" />
        </svg>
      );
    case 11: // Furniture
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="6" y="3.5" width="8" height="6" rx="1" fill="#a27143" stroke="#53361b" strokeWidth="0.85" />
          <rect x="4.5" y="9.5" width="11" height="2.8" rx="0.8" fill="#ba8652" stroke="#53361b" strokeWidth="0.85" />
          <path d="M6 12.3V17M14 12.3V17" stroke="#53361b" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 12: // Precision & Luxury
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="6,4.5 14,4.5 17.2,8.5 10,16.5 2.8,8.5" fill="#d4a438" stroke="#745312" strokeWidth="0.9" strokeLinejoin="round" />
          <polygon points="6,4.5 14,4.5 12.5,8.5 7.5,8.5" fill="#f5dc8e" />
          <polygon points="7.5,8.5 12.5,8.5 10,16.5" fill="#b48320" />
        </svg>
      );
    case 13: // Arms & Munitions
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M3.5 11.5l11-4.8 1.5 3.2-11 4.2z" fill="#524d4a" stroke="#24201e" strokeWidth="0.85" />
          <circle cx="8" cy="13.8" r="3" fill="#8b5a34" stroke="#3c2614" strokeWidth="0.9" />
          <circle cx="8" cy="13.8" r="1" fill="#d8b46e" />
          <circle cx="15.8" cy="14.6" r="1.7" fill="#3a3836" />
        </svg>
      );
    case 14: // Fish
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M3.5 10c2.2-3.5 6.8-4.2 10.5-1.5l3-2.5v8l-3-2.5C10.3 14.2 5.7 13.5 3.5 10z" fill="#4f83a3" stroke="#234154" strokeWidth="0.9" strokeLinejoin="round" />
          <circle cx="7.2" cy="9.4" r="1" fill="#f4efe4" />
        </svg>
      );
    case 15: // Livestock & Meat
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M4.5 11.5c0-3.6 3-6.2 6.8-6.2 2.8 0 4.8 1.8 4.8 4.4 0 3.2-2.6 5.5-6.6 5.5-2.8 0-5-1.4-5-3.7z" fill="#b35347" stroke="#5e231c" strokeWidth="0.9" />
          <circle cx="11.8" cy="9.8" r="1.9" fill="#f4ece0" stroke="#7c3830" strokeWidth="0.8" />
        </svg>
      );
    case 16: // Salt
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="10,3.5 16.5,14.5 3.5,14.5" fill="#edeae2" stroke="#7d7669" strokeWidth="0.9" strokeLinejoin="round" />
          <polygon points="10,3.5 13.5,14.5 16.5,14.5" fill="#d3cec1" />
          <rect x="4" y="14.5" width="12" height="2" rx="0.8" fill="#8b6b49" />
        </svg>
      );
    case 17: // Sugar
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="4.5" y="9" width="6" height="6" rx="1" fill="#f5efe0" stroke="#998b73" strokeWidth="0.85" />
          <rect x="9.5" y="5" width="6" height="6" rx="1" fill="#fffaf0" stroke="#998b73" strokeWidth="0.85" />
          <path d="M4.5 15.5h11" stroke="#b59f7a" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );
    case 18: // Wine & Spirits
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M6.2 4h7.6l-.7 5.2a3.3 3.3 0 0 1-6.2 0L6.2 4z" fill="#8a2c40" stroke="#47131e" strokeWidth="0.9" />
          <path d="M10 12.2V16.5M7 16.5h6" stroke="#47131e" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 19: // Tobacco
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M4.5 15.5C4.8 9.2 8.8 5 15.5 4.5c-.5 6.7-4.7 10.7-11 11z" fill="#8a6536" stroke="#473216" strokeWidth="0.9" />
          <path d="M5 15L14.5 5.5" stroke="#d4b17b" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );
    case 20: // Coffee
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <ellipse cx="10" cy="10" rx="4.8" ry="6.4" transform="rotate(-24 10 10)" fill="#63402c" stroke="#301c11" strokeWidth="0.9" />
          <path d="M7.5 5.2c1.5 2.8 3.5 6.8 5 9.6" fill="none" stroke="#c9a585" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );
    case 21: // Tea
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M4 9h10.5v2.5a4.5 4.5 0 0 1-4.5 4.5H8.5A4.5 4.5 0 0 1 4 11.5V9z" fill="#6b8a52" stroke="#364a26" strokeWidth="0.9" />
          <path d="M14.5 10h1.5a1.5 1.5 0 0 1 0 3h-1.5M7 6.5c0-1 1-1.5 1-2.5M10.5 6.5c0-1 1-1.5 1-2.5" fill="none" stroke="#364a26" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case 22: // Spices
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M4 10.5h12a6 6 0 0 1-12 0z" fill="#7d5232" stroke="#3e2614" strokeWidth="0.9" />
          <path d="M5.5 10.5L10 4.5l4.5 6z" fill="#c7692c" stroke="#6e3510" strokeWidth="0.8" />
        </svg>
      );
    case 23: // Wool
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="10" cy="10" r="6" fill="#dfd7c5" stroke="#7d725e" strokeWidth="0.9" />
          <path d="M5.5 8.5c3 1.5 6 1.5 9 0M5.5 11.8c3 1.5 6 1.5 9 0M8.5 4.6c1.2 3.5 1.2 7.3 0 10.8" fill="none" stroke="#998d76" strokeWidth="0.9" />
        </svg>
      );
    case 24: // Silk
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M3.5 13c2.5-5.5 5-7 7.5-4.5s4.5 1 5.5-2.5v7.5c-1.5 3-4 3.5-6.5 1.2S5.5 14 3.5 16V13z" fill="#b87fa6" stroke="#5e3652" strokeWidth="0.9" />
        </svg>
      );
    case 25: // Dyes
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M10 3C10 3 5 9 5 12.5a5 5 0 0 0 10 0C15 9 10 3 10 3z" fill="#465da3" stroke="#22305c" strokeWidth="0.9" />
          <circle cx="8.3" cy="12" r="1.2" fill="#a8bce8" />
        </svg>
      );
    case 26: // Rubber
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="10" cy="10" r="6" fill="#47443e" stroke="#1f1d1a" strokeWidth="1" />
          <circle cx="10" cy="10" r="2.4" fill="#d9ceb8" stroke="#1f1d1a" strokeWidth="0.8" />
        </svg>
      );
    case 27: // Stone & Marble
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="3.5" y="10.5" width="7" height="5" fill="#9c998e" stroke="#4f4d46" strokeWidth="0.85" />
          <rect x="10.5" y="10.5" width="6" height="5" fill="#b4b1a6" stroke="#4f4d46" strokeWidth="0.85" />
          <rect x="6.5" y="5.5" width="7.5" height="5" fill="#c7c4ba" stroke="#4f4d46" strokeWidth="0.85" />
        </svg>
      );
    case 28: // Copper
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <polygon points="3.5,14 6,8.5 14,8.5 16.5,14" fill="#b86b40" stroke="#5e3218" strokeWidth="0.9" />
          <polygon points="6,8.5 8,5.5 12,5.5 14,8.5" fill="#de9468" stroke="#5e3218" strokeWidth="0.8" />
        </svg>
      );
    case 29: // Glassware
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M8.2 3.5h3.6v3.3l3.2 5.2a3.8 3.8 0 0 1-3.2 5.5H8.2A3.8 3.8 0 0 1 5 12l3.2-5.2V3.5z" fill="#8dc4cf" stroke="#36626b" strokeWidth="0.9" />
          <path d="M7.5 12.5h5" stroke="#e8f7fa" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 30: // Ceramics & Porcelain
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M7.5 4h5l-.8 2.5c2.2 1.2 3.3 3.5 2.5 6.5-.5 2-1.8 3.5-4.2 3.5S6.3 15 5.8 13c-.8-3 .3-5.3 2.5-6.5L7.5 4z" fill="#d9cebc" stroke="#6b5d49" strokeWidth="0.9" />
          <path d="M6.8 10.8h6.4" stroke="#3a6394" strokeWidth="1.3" />
        </svg>
      );
    case 31: // Furs
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M5.5 5.5c2-1.5 7-1.5 9 0l1.5 9c-2 1.5-10 1.5-12 0l1.5-9z" fill="#7d593e" stroke="#3b2617" strokeWidth="0.9" />
          <path d="M7.5 8.5l1 2M12 8.5l-1 2M9.8 11.5v2" stroke="#c9a88a" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );
    case 32: // Bullion & Silver
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="8.5" cy="11.5" r="4.8" fill="#c7ced6" stroke="#535c66" strokeWidth="0.9" />
          <circle cx="12.5" cy="8.5" r="4.2" fill="#e2e8ee" stroke="#535c66" strokeWidth="0.9" />
        </svg>
      );
    case 33: // Naval Stores
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M10 3.5v12.5M6.5 6.5h7M4.5 11.5a5.5 5.5 0 0 0 11 0" fill="none" stroke="#4b5e46" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 34: // Gunpowder
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="5" y="5.5" width="10" height="11" rx="2.5" fill="#5e554d" stroke="#29241f" strokeWidth="0.9" />
          <path d="M5 9h10M5 13h10M10 5.5V3.2" stroke="#c79e51" strokeWidth="1.1" />
          <circle cx="10.8" cy="2.8" r="1.2" fill="#e06a2e" />
        </svg>
      );
    case 35: // Steam Engines
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="10" cy="10" r="5" fill="#5b7285" stroke="#283540" strokeWidth="1" />
          <circle cx="10" cy="10" r="2" fill="#d8c39e" />
          <path d="M10 3v2M10 15v2M3 10h2M15 10h2" stroke="#283540" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

function EconIcon({ kind }: { kind: 'access' | 'ship' | 'market' | 'route' | 'treaty' | 'prot' | 'neut' | 'free' }) {
  const s = kind === 'prot' || kind === 'neut' || kind === 'free' ? 12 : 15;
  switch (kind) {
    case 'access':
      return (
        <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="10" cy="10" r="7.5" fill="none" stroke="#1f4c66" strokeWidth="1.6" />
          <polygon points="10,4.5 12,10 10,15.5 8,10" fill="#9d7738" />
        </svg>
      );
    case 'ship':
      return (
        <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M10 3.5v12M7 6.5h6M4.5 11.5a5.5 5.5 0 0 0 11 0" fill="none" stroke="#574434" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'market':
      return (
        <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M10 3v14M5 17h10M4 6.5h12M5.5 6.5L3.5 12h4zM14.5 6.5L12.5 12h4z" fill="none" stroke="#9d7738" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 'route':
      return (
        <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="3.5" y="7" width="13" height="9" rx="1.2" fill="#c79e51" stroke="#4a3524" strokeWidth="1.1" />
          <path d="M3.5 11.5h13M10 7v9" stroke="#4a3524" strokeWidth="1" />
        </svg>
      );
    case 'treaty':
      return (
        <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="4" y="3" width="12" height="14" rx="1.2" fill="#efe6d2" stroke="#574434" strokeWidth="1.2" />
          <circle cx="13" cy="13.5" r="2.8" fill="#9e2422" />
        </svg>
      );
    case 'prot':
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2L3 4v4c0 3.2 2.2 5.3 5 6.2 2.8-.9 5-3 5-6.2V4L8 2z" fill="currentColor" />
        </svg>
      );
    case 'neut':
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2.5v11M4.5 13.5h7M2.5 5.5h11M3.5 5.5L2 9.5h3zM12.5 5.5L11 9.5h3z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case 'free':
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.5 11h11l-1 2.5h-9l-1-2.5zM8 3v8M8 3.5l4 5.5H8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
  }
}

const TARIFF_STANCES = [
  {
    id: 'protect' as const,
    lvl: 0.25,
    icon: 'prot' as const,
    short: 'Tariff 25%',
    title: 'Protective Tariff (25%)',
    impact: 'High customs duty · Shields domestic workshops · Raises import prices',
    cls: 'tariff-protect',
  },
  {
    id: 'neutral' as const,
    lvl: 0.1,
    icon: 'neut' as const,
    short: 'Tariff 10%',
    title: 'Balanced Tariff (10%)',
    impact: 'Moderate customs revenue · Steady trade volume',
    cls: 'tariff-neutral',
  },
  {
    id: 'export' as const,
    lvl: 0.0,
    icon: 'free' as const,
    short: 'Free 0%',
    title: 'Free Trade (0%)',
    impact: 'Zero border duty · Lowest consumer prices · Max export & import flow',
    cls: 'tariff-free',
  },
];

const GOOD_CATEGORIES: readonly { id: number; label: string }[] = [
  { id: 255, label: 'All' },
  { id: 0, label: 'Staples' },
  { id: 1, label: 'Agrarian' },
  { id: 2, label: 'Industrial' },
  { id: 3, label: 'Manufactured' },
  { id: 4, label: 'Military' },
];

/** Fallback category mapping for the initial 14 goods until v9 catalog lands. */
function goodCategoryOf(goodId: number, rowCat?: number): number {
  if (typeof rowCat === 'number') return rowCat;
  if (goodId === 0 || goodId === 1) return 0; // Grain, Wood
  if (goodId === 4) return 1; // Fiber
  if (goodId === 2 || goodId === 3 || goodId === 5 || goodId === 7 || goodId === 9) return 2; // Coal, Iron, Oil, Steel, Electricity
  if (goodId === 13) return 4; // Arms
  return 3; // Tools, Paper, Clothes, Furniture, Luxury
}

/** Era gate for anachronistic modern goods (Oil, Electricity, Rubber, etc.) in 1667. */
function isGoodEraUnlocked(goodId: number, techLevel: number, rowActive?: boolean): boolean {
  if (typeof rowActive === 'boolean') return rowActive;
  const def = GOODS[goodId];
  if (def && typeof def.unlockTech === 'number') {
    return techLevel >= def.unlockTech;
  }
  if (goodId === 5) return techLevel >= 4; // Crude Oil
  if (goodId === 9) return techLevel >= 5; // Electricity
  return true;
}

type TreatyFilter = 'top' | 'neighbors' | 'great';

export const TradePanel = memo(function TradePanel() {
  const market = useStoreSlice((s) => s.marketView);
  const priceHistory = useStoreSlice((s) => s.priceHistory);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const agreements = useStoreSlice((s) => s.prefs.agreements);
  const ledger = useStoreSlice((s) => s.ledgerView);
  const graph = useStoreSlice((s) => s.graph);
  const owners = useStoreSlice((s) => s.mapBuffers?.stateOwners ?? null);
  const countries = getBookmarkCountries(bookmark);

  const [partnerId, setPartnerId] = useState<number>(playerCountryId === 2 ? 4 : 2);
  const [goodId, setGoodId] = useState<number>(0);
  const [direction, setDirection] = useState<'import' | 'export' | 'reexport'>('import');
  const [volume, setVolume] = useState<number>(20);
  const [activeCategory, setActiveCategory] = useState<number>(255);
  const [routeScope, setRouteScope] = useState<'mine' | 'world'>('mine');
  const [lockedRoutes, setLockedRoutes] = useState<Record<number, boolean>>({});

  // Single Tariff Settings Popover state
  const [tariffOpenGoodId, setTariffOpenGoodId] = useState<number | null>(null);
  const tariffPopoverRef = useRef<HTMLDivElement | null>(null);

  // Scalable Commercial Treaties Matrix state
  const [forgeOpen, setForgeOpen] = useState(false);
  const [treatyFilter, setTreatyFilter] = useState<TreatyFilter>('top');
  const [treatySearch, setTreatySearch] = useState('');

  const forgeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (forgeOpen) {
      forgeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [forgeOpen]);

  useEffect(() => {
    if (tariffOpenGoodId === null) return;
    const onDown = (e: MouseEvent) => {
      if (tariffPopoverRef.current && !tariffPopoverRef.current.contains(e.target as Node)) {
        setTariffOpenGoodId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTariffOpenGoodId(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [tariffOpenGoodId]);

  const gdpByCountry = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of ledger?.countries ?? []) map.set(r.countryId, r.gdp);
    return map;
  }, [ledger]);

  const neighborIds = useMemo(() => {
    const set = new Set<number>();
    if (!graph || !owners) return set;
    for (const e of graph.edges) {
      const ca = owners[e.from];
      const cb = owners[e.to];
      if (ca === playerCountryId && cb !== playerCountryId && cb >= 0) set.add(cb);
      if (cb === playerCountryId && ca !== playerCountryId && ca >= 0) set.add(ca);
    }
    return set;
  }, [graph, owners, playerCountryId]);

  const activeTreatyEntries = useMemo(() => {
    const list: Array<{
      country: (typeof countries)[number];
      hasPact: boolean;
      hasCU: boolean;
      hasEmb: boolean;
    }> = [];
    for (const c of countries) {
      if (c.id === playerCountryId) continue;
      const key = `${Math.min(playerCountryId, c.id)}:${Math.max(playerCountryId, c.id)}`;
      const set = agreements[key];
      const hasPact = set?.has(DiplomaticKind.TradePact) ?? false;
      const hasCU = set?.has(DiplomaticKind.CustomsUnion) ?? false;
      const hasEmb = set?.has(DiplomaticKind.Embargo) ?? false;
      if (hasPact || hasCU || hasEmb) {
        list.push({ country: c, hasPact, hasCU, hasEmb });
      }
    }
    return list;
  }, [countries, playerCountryId, agreements]);

  const treatyCandidates = useMemo(() => {
    const q = treatySearch.trim().toLowerCase();
    const others = countries
      .filter((c) => c.id !== playerCountryId)
      .sort((a, b) => (gdpByCountry.get(b.id) ?? 0) - (gdpByCountry.get(a.id) ?? 0));

    if (q) {
      return others.filter(
        (c) => c.name.toLowerCase().includes(q) || c.shortName.toLowerCase().includes(q),
      );
    }
    if (treatyFilter === 'neighbors') {
      const nb = others.filter((c) => neighborIds.has(c.id));
      return nb.length > 0 ? nb : others.slice(0, 8);
    }
    if (treatyFilter === 'great') {
      return others.slice(0, 8);
    }
    return others.slice(0, 10);
  }, [countries, playerCountryId, gdpByCountry, neighborIds, treatyFilter, treatySearch]);

  const activeTradeGoods = useMemo(() => {
    return GOODS.filter((g) => {
      const row = market?.goods.find((m) => m.goodId === g.id);
      const ext = row as unknown as { active?: boolean } | undefined;
      return isGoodEraUnlocked(g.id, techLevel, ext?.active);
    });
  }, [market, techLevel]);

  const effectiveGoodId = activeTradeGoods.some((g) => g.id === goodId)
    ? goodId
    : (activeTradeGoods[0]?.id ?? 0);

  if (!market) {
    return <div className="empty-state">Loading Market…</div>;
  }

  const handleOpenRoute = () => {
    const fromCountryId = direction === 'import' ? partnerId : playerCountryId;
    const toCountryId = direction === 'import' ? playerCountryId : partnerId;
    sendCommand({
      op: CommandOpcode.AddTradeRoute,
      fromCountryId,
      toCountryId,
      goodId: effectiveGoodId,
      volume,
    });
  };

  const toggleAgreement = (otherId: number, kind: DiplomaticKind) => {
    const key = `${Math.min(playerCountryId, otherId)}:${Math.max(playerCountryId, otherId)}`;
    const has = agreements[key]?.has(kind) ?? false;
    recordAgreementLocal(playerCountryId, otherId, kind, !has);
    sendCommand({
      op: has ? CommandOpcode.BreakAgreement : CommandOpcode.CreateAgreement,
      countryA: playerCountryId,
      countryB: otherId,
      kind,
    });
  };

  const gridStyle = { '--folio-cols': '1.5fr 1fr' } as CSSProperties;

  return (
    <div className="folio-grid-2" style={gridStyle}>
      {/* COL 1: Icon-First National Market with Single Clear Tariff Popover Button */}
      <div className="folio-col">
        <div className="stat-grid">
          <NestedTooltip
            content={{
              title: 'Average Market Access',
              value: fmtPct(market.avgMarketAccess),
              category: 'economy',
              description:
                'How tightly your provinces connect to the national market via roads, canals, ports, and railways.',
              rows: [
                {
                  label: 'Effect',
                  value: market.avgMarketAccess >= 0.85 ? 'Full price convergence' : 'Local price isolation',
                  tone: market.avgMarketAccess >= 0.85 ? 'pos' : 'warn',
                },
              ],
              termKeys: ['market_access'],
            }}
          >
            <div className="stat-box" style={{ width: '100%', cursor: 'help' }}>
              <div className="row-center" style={{ gap: 5 }}>
                <EconIcon kind="access" />
                <div>
                  <div className="stat-box-label nt-term">Market Access</div>
                  <div className="stat-box-val">{fmtPct(market.avgMarketAccess)}</div>
                  <div className="muted" style={{ fontSize: 9 }}>Province link to national prices</div>
                </div>
              </div>
            </div>
          </NestedTooltip>
          <NestedTooltip
            content={{
              title: 'Average Freight Cost',
              value: `£${market.avgShipCost.toFixed(2)}/u`,
              category: 'economy',
              description:
                'Weighted shipping cost per unit of goods along your trade corridors; lower freight boosts export margins.',
              rows: [{ label: 'Reduced by', value: 'Ports, Canals, Railways', tone: 'pos' }],
            }}
          >
            <div className="stat-box" style={{ width: '100%', cursor: 'help' }}>
              <div className="row-center" style={{ gap: 5 }}>
                <EconIcon kind="ship" />
                <div>
                  <div className="stat-box-label nt-term">Freight Cost</div>
                  <div className="stat-box-val">£{market.avgShipCost.toFixed(2)}/u</div>
                  <div className="muted" style={{ fontSize: 9 }}>Shipping cost per unit traded</div>
                </div>
              </div>
            </div>
          </NestedTooltip>
        </div>

        <div className="card" style={{ overflow: 'visible' }}>
          <div className="card-title" style={{ flexWrap: 'wrap', gap: 6 }}>
            <span className="row-center" style={{ gap: 6 }}>
              <EconIcon kind="market" />
              <span>National Market</span>
            </span>
            <div className="row-center" style={{ gap: 3 }}>
              <span className="muted" style={{ fontSize: 9.5 }}>
                Bulk ({activeCategory === 255 ? 'All' : GOOD_CATEGORIES.find((c) => c.id === activeCategory)?.label}):
              </span>
              {TARIFF_STANCES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`pm-pill ${st.cls}`}
                  style={{ fontSize: 9 }}
                  title={`Apply ${st.title} to ${activeCategory === 255 ? 'all active goods' : 'this category'}`}
                  onClick={() => {
                    const targets = market.goods.filter((row) => {
                      const ext = row as unknown as { category?: number; active?: boolean };
                      if (!isGoodEraUnlocked(row.goodId, techLevel, ext.active)) return false;
                      return activeCategory === 255 || goodCategoryOf(row.goodId, ext.category) === activeCategory;
                    });
                    for (const row of targets) {
                      sendCommand({
                        op: CommandOpcode.SetTariff,
                        countryId: playerCountryId,
                        goodId: row.goodId,
                        level: st.lvl,
                      });
                    }
                  }}
                >
                  {st.short}
                </button>
              ))}
            </div>
          </div>

          <div className="subtabs" style={{ marginBottom: 6 }}>
            {GOOD_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`subtab-btn ${activeCategory === cat.id ? 'active' : ''}`}
                style={{ fontSize: 9.5 }}
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <table className="atlas-table market-table">
            <thead>
              <tr>
                <th style={{ width: '31%' }}>Good</th>
                <th style={{ width: '13%' }}>Bal</th>
                <th style={{ width: '14%' }}>Price</th>
                <th style={{ width: '16%' }}>Trend</th>
                <th style={{ width: '26%', textAlign: 'right' }}>Tariff Policy</th>
              </tr>
            </thead>
            <tbody>
              {market.goods
                .filter((row) => {
                  const ext = row as unknown as { category?: number; active?: boolean };
                  if (!isGoodEraUnlocked(row.goodId, techLevel, ext.active)) return false;
                  return activeCategory === 255 || goodCategoryOf(row.goodId, ext.category) === activeCategory;
                })
                .map((row) => {
                const def = GOODS[row.goodId];
                const delta = row.basePrice > 0 ? (row.price - row.basePrice) / row.basePrice : 0;
                const pillCls =
                  delta > 0.15
                    ? 'badge-terracotta'
                    : delta < -0.15
                      ? 'badge-sage'
                      : 'badge-ochre';
                const tariffLvl = row.tariff;
                const currentStance =
                  tariffLvl >= 0.18
                    ? TARIFF_STANCES[0]
                    : tariffLvl <= 0.02
                      ? TARIFF_STANCES[2]
                      : TARIFF_STANCES[1];
                const isPopoverOpen = tariffOpenGoodId === row.goodId;

                return (
                  <tr key={row.goodId}>
                    <td style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="row-center"
                        style={{
                          gap: 6,
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          color: 'inherit',
                          font: 'inherit',
                          maxWidth: '100%',
                          overflow: 'hidden',
                        }}
                        onClick={() => openGoodDetail(row.goodId)}
                        title={`Inspect ${def?.name ?? 'Good'}`}
                      >
                        <GoodIcon goodId={row.goodId} size={18} />
                        <span
                          className="nt-term"
                          style={{
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {def?.name ?? `G${row.goodId}`}
                        </span>
                      </button>
                    </td>
                    <td className={`num ${row.balance >= 0 ? 'pos' : 'neg'}`} style={{ fontSize: 10.5 }}>
                      {row.balance >= 0 ? '+' : ''}
                      {fmtCompact(row.balance)}
                    </td>
                    <td>
                      <NestedTooltip
                        content={{
                          title: `${def?.name ?? 'Commodity'} Price`,
                          value: `£${row.price.toFixed(1)} (${delta >= 0 ? '+' : ''}${Math.round(delta * 100)}%)`,
                          category: 'economy',
                          description:
                            delta > 0.15
                              ? 'Shortage raises living costs and factory input bills — expand production or import.'
                              : delta < -0.15
                                ? 'Surplus makes inputs cheap and creates profitable export routes.'
                                : 'Balanced supply and demand near baseline price.',
                          rows: [
                            { label: 'Base Price', value: `£${row.basePrice.toFixed(1)}`, tone: 'muted' },
                            {
                              label: 'Net Balance',
                              value: `${row.balance >= 0 ? '+' : ''}${fmtCompact(row.balance)}`,
                              tone: row.balance >= 0 ? 'pos' : 'neg',
                            },
                            { label: 'Active Tariff', value: fmtPct(row.tariff), tone: 'neutral' },
                          ],
                        }}
                      >
                        <span className={`badge num ${pillCls}`} style={{ padding: '1px 5px', fontSize: 9.5, cursor: 'help' }}>
                          {delta >= 0 ? '+' : ''}
                          {Math.round(delta * 100)}%
                        </span>
                      </NestedTooltip>
                    </td>
                    <td>
                      {(() => {
                        const hist = priceHistory[row.goodId] ?? [];
                        const hasTrend =
                          hist.length >= 2 && Math.max(...hist) - Math.min(...hist) > 0.05;
                        return hasTrend ? (
                          <Sparkline
                            data={hist}
                            baseline={row.basePrice}
                            width={52}
                            height={16}
                          />
                        ) : (
                          <div
                            title={`Supply/Demand pressure: ${delta >= 0 ? '+' : ''}${Math.round(delta * 100)}% vs base`}
                            style={{
                              width: 52,
                              height: 8,
                              borderRadius: 2,
                              background: 'rgba(74, 53, 36, 0.14)',
                              position: 'relative',
                              overflow: 'hidden',
                            }}
                          >
                            <span
                              style={{
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: delta < 0 ? '50%' : `${Math.max(0, 50 - Math.min(50, Math.abs(delta) * 110))}%`,
                                width: `${Math.min(50, Math.max(8, Math.abs(delta) * 110))}%`,
                                background: delta > 0.08 ? '#9e2e24' : delta < -0.08 ? '#246840' : '#9d7738',
                              }}
                            />
                            <span
                              style={{
                                position: 'absolute',
                                left: '50%',
                                top: 0,
                                bottom: 0,
                                width: 1,
                                background: 'rgba(36, 26, 18, 0.4)',
                              }}
                            />
                          </div>
                        );
                      })()}
                    </td>
                    <td style={{ textAlign: 'right', position: 'relative' }}>
                      <div className="tariff-cell-wrap" ref={isPopoverOpen ? tariffPopoverRef : null}>
                        <button
                          type="button"
                          className={`tariff-trigger-btn ${currentStance.cls} ${isPopoverOpen ? 'open' : ''}`}
                          onClick={() =>
                            setTariffOpenGoodId((prev) => (prev === row.goodId ? null : row.goodId))
                          }
                          aria-expanded={isPopoverOpen}
                          aria-haspopup="dialog"
                          title={`Configure ${def?.name ?? 'commodity'} tariff stance`}
                        >
                          <EconIcon kind={currentStance.icon} />
                          <span>{currentStance.short}</span>
                          <span className="tariff-caret" aria-hidden="true">▾</span>
                        </button>

                        {isPopoverOpen && (
                          <div className="tariff-popover" role="dialog" aria-label={`${def?.name ?? 'Good'} Tariff Settings`}>
                            <div className="tariff-popover-head">
                              <span className="row-center" style={{ gap: 5 }}>
                                <GoodIcon goodId={row.goodId} size={15} />
                                <strong>{def?.name ?? 'Commodity'} Tariffs</strong>
                              </span>
                              <button
                                type="button"
                                className="nt-close-btn"
                                onClick={() => setTariffOpenGoodId(null)}
                                aria-label="Close tariff settings"
                              >
                                ×
                              </button>
                            </div>
                            <div className="col-gap-sm">
                              {TARIFF_STANCES.map((st) => {
                                const active = currentStance.id === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    className={`tariff-option-card ${st.cls} ${active ? 'active' : ''}`}
                                    onClick={() => {
                                      sendCommand({
                                        op: CommandOpcode.SetTariff,
                                        countryId: playerCountryId,
                                        goodId: row.goodId,
                                        level: st.lvl,
                                      });
                                      setTariffOpenGoodId(null);
                                    }}
                                  >
                                    <div className="row-between" style={{ gap: 6 }}>
                                      <span className="row-center" style={{ gap: 5, fontWeight: 700, fontSize: 11 }}>
                                        <EconIcon kind={st.icon} />
                                        <span>{st.title}</span>
                                      </span>
                                      {active && <span className="badge badge-brass" style={{ fontSize: 8.5 }}>Active</span>}
                                    </div>
                                    <div className="tariff-option-impact">{st.impact}</div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* COL 2: Trade & Scalable Commercial Treaties */}
      <div className="folio-col">
        <>
            {/* Trade Route Manager (Player-first default + era-gated goods) */}
            {(() => {
              const eraRoutes = market.routes.filter((r) => isGoodEraUnlocked(r.goodId, techLevel));
              const myRoutes = eraRoutes.filter(
                (r) => r.fromCountryId === playerCountryId || r.toCountryId === playerCountryId,
              );
              const displayedRoutes = routeScope === 'mine' ? myRoutes : eraRoutes;
              return (
            <div className="card card-brass">
              <div className="card-title">
                <span className="row-center" style={{ gap: 6 }}>
                  <EconIcon kind="route" />
                  <span>Trade Routes</span>
                </span>
                <div className="row-center" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className={`btn btn-xs ${routeScope === 'mine' ? 'btn-active' : ''}`}
                    onClick={() => setRouteScope('mine')}
                  >
                    My Routes ({myRoutes.length})
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs ${routeScope === 'world' ? 'btn-active' : ''}`}
                    onClick={() => setRouteScope('world')}
                  >
                    World ({eraRoutes.length})
                  </button>
                </div>
              </div>

              <div className="col-gap-sm">
                <div className="row-between" style={{ gap: 5 }}>
                  <select
                    className="atlas-select"
                    style={{ flex: 1 }}
                    value={direction}
                    onChange={(e) =>
                      setDirection(e.target.value as 'import' | 'export' | 'reexport')
                    }
                  >
                    <option value="import">Import</option>
                    <option value="export">Export</option>
                    <option value="reexport">Re-Export</option>
                  </select>
                  <select
                    className="atlas-select"
                    style={{ flex: 1.3 }}
                    value={effectiveGoodId}
                    onChange={(e) => setGoodId(Number(e.target.value))}
                  >
                    {activeTradeGoods.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="row-between" style={{ gap: 5 }}>
                  <select
                    className="atlas-select"
                    style={{ flex: 1.4 }}
                    value={partnerId}
                    onChange={(e) => setPartnerId(Number(e.target.value))}
                  >
                    {countries
                      .filter((c) => c.id !== playerCountryId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.shortName}
                        </option>
                      ))}
                  </select>
                  <label className="row-center muted" style={{ gap: 3, fontSize: 10 }}>
                    <span>Qty</span>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      step={5}
                      value={volume}
                      onChange={(e) => setVolume(Math.max(5, Number(e.target.value) || 10))}
                      className="atlas-input num"
                      style={{ width: 52 }}
                      title="Route shipment volume (units per week)"
                    />
                  </label>
                  <button type="button" className="btn btn-primary" onClick={handleOpenRoute}>
                    Open
                  </button>
                </div>
              </div>

              {displayedRoutes.length === 0 ? (
                <div className="muted" style={{ fontSize: 11, marginTop: 8, padding: '4px 2px' }}>
                  No active routes for your realm yet — select a good, partner &amp; Qty above and click <strong>Open</strong>.
                </div>
              ) : (
                <div className="col-gap-sm" style={{ marginTop: 8 }}>
                  {displayedRoutes.slice(0, 14).map((r) => {
                    const from = countries[r.fromCountryId]?.shortName ?? `C${r.fromCountryId}`;
                    const to = countries[r.toCountryId]?.shortName ?? `C${r.toCountryId}`;
                    const good = GOODS[r.goodId]?.name ?? `G${r.goodId}`;
                    const isMine =
                      r.fromCountryId === playerCountryId || r.toCountryId === playerCountryId;
                    return (
                      <div key={r.routeId} className="building-card">
                        <div className="row-between">
                          <div className="row-center" style={{ gap: 5, flexWrap: 'wrap' }}>
                            <GoodIcon goodId={r.goodId} size={15} />
                            <button
                              type="button"
                              className="entity-link"
                              style={{ fontSize: 11, fontWeight: 700 }}
                              onClick={() => openGoodDetail(r.goodId)}
                            >
                              {good}
                            </button>
                            <span className="muted" style={{ fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <button
                                type="button"
                                className="entity-link"
                                style={{ fontSize: 10 }}
                                onClick={() => openEntityRef({ kind: 'country', countryId: r.fromCountryId })}
                              >
                                {from}
                              </button>
                              <span>→</span>
                              <button
                                type="button"
                                className="entity-link"
                                style={{ fontSize: 10 }}
                                onClick={() => openEntityRef({ kind: 'country', countryId: r.toCountryId })}
                              >
                                {to}
                              </button>
                            </span>
                          </div>
                          {isMine ? (
                            <div className="row-center" style={{ gap: 3 }}>
                              <button
                                type="button"
                                className={`btn btn-xs ${lockedRoutes[r.routeId] ? 'btn-active' : ''}`}
                                title={lockedRoutes[r.routeId] ? 'Route locked from AI Minister changes' : 'Lock route from AI Minister'}
                                onClick={() => {
                                  const next = !lockedRoutes[r.routeId];
                                  setLockedRoutes((prev) => ({ ...prev, [r.routeId]: next }));
                                  sendCommand({
                                    op: 38 as CommandOpcode,
                                    countryId: playerCountryId,
                                    routeId: r.routeId,
                                    locked: next,
                                  } as unknown as Parameters<typeof sendCommand>[0]);
                                }}
                              >
                                {lockedRoutes[r.routeId] ? 'Locked' : 'Lock'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-danger"
                                title="Cancel trade route"
                                onClick={() =>
                                  sendCommand({
                                    op: CommandOpcode.CancelTradeRoute,
                                    routeId: r.routeId,
                                  })
                                }
                              >
                                ×
                              </button>
                            </div>
                          ) : (
                            <span className="badge" style={{ fontSize: 8.5 }}>Foreign</span>
                          )}
                        </div>
                        <div className="row-between muted num" style={{ fontSize: 9.5 }}>
                          <span>Vol {r.volume.toFixed(1)} u/wk</span>
                          <span className={r.profit >= 0 ? 'pos' : 'neg'}>
                            Profit {r.profit >= 0 ? '+' : ''}£{fmtMoney(r.profit)}/wk
                          </span>
                          <span>Duty £{fmtMoney(r.tariffPaid)}</span>
                          {r.embargoed && <span className="badge badge-terracotta">Embargoed</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
              );
            })()}

            {/* Scalable Commercial Treaties (Active Visual Cards + Categorized Partner Matrix) */}
            <div className="card">
              <div className="card-title">
                <span className="row-center" style={{ gap: 6 }}>
                  <EconIcon kind="treaty" />
                  <span>Commercial Treaties</span>
                </span>
                <button
                  type="button"
                  className={`btn btn-xs ${forgeOpen ? 'btn-active' : 'btn-primary'}`}
                  onClick={() => setForgeOpen((v) => !v)}
                >
                  {forgeOpen ? 'Done' : '+ Forge Treaty'}
                </button>
              </div>

              {/* Active Treaties Visual Card Grid */}
              {activeTreatyEntries.length === 0 ? (
                <div className="muted" style={{ fontSize: 11, padding: '4px 2px 6px' }}>
                  No active commercial treaties. Click <strong>+ Forge Treaty</strong> to negotiate pacts or customs unions.
                </div>
              ) : (
                <div className="treaty-active-grid" style={{ marginBottom: forgeOpen ? 8 : 0 }}>
                  {activeTreatyEntries.map(({ country: c, hasPact, hasCU, hasEmb }) => {
                    const flagSpec = getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);
                    return (
                      <div key={c.id} className="treaty-active-card">
                        <div className="row-between" style={{ gap: 5 }}>
                          <div className="row-center" style={{ gap: 5, minWidth: 0 }}>
                            <MiniPartnerFlag spec={flagSpec} />
                            <button
                              type="button"
                              className="entity-link"
                              style={{ fontSize: 11, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              onClick={() => openEntityRef({ kind: 'country', countryId: c.id })}
                            >
                              {c.shortName}
                            </button>
                          </div>
                        </div>
                        <div className="badge-row" style={{ gap: 3, marginTop: 4 }}>
                          {hasPact && (
                            <button
                              type="button"
                              className="badge badge-sage"
                              style={{ fontSize: 9, cursor: 'pointer' }}
                              title="Click to cancel Trade Pact (0% bilateral tariffs)"
                              onClick={() => toggleAgreement(c.id, DiplomaticKind.TradePact)}
                            >
                              Trade Pact ×
                            </button>
                          )}
                          {hasCU && (
                            <button
                              type="button"
                              className="badge badge-brass"
                              style={{ fontSize: 9, cursor: 'pointer' }}
                              title="Click to leave Customs Union (shared market)"
                              onClick={() => toggleAgreement(c.id, DiplomaticKind.CustomsUnion)}
                            >
                              Customs Union ×
                            </button>
                          )}
                          {hasEmb && (
                            <button
                              type="button"
                              className="badge badge-terracotta"
                              style={{ fontSize: 9, cursor: 'pointer' }}
                              title="Click to lift Trade Embargo"
                              onClick={() => toggleAgreement(c.id, DiplomaticKind.Embargo)}
                            >
                              Embargo ×
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Intelligent Searchable Partner Matrix (Scales to 28 or 200+ Countries!) */}
              {forgeOpen && (
                <div ref={forgeRef} className="treaty-matrix-drawer">
                  <div className="subtabs" style={{ marginBottom: 6 }}>
                    {(
                      [
                        { id: 'top', label: 'Top Partners' },
                        { id: 'neighbors', label: 'Neighbors' },
                        { id: 'great', label: 'Great Powers' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`subtab-btn ${treatyFilter === t.id ? 'active' : ''}`}
                        onClick={() => setTreatyFilter(t.id)}
                        style={{ fontSize: 9.5 }}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    className="atlas-input"
                    style={{ marginBottom: 6 }}
                    placeholder="Search any partner realm…"
                    value={treatySearch}
                    onChange={(e) => setTreatySearch(e.target.value)}
                    aria-label="Search treaty partner"
                  />

                  <div className="treaty-partner-matrix">
                    {treatyCandidates.map((c) => {
                      const key = `${Math.min(playerCountryId, c.id)}:${Math.max(playerCountryId, c.id)}`;
                      const set = agreements[key];
                      const hasPact = set?.has(DiplomaticKind.TradePact) ?? false;
                      const hasCU = set?.has(DiplomaticKind.CustomsUnion) ?? false;
                      const hasEmb = set?.has(DiplomaticKind.Embargo) ?? false;
                      const flagSpec = getRegimeFlagSpec(c.key, c.laws[0], bookmark, c.laws[2]);

                      return (
                        <div key={c.id} className="treaty-partner-tile">
                          <div className="row-center" style={{ gap: 5, minWidth: 0 }}>
                            <MiniPartnerFlag spec={flagSpec} />
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {c.shortName}
                            </span>
                          </div>
                          <div className="row-center" style={{ gap: 3, marginTop: 4 }}>
                            <button
                              type="button"
                              className={`pm-pill ${hasPact ? 'active' : ''}`}
                              style={{ flex: 1, fontSize: 9 }}
                              title="Trade Pact — waives bilateral tariffs"
                              onClick={() => toggleAgreement(c.id, DiplomaticKind.TradePact)}
                            >
                              Pact
                            </button>
                            <button
                              type="button"
                              className={`pm-pill ${hasCU ? 'active' : ''}`}
                              style={{ flex: 1, fontSize: 9 }}
                              title="Customs Union — merges national markets"
                              onClick={() => toggleAgreement(c.id, DiplomaticKind.CustomsUnion)}
                            >
                              Union
                            </button>
                            <button
                              type="button"
                              className={`btn btn-xs ${hasEmb ? 'btn-danger' : ''}`}
                              style={{ padding: '0 5px', fontSize: 9 }}
                              title="Trade Embargo — halts partner routes"
                              onClick={() => toggleAgreement(c.id, DiplomaticKind.Embargo)}
                            >
                              Emb
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
        </>
      </div>
    </div>
  );
});
