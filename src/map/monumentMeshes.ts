/**
 * Sculpted Low-Poly 3D Historical Monument Meshes for Sovereign Atlas.
 *
 * Uses the EXACT same 7-float vertex layout (`pos(3), normal(3), part(1)`) and 14-float
 * instanced attribute layout (`lonLat(2), scale(3), orient(3), wallRgb(3), roofRgb(3)`)
 * as `dioramaMeshes.ts` & `CITY_VS`/`CITY_FS`, so all 5 landmark archetypes cast true Pass 0
 * directional shadows and share the architectural trim-sheet PBR shader in 5 instanced draw calls!
 *
 * All 5 archetypes stay strictly lean (< 260 tris each) and feature sleek downward stone
 * retaining plinths (`z = -0.18`, `part = 2`, above `CITY_VS`'s `-0.20` cliff-skirt trigger)
 * for grounded hillside seating with zero tall dark-grey vertical plinth blocks!
 */

import type { HistoricalMonument } from '../data/monuments.ts';
import { CITY_UNIT_FLOATS, type UnitMeshData } from './dioramaMeshes.ts';

export const MONUMENT_INST_FLOATS = 14;

class MonumentMeshBuilder {
  private readonly verts: number[] = [];

  tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    part: number,
  ): void {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    this.verts.push(
      ax, ay, az, nx, ny, nz, part,
      bx, by, bz, nx, ny, nz, part,
      cx, cy, cz, nx, ny, nz, part,
    );
  }

  quad(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    part: number,
  ): void {
    this.tri(ax, ay, az, bx, by, bz, cx, cy, cz, part);
    this.tri(ax, ay, az, cx, cy, cz, dx, dy, dz, part);
  }

  box(
    x0: number, y0: number, x1: number, y1: number,
    z0: number, z1: number,
    part: number,
    withTop = true,
  ): void {
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, part);
    this.quad(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, part);
    this.quad(x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1, part);
    this.quad(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, part);
    if (withTop) {
      this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, part);
    }
  }

  plinth(
    x0: number, y0: number, x1: number, y1: number,
    z0: number, z1: number,
    batter = 0.04,
  ): void {
    const bx0 = x0 - batter, bx1 = x1 + batter;
    const by0 = y0 - batter, by1 = y1 + batter;
    this.quad(bx0, by0, z0, bx1, by0, z0, x1, y0, z1, x0, y0, z1, 2);
    this.quad(bx1, by0, z0, bx1, by1, z0, x1, y1, z1, x1, y0, z1, 2);
    this.quad(bx1, by1, z0, bx0, by1, z0, x0, y1, z1, x1, y1, z1, 2);
    this.quad(bx0, by1, z0, bx0, by0, z0, x0, y0, z1, x0, y1, z1, 2);
    this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 2);
  }

  pitchedRoof(
    x0: number, y0: number, x1: number, y1: number,
    zBase: number, zRidge: number,
    ridgeAlongX: boolean,
    overhang = 0.055,
    hipInset = 0.08,
    part = 1,
  ): void {
    const ex0 = x0 - overhang, ex1 = x1 + overhang;
    const ey0 = y0 - overhang, ey1 = y1 + overhang;
    const mx = 0.5 * (x0 + x1);
    const my = 0.5 * (y0 + y1);
    if (ridgeAlongX) {
      const rx0 = Math.min(mx, x0 + (x1 - x0) * hipInset);
      const rx1 = Math.max(mx, x1 - (x1 - x0) * hipInset);
      this.quad(ex0, ey0, zBase, ex1, ey0, zBase, rx1, my, zRidge, rx0, my, zRidge, part);
      this.quad(ex1, ey1, zBase, ex0, ey1, zBase, rx0, my, zRidge, rx1, my, zRidge, part);
      this.tri(ex1, ey0, zBase, ex1, ey1, zBase, rx1, my, zRidge, part);
      this.tri(ex0, ey1, zBase, ex0, ey0, zBase, rx0, my, zRidge, part);
    } else {
      const ry0 = Math.min(my, y0 + (y1 - y0) * hipInset);
      const ry1 = Math.max(my, y1 - (y1 - y0) * hipInset);
      this.quad(ex0, ey1, zBase, ex0, ey0, zBase, mx, ry0, zRidge, mx, ry1, zRidge, part);
      this.quad(ex1, ey0, zBase, ex1, ey1, zBase, mx, ry1, zRidge, mx, ry0, zRidge, part);
      this.tri(ex0, ey0, zBase, ex1, ey0, zBase, mx, ry0, zRidge, part);
      this.tri(ex1, ey1, zBase, ex0, ey1, zBase, mx, ry1, zRidge, part);
    }
  }

  frustum(
    cx: number, cy: number,
    rBot: number, rTop: number,
    z0: number, z1: number,
    sides: number,
    part: number,
    rotOffset = 0,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a0 = rotOffset + (i * Math.PI * 2) / sides;
      const a1 = rotOffset + ((i + 1) * Math.PI * 2) / sides;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      if (rTop > 1e-4) {
        this.quad(
          cx + c0 * rBot, cy + s0 * rBot, z0,
          cx + c1 * rBot, cy + s1 * rBot, z0,
          cx + c1 * rTop, cy + s1 * rTop, z1,
          cx + c0 * rTop, cy + s0 * rTop, z1,
          part,
        );
      } else {
        this.tri(
          cx + c0 * rBot, cy + s0 * rBot, z0,
          cx + c1 * rBot, cy + s1 * rBot, z0,
          cx, cy, z1,
          part,
        );
      }
    }
  }

  /** Sculpted 2-tier ribbed dome cupola + lantern finial. */
  dome(
    cx: number, cy: number,
    radius: number,
    zBase: number,
    height: number,
    sides: number,
    roofPart = 1,
    finialH = 0.28,
  ): void {
    const zMid = zBase + height * 0.56;
    const zTop = zBase + height;
    this.frustum(cx, cy, radius, radius * 0.72, zBase, zMid, sides, roofPart);
    this.frustum(cx, cy, radius * 0.72, radius * 0.22, zMid, zTop, sides, roofPart);
    // Gilded lantern drum + finial spire
    this.frustum(cx, cy, radius * 0.20, radius * 0.16, zTop - 0.02, zTop + finialH * 0.45, Math.min(6, sides), 3);
    this.frustum(cx, cy, radius * 0.16, 0.0, zTop + finialH * 0.45, zTop + finialH, Math.min(6, sides), 3);
  }

  /** Compact 2x2 ground contact shadow decal (8 tris, part = 4). */
  groundDecal(ext = 1.25, z = -0.36): void {
    const g = 2;
    for (let ix = 0; ix < g; ix++) {
      for (let iy = 0; iy < g; iy++) {
        const x0 = -ext + (2 * ext * ix) / g;
        const x1 = -ext + (2 * ext * (ix + 1)) / g;
        const y0 = -ext + (2 * ext * iy) / g;
        const y1 = -ext + (2 * ext * (iy + 1)) / g;
        this.quad(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z, 4);
      }
    }
  }

  build(): UnitMeshData {
    return {
      data: new Float32Array(this.verts),
      vertCount: this.verts.length / CITY_UNIT_FLOATS,
    };
  }
}

