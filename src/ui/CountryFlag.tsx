import { memo, useId } from 'react';
import {
  getCountryFlagSpec,
  getRegimeFlagSpec,
  type FlagEmblemKind,
  type FlagHem,
  type FlagSpec,
  type GovernanceLawId,
} from '../data/flags.ts';
import type { BookmarkId } from '../types/sim.ts';
import type { AtlasSkinId } from './skinResolver.ts';

export interface CountryFlagProps {
  countryId: number;
  bookmark: BookmarkId;
  skin: AtlasSkinId;
  flagForm: 'banner' | 'flag';
  isRepublic?: boolean;
  /** Live `laws[0]` Governance Law; dynamically updates Bourbon/Tricolore/Council flags! */
  governanceLaw?: GovernanceLawId;
  /** Optional `laws[2]` Economic System (`4` = State-Directed -> Council Vanguard flag). */
  econLaw?: number;
  size?: 'topbar' | 'card';
  onClick?: () => void;
  title?: string;
}

function bannerClipPath(hem: FlagHem): string {
  switch (hem) {
    case 'triple-tongue':
      return 'M6,10 H42 V54 L36,65 L30,54 L24,66 L18,54 L12,65 L6,54 Z';
    case 'swallowtail':
      return 'M6,10 H42 V64 L24,52 L6,64 Z';
    case 'pointed':
    default:
      return 'M6,10 H42 V51 L24,66 L6,51 Z';
  }
}

/** Authentic crisp stylized French Fleur-de-Lis SVG group centered at (0, 0). */
function FleurDeLisGlyph({
  color,
  stroke = '#8f6916',
  scale = 1,
  tx = 0,
  ty = 0,
}: {
  color: string;
  stroke?: string;
  scale?: number;
  tx?: number;
  ty?: number;
}) {
  return (
    <g transform={`translate(${tx}, ${ty}) scale(${scale})`} fill={color} stroke={stroke} strokeWidth="0.45" strokeLinejoin="round">
      {/* Central lance petal */}
      <path d="M0,-9.2 C1.8,-6.2 2.4,-2.5 1.1,1.8 H-1.1 C-2.4,-2.5 -1.8,-6.2 0,-9.2 Z" />
      {/* Left gracefully recurved side petal */}
      <path d="M-1.2,1.6 C-3.6,-0.2 -5.4,-2.4 -5.8,-4.7 C-6.0,-6.0 -4.8,-6.7 -3.8,-5.8 C-2.8,-4.8 -2.4,-2.2 -1.6,0.4 Z" />
      {/* Right gracefully recurved side petal */}
      <path d="M1.2,1.6 C3.6,-0.2 5.4,-2.4 5.8,-4.7 C6.0,-6.0 4.8,-6.7 3.8,-5.8 C2.8,-4.8 2.4,-2.2 1.6,0.4 Z" />
      {/* Horizontal heraldic collar band */}
      <rect x="-4.4" y="1.4" width="8.8" height="1.9" rx="0.7" />
      {/* Flared trefoil base petals */}
      <path d="M-2.2,3.3 C-3.2,4.8 -3.9,6.0 -2.6,6.8 C-1.6,7.2 -0.9,5.7 -0.7,4.2 L0,8.2 L0.7,4.2 C0.9,5.7 1.6,7.2 2.6,6.8 C3.9,6.0 3.2,4.8 2.2,3.3 Z" />
    </g>
  );
}

