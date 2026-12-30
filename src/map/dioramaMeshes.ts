/**
 * Sculpted Low-Poly 3D Diorama Mesh Library for Sovereign Atlas (Total War: Warhammer III Pattern).
 *
 * All city archetypes share the exact 7-float vertex layout:
 *   [x, y, z, nx, ny, nz, part]
 *   part = 0: Exterior Trim-Sheet architectural wall
 *   part = 1: Pitched / conical / domed roof tile surface
 *   part = 2: Dressed ashlar stone foundation / curtain wall / bastion / chimney masonry
 *   part = 3: Gilded finial / spire crown / lantern beacon
 *   part = 4: Terrain-draped ground shadow & painted cobblestone city skirt decal
 *
 * All buildings, cathedrals, bastions, and towers carry compact downward stone retaining plinths
 * (`z = -0.26..0.0`, `part = 2`) so hillside towns terrace naturally into slopes with ZERO floating
 * corners and zero tall vertical stilt cliffs on steep Alpine slopes.
 */

export const CITY_UNIT_FLOATS = 7;
export const TREE_UNIT_FLOATS = 7;

export interface UnitMeshData {
  data: Float32Array;
  vertCount: number;
}

class MeshBuilder {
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

  /** Extruded rectangular box (4 walls + optional cap). */
  box(
    x0: number, y0: number, x1: number, y1: number,
    z0: number, z1: number,
    part: number,
    withTop = false,
  ): void {
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, part); // South (-Y)
    this.quad(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, part); // East (+X)
    this.quad(x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1, part); // North (+Y)
    this.quad(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, part); // West (-X)
    if (withTop) {
      this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, part);
    }
  }

  /**
   * Battered cut-stone retaining plinth extending cleanly into slopes (`z0 = -0.26..z1`).
   * Bottom footprint flares slightly outward (`batter`) to grip steep European hillsides.
   */
  plinth(
    x0: number, y0: number, x1: number, y1: number,
    z0: number, z1: number,
    batter = 0.03,
    withTop = false,
  ): void {
    const bx0 = x0 - batter, bx1 = x1 + batter;
    const by0 = y0 - batter, by1 = y1 + batter;
    this.quad(bx0, by0, z0, bx1, by0, z0, x1, y0, z1, x0, y0, z1, 2);
    this.quad(bx1, by0, z0, bx1, by1, z0, x1, y1, z1, x1, y0, z1, 2);
    this.quad(bx1, by1, z0, bx0, by1, z0, x0, y1, z1, x1, y1, z1, 2);
    this.quad(bx0, by1, z0, bx0, by0, z0, x0, y0, z1, x0, y1, z1, 2);
    if (withTop) {
      this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 2);
    }
  }

  /** Steep overhanging hipped/gabled European roof along X or Y ridge axis. */
  pitchedRoof(
    x0: number, y0: number, x1: number, y1: number,
    zBase: number, zRidge: number,
    ridgeAlongX: boolean,
    overhang = 0.08,
    hipInset = 0.08,
    part = 1,
    gableWallPart?: number,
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
      const endPart = gableWallPart !== undefined && hipInset <= 0.02 ? gableWallPart : part;
      this.tri(ex1, ey0, zBase, ex1, ey1, zBase, rx1, my, zRidge, endPart);
      this.tri(ex0, ey1, zBase, ex0, ey0, zBase, rx0, my, zRidge, endPart);
    } else {
      const ry0 = Math.min(my, y0 + (y1 - y0) * hipInset);
      const ry1 = Math.max(my, y1 - (y1 - y0) * hipInset);
      this.quad(ex0, ey1, zBase, ex0, ey0, zBase, mx, ry0, zRidge, mx, ry1, zRidge, part);
      this.quad(ex1, ey0, zBase, ex1, ey1, zBase, mx, ry1, zRidge, mx, ry0, zRidge, part);
      const endPart = gableWallPart !== undefined && hipInset <= 0.02 ? gableWallPart : part;
      this.tri(ex0, ey0, zBase, ex1, ey0, zBase, mx, ry0, zRidge, endPart);
      this.tri(ex1, ey1, zBase, ex0, ey1, zBase, mx, ry1, zRidge, endPart);
    }
  }

  /** Compact pitched attic dormer poking cleanly out of a South-facing (-Y) roof slope (11 tris). */
  southDormer(
    cx: number, yFront: number,
    hw: number, depth: number,
    z0: number, z1: number, zPeak: number,
  ): void {
    // Front wall & triangular gable
    this.quad(cx - hw, yFront, z0, cx + hw, yFront, z0, cx + hw, yFront, z1, cx - hw, yFront, z1, 0);
    this.tri(cx - hw, yFront, z1, cx + hw, yFront, z1, cx, yFront, zPeak, 0);
    // East & West dormer cheeks
    this.quad(cx + hw, yFront, z0, cx + hw, yFront + depth, z0, cx + hw, yFront + depth, z1, cx + hw, yFront, z1, 0);
    this.quad(cx - hw, yFront + depth, z0, cx - hw, yFront, z0, cx - hw, yFront, z1, cx - hw, yFront + depth, z1, 0);
    // Overhanging mini gable roof
    const ov = 0.025;
    this.quad(cx + hw + ov, yFront - ov, z1 - 0.01, cx + hw + ov, yFront + depth, z1 - 0.01, cx, yFront + depth, zPeak, cx, yFront - ov, zPeak, 1);
    this.quad(cx - hw - ov, yFront + depth, z1 - 0.01, cx - hw - ov, yFront - ov, z1 - 0.01, cx, yFront - ov, zPeak, cx, yFront + depth, zPeak, 1);
  }

  /** Compact pitched attic dormer poking cleanly out of a West-facing (-X) roof slope (11 tris). */
  westDormer(
    xFront: number, cy: number,
    hd: number, depth: number,
    z0: number, z1: number, zPeak: number,
  ): void {
    // Front wall (-X) & triangular gable
    this.quad(xFront, cy + hd, z0, xFront, cy - hd, z0, xFront, cy - hd, z1, xFront, cy + hd, z1, 0);
    this.tri(xFront, cy + hd, z1, xFront, cy - hd, z1, xFront, cy, zPeak, 0);
    // South (-Y) & North (+Y) dormer cheeks
    this.quad(xFront, cy - hd, z0, xFront + depth, cy - hd, z0, xFront + depth, cy - hd, z1, xFront, cy - hd, z1, 0);
    this.quad(xFront + depth, cy + hd, z0, xFront, cy + hd, z0, xFront, cy + hd, z1, xFront + depth, cy + hd, z1, 0);
    // Overhanging mini gable roof
    const ov = 0.025;
    this.quad(xFront - ov, cy - hd - ov, z1 - 0.01, xFront + depth, cy - hd - ov, z1 - 0.01, xFront + depth, cy, zPeak, xFront - ov, cy, zPeak, 1);
    this.quad(xFront + depth, cy + hd + ov, z1 - 0.01, xFront - ov, cy + hd + ov, z1 - 0.01, xFront - ov, cy, zPeak, xFront + depth, cy, zPeak, 1);
  }

  /** Polygonal tower cylinder + optional conical roof & finial. */
  turret(
    cx: number, cy: number,
    rBot: number, rTop: number,
    z0: number, z1: number,
    sides: number,
    wallPart: number,
    roofZ?: number,
    finialZ?: number,
    roofOverhang = 1.20,
    rotOffset = 0,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a0 = rotOffset + (i * Math.PI * 2) / sides;
      const a1 = rotOffset + ((i + 1) * Math.PI * 2) / sides;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      this.quad(
        cx + c0 * rBot, cy + s0 * rBot, z0,
        cx + c1 * rBot, cy + s1 * rBot, z0,
        cx + c1 * rTop, cy + s1 * rTop, z1,
        cx + c0 * rTop, cy + s0 * rTop, z1,
        wallPart,
      );
      if (roofZ !== undefined) {
        const rr = rTop * roofOverhang;
        this.tri(
          cx + c0 * rr, cy + s0 * rr, z1,
          cx + c1 * rr, cy + s1 * rr, z1,
          cx, cy, roofZ,
          1,
        );
      }
      if (finialZ !== undefined && roofZ !== undefined) {
        const fr = rTop * 0.24;
        const fz0 = roofZ - (roofZ - z1) * 0.12;
        this.tri(
          cx + c0 * fr, cy + s0 * fr, fz0,
          cx + c1 * fr, cy + s1 * fr, fz0,
          cx, cy, finialZ,
          3,
        );
      }
    }
  }

  /**
   * Angular Vauban / trace-italienne projecting stone corner bastion with battered
   * glacis foundation (`zBot = -0.55`), vertical rampart faces, and flat parapet cap.
   */
  angularBastion(
    ux: number, uy: number,
    rBase: number,
    flankHalfW: number,
    shoulderHalfW: number,
    projMid: number,
    projTip: number,
    zBot: number,
    zGlacis: number,
    zTop: number,
  ): void {
    // Tangent +90 deg CCW from outward unit vector (ux, uy)
    const tx = -uy;
    const ty = ux;
    const pts: Array<[number, number]> = [
      [ux * rBase - tx * flankHalfW, uy * rBase - ty * flankHalfW],
      [ux * (rBase + projMid) - tx * shoulderHalfW, uy * (rBase + projMid) - ty * shoulderHalfW],
      [ux * (rBase + projTip), uy * (rBase + projTip)],
      [ux * (rBase + projMid) + tx * shoulderHalfW, uy * (rBase + projMid) + ty * shoulderHalfW],
      [ux * rBase + tx * flankHalfW, uy * rBase + ty * flankHalfW],
    ];
    const glacisScale = 1.07;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      // Sloped lower glacis foundation dropping to zBot = -0.55
      this.quad(
        ax * glacisScale, ay * glacisScale, zBot,
        bx * glacisScale, by * glacisScale, zBot,
        bx, by, zGlacis,
        ax, ay, zGlacis,
        2,
      );
      // Crisp upper ashlar rampart face
      this.quad(ax, ay, zGlacis, bx, by, zGlacis, bx, by, zTop, ax, ay, zTop, 2);
    }
    // Flat stone parapet bastion deck (3 triangles fan from base center)
    const cx = ux * rBase;
    const cy = uy * rBase;
    for (let i = 0; i < pts.length - 1; i++) {
      this.tri(cx, cy, zTop, pts[i][0], pts[i][1], zTop, pts[i + 1][0], pts[i + 1][1], zTop, 2);
    }
  }

  /** 4x4 terrain-draped ground decal grid (part = 4) for shadows & painted city skirts. */
  groundDecal(ext = 1.25, z = -0.40): void {
    const g = 4;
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
 * Mesh 0 — Sculpted L-Wing European Courtyard Townhouse (~142 tris).
 * Compact stepped cut-stone retaining plinth (`z = -0.26..0.06`), steep overhanging gables,
 * perpendicular cross-gable courtyard wing, enclosed stone courtyard garden wall,
 * pitched attic dormers on both wings, and capped dressed-stone chimney stack!
 */
export function buildTownhouseUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();

  // Compact battered stone retaining plinths (z = -0.26..0.06) gripping hillsides without tall stilt cliffs
  b.plinth(-0.52, -0.46, 0.52, 0.14, -0.26, 0.06, 0.035, true);
  b.plinth(-0.50,  0.08, 0.10, 0.52, -0.26, 0.06, 0.032, true);

  // Main street-facing hall + steep overhanging European pitched gable roof
  b.box(-0.50, -0.44, 0.50, 0.12, 0.04, 1.04, 0);
  b.pitchedRoof(-0.50, -0.44, 0.50, 0.12, 1.04, 1.82, true, 0.085, 0.08, 1);

  // Street-facing pitched roof dormer poking cleanly through the main front roof slope
  b.southDormer(-0.10, -0.37, 0.11, 0.22, 1.12, 1.38, 1.56);

  // Perpendicular L-wing courtyard annex + steep cross-gable roof
  b.box(-0.48, 0.08, 0.08, 0.50, 0.04, 0.90, 0);
  b.pitchedRoof(-0.48, 0.08, 0.08, 0.50, 0.90, 1.58, false, 0.075, 0.08, 1);

  // Side dormer on the L-wing West roof plane
  b.westDormer(-0.42, 0.30, 0.09, 0.20, 0.98, 1.22, 1.38);

  // Low enclosed stone courtyard garden wall closing the L-wing notch (medieval urban block feel!)
  b.box(0.08, 0.36, 0.48, 0.48, -0.26, 0.44, 2, true);
  b.box(0.38, 0.12, 0.48, 0.36, -0.26, 0.44, 2, true);

  // Dressed-stone chimney stack with flared masonry cap rising above main ridge
  b.box(0.22, -0.28, 0.36, -0.14, 1.12, 1.92, 2, true);
  b.box(0.20, -0.30, 0.38, -0.12, 1.90, 1.97, 2, true);

  // Terrain-draped SE cast shadow & cobblestone courtyard contact decal
  b.groundDecal(1.25, -0.40);

  return b.build();
}