/**
 * Archetype 0 — Grand Dome Basilica (~174 tris).
 * St. Peter's Basilica, Hagia Sophia, Duomo di Firenze, St. Paul's Cathedral:
 * Stepped stone plinth (`z = -0.18`), wide cruciform basilica hall, colonnaded octagonal
 * tambour drum, soaring ribbed 2-tier grand dome + gilded lantern, and twin flanking campaniles/minarets!
 */
export function buildGrandDomeMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();

  // Broad stepped stone retaining terrace (`z = -0.18..0.08`)
  b.plinth(-0.68, -0.56, 0.68, 0.56, -0.18, 0.08, 0.04);

  // Main domed basilica hall + flanking apse arms
  b.box(-0.56, -0.36, 0.56, 0.36, 0.08, 0.72, 0, true);
  b.box(-0.34, -0.50, 0.34, 0.50, 0.08, 0.68, 0, true);
  // Subtle pitched entrance portico front (+Y)
  b.box(-0.26, 0.44, 0.26, 0.54, 0.08, 0.58, 2, true);
  b.pitchedRoof(-0.28, 0.36, 0.28, 0.54, 0.58, 0.78, false, 0.03, 0.04, 1);

  // Colonnaded octagonal tambour drum + stone cornice collar
  b.frustum(0, 0, 0.38, 0.36, 0.68, 1.14, 8, 0);
  b.frustum(0, 0, 0.40, 0.40, 1.10, 1.18, 8, 2);

  // Ribbed 2-tier grand cupola dome + gilded cross/crescent lantern
  b.dome(0, 0, 0.39, 1.16, 0.74, 8, 1, 0.36);

  // Twin slender flanking campaniles / minarets at front corners
  for (const sx of [-0.52, 0.52]) {
    b.frustum(sx, -0.44, 0.10, 0.08, 0.08, 1.38, 5, 0);
    b.frustum(sx, -0.44, 0.10, 0.0, 1.38, 1.82, 5, 1);
    b.frustum(sx, -0.44, 0.025, 0.0, 1.78, 1.98, 4, 3);
  }

  b.groundDecal(1.28, -0.36);
  return b.build();
}

