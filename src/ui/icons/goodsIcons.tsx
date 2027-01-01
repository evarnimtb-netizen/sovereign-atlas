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
    case 36: // Chemicals & Acid
      return (
        <>
          <path d="M9.5 4h5v4.5l4.2 8.2a2.4 2.4 0 0 1-2.1 3.5H7.4a2.4 2.4 0 0 1-2.1-3.5L9.5 8.5V4z" fill="#3f8f7a" stroke="#1e4a3f" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M8.5 4h7" stroke="#c8b07a" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="10.2" cy="15.2" r="1.1" fill="#aef0d6" />
          <circle cx="13.6" cy="13.4" r="0.9" fill="#aef0d6" />
        </>
      );
    case 37: // Fertilizer
      return (
        <>
          <path d="M7.4 8.2c0-2 1.8-3.6 4.6-3.6s4.6 1.6 4.6 3.6l1.4 9.2c.2 1.6-1 3-2.6 3H8.6c-1.6 0-2.8-1.4-2.6-3l1.4-9.2z" fill="#b79b6f" stroke="#5e4a2b" strokeWidth="1.05" />
          <path d="M8.6 8.2c1.2 1.1 5.6 1.1 6.8 0" fill="none" stroke="#5e4a2b" strokeWidth="1" />
          <circle cx="10.2" cy="13.8" r="1.1" fill="#f0ead6" />
          <circle cx="13.8" cy="14.2" r="1.1" fill="#f0ead6" />
          <circle cx="12" cy="16.4" r="1.1" fill="#dce8b8" />
        </>
      );
    case 38: // Refined Fuel
      return (
        <>
          <rect x="6" y="4.8" width="12" height="15" rx="1.6" fill="#c48332" stroke="#5e3a0f" strokeWidth="1.1" />
          <line x1="6" y1="9.6" x2="18" y2="9.6" stroke="#5e3a0f" strokeWidth="1" />
          <line x1="6" y1="15" x2="18" y2="15" stroke="#5e3a0f" strokeWidth="1" />
          <path d="M12 10.6c0 0-2.2 2.4-2.2 3.8a2.2 2.2 0 0 0 4.4 0c0-1.4-2.2-3.8-2.2-3.8z" fill="#ffe194" stroke="#7d5312" strokeWidth="0.7" />
        </>
      );
    case 39: // Telegraph & Telephones
      return (
        <>
          <path d="M8 19.2h8l-1.4-4H9.4l-1.4 4z" fill="#b58d3f" stroke="#5c4212" strokeWidth="1.05" />
          <rect x="10.8" y="8.4" width="2.4" height="6.8" fill="#d9b45b" stroke="#5c4212" strokeWidth="0.9" />
          <ellipse cx="12" cy="7.2" rx="4.2" ry="1.8" fill="#2f2a24" stroke="#b58d3f" strokeWidth="1" />
          <path d="M5.2 9.4l2.4 1.6-1 1.6-2.4-1.6z" fill="#2f2a24" stroke="#b58d3f" strokeWidth="0.8" />
        </>
      );
    case 40: // Aluminum
      return (
        <>
          <polygon points="3.8,17.2 6.8,11.2 17.2,11.2 20.2,17.2" fill="#9fb2c2" stroke="#42515e" strokeWidth="1.05" />
          <polygon points="6.8,11.2 9.2,7 14.8,7 17.2,11.2" fill="#dde7f0" stroke="#42515e" strokeWidth="1" />
          <line x1="7.8" y1="14.2" x2="16.2" y2="14.2" stroke="#f5f9fc" strokeWidth="1.2" />
        </>
      );
    case 41: // Automobiles
      return (
        <>
          <path d="M4.2 15.6v-3.2l2.6-1.2 1.8-4h6.8l1.8 4 2.6 1.2v3.2H4.2z" fill="#8f3038" stroke="#3e1216" strokeWidth="1.05" strokeLinejoin="round" />
          <rect x="8.8" y="8.2" width="6.4" height="2.6" rx="0.5" fill="#bdd5e0" stroke="#3e1216" strokeWidth="0.7" />
          <circle cx="7.4" cy="16.2" r="2.2" fill="#2c2825" stroke="#d4af55" strokeWidth="1" />
          <circle cx="16.6" cy="16.2" r="2.2" fill="#2c2825" stroke="#d4af55" strokeWidth="1" />
        </>
      );
    case 42: // Radio & Electronics
      return (
        <>
          <path d="M5.6 19.4V10.6a6.4 6.4 0 0 1 12.8 0v8.8H5.6z" fill="#7d4e2d" stroke="#3d2312" strokeWidth="1.05" />
          <path d="M8.6 11.8a3.4 3.4 0 0 1 6.8 0" fill="none" stroke="#e5b864" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="1.4" fill="#ffad52" />
          <circle cx="9.2" cy="16.2" r="1.2" fill="#d4af55" />
          <circle cx="14.8" cy="16.2" r="1.2" fill="#d4af55" />
        </>
      );
    case 43: // Aircraft
      return (
        <>
          <path d="M2.6 10.2h18.8l-1.2 2.2H3.8l-1.2-2.2z" fill="#dce2e6" stroke="#485663" strokeWidth="0.95" />
          <path d="M5.4 14.2h13.2l-1 1.6H6.4l-1-1.6z" fill="#bfc9d1" stroke="#485663" strokeWidth="0.85" />
          <path d="M10.4 7.6h3.2l.8 9.2h-4.8l.8-9.2z" fill="#6b7f96" stroke="#2d3945" strokeWidth="0.9" />
          <circle cx="12" cy="9.4" r="1.4" fill="#e6be6c" />
        </>
      );
    case 44: // Coke
      return (
        <>
          <polygon points="4.4,17.2 3.2,11.6 7.8,6.8 14.6,6.2 20.6,10.8 19.2,17.8 11.2,19.4" fill="#524d49" stroke="#24211e" strokeWidth="1.1" />
          <circle cx="9.2" cy="11.2" r="1.6" fill="#d97b2c" />
          <circle cx="14.8" cy="13.6" r="1.3" fill="#f0a846" />
          <circle cx="11.4" cy="15.8" r="1" fill="#3a3633" />
        </>
      );
    case 45: // Pig Iron
      return (
        <>
          <polygon points="3.6,17.6 5.8,12.2 12.2,12.2 14.4,17.6" fill="#635854" stroke="#2b2422" strokeWidth="1.05" />
          <polygon points="9.8,17.6 12,12.2 18.4,12.2 20.6,17.6" fill="#786862" stroke="#2b2422" strokeWidth="1.05" />
          <polygon points="6.6,12.2 8.8,6.8 15.2,6.8 17.4,12.2" fill="#8f7870" stroke="#2b2422" strokeWidth="1.05" />
          <line x1="9" y1="9.6" x2="15" y2="9.6" stroke="#c99c82" strokeWidth="1" />
        </>
      );
    case 46: // Machined Parts
      return (
        <>
          <circle cx="9.2" cy="13.2" r="4.8" fill="#788896" stroke="#2c3742" strokeWidth="1.1" />
          <circle cx="9.2" cy="13.2" r="1.8" fill="#d8e0e8" />
          <circle cx="16" cy="8.4" r="3.4" fill="#c49a4c" stroke="#594118" strokeWidth="1" />
          <circle cx="16" cy="8.4" r="1.3" fill="#f2deb0" />
          <path d="M9.2 7.2v1.6M9.2 17.6v1.6M3.2 13.2h1.6M13.6 13.2h1.6" stroke="#3c4b59" strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 47: // Tires & Rubberware
      return (
        <>
          <circle cx="9.6" cy="13.2" r="6" fill="#3a3936" stroke="#181716" strokeWidth="1.2" />
          <circle cx="9.6" cy="13.2" r="2.6" fill="#d9cfc0" stroke="#595044" strokeWidth="0.9" />
          <circle cx="15.2" cy="10.8" r="5" fill="#4f4d48" stroke="#181716" strokeWidth="1.1" />
          <circle cx="15.2" cy="10.8" r="2.1" fill="#e8dfd0" stroke="#595044" strokeWidth="0.8" />
        </>
      );
    case 48: // Specialty Alloys
      return (
        <>
          <polygon points="3.2,16.4 6.6,10.8 17.4,10.8 20.8,16.4" fill="#5e7994" stroke="#243444" strokeWidth="1.05" />
          <polygon points="5.4,11.6 8.2,6.8 15.8,6.8 18.6,11.6" fill="#b8cce0" stroke="#243444" strokeWidth="1" />
          <rect x="8.8" y="10.8" width="6.4" height="5.6" fill="none" stroke="#e0ba66" strokeWidth="1.2" />
        </>
      );
    case 49: // Plastics & Bakelite
      return (
        <>
          <rect x="5" y="11" width="7.2" height="7.2" rx="2.4" fill="#a8493c" stroke="#4f1c15" strokeWidth="1.05" />
          <rect x="11.2" y="6.6" width="7.8" height="7.8" rx="2.8" fill="#d98f3a" stroke="#5e3a10" strokeWidth="1.05" />
          <circle cx="14.4" cy="9.6" r="1.4" fill="#fce4b8" />
          <circle cx="7.8" cy="13.8" r="1.2" fill="#f0b6a8" />
        </>
      );
    case 50: // Electrical Components
      return (
        <>
          <rect x="4.6" y="11.6" width="8.6" height="6.8" rx="1.2" fill="#c47842" stroke="#542e12" strokeWidth="1.05" />
          <path d="M6.4 11.6v6.8M8.8 11.6v6.8M11.2 11.6v6.8" stroke="#f0be84" strokeWidth="1.1" />
          <rect x="13.4" y="5.6" width="5.4" height="9.4" rx="2.7" fill="#bfe3ed" stroke="#36626b" strokeWidth="1" />
          <circle cx="16.1" cy="11.2" r="1.4" fill="#ffad4a" />
        </>
      );
    case 51: // Engines & Turbines
      return (
        <>
          <rect x="4.8" y="8.4" width="14.4" height="9.6" rx="2" fill="#5b6d7d" stroke="#232e38" strokeWidth="1.1" />
          <circle cx="9.6" cy="13.2" r="3" fill="#c99c4e" stroke="#4d3812" strokeWidth="1" />
          <path d="M14.2 10.2h3.4M14.2 13.2h3.4M14.2 16.2h3.4" stroke="#dce6f0" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M7.8 5.2h3.6v3.2H7.8z" fill="#889cad" stroke="#232e38" strokeWidth="0.9" />
        </>
      );
    case 52: // Exotic Wood (mahogany / ebony logs + brass strap)
      return (
        <>
          <rect x="3.5" y="12.2" width="13.8" height="6" rx="2.6" fill="#4f2c1f" stroke="#26120a" strokeWidth="1.1" />
          <circle cx="17.2" cy="15.2" r="2.9" fill="#99643d" stroke="#26120a" strokeWidth="1" />
          <rect x="5.8" y="6.2" width="13" height="6" rx="2.6" fill="#8c3b25" stroke="#3b160c" strokeWidth="1.1" />
          <circle cx="18.6" cy="9.2" r="2.8" fill="#d99d6a" stroke="#3b160c" strokeWidth="1" />
          <rect x="10.2" y="5.8" width="2.4" height="12.8" rx="0.8" fill="#d4ad55" stroke="#5e4414" strokeWidth="0.8" />
        </>
      );
    case 53: // Whale Oil (golden oil flask & glowing brass lamp)
      return (
        <>
          <path d="M6.2 11.2h6.8l2 5.4a2.6 2.6 0 0 1-2.4 3.4H6.6a2.6 2.6 0 0 1-2.4-3.4z" fill="#d9a134" stroke="#593c08" strokeWidth="1.1" />
          <path d="M6.4 13.5h6.4l1.1 3a1.5 1.5 0 0 1-1.4 2H6.7a1.5 1.5 0 0 1-1.4-2z" fill="#f0c869" />
          <rect x="8" y="7.8" width="3.2" height="3.4" rx="0.6" fill="#d8e9ef" stroke="#425861" strokeWidth="0.9" />
          <rect x="7.4" y="6.2" width="4.4" height="1.8" rx="0.5" fill="#8f6338" stroke="#422a13" strokeWidth="0.8" />
          <path d="M15.8 11.4c1.3 0 2.5 1.3 2.5 2.7a2.5 2.5 0 0 1-5 0c0-1.4 1.2-2.7 2.5-2.7z" fill="#ffd973" stroke="#855b0b" strokeWidth="0.9" />
          <path d="M15.8 6.8c.9 1.4 1.8 2.4 1.8 3.4a1.8 1.8 0 0 1-3.6 0c0-1 .9-2 1.8-3.4z" fill="#ffbe3b" stroke="#7d4f07" strokeWidth="0.8" />
        </>
      );
    case 54: // Wheat (golden twin sheaves)
      return (
        <>
          <path d="M9 20.5L11.5 5M15 20.5L12.5 5" stroke="#8f6814" strokeWidth="1.5" strokeLinecap="round" />
          <ellipse cx="9.2" cy="9.5" rx="2.1" ry="3.2" transform="rotate(-18 9.2 9.5)" fill="#e4be55" stroke="#7d5812" strokeWidth="0.7" />
          <ellipse cx="14.8" cy="9.5" rx="2.1" ry="3.2" transform="rotate(18 14.8 9.5)" fill="#e4be55" stroke="#7d5812" strokeWidth="0.7" />
          <ellipse cx="8.6" cy="14" rx="2" ry="3" transform="rotate(-22 8.6 14)" fill="#d6aa3c" stroke="#7d5812" strokeWidth="0.7" />
          <ellipse cx="15.4" cy="14" rx="2" ry="3" transform="rotate(22 15.4 14)" fill="#d6aa3c" stroke="#7d5812" strokeWidth="0.7" />
        </>
      );
    case 55: // Fruits (apple + citrus + leaf)
      return (
        <>
          <circle cx="9.5" cy="14" r="5" fill="#c94b3a" stroke="#632018" strokeWidth="1" />
          <circle cx="15.5" cy="13.2" r="4.6" fill="#e59d34" stroke="#70440c" strokeWidth="1" />
          <path d="M12.2 6.8c2.2-1.8 4.4-1.2 4.6.4-1.8 1.2-3.4 1-4.6-.4z" fill="#5e8c3d" stroke="#2f4d1d" strokeWidth="0.7" />
          <path d="M9.6 9.1c.2-1.5.9-2.7 1.9-3.2" fill="none" stroke="#533519" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 56: // Grapes (clustered vineyard bunch)
      return (
        <>
          <path d="M12 4.8v2.6" stroke="#533519" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M12.4 6.2c2.2-1.4 4.2-.6 4.4.8-1.6 1-3.2.8-4.4-.8z" fill="#5e8a3e" stroke="#2d471d" strokeWidth="0.7" />
          <g fill="#7d3b6f" stroke="#3f1a38" strokeWidth="0.8">
            <circle cx="9.5" cy="10" r="2.6" />
            <circle cx="14.5" cy="10" r="2.6" />
            <circle cx="12" cy="12.6" r="2.6" />
            <circle cx="8.6" cy="14.6" r="2.4" />
            <circle cx="15.4" cy="14.6" r="2.4" />
            <circle cx="12" cy="17.6" r="2.5" />
          </g>
        </>
      );
    case 57: // Sugarcane (segmented tropical stalks)
      return (
        <>
          <path d="M6.8 19.5l3.8-14.5M12.2 19.5l3.8-14.5" stroke="#85a646" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M7.6 16l2.4.6M8.8 11.4l2.4.6M13 16l2.4.6M14.2 11.4l2.4.6" stroke="#485d22" strokeWidth="1.1" />
          <path d="M10.4 5.4c2.8-1.6 5.2-.6 6.2 1.2M15.8 5.4c2.2-.8 3.6.4 3.8 2" fill="none" stroke="#5e8c3d" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 58: // Potatoes (paired russet tubers)
      return (
        <>
          <ellipse cx="9.4" cy="13.8" rx="5.2" ry="3.8" transform="rotate(-18 9.4 13.8)" fill="#b38956" stroke="#593f22" strokeWidth="1" />
          <ellipse cx="14.8" cy="10.4" rx="4.6" ry="3.4" transform="rotate(24 14.8 10.4)" fill="#c9a06a" stroke="#593f22" strokeWidth="1" />
          <circle cx="8.2" cy="13" r="0.6" fill="#593f22" />
          <circle cx="11.2" cy="15" r="0.6" fill="#593f22" />
          <circle cx="15.4" cy="9.8" r="0.6" fill="#593f22" />
        </>
      );
    case 59: // Olives & Oil (green olives + twig)
      return (
        <>
          <path d="M6.5 9.2c3.5-2.6 7.5-2.8 11.2-1.2" fill="none" stroke="#533f1e" strokeWidth="1.3" strokeLinecap="round" />
          <ellipse cx="9.2" cy="14" rx="3.4" ry="4.4" transform="rotate(-14 9.2 14)" fill="#7d8f3c" stroke="#3c4719" strokeWidth="1" />
          <ellipse cx="15.2" cy="13.6" rx="3.2" ry="4.2" transform="rotate(18 15.2 13.6)" fill="#5b6d2e" stroke="#2d3814" strokeWidth="1" />
          <circle cx="9" cy="12.2" r="0.9" fill="#b9c87a" />
        </>
      );
    case 60: // Dairy (cheese wedge & milk jug)
      return (
        <>
          <path d="M5 17.5l7.5-9 6.5 4.2v4.8z" fill="#f0d27a" stroke="#805e1a" strokeWidth="1" />
          <path d="M5 17.5h14v2.2H5z" fill="#d9b24c" stroke="#805e1a" strokeWidth="0.8" />
          <circle cx="11.2" cy="15.2" r="1.2" fill="#ba9132" />
          <circle cx="15.2" cy="15.8" r="0.9" fill="#ba9132" />
        </>
      );
    case 61: // Flax & Hemp (bundled bast stalks + blue blossom)
      return (
        <>
          <path d="M8.5 19.5l3.2-14M12 19.5V5M15.5 19.5l-3.2-14" stroke="#a69e66" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="8.2" y="13.2" width="7.6" height="2" rx="0.8" fill="#826338" stroke="#423018" strokeWidth="0.7" />
          <circle cx="12" cy="5.5" r="2.2" fill="#6b93c4" stroke="#2d496e" strokeWidth="0.7" />
        </>
      );
    case 62: // Beer & Ale (frothy wooden/brass tankard)
      return (
        <>
          <rect x="6.5" y="8.4" width="9.5" height="11" rx="1.6" fill="#c78328" stroke="#59350b" strokeWidth="1.1" />
          <path d="M16 10.6h2.2a1.8 1.8 0 0 1 1.8 1.8v2.6a1.8 1.8 0 0 1-1.8 1.8H16" fill="none" stroke="#805e28" strokeWidth="1.8" />
          <path d="M6.2 8.4a2.2 2.2 0 0 1 3-2.2 2.4 2.4 0 0 1 4.4 0 2.1 2.1 0 0 1 2.6 2.2z" fill="#f5efe0" stroke="#7d6e52" strokeWidth="0.8" />
        </>
      );
    case 63: // Nuts & Herbs (acorn/almond + green sprig)
      return (
        <>
          <ellipse cx="10.2" cy="14" rx="3.8" ry="4.8" transform="rotate(-16 10.2 14)" fill="#9c6c3f" stroke="#4a3018" strokeWidth="1" />
          <path d="M14.2 18c1.6-4.2 3.2-7.8 4.4-11" fill="none" stroke="#3c5e28" strokeWidth="1.3" strokeLinecap="round" />
          <ellipse cx="16.4" cy="11.2" rx="2.6" ry="1.3" transform="rotate(-24 16.4 11.2)" fill="#6a9443" stroke="#2f4719" strokeWidth="0.6" />
          <ellipse cx="15.2" cy="14.6" rx="2.6" ry="1.3" transform="rotate(20 15.2 14.6)" fill="#587d37" stroke="#2f4719" strokeWidth="0.6" />
        </>
      );
    case 64: // Cannabis & Hashish (distinct botanical palmate leaf)
      return (
        <>
          <path d="M12 20v-5" stroke="#2f4a1e" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M12 5.2c1.4 3 1.4 6.2 0 9.6-1.4-3.4-1.4-6.6 0-9.6zM6.8 8.2c2.8 1.4 4.4 3.6 5.2 6.6-2.8-1-4.6-3.2-5.2-6.6zM17.2 8.2c-2.8 1.4-4.4 3.6-5.2 6.6 2.8-1 4.6-3.2 5.2-6.6zM4.8 13.4c2.8-.2 5 .4 7.2 1.6-2.4 1-4.8.6-7.2-1.6zM19.2 13.4c-2.8-.2-5 .4-7.2 1.6 2.4 1 4.8.6 7.2-1.6z" fill="#52803a" stroke="#243c18" strokeWidth="0.7" />
        </>
      );
    case 65: // Opium (scarlet poppy capsule & petals)
      return (
        <>
          <path d="M12 20v-6.5" stroke="#3c5e2d" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8.8" cy="10.2" r="3.6" fill="#b33939" stroke="#521616" strokeWidth="0.8" />
          <circle cx="15.2" cy="10.2" r="3.6" fill="#b33939" stroke="#521616" strokeWidth="0.8" />
          <circle cx="12" cy="7.2" r="3.4" fill="#c94a4a" stroke="#521616" strokeWidth="0.8" />
          <circle cx="12" cy="10.6" r="2.8" fill="#5e6b46" stroke="#2c331e" strokeWidth="0.8" />
        </>
      );
    case 66: // Cocoa (split cacao pod & beans)
      return (
        <>
          <ellipse cx="12" cy="12" rx="5.6" ry="7.4" transform="rotate(-24 12 12)" fill="#7a4526" stroke="#3b1d0d" strokeWidth="1.1" />
          <path d="M9.2 6.8l5.6 10.4" stroke="#d49e5c" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="11" cy="10" r="1.2" fill="#e5c89e" />
          <circle cx="13" cy="14" r="1.2" fill="#e5c89e" />
        </>
      );
    case 67: // Cotton (open soft boll)
      return (
        <>
          <circle cx="12" cy="9.2" r="3.8" fill="#f7f3ea" stroke="#857b68" strokeWidth="0.9" />
          <circle cx="8.6" cy="12.6" r="3.4" fill="#f0eae0" stroke="#857b68" strokeWidth="0.9" />
          <circle cx="15.4" cy="12.6" r="3.4" fill="#f0eae0" stroke="#857b68" strokeWidth="0.9" />
          <path d="M7.5 16.5l4.5 3.4 4.5-3.4-4.5-1.4z" fill="#6b5034" stroke="#382616" strokeWidth="0.8" />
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