/**
 * Mesh 1 — Heroic Buttressed Cruciform Cathedral / Basilica / Citadel (~222 tris).
 * Stepped cut-stone retaining terrace (`z = -0.26..0.08`), buttressed vaulted nave,
 * intersecting North-South transept, polygonal East choir apse, twin West Gothic bell towers
 * with slender spires & gilded crosses, and central crossing octagonal drum + cupola
 * (preserving `lp.x > -0.20 && lp.z > 1.10` for `CITY_VS` domed basilica morph!).
 */
export function buildCathedralLandmarkMesh(): UnitMeshData {
  const b = new MeshBuilder();

  // Grand double-stepped ashlar retaining terrace (`z = -0.26..0.08`)
  b.plinth(-0.64, -0.54, 0.64, 0.54, -0.26, 0.00, 0.045, true);
  b.box(-0.58, -0.48, 0.58, 0.48, 0.00, 0.08, 2, true);

  // Vaulted main cruciform nave (East-West axis) + steep ridge roof
  b.box(-0.52, -0.23, 0.50, 0.23, 0.07, 1.08, 0);
  b.pitchedRoof(-0.52, -0.23, 0.50, 0.23, 1.08, 1.74, true, 0.07, 0.06, 1);

  // 4 sculpted Gothic stone flying-buttress piers flanking the nave walls
  for (const bx of [-0.26, 0.32]) {
    b.box(bx - 0.045, -0.33, bx + 0.045, -0.22, -0.26, 0.92, 2, true);
    b.box(bx - 0.045,  0.22, bx + 0.045,  0.33, -0.26, 0.92, 2, true);
  }

  // Intersecting North-South transept arms + cross-gable steep roof
  b.box(-0.14, -0.46, 0.24, 0.46, 0.07, 0.98, 0);
  b.pitchedRoof(-0.14, -0.46, 0.24, 0.46, 0.98, 1.62, false, 0.06, 0.06, 1);

  // Polygonal East choir apse (+X) with conical slate/terracotta apse cap
  b.turret(0.48, 0.0, 0.22, 0.21, -0.26, 0.88, 6, 0, 1.32, undefined, 1.14);

  // Twin West-front Gothic bell towers (x = -0.44) with belfry stone collars, tall spires & gilded finials
  for (const ty of [-0.24, 0.24]) {
    b.turret(-0.44, ty, 0.145, 0.13, 0.07, 1.56, 4, 0, 2.38, 2.66, 1.18, Math.PI * 0.25);
    b.box(-0.57, ty - 0.13, -0.31, ty + 0.13, 1.48, 1.57, 2, true);
  }

  // Central crossing octagonal lantern drum + tiered cupola dome + golden spire finial
  // Stays strictly within (lp.x > -0.20, lp.z > 1.10) so CITY_VS `roofMode == 2` domed basilica morph expands cleanly!
  b.turret(0.05, 0.0, 0.22, 0.19, 1.14, 1.66, 8, 2, 2.22, 2.54, 1.16);

  // Grand cathedral square cobblestone & shadow decal
  b.groundDecal(1.30, -0.42);

  return b.build();
}