/**
 * Archetype 1 — Royal Baroque Palace & Cour d'Honneur (~114 tris).
 * Palace of Versailles, Schönbrunn, Winter Palace, Doge's Palace, El Escorial, Amsterdam Bourse:
 * Wide U-shaped royal palace wings, central mansard pavilion with gilded crest, projecting
 * side wings with corner pavilions, and formal terraced honor courtyard (`z = -0.18`)!
 */
export function buildRoyalPalaceMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();

  // Grand terraced palace plinth & cour d'honneur esplanade (`z = -0.18..0.08`)
  b.plinth(-0.74, -0.50, 0.74, 0.48, -0.18, 0.08, 0.04);

  // Main rear Corps de Logis wing
  b.box(-0.66, 0.06, 0.66, 0.42, 0.08, 0.76, 0, false);
  b.pitchedRoof(-0.66, 0.06, 0.66, 0.42, 0.76, 1.12, true, 0.05, 0.12, 1);

  // Elevated central royal Mansard state pavilion + gilded palace crest
  b.box(-0.24, 0.00, 0.24, 0.46, 0.08, 0.98, 0, false);
  b.pitchedRoof(-0.24, 0.00, 0.24, 0.46, 0.98, 1.48, true, 0.05, 0.24, 1);
  b.box(-0.10, 0.16, 0.10, 0.30, 1.44, 1.60, 3, true);
  b.frustum(0, 0.23, 0.06, 0.0, 1.60, 1.82, 4, 3);

  // Left & right projecting Cour d'Honneur side wings + pitched roofs
  b.box(-0.68, -0.44, -0.40, 0.10, 0.08, 0.68, 0, false);
  b.pitchedRoof(-0.68, -0.44, -0.40, 0.10, 0.68, 1.00, false, 0.045, 0.12, 1);

  b.box(0.40, -0.44, 0.68, 0.10, 0.08, 0.68, 0, false);
  b.pitchedRoof(0.40, -0.44, 0.68, 0.10, 0.68, 1.00, false, 0.045, 0.12, 1);

  // Front courtyard stone balustrade & gilded central fountain obelisk
  b.box(-0.40, -0.46, 0.40, -0.38, 0.08, 0.22, 2, true);
  b.frustum(0, -0.18, 0.14, 0.12, 0.08, 0.18, 6, 2);
  b.frustum(0, -0.18, 0.05, 0.0, 0.18, 0.42, 4, 3);

  b.groundDecal(1.30, -0.36);
  return b.build();
}