function renderPattern(spec: FlagSpec, x: number, y: number, w: number, h: number) {
  const [c0, c1, c2] = spec.colors;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  switch (spec.pattern) {
    case 'h-bicolor':
      return (
        <>
          <rect x={x} y={y} width={w} height={h * 0.5} fill={c0} />
          <rect x={x} y={y + h * 0.5} width={w} height={h * 0.5} fill={c1} />
        </>
      );
    case 'v-bicolor':
      return (
        <>
          <rect x={x} y={y} width={w * 0.5} height={h} fill={c0} />
          <rect x={x + w * 0.5} y={y} width={w * 0.5} height={h} fill={c1} />
        </>
      );
    case 'h-tricolor':
      return (
        <>
          <rect x={x} y={y} width={w} height={h / 3} fill={c0} />
          <rect x={x} y={y + h / 3} width={w} height={h / 3} fill={c1} />
          <rect x={x} y={y + (h * 2) / 3} width={w} height={h / 3 + 1} fill={c2} />
        </>
      );
    case 'v-tricolor':
      return (
        <>
          <rect x={x} y={y} width={w / 3} height={h} fill={c0} />
          <rect x={x + w / 3} y={y} width={w / 3} height={h} fill={c1} />
          <rect x={x + (w * 2) / 3} y={y} width={w / 3 + 1} height={h} fill={c2} />
        </>
      );
    case 'fess':
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <rect x={x} y={y + h * 0.24} width={w} height={h * 0.52} fill={c1} />
          <rect x={x} y={y + h * 0.76} width={w} height={h * 0.24} fill={c2} />
        </>
      );
    case 'cross': {
      const arm = Math.min(w, h) * 0.22;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <rect x={cx - arm * 0.5} y={y} width={arm} height={h} fill={c1} />
          <rect x={x} y={cy - arm * 0.5} width={w} height={arm} fill={c1} />
        </>
      );
    }
    case 'nordic-cross': {
      const arm = Math.min(w, h) * 0.2;
      const vx = w > h ? x + w * 0.36 : cx;
      const hy = w > h ? cy : y + h * 0.38;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <rect x={vx - arm * 0.5} y={y} width={arm} height={h} fill={c1} />
          <rect x={x} y={hy - arm * 0.5} width={w} height={arm} fill={c1} />
        </>
      );
    }
    case 'greek-cross': {
      const s = Math.min(w, h) * 0.56;
      const arm = s * 0.32;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <rect x={cx - arm * 0.5} y={cy - s * 0.5} width={arm} height={s} fill={c1} />
          <rect x={cx - s * 0.5} y={cy - arm * 0.5} width={s} height={arm} fill={c1} />
        </>
      );
    }
    case 'saltire': {
      const sw = Math.min(w, h) * 0.18;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <line x1={x} y1={y} x2={x + w} y2={y + h} stroke={c1} strokeWidth={sw} />
          <line x1={x + w} y1={y} x2={x} y2={y + h} stroke={c1} strokeWidth={sw} />
          <line
            x1={x}
            y1={y}
            x2={x + w}
            y2={y + h}
            stroke={c1}
            strokeWidth={sw * 1.38}
            strokeDasharray="3 4"
          />
          <line
            x1={x + w}
            y1={y}
            x2={x}
            y2={y + h}
            stroke={c1}
            strokeWidth={sw * 1.38}
            strokeDasharray="3 4"
          />
        </>
      );
    }
    case 'union-jack': {
      const swWhite = Math.min(w, h) * 0.24;
      const swRed = Math.min(w, h) * 0.13;
      const diagWhite = Math.min(w, h) * 0.18;
      const diagRed = Math.min(w, h) * 0.085;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <line x1={x - 1} y1={y - 1} x2={x + w + 1} y2={y + h + 1} stroke={c1} strokeWidth={diagWhite} />
          <line x1={x + w + 1} y1={y - 1} x2={x - 1} y2={y + h + 1} stroke={c1} strokeWidth={diagWhite} />
          <line x1={x - 1} y1={y - 1} x2={x + w + 1} y2={y + h + 1} stroke={c2} strokeWidth={diagRed} />
          <line x1={x + w + 1} y1={y - 1} x2={x - 1} y2={y + h + 1} stroke={c2} strokeWidth={diagRed} />
          <rect x={cx - swWhite * 0.55} y={y} width={swWhite * 1.1} height={h} fill={c1} />
          <rect x={x} y={cy - swWhite * 0.55} width={w} height={swWhite * 1.1} fill={c1} />
          <rect x={cx - swRed * 0.52} y={y} width={swRed * 1.04} height={h} fill={c2} />
          <rect x={x} y={cy - swRed * 0.52} width={w} height={swRed * 1.04} fill={c2} />
        </>
      );
    }
    case 'bordered': {
      const pad = Math.min(w, h) * 0.14;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c1} />
          <rect x={x + pad} y={y + pad} width={w - pad * 2} height={h - pad * 2} fill={c0} />
        </>
      );
    }
    case 'lozenge': {
      const step = Math.min(w, h) * 0.26;
      const diamonds = [];
      for (let gx = x - step; gx < x + w + step; gx += step) {
        for (let gy = y - step; gy < y + h + step; gy += step) {
          diamonds.push(
            <polygon
              key={`${gx.toFixed(0)}_${gy.toFixed(0)}`}
              points={`${gx},${gy - step * 0.48} ${gx + step * 0.48},${gy} ${gx},${gy + step * 0.48} ${gx - step * 0.48},${gy}`}
              fill={c1}
            />,
          );
        }
      }
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          {diamonds}
        </>
      );
    }
    case 'venice-gonfalon':
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          <rect
            x={x + 2.5}
            y={y + 2.5}
            width={w - 5}
            height={h - 5}
            fill="none"
            stroke={c1}
            strokeWidth={1.3}
            strokeDasharray="2.5 1.5"
          />
          <rect x={x + 4} y={y + 4} width={w - 8} height={h * 0.2} fill={c2} opacity={0.35} />
        </>
      );
    case 'solid':
    default:
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill={c0} />
          {spec.trimAccent && (
            <rect
              x={x + 2.2}
              y={y + 2.2}
              width={w - 4.4}
              height={h - 4.4}
              fill="none"
              stroke={spec.trimAccent}
              strokeWidth={0.95}
              opacity={0.72}
            />
          )}
        </>
      );
  }
}