/**
 * Mesh 2 — Crisp Vauban / Medieval Fortress Bastion Curtain Wall Ring (~414 tris full / ~276 coastal).
 * Features compact downward glacis retaining foundations (`z = -0.26`), crenelated stone curtain walls,
 * projecting angular Vauban corner bastions + watch turrets, primary arched gatehouse facing +Y
 * (plus secondary south postern gate on inland full rings), and open harbor arc with twin
 * sea-battery towers when `openCoastArc = true`.
 */
export function buildFortressWallRingMesh(openCoastArc = false): UnitMeshData {
  const b = new MeshBuilder();
  const sides = 8;
  const rInner = 0.460;
  const rOuter = 0.525;
  const rGlacis = 0.585;
  const zBot = -0.26;
  const zGlacis = 0.36;
  const zWall = 0.76;

  // Coastal C-ring omits the 3 sea-facing spans (indices 4, 5, 6 -> symmetric 135 deg arc centered on -Y)
  const skipSeg = (idx: number): boolean => openCoastArc && (idx === 4 || idx === 5 || idx === 6);

  // Subtle organic medieval plan asymmetry around the bastion ring
  const ringR = (idx: number): number => {
    const k = ((idx * 17 + (openCoastArc ? 5 : 1)) % 8) / 8;
    return 0.945 + Math.sin(k * Math.PI * 2 + 0.7) * 0.055;
  };

  for (let i = 0; i < sides; i++) {
    const a0 = (i * Math.PI * 2) / sides + Math.PI / 8;
    const a1 = ((i + 1) * Math.PI * 2) / sides + Math.PI / 8;
    const rm0 = ringR(i);
    const rm1 = ringR((i + 1) % sides);
    const u0x = Math.cos(a0), u0y = Math.sin(a0);
    const c0 = u0x * rm0, s0 = u0y * rm0;
    const c1 = Math.cos(a1) * rm1, s1 = Math.sin(a1) * rm1;

    if (!skipSeg(i)) {
      const isMainGate = i === 1;
      const isSouthGate = !openCoastArc && i === 5;
      if (isMainGate || isSouthGate) {
        // Arched Gatehouse Passage (primary +Y gate or secondary -Y postern):
        // Flanking stone bastion shoulders + projecting barbican arch lintel leaving road corridor open!
        const t0 = isMainGate ? 0.28 : 0.32;
        const t1 = 1.0 - t0;
        const mx0 = c0 * (1 - t0) + c1 * t0, my0 = s0 * (1 - t0) + s1 * t0;
        const mx1 = c0 * (1 - t1) + c1 * t1, my1 = s0 * (1 - t1) + s1 * t1;
        const zLintelBot = isMainGate ? zWall * 0.62 : zWall * 0.56;
        const zLintelTop = isMainGate ? zWall * 1.18 : zWall * 1.04;

        // Outer flanking shoulders down to zBot = -0.55
        b.quad(c0 * rOuter, s0 * rOuter, zBot, mx0 * rOuter, my0 * rOuter, zBot, mx0 * rOuter, my0 * rOuter, zWall, c0 * rOuter, s0 * rOuter, zWall, 2);
        b.quad(mx1 * rOuter, my1 * rOuter, zBot, c1 * rOuter, s1 * rOuter, zBot, c1 * rOuter, s1 * rOuter, zWall, mx1 * rOuter, my1 * rOuter, zWall, 2);
        // Inner flanking shoulders
        b.quad(mx0 * rInner, my0 * rInner, zBot, c0 * rInner, s0 * rInner, zBot, c0 * rInner, s0 * rInner, zWall, mx0 * rInner, my0 * rInner, zWall, 2);
        b.quad(c1 * rInner, s1 * rInner, zBot, mx1 * rInner, my1 * rInner, zBot, mx1 * rInner, my1 * rInner, zWall, c1 * rInner, s1 * rInner, zWall, 2);
        // Overhead arched stone gatehouse lintel & parapet walkway
        b.quad(mx0 * rOuter, my0 * rOuter, zLintelBot, mx1 * rOuter, my1 * rOuter, zLintelBot, mx1 * rOuter, my1 * rOuter, zLintelTop, mx0 * rOuter, my0 * rOuter, zLintelTop, 2);
        b.quad(mx1 * rInner, my1 * rInner, zLintelBot, mx0 * rInner, my0 * rInner, zLintelBot, mx0 * rInner, my0 * rInner, zLintelTop, mx1 * rInner, my1 * rInner, zLintelTop, 2);
        b.quad(mx0 * rOuter, my0 * rOuter, zLintelTop, mx1 * rOuter, my1 * rOuter, zLintelTop, mx1 * rInner, my1 * rInner, zLintelTop, mx0 * rInner, my0 * rInner, zLintelTop, 2);
      } else {
        // Sloped outer stone glacis skirt dropping deep to z = -0.55
        b.quad(
          c0 * rGlacis, s0 * rGlacis, zBot,
          c1 * rGlacis, s1 * rGlacis, zBot,
          c1 * rOuter, s1 * rOuter, zGlacis,
          c0 * rOuter, s0 * rOuter, zGlacis,
          2,
        );
        // Crisp vertical ashlar curtain wall face
        b.quad(
          c0 * rOuter, s0 * rOuter, zGlacis,
          c1 * rOuter, s1 * rOuter, zGlacis,
          c1 * rOuter, s1 * rOuter, zWall,
          c0 * rOuter, s0 * rOuter, zWall,
          2,
        );
        // Parapet rampart walkway top
        b.quad(
          c0 * rOuter, s0 * rOuter, zWall,
          c1 * rOuter, s1 * rOuter, zWall,
          c1 * rInner, s1 * rInner, zWall,
          c0 * rInner, s0 * rInner, zWall,
          2,
        );
        // Inner dressed-stone curtain face down to z = -0.55
        b.quad(
          c1 * rInner, s1 * rInner, zBot,
          c0 * rInner, s0 * rInner, zBot,
          c0 * rInner, s0 * rInner, zWall,
          c1 * rInner, s1 * rInner, zWall,
          2,
        );
        // Pair of crisp outer stone crenellation merlons along curtain wall crest
        const zMerlon = zWall + 0.11;
        for (const [f0, f1] of [[0.20, 0.42], [0.58, 0.80]] as const) {
          const p0x = (c0 * (1 - f0) + c1 * f0) * rOuter;
          const p0y = (s0 * (1 - f0) + s1 * f0) * rOuter;
          const p1x = (c0 * (1 - f1) + c1 * f1) * rOuter;
          const p1y = (s0 * (1 - f1) + s1 * f1) * rOuter;
          const q0x = (c0 * (1 - f0) + c1 * f0) * (rOuter - 0.024);
          const q0y = (s0 * (1 - f0) + s1 * f0) * (rOuter - 0.024);
          const q1x = (c0 * (1 - f1) + c1 * f1) * (rOuter - 0.024);
          const q1y = (s0 * (1 - f1) + s1 * f1) * (rOuter - 0.024);
          b.quad(p0x, p0y, zWall, p1x, p1y, zWall, p1x, p1y, zMerlon, p0x, p0y, zMerlon, 2);
          b.quad(p0x, p0y, zMerlon, p1x, p1y, zMerlon, q1x, q1y, zMerlon, q0x, q0y, zMerlon, 2);
        }
      }
    }

    // Active wall corners receive either twin tall Gatehouse Towers, Harbor Sea-Battery Towers,
    // or projecting angular Vauban Stone Corner Bastions with watch turrets!
    const prevSkipped = skipSeg((i + sides - 1) % sides);
    const curSkipped = skipSeg(i);
    if (!prevSkipped || !curSkipped) {
      const isGateAnchor = i === 1 || i === 2;
      const isSeaBattery = openCoastArc && (i === 4 || i === 7);
      if (isGateAnchor) {
        b.turret(c0 * rOuter, s0 * rOuter, 0.102, 0.088, zBot, 1.24, 6, 2, 1.82, 2.08, 1.22);
      } else if (isSeaBattery) {
        // Heavy circular coastal sea-battery bastion guarding the open harbor mouth
        b.turret(c0 * rOuter, s0 * rOuter, 0.115, 0.098, zBot, 1.06, 6, 2, 1.56, 1.78, 1.18);
      } else {
        // Projecting angular Vauban / trace-italienne corner bastion + watch turret
        b.angularBastion(
          u0x, u0y,
          rOuter * rm0,
          0.072,
          0.056,
          0.068,
          0.128,
          zBot,
          zGlacis,
          zWall + 0.05,
        );
        b.turret(
          u0x * (rOuter * rm0 + 0.035),
          u0y * (rOuter * rm0 + 0.035),
          0.064,
          0.056,
          zWall * 0.5,
          1.06,
          5,
          2,
          1.50,
          undefined,
          1.22,
        );
      }
    }
  }

  // Painted cobblestone & earthwork inner-city skirt decal spanning inside & just outside ramparts
  b.groundDecal(0.68, -0.34);

  return b.build();
}

