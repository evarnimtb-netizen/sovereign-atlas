/**
 * Sculpted Low-Poly 3D Diorama Mesh Library for Sovereign Atlas (Total War: Warhammer III Pattern).
 *
 * All city archetypes share the exact 7-float vertex layout:
 *   [x, y, z, nx, ny, nz, part]
 *   part = 0: Exterior Trim-Sheet architectural wall
 *   part = 1: Pitched / conical / domed roof tile surface
 *   part = 2: Dressed ashlar stone foundation / curtain wall / chimney masonry
 *   part = 3: Gilded finial / spire crown / lantern beacon
 *   part = 4: Terrain-draped ground shadow & painted cobblestone city skirt decal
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

  /** Extruded rectangular box (4 walls + optional cap + optional stone plinth). */
  box(
    x0: number, y0: number, x1: number, y1: number,
    z0: number, z1: number,
    part: number,
    withTop = false,
  ): void {
    this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, part); // South
    this.quad(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, part); // East
    this.quad(x1, y1, z0, x0, y1, z0, x0, y1, z1, x1, y1, z1, part); // North
    this.quad(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, part); // West
    if (withTop) {
      this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, part);
    }
  }

  /** Steep overhanging hipped/gabled European roof along X or Y ridge axis. */
  pitchedRoof(
    x0: number, y0: number, x1: number, y1: number,
    zBase: number, zRidge: number,
    ridgeAlongX: boolean,
    overhang = 0.06,
    hipInset = 0.14,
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

  /** Polygonal tower cylinder + optional conical roof & finial. */
  turret(
    cx: number, cy: number,
    rBot: number, rTop: number,
    z0: number, z1: number,
    sides: number,
    wallPart: number,
    roofZ?: number,
    finialZ?: number,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a0 = (i * Math.PI * 2) / sides;
      const a1 = ((i + 1) * Math.PI * 2) / sides;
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
        const rr = rTop * 1.18;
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
 * Mesh 0 — Sculpted L-Shaped European Courtyard Townhouse & Guildhall (~76 tris).
 * Eliminates flat "Monopoly rectangle" buildings: features a main pitched hall,
 * perpendicular cross-gable side wing, stone masonry chimney stack, and grounded plinth!
 */
export function buildTownhouseUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();

  // Main wing stone plinth + exterior walls + steep pitched roof
  b.box(-0.52, -0.46, 0.52, 0.14, -0.45, 0.0, 2);
  b.box(-0.50, -0.44, 0.50, 0.12, 0.0, 1.0, 0);
  b.pitchedRoof(-0.50, -0.44, 0.50, 0.12, 1.0, 1.72, true, 0.075, 0.16, 1);

  // Perpendicular cross-gable side wing forming an authentic historic L-courtyard silhouette
  b.box(-0.50, 0.06, 0.08, 0.50, -0.45, 0.0, 2);
  b.box(-0.48, 0.08, 0.06, 0.48, 0.0, 0.90, 0);
  b.pitchedRoof(-0.48, 0.08, 0.06, 0.48, 0.90, 1.54, false, 0.065, 0.14, 1);

  // Dressed-stone chimney stack poking through main roofline
  b.box(0.22, -0.28, 0.36, -0.14, 1.10, 1.84, 2, true);

  // Terrain-draped SE cast shadow & cobblestone courtyard contact decal
  b.groundDecal(1.25, -0.40);

  return b.build();
}

/**
 * Mesh 1 — Heroic Cruciform Cathedral / Grand Basilica / Citadel Centerpiece (~126 tris).
 * Total War: Warhammer III iconic focal silhouette: stepped stone terrace, vaulted cruciform
 * nave & transept gables, twin west-front bell towers with slender spires, and central crossing cupola!
 */
export function buildCathedralLandmarkMesh(): UnitMeshData {
  const b = new MeshBuilder();

  // Grand stepped ashlar stone plinth terrace
  b.box(-0.62, -0.52, 0.62, 0.52, -0.48, 0.06, 2, true);

  // Vaulted main cruciform nave (East-West axis)
  b.box(-0.52, -0.24, 0.52, 0.24, 0.05, 1.04, 0);
  b.pitchedRoof(-0.52, -0.24, 0.52, 0.24, 1.04, 1.66, true, 0.06, 0.12, 1);

  // Intersecting North-South transept arms
  b.box(-0.14, -0.44, 0.24, 0.44, 0.05, 0.96, 0);
  b.pitchedRoof(-0.14, -0.44, 0.24, 0.44, 0.96, 1.54, false, 0.05, 0.10, 1);

  // Twin west-front Gothic bell towers with slender pointed spires & gilded finials
  b.turret(-0.42, -0.24, 0.135, 0.12, 0.05, 1.52, 4, 0, 2.26, 2.48);
  b.turret(-0.42,  0.24, 0.135, 0.12, 0.05, 1.52, 4, 0, 2.26, 2.48);

  // Central crossing octagonal lantern dome + golden cross finial
  b.turret(0.05, 0.0, 0.20, 0.17, 1.15, 1.62, 6, 2, 2.12, 2.38);

  // Grand cathedral square cobblestone & shadow decal
  b.groundDecal(1.30, -0.42);

  return b.build();
}

/**
 * Mesh 2 — Sculpted Fortified Bastion Curtain Wall Ring & Corner Watchtowers (~168 tris).
 * Wraps major European cities & capitals in an authentic octagonal/crescent rampart ring
 * with crenellated stone curtain walls, 7-8 pitched-roof corner watchtowers, twin gatehouse towers,
 * and a feathered painted cobblestone inner-city ground skirt!
 *
 * When `openCoastArc = true`, leaves the sea-facing sector (around local +Y / -Y depending on seaAngle)
 * completely open so coastal ports (Venice, Amsterdam, Genoa, London, Stockholm) open cleanly onto the sea!
 */
export function buildFortressWallRingMesh(openCoastArc = false): UnitMeshData {
  const b = new MeshBuilder();
  const sides = 8;
  const rInner = 0.465;
  const rOuter = 0.525;
  const rGlacis = 0.575;
  const zBot = -0.38;
  const zWall = 0.72;

  // Vertex angles around ring; if coastal, omit all 3 sea-facing wall spans (indices 4, 5, 6 -> symmetric 135 deg arc centered on -Y = sea side)
  const skipSeg = (idx: number): boolean => openCoastArc && (idx === 4 || idx === 5 || idx === 6);

  // Subtle medieval asymmetry around the bastion curtain wall (breaks sterile copy-paste octagon look!)
  const ringR = (idx: number): number => {
    const k = ((idx * 17 + (openCoastArc ? 5 : 1)) % 8) / 8;
    return 0.94 + Math.sin(k * Math.PI * 2 + 0.7) * 0.065;
  };

  for (let i = 0; i < sides; i++) {
    const a0 = (i * Math.PI * 2) / sides + Math.PI / 8;
    const a1 = ((i + 1) * Math.PI * 2) / sides + Math.PI / 8;
    const rm0 = ringR(i);
    const rm1 = ringR((i + 1) % sides);
    const c0 = Math.cos(a0) * rm0, s0 = Math.sin(a0) * rm0;
    const c1 = Math.cos(a1) * rm1, s1 = Math.sin(a1) * rm1;

    if (!skipSeg(i)) {
      if (i === 1) {
        // Primary Road Gatehouse Passage (between twin tall gatehouse towers i=1 and i=2, facing local +Y):
        // Low dressed-stone roadway sill + elevated stone gate lintel arch so arriving highways pass seamlessly inside!
        const mx0 = c0 * 0.72 + c1 * 0.28, my0 = s0 * 0.72 + s1 * 0.28;
        const mx1 = c0 * 0.28 + c1 * 0.72, my1 = s0 * 0.28 + s1 * 0.72;
        // Left & right bastion shoulders flanking the open road archway
        b.quad(c0 * rOuter, s0 * rOuter, zBot, mx0 * rOuter, my0 * rOuter, zBot, mx0 * rOuter, my0 * rOuter, zWall, c0 * rOuter, s0 * rOuter, zWall, 2);
        b.quad(mx1 * rOuter, my1 * rOuter, zBot, c1 * rOuter, s1 * rOuter, zBot, c1 * rOuter, s1 * rOuter, zWall, mx1 * rOuter, my1 * rOuter, zWall, 2);
        // Overhead dressed-stone portcullis arch lintel spanning between shoulders above road clearance
        const zArch = zWall * 0.64;
        b.quad(mx0 * rOuter, my0 * rOuter, zArch, mx1 * rOuter, my1 * rOuter, zArch, mx1 * rOuter, my1 * rOuter, zWall * 1.06, mx0 * rOuter, my0 * rOuter, zWall * 1.06, 2);
        b.quad(mx0 * rOuter, my0 * rOuter, zWall * 1.06, mx1 * rOuter, my1 * rOuter, zWall * 1.06, mx1 * rInner, my1 * rInner, zWall * 1.06, mx0 * rInner, my0 * rInner, zWall * 1.06, 2);
      } else {
        // Sloped outer earthwork/ashlar glacis skirt grounding wall cleanly into terrain
        b.quad(
          c0 * rGlacis, s0 * rGlacis, zBot,
          c1 * rGlacis, s1 * rGlacis, zBot,
          c1 * rOuter, s1 * rOuter, zWall * 0.45,
          c0 * rOuter, s0 * rOuter, zWall * 0.45,
          2,
        );
        // Outer dressed stone curtain wall face
        b.quad(
          c0 * rOuter, s0 * rOuter, zWall * 0.45,
          c1 * rOuter, s1 * rOuter, zWall * 0.45,
          c1 * rOuter, s1 * rOuter, zWall,
          c0 * rOuter, s0 * rOuter, zWall,
          2,
        );
        // Parapet walkway top
        b.quad(
          c0 * rOuter, s0 * rOuter, zWall,
          c1 * rOuter, s1 * rOuter, zWall,
          c1 * rInner, s1 * rInner, zWall,
          c0 * rInner, s0 * rInner, zWall,
          2,
        );
        // Inner curtain wall face
        b.quad(
          c1 * rInner, s1 * rInner, zBot,
          c0 * rInner, s0 * rInner, zBot,
          c0 * rInner, s0 * rInner, zWall,
          c1 * rInner, s1 * rInner, zWall,
          2,
        );
      }
    }

    // Place a polygonal stone bastion watchtower with conical roof at every active wall vertex
    const prevSkipped = skipSeg((i + sides - 1) % sides);
    const curSkipped = skipSeg(i);
    if (!prevSkipped || !curSkipped) {
      const isGateAnchor = i === 1 || i === 2;
      const tRad = isGateAnchor ? 0.088 : 0.072;
      const tHeight = isGateAnchor ? 1.18 : 1.02;
      const roofH = isGateAnchor ? 1.72 : 1.48;
      b.turret(c0 * rOuter, s0 * rOuter, tRad * 1.12, tRad, zBot, tHeight, 5, 2, roofH, isGateAnchor ? roofH + 0.22 : undefined);
    }
  }

  // Painted cobblestone & earthwork inner-city skirt decal spanning inside & just outside the ramparts!
  b.groundDecal(0.68, -0.34);

  return b.build();
}

/**
 * Mesh 3 — Classic Extruded Tower / Quay / Lighthouse / Factory Smokestack / Cottage Unit Mesh (~58 tris).
 * Preserves exact morph compatibility in CITY_VS for flat coastal piers (`roofMode = 3`),
 * red-and-white striped lighthouses (`hasFinial = 2`), tall factory chimneys, and simple hamlets.
 */
export function buildTowerQuayUnitMesh(): UnitMeshData {
  const b = new MeshBuilder();

  // Straight cut-stone foundation terrace
  const pb = 0.52, pt = 0.50, pz0 = -0.45;
  b.quad(-pb, -pb, pz0,  pb, -pb, pz0,  pt, -pt, 0, -pt, -pt, 0, 2);
  b.quad( pb, -pb, pz0,  pb,  pb, pz0,  pt,  pt, 0,  pt, -pt, 0, 2);
  b.quad( pb,  pb, pz0, -pb,  pb, pz0, -pt,  pt, 0,  pt,  pt, 0, 2);
  b.quad(-pb,  pb, pz0, -pb, -pb, pz0, -pt, -pt, 0, -pt,  pt, 0, 2);

  // Four exterior walls
  b.box(-0.50, -0.50, 0.50, 0.50, 0, 1, 0, false);

  // Overhanging steep roof
  const e = 0.59, rx = 0.28, rz = 1.72;
  b.quad(-e, -e, 1,  e, -e, 1,  rx, 0, rz, -rx, 0, rz, 1);
  b.quad( e,  e, 1, -e,  e, 1, -rx, 0, rz,  rx, 0, rz, 1);
  b.tri( e, -e, 1,  e,  e, 1,  rx, 0, rz, 1);
  b.tri(-e,  e, 1, -e, -e, 1, -rx, 0, rz, 1);

  // Ground shadow decal
  b.groundDecal(1.25, -0.40);

  // Landmark finial / lighthouse lantern crown
  const f = 0.14, fz0 = 1.52, fz1 = 1.76;
  b.tri(-f, -f, fz0,  f, -f, fz0, 0, 0, fz1, 3);
  b.tri( f, -f, fz0,  f,  f, fz0, 0, 0, fz1, 3);
  b.tri( f,  f, fz0, -f,  f, fz0, 0, 0, fz1, 3);
  b.tri(-f,  f, fz0, -f, -f, fz0, 0, 0, fz1, 3);

  return b.build();
}

/**
 * Upgraded Lush 5-Tree Interlocking Miniature Woodland Grove Mesh (~81 tris).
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

  // Smooth radial woodland floor shadow quad (part = -1; fragment shader computes soft radial falloff -> zero hard hexagons!)
  const sr = 1.18;
  pushVert(-sr, -sr, 0.025, 0, 0, 1, -1);
  pushVert( sr, -sr, 0.025, 0, 0, 1, -1);
  pushVert( sr,  sr, 0.025, 0, 0, 1, -1);
  pushVert(-sr, -sr, 0.025, 0, 0, 1, -1);
  pushVert( sr,  sr, 0.025, 0, 0, 1, -1);
  pushVert(-sr,  sr, 0.025, 0, 0, 1, -1);

  // 5 staggered asymmetrical multi-lobe miniature trees (offset crowns break up "Playmobil plastic cone" symmetry!)
  const cluster: readonly [number, number, number, number, number, number][] = [
    [ 0.00,  0.00, 1.08, 0.00,  0.04, -0.03],
    [ 0.56, -0.26, 0.88, 0.48, -0.05,  0.04],
    [-0.50,  0.34, 0.92, 1.02,  0.05,  0.04],
    [ 0.22,  0.54, 0.78, 1.56, -0.04, -0.05],
    [-0.36, -0.46, 0.82, 2.15,  0.03, -0.04],
  ];

  for (let t = 0; t < cluster.length; t++) {
    const [ox, oy, sc, rot, leanX, leanY] = cluster[t];
    // 3-sided trunk
    addConeSmooth(ox, oy, 0.13 * sc, 0.0, 0.30 * sc, 3, rot, 0);
    // 5-sided irregular lower bough tier
    addConeSmooth(ox, oy, 0.56 * sc, 0.14 * sc, 0.64 * sc, 5, rot, 1);
    // 5-sided mid interlocking lobe (slightly offset horizontally for organic canopy silhouette)
    addConeSmooth(ox + leanX * sc, oy + leanY * sc, 0.46 * sc, 0.34 * sc, 0.86 * sc, 5, rot + 0.55, 1);
    // 5-sided sunlit upper crown tuft (offset opposite for natural painterly crown!)
    addConeSmooth(ox - leanX * 0.7 * sc, oy - leanY * 0.7 * sc, 0.32 * sc, 0.56 * sc, 1.04 * sc, 5, rot + 1.1, 2);
  }

  return {
    data: new Float32Array(out),
    vertCount: out.length / TREE_UNIT_FLOATS,
  };
}
