/**
 * Sculpted 3D River Bridges, Wooden Wharves & Hilltop Mine Cranes for Sovereign Atlas.
 *
 * Uses the EXACT same 7-float vertex layout (`pos(3), normal(3), part(1)`) and
 * 14-float instance layout (`lonLat(2), scale(3), orient(3), wallRgb(3), roofRgb(3)`)
 * as `dioramaMeshes.ts` and `mapProps3d.ts`, so `WebGLGlobe` renders every asset
 * in a single instanced draw call using the shared CITY_VS / CITY_FS PBR shader
 * and 2048x2048 directional shadow map.
 *
 * Part codes (matching CITY_VS / CITY_FS):
 *   - part = 0: Exterior plaster/timber wall (boathouse walls)
 *   - part = 1: Roof / timber / cobblestone deck (uses roofRgb; roofMode=3 disables roof tiles)
 *   - part = 2: Dressed ashlar stone masonry / timber pilings / foundations (z < -0.2 auto-drops on slopes!)
 *   - part = 3: Metallic brass/iron hardware accent (pulley wheel, ore bucket, mooring lantern)
 */

import type { UnitMeshData } from './dioramaMeshes.ts';

export const BRIDGE_DOCK_UNIT_FLOATS = 7;
export const BRIDGE_DOCK_INST_FLOATS = 14;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface BridgeRoadInput {
  points: ReadonlyArray<readonly [number, number]>;
  tier?: 0 | 1 | 2 | 3;
}

export interface BridgeRiverInput {
  points: ReadonlyArray<readonly [number, number]>;
  tier?: 1 | 2 | 3;
  widths?: readonly number[];
  isSeaMouth?: boolean;
  estuaryStartT?: number;
}

export interface RiverCrossingBridge {
  lon: number;
  lat: number;
  /** Bridge span scale in unit-sphere radians (proportioned to river channel width). */
  spanWidth: number;
  /** Bridge crossing heading yaw in radians in local East-North tangent plane (perpendicular to river). */
  yaw: number;
  /** River tier (1..3) at crossing. */
  riverTier: 1 | 2 | 3;
  /** Road tier (0..3) at crossing. */
  roadTier: 0 | 1 | 2 | 3;
}

export interface RiverCrossingOptions {
  /** Minimum spherical-radian separation between distinct bridges (default ~0.0032 rad ~= 20.4 km). */
  minDedupDistRad?: number;
  /** Minimum |sin(angle)| between road and river (default sin(32 deg) ~= 0.53) to reject riverbank grazes. */
  minCrossingSin?: number;
  /** Optional Chaikin smoothing passes matching WebGL road ribbons (default 0 = exact polyline geometry). */
  smoothRoadPasses?: number;
  /** Optional Chaikin smoothing passes matching WebGL river ribbons (default 0 = exact polyline geometry). */
  smoothRiverPasses?: number;
}

export interface RiverWharfAnchor {
  lon: number;
  lat: number;
  /** Uniform scale in unit-sphere radians. */
  scale: number;
  /** Seaward/riverward heading yaw in radians in local East-North tangent plane. */
  yaw: number;
}

export interface MineCraneAnchor {
  lon: number;
  lat: number;
  /** Uniform scale in unit-sphere radians. */
  scale: number;
  /** Orientation yaw in radians in local East-North tangent plane. */
  yaw: number;
}

class SculptBuilder {
  private readonly out: number[] = [];

  tri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    part: number,
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) return;
    nx /= len;
    ny /= len;
    nz /= len;
    this.out.push(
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

  /** Axis-aligned box with 4 side faces + optional top cap (never emits unseen bottom cap). */
  box(
    x0: number, y0: number, x1: number, y1: number,
    z0: number, z1: number,
    part: number,
    withTop = true,
  ): void {
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, part); // South (-Y)
    this.quad(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, part); // East (+X)
    this.quad(x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1, part); // North (+Y)
    this.quad(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, part); // West (-X)
    if (withTop) {
      this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, part);
    }
  }

  /** Oriented 4-sided structural timber beam between two 3D points (8 tris). */
  beam(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    halfW: number,
    part: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;

    // Choose stable reference up vector not parallel to beam axis
    let rx = 0;
    let ry = 0;
    let rz = 1;
    if (Math.abs(tz) > 0.92) {
      rx = 1;
      ry = 0;
      rz = 0;
    }
    // u = normalize(t x r)
    let ux = ty * rz - tz * ry;
    let uy = tz * rx - tx * rz;
    let uz = tx * ry - ty * rx;
    const uLen = Math.hypot(ux, uy, uz) || 1;
    ux = (ux / uLen) * halfW;
    uy = (uy / uLen) * halfW;
    uz = (uz / uLen) * halfW;

    // v = normalize(t x u)
    let vx = ty * uz - tz * uy;
    let vy = tz * ux - tx * uz;
    let vz = tx * uy - ty * ux;
    const vLen = Math.hypot(vx, vy, vz) || 1;
    vx = (vx / vLen) * halfW;
    vy = (vy / vLen) * halfW;
    vz = (vz / vLen) * halfW;

    const a0x = ax - ux - vx, a0y = ay - uy - vy, a0z = az - uz - vz;
    const a1x = ax + ux - vx, a1y = ay + uy - vy, a1z = az + uz - vz;
    const a2x = ax + ux + vx, a2y = ay + uy + vy, a2z = az + uz + vz;
    const a3x = ax - ux + vx, a3y = ay - uy + vy, a3z = az - uz + vz;

    const b0x = bx - ux - vx, b0y = by - uy - vy, b0z = bz - uz - vz;
    const b1x = bx + ux - vx, b1y = by + uy - vy, b1z = bz + uz - vz;
    const b2x = bx + ux + vx, b2y = by + uy + vy, b2z = bz + uz + vz;
    const b3x = bx - ux + vx, b3y = by - uy + vy, b3z = bz - uz + vz;

    this.quad(a0x, a0y, a0z, a1x, a1y, a1z, b1x, b1y, b1z, b0x, b0y, b0z, part);
    this.quad(a1x, a1y, a1z, a2x, a2y, a2z, b2x, b2y, b2z, b1x, b1y, b1z, part);
    this.quad(a2x, a2y, a2z, a3x, a3y, a3z, b3x, b3y, b3z, b2x, b2y, b2z, part);
    this.quad(a3x, a3y, a3z, a0x, a0y, a0z, b0x, b0y, b0z, b3x, b3y, b3z, part);
  }

  /** Polygonal frustum / cone (open bottom, optional closed top). */
  frustum(
    cx: number, cy: number,
    z0: number, z1: number,
    rBot: number, rTop: number,
    sides: number,
    part: number,
    rotOffset = 0,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a0 = rotOffset + (i / sides) * Math.PI * 2;
      const a1 = rotOffset + ((i + 1) / sides) * Math.PI * 2;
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

  /** Horizontal wheel / pulley drum whose axle runs along the Y axis (lies in XZ plane). */
  wheelXZ(
    cx: number, cy: number, cz: number,
    radius: number, halfThick: number,
    sides: number, part: number,
  ): void {
    const y0 = cy - halfThick;
    const y1 = cy + halfThick;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * radius;
      const z0 = cz + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius;
      const z1 = cz + Math.sin(a1) * radius;
      // Outer rim face
      this.quad(x0, y0, z0, x0, y1, z0, x1, y1, z1, x1, y0, z1, part);
      // South (-Y) face
      this.tri(cx, y0, cz, x0, y0, z0, x1, y0, z1, part);
      // North (+Y) face
      this.tri(cx, y1, cz, x1, y1, z1, x0, y1, z0, part);
    }
  }

  build(): UnitMeshData {
    return {
      data: new Float32Array(this.out),
      vertCount: this.out.length / BRIDGE_DOCK_UNIT_FLOATS,
    };
  }
}