/**
 * Mesh 3 — Refined Harbor Quay / Breakwater Pier / Lighthouse / Foundry Smokestack / Tower Unit (~80 tris).
 * Preserves 100% morph compatibility in `CITY_VS` (`uCityMeshKind == 3`):
 *   - `roofMode = 3, hasFinial = 0`: flat dressed-stone harbor quay pier / industrial chimney
 *   - `roofMode = 1, hasFinial = 2`: striped coastal lighthouse with 6-sided glass lantern beacon
 *   - `roofMode = 0..2`: compact tower / cottage / guild granary
 * Features compact battered stone retaining foundation (`z = -0.26..0.0`), stone cornice coping ledge,
 * and 6-sided lantern crown!
 */
export function buildTowerQuayUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();

  // Compact battered cut-stone retaining plinth / harbor seawall foundation (`z = -0.26..0.0`)
  b.plinth(-0.50, -0.50, 0.50, 0.50, -0.26, 0.0, 0.04, false);

  // Subtle corner stone buttress plinth trim at base (`z = 0.0..0.14`, `part = 2`)
  b.box(-0.515, -0.515, 0.515, 0.515, 0.0, 0.10, 2, true);

  // Four exterior masonry/plaster walls (`z = 0.10..0.94`)
  b.box(-0.50, -0.50, 0.50, 0.50, 0.10, 0.94, 0, false);

  // Dressed-stone cornice / harbor quay coping ledge (`z = 0.93..1.00`, `part = 2`)
  // Gives flat piers (`roofMode = 3`) a crisp architectural seawall rim & lighthouses a stone gallery!
  b.box(-0.525, -0.525, 0.525, 0.525, 0.93, 1.00, 2, true);

  // Steep overhanging roof (`z = 1.0..1.72`, morphable in CITY_VS by `roofMode`)
  const e = 0.59, rx = 0.26, rz = 1.72;
  b.quad(-e, -e, 1,  e, -e, 1,  rx, 0, rz, -rx, 0, rz, 1);
  b.quad( e,  e, 1, -e,  e, 1, -rx, 0, rz,  rx, 0, rz, 1);
  b.tri( e, -e, 1,  e,  e, 1,  rx, 0, rz, 1);
  b.tri(-e,  e, 1, -e, -e, 1, -rx, 0, rz, 1);

  // Ground shadow decal
  b.groundDecal(1.25, -0.40);

  // 6-sided landmark finial / lighthouse lantern crown (`z = 1.52..1.76`, `part = 3`)
  const f = 0.145, fz0 = 1.52, fz1 = 1.76;
  for (let i = 0; i < 6; i++) {
    const a0 = (i * Math.PI * 2) / 6;
    const a1 = ((i + 1) * Math.PI * 2) / 6;
    b.tri(
      Math.cos(a0) * f, Math.sin(a0) * f, fz0,
      Math.cos(a1) * f, Math.sin(a1) * f, fz0,
      0, 0, fz1,
      3,
    );
  }

  return b.build();
}