/**
 * Archetype 2 — Monumental Gothic Cathedral (~172 tris).
 * Notre-Dame de Paris, Cologne Cathedral, St. Vitus, Duomo di Milano:
 * Stepped stone terrace (`z = -0.18`), flying-buttressed nave, intersecting transept,
 * polygonal east choir apse, dramatic twin west Gothic bell towers with soaring spires,
 * and tall gilded crossing flèche!
 */
export function buildGothicCathedralMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();

  // Stepped stone foundation terrace (`z = -0.18..0.08`)
  b.plinth(-0.66, -0.52, 0.66, 0.52, -0.18, 0.08, 0.04);

  // Vaulted Gothic main nave (East-West) + steep pitched ridge roof
  b.box(-0.54, -0.22, 0.52, 0.22, 0.08, 1.12, 0, false);
  b.pitchedRoof(-0.54, -0.22, 0.52, 0.22, 1.12, 1.76, true, 0.06, 0.05, 1);

  // 4 sculpted Gothic stone flying-buttress piers flanking the nave
  for (const bx of [-0.24, 0.30]) {
    b.box(bx - 0.04, -0.32, bx + 0.04, -0.21, -0.18, 0.96, 2, true);
    b.box(bx - 0.04,  0.21, bx + 0.04,  0.32, -0.18, 0.96, 2, true);
  }

  // Intersecting North-South transept arms + cross-gable steep roof
  b.box(-0.14, -0.46, 0.24, 0.46, 0.08, 1.04, 0, false);
  b.pitchedRoof(-0.14, -0.46, 0.24, 0.46, 1.04, 1.66, false, 0.055, 0.05, 1);

  // Polygonal East choir apse (+X)
  b.frustum(0.50, 0, 0.21, 0.20, 0.08, 0.92, 6, 0);
  b.frustum(0.50, 0, 0.23, 0.0, 0.92, 1.36, 6, 1);

  // Dramatic twin West-front Gothic bell towers with belfry collars & soaring spires
  for (const ty of [-0.24, 0.24]) {
    b.box(-0.58, ty - 0.13, -0.32, ty + 0.13, 0.08, 1.62, 0, true);
    b.box(-0.60, ty - 0.145, -0.30, ty + 0.145, 1.54, 1.64, 2, true);
    b.frustum(-0.45, ty, 0.15, 0.0, 1.64, 2.38, 4, 1, Math.PI * 0.25);
    b.frustum(-0.45, ty, 0.032, 0.0, 2.32, 2.58, 4, 3, Math.PI * 0.25);
  }

  // Slender soaring central crossing flèche spire (gilded)
  b.frustum(0.05, 0, 0.09, 0.04, 1.62, 2.18, 4, 3, Math.PI * 0.25);
  b.frustum(0.05, 0, 0.04, 0.0, 2.18, 2.62, 4, 3, Math.PI * 0.25);

  b.groundDecal(1.30, -0.36);
  return b.build();
}

/**
 * Archetype 3 — Royal Citadel / Kremlin / Fortress Keep (~150 tris).
 * Moscow Kremlin, Tower of London, Alhambra, Wawel, Kronborg, Mont-Saint-Michel, Edinburgh Castle:
 * Battered fortress bastion base (`z = -0.18`), crenelated square stone curtain ramparts,
 * 4 conical-roofed corner watchtowers, central palatial keep, and soaring Spasskaya-style
 * spired central clock tower with gilded crown!
 */