/**
 * 1. True 3D Arched Dressed-Stone Medieval / Early-Modern River Bridge (172 tris).
 *
 * Local coordinate convention:
 *   - X (`-0.70 .. +0.70`): bridge span aligned strictly along the ROAD tangent via `yaw`
 *   - Y (`-0.31 .. +0.31`): bridge width & streamlined triangular cutwater piers
 *   - Z (`-0.18 .. +0.45`): vertical (`-0.18` seats cleanly into banks without dark stilt cliffs on slopes!)
 *
 * Features:
 *   - 5-segment graceful low vaulted stone arch (clear daylight space underneath!)
 *   - Curved humpback sunlit sandstone/cobblestone roadway deck (`part = 1`)
 *   - Twin curved dressed-stone parapet walls with recessed deck coping (`part = 2`)
 *   - Gently flared stone approach ramps tapering smoothly onto the road (`z = 0.015` at tips)
 *   - 4 streamlined triangular cutwater pier buttresses (`z = -0.18`)
 */
export function buildArchedBridge3dMesh(): UnitMeshData {
  const b = new SculptBuilder();
  const zBot = -0.18;
  const spanHalf = 0.46;
  const outerHalf = 0.70;
  const yOut = 0.215;
  const yIn = 0.155;
  const segs = 5;

  const archUnderZ = (t: number): number => 0.01 + 0.24 * Math.sin(Math.PI * t);
  const archDeckZ = (t: number): number => 0.11 + 0.21 * Math.sin(Math.PI * t);
  const parapetH = 0.125;

  // 1. 5-segment vaulted stone arch span + humpback cobblestone deck + twin stone parapets (100 tris)
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const x0 = -spanHalf + t0 * (spanHalf * 2);
    const x1 = -spanHalf + t1 * (spanHalf * 2);
    const u0 = archUnderZ(t0);
    const u1 = archUnderZ(t1);
    const d0 = archDeckZ(t0);
    const d1 = archDeckZ(t1);
    const p0 = d0 + parapetH;
    const p1 = d1 + parapetH;

    // Cobblestone roadway deck top (part = 1, normal +Z)
    b.quad(x0, -yIn, d0, x1, -yIn, d1, x1, yIn, d1, x0, yIn, d0, 1);

    // Vaulted arch underside intrados (part = 2, normal downward -Z)
    b.quad(x0, yOut, u0, x1, yOut, u1, x1, -yOut, u1, x0, -yOut, u0, 2);

    // South (-Y) and North (+Y) dressed-stone arch spandrel faces (part = 2)
    b.quad(x0, -yOut, u0, x1, -yOut, u1, x1, -yOut, d1, x0, -yOut, d0, 2);
    b.quad(x1, yOut, u1, x0, yOut, u0, x0, yOut, d0, x1, yOut, d1, 2);

    // South parapet wall (outer face, inner curb face, top coping)
    b.quad(x0, -yOut, d0, x1, -yOut, d1, x1, -yOut, p1, x0, -yOut, p0, 2);
    b.quad(x1, -yIn, d1, x0, -yIn, d0, x0, -yIn, p0, x1, -yIn, p1, 2);
    b.quad(x0, -yOut, p0, x1, -yOut, p1, x1, -yIn, p1, x0, -yIn, p0, 2);

    // North parapet wall (outer face, inner curb face, top coping)
    b.quad(x1, yOut, d1, x0, yOut, d0, x0, yOut, p0, x1, yOut, p1, 2);
    b.quad(x0, yIn, d0, x1, yIn, d1, x1, yIn, p1, x0, yIn, p0, 2);
    b.quad(x0, yIn, p0, x1, yIn, p1, x1, yOut, p1, x0, yOut, p0, 2);
  }

  // 2. Twin gently flared stone riverbank approaches tapering flush onto roadway (52 tris)
  const zApproachDeck = 0.015;
  const zSpringDeck = archDeckZ(0); // 0.11
  const zSpringUnder = archUnderZ(0); // 0.01
  const zApproachParapet = zApproachDeck + 0.065;
  const zSpringParapet = zSpringDeck + parapetH;
  const yAbOut = 0.27;
  const yAbIn = 0.20;

  // West abutment & flared approach (x in [-outerHalf, -spanHalf])
  b.quad(-outerHalf, -yAbIn, zApproachDeck, -spanHalf, -yIn, zSpringDeck, -spanHalf, yIn, zSpringDeck, -outerHalf, yAbIn, zApproachDeck, 1);
  b.quad(-outerHalf, yAbOut, zBot, -outerHalf, -yAbOut, zBot, -outerHalf, -yAbOut, zApproachDeck, -outerHalf, yAbOut, zApproachDeck, 2);
  b.quad(-outerHalf, -yAbOut, zBot, -spanHalf, -yOut, zBot, -spanHalf, -yOut, zSpringDeck, -outerHalf, -yAbOut, zApproachDeck, 2);
  b.quad(-spanHalf, yOut, zBot, -outerHalf, yAbOut, zBot, -outerHalf, yAbOut, zApproachDeck, -spanHalf, yOut, zSpringDeck, 2);
  b.quad(-spanHalf, -yOut, zBot, -spanHalf, yOut, zBot, -spanHalf, yOut, zSpringUnder, -spanHalf, -yOut, zSpringUnder, 2);

  // West South & North flared approach wing parapets
  b.quad(-outerHalf, -yAbOut, zApproachDeck, -spanHalf, -yOut, zSpringDeck, -spanHalf, -yOut, zSpringParapet, -outerHalf, -yAbOut, zApproachParapet, 2);
  b.quad(-spanHalf, -yIn, zSpringDeck, -outerHalf, -yAbIn, zApproachDeck, -outerHalf, -yAbIn, zApproachParapet, -spanHalf, -yIn, zSpringParapet, 2);
  b.quad(-outerHalf, -yAbOut, zApproachParapet, -spanHalf, -yOut, zSpringParapet, -spanHalf, -yIn, zSpringParapet, -outerHalf, -yAbIn, zApproachParapet, 2);
  b.quad(-outerHalf, -yAbIn, zApproachDeck, -outerHalf, -yAbOut, zApproachDeck, -outerHalf, -yAbOut, zApproachParapet, -outerHalf, -yAbIn, zApproachParapet, 2);

  b.quad(-spanHalf, yOut, zSpringDeck, -outerHalf, yAbOut, zApproachDeck, -outerHalf, yAbOut, zApproachParapet, -spanHalf, yOut, zSpringParapet, 2);
  b.quad(-outerHalf, yAbIn, zApproachDeck, -spanHalf, yIn, zSpringDeck, -spanHalf, yIn, zSpringParapet, -outerHalf, yAbIn, zApproachParapet, 2);
  b.quad(-outerHalf, yAbIn, zApproachParapet, -spanHalf, yIn, zSpringParapet, -spanHalf, yOut, zSpringParapet, -outerHalf, yAbOut, zApproachParapet, 2);
  b.quad(-outerHalf, yAbOut, zApproachDeck, -outerHalf, yAbIn, zApproachDeck, -outerHalf, yAbIn, zApproachParapet, -outerHalf, yAbOut, zApproachParapet, 2);

  // East abutment & flared approach (x in [+spanHalf, +outerHalf])
  b.quad(spanHalf, -yIn, zSpringDeck, outerHalf, -yAbIn, zApproachDeck, outerHalf, yAbIn, zApproachDeck, spanHalf, yIn, zSpringDeck, 1);
  b.quad(outerHalf, -yAbOut, zBot, outerHalf, yAbOut, zBot, outerHalf, yAbOut, zApproachDeck, outerHalf, -yAbOut, zApproachDeck, 2);
  b.quad(spanHalf, -yOut, zBot, outerHalf, -yAbOut, zBot, outerHalf, -yAbOut, zApproachDeck, spanHalf, -yOut, zSpringDeck, 2);
  b.quad(outerHalf, yAbOut, zBot, spanHalf, yOut, zBot, spanHalf, yOut, zSpringDeck, outerHalf, yAbOut, zApproachDeck, 2);
  b.quad(spanHalf, yOut, zBot, spanHalf, -yOut, zBot, spanHalf, -yOut, zSpringUnder, spanHalf, yOut, zSpringUnder, 2);

  // East South & North flared approach wing parapets
  b.quad(spanHalf, -yOut, zSpringDeck, outerHalf, -yAbOut, zApproachDeck, outerHalf, -yAbOut, zApproachParapet, spanHalf, -yOut, zSpringParapet, 2);
  b.quad(outerHalf, -yAbIn, zApproachDeck, spanHalf, -yIn, zSpringDeck, spanHalf, -yIn, zSpringParapet, outerHalf, -yAbIn, zApproachParapet, 2);
  b.quad(spanHalf, -yOut, zSpringParapet, outerHalf, -yAbOut, zApproachParapet, outerHalf, -yAbIn, zApproachParapet, spanHalf, -yIn, zSpringParapet, 2);
  b.quad(outerHalf, -yAbOut, zApproachDeck, outerHalf, -yAbIn, zApproachDeck, outerHalf, -yAbIn, zApproachParapet, outerHalf, -yAbOut, zApproachParapet, 2);

  b.quad(outerHalf, yAbOut, zApproachDeck, spanHalf, yOut, zSpringDeck, spanHalf, yOut, zSpringParapet, outerHalf, yAbOut, zApproachParapet, 2);
  b.quad(spanHalf, yIn, zSpringDeck, outerHalf, yAbIn, zApproachDeck, outerHalf, yAbIn, zApproachParapet, spanHalf, yIn, zSpringParapet, 2);
  b.quad(spanHalf, yIn, zSpringParapet, outerHalf, yAbIn, zApproachParapet, outerHalf, yAbOut, zApproachParapet, spanHalf, yOut, zSpringParapet, 2);
  b.quad(outerHalf, yAbIn, zApproachDeck, outerHalf, yAbOut, zApproachDeck, outerHalf, yAbOut, zApproachParapet, outerHalf, yAbIn, zApproachParapet, 2);

  // 3. 4 Streamlined Triangular Cutwater Pier Buttresses (z = -0.18, 20 tris)
  const cwHalfW = 0.075;
  const cwTipY = 0.31;
  const cwTopZ = 0.19;
  for (const px of [-spanHalf, spanHalf]) {
    // South (-Y) cutwater prow
    b.quad(px - cwHalfW, -yOut, zBot, px, -cwTipY, zBot, px, -cwTipY, cwTopZ - 0.03, px - cwHalfW, -yOut, cwTopZ, 2);
    b.quad(px, -cwTipY, zBot, px + cwHalfW, -yOut, zBot, px + cwHalfW, -yOut, cwTopZ, px, -cwTipY, cwTopZ - 0.03, 2);
    b.tri(px - cwHalfW, -yOut, cwTopZ, px, -cwTipY, cwTopZ - 0.03, px + cwHalfW, -yOut, cwTopZ, 2);

    // North (+Y) cutwater prow
    b.quad(px + cwHalfW, yOut, zBot, px, cwTipY, zBot, px, cwTipY, cwTopZ - 0.03, px + cwHalfW, yOut, cwTopZ, 2);
    b.quad(px, cwTipY, zBot, px - cwHalfW, yOut, zBot, px - cwHalfW, yOut, cwTopZ, px, cwTipY, cwTopZ - 0.03, 2);
    b.tri(px + cwHalfW, yOut, cwTopZ, px, cwTipY, cwTopZ - 0.03, px - cwHalfW, yOut, cwTopZ, 2);
  }

  return b.build();
}