/**
 * Upgraded Lush 5-Tree Interlocking Miniature Woodland Grove Mesh (~92 tris).
 * Creates chunky, painterly Total War: Warhammer III forest canopies with a grounded
 * dark mossy shadow skirt (`part = -1`) right under the grove — 1 single opaque instanced draw call!
 */
export function buildLushWoodlandGroveMesh(): UnitMeshData {
  const out: number[] = [];
  const pushVert = (
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    part: number,
  ): void => {
    const l = Math.hypot(nx, ny, nz) || 1;
    out.push(x, y, z, nx / l, ny / l, nz / l, part);
  };

  const addConeSmooth = (
    cx: number, cy: number,
    r: number, z0: number, z1: number,
    sides: number, rotOffset: number,
    part: number,
  ): void => {
    for (let i = 0; i < sides; i++) {
      const a0 = rotOffset + (i * Math.PI * 2) / sides;
      const a1 = rotOffset + ((i + 1) * Math.PI * 2) / sides;
      const am = 0.5 * (a0 + a1);
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos(am), sm = Math.sin(am);
      pushVert(cx + c0 * r, cy + s0 * r, z0, c0 * 0.84, s0 * 0.84, 0.54, part);
      pushVert(cx + c1 * r, cy + s1 * r, z0, c1 * 0.84, s1 * 0.84, 0.54, part);
      pushVert(cx, cy, z1, cm * 0.35, sm * 0.35, 0.94, part);
    }
  };

  // Smooth radial woodland floor shadow quad (part = -1; fragment shader computes soft radial falloff)
  const sr = 1.18;
  pushVert(-sr, -sr, 0.025, 0, 0, 1, -1);
  pushVert( sr, -sr, 0.025, 0, 0, 1, -1);
  pushVert( sr,  sr, 0.025, 0, 0, 1, -1);
  pushVert(-sr, -sr, 0.025, 0, 0, 1, -1);
  pushVert( sr,  sr, 0.025, 0, 0, 1, -1);
  pushVert(-sr,  sr, 0.025, 0, 0, 1, -1);

  // 5 staggered asymmetrical multi-lobe miniature trees
  const cluster: readonly [number, number, number, number, number, number][] = [
    [ 0.00,  0.00, 1.08, 0.00,  0.04, -0.03],
    [ 0.56, -0.26, 0.88, 0.48, -0.05,  0.04],
    [-0.50,  0.34, 0.92, 1.02,  0.05,  0.04],
    [ 0.22,  0.54, 0.78, 1.56, -0.04, -0.05],
    [-0.36, -0.46, 0.82, 2.15,  0.03, -0.04],
  ];

  for (let t = 0; t < cluster.length; t++) {
    const [ox, oy, sc, rot, leanX, leanY] = cluster[t];
    // 3-sided trunk anchored slightly below z = 0 for hillside grounding
    addConeSmooth(ox, oy, 0.14 * sc, -0.10 * sc, 0.30 * sc, 3, rot, 0);
    // 5-sided irregular lower bough tier
    addConeSmooth(ox, oy, 0.56 * sc, 0.14 * sc, 0.64 * sc, 5, rot, 1);
    // 5-sided mid interlocking lobe
    addConeSmooth(ox + leanX * sc, oy + leanY * sc, 0.46 * sc, 0.34 * sc, 0.86 * sc, 5, rot + 0.55, 1);
    // 5-sided sunlit upper crown tuft
    addConeSmooth(ox - leanX * 0.7 * sc, oy - leanY * 0.7 * sc, 0.32 * sc, 0.56 * sc, 1.04 * sc, 5, rot + 1.1, 2);
  }

  return {
    data: new Float32Array(out),
    vertCount: out.length / TREE_UNIT_FLOATS,
  };
}

