import { memo, type ReactNode } from 'react';
import { GOODS, GOOD_COUNT } from '../../data/goods.ts';
import type { BaseIconProps } from './types.tsx';
import { UI_ATLAS_CARDS, uiAtlasStyle } from './uiAtlas.ts';

export const GOOD_ICON_IDS: readonly number[] = Array.from({ length: GOOD_COUNT }, (_, i) => i);

export interface GoodIconProps extends BaseIconProps {
  goodId: number;
  /** Default `'png'` renders the 96x96 studio brass medallion PNG; `'svg'` renders the inline 24x24 vector glyph. */
  variant?: 'png' | 'svg';
}

/**
 * Unified 24x24 engraved duotone SVG pictograms for all 36 universal trade goods (0..35).
 * Hoisted from MarketPanel so Outliner, BudgetPanel, StateInspector, GoodsModal, and
 * EntityInspectorModal share identical crisp icons across Day, Dusk, and Night themes.
 */
function renderGoodGlyph(goodId: number): ReactNode {
  switch (goodId) {
    case 0: // Grain
      return (
        <>
          <path d="M12 20.5V4.5" stroke="#9e741c" strokeWidth="1.7" />
          <path d="M11.6 8.4C8.7 7.9 7 6.2 6.8 4.2c2.4.4 4.1 1.8 4.8 4.2zm.8 0c.7-2.4 2.4-3.8 4.8-4.2-.2 2-1.9 3.7-4.8 4.2zm-.8 4.6C8.4 12.5 6.8 10.8 6.5 8.8c2.4.4 4.2 1.8 5.1 4.2zm.8 0c.9-2.4 2.7-3.8 5.1-4.2-.3 2-1.9 3.7-5.1 4.2zm-.8 4.3C8.7 16.8 7.2 15.2 6.9 13.3c2.3.4 4 1.7 4.7 4zm.8 0c.7-2.3 2.4-3.6 4.7-4-.3 1.9-1.8 3.5-4.7 4z" fill="#d4a53c" stroke="#7d5a12" strokeWidth="0.7" />
        </>
      );
    case 1: // Timber
      return (
        <>
          <rect x="3" y="12.5" width="13.2" height="5.8" rx="2.6" fill="#946439" stroke="#533519" strokeWidth="1" />
          <circle cx="16.2" cy="15.4" r="2.8" fill="#dfc090" stroke="#533519" strokeWidth="1" />
          <rect x="6" y="6.6" width="12.6" height="5.8" rx="2.6" fill="#a87444" stroke="#533519" strokeWidth="1" />
          <circle cx="18.5" cy="9.5" r="2.8" fill="#ebd0a2" stroke="#533519" strokeWidth="1" />
        </>
      );
    case 2: // Coal
      return (
        <>
          <polygon points="4.8,18 3,11.4 8.4,6.6 15.6,6 21,11.4 18.6,18.6 10.8,19.8" fill="#464d55" stroke="#1f2328" strokeWidth="1.1" />
          <polygon points="8.4,6.6 15.6,6 14.4,12 7.8,12.6" fill="#707985" />
          <polygon points="14.4,12 21,11.4 18.6,18.6 12.6,16.8" fill="#31363c" />
        </>
      );
    case 3: // Iron Ore
      return (
        <>
          <polygon points="4.2,18 3.6,10.8 9,5.4 16.8,6.6 20.4,12.6 17.4,18.6" fill="#88645a" stroke="#47302a" strokeWidth="1.1" />
          <polygon points="9,5.4 16.8,6.6 15,11.4 8.2,10.8" fill="#b48f84" />
          <path d="M7.2 15l3.6-3 3 1.8 3-2.4" fill="none" stroke="#e4d0c6" strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 4: // Fiber
      return (
        <>
          <circle cx="12" cy="9" r="4.3" fill="#f3ede0" stroke="#857760" strokeWidth="1" />
          <circle cx="8.2" cy="13" r="4" fill="#ebe3d2" stroke="#857760" strokeWidth="1" />
          <circle cx="15.8" cy="13" r="4" fill="#f7f2e6" stroke="#857760" strokeWidth="1" />
          <path d="M8.4 17.4c1.8 1.4 5.4 1.4 7.2 0L12 20.4z" fill="#6f8448" stroke="#49592e" strokeWidth="0.7" />
        </>
      );
    case 5: // Crude Oil
      return (
        <>
          <path d="M12 3C12 3 5.4 11 5.4 15.1a6.6 6.6 0 0 0 13.2 0C18.6 11 12 3 12 3z" fill="#342f2a" stroke="#8a7b66" strokeWidth="1.1" />
          <path d="M9.1 15.1a3.1 3.1 0 0 0 2.9 3.1" fill="none" stroke="#c8b89f" strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 6: // Tools
      return (
        <>
          <path d="M5.4 18.6l8.2-8.2" stroke="#865b34" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M11.4 5l7 7-2.6 2.6-7-7z" fill="#6d879b" stroke="#2c3a45" strokeWidth="1" />
          <path d="M15 5l3.1-1.4 1.9 1.9-1.4 3.1z" fill="#9eb6c7" />
        </>
      );
    case 7: // Steel
      return (
        <>
          <polygon points="3.6,16.8 6.6,10.2 17.4,10.2 20.4,16.8" fill="#5e788d" stroke="#2c3b47" strokeWidth="1.1" />
          <polygon points="6.6,10.2 9,6.2 15,6.2 17.4,10.2" fill="#aec4d6" stroke="#2c3b47" strokeWidth="1" />
          <line x1="7.8" y1="13.4" x2="16.2" y2="13.4" stroke="#dce8f2" strokeWidth="1.2" />
        </>
      );
    case 8: // Paper
      return (
        <>
          <path d="M6 4.8h11.4a1.8 1.8 0 0 1 1.8 1.8v12a1.8 1.8 0 0 1-1.8 1.8H6.6a1.8 1.8 0 0 1-1.8-1.8v-12A1.8 1.8 0 0 1 6 4.8z" fill="#efe6d2" stroke="#7d684c" strokeWidth="1.1" />
          <path d="M8.4 9h7.2M8.4 12.6h7.2M8.4 16.2h4.8" stroke="#8a7456" strokeWidth="1.35" strokeLinecap="round" />
        </>
      );
    case 9: // Electricity
      return (
        <polygon points="13.8,2.4 5.4,13.2 11.4,13.2 10.2,21.6 18.6,10.8 12.6,10.8" fill="#e6b635" stroke="#7a560e" strokeWidth="1.1" strokeLinejoin="round" />
      );
    case 10: // Clothes
      return (
        <>
          <path d="M8.4 4.8L12 7.2l3.6-2.4 4.8 3.6-2.4 3.8-1.8-1v7.9H7.8v-7.9l-1.8 1-2.4-3.8z" fill="#a2566b" stroke="#4f2230" strokeWidth="1.05" strokeLinejoin="round" />
          <line x1="12" y1="7.4" x2="12" y2="18.6" stroke="#e8c7d0" strokeWidth="1" />
        </>
      );
    case 11: // Furniture
      return (
        <>
          <rect x="7.2" y="4.2" width="9.6" height="7.2" rx="1.2" fill="#ae7b4b" stroke="#53361b" strokeWidth="1.05" />
          <rect x="5.4" y="11.4" width="13.2" height="3.4" rx="1" fill="#c7935e" stroke="#53361b" strokeWidth="1.05" />
          <path d="M7.2 14.8v5.6M16.8 14.8v5.6" stroke="#6c4724" strokeWidth="1.9" strokeLinecap="round" />
        </>
      );
    case 12: // Precision & Luxury
      return (
        <>
          <polygon points="7.2,5.4 16.8,5.4 20.6,10.2 12,19.8 3.4,10.2" fill="#daab3d" stroke="#745312" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="7.2,5.4 16.8,5.4 15,10.2 9,10.2" fill="#f7e29c" />
          <polygon points="9,10.2 15,10.2 12,19.8" fill="#ba8922" />
        </>
      );
    case 13: // Arms & Munitions
      return (
        <>
          <path d="M4.2 13.8l13.2-5.8 1.8 3.8-13.2 5z" fill="#635d59" stroke="#24201e" strokeWidth="1.05" />
          <circle cx="9.6" cy="16.6" r="3.6" fill="#9a653c" stroke="#3c2614" strokeWidth="1.1" />
          <circle cx="9.6" cy="16.6" r="1.2" fill="#e5c37c" />
          <circle cx="19" cy="17.5" r="2" fill="#464341" stroke="#8f867b" strokeWidth="0.7" />
        </>
      );
    case 14: // Fish
      return (
        <>
          <path d="M4.2 12c2.6-4.2 8.2-5 12.6-1.8l3.6-3v9.6l-3.6-3c-4.4 3.2-10 2.4-12.6-1.8z" fill="#5991b3" stroke="#234154" strokeWidth="1.1" strokeLinejoin="round" />
          <circle cx="8.6" cy="11.3" r="1.2" fill="#f4efe4" />
        </>
      );
    case 15: // Livestock & Meat
      return (
        <>
          <path d="M5.4 13.8c0-4.3 3.6-7.4 8.2-7.4 3.4 0 5.8 2.2 5.8 5.3 0 3.8-3.1 6.6-7.9 6.6-3.4 0-6.1-1.7-6.1-4.5z" fill="#be5c50" stroke="#5e231c" strokeWidth="1.1" />
          <circle cx="14.2" cy="11.8" r="2.3" fill="#f6efe3" stroke="#7c3830" strokeWidth="1" />
        </>
      );
    case 16: // Salt
      return (
        <>
          <polygon points="12,4.2 19.8,17.4 4.2,17.4" fill="#f2efe8" stroke="#7d7669" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="12,4.2 16.2,17.4 19.8,17.4" fill="#d8d3c6" />
          <rect x="4.8" y="17.4" width="14.4" height="2.4" rx="1" fill="#9a7752" />
        </>
      );
    case 17: // Sugar
      return (
        <>
          <rect x="5.4" y="10.8" width="7.2" height="7.2" rx="1.2" fill="#f5efe0" stroke="#96876f" strokeWidth="1.05" />
          <rect x="11.4" y="6" width="7.2" height="7.2" rx="1.2" fill="#fffaf0" stroke="#96876f" strokeWidth="1.05" />
          <path d="M5.4 18.6h13.2" stroke="#b59f7a" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 18: // Wine & Spirits
      return (
        <>
          <path d="M7.4 4.8h9.2l-.8 6.2a4 4 0 0 1-7.6 0l-.8-6.2z" fill="#9d354c" stroke="#4f1724" strokeWidth="1.1" />
          <path d="M12 14.6v5.2M8.4 19.8h7.2" stroke="#854552" strokeWidth="1.65" strokeLinecap="round" />
        </>
      );
    case 19: // Tobacco
      return (
        <>
          <path d="M5.4 18.6C5.8 11 10.6 6 18.6 5.4c-.6 8-5.6 12.8-13.2 13.2z" fill="#97703d" stroke="#473216" strokeWidth="1.1" />
          <path d="M6 18L17.4 6.6" stroke="#dfc08c" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 20: // Coffee
      return (
        <>
          <ellipse cx="12" cy="12" rx="5.8" ry="7.7" transform="rotate(-24 12 12)" fill="#734b35" stroke="#301c11" strokeWidth="1.1" />
          <path d="M9 6.2c1.8 3.4 4.2 8.2 6 11.5" fill="none" stroke="#d9b798" strokeWidth="1.25" strokeLinecap="round" />
        </>
      );
    case 21: // Tea
      return (
        <>
          <path d="M4.8 10.8h12.6v3a5.4 5.4 0 0 1-5.4 5.4h-1.8a5.4 5.4 0 0 1-5.4-5.4v-3z" fill="#739558" stroke="#364a26" strokeWidth="1.1" />
          <path d="M17.4 12h1.8a1.8 1.8 0 0 1 0 3.6h-1.8M8.4 7.8c0-1.2 1.2-1.8 1.2-3M12.6 7.8c0-1.2 1.2-1.8 1.2-3" fill="none" stroke="#5f7f45" strokeWidth="1.35" strokeLinecap="round" />
        </>
      );
    case 22: // Spices
      return (
        <>
          <path d="M4.8 12.6h14.4a7.2 7.2 0 0 1-14.4 0z" fill="#8b5c38" stroke="#3e2614" strokeWidth="1.1" />
          <path d="M6.6 12.6L12 5.4l5.4 7.2z" fill="#d37333" stroke="#6e3510" strokeWidth="1" />
        </>
      );
    case 23: // Wool
      return (
        <>
          <circle cx="12" cy="12" r="7.2" fill="#e4dccb" stroke="#7d725e" strokeWidth="1.1" />
          <path d="M6.6 10.2c3.6 1.8 7.2 1.8 10.8 0M6.6 14.2c3.6 1.8 7.2 1.8 10.8 0M10.2 5.5c1.4 4.2 1.4 8.8 0 13" fill="none" stroke="#998d76" strokeWidth="1.1" />
        </>
      );
    case 24: // Silk
      return (
        <path d="M4.2 15.6c3-6.6 6-8.4 9-5.4s5.4 1.2 6.6-3v9c-1.8 3.6-4.8 4.2-7.8 1.4s-5.4-.8-7.8 1.6v-3.6z" fill="#c58cb3" stroke="#5e3652" strokeWidth="1.1" />
      );
    case 25: // Dyes
      return (
        <>
          <path d="M12 3.6C12 3.6 6 10.8 6 15a6 6 0 0 0 12 0c0-4.2-6-11.4-6-11.4z" fill="#526bb8" stroke="#22305c" strokeWidth="1.1" />
          <circle cx="10" cy="14.4" r="1.45" fill="#b7c9f0" />
        </>
      );
    case 26: // Rubber
      return (
        <>
          <circle cx="12" cy="12" r="7.2" fill="#55514a" stroke="#1f1d1a" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="2.9" fill="#dfd5c0" stroke="#1f1d1a" strokeWidth="1" />
        </>
      );
    case 27: // Stone & Marble
      return (
        <>
          <rect x="4.2" y="12.6" width="8.4" height="6" fill="#a8a599" stroke="#4f4d46" strokeWidth="1.05" />
          <rect x="12.6" y="12.6" width="7.2" height="6" fill="#bfbcb0" stroke="#4f4d46" strokeWidth="1.05" />
          <rect x="7.8" y="6.6" width="9" height="6" fill="#d3d0c5" stroke="#4f4d46" strokeWidth="1.05" />
        </>
      );
    case 28: // Copper
      return (
        <>
          <polygon points="4.2,16.8 7.2,10.2 16.8,10.2 19.8,16.8" fill="#c37447" stroke="#5e3218" strokeWidth="1.1" />
          <polygon points="7.2,10.2 9.6,6.6 14.4,6.6 16.8,10.2" fill="#e69e72" stroke="#5e3218" strokeWidth="1" />
        </>
      );
    case 29: // Glassware
      return (
        <>
          <path d="M9.8 4.2h4.4v4l3.8 6.2a4.6 4.6 0 0 1-3.8 6.6H9.8A4.6 4.6 0 0 1 6 14.4l3.8-6.2v-4z" fill="#92cbd6" stroke="#36626b" strokeWidth="1.1" />
          <path d="M9 15h6" stroke="#eef9fc" strokeWidth="1.45" strokeLinecap="round" />
        </>
      );
    case 30: // Ceramics & Porcelain
      return (
        <>
          <path d="M9 4.8h6l-1 3c2.6 1.4 4 4.2 3 7.8-.6 2.4-2.2 4.2-5 4.2s-4.4-1.8-5-4.2c-1-3.6.4-6.4 3-7.8l-1-3z" fill="#e0d5c3" stroke="#6b5d49" strokeWidth="1.1" />
          <path d="M8.2 13h7.6" stroke="#3d6ba0" strokeWidth="1.6" />
        </>
      );
    case 31: // Furs
      return (
        <>
          <path d="M6.6 6.6c2.4-1.8 8.4-1.8 10.8 0l1.8 10.8c-2.4 1.8-12 1.8-14.4 0l1.8-10.8z" fill="#8c6447" stroke="#3b2617" strokeWidth="1.1" />
          <path d="M9 10.2l1.2 2.4M14.4 10.2l-1.2 2.4M11.8 13.8v2.4" stroke="#d4b698" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 32: // Bullion & Silver
      return (
        <>
          <circle cx="10.2" cy="13.8" r="5.8" fill="#cdd4dc" stroke="#535c66" strokeWidth="1.1" />
          <circle cx="15" cy="10.2" r="5" fill="#e8edf2" stroke="#535c66" strokeWidth="1.1" />
        </>
      );
    case 33: // Naval Stores
      return (
        <path d="M12 4.2v15M7.8 7.8h8.4M5.4 13.8a6.6 6.6 0 0 0 13.2 0" fill="none" stroke="#6d8766" strokeWidth="2.1" strokeLinecap="round" />
      );
    case 34: // Gunpowder
      return (
        <>
          <rect x="6" y="6.6" width="12" height="13.2" rx="3" fill="#6b6259" stroke="#29241f" strokeWidth="1.1" />
          <path d="M6 10.8h12M6 15.6h12M12 6.6V3.8" stroke="#d4aa5a" strokeWidth="1.35" />
          <circle cx="13" cy="3.4" r="1.45" fill="#ea7435" />
        </>
      );
    case 35: // Steam Engines
    default:
      return (
        <>
          <circle cx="12" cy="12" r="6" fill="#688196" stroke="#283540" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="2.4" fill="#e2cea8" />
          <path d="M12 3.6V6M12 18v2.4M3.6 12H6M18 12h2.4" stroke="#4a5f70" strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
  }
}


export const GoodIconSvg = memo(function GoodIconSvg({
  goodId,
  size = 18,
  className,
  title,
}: Omit<GoodIconProps, 'variant'>) {
  const cls = ['atlas-icon', 'atlas-good-icon', className ?? ''].filter(Boolean).join(' ');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={cls}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {renderGoodGlyph(goodId)}
    </svg>
  );
});

export const GoodIcon = memo(function GoodIcon({
  goodId,
  size = 18,
  className,
  title,
  variant = 'png',
}: GoodIconProps) {
  const key = GOODS[goodId]?.key;
  const atlasStyle = key ? uiAtlasStyle(UI_ATLAS_CARDS, `goods/good_${key}`, size) : undefined;
  if (variant === 'svg' || !key || !atlasStyle) {
    return <GoodIconSvg goodId={goodId} size={size} className={className} title={title} />;
  }
  const cls = ['atlas-icon', 'atlas-good-icon', 'atlas-good-img', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <span
      className={cls}
      style={atlasStyle}
      aria-hidden="true"
      title={title}
      data-atlas-sprite={`goods/good_${key}`}
    />
  );
});