/**
 * 1b. True 3D Multi-Pier Stone & Iron Railway Viaduct (148 tris, grounded to z = -0.22).
 * Spans river valleys for Tier 3 iron railways with tall masonry piers, flat ballast deck,
 * twin steel girder side trusses, and crisp steel rail threads (part=3).
 */
export function buildRailViaduct3dMesh(): UnitMeshData {
  const b = new SculptBuilder();
  const zBot = -0.22;
  const zDeck = 0.42;
  const zRailTop = 0.46;
  const zTrussTop = 0.56;
  const outerHalf = 0.96;
  const yOut = 0.24;
  const yIn = 0.17;

  // Flat railway ballast deck (part=1, roofMode=3 disables tiles)
  b.box(-outerHalf, -yIn, outerHalf, yIn, zDeck - 0.05, zDeck, 1, true);
  // Twin steel girder side railings (part=3 iron/steel)
  b.box(-outerHalf, -yOut, outerHalf, -yIn, zDeck - 0.04, zTrussTop, 3, true);
  b.box(-outerHalf, yIn, outerHalf, yOut, zDeck - 0.04, zTrussTop, 3, true);
  // Twin steel rails along center deck
  b.box(-outerHalf, -0.09, outerHalf, -0.055, zDeck, zRailTop, 3, true);
  b.box(-outerHalf, 0.055, outerHalf, 0.09, zDeck, zRailTop, 3, true);

  // 4 Tall tapered dressed-stone viaduct piers (part=2) + flanking riverbank abutments
  for (const px of [-0.88, -0.30, 0.30, 0.88]) {
    const pw = Math.abs(px) > 0.5 ? 0.11 : 0.085;
    b.box(px - pw, -yOut - 0.02, px + pw, yOut + 0.02, zBot, zDeck - 0.05, 2, false);
  }

  // Diagonal truss cross-braces on outer girders (both sides, 3 bays = 6 beams total)
  const bays: ReadonlyArray<[number, number]> = [
    [-0.84, -0.34],
    [-0.26, 0.26],
    [0.34, 0.84],
  ];
  for (const [x0, x1] of bays) {
    b.beam(x0, -yOut - 0.01, zDeck - 0.02, x1, -yOut - 0.01, zTrussTop - 0.01, 0.016, 3);
    b.beam(x0, yOut + 0.01, zDeck - 0.02, x1, yOut + 0.01, zTrussTop - 0.01, 0.016, 3);
  }

  return b.build();
}