/**
 * Mesh 17 — Broad European Stepped-Gable Guildhall / Civic Town Hall (~180 tris).
 * Arcaded stone base, twin transverse gable wings, steep central pitched hall roof,
 * octagonal bell/clock cupola with gilded spire finial, and flanking chimney stacks!
 */
export function buildGuildhallUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();
  // Grounded cut-stone retaining plinth
  b.plinth(-0.62, -0.44, 0.62, 0.44, -0.26, 0.14, 0.04, true);

  // Broad main Renaissance/Hanseatic merchant hall body
  b.box(-0.58, -0.38, 0.58, 0.38, 0.12, 1.08, 0);
  b.pitchedRoof(-0.58, -0.38, 0.58, 0.38, 1.08, 1.78, true, 0.08, 0.04, 1, 0);

  // Projecting front & rear central cross-gable wings
  b.box(-0.24, -0.50, 0.24, 0.50, 0.10, 1.14, 0);
  b.pitchedRoof(-0.24, -0.50, 0.24, 0.50, 1.14, 1.88, false, 0.07, 0.02, 1, 0);

  // Raised corner stone pilasters / stepped gable shoulders
  b.box(-0.60, -0.40, -0.48, -0.28, -0.20, 1.24, 2, true);
  b.box( 0.48, -0.40,  0.60, -0.28, -0.20, 1.24, 2, true);
  b.box(-0.60,  0.28, -0.48,  0.40, -0.20, 1.24, 2, true);
  b.box( 0.48,  0.28,  0.60,  0.40, -0.20, 1.24, 2, true);

  // Central octagonal belfry clock cupola + gilded finial
  b.turret(0, 0, 0.16, 0.14, 1.56, 2.06, 8, 2, 2.46, 2.74, 1.18, Math.PI / 8);

  // Flanking stone chimneys
  b.box(-0.46, -0.10, -0.34, 0.04, 1.16, 1.92, 2, true);
  b.box( 0.34, -0.10,  0.46, 0.04, 1.16, 1.92, 2, true);

  // Ground contact shadow & plaza decal
  b.groundDecal(1.45, -0.40);
  return b.build();
}

