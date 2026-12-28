/**
 * Living-World European Map Decorations & Regional Landmarks (Total War: Warhammer III Style).
 *
 * Bakes a 1024x512 (4x2 grid of 256x256 sprites) painterly alpha-card prop atlas once on startup
 * (< 8 ms) and scatters ~2,800 climate-, terrain-, and geography-accurate landmarks in 1 GPU draw call,
 * strictly respecting the Houdini SpatialOccupancyGrid, River SDF, and Chaikin Road SDF:
 *
 *   Prop 0 (0,0): European Windmill            (Low Countries, France, Castile, England, Poland)
 *   Prop 1 (1,0): Hilltop Stone Watchtower     (Pyrenees, Alps, Rhine, Scotland, Carpathians)
 *   Prop 2 (2,0): Alpine Granite Rock Outcrop  (Mountain ridges, scree slopes, rocky hills)
 *   Prop 3 (3,0): Coastal Sea-Stack & Reef     (Headlands, fjords, Basque/Breton/Scottish coasts)
 *   Prop 4 (0,1): Ruined Gothic Abbey / Arch   (Rolling countryside hills & historic valleys)
 *   Prop 5 (1,1): Golden Harvest Haystacks     (Lowland agricultural basins & pastures)
 *   Prop 6 (2,1): Timber River Watermill       (Dry riverbanks along European waterways)
 *   Prop 7 (3,1): Mediterranean Cypress Villa  (Italy, Provence, Iberia, Greece, Dalmatia)
 */

import type { UnitMeshData } from './dioramaMeshes.ts';
import type { TerrainPackData } from './pickBuffer.ts';
import type { PolylineSdfGrid, SpatialOccupancyGrid } from './proceduralWorldGraph.ts';
import { FOLIAGE_CARD_FLOATS } from './foliageAtlas.ts';

const DEG2RAD = Math.PI / 180;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintWindmill(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  // Tapered whitewashed stone/plaster mill tower
  const towerGrad = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
  towerGrad.addColorStop(0, '#cfc4ae');
  towerGrad.addColorStop(0.55, '#b0a38b');
  towerGrad.addColorStop(1, '#786d5c');
  ctx.fillStyle = towerGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 30, bot);
  ctx.lineTo(cx - 20, bot - 120);
  ctx.lineTo(cx + 20, bot - 120);
  ctx.lineTo(cx + 30, bot);
  ctx.closePath();
  ctx.fill();

  // Dark weathered wooden conical cap roof
  ctx.fillStyle = '#4e3524';
  ctx.beginPath();
  ctx.moveTo(cx - 25, bot - 118);
  ctx.lineTo(cx, bot - 154);
  ctx.lineTo(cx + 25, bot - 118);
  ctx.closePath();
  ctx.fill();

  // Arched wooden doorway & small stone windows
  ctx.fillStyle = '#332318';
  ctx.beginPath();
  ctx.arc(cx, bot - 18, 9, Math.PI, 0);
  ctx.lineTo(cx + 9, bot);
  ctx.lineTo(cx - 9, bot);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(cx - 5, bot - 72, 10, 14);

  // 4 sweeping timber & canvas lattice windmill sails
  const hubY = bot - 116;
  ctx.save();
  ctx.translate(cx, hubY);
  ctx.rotate(0.42);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI * 0.5);
    // Main wooden spar
    ctx.strokeStyle = '#3d2818';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -86);
    ctx.stroke();
    // Canvas lattice sail
    ctx.fillStyle = 'rgba(222, 211, 186, 0.88)';
    ctx.fillRect(3, -82, 16, 62);
    ctx.strokeStyle = '#5a3f28';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(3, -82, 16, 62);
    for (let r = -70; r <= -30; r += 12) {
      ctx.beginPath();
      ctx.moveTo(3, r);
      ctx.lineTo(19, r);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#2d1e12';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintWatchtower(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  // Rugged bedrock plinth
  ctx.fillStyle = '#56524b';
  ctx.beginPath();
  ctx.moveTo(cx - 64, bot);
  ctx.lineTo(cx - 46, bot - 28);
  ctx.lineTo(cx + 48, bot - 24);
  ctx.lineTo(cx + 66, bot);
  ctx.closePath();
  ctx.fill();

  // Flanking low stone curtain wall spur
  ctx.fillStyle = '#7e7669';
  ctx.fillRect(cx + 22, bot - 72, 34, 52);
  ctx.fillStyle = '#5c554b';
  ctx.fillRect(cx + 22, bot - 72, 34, 8);

  // Tall weathered medieval stone keep tower
  const grad = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
  grad.addColorStop(0, '#a69d8e');
  grad.addColorStop(0.55, '#867e71');
  grad.addColorStop(1, '#585249');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - 28, bot - 168, 56, 146);

  // Crenellated machicolation battlements
  ctx.fillStyle = '#978e7f';
  ctx.fillRect(cx - 34, bot - 178, 68, 16);
  for (let m = -32; m <= 22; m += 16) {
    ctx.fillStyle = m < 0 ? '#a9a091' : '#736b5f';
    ctx.fillRect(cx + m, bot - 190, 10, 14);
  }

  // Steep slate/terracotta turret cap & pennant
  ctx.fillStyle = '#5f3728';
  ctx.beginPath();
  ctx.moveTo(cx - 20, bot - 186);
  ctx.lineTo(cx, bot - 216);
  ctx.lineTo(cx + 20, bot - 186);
  ctx.closePath();
  ctx.fill();

  // Narrow arrow slits & dark arch gate
  ctx.fillStyle = '#25201c';
  ctx.fillRect(cx - 4, bot - 144, 7, 18);
  ctx.fillRect(cx - 4, bot - 104, 7, 18);
  ctx.beginPath();
  ctx.arc(cx, bot - 44, 10, Math.PI, 0);
  ctx.lineTo(cx + 10, bot - 22);
  ctx.lineTo(cx - 10, bot - 22);
  ctx.closePath();
  ctx.fill();
}