/**
 * 1c. True 3D Low Dressed-Stone Ford / Shallow Stream Causeway (98 tris, grounded to z = -0.14).
 * Replaces full monumental vaulted bridges on minor Tier 1 streams & alpine creeks!
 */
export function buildFordCauseway3dMesh(): UnitMeshData {
  const b = new SculptBuilder();
  const zBot = -0.14;
  const zTop = 0.08;
  const outerHalf = 0.84;
  const yOut = 0.27;
  const yIn = 0.21;

  // Wide low dressed-stone embankment bed dipping cleanly into water
  b.box(-outerHalf, -yOut, outerHalf, yOut, zBot, zTop, 2, false);
  // Warm cobble splashway deck (part=1)
  b.box(-outerHalf, -yIn, outerHalf, yIn, zTop - 0.01, zTop + 0.02, 1, true);
  // Subtle paired low bollard curb stones flanking upstream/downstream edges
  for (const px of [-0.56, -0.18, 0.18, 0.56]) {
    b.box(px - 0.055, -yOut, px + 0.055, -yIn, zTop, zTop + 0.09, 2, true);
    b.box(px - 0.055, yIn, px + 0.055, yOut, zTop, zTop + 0.09, 2, true);
  }
  return b.build();
}

/**
 * 2. True 3D Wooden Riverside / Coastal Fishing Wharf (134 tris).
 *
 * Local coordinate convention:
 *   - +X extends out over water (aligned seaward/riverward via `yaw`)
 *   - -X anchors into the dry bank/shoreline
 *   - Z (`-0.20 .. +0.84`): timber pilings & stone bank footing extend cleanly down to `z = -0.20`
 *
 * Features:
 *   - 6 driven timber pilings doubling as mooring bollards above the jetty (`z = -0.20..0.25`)
 *   - Landward cut-stone bank footing (`z = -0.20..0.10`)
 *   - Plank timber jetty + L-shaped projecting landing finger dock
 *   - Small timber fisherman's boathouse with overhanging pitched gable roof
 *   - Wooden dock cargo crate & brass mooring lantern finial
 *   - Moored wooden fishing skiff / rowboat hull floating beside the jetty
 */
export function buildRiverWharf3dMesh(): UnitMeshData {
  const b = new SculptBuilder();
  const zPilingBot = -0.20;

  // 1. 6 timber pilings anchored deep into riverbed/seafloor (z = -0.42..0.25, 60 tris)
  const pilings: ReadonlyArray<readonly [number, number]> = [
    [-0.40, -0.24],
    [-0.40,  0.22],
    [ 0.06, -0.24],
    [ 0.42, -0.24],
    [ 0.42,  0.22],
    [ 0.70, -0.15],
  ];
  const pr = 0.036;
  for (let i = 0; i < pilings.length; i++) {
    const [px, py] = pilings[i];
    b.box(px - pr, py - pr, px + pr, py + pr, zPilingBot, 0.25, 2, true);
  }

  // 2. Landward stone-and-earth bank abutment footing so wharf never floats on sloped shores (8 tris)
  b.box(-0.52, -0.30, -0.14, 0.28, zPilingBot, 0.10, 2, false);

  // 3. Main plank timber jetty + narrow projecting landing finger dock (20 tris)
  b.box(-0.46, -0.28, 0.46, 0.26, 0.10, 0.17, 1, true);
  b.box( 0.44, -0.26, 0.74, -0.04, 0.10, 0.17, 1, true);

  // 4. Small timber boathouse perched on landward half of jetty (14 tris)
  const hx0 = -0.40, hx1 = 0.06, hy0 = -0.20, hy1 = 0.20;
  const hz0 = 0.17, hz1 = 0.54, hRidge = 0.84;
  b.box(hx0, hy0, hx1, hy1, hz0, hz1, 0, false);
  const ov = 0.06;
  const my = 0.5 * (hy0 + hy1);
  // Overhanging pitched gable roof (ridge along X)
  b.quad(hx0 - ov, hy0 - ov, hz1 - 0.01, hx1 + ov, hy0 - ov, hz1 - 0.01, hx1 + ov, my, hRidge, hx0 - ov, my, hRidge, 1);
  b.quad(hx1 + ov, hy1 + ov, hz1 - 0.01, hx0 - ov, hy1 + ov, hz1 - 0.01, hx0 - ov, my, hRidge, hx1 + ov, my, hRidge, 1);
  // Front & back gable walls (part = 0)
  b.tri(hx1, hy0, hz1, hx1, hy1, hz1, hx1, my, hRidge, 0);
  b.tri(hx0, hy1, hz1, hx0, hy0, hz1, hx0, my, hRidge, 0);

  // 5. Dockside cargo crate on jetty deck (10 tris)
  b.box(0.16, -0.20, 0.32, -0.06, 0.17, 0.31, 1, true);

  // 6. Moored wooden rowboat / fishing skiff floating alongside the jetty (18 tris)
  // Pointed bow at +X, tapered stern at -X, resting at waterline z = 0.01..0.13
  const bx0 = 0.18, bx1 = 0.30, bx2 = 0.52, bx3 = 0.68;
  const byC = 0.31;
  const bwMid = 0.095;
  const bwStern = 0.045;
  const bzBot = 0.01;
  const bzTop = 0.13;
  // Starboard (-Y) outer hull
  b.quad(bx0, byC - bwStern * 0.6, bzBot, bx1, byC - bwMid * 0.72, bzBot, bx1, byC - bwMid, bzTop, bx0, byC - bwStern, bzTop, 1);
  b.quad(bx1, byC - bwMid * 0.72, bzBot, bx2, byC - bwMid * 0.72, bzBot, bx2, byC - bwMid, bzTop, bx1, byC - bwMid, bzTop, 1);
  b.quad(bx2, byC - bwMid * 0.72, bzBot, bx3, byC, bzBot + 0.03, bx3, byC, bzTop + 0.02, bx2, byC - bwMid, bzTop, 1);
  // Port (+Y) outer hull
  b.quad(bx3, byC, bzBot + 0.03, bx2, byC + bwMid * 0.72, bzBot, bx2, byC + bwMid, bzTop, bx3, byC, bzTop + 0.02, 1);
  b.quad(bx2, byC + bwMid * 0.72, bzBot, bx1, byC + bwMid * 0.72, bzBot, bx1, byC + bwMid, bzTop, bx2, byC + bwMid, bzTop, 1);
  b.quad(bx1, byC + bwMid * 0.72, bzBot, bx0, byC + bwStern * 0.6, bzBot, bx0, byC + bwStern, bzTop, bx1, byC + bwMid, bzTop, 1);
  // Stern transom + wooden rowing deck/thwart top
  b.quad(bx0, byC + bwStern * 0.6, bzBot, bx0, byC - bwStern * 0.6, bzBot, bx0, byC - bwStern, bzTop, bx0, byC + bwStern, bzTop, 1);
  b.quad(bx0, byC - bwStern, bzTop - 0.02, bx2, byC - bwMid, bzTop - 0.02, bx2, byC + bwMid, bzTop - 0.02, bx0, byC + bwStern, bzTop - 0.02, 2);
  b.tri(bx2, byC - bwMid, bzTop - 0.02, bx3, byC, bzTop, bx2, byC + bwMid, bzTop - 0.02, 2);

  // 7. Brass mooring lantern finial atop outer finger-pier bollard (4 tris)
  b.frustum(0.70, -0.15, 0.25, 0.37, 0.045, 0.0, 4, 3, Math.PI * 0.25);

  return b.build();
}