/**
 * Mesh 18 — Classical Baroque Courtyard Palazzo / Manor & Industrial Wing (~195 tris).
 * U-shaped cour d'honneur silhouette with central corps de logis, twin projecting pavilions,
 * steep mansard-like hipped roofs, attic dormers, and twin brick/stone chimneys!
 */
export function buildBaroqueVillaUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();
  // Grounded stone terrace plinth
  b.plinth(-0.64, -0.48, 0.64, 0.48, -0.26, 0.10, 0.04, true);

  // Central corps de logis (rear bar of the U)
  b.box(-0.60, 0.02, 0.60, 0.44, 0.08, 0.98, 0);
  b.pitchedRoof(-0.60, 0.02, 0.60, 0.44, 0.98, 1.62, true, 0.08, 0.16, 1);

  // Raised central pedimented frontispiece
  b.box(-0.20, -0.06, 0.20, 0.46, 0.08, 1.12, 0);
  b.pitchedRoof(-0.20, -0.06, 0.20, 0.46, 1.12, 1.72, false, 0.06, 0.02, 1, 0);

  // Twin projecting side pavilions enclosing the sunny courtyard
  b.box(-0.60, -0.44, -0.28, 0.08, 0.08, 0.88, 0);
  b.pitchedRoof(-0.60, -0.44, -0.28, 0.08, 0.88, 1.46, false, 0.07, 0.16, 1);
  b.box( 0.28, -0.44,  0.60, 0.08, 0.08, 0.88, 0);
  b.pitchedRoof( 0.28, -0.44,  0.60, 0.08, 0.88, 1.46, false, 0.07, 0.16, 1);

  // Low courtyard front balustrade closing the forecourt
  b.box(-0.28, -0.44, 0.28, -0.36, -0.22, 0.34, 2, true);

  // Twin dormer accents & stately chimneys
  b.southDormer(-0.38, 0.06, 0.09, 0.18, 1.06, 1.28, 1.44);
  b.southDormer( 0.38, 0.06, 0.09, 0.18, 1.06, 1.28, 1.44);
  b.box(-0.48, 0.16, -0.36, 0.28, 1.08, 1.84, 2, true);
  b.box( 0.36, 0.16,  0.48, 0.28, 1.08, 1.84, 2, true);

  b.groundDecal(1.42, -0.40);
  return b.build();
}

/**
 * Mesh 19 — Mediterranean Stone Campanile & Basilica Aisle (Italy / Iberia / Dalmatia).
 * Warm square bell tower, arched belfry lantern stage, low pyramidal terracotta roof, side aisle.
 */
export function buildMediterraneanCampanileMesh(): UnitMeshData {
  const b = new MeshBuilder();
  b.plinth(-0.56, -0.46, 0.56, 0.46, -0.26, 0.12, 0.04, true);

  // Basilica side nave aisle + apse dome
  b.box(-0.52, -0.34, 0.18, 0.34, 0.10, 0.92, 0);
  b.pitchedRoof(-0.52, -0.34, 0.18, 0.34, 0.92, 1.34, true, 0.06, 0.12, 1);
  b.turret(-0.22, 0.0, 0.26, 0.24, 0.88, 1.18, 10, 2, 1.56, 1.72, 1.06, 0);

  // Tall slender square Renaissance stone campanile
  b.box(0.16, -0.24, 0.52, 0.12, 0.10, 2.18, 0);
  b.box(0.14, -0.26, 0.54, 0.14, 1.76, 1.88, 2, true); // projecting stone belfry cornice
  b.box(0.14, -0.26, 0.54, 0.14, 2.14, 2.24, 2, true); // parapet crown
  b.pitchedRoof(0.15, -0.25, 0.53, 0.13, 2.24, 2.66, true, 0.05, 0.24, 1);
  b.turret(0.34, -0.06, 0.04, 0.02, 2.64, 2.78, 6, 3, 2.92, 3.00, 1.0, 0);

  b.groundDecal(1.36, -0.40);
  return b.build();
}

/**
 * Mesh 20 — Ottoman Imperial Domed Mosque & Slender Minaret (Balkans / Anatolia / Istanbul).
 * Wide stone terrace, grand central lead dome, flanking semi-domes, towering pencil minaret.
 */
export function buildOttomanMosqueMesh(): UnitMeshData {
  const b = new MeshBuilder();
  b.plinth(-0.68, -0.56, 0.68, 0.56, -0.26, 0.14, 0.04, true);

  // Square prayer hall masonry base
  b.box(-0.50, -0.42, 0.50, 0.42, 0.12, 0.96, 0);
  // Central grand lead dome + octagonal drum + gilded crescent finial
  b.turret(0.0, 0.0, 0.40, 0.36, 0.90, 1.18, 12, 2, 1.78, 2.02, 1.08, 0);
  // Flanking semi-domes
  b.turret(-0.36, 0.0, 0.20, 0.18, 0.78, 0.98, 8, 1, 1.24, 1.32, 1.0, 0);
  b.turret(0.36, 0.0, 0.20, 0.18, 0.78, 0.98, 8, 1, 1.24, 1.32, 1.0, 0);

  // Slender Ottoman pencil minaret with şerefe balcony + gilded finial
  b.turret(0.56, -0.40, 0.085, 0.068, 0.12, 2.52, 8, 2, 3.12, 3.30, 1.0, 0);
  b.turret(0.56, -0.40, 0.12, 0.12, 1.74, 1.84, 8, 2, 1.86, 1.88, 1.0, 0);

  b.groundDecal(1.52, -0.40);
  return b.build();
}

