/**
 * Total War: Warhammer III Style Botanical Crossed-Card Foliage & Multi-Climate Grass System.
 *
 * Bakes a 1024x512 (4x2 grid of 256x256 sprites) painterly-realistic alpha-card texture atlas
 * once on startup (< 16 ms) with clumped volumetric leaf puffs, warm sunlit upper canopies,
 * deep cool interior radial AO baked directly into RGB, mipmap alpha-coverage preservation,
 * transparent-edge RGB color bleed (zero dark mipmap fringes!), and spherical-normal-transferred
 * crossed-card geometry:
 *
 *   Tile 0 (0,0): Alpine Spruce / Boreal Pine     (Scandinavia, Alps, Russia, Scotland)
 *   Tile 1 (1,0): Ancient Temperate Oak           (France, Britain, Germany, Central Europe)
 *   Tile 2 (2,0): Silver Birch & Northern Beech   (Baltics, Poland, Russia, Uplands)
 *   Tile 3 (3,0): Mediterranean Cypress & Olive   (Italy, Spain, Greece, Provence, Anatolia)
 *   Tile 4 (0,1): Snow-Dusted Sub-Alpine Fir      (High Alps, Pyrenees, Norway, Carpathians)
 *   Tile 5 (1,1): Temperate Meadow Tall Grass     (European lowlands, pastures, river valleys)
 *   Tile 6 (2,1): Golden Steppe Feather-Grass     (Pontic Steppe, Puszta, Castile, Anatolia)
 *   Tile 7 (3,1): Marsh Reeds & Highland Heather  (Polders, Pripyat, Fenland, Scottish Moors)
 */

import type { UnitMeshData } from './dioramaMeshes.ts';

export const FOLIAGE_CARD_FLOATS = 8; // pos(3), sphericalNrm(3), uv(2)

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface PuffPalette {
  /** Deep cool underside / inner-canopy shadow core. */
  deepShadow: string;
  /** Rich cool-dark shaded mid-interior leaves. */
  shadow: string;
  /** Primary saturated foliage body tone. */
  mid: string;
  /** Warm sunlit upper-canopy foliage tone. */
  sunMid: string;
  /** Bright golden/warm sunlit crown crest highlight. */
  sunTip: string;
  /** Optional rim sparkle / dew / sunlit fleck. */
  rim?: string;
}

/**
 * Paints a lush, rounded 3D painterly leaf-puff lobe (TW:WH3 / diorama style):
 *  1. Solid deep-cool shadow base (anchors mipmap alpha-coverage so crowns never turn skeletal)
 *  2. Overlapping clumped leaf-clusters radiating organically with scalloped feathery silhouettes
 *  3. Dedicated warm sunlit upper-left dome clusters + rim highlights so every lobe reads as a 3D puff
 */