/**
 * 3. True 3D Hilltop Timber Mining Headframe Crane & Stone Adit Entrance (157 tris).
 *
 * Local coordinate convention:
 *   - X (`-0.54 .. +0.54`), Y (`-0.46 .. +0.46`)
 *   - Z (`-0.45 .. +1.34`): deep cut-stone hillside retaining terrace extends down to `z = -0.45`
 *
 * Features:
 *   - Deep battered dressed-stone hillside retaining terrace (`z = -0.45..0.06`, `part = 2`)
 *   - Stone & heavy timber mine adit portal with recessed dark tunnel mouth
 *   - 4-leg timber A-frame headframe crane with cross-bracing & angled hoist jib boom (`part = 1`)
 *   - 6-sided iron/brass hoist pulley wheel (`part = 3`), hoist rope & suspended ore bucket
 *   - Stacked cut-stone & ore rubble mound beside the adit portal
 */
export function buildMineCrane3dMesh(): UnitMeshData {
  const b = new SculptBuilder();

  // 1. Deep cut-stone retaining terrace grounding into mountain/hill slopes (z = -0.45..0.06, 10 tris)
  b.box(-0.54, -0.46, 0.54, 0.46, -0.45, 0.06, 2, true);

  // 2. Stone & heavy timber adit mine portal on the upslope (+Y) side (42 tris)
  b.box(-0.36, 0.06, -0.18, 0.42, 0.06, 0.50, 2, true); // Left stone cheek pier
  b.box( 0.18, 0.06,  0.36, 0.42, 0.06, 0.50, 2, true); // Right stone cheek pier
  b.box(-0.38, 0.04,  0.38, 0.42, 0.48, 0.64, 2, true); // Heavy stone portal hood/lintel
  // Recessed dark tunnel back wall facing -Y
  b.quad(-0.18, 0.34, 0.06, 0.18, 0.34, 0.06, 0.18, 0.34, 0.48, -0.18, 0.34, 0.48, 2);
  // Heavy timber front portal crossbeam (part = 1)
  b.box(-0.34, 0.00, 0.34, 0.07, 0.44, 0.52, 1, true);

  // 3. Tall Timber Mining Headframe / A-Frame Hoist Crane on front terrace (56 tris)
  const fx = -0.08;
  const fy = -0.20;
  // 4 converging A-frame timber legs (32 tris)
  b.beam(fx - 0.24, fy - 0.18, 0.06, fx - 0.07, fy - 0.04, 1.06, 0.036, 1);
  b.beam(fx + 0.24, fy - 0.18, 0.06, fx + 0.07, fy - 0.04, 1.06, 0.036, 1);
  b.beam(fx - 0.24, fy + 0.18, 0.06, fx - 0.07, fy + 0.04, 1.06, 0.036, 1);
  b.beam(fx + 0.24, fy + 0.18, 0.06, fx + 0.07, fy + 0.04, 1.06, 0.036, 1);
  // 2 horizontal cross-braces (16 tris)
  b.beam(fx - 0.19, fy - 0.12, 0.52, fx + 0.19, fy - 0.12, 0.52, 0.028, 1);
  b.beam(fx - 0.12, fy, 1.04, fx + 0.12, fy, 1.04, 0.034, 1);
  // Sloped projecting crane hoist jib boom extending toward ore yard (+X, -Y) (8 tris)
  b.beam(fx - 0.02, fy, 0.94, fx + 0.44, fy - 0.06, 1.32, 0.032, 1);

  // 4. 6-sided iron/brass hoist pulley drum at headframe crown (24 tris)
  b.wheelXZ(fx, fy, 1.08, 0.145, 0.035, 6, 3);

  // 5. Suspended hoist cable (6 tris) + iron-banded ore bucket (10 tris)
  const bx = fx + 0.42;
  const by = fy - 0.06;
  b.frustum(bx, by, 0.72, 1.30, 0.016, 0.016, 3, 2);
  b.box(bx - 0.075, by - 0.075, bx + 0.075, by + 0.075, 0.54, 0.72, 3, true);

  // 6. Stacked cut-stone / ore rubble heap beside adit entrance (5 tris)
  b.frustum(0.35, -0.08, 0.06, 0.34, 0.17, 0.0, 5, 2, 0.4);

  return b.build();
}

// ---------- Exact Road ∩ River Intersection & Perpendicular Bridge Anchor Solver ----------

interface IndexedRiverSeg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Smoothed local river flow unit tangent in (lon*cosLat, lat) tangent plane. */
  rvTx: number;
  rvTy: number;
  riverTier: 1 | 2 | 3;
  halfW0: number;
  halfW1: number;
  t0: number;
  t1: number;
  isSeaMouth: boolean;
  estuaryStartT: number;
}