export function buildCitadelKremlinMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();

  // Heavy battered stone citadel plinth (`z = -0.18..0.14`)
  b.plinth(-0.66, -0.66, 0.66, 0.66, -0.18, 0.14, 0.05);

  // Outer fortified curtain wall quadrangle (`part = 2`)
  b.box(-0.58, -0.58, 0.58, -0.46, 0.14, 0.66, 2, true);
  b.box(-0.58,  0.46, 0.58,  0.58, 0.14, 0.66, 2, true);
  b.box(-0.58, -0.46, -0.46, 0.46, 0.14, 0.66, 2, true);
  b.box( 0.46, -0.46,  0.58, 0.46, 0.14, 0.66, 2, true);

  // 4 polygonal fortress corner watchtowers with conical slate/verdigris/terracotta roofs
  for (const cx of [-0.54, 0.54]) {
    for (const cy of [-0.54, 0.54]) {
      b.frustum(cx, cy, 0.14, 0.125, -0.18, 0.94, 5, 2);
      b.frustum(cx, cy, 0.155, 0.0, 0.94, 1.38, 5, 1);
    }
  }

  // Central palatial donjon keep (`part = 0`) + steep hipped roof (`part = 1`)
  b.box(-0.34, -0.32, 0.34, 0.32, 0.14, 1.06, 0, false);
  b.pitchedRoof(-0.34, -0.32, 0.34, 0.32, 1.06, 1.48, true, 0.05, 0.18, 1);

  // Iconic central stepped clock/bell tower + tented spire + gilded star/finial
  b.box(-0.15, -0.15, 0.15, 0.15, 1.32, 1.84, 0, true);
  b.frustum(0, 0, 0.18, 0.0, 1.84, 2.34, 4, 1, Math.PI * 0.25);
  b.frustum(0, 0, 0.045, 0.0, 2.30, 2.58, 4, 3, Math.PI * 0.25);

  b.groundDecal(1.30, -0.36);
  return b.build();
}

/**
 * Archetype 4 — Classical Temple / Triumphal Gate / Historic Collegiate Quad (~148 tris).
 * Acropolis Parthenon, Brandenburg Gate, Oxford Quad, University of Bologna, Belém Tower:
 * Two-stepped marble stylobate (`z = -0.18`), inner cella/archway hall, sculpted classical
 * colonnade porticoes front & back, stone entablature, triangular pediment, and gilded
 * Quadriga / Acroterion crown!
 */
export function buildClassicalGateMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();

  // Two-stepped classical marble/limestone stylobate platform (`z = -0.18..0.16`)
  b.plinth(-0.70, -0.50, 0.70, 0.50, -0.18, 0.06, 0.045);
  b.box(-0.62, -0.44, 0.62, 0.44, 0.06, 0.16, 2, true);

  // Inner classical cella / monumental archway core (`part = 0`)
  b.box(-0.46, -0.24, 0.46, 0.24, 0.16, 0.92, 0, true);

  // Sculpted classical colonnade pillars along front (-Y) and rear (+Y) porticoes (5 each = 10 pillars)
  const colXs = [-0.52, -0.26, 0.0, 0.26, 0.52];
  for (let i = 0; i < colXs.length; i++) {
    const cx = colXs[i];
    b.box(cx - 0.045, -0.40, cx + 0.045, -0.31, 0.16, 0.92, 2, false);
    b.box(cx - 0.045,  0.31, cx + 0.045,  0.40, 0.16, 0.92, 2, false);
  }

  // Entablature architrave & cornice frieze (`part = 2`)
  b.box(-0.62, -0.44, 0.62, 0.44, 0.92, 1.06, 2, true);

  // Classical triangular pediment roof (`part = 1`)
  b.pitchedRoof(-0.60, -0.42, 0.60, 0.42, 1.06, 1.44, true, 0.04, 0.02, 1);

  // Gilded Quadriga / classical attic statue crown at center apex (`part = 3`)
  b.box(-0.16, -0.09, 0.16, 0.09, 1.40, 1.56, 3, true);
  b.frustum(0, 0, 0.08, 0.0, 1.56, 1.82, 4, 3, Math.PI * 0.25);

  b.groundDecal(1.26, -0.36);
  return b.build();
}