function renderEmblem(
  emblem: FlagEmblemKind,
  color: string,
  cx: number,
  cy: number,
  scale: number,
  isVerticalBanner = false,
) {
  if (emblem === 'none') return null;
  return (
    <g transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      {emblem === 'lion' && (
        <g>
          {/* Halo of St. Mark */}
          <circle cx="-4.2" cy="-4.6" r="2.7" fill="none" stroke="#f6dd84" strokeWidth="0.9" />
          {/* Spread wings & striding golden lion body */}
          <path
            d="M-6.5,-2.5 C-5.5,-5.8 -2.8,-6.2 -1.2,-4.2 L2.5,-7.6 L6.8,-6.8 L4.4,-3.2 L7.8,-2.2 L5.0,0.4 L7.2,2.6 L4.2,2.8 L4.6,5.6 L2.2,5.6 L1.4,2.8 L-2.4,2.8 L-3.2,5.6 L-5.4,5.6 L-4.8,1.6 L-7.4,0.2 Z"
            fill={color}
            stroke="#734d12"
            strokeWidth="0.45"
            strokeLinejoin="round"
          />
          {/* Open Gospel Book of St. Mark */}
          <rect x="-8.4" y="2.0" width="5.2" height="3.8" rx="0.5" fill="#f7eed2" stroke="#8a6420" strokeWidth="0.45" />
          <line x1="-5.8" y1="2.2" x2="-5.8" y2="5.6" stroke="#8a6420" strokeWidth="0.45" />
        </g>
      )}
      {(emblem === 'fleur' || emblem === 'fleur_de_lis') && (
        <FleurDeLisGlyph color={color} scale={0.92} />
      )}
      {emblem === 'fleur_de_lis_field' && (
        <g>
          {isVerticalBanner
            ? [
                [-6.5, -10.5],
                [6.5, -10.5],
                [0, -1.5],
                [-6.5, 7.5],
                [6.5, 7.5],
                [0, 15.5],
              ].map(([fx, fy], i) => (
                <FleurDeLisGlyph key={i} color={color} tx={fx} ty={fy} scale={0.56} />
              ))
            : [
                [-12.5, -5.8],
                [0, -5.8],
                [12.5, -5.8],
                [-6.4, 5.2],
                [6.4, 5.2],
              ].map(([fx, fy], i) => (
                <FleurDeLisGlyph key={i} color={color} tx={fx} ty={fy} scale={0.62} />
              ))}
        </g>
      )}
      {emblem === 'gear_star' && (
        <g>
          <circle
            cx="0"
            cy="0"
            r="8.2"
            fill="none"
            stroke={color}
            strokeWidth="1.9"
            strokeDasharray="2.8 1.5"
          />
          <path
            d="M-9.4,3.4 A10.2,10.2 0 0,0 9.4,3.4"
            fill="none"
            stroke={color}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <polygon
            points="0,-6.2 1.7,-1.8 6.2,-1.8 2.6,1.1 3.9,5.6 0,2.8 -3.9,5.6 -2.6,1.1 -6.2,-1.8 -1.7,-1.8"
            fill={color}
          />
        </g>
      )}
      {emblem === 'republic_wreath' && (
        <g fill="none" stroke={color} strokeWidth="1.4" strokeLinecap="round">
          <path d="M-2.2,6.2 C-7.2,4.8 -8.2,-1.6 -4.6,-6.2" />
          <path d="M2.2,6.2 C7.2,4.8 8.2,-1.6 4.6,-6.2" />
          <path d="M-6.4,1.2 L-8.6,0.2 M-6.4,-2.4 L-8.2,-3.6 M6.4,1.2 L8.6,0.2 M6.4,-2.4 L8.2,-3.6" />
          <polygon
            points="0,-5.4 1.1,-2.2 4.3,-2.2 1.7,-0.3 2.7,2.8 0,1.0 -2.7,2.8 -1.7,-0.3 -4.3,-2.2 -1.1,-2.2"
            fill={color}
            stroke="none"
          />
        </g>
      )}
      {emblem === 'eagle' && (
        <g fill={color}>
          <path d="M0,-8 L2,-5 L8,-6 L6,-1 L9,1 L4,2 L3,7 L0,5 L-3,7 L-4,2 L-9,1 L-6,-1 L-8,-6 L-2,-5 Z" />
        </g>
      )}
      {emblem === 'crowned_eagle' && (
        <g>
          <path
            fill={color}
            stroke="#f4efe2"
            strokeWidth="0.45"
            strokeLinejoin="round"
            d="M0,-6.6 L2.1,-3.8 L8.4,-5.4 L6.4,-1.4 L9.2,0.8 L5.6,2.0 L3.4,3.4 L2.6,7.8 L0,5.8 L-2.6,7.8 L-3.4,3.4 L-5.6,2.0 L-9.2,0.8 L-6.4,-1.4 L-8.4,-5.4 L-2.1,-3.8 Z"
          />
          {/* Golden royal crown & wing trefoils */}
          <path d="M-3.4,-7.0 L-4.0,-10.2 L-1.6,-8.5 L0,-10.8 L1.6,-8.5 L4.0,-10.2 L3.4,-7.0 Z" fill="#e6ba3c" stroke="#7c5a12" strokeWidth="0.35" />
          <line x1="-6.8" y1="-2.4" x2="-2.4" y2="-1.2" stroke="#e6ba3c" strokeWidth="0.7" />
          <line x1="6.8" y1="-2.4" x2="2.4" y2="-1.2" stroke="#e6ba3c" strokeWidth="0.7" />
        </g>
      )}
      {emblem === 'romanov_eagle' && (
        <g>
          {/* Crisp Imperial Golden Escutcheon (keeps Romanov eagle razor-sharp over White-Blue-Red!) */}
          <path
            d="M-7.2,-8.4 H7.2 V1.6 C7.2,6.4 0,9.4 0,9.4 C0,9.4 -7.2,6.4 -7.2,1.6 Z"
            fill="#ebc246"
            stroke="#785614"
            strokeWidth="0.85"
          />
          {/* Imperial Crown atop shield */}
          <path
            d="M-3.6,-8.6 L-4.2,-11.0 L-1.8,-9.8 L0,-11.6 L1.8,-9.8 L4.2,-11.0 L3.6,-8.6 Z"
            fill="#f4d060"
            stroke="#785614"
            strokeWidth="0.45"
          />
          {/* Sharp Black Romanov Double-Headed Eagle */}
          <path
            fill={color}
            d="M-2.2,-6.0 L-0.7,-3.6 L0.7,-3.6 L2.2,-6.0 L3.0,-3.2 L6.0,-4.2 L4.8,-0.6 L6.2,1.2 L3.0,2.2 L2.2,6.0 L0,4.4 L-2.2,6.0 L-3.0,2.2 L-6.2,1.2 L-4.8,-0.6 L-6.0,-4.2 L-3.0,-3.2 Z"
          />
          {/* Tiny Scarlet Moscow Shield of St. George */}
          <path d="M-1.7,-1.6 H1.7 V0.8 C1.7,2.0 0,2.7 0,2.7 C0,2.7 -1.7,2.0 -1.7,0.8 Z" fill="#b42026" stroke="#f0cc60" strokeWidth="0.35" />
        </g>
      )}
      {emblem === 'polish_eagle' && (
        <g>
          {/* Crimson Polish Royal Escutcheon */}
          <path
            d="M-6.8,-8.0 H6.8 V1.4 C6.8,6.0 0,8.8 0,8.8 C0,8.8 -6.8,6.0 -6.8,1.4 Z"
            fill="#b81c2e"
            stroke="#e4ba44"
            strokeWidth="0.85"
          />
          {/* Crowned White Eagle */}
          <path
            fill={color}
            d="M0,-5.4 L1.8,-3.0 L5.8,-4.0 L4.5,-0.6 L6.0,1.2 L2.8,2.2 L2.0,5.8 L0,4.2 L-2.0,5.8 L-2.8,2.2 L-6.0,1.2 L-4.5,-0.6 L-5.8,-4.0 L-1.8,-3.0 Z"
          />
          <path d="M-2.4,-5.6 L-2.8,-7.4 L-1.0,-6.4 L0,-7.8 L1.0,-6.4 L2.8,-7.4 L2.4,-5.6 Z" fill="#ebc246" />
        </g>
      )}
      {emblem === 'double-eagle' && (
        <g>
          <path
            fill={color}
            stroke="#f0cc60"
            strokeWidth="0.65"
            strokeLinejoin="round"
            d="M-2.8,-7.8 L-1.0,-4.6 L1.0,-4.6 L2.8,-7.8 L3.8,-3.8 L8.6,-5.0 L6.8,-0.2 L9.4,1.8 L4.0,3.0 L2.8,7.8 L0,5.8 L-2.8,7.8 L-4.0,3.0 L-9.4,1.8 L-6.8,-0.2 L-8.6,-5.0 L-3.8,-3.8 Z"
          />
          {/* Imperial Crown & Red-White-Red Habsburg Heart Shield */}
          <path d="M-2.8,-8.6 L-3.2,-10.6 L-1.2,-9.5 L0,-11.0 L1.2,-9.5 L3.2,-10.6 L2.8,-8.6 Z" fill="#ebc246" stroke="#6c4d10" strokeWidth="0.35" />
          <rect x="-2.1" y="-2.2" width="4.2" height="4.4" rx="0.6" fill="#a82026" stroke="#ebc246" strokeWidth="0.4" />
          <rect x="-2.1" y="-0.6" width="4.2" height="1.2" fill="#f5f1e4" />
        </g>
      )}
      {emblem === 'crescent' && (
        <g fill={color}>
          <path d="M1,-7 A7,7 0 1,0 1,7 A5.2,5.2 0 1,1 1,-7 Z" />
          <polygon points="5.5,-2.2 6.4,-0.3 8.5,0 6.8,1.3 7.2,3.4 5.5,2.3 3.8,3.4 4.2,1.3 2.5,0 4.6,-0.3" />
        </g>
      )}
      {emblem === 'keys' && (
        <g stroke={color} strokeWidth="1.7" fill="none" strokeLinecap="round">
          <line x1="-6" y1="6" x2="6" y2="-6" />
          <line x1="6" y1="6" x2="-6" y2="-6" />
          <circle cx="-5.5" cy="5.5" r="2.2" />
          <circle cx="5.5" cy="5.5" r="2.2" />
          <path d="M-3,-8 H3 L1.5,-5 H-1.5 Z" fill={color} stroke="none" />
        </g>
      )}
      {emblem === 'castle' && (
        <g fill={color}>
          <rect x="-7" y="-1" width="14" height="8" />
          <rect x="-8" y="-6" width="4" height="6" />
          <rect x="-2" y="-8" width="4" height="8" />
          <rect x="4" y="-6" width="4" height="6" />
          <path d="M-2,7 V3 A2,2 0 0,1 2,3 V7 Z" fill="#821d20" />
        </g>
      )}
      {emblem === 'maltese' && (
        <path
          fill={color}
          d="M0,-1 L-5,-8 L0,-6 L5,-8 L1,0 L8,-5 L6,0 L8,5 L0,1 L5,8 L0,6 L-5,8 L-1,0 L-8,5 L-6,0 L-8,-5 Z"
        />
      )}
      {emblem === 'crown-crosses' && (
        <g>
          <path d="M-5,-8 L-3,-4 L0,-7 L3,-4 L5,-8 L4,-3 H-4 Z" fill="#e2b63e" />
          <rect x="-1.2" y="-1.5" width="2.4" height="8.5" fill={color} />
          <rect x="-4.5" y="0" width="9" height="2.2" fill={color} />
          <rect x="-4.5" y="3.8" width="9" height="2.2" fill={color} />
        </g>
      )}
      {emblem === 'medici' && (
        <g>
          <circle cx="0" cy="-5.5" r="1.9" fill="#234882" />
          <circle cx="-4.2" cy="-1.2" r="1.9" fill={color} />
          <circle cx="4.2" cy="-1.2" r="1.9" fill={color} />
          <circle cx="-3.4" cy="3.6" r="1.9" fill={color} />
          <circle cx="3.4" cy="3.6" r="1.9" fill={color} />
          <circle cx="0" cy="6.8" r="1.9" fill={color} />
        </g>
      )}
      {emblem === 'libertas' && (
        <g>
          <rect x="-8.5" y="-3.2" width="17" height="6.4" rx="1" fill={color} />
          <line x1="-6.5" y1="0" x2="6.5" y2="0" stroke="#f2ece0" strokeWidth="1.4" strokeDasharray="1.8 1.2" />
        </g>
      )}
      {emblem === 'portugal-arms' && (
        <g>
          <rect x="-5.5" y="-6.5" width="11" height="13" rx="2" fill="#a82428" stroke="#e0b646" strokeWidth="1.2" />
          <rect x="-3.4" y="-4.4" width="6.8" height="8.8" rx="1" fill="#f2ece0" />
          <circle cx="0" cy="0" r="1.3" fill="#1f4a82" />
          <circle cx="0" cy="-2.6" r="1.1" fill="#1f4a82" />
          <circle cx="0" cy="2.6" r="1.1" fill="#1f4a82" />
          <circle cx="-2" cy="0" r="1.1" fill="#1f4a82" />
          <circle cx="2" cy="0" r="1.1" fill="#1f4a82" />
        </g>
      )}
      {emblem === 'geneva-key-eagle' && (
        <g>
          <path d="M-1,-7 H-5 L-7,-3 L-4,0 L-6,4 L-1,6 Z" fill="#1d1d1d" />
          <rect x="2.5" y="-5" width="2" height="10" fill="#e4bc4e" />
          <circle cx="3.5" cy="5.5" r="2.2" fill="none" stroke="#e4bc4e" strokeWidth="1.4" />
          <rect x="4.5" y="-4" width="2.5" height="1.5" fill="#e4bc4e" />
        </g>
      )}
      {emblem === 'crown' && (
        <path d="M-6,4 L-7,-3 L-3,0 L0,-5 L3,0 L7,-3 L6,4 Z" fill={color} />
      )}
      {emblem === 'escutcheon' && (
        <path
          d="M-5.5,-6.5 H5.5 V1 C5.5,4.8 0,7.5 0,7.5 C0,7.5 -5.5,4.8 -5.5,1 Z"
          fill={color}
          stroke="#e2b642"
          strokeWidth="1.2"
        />
      )}
    </g>
  );
}