function chaikinSmooth(
  points: ReadonlyArray<readonly [number, number]>,
  passes: number,
): ReadonlyArray<readonly [number, number]> {
  if (passes <= 0 || points.length < 3) return points;
  let pts: Array<[number, number]> = points.map((p) => [p[0], p[1]]);
  for (let pass = 0; pass < passes; pass++) {
    const next: Array<[number, number]> = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngleRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Walks along a polyline backward or forward from `(segIdx, t)` by a target arc distance
 * `targetDistDeg` (clamped at polyline endpoints) to sample clean bank departure points and
 * smoothed road/river tangents immune to single-vertex micro-kinks.
 */
function samplePolylineOffset(
  pts: ReadonlyArray<readonly [number, number]>,
  segIdx: number,
  t: number,
  dir: -1 | 1,
  targetDistDeg: number,
  cosL: number,
): [number, number] {
  let curX = pts[segIdx][0] + t * (pts[segIdx + 1][0] - pts[segIdx][0]);
  let curY = pts[segIdx][1] + t * (pts[segIdx + 1][1] - pts[segIdx][1]);
  let rem = targetDistDeg;

  if (dir < 0) {
    for (let idx = segIdx; idx >= 0; idx--) {
      const tx = pts[idx][0];
      const ty = pts[idx][1];
      const d = Math.hypot((tx - curX) * cosL, ty - curY);
      if (d >= rem && d > 1e-9) {
        const f = rem / d;
        return [curX + (tx - curX) * f, curY + (ty - curY) * f];
      }
      rem -= d;
      curX = tx;
      curY = ty;
    }
    return [pts[0][0], pts[0][1]];
  }

  for (let idx = segIdx + 1; idx < pts.length; idx++) {
    const tx = pts[idx][0];
    const ty = pts[idx][1];
    const d = Math.hypot((tx - curX) * cosL, ty - curY);
    if (d >= rem && d > 1e-9) {
      const f = rem / d;
      return [curX + (tx - curX) * f, curY + (ty - curY) * f];
    }
    rem -= d;
    curX = tx;
    curY = ty;
  }
  const last = pts[pts.length - 1];
  return [last[0], last[1]];
}

const DEFAULT_MIN_CROSSING_SIN = Math.sin(32 * DEG2RAD);

/**
 * Computes exact road-aligned 3D arched bridge anchors strictly at true opposite-bank
 * Road ∩ River crossings:
 *   - Aligns every bridge `yaw` strictly along the smoothed local ROAD tangent (NEVER sideways!).
 *   - Enforces a true opposite-bank crossing gate (`>= 32°` angle to river tangent AND clear
 *     opposite-side bank departure before/after the crossing) so riverbank grazes emit 0 bridges.
 *   - Skips inland lakes & wide open sea mouths and cleanly deduplicates nearby bends.
 */
export function computeRiverCrossingBridges(
  roads: readonly BridgeRoadInput[],
  rivers: readonly BridgeRiverInput[],
  isInsideLakeFn?: ((lon: number, lat: number) => boolean) | null,
  options?: RiverCrossingOptions,
): RiverCrossingBridge[] {
  if (roads.length === 0 || rivers.length === 0) return [];

  const minDedupDistRad = options?.minDedupDistRad ?? 0.0032;
  const minCrossingSin = options?.minCrossingSin ?? DEFAULT_MIN_CROSSING_SIN;
  const smoothRoadPasses = options?.smoothRoadPasses ?? 0;
  const smoothRiverPasses = options?.smoothRiverPasses ?? 0;
  const cellDeg = 0.35;

  // 1. Build spatial-hash index of all river segments with smoothed local flow tangents
  const cells = new Map<number, IndexedRiverSeg[]>();
  const keyOf = (cx: number, cy: number): number => (cx + 2048) * 8192 + (cy + 2048);

  for (let ri = 0; ri < rivers.length; ri++) {
    const rv = rivers[ri];
    const pts = chaikinSmooth(rv.points, smoothRiverPasses);
    const n = pts.length;
    if (n < 2) continue;

    const tier: 1 | 2 | 3 = rv.tier ?? 2;
    const baseHalfW = tier === 3 ? 0.00054 : tier === 2 ? 0.00038 : 0.00024;
    const widths = rv.widths;
    const wLen = widths ? widths.length : 0;
    const isSeaMouth = Boolean(rv.isSeaMouth);
    const estuaryStartT = rv.estuaryStartT ?? 0.92;

    const sampleHalfW = (t: number): number => {
      let prof = 1.0;
      if (widths && wLen >= 2) {
        const wf = t * (wLen - 1);
        const wi = Math.min(wLen - 2, Math.floor(wf));
        const frac = wf - wi;
        prof = (widths[wi] ?? 1.0) * (1 - frac) + (widths[wi + 1] ?? 1.0) * frac;
      } else if (widths && wLen === 1) {
        prof = widths[0] ?? 1.0;
      }
      const hydro = 0.26 + 0.74 * Math.pow(t, 0.65);
      return baseHalfW * prof * hydro;
    };

    for (let i = 0; i < n - 1; i++) {
      const ax = pts[i][0];
      const ay = pts[i][1];
      const bx = pts[i + 1][0];
      const by = pts[i + 1][1];
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) {
        continue;
      }
      if (Math.hypot(bx - ax, by - ay) < 1e-7) continue;

      const midLat = 0.5 * (ay + by);
      const cosMid = Math.max(0.28, Math.cos(midLat * DEG2RAD));
      const rvPrev = samplePolylineOffset(pts, i, 0.5, -1, 0.035, cosMid);
      const rvNext = samplePolylineOffset(pts, i, 0.5, 1, 0.035, cosMid);
      let rvTx = (rvNext[0] - rvPrev[0]) * cosMid;
      let rvTy = rvNext[1] - rvPrev[1];
      let rvTLen = Math.hypot(rvTx, rvTy);
      if (rvTLen < 1e-8) {
        rvTx = (bx - ax) * cosMid;
        rvTy = by - ay;
        rvTLen = Math.hypot(rvTx, rvTy) || 1;
      }
      rvTx /= rvTLen;
      rvTy /= rvTLen;

      const t0 = i / (n - 1);
      const t1 = (i + 1) / (n - 1);
      const seg: IndexedRiverSeg = {
        ax,
        ay,
        bx,
        by,
        rvTx,
        rvTy,
        riverTier: tier,
        halfW0: sampleHalfW(t0),
        halfW1: sampleHalfW(t1),
        t0,
        t1,
        isSeaMouth,
        estuaryStartT,
      };

      const minCx = Math.floor(Math.min(ax, bx) / cellDeg);
      const maxCx = Math.floor(Math.max(ax, bx) / cellDeg);
      const minCy = Math.floor(Math.min(ay, by) / cellDeg);
      const maxCy = Math.floor(Math.max(ay, by) / cellDeg);

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const k = keyOf(cx, cy);
          let bucket = cells.get(k);
          if (!bucket) {
            bucket = [];
            cells.set(k, bucket);
          }
          bucket.push(seg);
        }
      }
    }
  }

  if (cells.size === 0) return [];

  // 2. Intersect every road segment strictly against nearby river segments
  const candidates: Array<RiverCrossingBridge & { priority: number }> = [];
  const visitedSegs = new Set<IndexedRiverSeg>();

  for (let rdi = 0; rdi < roads.length; rdi++) {
    const rd = roads[rdi];
    const pts = chaikinSmooth(rd.points, smoothRoadPasses);
    const n = pts.length;
    if (n < 2) continue;
    const roadTier: 0 | 1 | 2 | 3 = rd.tier ?? 1;

    for (let i = 0; i < n - 1; i++) {
      const ax = pts[i][0];
      const ay = pts[i][1];
      const bx = pts[i + 1][0];
      const by = pts[i + 1][1];
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) {
        continue;
      }

      const rx = bx - ax;
      const ry = by - ay;
      if (rx * rx + ry * ry < 1e-14) continue;

      const rdMinX = Math.min(ax, bx);
      const rdMaxX = Math.max(ax, bx);
      const rdMinY = Math.min(ay, by);
      const rdMaxY = Math.max(ay, by);

      const minCx = Math.floor(rdMinX / cellDeg);
      const maxCx = Math.floor(rdMaxX / cellDeg);
      const minCy = Math.floor(rdMinY / cellDeg);
      const maxCy = Math.floor(rdMaxY / cellDeg);

      visitedSegs.clear();

      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const bucket = cells.get(keyOf(cx, cy));
          if (!bucket) continue;

          for (let j = 0; j < bucket.length; j++) {
            const rvSeg = bucket[j];
            if (visitedSegs.has(rvSeg)) continue;
            visitedSegs.add(rvSeg);

            // Fast AABB reject
            if (
              Math.max(rvSeg.ax, rvSeg.bx) < rdMinX ||
              Math.min(rvSeg.ax, rvSeg.bx) > rdMaxX ||
              Math.max(rvSeg.ay, rvSeg.by) < rdMinY ||
              Math.min(rvSeg.ay, rvSeg.by) > rdMaxY
            ) {
              continue;
            }

            const sx = rvSeg.bx - rvSeg.ax;
            const sy = rvSeg.by - rvSeg.ay;
            const denom = rx * sy - ry * sx;
            if (Math.abs(denom) < 1e-12) continue;

            const qpx = rvSeg.ax - ax;
            const qpy = rvSeg.ay - ay;
            const t = (qpx * sy - qpy * sx) / denom;
            const u = (qpx * ry - qpy * rx) / denom;

            if (t < 0 || t > 1 || u < 0 || u > 1) continue;

            const lon = ax + t * rx;
            const lat = ay + t * ry;

            // Skip crossings inside lakes or wide open sea-mouth estuaries
            if (isInsideLakeFn && isInsideLakeFn(lon, lat)) continue;
            const riverT = rvSeg.t0 + u * (rvSeg.t1 - rvSeg.t0);
            if (rvSeg.isSeaMouth && riverT > Math.max(rvSeg.estuaryStartT + 0.04, 0.96)) {
              continue;
            }

            // Compute smoothed local ROAD tangent & bank departure samples in East-North tangent plane
            const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
            const localHalfW = rvSeg.halfW0 + u * (rvSeg.halfW1 - rvSeg.halfW0);
            const bankProbeDeg = Math.max(0.045, localHalfW * RAD2DEG * 2.4);

            const pBefore = samplePolylineOffset(pts, i, t, -1, bankProbeDeg, cosL);
            const pAfter = samplePolylineOffset(pts, i, t, 1, bankProbeDeg, cosL);

            // Smoothed road tangent strictly drives bridge yaw (NEVER sideways across the road!)
            let rdEx = (pAfter[0] - pBefore[0]) * cosL;
            let rdNy = pAfter[1] - pBefore[1];
            let rdLen = Math.hypot(rdEx, rdNy);
            if (rdLen < 1e-8) {
              rdEx = rx * cosL;
              rdNy = ry;
              rdLen = Math.hypot(rdEx, rdNy);
            }
            if (rdLen < 1e-9) continue;
            const rdTx = rdEx / rdLen;
            const rdTy = rdNy / rdLen;

            // Check crossing angle against BOTH local river segment and smoothed river tangent (>= 32 deg)
            const segRvEx = sx * cosL;
            const segRvNy = sy;
            const segRvLen = Math.hypot(segRvEx, segRvNy);
            if (segRvLen < 1e-9) continue;
            const sinSegCross = Math.abs((rdTx * segRvNy - rdTy * segRvEx) / segRvLen);
            const sinSmoothCross = Math.abs(rdTx * rvSeg.rvTy - rdTy * rvSeg.rvTx);
            const sinCross = Math.min(sinSegCross, sinSmoothCross);
            if (sinCross < minCrossingSin) continue;

            // True Opposite-Bank Gate: verify road approaches from one bank & exits cleanly onto the opposite bank
            // (rejects shallow valley-road dips that brush the river and curve back onto the same bank!)
            const rvNx = -rvSeg.rvTy;
            const rvNyPerp = rvSeg.rvTx;
            const sideBefore = ((pBefore[0] - lon) * cosL) * rvNx + (pBefore[1] - lat) * rvNyPerp;
            const sideAfter = ((pAfter[0] - lon) * cosL) * rvNx + (pAfter[1] - lat) * rvNyPerp;
            if (sideBefore * sideAfter >= 0) continue;

            const minBankClearRad = Math.max(localHalfW * 0.45, 0.00018);
            if (Math.min(Math.abs(sideBefore), Math.abs(sideAfter)) * DEG2RAD < minBankClearRad) {
              continue;
            }

            // Also verify outer bank samples (~2x further along road) stay on opposite sides (no U-turn graze)
            const pFarBefore = samplePolylineOffset(pts, i, t, -1, bankProbeDeg * 2.0, cosL);
            const pFarAfter = samplePolylineOffset(pts, i, t, 1, bankProbeDeg * 2.0, cosL);
            const farSideBefore = ((pFarBefore[0] - lon) * cosL) * rvNx + (pFarBefore[1] - lat) * rvNyPerp;
            const farSideAfter = ((pFarAfter[0] - lon) * cosL) * rvNx + (pFarAfter[1] - lat) * rvNyPerp;
            if (farSideBefore * farSideAfter >= 0) continue;

            // Align bridge strictly along the ROAD tangent!
            const yaw = normalizeAngleRad(Math.atan2(rdTy, rdTx));

            // Adjust span width gently for oblique crossings so abutments seat squarely on both banks
            const spanWidth = clamp((localHalfW * 2.55) / Math.max(0.56, sinCross), 0.00088, 0.00255);

            candidates.push({
              lon,
              lat,
              spanWidth,
              yaw,
              riverTier: rvSeg.riverTier,
              roadTier,
              priority: roadTier * 4 + rvSeg.riverTier,
            });
          }
        }
      }
    }
  }

  if (candidates.length === 0) return [];

  // 3. Deterministic priority-ordered deduplication (keeps major highway/major river bridge cleanly)
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.lon !== b.lon) return a.lon - b.lon;
    return a.lat - b.lat;
  });

  const accepted: RiverCrossingBridge[] = [];
  const acceptCellDeg = Math.max(0.08, minDedupDistRad * RAD2DEG * 2.0);
  const acceptGrid = new Map<number, RiverCrossingBridge[]>();

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const cosL = Math.max(0.28, Math.cos(c.lat * DEG2RAD));
    const cx = Math.floor(c.lon / acceptCellDeg);
    const cy = Math.floor(c.lat / acceptCellDeg);
    let duplicate = false;

    for (let dx = -1; dx <= 1 && !duplicate; dx++) {
      for (let dy = -1; dy <= 1 && !duplicate; dy++) {
        const bucket = acceptGrid.get(keyOf(cx + dx, cy + dy));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const prev = bucket[k];
          const dLon = (c.lon - prev.lon) * cosL;
          const dLat = c.lat - prev.lat;
          const distRad = Math.hypot(dLon, dLat) * DEG2RAD;
          const minSep = Math.max(minDedupDistRad, (c.spanWidth + prev.spanWidth) * 0.85);
          if (distRad < minSep) {
            duplicate = true;
            break;
          }
        }
      }
    }

    if (duplicate) continue;

    const item: RiverCrossingBridge = {
      lon: c.lon,
      lat: c.lat,
      spanWidth: c.spanWidth,
      yaw: c.yaw,
      riverTier: c.riverTier,
      roadTier: c.roadTier,
    };
    accepted.push(item);

    const k = keyOf(cx, cy);
    let bucket = acceptGrid.get(k);
    if (!bucket) {
      bucket = [];
      acceptGrid.set(k, bucket);
    }
    bucket.push(item);
  }

  return accepted;
}