/**
 * Archetype 5 — East Asian Pagoda procedural fallback (replaced at runtime by `pagoda.glb`).
 */
export function buildPagodaMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();
  b.plinth(-0.66, -0.66, 0.66, 0.66, -0.18, 0.14, 0.05);
  let z = 0.14;
  for (let tier = 0; tier < 5; tier++) {
    const s = 0.44 - tier * 0.055;
    const h = 0.34 - tier * 0.03;
    b.box(-s, -s, s, s, z, z + h, 0, true);
    b.pitchedRoof(-s, -s, s, s, z + h, z + h + 0.16, true, 0.13 - tier * 0.015, 0.18, 1);
    z += h + 0.10;
  }
  b.frustum(0, 0, 0.06, 0.0, z + 0.04, z + 0.62, 6, 3);
  return b.build();
}

/**
 * Archetype 6 — Stepped Temple Tower / Stupa Mountain procedural fallback (replaced at runtime by `temple_tower.glb`).
 */
export function buildTempleTowerMonumentMesh(): UnitMeshData {
  const b = new MonumentMeshBuilder();
  b.plinth(-0.78, -0.78, 0.78, 0.78, -0.18, 0.16, 0.04);
  b.plinth(-0.60, -0.60, 0.60, 0.60, 0.16, 0.44, 0.03);
  b.box(-0.42, -0.42, 0.42, 0.42, 0.44, 0.88, 0, true);
  b.frustum(0, 0, 0.30, 0.16, 0.88, 1.56, 4, 1, Math.PI * 0.25);
  b.frustum(0, 0, 0.14, 0.0, 1.56, 2.02, 4, 3, Math.PI * 0.25);
  for (const [cx, cy] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
    b.frustum(cx, cy, 0.16, 0.05, 0.44, 1.02, 4, 1, Math.PI * 0.25);
    b.frustum(cx, cy, 0.05, 0.0, 1.02, 1.24, 4, 3, Math.PI * 0.25);
  }
  return b.build();
}

export interface MonumentInstanceBatches {
  grandDome: Float32Array;
  grandDomeCount: number;
  royalPalace: Float32Array;
  royalPalaceCount: number;
  gothicCathedral: Float32Array;
  gothicCathedralCount: number;
  citadelKremlin: Float32Array;
  citadelKremlinCount: number;
  classicalGate: Float32Array;
  classicalGateCount: number;
  pagoda: Float32Array;
  pagodaCount: number;
  templeTower: Float32Array;
  templeTowerCount: number;
  totalCount: number;
}

/**
 * Packs active historical monuments (`m.minYear <= year`) into 5 GPU-ready `Float32Array`
 * instance buffers matching `CITY_VS` exact 14-float layout:
 *   `[lon, lat, widthRad, depthRad, heightRad, yawRad, roofMode, hasFinial, wallR, wallG, wallB, roofR, roofG, roofB]`
 */