function paintRockOutcrop(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number, coastal: boolean): void {
  const rand = mulberry32(coastal ? 3107 : 2089);
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  const rocks: readonly [number, number, number, number][] = coastal
    ? [
        [cx - 32, bot - 8, 42, 92],
        [cx + 12, bot - 4, 48, 128],
        [cx + 46, bot - 2, 34, 62],
        [cx - 6, bot, 56, 54],
      ]
    : [
        [cx - 38, bot - 4, 48, 72],
        [cx + 4, bot - 6, 58, 104],
        [cx + 46, bot - 2, 42, 58],
        [cx - 14, bot, 52, 46],
      ];

  for (const [rx, ry, rw, rh] of rocks) {
    // Shadowed basalt/granite body
    ctx.fillStyle = coastal ? '#3b4147' : '#58544d';
    ctx.beginPath();
    ctx.moveTo(rx - rw * 0.58, ry);
    ctx.lineTo(rx - rw * 0.42, ry - rh * 0.68);
    ctx.lineTo(rx - rw * 0.08 + (rand() - 0.5) * 14, ry - rh);
    ctx.lineTo(rx + rw * 0.36, ry - rh * 0.72);
    ctx.lineTo(rx + rw * 0.56, ry);
    ctx.closePath();
    ctx.fill();

    // Sunlit NW crag facet
    ctx.fillStyle = coastal ? '#646c72' : '#857f74';
    ctx.beginPath();
    ctx.moveTo(rx - rw * 0.52, ry - rh * 0.12);
    ctx.lineTo(rx - rw * 0.40, ry - rh * 0.66);
    ctx.lineTo(rx - rw * 0.08, ry - rh * 0.96);
    ctx.lineTo(rx + rw * 0.06, ry - rh * 0.36);
    ctx.closePath();
    ctx.fill();

    // Lichen / moss or alpine frost highlight cap
    ctx.fillStyle = coastal ? 'rgba(84, 102, 74, 0.55)' : 'rgba(205, 210, 212, 0.45)';
    ctx.beginPath();
    ctx.ellipse(rx - rw * 0.14, ry - rh * 0.78, rw * 0.24, rh * 0.10, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintRuinedAbbey(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  // Weathered ruined nave walls
  ctx.fillStyle = '#8b8272';
  ctx.fillRect(cx - 56, bot - 86, 112, 86);
  // Broken jagged gable top
  ctx.beginPath();
  ctx.moveTo(cx - 56, bot - 86);
  ctx.lineTo(cx - 32, bot - 144);
  ctx.lineTo(cx - 8, bot - 118);
  ctx.lineTo(cx + 16, bot - 156);
  ctx.lineTo(cx + 38, bot - 122);
  ctx.lineTo(cx + 56, bot - 86);
  ctx.closePath();
  ctx.fill();

  // Open pointed Gothic arches cut transparently through the ruin!
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (const ax of [cx - 28, cx + 22]) {
    ctx.beginPath();
    ctx.moveTo(ax - 14, bot - 16);
    ctx.lineTo(ax - 14, bot - 72);
    ctx.quadraticCurveTo(ax - 12, bot - 102, ax, bot - 112);
    ctx.quadraticCurveTo(ax + 12, bot - 102, ax + 14, bot - 72);
    ctx.lineTo(ax + 14, bot - 16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Moss & ivy creeping up base stones
  ctx.fillStyle = '#3c522c';
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(cx - 54 + i * 7.5, bot - 10 - (i % 3) * 8, 7.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintHaystacks(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  // Low rustic fieldstone wall behind haystacks
  ctx.fillStyle = '#7b7468';
  ctx.fillRect(cx - 72, bot - 28, 144, 28);

  // 3 warm sunlit golden harvest haystacks
  const stacks: readonly [number, number, number][] = [
    [cx - 38, 36, 56],
    [cx + 6, 44, 72],
    [cx + 48, 32, 48],
  ];
  for (const [hx, hw, hh] of stacks) {
    const grad = ctx.createLinearGradient(hx - hw, 0, hx + hw, 0);
    grad.addColorStop(0, '#c8b062');
    grad.addColorStop(0.55, '#a88d42');
    grad.addColorStop(1, '#735e28');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(hx - hw * 0.85, bot);
    ctx.quadraticCurveTo(hx - hw * 0.92, bot - hh * 0.65, hx, bot - hh);
    ctx.quadraticCurveTo(hx + hw * 0.92, bot - hh * 0.65, hx + hw * 0.85, bot);
    ctx.closePath();
    ctx.fill();
  }
}

function paintWatermill(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  // Timber-framed millhouse body
  ctx.fillStyle = '#b9aa8e';
  ctx.fillRect(cx - 48, bot - 88, 76, 88);
  ctx.strokeStyle = '#4f3824';
  ctx.lineWidth = 4;
  ctx.strokeRect(cx - 48, bot - 88, 76, 88);
  ctx.beginPath();
  ctx.moveTo(cx - 48, bot - 44);
  ctx.lineTo(cx + 28, bot - 44);
  ctx.moveTo(cx - 10, bot - 88);
  ctx.lineTo(cx - 10, bot);
  ctx.stroke();

  // Steep weathered shingle roof
  ctx.fillStyle = '#5e3927';
  ctx.beginPath();
  ctx.moveTo(cx - 56, bot - 84);
  ctx.lineTo(cx - 10, bot - 134);
  ctx.lineTo(cx + 36, bot - 84);
  ctx.closePath();
  ctx.fill();

  // Spoked wooden waterwheel mounted on the river side
  const wx = cx + 44;
  const wy = bot - 38;
  ctx.strokeStyle = '#47301d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(wx, wy, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + Math.cos(ang) * 32, wy + Math.sin(ang) * 32);
    ctx.stroke();
  }
}

function paintMedVilla(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): void {
  const cx = ox + s * 0.5;
  const bot = oy + s * 0.92;

  // Warm sunlit Tuscan limestone villa + corner campanile loggia
  ctx.fillStyle = '#d4c3a3';
  ctx.fillRect(cx - 46, bot - 72, 92, 72);
  ctx.fillStyle = '#c4b18e';
  ctx.fillRect(cx + 8, bot - 122, 34, 122);

  // Warm Mediterranean terracotta tiled hip roofs
  ctx.fillStyle = '#9a462b';
  ctx.beginPath();
  ctx.moveTo(cx - 54, bot - 70);
  ctx.lineTo(cx - 6, bot - 96);
  ctx.lineTo(cx + 46, bot - 70);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 2, bot - 120);
  ctx.lineTo(cx + 25, bot - 142);
  ctx.lineTo(cx + 48, bot - 120);
  ctx.closePath();
  ctx.fill();

  // Flanking dark Tuscan cypresses framing the villa
  ctx.fillStyle = '#1f3622';
  for (const tx of [cx - 62, cx + 62]) {
    ctx.beginPath();
    ctx.ellipse(tx, bot - 58, 12, 54, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Bakes the 1024x512 4x2 painterly European map-decorations & landmarks atlas.
 */
export function buildMapPropsAtlasCanvas(): HTMLCanvasElement | null {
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
  paintWindmill(ctx, 0 * tile, 0, tile);                  // 0: European Windmill
  paintWatchtower(ctx, 1 * tile, 0, tile);                // 1: Hilltop Stone Watchtower / Keep
  paintRockOutcrop(ctx, 2 * tile, 0, tile, false);        // 2: Alpine Granite Outcrop
  paintRockOutcrop(ctx, 3 * tile, 0, tile, true);         // 3: Coastal Sea-Stack & Crag
  paintRuinedAbbey(ctx, 0 * tile, tile, tile);            // 4: Ruined Gothic Abbey
  paintHaystacks(ctx, 1 * tile, tile, tile);              // 5: Golden Harvest Haystacks
  paintWatermill(ctx, 2 * tile, tile, tile);              // 6: Timber River Watermill
  paintMedVilla(ctx, 3 * tile, tile, tile);               // 7: Mediterranean Cypress Villa

  return cv;
}

/**
 * Ultra-crisp 2-triangle upright billboard card for solid regional landmarks (Windmills, Watchtowers,
 * Alpine Boulders, Sea-Stacks, Abbeys, Haystacks, Watermills, Villas) — zero top-down X-cross distortion
 * and zero dark circular ground smudges on alpine snow!
 */
export function buildMapPropCardMesh(): UnitMeshData {
  const out: number[] = [];
  const push = (
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number,
  ) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    out.push(x, y, z, nx / l, ny / l, nz / l, u, v);
  };

  // Single camera-facing upright quad (x in [-w, +w], z in [0, h]; rotated in FOREST_VS to face camera!)
  const w = 0.82;
  const h = 1.12;
  // Slightly rounded spherical normals across left->right & base->top for volumetric NW sunlight
  push(-w, 0.0, 0.0, -0.55, 0.25, 0.78, 0.02, 0.98);
  push( w, 0.0, 0.0,  0.55, 0.25, 0.78, 0.98, 0.98);
  push( w, 0.0, h,    0.45, 0.20, 0.90, 0.98, 0.02);

  push(-w, 0.0, 0.0, -0.55, 0.25, 0.78, 0.02, 0.98);
  push( w, 0.0, h,    0.45, 0.20, 0.90, 0.98, 0.02);
  push(-w, 0.0, h,   -0.45, 0.20, 0.90, 0.02, 0.02);

  return {
    data: new Float32Array(out),
    vertCount: out.length / FOLIAGE_CARD_FLOATS,
  };
}

/**
 * Procedurally scatters ~2,600 European regional decorations (windmills, watchtowers, alpine rock
 * outcrops, coastal sea-stacks, ruined abbeys, harvest haystacks, river watermills, Mediterranean villas)
 * strictly respecting Houdini occupancy, roads, rivers, and terrain elevation/slope!
 */
export function buildMapPropInstances(
  terrain: TerrainPackData,
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
): { data: Float32Array; count: number } {
  const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = terrain;
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  const landSpan = Math.max(1, 255 - seaLevel);
  const rand = mulberry32(0x517cc91b);

  const out: number[] = [];
  const maxProps = 2800;
  const stepLat = 0.28;

  for (let baseLat = minLat + 0.25; baseLat < maxLat - 0.25; baseLat += stepLat) {
    const cosL = Math.max(0.28, Math.cos(baseLat * DEG2RAD));
    const stepLon = stepLat / cosL;
    for (let baseLon = minLon + 0.25; baseLon < maxLon - 0.25; baseLon += stepLon) {
      if (out.length >= maxProps * 7) break;
      const lon = baseLon + (rand() - 0.5) * stepLon * 0.85;
      const lat = baseLat + (rand() - 0.5) * stepLat * 0.85;
      if (lon <= minLon || lon >= maxLon || lat <= minLat || lat >= maxLat) continue;
      if (isInsideLakeFn && isInsideLakeFn(lon, lat)) continue;

      const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / lonSpan) * width)));
      const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / latSpan) * height)));
      const off = (py * width + px) * 4;
      const elev = rgba[off];
      const bio = rgba[off + 3];
      const nx = rgba[off + 1] / 127.5 - 1.0;
      const ny = -(rgba[off + 2] / 127.5 - 1.0);
      const slope = Math.hypot(nx, ny);

      const rdClear = roadSdf ? roadSdf.signedDistanceRad(lon, lat) : 1.0;
      const rvClear = riverSdf ? riverSdf.signedDistanceRad(lon, lat) : 1.0;
      // Never block any road pavement or overlap any city/building!
      if (rdClear < 0.0022) continue;
      if (occupancy && occupancy.clearanceFromUrbanRad(lon, lat) < 0.0024) continue;

      // Coastal Sea-Stack just off rocky shorelines (elev near seaLevel - 2..seaLevel)
      if (elev <= seaLevel + 1) {
        if (elev >= seaLevel - 3 && lat >= 36.0 && rand() < 0.075) {
          const latR = lat * DEG2RAD;
          const lonR = lon * DEG2RAD;
          const cLat = Math.cos(latR);
          out.push(cLat * Math.cos(lonR), cLat * Math.sin(lonR), Math.sin(latR), lon, lat, 0.82 + rand() * 0.35, 3.0);
        }
        continue;
      }

      if (rvClear < 0.00095) continue; // Keep dry out of river channels

      const landNorm = (elev - seaLevel) / landSpan;
      let propKind = -1;
      let scale = 1.0;

      if (landNorm >= 0.20 && landNorm <= 0.48 && slope >= 0.14) {
        // Rocky foothills & Pyrenees/Alpine passes -> Granite Rock Outcrops & Border Watchtowers (leave snowy peaks clean!)
        if (rand() < 0.24) {
          propKind = slope < 0.30 && landNorm < 0.40 && rand() < 0.34 ? 1.0 : 2.0;
          scale = propKind === 1.0 ? 0.96 + rand() * 0.24 : 0.86 + rand() * 0.38;
        }
      } else if (rvClear >= 0.0010 && rvClear <= 0.0036 && landNorm < 0.14 && rand() < 0.26) {
        // Riverbanks -> Timber Watermill!
        propKind = 6.0;
        scale = 0.86 + rand() * 0.24;
      } else if (landNorm < 0.16 && bio < 110 && lat < 58.0) {
        // Open agricultural lowlands -> Regional Windmills, Haystacks, Med Villas & Ruined Abbeys!
        const r = rand();
        const inMed = lat < 44.5;
        const inWindmillBelt =
          (lon >= -6.0 && lon <= 19.0 && lat >= 46.5 && lat <= 54.5) || // Low Countries, N. France, England, Poland
          (lon >= -6.5 && lon <= 0.0 && lat >= 38.0 && lat <= 42.5);     // Castile / La Mancha
        if (inMed && r < 0.12) {
          propKind = 7.0; // Mediterranean Cypress Villa
          scale = 0.90 + rand() * 0.24;
        } else if (inWindmillBelt && r < 0.16) {
          propKind = 0.0; // European Windmill
          scale = 0.95 + rand() * 0.26;
        } else if (r < 0.32) {
          propKind = 5.0; // Golden Harvest Haystacks
          scale = 0.78 + rand() * 0.32;
        } else if (r < 0.37 && landNorm > 0.04) {
          propKind = 4.0; // Ruined Gothic Abbey
          scale = 0.92 + rand() * 0.22;
        } else if (r < 0.41 && landNorm > 0.09) {
          propKind = 1.0; // Hilltop Watchtower
          scale = 0.90 + rand() * 0.22;
        }
      }

      if (propKind < 0) continue;

      const latR = lat * DEG2RAD;
      const lonR = lon * DEG2RAD;
      const cLat = Math.cos(latR);
      out.push(cLat * Math.cos(lonR), cLat * Math.sin(lonR), Math.sin(latR), lon, lat, scale, propKind);
    }
  }

  return { data: new Float32Array(out), count: out.length / 7 };
}