function paintVolumetricPuff(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: PuffPalette,
  rand: () => number,
  leafScale = 8.4,
  elong = 1.32,
  density = 1.0,
): void {
  const cols = pal.rim
    ? [pal.deepShadow, pal.shadow, pal.mid, pal.sunMid, pal.sunTip, pal.rim]
    : [pal.deepShadow, pal.shadow, pal.mid, pal.sunMid, pal.sunTip];

  // 1. Soft dense interior volume core (shifted slightly down-right for deep underside AO)
  const coreGrad = ctx.createRadialGradient(
    cx - rx * 0.24,
    cy - ry * 0.28,
    Math.min(rx, ry) * 0.12,
    cx + rx * 0.1,
    cy + ry * 0.14,
    Math.max(rx, ry) * 0.96,
  );
  coreGrad.addColorStop(0, pal.mid);
  coreGrad.addColorStop(0.55, pal.shadow);
  coreGrad.addColorStop(1, pal.deepShadow);
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.06, rx * 0.78, ry * 0.76, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Clumped outer-to-inner painterly leaf dabs forming crisp organic scalloped clumps
  const clusterCount = Math.max(12, Math.round(20 * density));
  for (let c = 0; c < clusterCount; c++) {
    const ang = (c / clusterCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const rad = 0.28 + Math.pow(rand(), 0.72) * 0.68;
    const kx = cx + Math.cos(ang) * rx * rad;
    const ky = cy + Math.sin(ang) * ry * rad;

    // 3..5 tight overlapping leaves per clump (reads as painterly brushwork rather than noisy confetti)
    const subLeaves = 3 + Math.floor(rand() * 3);
    // NW sun lighting across the puff + radial center AO
    const nx = (kx - cx) / Math.max(1, rx);
    const ny = (ky - cy) / Math.max(1, ry);
    const sun = clamp01(-nx * 0.42 - ny * 0.58 + 0.50);
    const edgeLift = clamp01(rad * 0.35);

    for (let s = 0; s < subLeaves; s++) {
      const lx = kx + (rand() - 0.5) * leafScale * 1.25;
      const ly = ky + (rand() - 0.5) * leafScale * 1.15;
      const tilt = ang + (rand() - 0.5) * 1.35;
      const w = leafScale * (0.72 + rand() * 0.62);
      const h = w * elong;
      const shadeT = clamp01(sun * 0.76 + edgeLift * 0.20 + (rand() - 0.5) * 0.24);
      const ci = Math.min(cols.length - 1, Math.floor(shadeT * cols.length));
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(tilt);
      ctx.fillStyle = cols[ci];
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 3. Dedicated warm sunlit upper-left crown highlights (sculpts plush 3D puff cap!)
  const sunCount = Math.max(8, Math.round(14 * density));
  for (let i = 0; i < sunCount; i++) {
    const a = -Math.PI * 0.92 + rand() * Math.PI * 0.84; // NW..NE upper dome
    const r = 0.14 + rand() * 0.68;
    const sx = cx - rx * 0.16 + Math.cos(a) * rx * r * 0.76;
    const sy = cy - ry * 0.22 + Math.sin(a) * ry * r * 0.68;
    const w = leafScale * (0.64 + rand() * 0.52);
    const h = w * (elong * 0.92);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + (rand() - 0.5) * 0.9);
    ctx.fillStyle = rand() < 0.36 && pal.rim ? pal.rim : rand() < 0.62 ? pal.sunTip : pal.sunMid;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Bakes global canopy radial interior AO + warm NW sunlit dome shading onto a single 256x256 tile
 * using `source-atop` so the feathery alpha silhouette is preserved 100% intact.
 */
function bakeCanopyRadialAO(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number,
  crownCenterX: number,
  crownCenterY: number,
  crownRadius: number,
  aoStrength = 0.40,
  sunLiftStrength = 0.24,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, size, size);
  ctx.clip();
  ctx.globalCompositeOperation = 'source-atop';

  // Cool deep underside & inner-canopy shadow cavity
  const aoGrad = ctx.createRadialGradient(
    crownCenterX + crownRadius * 0.14,
    crownCenterY + crownRadius * 0.34,
    crownRadius * 0.10,
    crownCenterX,
    crownCenterY,
    crownRadius * 1.15,
  );
  aoGrad.addColorStop(0, `rgba(6, 18, 22, ${aoStrength.toFixed(3)})`);
  aoGrad.addColorStop(0.55, `rgba(10, 24, 24, ${(aoStrength * 0.42).toFixed(3)})`);
  aoGrad.addColorStop(1, 'rgba(10, 24, 24, 0)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(ox, oy, size, size);

  // Warm sunlit golden-olive upper-left crown rim glow
  const sunGrad = ctx.createRadialGradient(
    crownCenterX - crownRadius * 0.34,
    crownCenterY - crownRadius * 0.42,
    crownRadius * 0.06,
    crownCenterX - crownRadius * 0.18,
    crownCenterY - crownRadius * 0.20,
    crownRadius * 0.95,
  );
  sunGrad.addColorStop(0, `rgba(224, 232, 132, ${sunLiftStrength.toFixed(3)})`);
  sunGrad.addColorStop(0.5, `rgba(195, 212, 108, ${(sunLiftStrength * 0.38).toFixed(3)})`);
  sunGrad.addColorStop(1, 'rgba(195, 212, 108, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(ox, oy, size, size);

  ctx.restore();
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function paintConiferTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number,
  snowDusted: boolean,
  seed: number,
): void {
  const rand = mulberry32(seed);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;
  const top = oy + size * 0.07;

  // Craggy tapering conifer bark trunk with flared roots & subtle NW sunlight
  const grad = ctx.createLinearGradient(cx - 10, 0, cx + 10, 0);
  grad.addColorStop(0, '#5a3f2b');
  grad.addColorStop(0.45, '#3b2719');
  grad.addColorStop(1, '#1b110a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 12, bot);
  ctx.lineTo(cx - 4, top + 30);
  ctx.lineTo(cx + 4, top + 30);
  ctx.lineTo(cx + 12, bot);
  ctx.closePath();
  ctx.fill();

  const boughCols = snowDusted
    ? ['#0b1a1f', '#132a2a', '#1e3e35', '#2e5543', '#497253', '#668c65']
    : ['#0a1914', '#122a1d', '#1c3e23', '#2d572a', '#467332', '#68913d'];

  // Paint 10 cascading irregular drooping pine bough tiers from bottom up so upper boughs cast natural overlap
  const tiers = 10;
  for (let t = tiers - 1; t >= 0; t--) {
    const f = t / (tiers - 1); // 0 = top spire, 1 = lowest wide skirt
    const yBase = top + 14 + f * (bot - top - 42);
    const halfSpan = 12 + Math.pow(f, 0.86) * (size * 0.39) * (0.90 + rand() * 0.20);

    // Dense interior spruce core wedge under each bough tier (guarantees solid mipmap coverage!)
    ctx.fillStyle = boughCols[0];
    ctx.beginPath();
    ctx.ellipse(cx, yBase + 8 + f * 6, halfSpan * 0.72, 10 + f * 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clumped bough pads across the tier width
    const boughs = 5 + Math.floor(f * 8);
    for (let b = 0; b < boughs; b++) {
      const bf = boughs > 1 ? b / (boughs - 1) - 0.5 : 0; // -0.5..+0.5
      const bx = cx + bf * halfSpan * 2.0 + (rand() - 0.5) * 7;
      const droop = Math.abs(bf) * (13 + f * 18) + rand() * 4;
      const by = yBase + droop;

      // Dark underside pine-bough shadow pad
      ctx.fillStyle = boughCols[1];
      ctx.beginPath();
      ctx.ellipse(bx + 1.5, by + 3.5, 8 + f * 5, 5.5 + f * 3.5, bf * 0.35, 0, Math.PI * 2);
      ctx.fill();

      // Rich feathery needle fan clusters
      const needles = 14 + Math.floor(f * 10);
      for (let k = 0; k < needles; k++) {
        const na = -Math.PI * 0.25 + rand() * Math.PI * 1.45;
        const len = 7.5 + rand() * (11 + f * 6.5);
        const nx0 = bx + (rand() - 0.5) * 9;
        const ny0 = by + (rand() - 0.5) * 6;
        const nx1 = nx0 + Math.cos(na) * len * (bf >= 0 ? 0.92 : -0.92);
        const ny1 = ny0 + Math.sin(na) * len * 0.65 + len * 0.18;
        const sun = clamp01(-bf * 0.52 + (1 - f) * 0.34 + 0.44 + (rand() - 0.5) * 0.28);
        const ci = Math.min(boughCols.length - 1, Math.floor(sun * boughCols.length));
        ctx.strokeStyle = boughCols[ci];
        ctx.lineWidth = 2.8 + rand() * 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(nx0, ny0);
        ctx.lineTo(nx1, ny1);
        ctx.stroke();
      }
    }

    // Painterly snow pillows capping upper faces of sub-alpine fir boughs (cool glacial shadow + luminous snow crest!)
    if (snowDusted && t < tiers - 1) {
      const snowCount = 8 + Math.floor(f * 13);
      for (let s = 0; s < snowCount; s++) {
        const sf = (rand() - 0.5) * 1.72;
        const sx = cx + sf * halfSpan;
        const sy = yBase + Math.abs(sf) * (11 + f * 14) - 3 + (rand() - 0.5) * 3.5;
        const sw = 8 + rand() * (11 + f * 6);
        const sh = 4.0 + rand() * 4.5;
        // Cool glacial underside
        ctx.fillStyle = '#a5bdd2';
        ctx.beginPath();
        ctx.ellipse(sx + 1, sy + 2.2, sw * 0.52, sh * 0.48, sf * 0.26, 0, Math.PI * 2);
        ctx.fill();
        // Luminous sunlit ivory snow crest
        ctx.fillStyle = sf < 0.12 ? '#f4f8fc' : '#dce8f2';
        ctx.beginPath();
        ctx.ellipse(sx - 0.5, sy - 0.5, sw * 0.48, sh * 0.42, sf * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Pointed spire tip
  ctx.strokeStyle = boughCols[boughCols.length - 2];
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(cx, top + 20);
  ctx.lineTo(cx, top + 2);
  ctx.stroke();

  bakeCanopyRadialAO(
    ctx,
    ox,
    oy,
    size,
    cx,
    oy + size * 0.54,
    size * 0.44,
    snowDusted ? 0.30 : 0.42,
    snowDusted ? 0.16 : 0.22,
  );
}

function paintOakTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  const rand = mulberry32(4109);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Gnarled oak trunk with exposed flared roots & forked primary limbs
  ctx.strokeStyle = '#2d1e14';
  ctx.lineCap = 'round';
  ctx.lineWidth = 19;
  ctx.beginPath();
  ctx.moveTo(cx - 2, bot);
  ctx.quadraticCurveTo(cx - 6, bot - 42, cx + 2, bot - 92);
  ctx.stroke();

  // Root buttresses
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(cx - 4, bot - 16);
  ctx.quadraticCurveTo(cx - 18, bot - 5, cx - 24, bot + 1);
  ctx.moveTo(cx + 3, bot - 14);
  ctx.quadraticCurveTo(cx + 16, bot - 4, cx + 22, bot + 1);
  ctx.stroke();

  // Warm sunlit NW bark ridge highlight
  ctx.strokeStyle = '#624833';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(cx - 6, bot - 4);
  ctx.quadraticCurveTo(cx - 9, bot - 42, cx - 2, bot - 88);
  ctx.stroke();

  const limbs: readonly [number, number, number, number, number][] = [
    [cx - 2, bot - 70, cx - 54, bot - 134, 9.0],
    [cx + 3, bot - 76, cx + 58, bot - 126, 8.5],
    [cx, bot - 86, cx - 20, bot - 168, 7.5],
    [cx + 2, bot - 84, cx + 30, bot - 162, 7.0],
  ];
  for (const [x0, y0, x1, y1, w] of limbs) {
    ctx.strokeStyle = '#2c1e14';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(0.5 * (x0 + x1), y0 - 24, x1, y1);
    ctx.stroke();
  }

  // Rich Reference #1/#2 volumetric oak canopy: deep cool woodland shadow -> lush emerald -> sunlit golden-olive domes
  const oakShadowPal: PuffPalette = {
    deepShadow: '#0d1e15',
    shadow: '#16301b',
    mid: '#23471f',
    sunMid: '#376125',
    sunTip: '#537b2c',
  };
  const oakCrownPal: PuffPalette = {
    deepShadow: '#102317',
    shadow: '#1b391d',
    mid: '#2d5523',
    sunMid: '#4c762a',
    sunTip: '#719534',
    rim: '#94af42',
  };

  // Back / lower shaded crown lobes first, then front sunlit volumetric domes (true painter's depth!)
  const lobes: readonly [number, number, number, number, PuffPalette, number][] = [
    [cx + 4, bot - 96, 52, 28, oakShadowPal, 0.95],
    [cx + 52, bot - 118, 44, 34, oakShadowPal, 1.0],
    [cx - 54, bot - 122, 44, 35, oakCrownPal, 1.0],
    [cx, bot - 134, 62, 46, oakCrownPal, 1.25],
    [cx + 34, bot - 162, 44, 34, oakCrownPal, 1.05],
    [cx - 32, bot - 168, 46, 36, oakCrownPal, 1.15],
    [cx - 4, bot - 194, 44, 32, oakCrownPal, 1.10],
  ];
  for (const [lx, ly, rx, ry, pal, dens] of lobes) {
    paintVolumetricPuff(ctx, lx, ly, rx, ry, pal, rand, 8.6, 1.32, dens);
  }

  bakeCanopyRadialAO(ctx, ox, oy, size, cx, bot - 142, size * 0.42, 0.42, 0.25);
}

function paintBirchBeechTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  const rand = mulberry32(7731);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Twin graceful pale silver-birch trunks with dark horizontal lenticel dashes
  const stems: readonly [number, number, number][] = [
    [cx - 10, cx - 22, 10.0],
    [cx + 12, cx + 26, 8.5],
  ];
  for (const [bx, tx, w] of stems) {
    const tGrad = ctx.createLinearGradient(bx - w, 0, bx + w, 0);
    tGrad.addColorStop(0, '#e3ddd0');
    tGrad.addColorStop(0.55, '#c7bfb0');
    tGrad.addColorStop(1, '#7a7266');
    ctx.strokeStyle = tGrad;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, bot);
    ctx.quadraticCurveTo(0.5 * (bx + tx), bot - 85, tx, bot - 180);
    ctx.stroke();

    ctx.strokeStyle = '#332d26';
    ctx.lineWidth = 1.9;
    for (let d = 0; d < 15; d++) {
      const t = 0.07 + (d / 15) * 0.68;
      const dx = bx + (tx - bx) * t;
      const dy = bot - t * 172;
      ctx.beginPath();
      ctx.moveTo(dx - w * 0.42, dy);
      ctx.lineTo(dx + w * 0.36, dy + 1);
      ctx.stroke();
    }
  }

  // Luminous golden-chartreuse & fresh spring beech/birch volumetric puffs
  const birchShadowPal: PuffPalette = {
    deepShadow: '#132819',
    shadow: '#203f20',
    mid: '#345c27',
    sunMid: '#517a30',
    sunTip: '#75993b',
  };
  const birchSunPal: PuffPalette = {
    deepShadow: '#18301d',
    shadow: '#284b23',
    mid: '#426d2b',
    sunMid: '#688e35',
    sunTip: '#94ae42',
    rim: '#bcc556',
  };

  const clouds: readonly [number, number, number, number, PuffPalette, number][] = [
    [cx - 2, bot - 108, 46, 28, birchShadowPal, 0.9],
    [cx + 36, bot - 130, 38, 34, birchShadowPal, 1.0],
    [cx - 34, bot - 138, 40, 36, birchSunPal, 1.05],
    [cx + 24, bot - 174, 38, 34, birchSunPal, 1.05],
    [cx - 16, bot - 180, 42, 36, birchSunPal, 1.15],
    [cx + 2, bot - 208, 36, 26, birchSunPal, 1.0],
  ];
  for (const [lx, ly, rx, ry, pal, dens] of clouds) {
    paintVolumetricPuff(ctx, lx, ly, rx, ry, pal, rand, 7.2, 1.48, dens);
  }

  bakeCanopyRadialAO(ctx, ox, oy, size, cx, bot - 152, size * 0.40, 0.36, 0.26);
}

function paintMedCypressOliveTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  const rand = mulberry32(9917);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Left: Tall sculpted Tuscan cypress flame-spire with volumetric layered foliage tufts
  const cpx = cx - 34;
  ctx.strokeStyle = '#3c2b1e';
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cpx, bot);
  ctx.lineTo(cpx, bot - 58);
  ctx.stroke();

  const cypPal: PuffPalette = {
    deepShadow: '#0b1b18',
    shadow: '#132d22',
    mid: '#20442a',
    sunMid: '#345e34',
    sunTip: '#537b41',
    rim: '#71934f',
  };
  for (let y = 0; y < 11; y++) {
    const t = y / 10;
    const py = bot - 42 - t * 168;
    const rad = Math.sin(Math.pow(t, 0.72) * Math.PI) * 23 + (1 - t) * 7.5;
    paintVolumetricPuff(ctx, cpx, py, rad, 13.5, cypPal, rand, 6.0, 1.78, 0.75);
  }

  // Right: Gnarled Mediterranean Stone Pine & Silvery-Sage Olive umbrella canopy
  const opx = cx + 28;
  ctx.strokeStyle = '#4e3e31';
  ctx.lineWidth = 10.5;
  ctx.beginPath();
  ctx.moveTo(opx - 4, bot);
  ctx.quadraticCurveTo(opx + 8, bot - 46, opx + 2, bot - 102);
  ctx.stroke();

  ctx.strokeStyle = '#705e4d';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(opx - 7, bot - 4);
  ctx.quadraticCurveTo(opx + 4, bot - 46, opx - 1, bot - 98);
  ctx.stroke();

  ctx.strokeStyle = '#4a3b2e';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(opx + 2, bot - 86);
  ctx.lineTo(opx - 24, bot - 122);
  ctx.moveTo(opx + 2, bot - 90);
  ctx.lineTo(opx + 30, bot - 120);
  ctx.stroke();

  const olivePal: PuffPalette = {
    deepShadow: '#17281e',
    shadow: '#273e29',
    mid: '#3f5b37',
    sunMid: '#617a48',
    sunTip: '#899b60',
    rim: '#adb67b',
  };
  paintVolumetricPuff(ctx, opx - 18, bot - 120, 32, 20, olivePal, rand, 7.2, 1.32, 0.95);
  paintVolumetricPuff(ctx, opx + 28, bot - 122, 34, 20, olivePal, rand, 7.2, 1.32, 0.95);
  paintVolumetricPuff(ctx, opx + 2, bot - 140, 52, 26, olivePal, rand, 7.6, 1.30, 1.2);

  bakeCanopyRadialAO(ctx, ox, oy, size, cx, bot - 126, size * 0.44, 0.36, 0.22);
}

function paintGrassTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number,
  variant: 'meadow' | 'steppe' | 'marsh',
  seed: number,
): void {
  const rand = mulberry32(seed);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Ground-harmonized sunlit grass palettes (lush velvety clumps with rich base AO -> sunlit tips)
  const palMap: Record<'meadow' | 'steppe' | 'marsh', PuffPalette> = {
    meadow: {
      deepShadow: '#2a421c',
      shadow: '#3b5a25',
      mid: '#52782f',
      sunMid: '#70943d',
      sunTip: '#92b04d',
      rim: '#b0c460',
    },
    steppe: {
      deepShadow: '#584d23',
      shadow: '#756730',
      mid: '#96853e',
      sunMid: '#b9a650',
      sunTip: '#d6c569',
      rim: '#eae08d',
    },
    marsh: {
      deepShadow: '#233827',
      shadow: '#324d34',
      mid: '#46643f',
      sunMid: '#5e7649',
      sunTip: '#7a7554',
      rim: '#946e82',
    },
  };
  const pal = palMap[variant];
  const bladeCols = [pal.shadow, pal.mid, pal.sunMid, pal.sunTip, pal.rim ?? pal.sunTip];

  // Lush volumetric tussock core across lower/mid-crown (zero thin X-slits from high angles!)
  paintVolumetricPuff(ctx, cx, bot - size * 0.32, size * 0.30, size * 0.20, pal, rand, 10.5, 1.72, 1.0);
  paintVolumetricPuff(ctx, cx, bot - size * 0.48, size * 0.24, size * 0.17, pal, rand, 8.8, 1.92, 0.85);

  const bladeCount = variant === 'meadow' ? 76 : variant === 'steppe' ? 72 : 64;
  for (let i = 0; i < bladeCount; i++) {
    const spread = (rand() - 0.5) * (size * 0.70);
    const bx = cx + spread;
    const h = (variant === 'marsh' ? 0.74 : variant === 'steppe' ? 0.70 : 0.64) * size * (0.54 + rand() * 0.54);
    const lean = spread * 0.46 + (rand() - 0.5) * (variant === 'steppe' ? 62 : 42);
    const w = variant === 'marsh' ? 5.4 : 6.4;

    // Gradient per grass blade: grounded shadow root -> sunlit warm tip!
    const bGrad = ctx.createLinearGradient(bx, bot, bx + lean, bot - h);
    bGrad.addColorStop(0, pal.deepShadow);
    bGrad.addColorStop(0.45, bladeCols[Math.min(2, Math.floor(rand() * 3))]);
    bGrad.addColorStop(1, bladeCols[2 + Math.floor(rand() * (bladeCols.length - 2))]);
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, bot);
    ctx.quadraticCurveTo(bx + lean * 0.45 - w * 0.24, bot - h * 0.55, bx + lean, bot - h);
    ctx.quadraticCurveTo(bx + lean * 0.45 + w * 0.26, bot - h * 0.52, bx + w * 0.5, bot);
    ctx.closePath();
    ctx.fill();

    // Sunlit plume seed heads / cattails / highland heather tips / meadow wildflowers
    if (variant === 'marsh' && i % 5 === 0) {
      ctx.fillStyle = i % 10 === 0 ? '#684732' : '#966c84';
      ctx.beginPath();
      ctx.ellipse(bx + lean * 0.90, bot - h * 0.88, 4.6, 10.8, lean * 0.008, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 'steppe' && i % 3 === 0) {
      ctx.fillStyle = '#ece094';
      ctx.beginPath();
      ctx.ellipse(bx + lean * 0.94, bot - h * 0.93, 4.0, 10.2, lean * 0.012, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 'meadow' && i % 9 === 0) {
      ctx.fillStyle = i % 18 === 0 ? '#e8e4a8' : '#b7cf68';
      ctx.beginPath();
      ctx.ellipse(bx + lean * 0.92, bot - h * 0.91, 3.2, 5.2, lean * 0.01, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Post-processes the baked 1024x512 foliage atlas to:
 *  1. Preserve crisp mipmap alpha-coverage (firms interior canopy alpha so trees stay plush at mid-zoom)
 *  2. Bleed opaque leaf/bark RGB colors 3 pixels outward into fully transparent pixels (a=0)
 *     so WebGL bilinear & mipmap filtering NEVER produces dark black halos around foliage edges!
 */
function finalizeFoliageAtlasAlphaAndBleed(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
): void {
  const imgData = ctx.getImageData(0, 0, W, H);
  const d = imgData.data;
  const total = W * H;

  // Step 1: Alpha-coverage preservation (smooth S-curve boosting solid interior alpha while keeping soft outer feather)
  for (let i = 0; i < total; i++) {
    const aOff = i * 4 + 3;
    const a = d[aOff];
    if (a === 0 || a === 255) continue;
    const af = a / 255;
    // Gently firm alpha > 0.38 so mipmap averaging retains lush canopy density
    const boosted = af < 0.22 ? af * 0.95 : Math.min(1.0, af + (1.0 - af) * Math.min(0.55, (af - 0.22) * 0.92));
    d[aOff] = Math.round(boosted * 255);
  }

  // Step 2: 3-pass RGB color bleed into transparent pixels (strictly within each 256x256 tile so tiles never bleed across borders!)
  const tile = 256;
  const filled = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (d[i * 4 + 3] >= 16) filled[i] = 1;
  }

  const nextFilled = new Uint8Array(total);
  for (let pass = 0; pass < 3; pass++) {
    nextFilled.set(filled);
    for (let y = 0; y < H; y++) {
      const tileY0 = (y & ~255);
      const tileY1 = tileY0 + tile - 1;
      const ym = y > tileY0 ? y - 1 : y;
      const yp = y < tileY1 ? y + 1 : y;
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const idx = row + x;
        if (filled[idx]) continue;
        const tileX0 = (x & ~255);
        const tileX1 = tileX0 + tile - 1;
        const xm = x > tileX0 ? x - 1 : x;
        const xp = x < tileX1 ? x + 1 : x;

        let sr = 0, sg = 0, sb = 0, cnt = 0;
        const n0 = ym * W + x;
        if (filled[n0]) { sr += d[n0 * 4]; sg += d[n0 * 4 + 1]; sb += d[n0 * 4 + 2]; cnt++; }
        const n1 = yp * W + x;
        if (filled[n1]) { sr += d[n1 * 4]; sg += d[n1 * 4 + 1]; sb += d[n1 * 4 + 2]; cnt++; }
        const n2 = row + xm;
        if (filled[n2]) { sr += d[n2 * 4]; sg += d[n2 * 4 + 1]; sb += d[n2 * 4 + 2]; cnt++; }
        const n3 = row + xp;
        if (filled[n3]) { sr += d[n3 * 4]; sg += d[n3 * 4 + 1]; sb += d[n3 * 4 + 2]; cnt++; }

        if (cnt > 0) {
          const p = idx * 4;
          d[p] = Math.round(sr / cnt);
          d[p + 1] = Math.round(sg / cnt);
          d[p + 2] = Math.round(sb / cnt);
          // Alpha stays strictly 0 (or original < 16) — ONLY RGB is dilated to prevent black mip fringes!
          nextFilled[idx] = 1;
        }
      }
    }
    filled.set(nextFilled);
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Bakes the 1024x512 4x2 realistic botanical foliage & multi-climate grass alpha-card atlas.
 */
export function buildFoliageAtlasCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const W = 1024;
  const H = 512;
  const tile = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, W, H);

  // Row 0: 4 Distinct European Climate Trees
  paintConiferTile(ctx, 0 * tile, 0, tile, false, 1337);       // 0: Alpine Spruce / Boreal Pine
  paintOakTile(ctx, 1 * tile, 0, tile);                        // 1: Ancient Temperate Oak
  paintBirchBeechTile(ctx, 2 * tile, 0, tile);                 // 2: Silver Birch & Northern Beech
  paintMedCypressOliveTile(ctx, 3 * tile, 0, tile);            // 3: Mediterranean Cypress & Olive

  // Row 1: Snow Fir + 3 Distinct Climate Grass & Marsh Clumps
  paintConiferTile(ctx, 0 * tile, tile, tile, true, 5501);     // 4: Snow-Dusted Sub-Alpine Fir
  paintGrassTile(ctx, 1 * tile, tile, tile, 'meadow', 6103);   // 5: Temperate Meadow Tall Grass
  paintGrassTile(ctx, 2 * tile, tile, tile, 'steppe', 7207);   // 6: Golden Pontic/Iberian Steppe Grass
  paintGrassTile(ctx, 3 * tile, tile, tile, 'marsh', 8311);    // 7: Marsh Reeds & Highland Heather

  finalizeFoliageAtlasAlphaAndBleed(ctx, W, H);

  return cv;
}

/**
 * Builds a 3-element staggered crossed-card botanical grove mesh with Spherical Normal Transfer:
 *  - Soft radial woodland ground shadow quad (uv = -1, -1)
 *  - 3 staggered mini-trees per instance, each built from:
 *      * 3 star-crossed vertical planes (0°, 60°, 120°)
 *      * 1 gently domed canopy cap card (keeps silhouettes lush & volumetric even from high overhead!)
 *  - Only 26 triangles per 3-tree grove (3x faster than 81-tri low-poly cones!)
 *  - Spherical normals baked per vertex relative to each tree's volumetric canopy center
 *    so crossed planes shade like rounded painterly 3D foliage puffs with zero flat card seams.
 */
export function buildCrossedCardFoliageMesh(): UnitMeshData {
  const out: number[] = [];

  const pushVert = (
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number,
  ): void => {
    const l = Math.hypot(nx, ny, nz) || 1;
    out.push(x, y, z, nx / l, ny / l, nz / l, u, v);
  };

  // 1. Ground shadow skirt quad (u < 0 signals ground shadow in FOREST_FS; skipped for grass tufts in FOREST_VS)
  const sr = 1.18;
  pushVert(-sr, -sr, 0.02, 0, 0, 1, -1, -1);
  pushVert( sr, -sr, 0.02, 0, 0, 1, -1, -1);
  pushVert( sr,  sr, 0.02, 0, 0, 1, -1, -1);
  pushVert(-sr, -sr, 0.02, 0, 0, 1, -1, -1);
  pushVert( sr,  sr, 0.02, 0, 0, 1, -1, -1);
  pushVert(-sr,  sr, 0.02, 0, 0, 1, -1, -1);

  // 2. 3 staggered asymmetric trees/tufts forming a cohesive miniature copse
  const subItems: readonly [number, number, number, number][] = [
    [ 0.00,  0.00, 1.08, 0.00],
    [ 0.50, -0.26, 0.88, 0.72],
    [-0.46,  0.32, 0.94, 1.48],
  ];

  const addQuad = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
    dx: number, dy: number, dz: number, du: number, dv: number,
    ox: number, oy: number, canopyCenterZ: number, skyBias: number,
  ): void => {
    // Spherical normal transfer radiating cleanly from each sub-tree's canopy center (ox, oy, canopyCenterZ)
    const nrm = (x: number, y: number, z: number): [number, number, number] => [
      (x - ox) * 1.18,
      (y - oy) * 1.18,
      (z - canopyCenterZ) * 0.95 + skyBias,
    ];
    const na = nrm(ax, ay, az);
    const nb = nrm(bx, by, bz);
    const nc = nrm(cx, cy, cz);
    const nd = nrm(dx, dy, dz);
    pushVert(ax, ay, az, na[0], na[1], na[2], au, av);
    pushVert(bx, by, bz, nb[0], nb[1], nb[2], bu, bv);
    pushVert(cx, cy, cz, nc[0], nc[1], nc[2], cu, cv);
    pushVert(ax, ay, az, na[0], na[1], na[2], au, av);
    pushVert(cx, cy, cz, nc[0], nc[1], nc[2], cu, cv);
    pushVert(dx, dy, dz, nd[0], nd[1], nd[2], du, dv);
  };

  for (let i = 0; i < subItems.length; i++) {
    const [ox, oy, sc, rot0] = subItems[i];
    const halfW = 0.64 * sc;
    const h = 1.06 * sc;
    const canopyCenterZ = h * 0.44;

    // 3 star-crossed vertical planes at 0°, 60°, 120° (zero thin gaps from any orbit azimuth!)
    for (let p = 0; p < 3; p++) {
      const a = rot0 + (p * Math.PI) / 3;
      const ca = Math.cos(a) * halfW;
      const sa = Math.sin(a) * halfW;
      addQuad(
        ox - ca, oy - sa, 0.0, 0.02, 0.98,
        ox + ca, oy + sa, 0.0, 0.98, 0.98,
        ox + ca, oy + sa, h,   0.98, 0.02,
        ox - ca, oy - sa, h,   0.02, 0.02,
        ox, oy, canopyCenterZ, 0.42,
      );
    }

    // Gentle domed canopy fill card across upper crown (keeps top-down overhead views lush & rounded!)
    const ca = Math.cos(rot0 + 0.45);
    const sa = Math.sin(rot0 + 0.45);
    const px = -sa;
    const py = ca;
    const cw = halfW * 0.80;
    const zMid = h * 0.60;
    const zTilt = h * 0.20;
    addQuad(
      ox - ca * cw - px * cw, oy - sa * cw - py * cw, zMid - zTilt, 0.12, 0.68,
      ox + ca * cw - px * cw, oy + sa * cw - py * cw, zMid - zTilt, 0.88, 0.68,
      ox + ca * cw + px * cw, oy + sa * cw + py * cw, zMid + zTilt, 0.88, 0.08,
      ox - ca * cw + px * cw, oy - sa * cw + py * cw, zMid + zTilt, 0.12, 0.08,
      ox, oy, canopyCenterZ * 0.85, 0.58,
    );
  }

  return {
    data: new Float32Array(out),
    vertCount: out.length / FOLIAGE_CARD_FLOATS,
  };
}

/**
 * Split high-performance foliage meshes sharing the same instance buffer:
 *  - shadow: 1 ground AO quad (6 verts — 13x fewer vertex invocations than combined mesh!)
 *  - canopy: 3 staggered sub-trees with 2 crossed planes each + 1 central crown dome (42 verts — ~2x faster & less overdraw!)
 */
export function buildSplitFoliageMeshes(): { shadow: UnitMeshData; canopy: UnitMeshData } {
  const shadowOut: number[] = [];
  const canopyOut: number[] = [];

  const pushTo = (
    arr: number[],
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number,
  ): void => {
    const l = Math.hypot(nx, ny, nz) || 1;
    arr.push(x, y, z, nx / l, ny / l, nz / l, u, v);
  };

  // Shadow skirt quad (u < 0 signals ground shadow in FOREST_FS)
  const sr = 1.18;
  pushTo(shadowOut, -sr, -sr, 0.02, 0, 0, 1, -1, -1);
  pushTo(shadowOut,  sr, -sr, 0.02, 0, 0, 1, -1, -1);
  pushTo(shadowOut,  sr,  sr, 0.02, 0, 0, 1, -1, -1);
  pushTo(shadowOut, -sr, -sr, 0.02, 0, 0, 1, -1, -1);
  pushTo(shadowOut,  sr,  sr, 0.02, 0, 0, 1, -1, -1);
  pushTo(shadowOut, -sr,  sr, 0.02, 0, 0, 1, -1, -1);

  const subItems: readonly [number, number, number, number][] = [
    [ 0.00,  0.00, 1.08, 0.00],
    [ 0.50, -0.26, 0.88, 0.72],
    [-0.46,  0.32, 0.94, 1.48],
  ];

  const addQuad = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
    dx: number, dy: number, dz: number, du: number, dv: number,
    ox: number, oy: number, canopyCenterZ: number, skyBias: number,
  ): void => {
    const nrm = (x: number, y: number, z: number): [number, number, number] => [
      (x - ox) * 1.18,
      (y - oy) * 1.18,
      (z - canopyCenterZ) * 0.95 + skyBias,
    ];
    const na = nrm(ax, ay, az);
    const nb = nrm(bx, by, bz);
    const nc = nrm(cx, cy, cz);
    const nd = nrm(dx, dy, dz);
    pushTo(canopyOut, ax, ay, az, na[0], na[1], na[2], au, av);
    pushTo(canopyOut, bx, by, bz, nb[0], nb[1], nb[2], bu, bv);
    pushTo(canopyOut, cx, cy, cz, nc[0], nc[1], nc[2], cu, cv);
    pushTo(canopyOut, ax, ay, az, na[0], na[1], na[2], au, av);
    pushTo(canopyOut, cx, cy, cz, nc[0], nc[1], nc[2], cu, cv);
    pushTo(canopyOut, dx, dy, dz, nd[0], nd[1], nd[2], du, dv);
  };

  for (let i = 0; i < subItems.length; i++) {
    const [ox, oy, sc, rot0] = subItems[i];
    const halfW = 0.68 * sc;
    const h = 1.06 * sc;
    const canopyCenterZ = h * 0.44;

    // 2 orthogonal crossed vertical planes per sub-tree (rotated per sub-tree -> rich 360° volume at half the overdraw!)
    for (let p = 0; p < 2; p++) {
      const a = rot0 + (p * Math.PI) / 2;
      const ca = Math.cos(a) * halfW;
      const sa = Math.sin(a) * halfW;
      addQuad(
        ox - ca, oy - sa, 0.0, 0.02, 0.98,
        ox + ca, oy + sa, 0.0, 0.98, 0.98,
        ox + ca, oy + sa, h,   0.98, 0.02,
        ox - ca, oy - sa, h,   0.02, 0.02,
        ox, oy, canopyCenterZ, 0.44,
      );
    }

    // 1 domed crown fill card on central tree keeps top-down overhead views lush & rounded
    if (i === 0) {
      const ca = Math.cos(rot0 + 0.45);
      const sa = Math.sin(rot0 + 0.45);
      const px = -sa;
      const py = ca;
      const cw = halfW * 1.02;
      const zMid = h * 0.58;
      const zTilt = h * 0.16;
      addQuad(
        ox - ca * cw - px * cw, oy - sa * cw - py * cw, zMid - zTilt, 0.12, 0.68,
        ox + ca * cw - px * cw, oy + sa * cw - py * cw, zMid - zTilt, 0.88, 0.68,
        ox + ca * cw + px * cw, oy + sa * cw + py * cw, zMid + zTilt, 0.88, 0.08,
        ox - ca * cw + px * cw, oy - sa * cw + py * cw, zMid + zTilt, 0.12, 0.08,
        ox, oy, canopyCenterZ * 0.85, 0.60,
      );
    }
  }

  return {
    shadow: { data: new Float32Array(shadowOut), vertCount: shadowOut.length / FOLIAGE_CARD_FLOATS },
    canopy: { data: new Float32Array(canopyOut), vertCount: canopyOut.length / FOLIAGE_CARD_FLOATS },
  };
}

/**
 * Lean mid-zoom impostor canopy mesh (2 orthogonal slightly-tilted crossed quads = 12 verts, 4 tris).
 * Cuts vertex invocations & overdraw by 71.4% vs the 42-vert copse mesh while staying lush from BOTH
 * straight top-down (flat mid-zoom) AND tilted camera angles via symmetric 32° cross-tilt + 1.38× width.
 * Spherical normals match `buildSplitFoliageMeshes()` seamlessly so lighting transitions cleanly at 16.5×.
 */
export function buildMidForestCanopyMesh(): UnitMeshData {
  const out: number[] = [];

  const pushTo = (
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number,
  ): void => {
    const l = Math.hypot(nx, ny, nz) || 1;
    out.push(x, y, z, nx / l, ny / l, nz / l, u, v);
  };

  const halfW = 0.68 * 1.38;
  const h = 1.08;
  const tilt = 0.56; // ~32°: lush '+' silhouette top-down (sin=0.53) & tall volumetric profile tilted (cos=0.85)
  const topZ = h * Math.cos(tilt);
  const tiltHalf = h * Math.sin(tilt) * 0.5;
  const canopyCenterZ = topZ * 0.46;
  const skyBias = 0.52;

  const nrm = (x: number, y: number, z: number): [number, number, number] => [
    x * 1.12,
    y * 1.12,
    (z - canopyCenterZ) * 0.92 + skyBias,
  ];

  for (let p = 0; p < 2; p++) {
    const a = 0.38 + p * (Math.PI * 0.5);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const py = ca;

    // Bottom edge anchored at z = 0, shifted -tiltHalf along perp; top edge shifted +tiltHalf so quads cross cleanly at center
    const ax = -ca * halfW - px * tiltHalf;
    const ay = -sa * halfW - py * tiltHalf;
    const bx =  ca * halfW - px * tiltHalf;
    const by =  sa * halfW - py * tiltHalf;
    const cx =  ca * halfW + px * tiltHalf;
    const cy =  sa * halfW + py * tiltHalf;
    const dx = -ca * halfW + px * tiltHalf;
    const dy = -sa * halfW + py * tiltHalf;

    const na = nrm(ax, ay, 0.0);
    const nb = nrm(bx, by, 0.0);
    const nc = nrm(cx, cy, topZ);
    const nd = nrm(dx, dy, topZ);

    pushTo(ax, ay, 0.0,  na[0], na[1], na[2], 0.02, 0.98);
    pushTo(bx, by, 0.0,  nb[0], nb[1], nb[2], 0.98, 0.98);
    pushTo(cx, cy, topZ, nc[0], nc[1], nc[2], 0.98, 0.02);
    pushTo(ax, ay, 0.0,  na[0], na[1], na[2], 0.02, 0.98);
    pushTo(cx, cy, topZ, nc[0], nc[1], nc[2], 0.98, 0.02);
    pushTo(dx, dy, topZ, nd[0], nd[1], nd[2], 0.02, 0.02);
  }

  return {
    data: new Float32Array(out),
    vertCount: out.length / FOLIAGE_CARD_FLOATS,
  };
}