export function packMonumentInstances(
  monuments: readonly HistoricalMonument[],
  year = 1836,
): MonumentInstanceBatches {
  const grandDome: number[] = [];
  const royalPalace: number[] = [];
  const gothicCathedral: number[] = [];
  const citadelKremlin: number[] = [];
  const classicalGate: number[] = [];
  const pagoda: number[] = [];
  const templeTower: number[] = [];

  for (let i = 0; i < monuments.length; i++) {
    const m = monuments[i];
    if (m.minYear > year) continue;

    // Harmonized monumental hero scale (~0.58x of original) so landmarks sit proudly alongside
    // walled European towns without dwarfing entire cities!
    const sc = Math.max(0.75, Math.min(1.35, m.scale)) * 0.58;
    let wRad = 0.00172 * sc;
    let dRad = 0.00148 * sc;
    let hRad = 0.00210 * sc;
    let roofMode = 0;

    if (m.archetype === 0) {
      // Grand Dome Basilica
      wRad = 0.00182 * sc;
      dRad = 0.00164 * sc;
      hRad = 0.00228 * sc;
      roofMode = 2;
    } else if (m.archetype === 1) {
      // Royal Baroque Palace (wide stately footprint)
      wRad = 0.00205 * sc;
      dRad = 0.00156 * sc;
      hRad = 0.00188 * sc;
      roofMode = 0;
    } else if (m.archetype === 2) {
      // Gothic Cathedral
      wRad = 0.00176 * sc;
      dRad = 0.00144 * sc;
      hRad = 0.00248 * sc;
      roofMode = 1;
    } else if (m.archetype === 3) {
      // Citadel / Kremlin
      wRad = 0.00184 * sc;
      dRad = 0.00184 * sc;
      hRad = 0.00216 * sc;
      roofMode = 1;
    } else if (m.archetype === 5) {
      // East Asian Pagoda (tall graceful spire)
      wRad = 0.00158 * sc;
      dRad = 0.00158 * sc;
      hRad = 0.00265 * sc;
      roofMode = 1;
    } else if (m.archetype === 6) {
      // Stepped Temple Mountain / Tower
      wRad = 0.00192 * sc;
      dRad = 0.00192 * sc;
      hRad = 0.00235 * sc;
      roofMode = 0;
    } else {
      // Classical Temple / Triumphal Gate
      wRad = 0.00188 * sc;
      dRad = 0.00142 * sc;
      hRad = 0.00192 * sc;
      roofMode = 0;
    }

    const target =
      m.archetype === 0
        ? grandDome
        : m.archetype === 1
          ? royalPalace
          : m.archetype === 2
            ? gothicCathedral
            : m.archetype === 3
              ? citadelKremlin
              : m.archetype === 5
                ? pagoda
                : m.archetype === 6
                  ? templeTower
                  : classicalGate;

    target.push(
      m.lon,
      m.lat,
      wRad,
      dRad,
      hRad,
      m.yawRad,
      roofMode,
      1, // hasFinial = 1 for warm gilded landmark accents
      m.wallRgb[0],
      m.wallRgb[1],
      m.wallRgb[2],
      m.roofRgb[0],
      m.roofRgb[1],
      m.roofRgb[2],
    );
  }

  const grandDomeCount = grandDome.length / MONUMENT_INST_FLOATS;
  const royalPalaceCount = royalPalace.length / MONUMENT_INST_FLOATS;
  const gothicCathedralCount = gothicCathedral.length / MONUMENT_INST_FLOATS;
  const citadelKremlinCount = citadelKremlin.length / MONUMENT_INST_FLOATS;
  const classicalGateCount = classicalGate.length / MONUMENT_INST_FLOATS;
  const pagodaCount = pagoda.length / MONUMENT_INST_FLOATS;
  const templeTowerCount = templeTower.length / MONUMENT_INST_FLOATS;

  return {
    grandDome: new Float32Array(grandDome),
    grandDomeCount,
    royalPalace: new Float32Array(royalPalace),
    royalPalaceCount,
    gothicCathedral: new Float32Array(gothicCathedral),
    gothicCathedralCount,
    citadelKremlin: new Float32Array(citadelKremlin),
    citadelKremlinCount,
    classicalGate: new Float32Array(classicalGate),
    classicalGateCount,
    pagoda: new Float32Array(pagoda),
    pagodaCount,
    templeTower: new Float32Array(templeTower),
    templeTowerCount,
    totalCount:
      grandDomeCount +
      royalPalaceCount +
      gothicCathedralCount +
      citadelKremlinCount +
      classicalGateCount +
      pagodaCount +
      templeTowerCount,
  };
}
