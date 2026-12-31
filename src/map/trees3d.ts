/**
 * Sculpted Real 3D Tree Meshes for Close-Up Victoria 3 Diorama Views (ZERO crossed-card X-planes!).
 *
 * Uses the exact 7-float vertex layout `[x, y, z, nx, ny, nz, part]` matching `dioramaMeshes.ts`:
 *   part = 0: Tapered woody trunk / root flare
 *   part = 1: Sunlit outer foliage crown lobe (smooth spherical-blended normals for lush painterly shading)
 *   part = 2: Deep shaded inner/lower foliage tier
 *
 * Rendered instanced from the existing `forestInstVbo` at close zoom (`zoomRatio >= 5.2`) while
 * fast crossed-card billboards seamlessly take over at mid/overview zoom (`zoomRatio < 6.4`).
 */

import { CITY_UNIT_FLOATS, type UnitMeshData } from './dioramaMeshes';

class TreeBuilder {
  private readonly verts: number[] = [];

  private pushVert(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    part: number,
  ): void {
    const len = Math.hypot(nx, ny, nz) || 1;
    this.verts.push(x, y, z, nx / len, ny / len, nz / len, part);
  }

  /** Tapered cylinder trunk segment with smooth radial normals. */
  trunk(cx: number, cy: number, z0: number, z1: number, r0: number, r1: number, segs = 6): void {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const ax = cx + c0 * r0, ay = cy + s0 * r0;
      const bx = cx + c1 * r0, by = cy + s1 * r0;
      const cxp = cx + c1 * r1, cyp = cy + s1 * r1;
      const dx = cx + c0 * r1, dy = cy + s0 * r1;

      this.pushVert(ax, ay, z0, c0, s0, 0.08, 0);
      this.pushVert(bx, by, z0, c1, s1, 0.08, 0);
      this.pushVert(cxp, cyp, z1, c1, s1, 0.14, 0);

      this.pushVert(ax, ay, z0, c0, s0, 0.08, 0);
      this.pushVert(cxp, cyp, z1, c1, s1, 0.14, 0);
      this.pushVert(dx, dy, z1, c0, s0, 0.14, 0);
    }
  }

  /** Faceted conical bough tier (spruce/pine/cypress) with upward-biased painterly normals. */
  coneTier(
    cx: number, cy: number, zBase: number, zApex: number,
    rBase: number, segs: number, twist: number, part: number,
    skirtLift = 0.0,
  ): void {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2 + twist;
      const a1 = ((i + 1) / segs) * Math.PI * 2 + twist;
      const am = (a0 + a1) * 0.5;
      // Subtle organic scalloped droop between alternate branch tips
      const rA = rBase * (i % 2 === 0 ? 1.06 : 0.88);
      const rB = rBase * ((i + 1) % 2 === 0 ? 1.06 : 0.88);
      const zA = zBase - (i % 2 === 0 ? 0.02 : -skirtLift);
      const zB = zBase - ((i + 1) % 2 === 0 ? 0.02 : -skirtLift);

      const ax = cx + Math.cos(a0) * rA, ay = cy + Math.sin(a0) * rA;
      const bx = cx + Math.cos(a1) * rB, by = cy + Math.sin(a1) * rB;

      // Blend outward normal slightly upward so sunlit canopy reads fluffy instead of origami-sharp
      this.pushVert(ax, ay, zA, Math.cos(a0) * 0.78, Math.sin(a0) * 0.78, 0.62, part);
      this.pushVert(bx, by, zB, Math.cos(a1) * 0.78, Math.sin(a1) * 0.78, 0.62, part);
      this.pushVert(cx, cy, zApex, Math.cos(am) * 0.25, Math.sin(am) * 0.25, 0.96, 1);

      // Soft underside cap so tilted views never see hollow inside cones
      this.pushVert(cx, cy, zBase + 0.04, 0, 0, -1, 2);
      this.pushVert(bx, by, zB, Math.cos(a1) * 0.4, Math.sin(a1) * 0.4, -0.85, 2);
      this.pushVert(ax, ay, zA, Math.cos(a0) * 0.4, Math.sin(a0) * 0.4, -0.85, 2);
    }
  }

  /** Volumetric faceted crown lobe (broadleaf oak/beech) using UV-sphere rings (low-poly, zero holes). */
  crownLobe(
    cx: number, cy: number, cz: number,
    rx: number, ry: number, rz: number,
    segs = 7, rings = 4, part = 1,
  ): void {
    const pt = (ir: number, is: number): [number, number, number, number, number, number] => {
      const phi = (ir / rings) * Math.PI - Math.PI * 0.5;
      const theta = (is / segs) * Math.PI * 2 + (ir % 2) * (Math.PI / segs) * 0.45;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const ct = Math.cos(theta), st = Math.sin(theta);
      // Slight gentle leaf-cluster bumpiness
      const wob = 1.0 + 0.08 * Math.sin(theta * 3.0 + phi * 2.0);
      const x = cx + cp * ct * rx * wob;
      const y = cy + cp * st * ry * wob;
      const z = cz + sp * rz * wob;
      // Spherical normal biased upward for warm sun crown + cool underside
      return [x, y, z, cp * ct, cp * st, sp * 0.95 + 0.25];
    };

    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const p00 = pt(r, s);
        const p10 = pt(r + 1, s);
        const p11 = pt(r + 1, s + 1);
        const p01 = pt(r, s + 1);
        const triPart = r === 0 ? 2 : part;
        this.pushVert(p00[0], p00[1], p00[2], p00[3], p00[4], p00[5], triPart);
        this.pushVert(p01[0], p01[1], p01[2], p01[3], p01[4], p01[5], triPart);
        this.pushVert(p11[0], p11[1], p11[2], p11[3], p11[4], p11[5], r + 1 >= rings ? 1 : triPart);

        this.pushVert(p00[0], p00[1], p00[2], p00[3], p00[4], p00[5], triPart);
        this.pushVert(p11[0], p11[1], p11[2], p11[3], p11[4], p11[5], r + 1 >= rings ? 1 : triPart);
        this.pushVert(p10[0], p10[1], p10[2], p10[3], p10[4], p10[5], r + 1 >= rings ? 1 : triPart);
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
 * 3D Alpine / Nordic Conifer Grove (3 layered spruce/fir trees per instance for rich forest density!).
 * Mirrors the footprint of the existing forest crossed-card clump so close-up crossfades align 1:1.
 */
export function buildPine3dMesh(): UnitMeshData {
  const b = new TreeBuilder();
  const addSpruce = (ox: number, oy: number, s: number, rot: number): void => {
    b.trunk(ox, oy, -0.06, 0.42 * s, 0.08 * s, 0.03 * s, 5);
    b.coneTier(ox, oy, 0.24 * s, 0.72 * s, 0.42 * s, 6, rot, 2, 0.04 * s);
    b.coneTier(ox, oy, 0.48 * s, 0.98 * s, 0.32 * s, 6, rot + 0.5, 2, 0.03 * s);
    b.coneTier(ox, oy, 0.74 * s, 1.26 * s, 0.22 * s, 5, rot + 1.0, 1, 0.02 * s);
  };
  addSpruce(0.0, 0.02, 1.0, 0.1);
  addSpruce(-0.46, -0.26, 0.80, 1.1);
  addSpruce(0.42, -0.28, 0.74, 2.3);
  return b.build();
}

/** Lean LOD1 conifer clump for mid-close tabletop zoom (14x..26x & Balanced). */
export function buildPine3dLod1Mesh(): UnitMeshData {
  const b = new TreeBuilder();
  const addSpruce = (ox: number, oy: number, s: number, rot: number): void => {
    b.trunk(ox, oy, -0.06, 0.38 * s, 0.08 * s, 0.03 * s, 4);
    b.coneTier(ox, oy, 0.24 * s, 0.82 * s, 0.42 * s, 5, rot, 2, 0.03 * s);
    b.coneTier(ox, oy, 0.58 * s, 1.24 * s, 0.28 * s, 5, rot + 0.6, 1, 0.02 * s);
  };
  addSpruce(0.0, 0.02, 1.0, 0.1);
  addSpruce(-0.46, -0.26, 0.80, 1.1);
  addSpruce(0.42, -0.28, 0.74, 2.3);
  return b.build();
}

/**
 * 3D Central European Broadleaf Oak / Beech Grove (multi-lobed solid crowns on tapered trunks).
 */
export function buildOak3dMesh(): UnitMeshData {
  const b = new TreeBuilder();
  const addOak = (ox: number, oy: number, s: number): void => {
    b.trunk(ox, oy, -0.06, 0.50 * s, 0.11 * s, 0.055 * s, 5);
    b.crownLobe(ox, oy, 0.72 * s, 0.44 * s, 0.42 * s, 0.32 * s, 6, 3, 1);
    b.crownLobe(ox - 0.22 * s, oy + 0.12 * s, 0.62 * s, 0.30 * s, 0.28 * s, 0.24 * s, 5, 2, 2);
    b.crownLobe(ox + 0.24 * s, oy - 0.08 * s, 0.60 * s, 0.28 * s, 0.27 * s, 0.23 * s, 5, 2, 1);
  };
  addOak(0.0, 0.04, 1.0);
  addOak(-0.48, -0.22, 0.76);
  addOak(0.44, -0.24, 0.72);
  return b.build();
}

/** Lean LOD1 oak clump (~3.5x fewer triangles at tabletop zoom while preserving multi-tree silhouette). */
export function buildOak3dLod1Mesh(): UnitMeshData {
  const b = new TreeBuilder();
  const addOak = (ox: number, oy: number, s: number): void => {
    b.trunk(ox, oy, -0.06, 0.48 * s, 0.11 * s, 0.055 * s, 4);
    b.crownLobe(ox, oy, 0.70 * s, 0.45 * s, 0.43 * s, 0.33 * s, 5, 2, 1);
    b.crownLobe(ox - 0.20 * s, oy + 0.10 * s, 0.60 * s, 0.29 * s, 0.28 * s, 0.24 * s, 4, 2, 2);
  };
  addOak(0.0, 0.04, 1.0);
  addOak(-0.48, -0.22, 0.76);
  addOak(0.44, -0.24, 0.72);
  return b.build();
}

/**
 * 3D Mediterranean Cypress Cluster (tall slender columnar flame silhouettes for Italy/Iberia/Greece!).
 */
export function buildCypress3dMesh(): UnitMeshData {
  const b = new TreeBuilder();
  const addCypress = (ox: number, oy: number, s: number, rot: number): void => {
    b.trunk(ox, oy, -0.06, 0.30 * s, 0.06 * s, 0.03 * s, 4);
    b.crownLobe(ox, oy, 0.68 * s, 0.20 * s, 0.20 * s, 0.46 * s, 6, 3, 2);
    b.coneTier(ox, oy, 0.88 * s, 1.38 * s, 0.18 * s, 5, rot, 1, 0.01 * s);
  };
  addCypress(0.0, 0.02, 1.04, 0.2);
  addCypress(-0.34, -0.18, 0.84, 1.4);
  addCypress(0.32, -0.16, 0.78, 2.5);
  return b.build();
}

/** Lean LOD1 cypress cluster for mid-close tabletop zoom. */
export function buildCypress3dLod1Mesh(): UnitMeshData {
  const b = new TreeBuilder();
  const addCypress = (ox: number, oy: number, s: number, rot: number): void => {
    b.trunk(ox, oy, -0.06, 0.28 * s, 0.06 * s, 0.03 * s, 4);
    b.crownLobe(ox, oy, 0.68 * s, 0.21 * s, 0.21 * s, 0.46 * s, 5, 2, 2);
    b.coneTier(ox, oy, 0.88 * s, 1.36 * s, 0.18 * s, 4, rot, 1, 0.01 * s);
  };
  addCypress(0.0, 0.02, 1.04, 0.2);
  addCypress(-0.34, -0.18, 0.84, 1.4);
  addCypress(0.32, -0.16, 0.78, 2.5);
  return b.build();
}