/**
 * Universal Constructivist revolutionary emblem for `vanguard-steel` skin or Council Republics.
 * Transforms ANY nation's flag into a crimson vanguard banner while preserving its national color stripe.
 */
function renderVanguardOverlay(identityStripe: string) {
  return (
    <>
      <rect x="4" y="4" width="52" height="32" fill="#9e1e1b" />
      <rect x="4" y="4" width="8.5" height="32" fill={identityStripe} />
      <rect x="12.5" y="4" width="1.6" height="32" fill="#e2b43e" />
      <g transform="translate(34, 20)">
        <circle cx="0" cy="0" r="8.2" fill="none" stroke="#e6ba46" strokeWidth="1.8" strokeDasharray="2.8 1.5" />
        <path
          d="M-9.5,3.5 A10.5,10.5 0 0,0 9.5,3.5"
          fill="none"
          stroke="#f0ca5c"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <polygon
          points="0,-6.2 1.7,-1.8 6.2,-1.8 2.6,1.1 3.9,5.6 0,2.8 -3.9,5.6 -2.6,1.1 -6.2,-1.8 -1.7,-1.8"
          fill="#f2cc60"
        />
      </g>
    </>
  );
}

export const CountryFlag = memo(function CountryFlag({
  countryId,
  bookmark,
  skin,
  flagForm,
  isRepublic = false,
  governanceLaw,
  econLaw,
  size = 'topbar',
  onClick,
  title,
}: CountryFlagProps) {
  const uid = useId().replace(/:/g, '');
  const spec =
    governanceLaw !== undefined
      ? getRegimeFlagSpec(countryId, governanceLaw, bookmark, econLaw)
      : getCountryFlagSpec(countryId, bookmark, isRepublic);

  if (flagForm === 'flag') {
    const w = size === 'card' ? 72 : 68;
    const h = size === 'card' ? 48 : 44;
    const isVanguard = skin === 'vanguard-steel' || spec.emblem === 'gear_star';
    const bezelOuter = isVanguard ? '#23262b' : '#6e501f';
    const bezelMid = isVanguard ? '#5b626c' : '#cfa24a';
    const bezelInner = isVanguard ? '#d6dce2' : '#f4dfa0';

    return (
      <button
        type="button"
        className={`country-flag-btn country-flag-horizontal skin-${skin}`}
        onClick={onClick}
        title={title}
        style={{
          width: w,
          height: h,
          padding: 0,
          border: 'none',
          background: 'transparent',
          cursor: onClick ? 'pointer' : 'default',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg viewBox="0 0 64 42" width={w} height={h} aria-hidden="true">
          <defs>
            <clipPath id={`fc-${uid}`}>
              <rect x="6" y="5" width="52" height="32" rx="1" />
            </clipPath>
            <linearGradient id={`fw-${uid}`} x1="0" y1="0" x2="1" y2="0.45">
              <stop offset="0%" stopColor="#000000" stopOpacity="0.2" />
              <stop offset="28%" stopColor="#ffffff" stopOpacity="0.18" />
              <stop offset="56%" stopColor="#000000" stopOpacity="0.15" />
              <stop offset="82%" stopColor="#ffffff" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.24" />
            </linearGradient>
          </defs>

          {/* Ornate Multi-Stepped Brass/Steel Frame */}
          <rect x="1" y="1" width="62" height="40" rx={isVanguard ? 1.5 : 3} fill={bezelOuter} />
          <rect x="2.6" y="2.6" width="58.8" height="36.8" rx={isVanguard ? 1 : 2.2} fill={bezelMid} />
          <rect x="4.6" y="4.2" width="54.8" height="33.6" rx={isVanguard ? 0.6 : 1.5} fill="#1d140c" />

          {/* Flag Cloth */}
          <g clipPath={`url(#fc-${uid})`}>
            <g transform="translate(2, 1)">
              {isVanguard ? (
                renderVanguardOverlay(spec.identityStripe)
              ) : spec.cantonSpec ? (
                <>
                  {renderPattern(spec, 4, 4, 52, 32)}
                  {renderEmblem(spec.emblem, spec.emblemColor, 42, 20, 0.72, false)}
                  <g>
                    <rect x={4} y={4} width={25} height={16} fill="#1d140c" />
                    <g transform="translate(4.5, 4.5) scale(0.4615, 0.4687)">
                      {renderPattern(spec.cantonSpec, 0, 0, 52, 32)}
                      {renderEmblem(spec.cantonSpec.emblem, spec.cantonSpec.emblemColor, 26, 16, 0.92, false)}
                    </g>
                    <rect x={4} y={4} width={25} height={16} fill="none" stroke={spec.trimAccent ?? '#e6bd4e'} strokeWidth="0.9" />
                  </g>
                </>
              ) : (
                <>
                  {renderPattern(spec, 4, 4, 52, 32)}
                  {renderEmblem(spec.emblem, spec.emblemColor, 30, 20, 1.08, false)}
                </>
              )}
            </g>
            <rect x="6" y="5" width="52" height="32" fill={`url(#fw-${uid})`} />
            <rect
              x="7.5"
              y="6.5"
              width="49"
              height="29"
              fill="none"
              stroke={bezelInner}
              strokeWidth="0.6"
              strokeDasharray="2.5 1.8"
              opacity="0.55"
            />
          </g>

          {/* Corner Rivets / Gilded Rosette Studs */}
          <g fill={bezelInner} stroke={bezelOuter} strokeWidth="0.55">
            <circle cx="3.8" cy="3.8" r="1.5" />
            <circle cx="60.2" cy="3.8" r="1.5" />
            <circle cx="3.8" cy="38.2" r="1.5" />
            <circle cx="60.2" cy="38.2" r="1.5" />
          </g>
        </svg>
      </button>
    );
  }

  // Ornate Vertical Hanging Royal Standard / Gonfalon
  const w = size === 'card' ? 62 : 62;
  const h = size === 'card' ? 92 : 90;
  const clipD = bannerClipPath(spec.hem);
  const barColor =
    skin === 'baroque-wood'
      ? '#6d5530'
      : skin === 'merchant-republic'
        ? '#cfa244'
        : '#b98e40';
  const barHi =
    skin === 'baroque-wood'
      ? '#f0d38c'
      : skin === 'merchant-republic'
        ? '#fce39c'
        : '#f6dc90';
  const trimColor = skin === 'baroque-wood' ? '#d8b05a' : '#ecc66a';
  const cordColor = skin === 'merchant-republic' ? '#b82a2c' : '#c99c42';
  const tasselColor = '#e8c15e';

  return (
    <button
      type="button"
      className={`country-flag-btn country-flag-banner skin-${skin}`}
      onClick={onClick}
      title={title}
      style={{
        width: w,
        height: h,
        padding: 0,
        border: 'none',
        background: 'transparent',
        cursor: onClick ? 'pointer' : 'default',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 48 76" width={w} height={h} aria-hidden="true">
        <defs>
          <clipPath id={`bc-${uid}`}>
            <path d={clipD} />
          </clipPath>
          <linearGradient id={`bd-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.30" />
            <stop offset="16%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="33%" stopColor="#000000" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.19" />
            <stop offset="68%" stopColor="#000000" stopOpacity="0.20" />
            <stop offset="85%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.32" />
          </linearGradient>
          <linearGradient id={`bt-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.38" />
            <stop offset="14%" stopColor="#000000" stopOpacity="0" />
            <stop offset="82%" stopColor="#000000" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.26" />
          </linearGradient>
          <linearGradient id={`bar-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={barHi} />
            <stop offset="50%" stopColor={barColor} />
            <stop offset="100%" stopColor="#3c280e" />
          </linearGradient>
          <pattern id={`bw-${uid}`} width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M0,2 H4 M2,0 V4" stroke="rgba(255,250,235,0.08)" strokeWidth="0.6" />
          </pattern>
        </defs>

        {/* Braided Suspension Cords & Royal Brass Rosette Mount */}
        <path d="M24,2.8 L9.5,7.2 M24,2.8 L38.5,7.2" stroke={cordColor} strokeWidth="1.5" strokeLinecap="round" fill="none" />
        <path d="M24,2.8 L9.5,7.2 M24,2.8 L38.5,7.2" stroke={barHi} strokeWidth="0.6" strokeDasharray="1.5 1.5" fill="none" />
        <circle cx="24" cy="2.6" r="2.2" fill={`url(#bar-${uid})`} stroke="#2a1b0a" strokeWidth="0.6" />
        <circle cx="24" cy="2.6" r="0.8" fill="#fff4c8" />

        {/* Hanging Side Bullion Tassels from Crossbar Ends */}
        <g>
          <line x1="5.2" y1="9.6" x2="5.2" y2="17" stroke={cordColor} strokeWidth="1.1" />
          <circle cx="5.2" cy="17.2" r="1.4" fill={tasselColor} stroke="#5c3e12" strokeWidth="0.4" />
          <path d="M3.8,18.2 L6.6,18.2 L7.2,23.2 L3.2,23.2 Z" fill={tasselColor} stroke="#5c3e12" strokeWidth="0.45" />
          <line x1="42.8" y1="9.6" x2="42.8" y2="17" stroke={cordColor} strokeWidth="1.1" />
          <circle cx="42.8" cy="17.2" r="1.4" fill={tasselColor} stroke="#5c3e12" strokeWidth="0.4" />
          <path d="M41.4,18.2 L44.2,18.2 L44.8,23.2 L40.8,23.2 Z" fill={tasselColor} stroke="#5c3e12" strokeWidth="0.45" />
        </g>

        {/* Bottom Peak Tassel Pendant */}
        <g>
          <line x1="24" y1="64" x2="24" y2="68.5" stroke={cordColor} strokeWidth="1.2" />
          <circle cx="24" cy="68.8" r="1.5" fill={tasselColor} stroke="#5c3e12" strokeWidth="0.45" />
          <path d="M22.2,69.8 L25.8,69.8 L26.6,74.8 L21.4,74.8 Z" fill={tasselColor} stroke="#5c3e12" strokeWidth="0.45" />
        </g>

        {/* 5 Hammered Brass Mounting Rings */}
        {[9, 16.5, 24, 31.5, 39].map((rx) => (
          <circle key={rx} cx={rx} cy="10.0" r="1.55" fill="none" stroke={barHi} strokeWidth="1.05" />
        ))}

        {/* Turned Brass Crossbar & Ornate Finials */}
        <rect x="4" y="6.2" width="40" height="3.8" rx="1.5" fill={`url(#bar-${uid})`} stroke="#241608" strokeWidth="0.65" />
        <line x1="5.5" y1="7.4" x2="42.5" y2="7.4" stroke="#fff2c2" strokeWidth="0.7" opacity="0.78" />
        {/* Brass collars */}
        <rect x="4.6" y="5.7" width="1.8" height="4.8" rx="0.6" fill={barHi} stroke="#3c280e" strokeWidth="0.45" />
        <rect x="41.6" y="5.7" width="1.8" height="4.8" rx="0.6" fill={barHi} stroke="#3c280e" strokeWidth="0.45" />
        {skin === 'baroque-wood' ? (
          <g fill={`url(#bar-${uid})`} stroke="#241608" strokeWidth="0.55">
            <polygon points="0.2,8.1 4.6,5.2 3.8,8.1 4.6,11.0" />
            <polygon points="47.8,8.1 43.4,5.2 44.2,8.1 43.4,11.0" />
          </g>
        ) : skin === 'merchant-republic' ? (
          <g fill="#ecc45c" stroke="#5a3f14" strokeWidth="0.6">
            <circle cx="2.7" cy="8.1" r="2.5" />
            <circle cx="45.3" cy="8.1" r="2.5" />
            <circle cx="2.1" cy="7.4" r="0.7" fill="#fff4cc" stroke="none" />
            <circle cx="44.7" cy="7.4" r="0.7" fill="#fff4cc" stroke="none" />
          </g>
        ) : (
          <g fill="#dfba5e" stroke="#463115" strokeWidth="0.6">
            <ellipse cx="2.5" cy="8.1" rx="2.4" ry="2.0" />
            <ellipse cx="45.5" cy="8.1" rx="2.4" ry="2.0" />
          </g>
        )}

        {/* Banner Cloth & Crisp Heraldry */}
        <g clipPath={`url(#bc-${uid})`}>
          {spec.cantonSpec ? (
            <>
              {renderPattern(spec, 6, 10, 36, 56)}
              {renderEmblem(spec.emblem, spec.emblemColor, 24, 44, 0.78, true)}
              <g>
                <rect x={6} y={10} width={20} height={14} fill="#1d140c" />
                <g transform="translate(6.5, 10.5) scale(0.365, 0.406)">
                  {renderPattern(spec.cantonSpec, 0, 0, 52, 32)}
                  {renderEmblem(spec.cantonSpec.emblem, spec.cantonSpec.emblemColor, 26, 16, 0.92, false)}
                </g>
                <rect x={6} y={10} width={20} height={14} fill="none" stroke={spec.trimAccent ?? '#e6bd4e'} strokeWidth="0.85" />
              </g>
            </>
          ) : (
            <>
              {renderPattern(spec, 6, 10, 36, 56)}
              {renderEmblem(spec.emblem, spec.emblemColor, 24, 34, 1.08, true)}
            </>
          )}
          <rect x="6" y="10" width="36" height="56" fill={`url(#bw-${uid})`} />
          <rect x="6" y="10" width="36" height="56" fill={`url(#bd-${uid})`} />
          <rect x="6" y="10" width="36" height="56" fill={`url(#bt-${uid})`} />
          {/* Inner Embroidered Brocade Stitching */}
          <path
            d={clipD}
            fill="none"
            stroke="#fce4a0"
            strokeWidth="1.0"
            strokeDasharray="2.2 1.6"
            opacity="0.78"
            transform="translate(24,36) scale(0.86) translate(-24,-36)"
          />
        </g>

        {/* Double Sculpted Gold Bullion Border Trim */}
        <path d={clipD} fill="none" stroke="#3c260a" strokeWidth="2.4" strokeLinejoin="miter" opacity="0.55" />
        <path d={clipD} fill="none" stroke={trimColor} strokeWidth="1.45" strokeLinejoin="miter" />
      </svg>
    </button>
  );
});