// ---------- 14-Float Instance Buffer Packers (matching CITY_VS / mapProps3d.ts 1:1) ----------

/**
 * Packs arched stone river bridges into the exact 14-float WebGL2 CITY_VS instance layout:
 *   `[lon, lat, scaleX, scaleY, scaleZ, yaw, roofMode=3, hasFinial=0, wallR, wallG, wallB, roofR, roofG, roofB]`
 */
export function packBridgeInstances(bridges: readonly RiverCrossingBridge[]): Float32Array {
  const out = new Float32Array(bridges.length * BRIDGE_DOCK_INST_FLOATS);
  let o = 0;
  for (let i = 0; i < bridges.length; i++) {
    const br = bridges[i];
    const warmMed = br.lat < 45.0;
    const sc = br.spanWidth;
    out[o++] = br.lon;
    out[o++] = br.lat;
    out[o++] = sc * 1.15;
    out[o++] = sc * 0.82;
    out[o++] = Math.min(sc * 0.24, 0.00046);
    out[o++] = br.yaw;
    out[o++] = 3.0; // roofMode=3 disables roof tiles on cobblestone deck (part=1)
    out[o++] = 0.0;
    // Warm sunlit weathered golden-limestone / French tuffeau sandstone parapets & arch (part=2)
    out[o++] = warmMed ? 0.96 : 0.91;
    out[o++] = warmMed ? 0.89 : 0.84;
    out[o++] = warmMed ? 0.74 : 0.71;
    // Sunlit warm buff-sandstone cobblestone road deck blending smoothly with carriage highways (part=1)
    out[o++] = warmMed ? 0.86 : 0.81;
    out[o++] = warmMed ? 0.78 : 0.74;
    out[o++] = warmMed ? 0.63 : 0.61;
  }
  return out;
}

