/**
 * Total War: Warhammer III Style Botanical Crossed-Card Foliage & Multi-Climate Grass System.
 *
 * Bakes a 1024x512 (4x2 grid of 256x256 sprites) painterly-realistic alpha-card texture atlas
 * once on startup (< 12 ms) with crisp feathery silhouettes, bark crevices, branch forks,
 * inner-canopy shadow depth, and spherical-normal-transferred crossed-card geometry:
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

function paintLeafCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  colors: readonly string[],
  rand: () => number,
  leafSize = 7.5,
  elong = 1.45,
): void {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.58);
    const x = cx + Math.cos(a) * rx * r;
    const y = cy + Math.sin(a) * ry * r;
    const tilt = rand() * Math.PI;
    const w = leafSize * (0.65 + rand() * 0.72);
    const h = w * elong;
    // Darker inner core, lighter sunlit upper-left outer leaves (painterly TW:WH3 depth)
    const sunBias = ((cx - x) / Math.max(1, rx)) * 0.35 + ((cy - y) / Math.max(1, ry)) * 0.45 + 0.45;
    const cIdx = Math.max(
      0,
      Math.min(colors.length - 1, Math.floor((sunBias + (rand() - 0.5) * 0.42) * colors.length)),
    );
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.fillStyle = colors[cIdx];
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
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
  const top = oy + size * 0.08;

  // Craggy tapering conifer bark trunk
  const grad = ctx.createLinearGradient(cx - 8, 0, cx + 8, 0);
  grad.addColorStop(0, '#4a3525');
  grad.addColorStop(0.55, '#332216');
  grad.addColorStop(1, '#1d130b');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 10, bot);
  ctx.lineTo(cx - 3.5, top + 34);
  ctx.lineTo(cx + 3.5, top + 34);
  ctx.lineTo(cx + 10, bot);
  ctx.closePath();
  ctx.fill();

  const boughCols = snowDusted
    ? ['#101f22', '#19312e', '#264638', '#3c6047', '#5a7d58']
    : ['#0e1e19', '#162d20', '#234527', '#38602e', '#577c39'];

  // 9 descending irregular drooping pine bough tiers with feathery individual needle strokes
  const tiers = 9;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1); // 0 = top spire, 1 = lowest wide skirt
    const yBase = top + 16 + f * (bot - top - 44);
    const halfSpan = 14 + Math.pow(f, 0.85) * (size * 0.37) * (0.88 + rand() * 0.24);
    const branches = 5 + Math.floor(f * 10);

    for (let b = 0; b < branches; b++) {
      const bf = branches > 1 ? b / (branches - 1) - 0.5 : 0; // -0.5..+0.5 across bough
      const bx = cx + bf * halfSpan * 2.0 + (rand() - 0.5) * 8;
      const droop = Math.abs(bf) * (14 + f * 20) + rand() * 5;
      const by = yBase + droop;

      // Sub-branch needle fan strokes
      const needles = 14 + Math.floor(f * 10);
      for (let k = 0; k < needles; k++) {
        const na = -Math.PI * 0.15 + rand() * Math.PI * 1.3;
        const len = 8 + rand() * (11 + f * 7);
        const nx0 = bx + (rand() - 0.5) * 10;
        const ny0 = by + (rand() - 0.5) * 7;
        const nx1 = nx0 + Math.cos(na) * len * (bf >= 0 ? 0.9 : -0.9);
        const ny1 = ny0 + Math.abs(Math.sin(na)) * len * 0.72;
        const sun = (-bf * 0.45 + (1 - f) * 0.35 + 0.45 + (rand() - 0.5) * 0.35);
        const ci = Math.max(0, Math.min(boughCols.length - 1, Math.floor(sun * boughCols.length)));
        ctx.strokeStyle = boughCols[ci];
        ctx.lineWidth = 2.6 + rand() * 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(nx0, ny0);
        ctx.lineTo(nx1, ny1);
        ctx.stroke();
      }
    }

    // Snow-dusted shelves capping upper face of each sub-alpine bough tier
    if (snowDusted && t < tiers - 1) {
      const snowCount = 7 + Math.floor(f * 12);
      for (let s = 0; s < snowCount; s++) {
        const sf = (rand() - 0.5) * 1.75;
        const sx = cx + sf * halfSpan;
        const sy = yBase + Math.abs(sf) * (11 + f * 15) - 3 + (rand() - 0.5) * 4;
        const sw = 7 + rand() * (11 + f * 6);
        const sh = 3.5 + rand() * 4.5;
        ctx.fillStyle = rand() < 0.55 ? '#edf3f8' : '#c8d7e4';
        ctx.beginPath();
        ctx.ellipse(sx, sy, sw * 0.5, sh * 0.5, sf * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function paintOakTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  const rand = mulberry32(4109);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Gnarled oak trunk with exposed flared roots & forked primary limbs
  ctx.strokeStyle = '#332318';
  ctx.lineCap = 'round';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(cx, bot);
  ctx.quadraticCurveTo(cx - 5, bot - 42, cx + 2, bot - 92);
  ctx.stroke();

  // Lighter bark highlight on NW side
  ctx.strokeStyle = '#563e2c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 5, bot - 4);
  ctx.quadraticCurveTo(cx - 8, bot - 42, cx - 2, bot - 88);
  ctx.stroke();

  const limbs: readonly [number, number, number, number, number][] = [
    [cx - 2, bot - 72, cx - 52, bot - 134, 8.5],
    [cx + 3, bot - 78, cx + 56, bot - 128, 8.0],
    [cx, bot - 88, cx - 18, bot - 164, 7.0],
    [cx + 2, bot - 86, cx + 28, bot - 158, 6.5],
  ];
  for (const [x0, y0, x1, y1, w] of limbs) {
    ctx.strokeStyle = '#302116';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(0.5 * (x0 + x1), y0 - 24, x1, y1);
    ctx.stroke();
  }

  // Painterly warm-vs-cool oak crown (deep cool shadow core -> warm sunlit olive-gold upper canopy lobes)
  const deepOak = ['#132318', '#1d341c', '#2b4a21', '#3f6226', '#5c7c2e', '#7c933a'];
  const lobes: readonly [number, number, number, number, number][] = [
    [cx, bot - 128, 62, 46, 130],
    [cx - 52, bot - 118, 42, 34, 95],
    [cx + 50, bot - 114, 44, 34, 95],
    [cx - 30, bot - 166, 44, 34, 95],
    [cx + 28, bot - 162, 42, 32, 90],
    [cx - 4, bot - 190, 42, 30, 85],
    [cx + 4, bot - 96, 48, 24, 65],
  ];
  for (const [lx, ly, rx, ry, cnt] of lobes) {
    paintLeafCluster(ctx, lx, ly, rx, ry, cnt, deepOak, rand, 8.2, 1.38);
  }
}

function paintBirchBeechTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  const rand = mulberry32(7731);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Twin slender pale silver-birch trunks with dark horizontal bark dashes
  const stems: readonly [number, number, number][] = [
    [cx - 10, cx - 22, 9.5],
    [cx + 12, cx + 26, 8.0],
  ];
  for (const [bx, tx, w] of stems) {
    ctx.strokeStyle = '#cfc8ba';
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, bot);
    ctx.quadraticCurveTo(0.5 * (bx + tx), bot - 85, tx, bot - 178);
    ctx.stroke();

    ctx.strokeStyle = '#3b352d';
    ctx.lineWidth = 1.8;
    for (let d = 0; d < 14; d++) {
      const t = 0.08 + (d / 14) * 0.65;
      const dx = bx + (tx - bx) * t;
      const dy = bot - t * 170;
      ctx.beginPath();
      ctx.moveTo(dx - w * 0.42, dy);
      ctx.lineTo(dx + w * 0.35, dy + 1);
      ctx.stroke();
    }
  }

  // Airy painterly birch & beech leaf sprays (cool forest shadow -> warm sunlit golden-chartreuse highlights)
  const birchCols = ['#1b3120', '#2c4a26', '#44682e', '#618436', '#839d42', '#a8b050'];
  const clouds: readonly [number, number, number, number, number][] = [
    [cx - 32, bot - 134, 38, 36, 95],
    [cx + 34, bot - 126, 36, 34, 90],
    [cx - 14, bot - 176, 40, 34, 100],
    [cx + 22, bot - 172, 36, 32, 90],
    [cx, bot - 204, 34, 24, 70],
    [cx - 4, bot - 106, 44, 26, 70],
  ];
  for (const [lx, ly, rx, ry, cnt] of clouds) {
    paintLeafCluster(ctx, lx, ly, rx, ry, cnt, birchCols, rand, 6.8, 1.55);
  }
}

function paintMedCypressOliveTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  const rand = mulberry32(9917);
  const cx = ox + size * 0.5;
  const bot = oy + size * 0.94;

  // Left: Tall slender Tuscan cypress flame-spire
  const cpx = cx - 32;
  ctx.strokeStyle = '#3c2b1e';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cpx, bot);
  ctx.lineTo(cpx, bot - 60);
  ctx.stroke();

  const cypCols = ['#10211c', '#183224', '#26472c', '#3b6136', '#567a42'];
  for (let y = 0; y < 16; y++) {
    const t = y / 15; // 0 = base, 1 = pointed tip
    const py = bot - 36 - t * 176;
    const rad = Math.sin(Math.pow(t, 0.72) * Math.PI) * 24 + (1 - t) * 7;
    paintLeafCluster(ctx, cpx, py, rad, 11, 24, cypCols, rand, 6.2, 1.85);
  }

  // Right: Gnarled Mediterranean Stone Pine / Silvery Olive umbrella canopy
  const opx = cx + 28;
  ctx.strokeStyle = '#4f4033';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(opx - 4, bot);
  ctx.quadraticCurveTo(opx + 8, bot - 46, opx + 2, bot - 102);
  ctx.stroke();

  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(opx + 2, bot - 86);
  ctx.lineTo(opx - 24, bot - 122);
  ctx.moveTo(opx + 2, bot - 90);
  ctx.lineTo(opx + 30, bot - 120);
  ctx.stroke();

  const oliveCols = ['#203025', '#334a31', '#4c6740', '#6d8351', '#919e66'];
  paintLeafCluster(ctx, opx + 2, bot - 134, 52, 24, 145, oliveCols, rand, 7.2, 1.35);
  paintLeafCluster(ctx, opx - 18, bot - 118, 30, 18, 65, oliveCols, rand, 6.5, 1.35);
  paintLeafCluster(ctx, opx + 28, bot - 122, 32, 18, 65, oliveCols, rand, 6.5, 1.35);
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

  // Ground-harmonized sunlit grass palettes (bright enough to blend seamlessly into terrain, NEVER dark ink scratches!)
  const palettes = {
    meadow: ['#3e5628', '#4f6c31', '#62813c', '#779449', '#8ca456'],
    steppe: ['#746936', '#8d7f42', '#a8974f', '#bfb062', '#d2c374'],
    marsh: ['#354a34', '#465e41', '#596d49', '#6e6552', '#826370'],
  };
  const cols = palettes[variant];

  // Lush soft feathered tussock core across mid-crown so overhead angled cards read as velvety grass clumps (zero thin X-slits!)
  paintLeafCluster(ctx, cx, bot - size * 0.34, size * 0.28, size * 0.20, 75, cols, rand, 11.5, 1.85);
  paintLeafCluster(ctx, cx, bot - size * 0.50, size * 0.23, size * 0.18, 55, cols.slice(1), rand, 9.5, 2.05);

  const bladeCount = variant === 'meadow' ? 68 : variant === 'steppe' ? 64 : 56;
  for (let i = 0; i < bladeCount; i++) {
    const spread = (rand() - 0.5) * (size * 0.68);
    const bx = cx + spread;
    // Tall feathery grass arc reaching v = 0.14..0.50 so both vertical & overhead crown cards are full and airy
    const h = (variant === 'marsh' ? 0.72 : variant === 'steppe' ? 0.68 : 0.62) * size * (0.55 + rand() * 0.55);
    const lean = spread * 0.45 + (rand() - 0.5) * (variant === 'steppe' ? 62 : 40);
    const c = cols[Math.floor(rand() * cols.length)];
    const w = variant === 'marsh' ? 5.2 : 6.2;

    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, bot);
    ctx.quadraticCurveTo(bx + lean * 0.45 - w * 0.24, bot - h * 0.55, bx + lean, bot - h);
    ctx.quadraticCurveTo(bx + lean * 0.45 + w * 0.26, bot - h * 0.52, bx + w * 0.5, bot);
    ctx.closePath();
    ctx.fill();

    // Sunlit wheat-plume seed heads / highland heather tips
    if (variant === 'marsh' && i % 5 === 0) {
      ctx.fillStyle = i % 10 === 0 ? '#694a36' : '#8d687b';
      ctx.beginPath();
      ctx.ellipse(bx + lean * 0.90, bot - h * 0.88, 4.4, 10.5, lean * 0.008, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 'steppe' && i % 3 === 0) {
      ctx.fillStyle = '#ddd089';
      ctx.beginPath();
      ctx.ellipse(bx + lean * 0.94, bot - h * 0.93, 3.8, 10.0, lean * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
  }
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
  const ctx = cv.getContext('2d');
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

  return cv;
}

/**
 * Builds a 3-element staggered crossed-card botanical grove mesh with Spherical Normal Transfer:
 *  - Soft radial woodland ground shadow quad (uv = -1, -1)
 *  - 3 staggered mini-trees per instance, each built from:
 *      * 3 star-crossed vertical planes (0°, 60°, 120°)
 *      * 1 gently tilted canopy cap card (keeps silhouettes lush & volumetric even from high overhead!)
 *  - Only 26 triangles per 3-tree grove (3x faster than 81-tri low-poly cones!)
 *  - Spherical normals baked per vertex so crossed planes shade like rounded volumetric foliage.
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
    [ 0.00,  0.00, 1.06, 0.00],
    [ 0.50, -0.26, 0.88, 0.72],
    [-0.46,  0.32, 0.92, 1.48],
  ];

  const addQuad = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
    dx: number, dy: number, dz: number, du: number, dv: number,
    ox: number, oy: number,
  ): void => {
    // Spherical normal transfer relative to each tree's canopy center (ox, oy, 0.48)
    const nrm = (x: number, y: number, z: number): [number, number, number] => [
      (x - ox) * 1.15,
      (y - oy) * 1.15,
      (z - 0.36) * 0.95 + 0.42,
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
    const halfW = 0.62 * sc;
    const h = 1.05 * sc;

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
        ox, oy,
      );
    }

    // Gentle angled canopy fill card across upper crown (fills top-down view cleanly!)
    const ca = Math.cos(rot0 + 0.45);
    const sa = Math.sin(rot0 + 0.45);
    const px = -sa;
    const py = ca;
    const cw = halfW * 0.78;
    const zMid = h * 0.58;
    const zTilt = h * 0.22;
    addQuad(
      ox - ca * cw - px * cw, oy - sa * cw - py * cw, zMid - zTilt, 0.14, 0.68,
      ox + ca * cw - px * cw, oy + sa * cw - py * cw, zMid - zTilt, 0.86, 0.68,
      ox + ca * cw + px * cw, oy + sa * cw + py * cw, zMid + zTilt, 0.86, 0.08,
      ox - ca * cw + px * cw, oy - sa * cw + py * cw, zMid + zTilt, 0.14, 0.08,
      ox, oy,
    );
  }

  return {
    data: new Float32Array(out),
    vertCount: out.length / FOLIAGE_CARD_FLOATS,
  };
}