/**
 * Mesh 21 — Alpine Timber Chalet (Switzerland / Tyrol / Bavaria / Carpathians).
 * Stone cellar plinth, overhanging wide low-pitched gable eaves, wooden balcony band, stone chimney.
 */
export function buildAlpineChaletMesh(): UnitMeshData {
  const b = new MeshBuilder();
  b.plinth(-0.56, -0.44, 0.56, 0.44, -0.26, 0.34, 0.04, true);

  // Timber upper story over stone basement
  b.box(-0.50, -0.38, 0.50, 0.38, 0.32, 0.92, 0);
  // Deeply overhanging balcony fascia band
  b.box(-0.58, -0.46, 0.58, -0.36, 0.52, 0.64, 2, true);
  // Wide low-pitched Alpine shingle gable roof with heavy snow overhang
  b.pitchedRoof(-0.54, -0.42, 0.54, 0.42, 0.92, 1.38, true, 0.22, 0.02, 1, 0);
  // Stout stone alpine hearth chimney
  b.box(0.20, 0.08, 0.36, 0.24, 1.00, 1.66, 2, true);

  b.groundDecal(1.36, -0.40);
  return b.build();
}

/**
 * Mesh 22 — Sawtooth Industrial Brick Factory & Tapered Smokestack (19th-century Europe).
 * Iconic Victoria 3 industrial silhouette: multi-bay hall + sawtooth north-light roofs + tall stack.
 */
export function buildSawtoothFactoryMesh(): UnitMeshData {
  const b = new MeshBuilder();
  b.plinth(-0.68, -0.48, 0.68, 0.48, -0.26, 0.12, 0.04, true);

  // Broad brick production hall
  b.box(-0.62, -0.38, 0.36, 0.38, 0.10, 0.84, 0);
  // Three sawtooth pitched skylight bays
  b.pitchedRoof(-0.62, -0.38, -0.28, 0.38, 0.84, 1.24, false, 0.04, 0.02, 1, 0);
  b.pitchedRoof(-0.28, -0.38, 0.04, 0.38, 0.84, 1.24, false, 0.04, 0.02, 1, 0);
  b.pitchedRoof(0.04, -0.38, 0.36, 0.38, 0.84, 1.24, false, 0.04, 0.02, 1, 0);

  // Tall tapered brick factory smokestack on square stone base
  b.box(0.38, -0.24, 0.62, 0.02, 0.10, 0.62, 2, true);
  b.turret(0.50, -0.11, 0.11, 0.068, 0.58, 2.52, 8, 2, 2.54, 2.56, 1.0, 0);

  b.groundDecal(1.48, -0.40);
  return b.build();
}

/**
 * Mesh 23 — Remote European Farmstead (Farmhouse + Attached Timber Barn + Yard Wall + Haystack).
 * Grounded on a low ashlar plinth with a warm beaten-earth farmyard decal so scattered farms feel lived-in!
 */
export function buildFarmsteadUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();
  // Low stone terrace plinth
  b.plinth(-0.66, -0.50, 0.66, 0.50, -0.26, 0.10, 0.04, true);

  // Main farmhouse dwelling (whitewashed/plaster walls + pitched roof + chimney)
  b.box(-0.56, -0.18, 0.08, 0.36, 0.08, 0.72, 0);
  b.pitchedRoof(-0.56, -0.18, 0.08, 0.36, 0.72, 1.24, true, 0.09, 0.06, 1, 0);
  b.box(-0.42, 0.02, -0.28, 0.16, 0.80, 1.42, 2, true);

  // Perpendicular attached pitched barn wing (longer, lower, classic European courtyard farm!)
  b.box(0.06, -0.42, 0.58, 0.32, 0.08, 0.66, 0);
  b.pitchedRoof(0.06, -0.42, 0.58, 0.32, 0.66, 1.18, false, 0.10, 0.04, 1, 0);

  // Low dry-stone farmyard boundary wall enclosing the sunny courtyard
  b.box(-0.56, -0.44, 0.04, -0.38, -0.18, 0.30, 2, true);
  b.box(-0.56, -0.42, -0.50, -0.18, -0.18, 0.30, 2, true);

  // Golden rounded haystack tucked beside the barn (`part = 3` catches warm sunlit straw tint!)
  b.turret(-0.24, -0.28, 0.16, 0.12, 0.06, 0.32, 7, 3, 0.48, 0.48, 1.0, 0);

  b.groundDecal(1.62, -0.40);
  return b.build();
}

/**
 * Mesh 24 — Rustic Hunting Shack / Woodland Timber Cabin (foothills & forest edges).
 * Compact pitched shingle roof, wide overhanging porch eave, lean-to woodshed, and fieldstone chimney.
 */
export function buildHuntingShackUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();
  // Compact fieldstone sill plinth
  b.plinth(-0.48, -0.42, 0.48, 0.42, -0.26, 0.10, 0.04, true);

  // Timber cabin body
  b.box(-0.36, -0.24, 0.34, 0.30, 0.08, 0.64, 0);
  // Steep overhanging weathered wood shingle roof with front porch canopy
  b.pitchedRoof(-0.38, -0.34, 0.36, 0.32, 0.64, 1.16, true, 0.14, 0.03, 1, 0);
  // Small lean-to woodshed attached to side
  b.box(0.32, -0.14, 0.54, 0.24, 0.06, 0.42, 2, true);
  b.pitchedRoof(0.32, -0.14, 0.54, 0.24, 0.42, 0.60, false, 0.05, 0.02, 1, 0);
  // Rough stone chimney stack on gable end
  b.box(-0.46, -0.06, -0.34, 0.12, 0.06, 1.24, 2, true);

  b.groundDecal(1.28, -0.40);
  return b.build();
}