/**
 * Packs Tier 3 iron/stone railway viaducts into the 14-float CITY_VS instance layout.
 */
export function packRailViaductInstances(bridges: readonly RiverCrossingBridge[]): Float32Array {
  const out = new Float32Array(bridges.length * BRIDGE_DOCK_INST_FLOATS);
  let o = 0;
  for (let i = 0; i < bridges.length; i++) {
    const br = bridges[i];
    const sc = br.spanWidth;
    out[o++] = br.lon;
    out[o++] = br.lat;
    out[o++] = sc * 1.24;
    out[o++] = sc * 0.78;
    out[o++] = Math.min(sc * 0.30, 0.00056);
    out[o++] = br.yaw;
    out[o++] = 3.0;
    out[o++] = 0.0;
    // Weathered masonry pier sandstone-slate (part=2)
    out[o++] = 0.56;
    out[o++] = 0.53;
    out[o++] = 0.49;
    // Crushed granite ballast deck (part=1)
    out[o++] = 0.48;
    out[o++] = 0.45;
    out[o++] = 0.41;
  }
  return out;
}

/**
 * Packs Tier 1 minor-stream stone ford causeways into the 14-float CITY_VS instance layout.
 */
export function packFordCausewayInstances(bridges: readonly RiverCrossingBridge[]): Float32Array {
  const out = new Float32Array(bridges.length * BRIDGE_DOCK_INST_FLOATS);
  let o = 0;
  for (let i = 0; i < bridges.length; i++) {
    const br = bridges[i];
    const warmMed = br.lat < 45.0;
    const sc = Math.max(0.00062, br.spanWidth * 0.85);
    out[o++] = br.lon;
    out[o++] = br.lat;
    out[o++] = sc * 1.05;
    out[o++] = sc * 0.88;
    out[o++] = Math.min(sc * 0.16, 0.00028);
    out[o++] = br.yaw;
    out[o++] = 3.0;
    out[o++] = 0.0;
    // Wet mossy limestone bollard & footing (part=2)
    out[o++] = warmMed ? 0.78 : 0.70;
    out[o++] = warmMed ? 0.74 : 0.67;
    out[o++] = warmMed ? 0.64 : 0.59;
    // Wet cobble splashway (part=1)
    out[o++] = warmMed ? 0.66 : 0.60;
    out[o++] = warmMed ? 0.61 : 0.56;
    out[o++] = warmMed ? 0.51 : 0.48;
  }
  return out;
}

/**
 * Packs wooden riverside / coastal fishing wharves into the exact 14-float CITY_VS instance layout.
 */
export function packRiverWharfInstances(anchors: readonly RiverWharfAnchor[]): Float32Array {
  const out = new Float32Array(anchors.length * BRIDGE_DOCK_INST_FLOATS);
  let o = 0;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const warmMed = a.lat < 45.0;
    out[o++] = a.lon;
    out[o++] = a.lat;
    out[o++] = a.scale * 1.15 * 0.75;
    out[o++] = a.scale * 1.15 * 0.75;
    out[o++] = a.scale * 0.48 * 0.75;
    out[o++] = a.yaw;
    out[o++] = 0.0; // roofMode=0 keeps pitched shingle roof & half-timber boathouse trim
    out[o++] = 0.0;
    // Weathered plaster/timber boathouse wall
    out[o++] = warmMed ? 0.82 : 0.70;
    out[o++] = warmMed ? 0.74 : 0.60;
    out[o++] = warmMed ? 0.61 : 0.48;
    // Weathered oak plank jetty, boat hull & boathouse thatch/shingles
    out[o++] = warmMed ? 0.62 : 0.46;
    out[o++] = warmMed ? 0.42 : 0.34;
    out[o++] = warmMed ? 0.27 : 0.22;
  }
  return out;
}

/**
 * Packs hilltop timber mine cranes & stone adit entrances into the exact 14-float CITY_VS instance layout.
 */
export function packMineCraneInstances(anchors: readonly MineCraneAnchor[]): Float32Array {
  const out = new Float32Array(anchors.length * BRIDGE_DOCK_INST_FLOATS);
  let o = 0;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    out[o++] = a.lon;
    out[o++] = a.lat;
    out[o++] = a.scale;
    out[o++] = a.scale;
    out[o++] = a.scale * 1.15;
    out[o++] = a.yaw;
    out[o++] = 3.0; // roofMode=3 renders clean solid weathered oak timber crane beams without house tiles
    out[o++] = 0.0;
    // Mountain granite stone retaining terrace & adit portal
    out[o++] = 0.60;
    out[o++] = 0.57;
    out[o++] = 0.52;
    // Warm heavy oak mining headframe timber
    out[o++] = 0.50;
    out[o++] = 0.35;
    out[o++] = 0.21;
  }
  return out;
}
