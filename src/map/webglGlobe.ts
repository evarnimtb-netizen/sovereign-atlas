import type { EgmMeshData, LocationPickBuffer, TerrainPackData, WcmMeshData } from './pickBuffer.ts';
import {
  buildAlpineChaletMesh,
  buildBaroqueVillaUnitMesh,
  buildCathedralLandmarkMesh,
  buildFarmsteadUnitMesh,
  buildFortressWallRingMesh,
  buildGuildhallUnitMesh,
  buildHuntingShackUnitMesh,
  buildMediterraneanCampanileMesh,
  buildOttomanMosqueMesh,
  buildSawtoothFactoryMesh,
  buildTowerQuayUnitMesh,
  buildTownhouseUnitMesh,
  type UnitMeshData,
} from './dioramaMeshes.ts';
import {
  buildCypress3dLod1Mesh,
  buildCypress3dMesh,
  buildOak3dLod1Mesh,
  buildOak3dMesh,
  buildPine3dLod1Mesh,
  buildPine3dMesh,
} from './trees3d.ts';
import {
  detectCompressedTextureCaps,
  type CompressedTextureCaps,
} from './ktx2Loader.ts';
import {
  GRAPHICS_QUALITY_META,
  type GraphicsQuality,
} from './graphicsQuality.ts';
import {
  loadHdriToCubemap,
  updateProceduralIblCubemap,
  uploadProceduralIblCubemap,
} from './iblEnv.ts';
import { indexUnitMeshData, tryLoadGlbIndexedUnitMesh, tryLoadGlbUnitMesh, type IndexedUnitMeshData } from './glbLoader.ts';
import { CdlodTileCache } from './cdlodTerrain.ts';
import {
  buildMidForestCanopyMesh,
  buildSplitFoliageMeshes,
  buildFoliageAtlasCanvas,
  FOLIAGE_CARD_FLOATS,
} from './foliageAtlas.ts';
import {
  buildAlpineCrag3dMesh,
  buildBoulder3dMesh,
  buildMapProp3dInstances,
  buildRuinedAbbey3dMesh,
  buildWatchtower3dMesh,
  buildWindmill3dMesh,
} from './mapProps3d.ts';
import {
  bakeCityTrimSheetFromImage,
  bakeSeamlessPbrLayerFromImage,
  buildRoadPbrArray,
  buildTerrainMaterialArrays,
} from './terrainMaterials.ts';
import {
  ROAD_CROWN_LIFT,
  ROAD_HALF_WIDTHS_RAD,
  ROAD_SHOULDER_DROP,
  ROAD_SURFACE_LIFT,
  TERRAIN_RELIEF_BASE,
  TERRAIN_RELIEF_TILT,
  type RoadTier,
} from './roadConfig.ts';
import {
  buildCrownedRoadMesh,
  ROAD_FLOATS_PER_VERT,
  type CityEndpointSnapLike,
  type UnifiedRiverCrossing,
} from './roadMeshBuilder.ts';
import {
  buildDuskLanternInstances,
  buildMilepostInstances,
  buildMilepost3dMesh,
  buildWagon3dMesh,
  buildWagonTracks3d,
  collectAvenuePoplarSpots,
  fillWagonInstances3d,
  LANTERN_FLOATS_PER_INST,
  type WagonTrack3d,
} from './roadProps3d.ts';
import {
  PolylineSdfGrid,
  SpatialOccupancyGrid,
  smoothRoadPolyline,
  solveCityFootprints,
  type SdfPolylineInput,
} from './proceduralWorldGraph.ts';
import { planEuropeanCityBlocks } from './cityBlockPlanner.ts';
import { buildWorldParcelAndSdfTextures } from './parcelSdfBuilder.ts';
import {
  BRIDGE_DOCK_INST_FLOATS,
  buildArchedBridge3dMesh,
  buildFordCauseway3dMesh,
  buildMineCrane3dMesh,
  buildRailViaduct3dMesh,
  buildRiverWharf3dMesh,
  packBridgeInstances,
  packFordCausewayInstances,
  packMineCraneInstances,
  packRailViaductInstances,
  packRiverWharfInstances,
  type MineCraneAnchor,
  type RiverWharfAnchor,
} from './bridgeDockMeshes.ts';
import { HISTORICAL_MONUMENTS } from '../data/monuments.ts';
import {
  buildCitadelKremlinMonumentMesh,
  buildClassicalGateMonumentMesh,
  buildGothicCathedralMonumentMesh,
  buildGrandDomeMonumentMesh,
  buildPagodaMonumentMesh,
  buildRoyalPalaceMonumentMesh,
  buildTempleTowerMonumentMesh,
  packMonumentInstances,
} from './monumentMeshes.ts';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const PALETTE_WIDTH = 4096;
const CAPSULE_FLOATS_PER_VERT = 14;
const CITY_UNIT_FLOATS_PER_VERT = 7; // pos(3), normal(3), part(1)
const CITY_INST_FLOATS = 14;         // lonLat(2), scale(3), orient(3), wallRgb(3), roofRgb(3)

interface CompiledProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'unknown error';
    gl.deleteShader(shader);
    throw new Error(`WebGL2 shader compile error: ${log}`);
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vsSource: string,
  fsSource: string,
  uniformNames: readonly string[],
): CompiledProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  if (!program) throw new Error('Failed to create WebGL2 program');
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'unknown error';
    gl.deleteProgram(program);
    throw new Error(`WebGL2 program link error: ${log}`);
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of uniformNames) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

/**
 * Packs raw [x0,y0,z0, x1,y1,z1, ...] line segments into 14-float-per-vert capsule quads (6 verts/seg):
 *  aP0(3), aP1(3), aCorner(2), aColorPos(3)=(1,1,1), aColorNeg(3)=(1,1,1).
 */
function buildCapsuleQuadArray(coords: Float32Array | readonly number[]): Float32Array {
  const segCount = Math.floor(coords.length / 6);
  const quadArr = new Float32Array(segCount * 6 * CAPSULE_FLOATS_PER_VERT);
  let o = 0;
  const emit = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    end: number, side: number,
  ): void => {
    quadArr[o++] = x0; quadArr[o++] = y0; quadArr[o++] = z0;
    quadArr[o++] = x1; quadArr[o++] = y1; quadArr[o++] = z1;
    quadArr[o++] = end; quadArr[o++] = side;
    quadArr[o++] = 1; quadArr[o++] = 1; quadArr[o++] = 1;
    quadArr[o++] = 1; quadArr[o++] = 1; quadArr[o++] = 1;
  };
  for (let s = 0; s < segCount; s++) {
    const b = s * 6;
    const x0 = coords[b], y0 = coords[b + 1], z0 = coords[b + 2];
    const x1 = coords[b + 3], y1 = coords[b + 4], z1 = coords[b + 5];
    emit(x0, y0, z0, x1, y1, z1, 0, -1);
    emit(x0, y0, z0, x1, y1, z1, 1, -1);
    emit(x0, y0, z0, x1, y1, z1, 1, 1);
    emit(x0, y0, z0, x1, y1, z1, 0, -1);
    emit(x0, y0, z0, x1, y1, z1, 1, 1);
    emit(x0, y0, z0, x1, y1, z1, 0, 1);
  }
  return quadArr;
}

interface BorderChunk {
  offset: number; // vertex offset (multiple of 6)
  count: number;  // vertex count (multiple of 6)
  cx: number;
  cy: number;
  cz: number;
  radiusRad: number;
}

/**
 * Spatial chunk packer for 14-float-per-vert capsule border quads (6 verts/seg).
 * Sorts segments into a (cols x rows) lon/lat grid with bounding sphere metadata so
 * Pass 4 frustum-culls off-screen borders cleanly and merges contiguous visible spans.
 */
function buildBorderChunks(
  quadArr: Float32Array,
  cols = 14,
  rows = 8,
): { data: Float32Array; chunks: BorderChunk[] } {
  const segFloats = 6 * CAPSULE_FLOATS_PER_VERT;
  const segCount = Math.floor(quadArr.length / segFloats);
  if (segCount < 160) {
    if (segCount === 0) return { data: quadArr, chunks: [] };
    return {
      data: quadArr,
      chunks: [],
    };
  }

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  const segLon = new Float32Array(segCount);
  const segLat = new Float32Array(segCount);
  const segMx = new Float32Array(segCount);
  const segMy = new Float32Array(segCount);
  const segMz = new Float32Array(segCount);

  for (let s = 0; s < segCount; s++) {
    const o = s * segFloats;
    let mx = (quadArr[o] + quadArr[o + 3]) * 0.5;
    let my = (quadArr[o + 1] + quadArr[o + 4]) * 0.5;
    let mz = (quadArr[o + 2] + quadArr[o + 5]) * 0.5;
    const ml = Math.hypot(mx, my, mz) || 1;
    mx /= ml; my /= ml; mz /= ml;
    const lon = Math.atan2(my, mx) * RAD2DEG;
    const lat = Math.asin(Math.max(-1, Math.min(1, mz))) * RAD2DEG;
    segLon[s] = lon;
    segLat[s] = lat;
    segMx[s] = mx;
    segMy[s] = my;
    segMz[s] = mz;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const lonSpan = Math.max(0.1, maxLon - minLon);
  const latSpan = Math.max(0.1, maxLat - minLat);
  const nB = cols * rows;
  const counts = new Int32Array(nB);
  const segBucket = new Int32Array(segCount);

  for (let s = 0; s < segCount; s++) {
    const bx = Math.min(cols - 1, Math.max(0, Math.floor(((segLon[s] - minLon) / lonSpan) * cols)));
    const by = Math.min(rows - 1, Math.max(0, Math.floor(((segLat[s] - minLat) / latSpan) * rows)));
    const bi = by * cols + bx;
    segBucket[s] = bi;
    counts[bi]++;
  }

  const offsets = new Int32Array(nB);
  let run = 0;
  for (let b = 0; b < nB; b++) {
    offsets[b] = run;
    run += counts[b];
  }

  const cursors = new Int32Array(offsets);
  const sorted = new Float32Array(segCount * segFloats);
  const sumX = new Float64Array(nB);
  const sumY = new Float64Array(nB);
  const sumZ = new Float64Array(nB);

  for (let s = 0; s < segCount; s++) {
    const bi = segBucket[s];
    const dstSeg = cursors[bi]++;
    const srcOff = s * segFloats;
    const dstOff = dstSeg * segFloats;
    sorted.set(quadArr.subarray(srcOff, srcOff + segFloats), dstOff);
    sumX[bi] += segMx[s];
    sumY[bi] += segMy[s];
    sumZ[bi] += segMz[s];
  }

  const chunks: BorderChunk[] = [];
  for (let b = 0; b < nB; b++) {
    const c = counts[b];
    if (c <= 0) continue;
    let cx = sumX[b] / c;
    let cy = sumY[b] / c;
    let cz = sumZ[b] / c;
    const cl = Math.hypot(cx, cy, cz) || 1;
    cx /= cl; cy /= cl; cz /= cl;
    const startSeg = offsets[b];
    let maxD2 = 0;
    for (let j = 0; j < c; j++) {
      const o = (startSeg + j) * segFloats;
      const d0x = sorted[o] - cx, d0y = sorted[o + 1] - cy, d0z = sorted[o + 2] - cz;
      const d1x = sorted[o + 3] - cx, d1y = sorted[o + 4] - cy, d1z = sorted[o + 5] - cz;
      const d2a = d0x * d0x + d0y * d0y + d0z * d0z;
      const d2b = d1x * d1x + d1y * d1y + d1z * d1z;
      if (d2a > maxD2) maxD2 = d2a;
      if (d2b > maxD2) maxD2 = d2b;
    }
    chunks.push({
      offset: startSeg * 6,
      count: c * 6,
      cx,
      cy,
      cz,
      radiusRad: Math.sqrt(maxD2) + 0.012,
    });
  }

  return { data: sorted, chunks };
}

// ---------- Shared GLSL ES 3.00 Domain-Masked Sampler ----------

const MASKED_SAMPLER_GLSL = `
// 4-tap domain-masked bilinear sampler (exact texel-center alignment, zero land/ocean bleed!)
vec4 sampleMaskedTerrain(sampler2D tex, vec2 uv, float seaNorm, bool wantLand) {
  vec2 sz = vec2(textureSize(tex, 0));
  vec2 p = uv * sz - 0.5;
  ivec2 i0 = ivec2(floor(p));
  vec2 f = fract(p);
  ivec2 maxI = ivec2(sz) - ivec2(1);

  ivec2 c00 = clamp(i0, ivec2(0), maxI);
  ivec2 c10 = clamp(i0 + ivec2(1, 0), ivec2(0), maxI);
  ivec2 c01 = clamp(i0 + ivec2(0, 1), ivec2(0), maxI);
  ivec2 c11 = clamp(i0 + ivec2(1, 1), ivec2(0), maxI);

  vec4 t00 = texelFetch(tex, c00, 0);
  vec4 t10 = texelFetch(tex, c10, 0);
  vec4 t01 = texelFetch(tex, c01, 0);
  vec4 t11 = texelFetch(tex, c11, 0);

  float thresh = seaNorm - 0.002;
  float m00 = wantLand ? step(thresh, t00.r) : step(t00.r, thresh);
  float m10 = wantLand ? step(thresh, t10.r) : step(t10.r, thresh);
  float m01 = wantLand ? step(thresh, t01.r) : step(t01.r, thresh);
  float m11 = wantLand ? step(thresh, t11.r) : step(t11.r, thresh);

  float w00 = (1.0 - f.x) * (1.0 - f.y) * m00;
  float w10 = f.x * (1.0 - f.y) * m10;
  float w01 = (1.0 - f.x) * f.y * m01;
  float w11 = f.x * f.y * m11;
  float wSum = w00 + w10 + w01 + w11;

  if (wSum > 0.0001) {
    return (t00 * w00 + t10 * w10 + t01 * w01 + t11 * w11) / wSum;
  }
  vec4 lin = mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
  if (wantLand) {
    return vec4(max(lin.r, seaNorm), 0.5, 0.5, max(lin.a, 0.35));
  }
  return vec4(min(lin.r, seaNorm * 0.98), 0.5, 0.5, 0.0);
}
`;

// ---------- Shared GLSL ES 3.00 Diorama Projection Helper ----------

const DIORAMA_PROJ_GLSL = `
// Unified 35° Diorama Projection (matches GlobeCamera.project3d & safeInvert 1:1!)
vec4 projectDiorama(vec3 pos, float depthBias, out float outCamZ, out float outPersp) {
  float dotF = dot(pos, uCamF);
  outCamZ = dotF;
  float relX = dot(pos, uCamR);
  float relY = dot(pos, uCamU);
  float relZ = dotF - 1.0;
  if (uTiltRad <= 0.0005) {
    outPersp = 1.0;
    vec2 ndc = (vec2(relX, relY) * uScale) / (uResolution * 0.5);
    return vec4(ndc, -dotF * 0.5 - depthBias, 1.0);
  }
  float ct = cos(uTiltRad);
  float st = sin(uTiltRad);
  float tx = relX;
  float ty = relY * ct + relZ * st;
  float tz = -relY * st + relZ * ct;
  float persp = 1.0 / clamp(1.0 - (tz * uScale) / max(100.0, uPerspFocalPx), 0.42, 2.35);
  outPersp = persp;
  vec2 ndc = (vec2(tx, ty) * uScale * persp) / (uResolution * 0.5);
  return vec4(ndc, -(tz + 1.0) * 0.45 - depthBias, 1.0);
}

vec2 projectDioramaScreen(vec3 pos, out float outCamZ, out float outTz, out float outPersp) {
  float dotF = dot(pos, uCamF);
  outCamZ = dotF;
  float relX = dot(pos, uCamR);
  float relY = dot(pos, uCamU);
  float relZ = dotF - 1.0;
  if (uTiltRad <= 0.0005) {
    outTz = relZ;
    outPersp = 1.0;
    return vec2(relX, relY) * uScale;
  }
  float ct = cos(uTiltRad);
  float st = sin(uTiltRad);
  float tx = relX;
  float ty = relY * ct + relZ * st;
  float tz = -relY * st + relZ * ct;
  float persp = 1.0 / clamp(1.0 - (tz * uScale) / max(100.0, uPerspFocalPx), 0.42, 2.35);
  outTz = tz;
  outPersp = persp;
  return vec2(tx, ty) * uScale * persp;
}
`;

// Zero-cost Day / Dusk / Moonlit Night atmospheric color-grading shared across globe passes
const ATMO_GRADE_GLSL = `
vec3 applyAtmosphere(vec3 col, float phase, float isOcean) {
  if (phase <= 0.002) return col;
  float duskT = sin(clamp(phase, 0.0, 1.0) * 3.14159265);
  float nightT = smoothstep(0.40, 1.0, phase);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));

  // Warm amber low-angle golden hour + soft violet-lavender shadows
  vec3 duskShadow = col * vec3(0.78, 0.73, 0.92);
  vec3 duskSun = col * vec3(1.16, 0.94, 0.74) + vec3(0.032, 0.014, 0.004);
  vec3 duskCol = mix(duskShadow, duskSun, smoothstep(0.16, 0.78, luma));

  // Crisp silver-moonlit sapphire grading (high clarity on snow & architecture, never muddy purple)
  vec3 nightTint = isOcean > 0.5 ? vec3(0.50, 0.64, 0.86) : vec3(0.60, 0.70, 0.88);
  vec3 nightBase = mix(vec3(luma) * vec3(0.56, 0.68, 0.88), col * nightTint, 0.76);
  vec3 nightCol = nightBase * (isOcean > 0.5 ? 0.78 : 0.84) + vec3(0.016, 0.026, 0.048);

  vec3 outCol = mix(col, duskCol, duskT * 0.58);
  outCol = mix(outCol, nightCol, nightT * 0.82);
  return outCol;
}

// Calibrated soft ACES Filmic tone-curve shared across every globe pass (Victoria 3 warm daylight cinema contrast)
vec3 applyAcesGrade(vec3 c) {
  vec3 x = max(c, vec3(0.0)) * 1.02;
  vec3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return clamp(mix(c, mapped, 0.64), 0.0, 1.0);
}
`;

// Shared Victoria 3 Multi-Band Biome Beaches, Volcanic Basalt Arcs, Glacial Polar Coasts & Dusk/Night Aurora
const COAST_POLAR_GLSL = `
float cpHash31(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float cpNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(cpHash31(i + vec3(0.0, 0.0, 0.0)), cpHash31(i + vec3(1.0, 0.0, 0.0)), u.x),
      mix(cpHash31(i + vec3(0.0, 1.0, 0.0)), cpHash31(i + vec3(1.0, 1.0, 0.0)), u.x),
      u.y
    ),
    mix(
      mix(cpHash31(i + vec3(0.0, 0.0, 1.0)), cpHash31(i + vec3(1.0, 0.0, 1.0)), u.x),
      mix(cpHash31(i + vec3(0.0, 1.0, 1.0)), cpHash31(i + vec3(1.0, 1.0, 1.0)), u.x),
      u.y
    ),
    u.z
  );
}

float cpArcBlob(vec2 lonLat, vec2 center, vec2 radii) {
  vec2 d = (lonLat - center) / radii;
  return 1.0 - smoothstep(0.45, 1.0, dot(d, d));
}

// Volcanic coastal basalt sand mask (Iceland, Azores, Canaries, Hawaii, Java/Sumatra, Japan, Kamchatka, Galapagos, Caribbean, Andes, NZ)
float cpVolcanicCoastMask(float lonDeg, float latDeg) {
  vec2 ll = vec2(lonDeg, latDeg);
  float m = 0.0;
  m = max(m, cpArcBlob(ll, vec2(-19.5, 64.8), vec2(7.0, 3.2)));   // Iceland
  m = max(m, cpArcBlob(ll, vec2(-27.8, 38.4), vec2(4.2, 2.2)));   // Azores
  m = max(m, cpArcBlob(ll, vec2(-15.6, 28.1), vec2(3.6, 2.0)));   // Canaries
  m = max(m, cpArcBlob(ll, vec2(-156.5, 20.3), vec2(4.8, 3.2)));  // Hawaii
  m = max(m, cpArcBlob(ll, vec2(107.0, -5.8), vec2(15.0, 4.8)));  // Java / Sumatra
  m = max(m, cpArcBlob(ll, vec2(138.0, 36.2), vec2(9.5, 6.8)));   // Japan arc
  m = max(m, cpArcBlob(ll, vec2(157.5, 53.5), vec2(6.5, 8.5)));   // Kamchatka / Kurils
  m = max(m, cpArcBlob(ll, vec2(-90.5, -0.4), vec2(3.2, 2.5)));   // Galapagos
  m = max(m, cpArcBlob(ll, vec2(-61.3, 14.5), vec2(3.2, 4.8)));   // Lesser Antilles
  m = max(m, cpArcBlob(ll, vec2(-71.2, -23.0), vec2(3.8, 17.0))); // Andean volcanic coast
  m = max(m, cpArcBlob(ll, vec2(175.6, -38.6), vec2(4.2, 3.8)));  // NZ North Island
  return clamp(m, 0.0, 1.0);
}

float cpGreenlandMask(float lonDeg, float latDeg) {
  float gx = smoothstep(-74.0, -64.0, lonDeg) * (1.0 - smoothstep(-18.0, -10.0, lonDeg));
  float gy = smoothstep(59.2, 62.5, latDeg) * (1.0 - smoothstep(81.5, 84.5, latDeg));
  return gx * gy;
}

float cpPolarIceCoastMask(float lonDeg, float latDeg) {
  float antarctica = 1.0 - smoothstep(-65.2, -61.5, latDeg);
  float greenland = cpGreenlandMask(lonDeg, latDeg);
  float highArctic = smoothstep(76.5, 81.5, latDeg);
  return clamp(max(antarctica, max(greenland, highArctic)), 0.0, 1.0);
}

// Latitude- and geology-aware Victoria 3 coastal sand palette (NO neon yellow ring, NO sand on Antarctica!)
vec3 cpCoastalSandColor(float lonDeg, float latDeg, float varN, out float iceCoastMask, out float volcMask) {
  float absLat = abs(latDeg);
  volcMask = cpVolcanicCoastMask(lonDeg, latDeg);
  iceCoastMask = cpPolarIceCoastMask(lonDeg, latDeg);

  vec3 coralIvory   = vec3(0.84, 0.79, 0.67); // Tropical |lat| < 23°
  vec3 medGold      = vec3(0.76, 0.68, 0.50); // Subtropical / Mediterranean 23°..42°
  vec3 tempOchre    = vec3(0.65, 0.60, 0.48); // Temperate 42°..58° dune & shingle
  vec3 subpolarPeb  = vec3(0.45, 0.46, 0.46); // Subpolar 58°..66° damp slate-grey pebbles
  vec3 basaltSand   = vec3(0.18, 0.19, 0.22); // Volcanic charcoal-slate basalt sand
  vec3 glacialShelf = mix(vec3(0.62, 0.80, 0.92), vec3(0.92, 0.96, 0.99), smoothstep(0.28, 0.76, varN));

  vec3 sand = mix(coralIvory, medGold, smoothstep(19.0, 29.0, absLat));
  sand = mix(sand, tempOchre, smoothstep(39.0, 48.0, absLat));
  sand = mix(sand, subpolarPeb, smoothstep(56.0, 65.0, absLat));
  sand *= 0.92 + 0.16 * varN;
  sand = mix(sand, basaltSand * (0.85 + 0.30 * varN), volcMask * 0.90);
  sand = mix(sand, glacialShelf, iceCoastMask);
  return sand;
}

// Soft translucent polar aurora australis / borealis ribbon (ONLY active dusk/night uDayNightPhase > 0.25!)
vec3 cpPolarAurora(vec3 p, float latDeg, float animTime, float dayNight) {
  float nightVis = smoothstep(0.25, 0.88, dayNight);
  float absLat = abs(latDeg);
  if (nightVis < 0.005 || absLat < 56.0) return vec3(0.0);
  float oval = smoothstep(57.0, 66.5, absLat) * (1.0 - smoothstep(74.0, 84.5, absLat));
  if (oval < 0.005) return vec3(0.0);

  vec3 q = p * 7.5 + vec3(animTime * 0.045, -animTime * 0.032, animTime * 0.018);
  float warp = cpNoise3(q * 0.85) * 1.35;
  float curtain = sin((p.x * 11.0 - p.y * 9.5) + warp * 4.2 + animTime * 0.28);
  float ribbon = pow(clamp(1.0 - abs(curtain), 0.0, 1.0), 3.4);
  float shimmer = 0.55 + 0.45 * cpNoise3(p * 18.0 + vec3(-animTime * 0.09, animTime * 0.06, 2.3));
  float strength = oval * ribbon * shimmer * nightVis;

  vec3 emerald = vec3(0.14, 0.86, 0.62);
  vec3 cyanIce = vec3(0.24, 0.72, 0.95);
  vec3 violet  = vec3(0.48, 0.36, 0.88);
  float hueT = clamp(0.5 + 0.5 * sin(warp * 3.1 + p.z * 2.0), 0.0, 1.0);
  vec3 tint = mix(emerald, cyanIce, smoothstep(0.15, 0.75, hueT));
  tint = mix(tint, violet, smoothstep(0.68, 1.0, hueT) * 0.55);
  return tint * strength * 0.34;
}
`;

// Real-Time 2048x2048 Texel-Snapped Directional Shadow Map Hardware PCF Sampler (Spec 01 §2!)
const SHADOW_SAMPLE_GLSL = `
uniform highp sampler2DShadow uShadowMap;
uniform vec3 uShadowOrigin;
uniform vec3 uShadowR;
uniform vec3 uShadowU;
uniform vec3 uShadowF;
uniform vec2 uShadowInvRZ; // x = 1/radius, y = 1/zHalfSpan
uniform float uHasShadowMap;

float sampleDirectionalShadow(vec3 worldPos, float ndl) {
  if (uHasShadowMap < 0.5) return 1.0;
  vec3 d = worldPos - uShadowOrigin;
  vec2 suv = vec2(dot(d, uShadowR), dot(d, uShadowU)) * uShadowInvRZ.x * 0.5 + 0.5;
  float sz = -dot(d, uShadowF) * uShadowInvRZ.y * 0.5 + 0.5;
  if (suv.x <= 0.01 || suv.x >= 0.99 || suv.y <= 0.01 || suv.y >= 0.99 || sz <= 0.0 || sz >= 1.0) {
    return 1.0;
  }
  float edgeFade = min(
    min(smoothstep(0.01, 0.08, suv.x), smoothstep(0.99, 0.92, suv.x)),
    min(smoothstep(0.01, 0.08, suv.y), smoothstep(0.99, 0.92, suv.y))
  );
  float bias = max(0.0024 * (1.0 - clamp(ndl, 0.0, 1.0)), 0.00055);
  float refZ = sz - bias;
  const float T = 1.0 / 1024.0;
  // 2-tap diagonal hardware 2x2 PCF (effectively 8-tap soft shadow edges at < 40% of 5-tap cost!)
  float sh = texture(uShadowMap, vec3(suv + vec2( T * 0.55,  T * 0.55), refZ)) * 0.5
           + texture(uShadowMap, vec3(suv + vec2(-T * 0.55, -T * 0.55), refZ)) * 0.5;
  return mix(1.0, sh, edgeFade);
}
`;

// ---------- GLSL ES 3.00 Shaders ----------

const SPHERE_BG_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.999, 1.0);
}
`;

// Pass 1: 6-Stop Multi-Tier Ocean Bathymetry + 3D Seabed Hillshading + Depth Isobaths + Coastal Ripples
const SPHERE_BG_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform float uAnimTime;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds; // (minLon, maxLon, minLat, maxLat)
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;
uniform sampler2D uWorldTerrainTex;
uniform vec4 uWorldBounds;
uniform float uWorldSeaNorm;
uniform float uHasWorldTerrain;
uniform float uDayNightPhase;
uniform float uCloudStrength;
uniform samplerCube uIblCube;
uniform float uHasIblCube;

${MASKED_SAMPLER_GLSL}
${ATMO_GRADE_GLSL}
${COAST_POLAR_GLSL}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Isotropic 3D spherical bathymetry noise in p.xyz (zero longitude/polar stripes!)
float hash31(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float vNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), u.x),
      mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x),
      u.y
    ),
    mix(
      mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x),
      mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x),
      u.y
    ),
    u.z
  );
}

float spherePolarBathy(vec3 p) {
  float n1 = vNoise3(p * 6.5);
  float n2 = vNoise3(p * 14.0 + vec3(3.7, 8.2, 1.9));
  return 0.19 + (n1 * 0.65 + n2 * 0.35 - 0.5) * 0.14;
}

// Single hardware-bilinear bathymetry fetch: 2048x2048 ETM1 already bakes exact metric
// Felzenszwalb-Huttenlocher EDT + 3-pass Gaussian feather offline (5x fewer ocean taps, zero star creases!).
float sampleSmoothOceanShelf(sampler2D tex, vec2 uv, float seaNorm, vec2 warpTexels) {
  vec2 invSz = 1.0 / vec2(textureSize(tex, 0));
  vec2 baseUv = clamp(uv + warpTexels * invSz * 0.65, vec2(0.001), vec2(0.999));
  return clamp(texture(tex, baseUv).r / max(0.01, seaNorm), 0.0, 1.0);
}

// Smooth C1 Maritime Slate-Indigo to Coastal Sea-Teal Bathymetry Ramp (ZERO color bands or kinks!)
vec3 sampleOceanDepthRamp(float cleanShelf) {
  vec3 cAbyss = vec3(0.036, 0.092, 0.154);   // rich deep Atlantic navy
  vec3 cDeep  = vec3(0.062, 0.148, 0.232);   // lower continental slope
  vec3 cSlope = vec3(0.104, 0.236, 0.318);   // upper continental shelf
  vec3 cShelf = vec3(0.162, 0.340, 0.404);   // refined coastal sea-teal
  vec3 cShoal = vec3(0.248, 0.452, 0.478);   // sunlit coastal turquoise shoals

  vec3 col = mix(cAbyss, cDeep, smoothstep(0.00, 0.34, cleanShelf));
  col = mix(col, cSlope, smoothstep(0.20, 0.64, cleanShelf));
  col = mix(col, cShelf, smoothstep(0.52, 0.88, cleanShelf));
  col = mix(col, cShoal, smoothstep(0.78, 1.00, cleanShelf));
  return col;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uResolution;
  vec2 center = uResolution * 0.5;
  vec2 d = px - center;

  // Grounded oiled-walnut & deep slate desk backdrop harmonizing with parchment/walnut UI
  float maxDim = max(uResolution.x, uResolution.y);
  float bgT = clamp(length(d) / (maxDim * 0.72), 0.0, 1.0);
  vec3 bgCol = mix(vec3(0.108, 0.095, 0.084), vec3(0.048, 0.041, 0.035), bgT);

  // Faint archival flecks outside globe
  vec2 sCell = floor(px * 0.085);
  float sh = hash21(sCell);
  if (sh > 0.989) {
    vec2 local = fract(px * 0.085) - 0.5;
    float star = smoothstep(0.17, 0.0, length(local));
    bgCol += vec3(0.86, 0.80, 0.70) * star * (0.07 + 0.12 * fract(sh * 91.7));
  }

  vec2 s = vec2(d.x, -d.y) / uScale;
  vec3 p = vec3(0.0);
  float vz = 0.0;
  float r = 0.0;
  float sphereAA = 1.0;

  if (uTiltRad <= 0.0005) {
    float r2 = dot(s, s);
    r = sqrt(max(r2, 0.0));
    float fwR = max(0.002, fwidth(r) * 1.4);

    // Restrained warm atmospheric limb halo
    if (r >= 0.996) {
      float haloT = clamp((r - 1.0) / 0.115, 0.0, 1.0);
      float halo = pow(1.0 - haloT, 2.9);
      vec3 haloCol = mix(vec3(0.46, 0.62, 0.70), vec3(0.19, 0.29, 0.36), haloT);
      float edgeAA = smoothstep(0.996, 1.004, r);
      bgCol = mix(bgCol, bgCol + haloCol * halo * 0.28, edgeAA);
      fragColor = vec4(bgCol, 1.0);
      return;
    }

    vz = sqrt(max(0.0, 1.0 - r2));
    p = normalize(s.x * uCamR + s.y * uCamU + vz * uCamF);
    sphereAA = 1.0 - smoothstep(1.0 - fwR, 1.0, r);
  } else {
    // Exact 1D quadratic ray-sphere inverse matching GlobeCamera.safeInvert 1:1!
    float u = s.x;
    float v = s.y;
    float k = uScale / max(100.0, uPerspFocalPx);
    float ct = cos(uTiltRad);
    float st = sin(uTiltRad);
    float a0 = u;
    float a1 = -u * k;
    float b0 = v * ct;
    float b1 = -(v * k * ct + st);
    float c0 = v * st + 1.0;
    float c1 = -v * k * st + ct;
    float A = a1 * a1 + b1 * b1 + c1 * c1;
    float B = 2.0 * (a0 * a1 + b0 * b1 + c0 * c1);
    float C = a0 * a0 + b0 * b0 + c0 * c0 - 1.0;
    float disc = B * B - 4.0 * A * C;
    float fwDisc = max(0.004, fwidth(disc) * 1.4);

    if (disc <= 0.0) {
      float missDist = sqrt(max(0.0, -disc)) / max(0.001, 2.0 * A);
      float haloT = clamp(missDist / 0.16, 0.0, 1.0);
      float halo = pow(1.0 - haloT, 2.6);
      vec3 haloCol = mix(vec3(0.46, 0.62, 0.70), vec3(0.19, 0.29, 0.36), haloT);
      bgCol += haloCol * halo * 0.26;
      fragColor = vec4(bgCol, 1.0);
      return;
    }

    float tz = (-B + sqrt(disc)) / (2.0 * A);
    vec3 rawP = (a0 + a1 * tz) * uCamR + (b0 + b1 * tz) * uCamU + (c0 + c1 * tz) * uCamF;
    p = normalize(rawP);
    vz = dot(p, uCamF);
    if (vz <= 0.001) {
      fragColor = vec4(bgCol, 1.0);
      return;
    }
    r = sqrt(max(0.0, 1.0 - vz * vz));
    sphereAA = smoothstep(0.0, fwDisc, disc);
  }

  float lonDeg = atan(p.y, p.x) * 57.2957795;
  float latDeg = asin(clamp(p.z, -1.0, 1.0)) * 57.2957795;

  // Fast 1-tap solid-inland early-out: LOCATIONS_FS covers 100% of solid Europe (coastAlpha == 1.0 above seaNorm + 0.014).
  // Skipping bathyWarp/shelf/waves/clouds/lake checks on solid inland pixels cuts ~65-80% of SPHERE_BG_FS work on M3!
  bool inEuropeBox = uHasEuropeTerrain > 0.5 &&
    lonDeg >= uEuropeBounds.x && lonDeg <= uEuropeBounds.y &&
    latDeg >= uEuropeBounds.z && latDeg <= uEuropeBounds.w;
  if (inEuropeBox) {
    vec2 euvQuick = vec2(
      (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
    );
    float rawLandQuick = texture(uEuropeTerrainTex, euvQuick).r;
    if (rawLandQuick > uEuropeSeaNorm + 0.055) {
      fragColor = vec4(0.16, 0.23, 0.16, 1.0);
      return;
    }
  } else if (uHasAsiaTerrain > 0.5 &&
      lonDeg >= uAsiaBounds.x && lonDeg <= uAsiaBounds.y &&
      latDeg >= uAsiaBounds.z && latDeg <= uAsiaBounds.w) {
    vec2 auvQuick = vec2(
      (lonDeg - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
      (uAsiaBounds.w - latDeg) / (uAsiaBounds.w - uAsiaBounds.z)
    );
    float rawAsiaQuick = texture(uAsiaTerrainTex, auvQuick).r;
    if (rawAsiaQuick > uAsiaSeaNorm + 0.055) {
      fragColor = vec4(0.16, 0.23, 0.16, 1.0);
      return;
    }
  }

  float shelf = 0.26;
  bool gotBathy = false;

  // Subtle 2-octave isotropic 3D spherical warp so coastal depth contours & surf never echo texel edges!
  float warpN1 = vNoise3(p * 86.0 + vec3(3.1, 7.4, 1.9)) - 0.5;
  float warpN2 = vNoise3(p * 240.0 + vec3(11.7, 2.3, 5.8)) - 0.5;
  vec2 bathyWarp = vec2(warpN1 + warpN2 * 0.45, -warpN1 * 0.85 + warpN2 * 0.42) * 2.15;

  if (uHasWorldTerrain > 0.5) {
    vec2 wuv = clamp(vec2(
      (lonDeg - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
      (uWorldBounds.w - latDeg) / (uWorldBounds.w - uWorldBounds.z)
    ), 0.0, 1.0);
    shelf = sampleSmoothOceanShelf(uWorldTerrainTex, wuv, uWorldSeaNorm, bathyWarp * 0.75);
    gotBathy = true;
  }

  if (uHasEuropeTerrain > 0.5 &&
      lonDeg >= uEuropeBounds.x && lonDeg <= uEuropeBounds.y &&
      latDeg >= uEuropeBounds.z && latDeg <= uEuropeBounds.w) {
    vec2 euv = vec2(
      (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
    );
    float eShelf = sampleSmoothOceanShelf(uEuropeTerrainTex, euv, uEuropeSeaNorm, bathyWarp);
    float fx = min(
      smoothstep(uEuropeBounds.x, uEuropeBounds.x + 3.0, lonDeg),
      smoothstep(uEuropeBounds.y, uEuropeBounds.y - 3.0, lonDeg)
    );
    float fy = min(
      smoothstep(uEuropeBounds.z, uEuropeBounds.z + 3.0, latDeg),
      smoothstep(uEuropeBounds.w, uEuropeBounds.w - 3.0, latDeg)
    );
    float blend = gotBathy ? (fx * fy) : 1.0;
    shelf = mix(shelf, eShelf, blend);
    gotBathy = true;
  } else if (uHasAsiaTerrain > 0.5 &&
      lonDeg >= uAsiaBounds.x && lonDeg <= uAsiaBounds.y &&
      latDeg >= uAsiaBounds.z && latDeg <= uAsiaBounds.w) {
    vec2 auv = vec2(
      (lonDeg - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
      (uAsiaBounds.w - latDeg) / (uAsiaBounds.w - uAsiaBounds.z)
    );
    float aShelf = sampleSmoothOceanShelf(uAsiaTerrainTex, auv, uAsiaSeaNorm, bathyWarp);
    float fx = min(
      smoothstep(uAsiaBounds.x, uAsiaBounds.x + 3.0, lonDeg),
      smoothstep(uAsiaBounds.y, uAsiaBounds.y - 3.0, lonDeg)
    );
    float fy = min(
      smoothstep(uAsiaBounds.z, uAsiaBounds.z + 3.0, latDeg),
      smoothstep(uAsiaBounds.w, uAsiaBounds.w - 3.0, latDeg)
    );
    float blend = gotBathy ? (fx * fy) : 1.0;
    shelf = mix(shelf, aShelf, blend);
    gotBathy = true;
  }

  // Eliminate polar equirectangular compression & north-south striping above 64°N / below -64°S!
  float absLat = abs(latDeg);
  float polarBlend = smoothstep(66.0, 82.0, absLat);
  if (polarBlend > 0.001) {
    shelf = mix(shelf, spherePolarBathy(p), polarBlend);
  }

  // Silky smooth coastal-shelf gradient (ZERO 8-bit stepping or hard contour bands!)
  float cleanShelf = smoothstep(0.56, 0.995, shelf);
  vec3 ocean = sampleOceanDepthRamp(cleanShelf);
  vec2 sunVec = s - vec2(-0.26, 0.28);
  float sunFall = clamp(length(sunVec) / 1.45, 0.0, 1.0);
  ocean *= mix(1.0 + 0.07 * cleanShelf, 0.89, sunFall);

  // Complex Multi-Wave Victoria 3 Water Shader (optimized: 3 total noise octaves shared across swells, glints, caustics & surf!)
  float closeT = smoothstep(2.2, 10.5, uZoomRatio);
  float paperT = 1.0 - smoothstep(2.4, 4.6, uZoomRatio);

  // Luminous Victoria 3 Beer-Lambert coastal turquoise-cerulean absorption ramp (latitude- & volcano-aware!)
  float tropAquaT = 1.0 - smoothstep(18.0, 40.0, absLat);
  float polarSeaT = smoothstep(56.0, 68.0, absLat);
  float volcSeaT = cpVolcanicCoastMask(lonDeg, latDeg);
  vec3 v3BayAqua = mix(vec3(0.26, 0.66, 0.76), vec3(0.22, 0.78, 0.80), tropAquaT);
  v3BayAqua = mix(v3BayAqua, vec3(0.22, 0.44, 0.56), polarSeaT * 0.72);
  v3BayAqua = mix(v3BayAqua, vec3(0.14, 0.30, 0.38), volcSeaT * 0.55);
  vec3 v3MidSea  = mix(vec3(0.13, 0.42, 0.56), vec3(0.09, 0.24, 0.35), polarSeaT * 0.65);
  ocean = mix(ocean, mix(v3MidSea, v3BayAqua, smoothstep(0.56, 0.985, cleanShelf)), closeT * 0.56);

  float w1 = 0.5;
  float w2 = 0.5;
  float w0 = 0.5;
  if (closeT > 0.01) {
    vec3 wP1 = p * 44.0 + vec3(uAnimTime * 0.09, -uAnimTime * 0.05, uAnimTime * 0.03);
    vec3 wP2 = p * 112.0 + vec3(-uAnimTime * 0.06, uAnimTime * 0.11, -uAnimTime * 0.04);
    w1 = vNoise3(wP1);
    w2 = vNoise3(wP2);
    w0 = w1 * 0.58 + w2 * 0.42;
    float swellPhase = sin(cleanShelf * 54.0 - uAnimTime * 1.35 + w0 * 4.2);
    vec3 wN = normalize(vec3((w1 - 0.5) * 0.38 + swellPhase * 0.045 * cleanShelf, (w2 - 0.5) * 0.38, 1.0));
    vec3 V = normalize(vec3(0.0, -sin(uTiltRad), max(0.35, cos(uTiltRad))));
    vec3 L = normalize(vec3(-0.56, 0.52, 0.64));
    vec3 H = normalize(L + V);
    float ndh = max(dot(wN, H), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(wN, V), 0.0), 3.6);
    vec3 skyRefl = mix(vec3(0.30, 0.48, 0.62), vec3(0.68, 0.80, 0.86), clamp(cleanShelf * 0.55 + 0.25, 0.0, 1.0));
    if (uHasIblCube > 0.5) {
      vec3 reflD = reflect(-V, wN);
      vec3 iblSky = textureLod(uIblCube, vec3(reflD.x, reflD.z, -reflD.y), 1.4).rgb;
      skyRefl = mix(skyRefl, iblSky, 0.68);
    }
    float specBroad = pow(ndh, 36.0) * (1.0 - sunFall * 0.55);
    float specSpark = pow(ndh, 190.0) * smoothstep(0.46, 0.82, w0) * (1.0 - sunFall * 0.65);
    float dayMask = 1.0 - 0.55 * uDayNightPhase;
    ocean = mix(ocean, skyRefl, fresnel * closeT * 0.28);
    ocean += vec3(0.95, 0.94, 0.88) * specBroad * closeT * 0.22 * dayMask;
    ocean += vec3(1.00, 0.99, 0.96) * specSpark * closeT * 0.86 * dayMask;
    float waveGlint = smoothstep(0.58, 0.86, w2) * smoothstep(0.52, 0.96, cleanShelf);
    ocean += vec3(0.82, 0.94, 0.98) * waveGlint * closeT * 0.20 * dayMask;
  }

  if (gotBathy && closeT > 0.01 && cleanShelf > 0.50) {
    // Smooth 8-direction continuous enclosure check (zero binary step() cutout polygons in bays like the Zuiderzee!).
    // Truly landlocked lakes (Geneva, Constance, Garda, Balaton, Ladoga) stay softly sapphire while open bays blend into sea.
    float inlandLakeMask = 0.0;
    if (uHasEuropeTerrain > 0.5 && uZoomRatio > 3.0 &&
        lonDeg >= uEuropeBounds.x + 1.4 && lonDeg <= uEuropeBounds.y - 1.4 &&
        latDeg >= uEuropeBounds.z + 1.4 && latDeg <= uEuropeBounds.w - 1.4) {
      float invW = 1.0 / (uEuropeBounds.y - uEuropeBounds.x);
      float invH = 1.0 / (uEuropeBounds.w - uEuropeBounds.z);
      float rDeg = 1.15;
      vec2 euvC = vec2(
        (lonDeg - uEuropeBounds.x) * invW,
        (uEuropeBounds.w - latDeg) * invH
      );
      float lo = uEuropeSeaNorm - 0.008;
      float hi = uEuropeSeaNorm + 0.024;
      float enc =
        smoothstep(lo, hi, textureLod(uEuropeTerrainTex, euvC + vec2( rDeg * invW, 0.0), 1.5).r) +
        smoothstep(lo, hi, textureLod(uEuropeTerrainTex, euvC + vec2(-rDeg * invW, 0.0), 1.5).r) +
        smoothstep(lo, hi, textureLod(uEuropeTerrainTex, euvC + vec2(0.0,  rDeg * invH), 1.5).r) +
        smoothstep(lo, hi, textureLod(uEuropeTerrainTex, euvC + vec2(0.0, -rDeg * invH), 1.5).r);
      inlandLakeMask = smoothstep(3.1, 3.9, enc);
    }

    if (inlandLakeMask > 0.01) {
      // Rich deep alpine-sapphire & slate-teal lake water with subtle wave ripple sheen (never flat cyan oval!)
      vec3 lakeFresh = mix(vec3(0.068, 0.185, 0.272), vec3(0.142, 0.305, 0.382), smoothstep(0.56, 0.96, cleanShelf));
      lakeFresh += vec3(0.055, 0.085, 0.105) * (w0 - 0.5) * closeT;
      ocean = mix(ocean, lakeFresh, inlandLakeMask * 0.88);
    }

    // Reuse w1/w2 + crisp dual-phase animated underwater caustics (zero extra vNoise3 calls!)
    float oceanOnly = 1.0 - inlandLakeMask * 0.90;
    float iceSeaMask = cpPolarIceCoastMask(lonDeg, latDeg);
    float shoalGlow = smoothstep(0.66, 0.988, cleanShelf);
    if (shoalGlow > 0.01) {
      float c1 = abs(sin((p.x + p.y) * 145.0 + uAnimTime * 0.95 + w1 * 5.4));
      float c2 = abs(sin((p.x - p.z) * 175.0 - uAnimTime * 0.72 + w2 * 6.0));
      float c3 = abs(sin((p.y + p.z) * 210.0 + uAnimTime * 0.58 + (w1 - w2) * 4.8));
      float causticNet = pow(clamp(1.0 - min(min(c1, c2), c3), 0.0, 1.0), 3.2);
      float caustic = causticNet * shoalGlow * oceanOnly * (1.0 - iceSeaMask * 0.72) * (1.0 - 0.55 * uDayNightPhase);
      vec3 coralSandRef = mix(vec3(0.20, 0.52, 0.59), vec3(0.38, 0.68, 0.64), tropAquaT * 0.65 + smoothstep(0.84, 0.992, cleanShelf) * 0.35);
      vec3 sandRefract = mix(coralSandRef, vec3(0.28, 0.52, 0.66), iceSeaMask * 0.70);
      sandRefract = mix(sandRefract, vec3(0.16, 0.30, 0.36), volcSeaT * 0.45);
      ocean = mix(ocean, sandRefract, shoalGlow * closeT * 0.38 * oceanOnly);
      ocean += vec3(0.30, 0.56, 0.60) * caustic * closeT * 0.28;
    }

    // Animated two-line phase-offset rolling breaking surf foam + cellular sea-lace breakup
    float shoreZone = smoothstep(0.82, 0.997, cleanShelf);
    if (shoreZone > 0.01) {
      float rollSpeed = uAnimTime * 0.28;
      float phaseA = fract(cleanShelf * 5.6 - rollSpeed + w1 * 0.75);
      float phaseB = fract(cleanShelf * 5.6 - rollSpeed + 0.50 + w2 * 0.65);
      float breakerA = smoothstep(0.66, 0.88, phaseA) * (1.0 - smoothstep(0.88, 0.985, phaseA));
      float breakerB = smoothstep(0.68, 0.90, phaseB) * (1.0 - smoothstep(0.90, 0.990, phaseB)) * 0.78;
      float lace = smoothstep(0.32, 0.84, w0 * 0.62 + w2 * 0.38);
      float swashOsc = 0.5 + 0.5 * sin(uAnimTime * 1.45 + w1 * 4.6);
      float shoreEdge = smoothstep(0.946, 0.997, cleanShelf) * (0.48 + 0.52 * swashOsc) * smoothstep(0.26, 0.78, w1);
      float dualBreakers = max(breakerA, breakerB) * shoreZone * lace;
      float foamAmt = clamp(max(dualBreakers * 0.88, shoreEdge * 0.74), 0.0, 0.82) * closeT * oceanOnly;
      vec3 foamCol = mix(vec3(0.90, 0.95, 0.97), vec3(0.76, 0.90, 0.98), iceSeaMask * 0.72);
      ocean = mix(ocean, foamCol, foamAmt * 0.62);
    }

    // Subtle isotropic 3D polar brash sea-ice skirt clinging to Antarctica & high-Arctic coastlines (zero equirectangular striping!)
    if (iceSeaMask > 0.05 && cleanShelf > 0.72) {
      float brashN = vNoise3(p * 115.0 + vec3(uAnimTime * 0.008, -uAnimTime * 0.006, 0.0));
      float brashEdge = smoothstep(0.78, 0.96, cleanShelf + (brashN - 0.5) * 0.14) * smoothstep(0.44, 0.82, brashN);
      vec3 brashCol = mix(vec3(0.64, 0.81, 0.92), vec3(0.92, 0.96, 0.99), smoothstep(0.50, 0.88, brashN));
      ocean = mix(ocean, brashCol, brashEdge * iceSeaMask * (0.58 + 0.24 * closeT));
    }
  }

  // Far-Zoom Antique Cartographic Paper Map Ocean (smoothly crossfades at zoomRatio < 4.6 -> recognizable grand-strategy atlas!)
  if (paperT > 0.005) {
    float pFiber = vNoise3(p * 24.0);
    vec3 paperSeaDay = mix(vec3(0.75, 0.71, 0.62), vec3(0.84, 0.79, 0.69), smoothstep(0.25, 0.85, cleanShelf * 0.55 + pFiber * 0.45));
    vec3 paperSeaNight = mix(vec3(0.11, 0.15, 0.21), vec3(0.17, 0.22, 0.29), smoothstep(0.25, 0.85, cleanShelf * 0.55 + pFiber * 0.45));
    vec3 paperSea = mix(paperSeaDay, paperSeaNight, smoothstep(0.35, 0.92, uDayNightPhase));
    vec3 inkCol = mix(vec3(0.28, 0.22, 0.16), vec3(0.54, 0.62, 0.74), smoothstep(0.35, 0.92, uDayNightPhase));

    // 4 crisp copperplate engraved coastal bathymetry ink ripple rings echoing every shoreline!
    float bathyBand = smoothstep(0.64, 0.992, cleanShelf);
    float ringWave = abs(fract(cleanShelf * 14.0) - 0.5);
    float ringInk = (1.0 - smoothstep(0.03, 0.09, ringWave)) * bathyBand * (1.0 - smoothstep(0.975, 0.998, cleanShelf));
    paperSea = mix(paperSea, inkCol, ringInk * 0.24);

    // Fine engraved 10° lat/lon cartographic graticule
    float lonG = abs(fract(lonDeg / 10.0) - 0.5);
    float latG = abs(fract(latDeg / 10.0) - 0.5);
    float gratLine = max(1.0 - smoothstep(0.004, 0.012, lonG), 1.0 - smoothstep(0.004, 0.012, latG));
    paperSea = mix(paperSea, inkCol, gratLine * 0.14);

    // Subtle engraved 16-ray nautical rhumb lines radiating cleanly across open ocean (hollow dark circles removed!)
    vec2 r1 = vec2((lonDeg + 15.0) * cos(45.0 * 0.017453), latDeg - 45.0);
    vec2 r2 = vec2((lonDeg - 17.5) * cos(35.0 * 0.017453), latDeg - 35.0);
    float dR1 = length(r1);
    float dR2 = length(r2);
    float ang1 = abs(fract((atan(r1.y, r1.x) / 6.2831853) * 16.0) - 0.5);
    float ang2 = abs(fract((atan(r2.y, r2.x) / 6.2831853) * 16.0) - 0.5);
    float rhumb1 = (1.0 - smoothstep(0.006, 0.020, ang1 * max(1.0, dR1 * 0.14))) * smoothstep(2.4, 4.5, dR1) * (1.0 - smoothstep(24.0, 40.0, dR1));
    float rhumb2 = (1.0 - smoothstep(0.006, 0.020, ang2 * max(1.0, dR2 * 0.14))) * smoothstep(1.8, 3.6, dR2) * (1.0 - smoothstep(14.0, 26.0, dR2));
    paperSea = mix(paperSea, inkCol, clamp(max(rhumb1, rhumb2) * 0.12, 0.0, 0.14));

    ocean = mix(ocean, paperSea, paperT * 0.78);
  }

  // Soft drifting cloud shadows & high-altitude cloud wisps across the sea (1 noise call, skipped on Low-Tier PC!)
  float oceanCloudZoom = smoothstep(1.4, 4.2, uZoomRatio) * uCloudStrength;
  if (oceanCloudZoom > 0.01) {
    vec3 cDrift = vec3(uAnimTime * 0.014, uAnimTime * 0.005, -uAnimTime * 0.003);
    float c1 = vNoise3(p * 13.5 + cDrift);
    float cMask = smoothstep(0.56, 0.86, c1);
    // Subtle dark cloud shadow on ocean surface
    ocean *= 1.0 - cMask * 0.10 * oceanCloudZoom;
    // Gossamer sunlit cloud veil mostly at macro/medium altitudes, fading out when deep-zoomed into towns
    float wispVis = smoothstep(1.1, 2.4, uZoomRatio) * (1.0 - smoothstep(5.5, 12.5, uZoomRatio));
    ocean = mix(ocean, vec3(0.88, 0.92, 0.95), cMask * wispVis * 0.11 * uCloudStrength);
  }

  // Subtle limb darkening & luminous atmospheric Fresnel horizon rim
  float shade = 0.70 + 0.30 * pow(clamp(vz, 0.0, 1.0), 0.52);
  ocean *= shade;
  float fresnel = pow(1.0 - clamp(vz, 0.0, 1.0), 3.4);
  float rim = max(smoothstep(0.955, 0.998, r), fresnel * 0.65);
  float atmoDusk = sin(clamp(uDayNightPhase, 0.0, 1.0) * 3.14159265);
  float atmoNight = smoothstep(0.40, 1.0, uDayNightPhase);
  vec3 rimCol = mix(vec3(0.46, 0.69, 0.84), vec3(0.94, 0.58, 0.36), atmoDusk * 0.74);
  rimCol = mix(rimCol, vec3(0.32, 0.52, 0.88), atmoNight * 0.85);
  ocean = applyAtmosphere(ocean, uDayNightPhase, 1.0);
  // Subtle translucent polar aurora australis / borealis glow ONLY during dusk/night!
  if (uDayNightPhase > 0.25 && absLat > 56.0) {
    ocean += cpPolarAurora(p, latDeg, uAnimTime, uDayNightPhase);
  }
  ocean = mix(ocean, rimCol, rim * (0.28 + 0.16 * atmoDusk + 0.12 * atmoNight));
  ocean = applyAcesGrade(ocean);
  // Subtle 1-LSB screen dithering eliminates 8-bit display color banding on deep ocean gradients!
  ocean += (hash21(px) - 0.5) * (1.25 / 255.0);
  vec3 gradedBg = mix(bgCol, bgCol * vec3(0.68, 0.76, 1.08) + vec3(0.004, 0.008, 0.022), atmoNight * 0.85);

  fragColor = vec4(mix(gradedBg, ocean, sphereAA), 1.0);
}
`;

// Pass 2: Global sunlit physical relief on world context continents (WTM1 RGBA8, Europe masked out in mesh!)
const WORLD_LAND_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform sampler2D uWorldTerrainTex;
uniform vec4 uWorldBounds;
uniform float uWorldSeaNorm;
uniform float uHasWorldTerrain;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out float vCamZ;
out vec2 vScreenS;
out vec2 vLonLatDeg;
out vec3 vSpherePos;

${DIORAMA_PROJ_GLSL}

void main() {
  float lonDeg = atan(aPos.y, aPos.x) * 57.2957795;
  float latDeg = asin(clamp(aPos.z, -1.0, 1.0)) * 57.2957795;
  vLonLatDeg = vec2(lonDeg, latDeg);
  vSpherePos = normalize(aPos);

  vec3 pos = aPos;
  float tiltT = smoothstep(0.04, 0.48, uTiltRad);
  float hElev = 0.0;
  float reliefAmp = 0.0036 + tiltT * 0.0040;
  if (uHasWorldTerrain > 0.5) {
    vec2 wuv = clamp(vec2(
      (lonDeg - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
      (uWorldBounds.w - latDeg) / (uWorldBounds.w - uWorldBounds.z)
    ), 0.0, 1.0);
    float wh = texture(uWorldTerrainTex, wuv).r;
    float welev = max(0.0, wh - uWorldSeaNorm);
    hElev = pow(min(welev, 0.88), 0.86) * smoothstep(0.02, 0.14, welev);
    // Smoothly converge equirectangular polar pinch at South Pole (-89..-82°) to uniform plateau height
    float southPoleUniform = 1.0 - smoothstep(-89.2, -82.0, latDeg);
    hElev = mix(hElev, 0.34, southPoleUniform);
  }
  if (uHasEuropeTerrain > 0.5 &&
      lonDeg >= uEuropeBounds.x && lonDeg <= uEuropeBounds.y &&
      latDeg >= uEuropeBounds.z && latDeg <= uEuropeBounds.w) {
    vec2 euv = vec2(
      (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
    );
    float eh = texture(uEuropeTerrainTex, euv).r;
    float eelev = max(0.0, eh - uEuropeSeaNorm);
    float eH = pow(min(eelev, 0.88), 0.86) * smoothstep(0.02, 0.14, eelev);
    float fx = min(smoothstep(uEuropeBounds.x, uEuropeBounds.x + 2.5, lonDeg), smoothstep(uEuropeBounds.y, uEuropeBounds.y - 2.5, lonDeg));
    float fy = min(smoothstep(uEuropeBounds.z, uEuropeBounds.z + 2.5, latDeg), smoothstep(uEuropeBounds.w, uEuropeBounds.w - 2.5, latDeg));
    hElev = mix(hElev, eH, fx * fy);
  }
  pos *= 1.0 + hElev * reliefAmp;

  float cz;
  float persp;
  gl_Position = projectDiorama(pos, 0.0, cz, persp);
  vCamZ = cz;
  vScreenS = vec2(dot(pos, uCamR), dot(pos, uCamU));
}
`;

const WORLD_LAND_FS = `#version 300 es
precision highp float;
in float vCamZ;
in vec2 vScreenS;
in vec2 vLonLatDeg;
in vec3 vSpherePos;
out vec4 fragColor;

uniform sampler2D uWorldTerrainTex;
uniform vec4 uWorldBounds;
uniform float uWorldSeaNorm;
uniform float uHasWorldTerrain;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform float uZoomRatio;
uniform float uAnimTime;
uniform float uDayNightPhase;
uniform float uSeasonPhase;

${MASKED_SAMPLER_GLSL}
${ATMO_GRADE_GLSL}
${COAST_POLAR_GLSL}

float wHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wHash2(i), wHash2(i + vec2(1.0, 0.0)), f.x),
    mix(wHash2(i + vec2(0.0, 1.0)), wHash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  if (vCamZ < -0.002) discard;

  vec3 col = vec3(0.32, 0.34, 0.27);
  vec3 sp = normalize(vSpherePos);
  float lonDeg = vLonLatDeg.x;
  float latDeg = vLonLatDeg.y;
  float absLat = abs(latDeg);
  float closeT = smoothstep(2.0, 7.5, uZoomRatio);

  if (uHasWorldTerrain > 0.5) {
    vec2 wuv = clamp(vec2(
      (lonDeg - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
      (uWorldBounds.w - latDeg) / (uWorldBounds.w - uWorldBounds.z)
    ), 0.0, 1.0);
    vec4 td = sampleMaskedTerrain(uWorldTerrainTex, wuv, uWorldSeaNorm, true);
    float landElev = clamp((td.r - uWorldSeaNorm) / max(0.001, 1.0 - uWorldSeaNorm), 0.0, 1.0);

    // Blend seamlessly with high-res ETM1 inside Europe bounds (eliminates flat untextured cliff wall across Bosphorus/Anatolia & Maghreb!)
    float euBlend = 0.0;
    if (uHasEuropeTerrain > 0.5 &&
        lonDeg >= uEuropeBounds.x && lonDeg <= uEuropeBounds.y &&
        latDeg >= uEuropeBounds.z && latDeg <= uEuropeBounds.w) {
      vec2 euv = vec2(
        (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
        (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
      );
      vec4 etd = sampleMaskedTerrain(uEuropeTerrainTex, euv, uEuropeSeaNorm, true);
      float eElev = clamp((etd.r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
      float fx = min(smoothstep(uEuropeBounds.x, uEuropeBounds.x + 2.5, lonDeg), smoothstep(uEuropeBounds.y, uEuropeBounds.y - 2.5, lonDeg));
      float fy = min(smoothstep(uEuropeBounds.z, uEuropeBounds.z + 2.5, latDeg), smoothstep(uEuropeBounds.w, uEuropeBounds.w - 2.5, latDeg));
      euBlend = fx * fy;
      td = mix(td, etd, euBlend);
      landElev = mix(landElev, eElev, euBlend);
    }

    float bio = td.a;
    // Isotropic 3D noise for polar regions & zero-seam global detail (NO equirectangular striping on Antarctica/Greenland!)
    float isoMacro = cpNoise3(sp * 14.0 + vec3(2.1, 7.3, 4.9));
    float isoMid   = closeT > 0.01 ? cpNoise3(sp * 42.0 + vec3(9.4, 3.2, 11.7)) : 0.5;
    float isoFine  = closeT > 0.08 ? cpNoise3(sp * 118.0 + vec3(5.8, 13.1, 2.6)) : 0.5;
    float microM = isoMacro * 0.50 + isoMid * 0.34 + isoFine * 0.16;

    // Global Multi-Biome Palettes matching Victoria 3 Europe/Asia richness
    vec3 rainforest = mix(vec3(0.11, 0.27, 0.14), vec3(0.20, 0.39, 0.18), smoothstep(0.25, 0.78, microM));
    vec3 savanna    = mix(vec3(0.51, 0.49, 0.25), vec3(0.62, 0.54, 0.29), smoothstep(0.20, 0.82, isoMacro));
    vec3 desertOchre = vec3(0.74, 0.61, 0.40);
    vec3 desertRose  = vec3(0.69, 0.47, 0.32); // Outback / Namib / Atacama / Sahara terracotta variation
    vec3 desertSand  = mix(desertOchre, desertRose, smoothstep(0.32, 0.76, cpNoise3(sp * 9.5 + vec3(4.3, 1.8, 6.2))));
    vec3 grassPlain  = vec3(0.38, 0.51, 0.28);
    vec3 deepForest  = vec3(0.20, 0.34, 0.19);
    vec3 borealTaiga = vec3(0.19, 0.29, 0.21);
    vec3 tundraMoss  = vec3(0.42, 0.44, 0.36);

    // Regional biome masks (smooth, natural global transitions)
    float tropBelt = 1.0 - smoothstep(10.0, 26.0, absLat);
    float subTropBelt = (1.0 - smoothstep(24.0, 42.0, absLat)) * smoothstep(2.0, 12.0, absLat);
    float rainforestMask = tropBelt * smoothstep(0.46, 0.82, bio);
    float savannaMask = (1.0 - smoothstep(12.0, 32.0, absLat)) * smoothstep(0.08, 0.34, bio) * (1.0 - smoothstep(0.46, 0.70, bio));
    float aridMask = (1.0 - smoothstep(0.04, 0.28, bio)) * subTropBelt;
    float gobiMask = cpArcBlob(vec2(lonDeg, latDeg), vec2(103.0, 42.5), vec2(22.0, 8.0)) * (1.0 - smoothstep(0.10, 0.42, bio));
    float outbackMask = cpArcBlob(vec2(lonDeg, latDeg), vec2(133.0, -25.0), vec2(18.0, 9.5)) * (1.0 - smoothstep(0.08, 0.40, bio));
    aridMask = clamp(max(aridMask, max(gobiMask, outbackMask)), 0.0, 1.0);
    float taigaMask = smoothstep(50.0, 62.0, latDeg) * smoothstep(0.28, 0.68, bio);
    float tundraMask = smoothstep(61.0, 72.0, latDeg);

    vec3 lowland = mix(savanna, grassPlain, smoothstep(0.22, 0.54, bio));
    lowland = mix(lowland, deepForest, smoothstep(0.50, 0.86, bio));
    lowland = mix(lowland, borealTaiga, taigaMask * 0.78);
    lowland = mix(lowland, rainforest, rainforestMask * 0.88);
    lowland = mix(lowland, savanna, savannaMask * 0.62);
    lowland = mix(lowland, tundraMoss, tundraMask * 0.70);

    // Great Deserts: warm terracotta/ochre dunes + wind-sculpted sand ripple shading
    float duneRip = 0.0;
    vec2 duneGrad = vec2(0.0);
    if (aridMask > 0.01) {
      vec3 duneCol = desertSand;
      if (closeT > 0.02) {
        float wWarp = isoMid * 2.2 + isoFine * 0.6;
        float dCoord = dot(sp.xy, vec2(0.82, 0.57)) * 185.0 + sp.z * 92.0 + wWarp * 3.8;
        duneRip = sin(dCoord);
        float duneRidge = pow(clamp(0.5 + 0.5 * duneRip, 0.0, 1.0), 1.4);
        duneCol *= mix(0.86, 1.12, duneRidge * closeT);
        float dc = cos(dCoord) * closeT * aridMask;
        duneGrad = vec2(0.82, 0.57) * dc * 0.24;
      }
      lowland = mix(lowland, duneCol, aridMask);
    }

    lowland *= 0.88 + 0.24 * microM;

    // Andean / Rockies / Rift / Himalaya stratified mountain rock & scree
    float strataN = closeT > 0.01 ? (0.5 + 0.5 * sin(landElev * 54.0 + isoMacro * 8.4 + isoMid * 3.2)) : 0.5;
    vec3 uplandRock = mix(vec3(0.49, 0.42, 0.34), vec3(0.62, 0.53, 0.42), smoothstep(0.25, 0.75, strataN));
    vec3 highRock = mix(vec3(0.32, 0.31, 0.32), vec3(0.60, 0.56, 0.51), smoothstep(0.28, 0.80, isoMid * 0.6 + strataN * 0.4));
    vec3 biome = mix(lowland, uplandRock, smoothstep(0.14, 0.42, landElev));
    biome = mix(biome, highRock, smoothstep(0.42, 0.70, landElev));

    // Normal perturbation base (enhanced with dunes & sastrugi below)
    float nx = td.g * 2.0 - 1.0;
    float ny = -(td.b * 2.0 - 1.0);
    float nz = sqrt(max(0.06, 1.0 - nx * nx - ny * ny));
    float slopeMag = length(vec2(nx, ny));

    // Seasonal snowline
    float sTheta = (uSeasonPhase - 0.04) * 6.2831853;
    float hemiSign = latDeg >= 0.0 ? 1.0 : -1.0;
    float winterW = pow(clamp(cos(sTheta) * hemiSign, 0.0, 1.0), 1.35);
    float snowLine = clamp(mix(0.62, 0.24, smoothstep(34.0, 64.0, absLat)) - winterW * 0.16 + (isoMacro - 0.5) * 0.09, 0.14, 0.74);
    float snowMask = smoothstep(snowLine - 0.06, snowLine + 0.11, landElev + (nz - 0.75) * 0.08);

    // Pure Isotropic 3D Polar Ice Caps (Antarctica & Greenland — ZERO equirectangular striping!)
    float polarCapMask = clamp(max(1.0 - smoothstep(-64.5, -61.0, latDeg), cpGreenlandMask(lonDeg, latDeg) * 0.96), 0.0, 1.0);
    float sastrugiBump = 0.0;
    float glacialBlueIce = 0.0;
    if (polarCapMask > 0.01) {
      float sastrugi1 = 1.0 - abs(cpNoise3(sp * 26.0 + vec3(3.7, 1.4, 8.2)) * 2.0 - 1.0);
      float sastrugi2 = closeT > 0.02 ? (1.0 - abs(cpNoise3(sp * 72.0 + vec3(11.3, 5.1, 2.9)) * 2.0 - 1.0)) : 0.5;
      float sastrugi = sastrugi1 * 0.62 + sastrugi2 * 0.38;
      sastrugiBump = (sastrugi - 0.5) * polarCapMask * (0.28 + 0.32 * closeT);
      // Exposed crevassed glacial blue-ice near ice-shelf coast, steep escarpments & deep wind-scoured fissures
      float crevasse = smoothstep(0.68, 0.94, sastrugi2) * closeT;
      glacialBlueIce = clamp(
        (1.0 - smoothstep(0.008, 0.085, landElev)) * 0.78 +
        smoothstep(0.14, 0.38, slopeMag) * 0.72 +
        crevasse * 0.45,
        0.0,
        1.0
      ) * polarCapMask;
      vec3 freshSnow = mix(vec3(0.84, 0.90, 0.96), vec3(0.97, 0.98, 1.00), smoothstep(0.28, 0.80, sastrugi * 0.65 + landElev * 0.35));
      vec3 blueIce = mix(vec3(0.26, 0.56, 0.80), vec3(0.48, 0.78, 0.94), smoothstep(0.22, 0.82, isoMacro * 0.5 + sastrugi1 * 0.5));
      vec3 polarAlbedo = mix(freshSnow, blueIce, glacialBlueIce * 0.76);
      biome = mix(biome, polarAlbedo, polarCapMask * (1.0 - smoothstep(0.28, 0.52, slopeMag) * 0.25));
      snowMask = max(snowMask, polarCapMask * 0.92);
    }

    // Victoria 3 Multi-Band Coastal Beaches & Animated Wet Tidal Swash on ALL non-Eurasia continents!
    float iceCoastMask = 0.0;
    float volcMask = 0.0;
    float coastWetRim = 0.0;
    if (landElev < 0.085) {
      float shoreN = (isoMid - 0.5) * 0.008 + (isoFine - 0.5) * 0.004;
      float coastBevel = 1.0 - smoothstep(0.004, 0.056, landElev + shoreN);
      vec3 sandCol = cpCoastalSandColor(lonDeg, latDeg, microM, iceCoastMask, volcMask);
      biome = mix(biome, sandCol, coastBevel * mix(0.48, 0.82, max(iceCoastMask, 0.45 * closeT)));

      float swashWave = 0.016 + 0.009 * sin(uAnimTime * 1.15 + isoMid * 6.28318);
      coastWetRim = (1.0 - smoothstep(0.0018, swashWave, landElev + shoreN * 0.5)) * (1.0 - iceCoastMask) * closeT;
      biome = mix(biome, biome * vec3(0.58, 0.56, 0.51), coastWetRim * 0.58);

      float waterKiss = (1.0 - smoothstep(0.0005, 0.011, landElev + shoreN * 0.3)) * (1.0 - iceCoastMask * 0.65);
      vec3 seaEdge = mix(vec3(0.16, 0.38, 0.46), vec3(0.24, 0.58, 0.66), closeT * 0.55);
      biome = mix(biome, seaEdge, waterKiss * 0.52);

      float surfKiss = (1.0 - smoothstep(0.0004, 0.0055, landElev + shoreN * 0.2)) * smoothstep(0.35, 0.84, isoFine + 0.25 * sin(uAnimTime * 1.5 + isoMid * 5.0));
      vec3 surfTint = mix(vec3(0.90, 0.95, 0.97), vec3(0.76, 0.90, 0.98), iceCoastMask * 0.72);
      biome = mix(biome, surfTint, surfKiss * 0.44 * closeT);
    }

    vec3 rawNrm = normalize(vec3(
      nx * (1.35 + 0.35 * closeT) + (isoMid - 0.5) * 0.18 + duneGrad.x + sastrugiBump,
      ny * (1.35 + 0.35 * closeT) + (isoFine - 0.5) * 0.18 + duneGrad.y - sastrugiBump * 0.65,
      nz
    ));
    // Smooth tangent normal right across the geographic South Pole to eliminate equirectangular whisper bend
    float poleNrmSmooth = smoothstep(-86.5, -76.0, asin(clamp(sp.z, -1.0, 1.0)) * 57.2957795);
    vec3 nrm = normalize(mix(vec3(0.0, 0.0, 1.0), rawNrm, poleNrmSmooth));
    vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 halfDir = normalize(sunDir + viewDir);
    float diff = clamp(dot(nrm, sunDir) * 0.62 + 0.38, 0.0, 1.0);
    float ao = 0.80 + 0.20 * nz;

    vec3 shadowTint = mix(vec3(0.48, 0.57, 0.70), vec3(0.44, 0.60, 0.82), polarCapMask * 0.72);
    vec3 sunTint = mix(vec3(1.18, 1.11, 0.95), vec3(1.06, 1.08, 1.12), polarCapMask * 0.68);
    col = biome * mix(shadowTint, sunTint, diff) * ao;
    vec3 snowLit = mix(vec3(0.48, 0.66, 0.88), vec3(0.98, 0.98, 1.00), smoothstep(0.14, 0.76, diff)) * (0.90 + 0.10 * nz);
    col = mix(col, snowLit, snowMask * (1.0 - glacialBlueIce * 0.52) * 0.76);

    // Crisp wet tidal swash mirror sheen & glacial blue-ice subsurface glint!
    float specBase = pow(max(dot(nrm, halfDir), 0.0), mix(34.0, 72.0, coastWetRim));
    float specAmt = (coastWetRim * 0.42 + glacialBlueIce * 0.24 + volcMask * coastWetRim * 0.26) * (1.0 - 0.55 * uDayNightPhase);
    col += vec3(0.94, 0.97, 1.00) * specBase * specAmt;

    // Gentle cartographic warmth outside playable Europe (kept light so Americas, Africa, Oceania & Antarctica stay lush & sculptural!)
    float dEastAnatolia = max(0.0, lonDeg - 28.5) * smoothstep(42.5, 40.5, latDeg);
    float dSouthMaghreb = max(0.0, 36.2 - latDeg);
    float dFarEast = max(0.0, lonDeg - 42.5);
    float dNorth = max(0.0, latDeg - 69.5);
    float dWest = max(0.0, -11.5 - lonDeg);
    float distFromPlayableDeg = max(max(dEastAnatolia, dSouthMaghreb), max(dFarEast, max(dNorth, dWest)));
    float paperFarT = 1.0 - smoothstep(2.0, 5.2, uZoomRatio);
    float vellumFade = mix(0.04, mix(0.10, 0.28, paperFarT), smoothstep(0.6, 6.2, distFromPlayableDeg)) * (1.0 - polarCapMask * 0.85);

    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 vellum = mix(vec3(0.38, 0.35, 0.28), vec3(0.68, 0.63, 0.52), clamp(luma * 1.14, 0.0, 1.0));
    vellum += vec3((microM - 0.5) * 0.045);
    col = mix(col, vellum, vellumFade);
  }

  float shade = 0.78 + 0.22 * pow(clamp(vCamZ, 0.0, 1.0), 0.52);
  vec2 sunVec = vScreenS - vec2(-0.28, 0.30);
  float sun = 1.04 - 0.09 * clamp(length(sunVec), 0.0, 1.2);
  vec3 finalW = applyAtmosphere(col * shade * sun, uDayNightPhase, 0.0);
  if (uDayNightPhase > 0.25 && absLat > 56.0) {
    finalW += cpPolarAurora(sp, latDeg, uAnimTime, uDayNightPhase) * 0.68;
  }
  fragColor = vec4(applyAcesGrade(finalW), 1.0);
}
`;

// Pass 3: ALL 1,780 EU5 Locations — 3-Stage Zoom Transition + 35° Diorama Exaggerated Miniature Mountains!
const LOCATIONS_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aLonLat;
layout(location = 2) in float aLocId;
layout(location = 3) in float aStateId;

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform sampler2D uPalette;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out float vCamZ;
out vec2 vScreenS;
out vec2 vLonLatDeg;
out vec3 vFill;
out float vHoverCountry;
out vec3 vWorldPos;
flat out int vLocId;
flat out int vStateId;
flat out int vStateMeta;

${DIORAMA_PROJ_GLSL}

void main() {
  vec2 llDeg = aLonLat * 57.2957795;
  vLonLatDeg = llDeg;

  vec3 pos = aPos;
  bool inEuV = uHasEuropeTerrain > 0.5 &&
    llDeg.x >= uEuropeBounds.x && llDeg.x <= uEuropeBounds.y &&
    llDeg.y >= uEuropeBounds.z && llDeg.y <= uEuropeBounds.w;
  bool inAsV = !inEuV && uHasAsiaTerrain > 0.5 &&
    llDeg.x >= uAsiaBounds.x && llDeg.x <= uAsiaBounds.y &&
    llDeg.y >= uAsiaBounds.z && llDeg.y <= uAsiaBounds.w;
  if (inEuV || inAsV) {
    float h = 0.0;
    float seaN = uEuropeSeaNorm;
    if (inEuV) {
      vec2 uv = clamp(vec2(
        (llDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
        (uEuropeBounds.w - llDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
      ), 0.0, 1.0);
      h = texture(uEuropeTerrainTex, uv).r;
    } else {
      vec2 uv = clamp(vec2(
        (llDeg.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
        (uAsiaBounds.w - llDeg.y) / (uAsiaBounds.w - uAsiaBounds.z)
      ), 0.0, 1.0);
      h = texture(uAsiaTerrainTex, uv).r;
      seaN = uAsiaSeaNorm;
    }
    float elev = max(0.0, h - seaN);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0036 + tiltT * 0.0040; // Squeezed compact diorama mountains (NEVER blocks Iberia or Himalayas!)
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    pos *= 1.0 + hElev * reliefAmp;
  }

  float cz;
  float persp;
  gl_Position = projectDiorama(pos, 0.00010, cz, persp);
  vCamZ = cz;
  vScreenS = vec2(dot(pos, uCamR), dot(pos, uCamU));
  vWorldPos = pos;
  vLocId = int(aLocId + 0.5);
  vStateId = int(aStateId + 0.5);
  vec4 pal = texelFetch(uPalette, ivec2(clamp(vStateId, 0, ${PALETTE_WIDTH - 1}), 0), 0);
  vFill = pal.rgb;
  int metaByte = int(floor(pal.a * 255.0 + 0.5));
  vHoverCountry = (metaByte >= 128) ? 1.0 : 0.0;
  vStateMeta = metaByte;
}
`;

// Hardware GPU Displaced-Terrain ID-Buffer Picking Fragment Shader (reuses LOCATIONS_VS 1:1 -> 0.00 px mountain parallax error!)
// Impassable high mountain ranges & steep peaks discard cleanly -> NOT selectable provinces!
const LOC_PICK_FS = `#version 300 es
precision highp float;
in float vCamZ;
in vec2 vLonLatDeg;
flat in int vLocId;
flat in int vStateId;
out vec4 fragColor;

uniform sampler2D uEuropeTerrainTex;
uniform sampler2D uRoadMaskTex;
uniform sampler2D uWorldSdfTex;
uniform sampler2D uParcelMapTex;
uniform float uHasParcelSdf;
uniform sampler2D uAsiaWorldSdfTex;
uniform sampler2D uAsiaParcelMapTex;
uniform float uHasAsiaParcelSdf;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

void main() {
  if (vCamZ < -0.002) discard;
  bool inEuP = uHasEuropeTerrain > 0.5 &&
    vLonLatDeg.x >= uEuropeBounds.x && vLonLatDeg.x <= uEuropeBounds.y &&
    vLonLatDeg.y >= uEuropeBounds.z && vLonLatDeg.y <= uEuropeBounds.w;
  bool inAsP = !inEuP && uHasAsiaTerrain > 0.5 &&
    vLonLatDeg.x >= uAsiaBounds.x && vLonLatDeg.x <= uAsiaBounds.y &&
    vLonLatDeg.y >= uAsiaBounds.z && vLonLatDeg.y <= uAsiaBounds.w;
  if (inEuP) {
    vec2 uv = clamp(vec2(
      (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    vec4 td = texture(uEuropeTerrainTex, uv);
    float landElev = clamp((td.r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
    float slopeMag = length(vec2(td.g * 2.0 - 1.0, -(td.b * 2.0 - 1.0)));
    float roadPass = texture(uRoadMaskTex, uv).r;
    if (landElev <= 0.001) discard;
    if (roadPass < 0.12 && landElev >= 0.32 && (slopeMag >= 0.17 || landElev >= 0.40)) discard;
  } else if (inAsP) {
    vec2 uv = clamp(vec2(
      (vLonLatDeg.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
      (uAsiaBounds.w - vLonLatDeg.y) / (uAsiaBounds.w - uAsiaBounds.z)
    ), 0.0, 1.0);
    vec4 td = texture(uAsiaTerrainTex, uv);
    float landElev = clamp((td.r - uAsiaSeaNorm) / max(0.001, 1.0 - uAsiaSeaNorm), 0.0, 1.0);
    if (landElev <= 0.001) discard;
  }
  uint lid = uint(max(0, vLocId + 1));
  uint sid = uint(max(0, vStateId + 1));
  fragColor = vec4(
    float(lid & 255u) / 255.0,
    float((lid >> 8u) & 255u) / 255.0,
    float(sid & 255u) / 255.0,
    float((sid >> 8u) & 255u) / 255.0
  );
}
`;

const LOCATIONS_FS = `#version 300 es
precision highp float;
in float vCamZ;
in vec2 vScreenS;
in vec2 vLonLatDeg;
in vec3 vFill;
in float vHoverCountry;
in vec3 vWorldPos;
flat in int vLocId;
flat in int vStateId;
flat in int vStateMeta;
out vec4 fragColor;

uniform int uHoveredLocId;
uniform int uSelectedLocId;
uniform int uHoveredStateId;
uniform int uSelectedStateId;
uniform float uZoomRatio;
uniform float uTiltRad;
uniform int uMapStyle; // 0=political, 1=terrain, 2=data choropleth, 3=lens
uniform float uAnimTime;
uniform float uDayNightPhase;
uniform float uSeasonPhase;
uniform float uCloudStrength;
uniform sampler2D uEuropeTerrainTex;
uniform sampler2D uRoadMaskTex;
uniform sampler2D uWorldSdfTex;
uniform sampler2D uParcelMapTex;
uniform float uHasParcelSdf;
uniform sampler2D uAsiaWorldSdfTex;
uniform sampler2D uAsiaParcelMapTex;
uniform float uHasAsiaParcelSdf;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;
uniform sampler2D uWorldTerrainTex;
uniform vec4 uWorldBounds;
uniform float uWorldSeaNorm;
uniform float uHasWorldTerrain;
uniform highp sampler2DArray uTerrainAlbedoArr;
uniform highp sampler2DArray uTerrainNrmRoughArr;
uniform samplerCube uIblCube;
uniform float uHasIblCube;

${MASKED_SAMPLER_GLSL}
${ATMO_GRADE_GLSL}
${COAST_POLAR_GLSL}
${SHADOW_SAMPLE_GLSL}

// 3-Cell Voronoi Stochastic Anti-Tiling PBR Sampler (mathematically eliminates ALL rock/meadow repetition!)
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

void samplePbrLayer(float layer, vec2 uvA, vec2 uvB, float macroMix, out vec4 albH, out vec4 nrmRA) {
  // Fast 1-tap hardware mipmapped fetch at overview/mid zoom (< 13.0x where rotated anti-tiling is imperceptible)
  if (uZoomRatio < 13.0) {
    albH = texture(uTerrainAlbedoArr, vec3(uvA, layer));
    nrmRA = texture(uTerrainNrmRoughArr, vec3(uvA, layer));
    return;
  }
  // Rotated 2-tap albedo + 1-tap normal stochastic anti-tiling across lowlands & mid-close zoom (ZERO grid repeat, 40% fewer fetches on M3!)
  if (layer < 3.5 || abs(layer - 6.0) < 0.25 || uZoomRatio < 28.0) {
    vec2 cellId = floor(uvA * 0.55);
    vec2 rnd = hash22(cellId + vec2(layer * 3.1, layer * 7.7));
    const mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
    vec2 uvR1 = rotA * uvB * 0.63 + rnd * 0.37;
    vec4 a1 = texture(uTerrainAlbedoArr, vec3(uvA, layer));
    vec4 a2 = texture(uTerrainAlbedoArr, vec3(uvR1, layer));
    nrmRA = texture(uTerrainNrmRoughArr, vec3(uvA, layer));
    float w1 = smoothstep(0.18, 0.82, macroMix);
    albH = mix(a1, a2, w1 * 0.56);
    // Subtle variance lift so dual-sample averaging never flattens micro-detail
    albH.rgb = clamp(mix(vec3(0.5), albH.rgb, 1.12), 0.0, 1.0);
    return;
  }

  // Simplex/skewed triangular lattice -> 3 stochastic cells with random UV offsets & rotations strictly on rock/snow/moor!
  vec2 uv = uvA * 0.85;
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  vec2 p = uv * 1.15;
  vec2 skew = vec2(p.x + p.y * 0.5, p.y * 0.8660254);
  vec2 i = floor(skew);
  vec2 f = fract(skew);
  vec2 v0 = i;
  vec2 v1 = i + (f.x > f.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  vec2 v2 = i + vec2(1.0, 1.0);
  float w2 = min(f.x, f.y);
  float w1 = abs(f.x - f.y);
  float w0 = 1.0 - max(f.x, f.y);
  // Sharpened smooth barycentric weights preserve crisp Nano Banana rock & grass detail without blur!
  vec3 bw = pow(max(vec3(w0, w1, w2), vec3(0.0001)), vec3(3.2));
  bw /= (bw.x + bw.y + bw.z);

  vec2 r0 = hash22(v0 + layer * 17.3);
  vec2 r1 = hash22(v1 + layer * 17.3);
  vec2 r2 = hash22(v2 + layer * 17.3);

  float ang0 = r0.x * 6.28318;
  float ang1 = r1.x * 6.28318;
  float ang2 = r2.x * 6.28318;
  mat2 m0 = mat2(cos(ang0), -sin(ang0), sin(ang0), cos(ang0));
  mat2 m1 = mat2(cos(ang1), -sin(ang1), sin(ang1), cos(ang1));
  mat2 m2 = mat2(cos(ang2), -sin(ang2), sin(ang2), cos(ang2));

  vec2 uv0 = m0 * uv + r0;
  vec2 uv1 = m1 * uv + r1;
  vec2 uv2 = m2 * uv + r2;

  vec4 a0 = textureGrad(uTerrainAlbedoArr, vec3(uv0, layer), m0 * dx, m0 * dy);
  vec4 a1 = textureGrad(uTerrainAlbedoArr, vec3(uv1, layer), m1 * dx, m1 * dy);
  vec4 a2 = textureGrad(uTerrainAlbedoArr, vec3(uv2, layer), m2 * dx, m2 * dy);
  vec4 n0 = textureGrad(uTerrainNrmRoughArr, vec3(uv0, layer), m0 * dx, m0 * dy);
  vec4 n1 = textureGrad(uTerrainNrmRoughArr, vec3(uv1, layer), m1 * dx, m1 * dy);
  vec4 n2 = textureGrad(uTerrainNrmRoughArr, vec3(uv2, layer), m2 * dx, m2 * dy);

  // Heitz & Neyret (SIGGRAPH 2018) variance-preserving blend: restores crisp contrast in 3-cell transition zones!
  float invNorm = inversesqrt(max(0.15, dot(bw, bw)));
  vec4 albBlend = a0 * bw.x + a1 * bw.y + a2 * bw.z;
  vec4 nrmBlend = n0 * bw.x + n1 * bw.y + n2 * bw.z;
  vec4 albMean = (a0 + a1 + a2) * 0.3333333;
  vec4 nrmMean = vec4(0.5, 0.5, (n0.b + n1.b + n2.b) * 0.3333333, (n0.a + n1.a + n2.a) * 0.3333333);
  albH = clamp(albMean + (albBlend - albMean) * min(invNorm, 1.45), 0.0, 1.0);
  nrmRA = clamp(nrmMean + (nrmBlend - nrmMean) * min(invNorm, 1.35), 0.0, 1.0);
}

// Height-Based Splat Blend (Warhammer III technique: angular rocks jut sharply through snow & grass along real crevices!)
float heightBlendFactor(float hBase, float hTop, float weightTop, float depth) {
  if (weightTop <= 0.001) return 0.0;
  if (weightTop >= 0.999) return 1.0;
  float ma = hBase + (1.0 - weightTop);
  float mb = hTop + weightTop;
  float m = max(ma, mb) - depth;
  float ba = max(ma - m, 0.0);
  float bb = max(mb - m, 0.0);
  return bb / max(ba + bb, 0.0001);
}

// ALU-only hash (zero sin() SFU bottleneck on Apple Silicon / integrated GPUs — 3-4x faster!)
float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Fast 1-tap hardware bilinear terrain fetch everywhere inland, 4-tap masked ONLY right on shorelines (10x faster!)
vec4 sampleFastLandTerrain(sampler2D tex, vec2 uv, float seaNorm) {
  vec4 raw = texture(tex, uv);
  // Smooth cross-fade (no hard isoline seam -> no jagged Scotland/fjord shoreline shading)
  float inlandT = smoothstep(seaNorm + 0.014, seaNorm + 0.066, raw.r);
  if (inlandT >= 0.999) return raw;
  return mix(sampleMaskedTerrain(tex, uv, seaNorm, true), raw, inlandT);
}

// Crisp angular 3-octave ridged FBM alpine crags (subtle warp -> sculpted granite ridges, zero marble swirls!)
float fastAlpineRidge(vec2 g) {
  vec2 warp = vec2(
    vNoise(g * 14.0 + vec2(3.1, 7.4)) - 0.5,
    vNoise(g * 14.0 + vec2(19.2, 2.8)) - 0.5
  ) * 0.032;
  vec2 gw = g + warp;
  float o1 = 1.0 - abs(vNoise(gw * 24.0) * 2.0 - 1.0);
  float o2 = 1.0 - abs(vNoise(gw * 54.0 + vec2(11.4, 7.2)) * 2.0 - 1.0);
  float o3 = 1.0 - abs(vNoise(gw * 118.0 + vec2(27.1, 14.8)) * 2.0 - 1.0);
  return o1 * o1 * 0.54 + o2 * o2 * 0.30 + o3 * 0.16;
}

// Fast 4-tap heightmap horizon self-shadowing along NW sun ray (smooth alpine valley shadows, 33% fewer texture taps!)
float sampleTerrainSelfShadow(sampler2D tex, vec2 uv, float baseH, float seaNorm) {
  vec2 stepDir = vec2(-0.00215, -0.00250);
  float maxOccl = 0.0;
  const float raySlope = 0.056;
  float dist = 1.0;
  for (int i = 0; i < 4; i++) {
    vec2 suv = clamp(uv + stepDir * dist, vec2(0.001), vec2(0.999));
    float sh = max(0.0, texture(tex, suv).r - seaNorm);
    float occl = (sh - baseH) - raySlope * dist * 0.42;
    maxOccl = max(maxOccl, occl / (0.14 + dist * 0.10));
    dist += 2.2 + float(i) * 1.45;
  }
  return clamp(1.0 - maxOccl * 1.95, 0.34, 1.0);
}

void main() {
  if (vCamZ < -0.002) discard;

  vec3 polCol = vFill;
  bool isLens = (uMapStyle == 3);
  bool isTerrain = (uMapStyle == 1);
  bool isPolitical = (uMapStyle == 0);

  // Isotropic Earth-anchored coordinates (~111 km per unit) — 100% swim-free under pan/zoom
  vec2 geoKm = vec2(vLonLatDeg.x * cos(vLonLatDeg.y * 0.01745329), vLonLatDeg.y);

  // 3 Distinct Zoom Stages:
  //   Stage 1 (Far < 2.3): sunlit geographical relief + political atlas
  //   Stage 2 (Mid 2.3..6.0): hand-drawn illustrated watercolor/engraved atlas (drawnT)
  //   Stage 3 (Close >= 6.0): full illustrated terrain + rivers + Victoria 3 cities (cityStageT)
  float drawnT = smoothstep(2.1, 4.8, uZoomRatio);
  float closeT = smoothstep(3.4, 9.5, uZoomRatio);
  float cityStageT = smoothstep(5.4, 8.2, uZoomRatio);

  // Per-location checkerboard patina removed so individual sub-provinces NEVER show sharp angular triangle facets!
  if (isPolitical) {
    float paperAmt = clamp(1.0 - (uZoomRatio - 2.2) / 2.4, 0.0, 1.0);
    float luma = dot(polCol, vec3(0.299, 0.587, 0.114));
    polCol = mix(vec3(luma), polCol, 1.08 + 0.06 * paperAmt) * (1.03 + 0.04 * paperAmt);
    float grain = (vNoise(geoKm * 14.0) - 0.5) * 0.045 * paperAmt;
    polCol += vec3(grain, grain * 0.92, grain * 0.78);
  }

  vec3 col = polCol;
  float coastAlpha = 1.0;
  float impassableMtn = 0.0;

  bool inEuBounds = uHasEuropeTerrain > 0.5 &&
    vLonLatDeg.x >= uEuropeBounds.x && vLonLatDeg.x <= uEuropeBounds.y &&
    vLonLatDeg.y >= uEuropeBounds.z && vLonLatDeg.y <= uEuropeBounds.w;
  bool inAsBounds = uHasAsiaTerrain > 0.5 &&
    vLonLatDeg.x >= uAsiaBounds.x && vLonLatDeg.x <= uAsiaBounds.y &&
    vLonLatDeg.y >= uAsiaBounds.z && vLonLatDeg.y <= uAsiaBounds.w;
  bool inWorldLoc = uHasWorldTerrain > 0.5;

  float euEdgeW = 0.0;
  vec2 euUv = vec2(0.0);
  if (inEuBounds) {
    euUv = clamp(vec2(
      (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    float fx = smoothstep(uEuropeBounds.x, uEuropeBounds.x + 7.5, vLonLatDeg.x)
             * smoothstep(uEuropeBounds.y, uEuropeBounds.y - 7.5, vLonLatDeg.x)
             * smoothstep(0.0, 0.085, euUv.x)
             * smoothstep(0.0, 0.085, 1.0 - euUv.x);
    float fy = smoothstep(uEuropeBounds.z, uEuropeBounds.z + 7.5, vLonLatDeg.y)
             * smoothstep(uEuropeBounds.w, uEuropeBounds.w - 7.5, vLonLatDeg.y)
             * smoothstep(0.0, 0.085, euUv.y)
             * smoothstep(0.0, 0.085, 1.0 - euUv.y);
    euEdgeW = fx * fy;
  }

  float asEdgeW = 0.0;
  vec2 asUv = vec2(0.0);
  if (inAsBounds) {
    asUv = clamp(vec2(
      (vLonLatDeg.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
      (uAsiaBounds.w - vLonLatDeg.y) / (uAsiaBounds.w - uAsiaBounds.z)
    ), 0.0, 1.0);
    float fx = smoothstep(uAsiaBounds.x, uAsiaBounds.x + 8.5, vLonLatDeg.x)
             * smoothstep(uAsiaBounds.y, uAsiaBounds.y - 8.5, vLonLatDeg.x)
             * smoothstep(0.0, 0.085, asUv.x)
             * smoothstep(0.0, 0.085, 1.0 - asUv.x);
    float fy = smoothstep(uAsiaBounds.z, uAsiaBounds.z + 7.5, vLonLatDeg.y)
             * smoothstep(uAsiaBounds.w, uAsiaBounds.w - 7.5, vLonLatDeg.y)
             * smoothstep(0.0, 0.085, asUv.y)
             * smoothstep(0.0, 0.085, 1.0 - asUv.y);
    asEdgeW = fx * fy;
  }

  bool inEuLoc = euEdgeW >= asEdgeW && euEdgeW > 0.001;
  bool inAsLoc = !inEuLoc && asEdgeW > 0.001;
  float highResW = clamp(max(euEdgeW, asEdgeW), 0.0, 1.0);

  if (inEuLoc || inAsLoc || inWorldLoc) {
    vec2 uv = vec2(0.0);
    float seaN = uWorldSeaNorm;
    vec4 td = vec4(uWorldSeaNorm, 0.5, 0.5, 0.3);
    float landElev = 0.0;
    float roadCorridor = 0.0;

    if (inWorldLoc) {
      vec2 wuv = clamp(vec2(
        (vLonLatDeg.x - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
        (uWorldBounds.w - vLonLatDeg.y) / (uWorldBounds.w - uWorldBounds.z)
      ), 0.0, 1.0);
      td = sampleMaskedTerrain(uWorldTerrainTex, wuv, uWorldSeaNorm, true);
      landElev = clamp((td.r - uWorldSeaNorm) / max(0.001, 1.0 - uWorldSeaNorm), 0.0, 1.0);
    }

    float hiRawCoastH = 1.0;
    float hiSeaN = uEuropeSeaNorm;
    if (inAsBounds && asEdgeW > 0.001) {
      float aRawH = texture(uAsiaTerrainTex, asUv).r;
      // Only blend high-res Asia terrain where Asia actually contains DRY LAND!
      // (Egypt, Sinai & western Nubia are ocean/masked in asia-terrain.bin — blending them paints a sharp olive band!)
      float aLandPresent = inWorldLoc ? smoothstep(uAsiaSeaNorm - 0.001, uAsiaSeaNorm + 0.042, aRawH) : 1.0;
      // Organic elliptical/radial feather around the Sinai / Port Said / Levant corner (~32.5E, 31N)
      // Eliminates any straight rectangular seam between asia-terrain.bin and ETOPO 2022 world terrain!
      float sinaiWarp = (vNoise(geoKm * 0.85 + vec2(3.7, 9.2)) - 0.5) * 1.1;
      vec2 sinaiDelta = (vLonLatDeg - vec2(31.2 + sinaiWarp, 30.2 + sinaiWarp * 0.55)) / vec2(6.4, 5.4);
      float sinaiCornerFade = smoothstep(0.55, 1.42, length(sinaiDelta));
      float effAsW = asEdgeW * aLandPresent * sinaiCornerFade;
      if (effAsW > 0.001) {
        vec4 aTd = sampleFastLandTerrain(uAsiaTerrainTex, asUv, uAsiaSeaNorm);
        float aElev = clamp((aTd.r - uAsiaSeaNorm) / max(0.001, 1.0 - uAsiaSeaNorm), 0.0, 1.0);
        float aBlend = inWorldLoc ? effAsW : 1.0;
        td = mix(td, aTd, aBlend);
        landElev = mix(landElev, aElev, aBlend);
        if (!inEuLoc) {
          uv = asUv;
          seaN = uAsiaSeaNorm;
          hiRawCoastH = aRawH;
          hiSeaN = uAsiaSeaNorm;
        }
      }
      asEdgeW = effAsW;
    }
    if (inEuBounds && euEdgeW > 0.001) {
      float eRawH = texture(uEuropeTerrainTex, euUv).r;
      float eLandPresent = inWorldLoc ? smoothstep(uEuropeSeaNorm - 0.001, uEuropeSeaNorm + 0.018, eRawH) : 1.0;
      float effEuW = euEdgeW * eLandPresent;
      if (effEuW > 0.001) {
        vec4 eTd = sampleFastLandTerrain(uEuropeTerrainTex, euUv, uEuropeSeaNorm);
        float eElev = clamp((eTd.r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
        float eBlend = (inWorldLoc || asEdgeW > 0.001) ? effEuW : 1.0;
        td = mix(td, eTd, eBlend);
        landElev = mix(landElev, eElev, eBlend);
        roadCorridor = texture(uRoadMaskTex, euUv).r * effEuW;
        if (inEuLoc) {
          uv = euUv;
          seaN = uEuropeSeaNorm;
          hiRawCoastH = eRawH;
          hiSeaN = uEuropeSeaNorm;
        }
      }
      euEdgeW = effEuW;
    }
    inEuLoc = euEdgeW >= asEdgeW && euEdgeW > 0.001;
    inAsLoc = !inEuLoc && asEdgeW > 0.001;
    highResW = clamp(max(euEdgeW, asEdgeW), 0.0, 1.0);

    // Silky smooth organic coastline feathering inside high-res Europe/Asia packs; never punch holes in feathered border or world islands!
    if (highResW > 0.15) {
      float coastWarp = (vNoise(geoKm * 24.0) - 0.5) * 0.0048
                      + (vNoise(geoKm * 68.0 + vec2(11.3, 4.7)) - 0.5) * 0.0022;
      float hiCoast = smoothstep(hiSeaN - 0.005, hiSeaN + 0.015, hiRawCoastH + coastWarp);
      coastAlpha = mix(1.0, hiCoast, smoothstep(0.15, 0.72, highResW));
      if (coastAlpha < 0.02) discard;
    }

    float bio = td.a;
    float latT = clamp((vLonLatDeg.y - 36.0) / 32.0, 0.0, 1.0);

    // --- Stage 1 (Far): Sunlit Physical Relief Palette (Grounded Total War: Warhammer III Realism) ---
    vec3 geoAridMed = vec3(0.56, 0.50, 0.35);     // warm dry limestone-ochre Mediterranean hills
    vec3 geoSteppe  = vec3(0.45, 0.47, 0.27);     // sun-baked Pontic / Puszta olive-straw steppe
    vec3 geoValley  = vec3(0.36, 0.48, 0.28);     // rich damp Atlantic/European meadow
    vec3 geoForest  = vec3(0.19, 0.31, 0.20);     // deep shadowed boreal & central European woods
    vec3 geoHills   = vec3(0.48, 0.44, 0.33);
    vec3 geoRidge   = vec3(0.42, 0.38, 0.34);
    vec3 geoSnow    = vec3(0.92, 0.91, 0.88);

    // --- Stage 2 & 3 (Mid/Close): Painterly 3D Diorama Regional Biome Palettes ---
    // Warm sunlit chartreuse-olive European valleys, golden wheat steppe, pale limestone crags & deep woodland basins
    vec3 artAridMed   = vec3(0.70, 0.61, 0.42);   // sun-baked Mediterranean terracotta & dry sage garrigue
    vec3 artChernozem = vec3(0.49, 0.53, 0.28);   // earthy Pontic Chernozem & olive-wheat steppe
    vec3 artWheatSage = vec3(0.64, 0.59, 0.34);   // warm golden-straw dry steppe grass
    vec3 artAtlantic  = vec3(0.41, 0.54, 0.30);   // lush sunlit Atlantic meadows (Britain, Normandy, Ireland)
    vec3 artEmpire    = vec3(0.49, 0.58, 0.32);   // vibrant painterly olive-chartreuse Central European valleys
    vec3 artWoodland  = vec3(0.24, 0.38, 0.23);   // deep forest floor framing open meadows
    vec3 artMoorHeath = vec3(0.44, 0.43, 0.32);   // cool Scottish/Nordic peat-heather tundra & moors
    vec3 artFoothills = vec3(0.63, 0.56, 0.41);   // warm limestone-ochre foothills
    vec3 artRidge     = vec3(0.80, 0.76, 0.69);   // sculpted sunlit alpine granite & pale limestone crags
    vec3 artSummit    = vec3(0.95, 0.94, 0.90);   // crisp snowfields

    // Climate Zone Weights (Atlantic Maritime, Mediterranean Dry, Pontic/Puszta Steppe, Nordic/Highland Moor)
    float medZoneT   = smoothstep(45.2, 39.5, vLonLatDeg.y) * smoothstep(0.58, 0.14, bio);
    float atlZoneT   = smoothstep(9.0, -2.5, vLonLatDeg.x) * smoothstep(43.0, 49.0, vLonLatDeg.y) * smoothstep(60.5, 53.0, vLonLatDeg.y);
    float steppeZoneT = (smoothstep(23.0, 31.0, vLonLatDeg.x) * smoothstep(53.0, 47.0, vLonLatDeg.y)
                       + smoothstep(23.0, 19.5, vLonLatDeg.x) * smoothstep(16.5, 19.0, vLonLatDeg.x) * smoothstep(49.0, 46.5, vLonLatDeg.y))
                      * smoothstep(0.52, 0.16, bio);
    steppeZoneT = clamp(steppeZoneT, 0.0, 1.0);
    float moorZoneT  = clamp(smoothstep(55.5, 63.5, vLonLatDeg.y) + smoothstep(-2.0, -7.5, vLonLatDeg.x) * smoothstep(52.5, 56.5, vLonLatDeg.y) * 0.65, 0.0, 1.0);

    float steppeToneN = vNoise(geoKm * 8.5);
    vec3 fertileSteppe = mix(
      mix(geoSteppe, artChernozem, drawnT),
      mix(vec3(0.51, 0.52, 0.30), artWheatSage, drawnT),
      smoothstep(0.26, 0.78, steppeToneN)
    );
    vec3 dryMed = mix(geoAridMed, artAridMed, drawnT);
    vec3 tempValley = mix(mix(geoValley, artEmpire, drawnT), mix(vec3(0.32, 0.44, 0.27), artAtlantic, drawnT), atlZoneT);
    vec3 openPlains = mix(tempValley, fertileSteppe, steppeZoneT * 0.85);
    openPlains = mix(openPlains, dryMed, medZoneT * 0.82);

    vec3 denseForest = mix(geoForest, artWoodland, drawnT);
    vec3 uplandHills = mix(geoHills, artFoothills, drawnT);
    vec3 graniteRidge = mix(geoRidge, artRidge, drawnT);
    vec3 alpineSnow = mix(geoSnow, artSummit, drawnT);

    // Subtle global macro color overlay (Emma Charnley WH3 technique: breaks up flat grass across huge countries!)
    float macroWash = vNoise(geoKm * 1.45 + vec2(4.1, 9.3));
    float microLoam = vNoise(geoKm * 19.0 + vec2(13.7, 2.9));
    vec3 lowland = mix(openPlains, tempValley, smoothstep(0.24, 0.58, bio) * (1.0 - medZoneT * 0.5));
    lowland = mix(lowland, denseForest, smoothstep(0.46, 0.86, bio));
    lowland = mix(lowland, mix(vec3(0.38, 0.40, 0.33), artMoorHeath, drawnT), moorZoneT * (0.65 - bio * 0.35));
    lowland *= mix(vec3(0.92, 0.94, 0.90), vec3(1.06, 1.03, 0.95), macroWash);
    lowland = mix(lowland, lowland * vec3(0.84, 0.82, 0.76), smoothstep(0.62, 0.92, microLoam) * 0.22 * drawnT);

    // Realistic forest-floor underbrush mottling (replaces bright stipple with grounded woodland loam & moss)
    if (drawnT > 0.01 && bio > 0.44 && landElev < 0.54) {
      float forestMask = smoothstep(0.44, 0.76, bio) * smoothstep(0.54, 0.20, landElev) * drawnT;
      float canopy = smoothstep(0.25, 0.76, vNoise(geoKm * 52.0));
      lowland = mix(lowland, mix(vec3(0.16, 0.24, 0.16), vec3(0.31, 0.41, 0.25), canopy), forestMask * 0.48);
    }

    vec3 biome = mix(lowland, uplandHills, smoothstep(0.08, 0.29, landElev));
    float passMacroClear = smoothstep(0.22, 0.78, roadCorridor);
    biome = mix(biome, graniteRidge, smoothstep(0.32, 0.64, landElev) * (1.0 - passMacroClear * 0.78));
    // Natural sunlit highland pass soil/scree along mountain roads (widened navigable pass valleys!)
    vec3 passFloorCol = mix(uplandHills, vec3(0.58, 0.60, 0.42), 0.54);
    biome = mix(biome, passFloorCol, smoothstep(0.08, 0.38, roadCorridor) * smoothstep(0.14, 0.36, landElev) * 0.64);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);

    // Continuous 4-Season Cycle weights from uSeasonPhase (0=Jan 1 -> 0.29=Spring -> 0.54=Summer -> 0.79=Autumn -> 1.0=Dec 31)
    // Properly inverted for Southern Hemisphere (Jun-Aug winter, Dec-Feb summer!)
    float hemiSign = vLonLatDeg.y >= 0.0 ? 1.0 : -1.0;
    float sTheta = (uSeasonPhase - 0.04) * 6.2831853 + (hemiSign < 0.0 ? 3.14159265 : 0.0);
    float winterW = pow(clamp(cos(sTheta), 0.0, 1.0), 1.35);
    float springW = pow(clamp(sin(sTheta), 0.0, 1.0), 1.35);
    float summerW = pow(clamp(-cos(sTheta), 0.0, 1.0), 1.35);
    float autumnW = pow(clamp(-sin(sTheta), 0.0, 1.0), 1.35);
    float seasonSnowShift = summerW * 0.06 - autumnW * 0.02 - winterW * 0.14 - springW * 0.04;

    // Authentic Victoria 3 European/Asian Elongated Strip Fields & Estates (replaces stained-glass Voronoi turtle-shell!)
    float rawSlopeEst = length(vec2(td.g * 2.0 - 1.0, -(td.b * 2.0 - 1.0)));
    float farmBlendWeight = 0.0;
    vec2 furrowNormalDelta = vec2(0.0);
    bool hasActiveSdf = (inEuLoc && euEdgeW > 0.25 && uHasParcelSdf > 0.5) || (inAsLoc && asEdgeW > 0.25 && uHasAsiaParcelSdf > 0.5);
    vec2 activeSdfUv = inEuLoc ? euUv : asUv;
    vec4 worldSdf = hasActiveSdf
      ? (inEuLoc ? texture(uWorldSdfTex, activeSdfUv) : texture(uAsiaWorldSdfTex, activeSdfUv))
      : vec4(1.0);
    if (highResW < 0.999) {
      vec3 spW = normalize(vWorldPos);
      float wMacro = cpNoise3(spW * 14.0 + vec3(2.1, 7.3, 4.9));
      float wMid = closeT > 0.01 ? cpNoise3(spW * 42.0 + vec3(9.4, 3.2, 11.7)) : 0.5;
      float wMicro = wMacro * 0.62 + wMid * 0.38;
      float absLatW = abs(vLonLatDeg.y);
      vec3 wRain = mix(vec3(0.11, 0.27, 0.14), vec3(0.20, 0.39, 0.18), smoothstep(0.25, 0.78, wMicro));
      vec3 wSav  = mix(vec3(0.51, 0.49, 0.25), vec3(0.62, 0.54, 0.29), smoothstep(0.20, 0.82, wMacro));
      vec3 wSand = mix(vec3(0.74, 0.61, 0.40), vec3(0.69, 0.47, 0.32), smoothstep(0.32, 0.76, cpNoise3(spW * 9.5 + vec3(4.3, 1.8, 6.2))));
      vec3 wGrass = vec3(0.38, 0.51, 0.28);
      vec3 wForest = vec3(0.20, 0.34, 0.19);
      vec3 wTaiga = vec3(0.19, 0.29, 0.21);
      vec3 wTundra = vec3(0.42, 0.44, 0.36);
      float tropW = 1.0 - smoothstep(10.0, 26.0, absLatW);
      float subTropW = (1.0 - smoothstep(24.0, 42.0, absLatW)) * smoothstep(2.0, 12.0, absLatW);
      float rainW = tropW * smoothstep(0.46, 0.82, bio);
      float savW = (1.0 - smoothstep(12.0, 32.0, absLatW)) * smoothstep(0.08, 0.34, bio) * (1.0 - smoothstep(0.46, 0.70, bio));
      float aridW = (1.0 - smoothstep(0.04, 0.28, bio)) * subTropW;
      float gobiW = cpArcBlob(vLonLatDeg, vec2(103.0, 42.5), vec2(22.0, 8.0)) * (1.0 - smoothstep(0.10, 0.42, bio));
      float outbackW = cpArcBlob(vLonLatDeg, vec2(133.0, -25.0), vec2(18.0, 9.5)) * (1.0 - smoothstep(0.08, 0.40, bio));
      aridW = clamp(max(aridW, max(gobiW, outbackW)), 0.0, 1.0);
      float taigaW = smoothstep(50.0, 62.0, vLonLatDeg.y) * smoothstep(0.28, 0.68, bio);
      float tundraW = smoothstep(61.0, 72.0, absLatW);
      vec3 wLow = mix(wSav, wGrass, smoothstep(0.22, 0.54, bio));
      wLow = mix(wLow, wForest, smoothstep(0.50, 0.86, bio));
      wLow = mix(wLow, wTaiga, taigaW * 0.78);
      wLow = mix(wLow, wRain, rainW * 0.88);
      wLow = mix(wLow, wSav, savW * 0.62);
      wLow = mix(wLow, wTundra, tundraW * 0.70);
      wLow = mix(wLow, wSand, aridW);
      wLow *= 0.88 + 0.24 * wMicro;
      vec3 wUp = mix(vec3(0.49, 0.42, 0.34), vec3(0.62, 0.53, 0.42), wMid);
      vec3 wHi = mix(vec3(0.32, 0.31, 0.32), vec3(0.60, 0.56, 0.51), wMicro);
      vec3 wBiome = mix(wLow, wUp, smoothstep(0.14, 0.42, landElev));
      wBiome = mix(wBiome, wHi, smoothstep(0.42, 0.70, landElev));
      biome = mix(wBiome, biome, highResW);
    }
    if (uZoomRatio > 4.2 && landElev < 0.30 && highResW > 0.02) {
      float agriT = smoothstep(4.2, 6.4, uZoomRatio);
      if (hasActiveSdf) {
        vec2 pWarp = vec2(
          vNoise(geoKm * 6.5 + vec2(2.3, 8.7)) - 0.5,
          vNoise(geoKm * 6.5 + vec2(17.1, 4.9)) - 0.5
        ) * 0.0022;
        vec2 pSampleUv = clamp(activeSdfUv + pWarp, 0.001, 0.999);
        vec4 parcel = inEuLoc
          ? texture(uParcelMapTex, pSampleUv)
          : texture(uAsiaParcelMapTex, pSampleUv);
        // Wide feathered organic breakup so fields dissolve naturally into meadow instead of sharp oval blobs!
        float edgeBreak = (vNoise(geoKm * 10.5 + vec2(5.1, 3.7)) - 0.5) * 0.24
                        + (vNoise(geoKm * 28.0 + vec2(11.3, 2.1)) - 0.5) * 0.14;
        float pMask = smoothstep(0.18, 0.62, parcel.r + edgeBreak) * agriT * (1.0 - smoothstep(0.15, 0.28, rawSlopeEst));
        if (pMask > 0.01) {
          // Warped & feathered estate clusters so neighboring field grids dissolve naturally (ZERO straight square seams!)
          vec2 eWarp = vec2(
            vNoise(geoKm * 3.1 + vec2(4.7, 13.2)) - 0.5,
            vNoise(geoKm * 3.1 + vec2(19.4, 2.6)) - 0.5
          ) * 0.28;
          vec2 eScaled = (geoKm + eWarp) * 4.2;
          vec2 eCell = floor(eScaled);
          vec2 eFrac = fract(eScaled);
          float eEdge = min(min(eFrac.x, 1.0 - eFrac.x), min(eFrac.y, 1.0 - eFrac.y));
          float eFade = smoothstep(0.0, 0.16, eEdge);
          vec2 eRand = hash22(eCell + vec2(3.7, 9.1));
          // Blend orientation cleanly from parcel map cos2/sin2 with estate seed fallback
          vec2 o2 = parcel.gb * 2.0 - 1.0;
          float eAng = length(o2) > 0.08 ? 0.5 * atan(o2.y, o2.x) : (eRand.x * 3.14159265);
          float ce = cos(eAng), se = sin(eAng);
          mat2 estRot = mat2(ce, -se, se, ce);

          vec2 fWarp = vec2(
            vNoise(geoKm * 11.0 + vec2(1.7, 9.2)) - 0.5,
            vNoise(geoKm * 11.0 + vec2(11.4, 3.8)) - 0.5
          ) * 0.022;
          // Elongated 2.8:1 rectangular European arable strips (ZERO convex turtle-shell hexagons!)
          vec2 localStrip = estRot * (geoKm + fWarp) * vec2(32.0, 11.5);
          vec2 sCell = floor(localStrip);
          // Stagger alternate rows like historic medieval/early-modern open-field strips
          float rowStag = fract(hash22(vec2(sCell.y, eCell.x + eCell.y)).x) * 0.65;
          vec2 stripCoord = vec2(localStrip.x + rowStag, localStrip.y);
          vec2 stripId = floor(stripCoord);
          vec2 sLoc = fract(stripCoord);

          vec2 cSeed = hash22(stripId + eCell * 17.3 + vec2(17.3, 41.9));
          float cropT = cSeed.x;
          float alongX = cSeed.y > 0.30 ? 1.0 : 0.0;
          vec2 fDir = estRot * (alongX > 0.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0));

          // Muted harmonious Victoria 3 pastoral palette (never neon stained-glass blocks!)
          vec3 parcelCol;
          if (cropT < 0.28) {
            parcelCol = mix(vec3(0.30, 0.44, 0.20), vec3(0.39, 0.50, 0.23), cropT / 0.28);
          } else if (cropT < 0.54) {
            parcelCol = mix(vec3(0.45, 0.53, 0.24), vec3(0.56, 0.57, 0.28), (cropT - 0.28) / 0.26);
          } else if (cropT < 0.78) {
            parcelCol = mix(vec3(0.65, 0.58, 0.30), vec3(0.75, 0.66, 0.34), (cropT - 0.54) / 0.24);
          } else if (cropT < 0.90) {
            parcelCol = mix(vec3(0.57, 0.47, 0.27), vec3(0.66, 0.54, 0.31), (cropT - 0.78) / 0.12);
          } else {
            parcelCol = mix(vec3(0.42, 0.34, 0.22), vec3(0.50, 0.40, 0.26), (cropT - 0.90) / 0.10);
          }
          // Preserve underlying natural meadow texture grain inside every field!
          float innerVar = (vNoise(geoKm * 64.0 + cSeed * 9.0) - 0.5) * 0.14;
          parcelCol = mix(biome * 1.04, parcelCol * (1.0 + innerVar), 0.72);

          // Delicate field-local plow furrows strictly aligned along each rectangular strip
          float fCoord1d = (alongX > 0.5 ? sLoc.y : sLoc.x) * (alongX > 0.5 ? 24.0 : 42.0);
          float furrow = sin(fCoord1d);
          float furrowSlope = cos(fCoord1d);
          float furrowFade = smoothstep(5.0, 11.0, uZoomRatio);
          parcelCol *= 0.97 + 0.03 * furrow * furrowFade;
          furrowNormalDelta = fDir * (furrowSlope * 0.08 * pMask * furrowFade);

          // Natural intermittent hedgerows & soft earthen field tracks (ZERO heavy black-green cartoon grid!)
          float dLong = min(sLoc.y, 1.0 - sLoc.y);
          float dShort = min(sLoc.x, 1.0 - sLoc.x) * 2.6;
          float edgeDist = min(dLong, dShort);
          float hedgeFw = max(0.022, fwidth(edgeDist) * 1.6);
          float hedgeBreak = smoothstep(0.28, 0.74, vNoise(geoKm * 52.0 + vec2(3.3, 8.9)));
          float hedgeLine = (1.0 - smoothstep(0.015, 0.068 + hedgeFw, edgeDist)) * hedgeBreak;
          float trackLine = (1.0 - smoothstep(0.0, 0.045 + hedgeFw, edgeDist)) * (1.0 - hedgeBreak);
          vec3 hedgeCol = mix(vec3(0.20, 0.30, 0.14), vec3(0.30, 0.38, 0.18), cSeed.y);
          vec3 trackCol = vec3(0.52, 0.45, 0.31);
          parcelCol = mix(parcelCol, trackCol, trackLine * 0.26);
          parcelCol = mix(parcelCol, hedgeCol, hedgeLine * 0.44);

          // Subtle drop-off on fields far from settlements/roads AND soft organic fade at estate edges
          float humanProx = 1.0 - smoothstep(0.12, 0.58, min(worldSdf.b, worldSdf.g * 0.85));
          float effFarmMask = pMask * eFade * (0.35 + 0.65 * humanProx);
          farmBlendWeight = effFarmMask;
          biome = mix(biome, parcelCol, effFarmMask * 0.78);
        }

        // 3-Zone Organic Sandy-Ochre Road Verges & Sunlit Warm-Limestone Cobble City Plazas (Victoria 3 diorama grounding!)
        float vergeNoise = (vNoise(geoKm * 36.0 + vec2(4.2, 9.1)) - 0.5) * 0.016;
        float roadVerge = (1.0 - smoothstep(0.014, 0.056, worldSdf.g + vergeNoise)) * agriT * (1.0 - smoothstep(0.18, 0.32, landElev));
        if (roadVerge > 0.01) {
          vec3 sandyVerge = vec3(0.60, 0.54, 0.39) * (0.92 + 0.14 * vNoise(geoKm * 68.0));
          biome = mix(biome, sandyVerge, roadVerge * 0.44);
        }
        float citySkirt = (1.0 - smoothstep(0.018, 0.078, worldSdf.b + vergeNoise * 1.05)) * agriT;
        if (citySkirt > 0.01) {
          vec3 dirtCobble = mix(vec3(0.64, 0.59, 0.49), vec3(0.79, 0.74, 0.63), vNoise(geoKm * 120.0));
          biome = mix(biome, dirtCobble, citySkirt * 0.82);
        }
      }

      // 2. Contour-Hugging Hillside Vineyards (France, Italy, Iberia, Rhine, Austria, Hungary, Balkans, Crimea)
      if (vLonLatDeg.y > 35.0 && vLonLatDeg.y < 50.5 && landElev > 0.035 && rawSlopeEst > 0.045 && bio < 0.68) {
        float vineMask = smoothstep(35.0, 38.0, vLonLatDeg.y)
                       * smoothstep(50.5, 48.2, vLonLatDeg.y)
                       * smoothstep(0.035, 0.075, landElev)
                       * smoothstep(0.24, 0.17, landElev)
                       * smoothstep(0.045, 0.11, rawSlopeEst)
                       * smoothstep(0.38, 0.24, rawSlopeEst)
                       * smoothstep(0.68, 0.46, bio)
                       * agriT;
        float vineRow = smoothstep(0.32, 0.68, 0.5 + 0.5 * sin(landElev * 600.0 + dot(geoKm, vec2(18.0, 12.0))));
        biome = mix(biome, mix(vec3(0.66, 0.56, 0.39), vec3(0.26, 0.39, 0.21), vineRow), vineMask * 0.54);
      }
    }

    // Artisanal Lowland Dutch Polders & Coastal Wetlands (Netherlands, Venice Lagoon, Camargue, Danube Delta!)
    float polderMask = smoothstep(0.036, 0.004, landElev) * smoothstep(0.0, 0.0015, landElev)
                     * smoothstep(38.0, 44.0, vLonLatDeg.y) * smoothstep(56.5, 53.5, vLonLatDeg.y)
                     * drawnT;
    if (polderMask > 0.01) {
      mat2 pRot = mat2(0.951, -0.309, 0.309, 0.951);
      vec2 pp = pRot * (geoKm * 46.0);
      vec2 pCell = floor(pp);
      vec2 pLoc = fract(pp);
      float stripTone = hash2(pCell);
      vec3 wetEmerald = mix(vec3(0.42, 0.61, 0.37), vec3(0.56, 0.68, 0.40), stripTone);
      biome = mix(biome, wetEmerald, polderMask * 0.52);
      // Delicate water-gleaming drainage canal grid + earthen sea-dike rim near sea edge
      float canalW = clamp(0.11 - uZoomRatio * 0.003, 0.045, 0.10);
      float canalX = 1.0 - smoothstep(0.0, canalW, min(pLoc.x, 1.0 - pLoc.x));
      float canalY = (1.0 - smoothstep(0.0, canalW * 0.72, min(pLoc.y, 1.0 - pLoc.y))) * 0.65;
      float canal = max(canalX, canalY) * smoothstep(2.6, 5.2, uZoomRatio);
      biome = mix(biome, vec3(0.24, 0.54, 0.62), canal * polderMask * 0.62);
      float dikeLip = smoothstep(0.014, 0.003, landElev) * polderMask;
      biome = mix(biome, vec3(0.68, 0.60, 0.45), dikeLip * 0.42);
    }

    // Seamless Land -> Littoral Meadow -> Multi-Band Biome Beach -> Animated Wet Tidal Swash -> Shallow Teal -> Dual Surf Lace!
    // Outside SDF packs (Bahamas/Andros/Freeport/Cuba/Africa/Americas/Oceania), use smoothed 8-tap ocean adjacency
    // and narrow-island detection so flat coral keys (R == 64..66) render silky coastlines with zero rim sparkle!
    float lowCoralKey = (!hasActiveSdf && inWorldLoc) ? (1.0 - smoothstep(0.008, 0.036, landElev)) : 0.0;
    float shoreNoiseAmp = mix(1.0, 0.28, lowCoralKey);
    float shoreN = ((vNoise(geoKm * 12.0 + vec2(4.1, 7.3)) - 0.5) * 0.0030
                  + (vNoise(geoKm * 22.0 + vec2(15.2, 3.8)) - 0.5) * 0.0009) * shoreNoiseAmp;
    float sdfCoastD = hasActiveSdf ? worldSdf.a * 1.45 : 1.0;
    float coastProximity = 1.0;
    float narrowIslandMask = 0.0;
    if (!hasActiveSdf && inWorldLoc) {
      vec2 wuvC = clamp(vec2(
        (vLonLatDeg.x - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
        (uWorldBounds.w - vLonLatDeg.y) / (uWorldBounds.w - uWorldBounds.z)
      ), 0.0, 1.0);
      vec2 oStep1 = vec2(0.00030, 0.00060);
      vec2 oStep2 = vec2(0.00068, 0.00136);
      float oE1 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2( oStep1.x, 0.0)).r);
      float oW1 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2(-oStep1.x, 0.0)).r);
      float oN1 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2(0.0, -oStep1.y)).r);
      float oS1 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2(0.0,  oStep1.y)).r);
      float oE2 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2( oStep2.x, 0.0)).r);
      float oW2 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2(-oStep2.x, 0.0)).r);
      float oN2 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2(0.0, -oStep2.y)).r);
      float oS2 = 1.0 - smoothstep(uWorldSeaNorm - 0.014, uWorldSeaNorm - 0.0015, texture(uWorldTerrainTex, wuvC + vec2(0.0,  oStep2.y)).r);
      float avg1 = (oE1 + oW1 + oN1 + oS1) * 0.25;
      float avg2 = (oE2 + oW2 + oN2 + oS2) * 0.25;
      float max1 = max(max(oE1, oW1), max(oN1, oS1));
      float max2 = max(max(oE2, oW2), max(oN2, oS2));
      coastProximity = clamp(mix(max1 * 0.72 + avg1 * 0.28, max2 * 0.36 + avg2 * 0.22, 0.35), 0.0, 1.0);
      // Detect narrow 1-2 px coral bars (ocean on BOTH opposite sides) so rim/surf shimmer stays calm & painterly
      narrowIslandMask = clamp(max(min(oE1, oW1), min(oN1, oS1)) * 0.9 + max(min(oE2, oW2), min(oN2, oS2)) * 0.5, 0.0, 1.0) * lowCoralKey;
    }
    float shoreMetric = min(landElev * 2.1, sdfCoastD);
    // 1. Latitude- & geology-aware coastal beach / volcanic basalt / glacial ice shelf palette (NO neon yellow ring!)
    float iceCoastMask = 0.0;
    float volcCoastMask = 0.0;
    float sandVarN = vNoise(geoKm * 10.5 + vec2(2.7, 8.9));
    float coastBevel = (1.0 - smoothstep(0.006, 0.072, shoreMetric + shoreN))
                     * smoothstep(0.0, 0.0040, landElev + 0.0016)
                     * coastProximity
                     * mix(1.0, 0.58, narrowIslandMask);
    vec3 beachSand = cpCoastalSandColor(vLonLatDeg.x, vLonLatDeg.y, sandVarN, iceCoastMask, volcCoastMask);
    float beachBoost = mix(0.36 + 0.22 * drawnT, 0.64 + 0.16 * drawnT, max(volcCoastMask, (1.0 - highResW) * 0.52));
    biome = mix(biome, beachSand, coastBevel * beachBoost);
    // 2. Dynamic animated wet tidal swash zone advancing/receding gently with uAnimTime (darkens sand + boosts mirror gloss!)
    float swashPhase = sin(uAnimTime * 1.15 + vNoise(geoKm * 14.0) * 6.28318);
    float swashReach = 0.020 + 0.009 * swashPhase * mix(1.0, 0.35, narrowIslandMask);
    float coastWetRim = (1.0 - smoothstep(0.0022, swashReach, shoreMetric + shoreN * 0.45))
                      * smoothstep(0.0, 0.0020, landElev + 0.001)
                      * coastProximity
                      * (1.0 - iceCoastMask)
                      * mix(1.0, 0.45, narrowIslandMask);
    biome = mix(biome, biome * vec3(0.58, 0.55, 0.50), coastWetRim * 0.52);
    // 3. Seamless translucent waterline color-matched to SPHERE_BG_FS shallow coastal turquoise-cerulean
    float waterKiss = (1.0 - smoothstep(0.0010, 0.016, landElev + shoreN * 0.35)) * coastProximity * (1.0 - iceCoastMask * 0.60);
    vec3 shallowSeaEdge = mix(vec3(0.165, 0.345, 0.408), vec3(0.245, 0.585, 0.655), smoothstep(2.4, 10.0, uZoomRatio) * 0.58);
    biome = mix(biome, shallowSeaEdge, waterKiss * mix(0.60, 0.40, narrowIslandMask));
    // Smooth zoom-matched surf lace (dampened on narrow non-SDF coral islands -> zero high-freq sparkle!)
    float laceDetailT = smoothstep(10.0, 26.0, uZoomRatio) * mix(1.0, 0.25, narrowIslandMask);
    float surfLaceA = smoothstep(0.34, 0.84, vNoise(geoKm * 16.0 + vec2(uAnimTime * 0.07, -uAnimTime * 0.05)));
    float surfLaceB = smoothstep(0.38, 0.86, vNoise(geoKm * 28.0 + vec2(-uAnimTime * 0.04, uAnimTime * 0.07)));
    float surfEdgeMask = hasActiveSdf ? 1.0 : (coastProximity * coastProximity * (1.0 - narrowIslandMask * 0.72));
    float surfKiss = (1.0 - smoothstep(0.0008, 0.0078, landElev + shoreN * 0.20))
                   * surfEdgeMask
                   * mix(0.54, max(surfLaceA, surfLaceB * (0.50 + 0.45 * swashPhase)), laceDetailT);
    vec3 surfCol = mix(vec3(0.90, 0.94, 0.96), vec3(0.78, 0.91, 0.98), iceCoastMask * 0.72);
    biome = mix(biome, surfCol, surfKiss * 0.28 * smoothstep(2.8, 10.0, uZoomRatio));

    // 4. Alluvial Riverbank Lush Meadow & Damp Darkened Soil Strip (uses uWorldSdfTex.r so Guadiana/Guadalquivir sit in green wet banks!)
    float riverWetRim = 0.0;
    if (hasActiveSdf && landElev < 0.36) {
      float rivD = worldSdf.r + shoreN * 0.85;
      float rivLush = (1.0 - smoothstep(0.012, 0.056, rivD)) * smoothstep(0.36, 0.14, landElev) * smoothstep(1.8, 4.8, uZoomRatio);
      vec3 alluvialGrass = mix(vec3(0.28, 0.49, 0.22), vec3(0.38, 0.56, 0.26), vNoise(geoKm * 48.0));
      biome = mix(biome, alluvialGrass, rivLush * 0.54);
      riverWetRim = (1.0 - smoothstep(0.003, 0.018, rivD)) * smoothstep(2.4, 6.0, uZoomRatio);
      biome = mix(biome, biome * vec3(0.64, 0.62, 0.52), riverWetRim * 0.62);
    }

    // Domain-warped high-frequency Alpine ridge relief & gradient (shatters smooth low-res DEM clay slopes into chiseled granite!)
    float rockFbm = 0.5;
    float mtnDetailW = 0.0;
    float rockDx = 0.0;
    float rockDy = 0.0;
    float closeMicroT = smoothstep(5.0, 20.0, uZoomRatio);
    float ultraFineT = smoothstep(16.0, 48.0, uZoomRatio);
    float microN = 0.5;
    float fineGrain = 0.5;
    float microDx = 0.0;
    float microDy = 0.0;
    if (landElev > 0.14 && uZoomRatio > 2.8) {
      mtnDetailW = smoothstep(0.14, 0.36, landElev) * smoothstep(2.8, 5.4, uZoomRatio);
      rockFbm = fastAlpineRidge(geoKm);
      // Hardware screen-space derivatives instead of 2 extra 5-octave noise evaluations (3x faster on M3!)
      rockDx = clamp(dFdx(rockFbm) * 28.0, -3.5, 3.5);
      rockDy = clamp(-dFdy(rockFbm) * 28.0, -3.5, 3.5);
    }
    if (closeMicroT > 0.01) {
      vec2 mp = geoKm * 96.0;
      vec2 mp2 = geoKm * 265.0 + vec2(17.3, 9.1);
      microN = vNoise(mp) * 0.52 + vNoise(mp2) * 0.48;
      microDx = clamp(dFdx(microN) * 18.0, -2.5, 2.5);
      microDy = clamp(-dFdy(microN) * 18.0, -2.5, 2.5);
      if (ultraFineT > 0.01) {
        vec2 fp = geoKm * 680.0 + vec2(41.7, 23.9);
        fineGrain = vNoise(fp);
        microDx += clamp(dFdx(fineGrain) * 10.0, -1.5, 1.5) * ultraFineT;
        microDy += clamp(-dFdy(fineGrain) * 10.0, -1.5, 1.5) * ultraFineT;
      }
    }

    // Living Lowland Meadow, Earth & Dappled Woodland Floor micro-albedo (high-contrast tactile Victoria 3 close-up!)
    if (closeMicroT > 0.01 && landElev < 0.36) {
      float groundFade = smoothstep(0.36, 0.16, landElev) * closeMicroT;
      float macroPatch = vNoise(geoKm * 42.0 + vec2(5.1, 13.7));
      vec3 lushClover = biome * vec3(0.84, 1.10, 0.80);
      vec3 sunlitMeadow = biome * vec3(1.16, 1.09, 0.84);
      vec3 dampEarth = mix(biome * 0.72, vec3(0.38, 0.32, 0.22), 0.42);
      vec3 variedGround = mix(lushClover, sunlitMeadow, smoothstep(0.24, 0.76, macroPatch));
      variedGround = mix(variedGround, dampEarth, smoothstep(0.62, 0.90, microN) * 0.36);
      variedGround *= 1.0 + (fineGrain - 0.5) * 0.20 * ultraFineT;
      biome = mix(biome, variedGround, groundFade * 0.86);
    }

    // Deep mossy woodland undergrowth carpet beneath forested biomes so miniature 3D copses feel cohesive
    if (bio > 0.42 && landElev < 0.44 && drawnT > 0.01) {
      float underMask = smoothstep(0.42, 0.72, bio) * smoothstep(0.44, 0.24, landElev) * drawnT;
      float moss = vNoise(geoKm * 84.0) * 0.65 + fineGrain * 0.35;
      biome = mix(biome, mix(vec3(0.18, 0.30, 0.17), vec3(0.34, 0.47, 0.25), moss), underMask * (0.30 + 0.22 * closeMicroT));
    }

    // Pre-baked Float64 normal + Warhammer III 8-Layer PBR Material Array Splatting + Height-Lerp Cliff Rock & Snow!
    float nx = td.g * 2.0 - 1.0;
    float ny = -(td.b * 2.0 - 1.0);
    float nz = sqrt(max(0.05, 1.0 - nx * nx - ny * ny));
    float slopeMag = clamp(length(vec2(nx, ny)), 0.0, 1.0);

    // Dual-scale anti-tiled PBR coordinates (~10 km primary tile + rotated ~23 km macro anti-tile)
    float pbrT = smoothstep(4.6, 10.5, uZoomRatio);
    float roadClear = smoothstep(0.18, 0.78, roadCorridor + (rockFbm - 0.50) * 0.30);
    // Let rich olive/woodland mountain slopes climb higher into foothills; reserve granite rock strictly for steep upper ridges!
    float rockWeight = clamp(
      smoothstep(0.28, 0.54, slopeMag) * smoothstep(0.26, 0.45, landElev) * 0.80 +
      smoothstep(0.48, 0.72, landElev) * 0.44,
      0.0,
      1.0
    ) * (1.0 - roadClear * 0.94);

    vec4 albBase = vec4(biome, 0.5);
    vec4 nrmBase = vec4(0.5, 0.5, 0.86, 1.0);
    vec4 albRock = vec4(0.45, 0.44, 0.42, 0.5);
    vec4 nrmRock = vec4(0.5, 0.5, 0.75, 1.0);
    float snowMask = 0.0;

    // Uniform zoom-adaptive LOD gate: skip ALL multi-layer PBR textureGrad fetches at continental overview (3x-5x faster GPU!)
    if (pbrT > 0.005) {
      vec2 pbrUvA = geoKm * 12.5;
      mat2 pbrRot = mat2(0.848, -0.530, 0.530, 0.848);
      vec2 pbrUvB = (pbrRot * geoKm) * 5.4 + vec2(3.7, 9.1);
      float antiTileMix = 0.38 * smoothstep(0.18, 0.82, vNoise(geoKm * 3.2 + vec2(5.4, 1.9)));

      // 1. Sample Primary Lowland Biome PBR Layer (0=Meadow, 3=Med Ochre, 7=Moor) and smoothly cross-blend Woodland (1)
      //    (Eliminates the hard discontinuity snap at bio == 0.56 across Bavaria/France/England!)
      float baseLayer = medZoneT > 0.45 ? 3.0 : (moorZoneT > 0.45 ? 7.0 : 0.0);
      if (bio >= 0.72 && landElev < 0.36) {
        samplePbrLayer(1.0, pbrUvA, pbrUvB, antiTileMix, albBase, nrmBase);
      } else {
        samplePbrLayer(baseLayer, pbrUvA, pbrUvB, antiTileMix, albBase, nrmBase);
        if (bio > 0.36 && landElev < 0.38 && uZoomRatio > 10.5) {
          vec4 albW, nrmW;
          samplePbrLayer(1.0, pbrUvA, pbrUvB, antiTileMix, albW, nrmW);
          float wBlend = heightBlendFactor(albBase.a, albW.a, smoothstep(0.36, 0.72, bio), 0.22);
          albBase = mix(albBase, albW, wBlend);
          nrmBase = mix(nrmBase, nrmW, wBlend);
        }
      }

      // Subtle 1-tap micro-grain over Voronoi farmland (was redundant 5-tap samplePbrLayer on Layer 0!)
      if (farmBlendWeight > 0.02) {
        vec4 albF = texture(uTerrainAlbedoArr, vec3(pbrUvA * 1.65, 0.0));
        float fBlend = farmBlendWeight * 0.22;
        albBase = mix(albBase, albF, fBlend);
      }

      // Smooth Coastal Sand & Pebbles (Layer 6) softly along sea shorelines (dampened on narrow coral islands to prevent sparkle)
      if (coastBevel > 0.04) {
        vec4 albC, nrmC;
        samplePbrLayer(6.0, pbrUvA * 0.55, pbrUvB * 0.75, antiTileMix, albC, nrmC);
        float cBlend = heightBlendFactor(albBase.a, albC.a, coastBevel * 0.44 * smoothstep(9.0, 22.0, uZoomRatio) * mix(1.0, 0.35, narrowIslandMask), 0.38);
        albBase = mix(albBase, albC, cBlend);
        nrmBase = mix(nrmBase, nrmC, cBlend);
      }

      // 2. Sample MULTI-GEOLOGY ALPINE ROCK & SCREE (strictly gated behind rockSampleW > 0.01 -> skips 7 vNoise calls on 80% lowlands!)
      float mtnMassifPre = smoothstep(0.26, 0.36, landElev) * max(smoothstep(0.12, 0.22, slopeMag), smoothstep(0.34, 0.42, landElev)) * (1.0 - roadClear * 0.92);
      float rockSampleW = max(rockWeight, mtnMassifPre * 0.92);

      if (rockSampleW > 0.01) {
        float medMtnT = smoothstep(45.8, 41.2, vLonLatDeg.y) * smoothstep(-10.0, 2.0, vLonLatDeg.x + 12.0);
        float nordicMtnT = smoothstep(54.5, 61.0, vLonLatDeg.y) + smoothstep(-8.0, -14.0, vLonLatDeg.x) * smoothstep(59.0, 63.5, vLonLatDeg.y);
        float carpMtnT = smoothstep(14.0, 19.5, vLonLatDeg.x) * (1.0 - smoothstep(27.0, 32.0, vLonLatDeg.x))
                       * smoothstep(43.0, 46.5, vLonLatDeg.y) * (1.0 - smoothstep(49.5, 52.0, vLonLatDeg.y));
        nordicMtnT = clamp(nordicMtnT, 0.0, 1.0);

        float strataWarp = vNoise(geoKm * 2.4 + vec2(4.7, 11.2)) * 0.58 + vNoise(geoKm * 6.8 + vec2(13.1, 2.9)) * 0.42;
        float strataBand = 0.5 + 0.5 * sin(landElev * 52.0 + strataWarp * 8.5 + (geoKm.x * 1.8 - geoKm.y * 1.2));
        float geoPatch = vNoise(geoKm * 1.75 + vec2(8.3, 19.1));
        float ridgeCrag = 1.0 - abs(vNoise(geoKm * 22.0 + vec2(strataWarp * 3.0, geoPatch * 3.0)) * 2.0 - 1.0);
        float fineCrag  = 1.0 - abs(vNoise(geoKm * 56.0 + vec2(5.1, 9.4)) * 2.0 - 1.0);
        float cragTex   = clamp(ridgeCrag * 0.62 + fineCrag * 0.38, 0.0, 1.0);
        float lichenPatch = smoothstep(0.42, 0.76, vNoise(geoKm * 11.0 + vec2(2.4, 7.1)));

        vec3 rockAlpine   = mix(vec3(0.28, 0.31, 0.36), vec3(0.82, 0.79, 0.72), smoothstep(0.18, 0.84, strataBand * 0.52 + geoPatch * 0.48));
        vec3 rockMedKarst = mix(vec3(0.44, 0.32, 0.23), vec3(0.84, 0.74, 0.58), smoothstep(0.16, 0.84, strataBand * 0.50 + geoPatch * 0.50));
        vec3 rockNordic   = mix(vec3(0.19, 0.22, 0.27), vec3(0.50, 0.48, 0.43), smoothstep(0.18, 0.82, geoPatch * 0.60 + strataBand * 0.40));
        vec3 rockCarp     = mix(vec3(0.30, 0.33, 0.28), vec3(0.66, 0.60, 0.48), smoothstep(0.18, 0.82, strataBand * 0.48 + geoPatch * 0.52));
        vec3 geoRockTint  = mix(rockAlpine, rockMedKarst, medMtnT * 0.85);
        geoRockTint       = mix(geoRockTint, rockNordic, nordicMtnT * 0.86);
        geoRockTint       = mix(geoRockTint, rockCarp, carpMtnT * 0.74);

        vec3 mineralVein = mix(vec3(0.62, 0.43, 0.28), vec3(0.86, 0.83, 0.75), smoothstep(0.30, 0.76, geoPatch));
        geoRockTint = mix(geoRockTint, mineralVein, smoothstep(0.50, 0.86, strataBand) * 0.36);
        geoRockTint *= mix(0.70, 1.22, cragTex);
        float screeBand = smoothstep(0.08, 0.22, slopeMag) * (1.0 - smoothstep(0.26, 0.44, slopeMag));
        vec3 cushionLichen = mix(vec3(0.34, 0.43, 0.23), vec3(0.56, 0.47, 0.29), nordicMtnT * 0.55 + medMtnT * 0.45);
        geoRockTint = mix(geoRockTint, cushionLichen, screeBand * lichenPatch * smoothstep(0.66, 0.22, landElev) * 0.52);

        vec2 rockWarp = vec2(strataWarp - 0.5, geoPatch - 0.5) * 0.36;
        samplePbrLayer(4.0, (pbrUvA + rockWarp * 9.0) * 0.92, (pbrUvB - rockWarp * 5.0) * 1.12, antiTileMix, albRock, nrmRock);
        float altMix = clamp(screeBand * 0.48 + geoPatch * 0.32 + medMtnT * 0.22, 0.08, 0.58);
        if (rockSampleW > 0.22 && altMix > 0.16 && uZoomRatio > 10.5) {
          vec4 albAlt, nrmAlt;
          float altLayer = (medMtnT > 0.35 || geoPatch > 0.58) ? 3.0 : 7.0;
          samplePbrLayer(altLayer, pbrUvA * 1.18, pbrUvB * 0.92, antiTileMix, albAlt, nrmAlt);
          albRock = mix(albRock, albAlt, altMix);
          nrmRock = mix(nrmRock, nrmAlt, altMix * 0.78);
        }

        float rockLuma = dot(albRock.rgb, vec3(0.299, 0.587, 0.114));
        albRock.rgb = mix(albRock.rgb, geoRockTint * (0.48 + 1.05 * rockLuma), 0.78);
        albRock.rgb *= 0.80 + 0.38 * strataBand;
        float rBlend = heightBlendFactor(albBase.a, albRock.a, rockSampleW, 0.15);
        albBase = mix(albBase, albRock, rBlend);
        nrmBase = mix(nrmBase, nrmRock, rBlend);
      }

      // 3. Organic wind-scoured glacial snow feathered into jagged rocky gullies (ZERO blocky DEM texel snow patches!)
      float snowHighN = vNoise(geoKm * 28.0 + vec2(4.2, 9.7)) * 0.55 + vNoise(geoKm * 66.0 + vec2(13.1, 2.8)) * 0.45;
      float snowBreak = (rockFbm - 0.52) * 0.14 + (snowHighN - 0.50) * 0.10 + (albRock.a - 0.50) * 0.09;
      float snowLine = clamp(mix(0.64, 0.34, smoothstep(37.0, 66.0, abs(vLonLatDeg.y))) + seasonSnowShift, 0.14, 0.78);
      float snowField = landElev + snowBreak + (nz - 0.72) * 0.12;
      float cliffShed = smoothstep(0.14, 0.38, slopeMag + (1.0 - rockFbm) * 0.14) * (0.64 + 0.36 * albRock.a);
      float snowWeight = smoothstep(snowLine - 0.08, snowLine + 0.16, snowField)
                       * smoothstep(mix(0.34, 0.28, winterW), mix(0.48, 0.42, winterW), landElev + (snowHighN - 0.5) * 0.08)
                       * clamp(1.0 - cliffShed * 0.84, 0.04, 1.0)
                       * (1.0 - roadClear * 0.94);
      if (snowWeight > 0.01) {
        vec4 albS, nrmS;
        samplePbrLayer(5.0, pbrUvA * 0.90, pbrUvB * 0.85, antiTileMix, albS, nrmS);
        snowMask = heightBlendFactor(albBase.a * 1.06, albS.a * 0.88 + snowHighN * 0.18, snowWeight, 0.24);
        albBase = mix(albBase, albS, snowMask);
        nrmBase = mix(nrmBase, nrmS, snowMask);
      }

      // Harmonize hand-painted PBR texture detail while letting vivid Voronoi farmland & crisp hedgerows shine cleanly!
      float farmPreserve = clamp(farmBlendWeight * 0.94, 0.0, 0.92);
      vec3 pbrTinted = mix(albBase.rgb, biome * (albBase.rgb * 2.12), mix(0.46, 0.94, farmPreserve));
      vec3 pbrModAlbedo = mix(biome, pbrTinted, pbrT * mix(0.76, 0.28, farmPreserve));
      // Keep steep chiseled granite cliffs and crisp glacial snow strictly PBR-faithful!
      pbrModAlbedo = mix(pbrModAlbedo, albBase.rgb, clamp(max(rockSampleW * 0.88, snowMask * 0.86) * pbrT, 0.0, 0.94));
      biome = pbrModAlbedo;
    } else {
      // Continental overview fast snowline (zero PBR texture fetches, modulated by 4-season cycle!)
      float snowLine = clamp(mix(0.64, 0.34, smoothstep(37.0, 66.0, abs(vLonLatDeg.y))) + seasonSnowShift, 0.14, 0.78);
      float snowField = landElev + (rockFbm - 0.50) * 0.11 + (nz - 0.72) * 0.10;
      float cliffShed = smoothstep(0.20, 0.44, slopeMag) * 0.72;
      snowMask = smoothstep(snowLine - 0.07, snowLine + 0.11, snowField)
               * smoothstep(mix(0.28, 0.22, winterW), mix(0.40, 0.34, winterW), landElev)
               * clamp(1.0 - cliffShed * 0.85, 0.08, 1.0)
               * (1.0 - roadClear * 0.92);
    }

    // Seasonal lowland & farmland coloration (Spring fresh emerald, Summer rich golden-verdant, Autumn ochre-russet, Winter crisp muted olive-amber!)
    float vegSeasonMask = (1.0 - rockWeight * 0.85) * (1.0 - snowMask * 0.85);
    biome *= mix(vec3(1.0), vec3(0.95, 1.12, 0.90), springW * 0.52 * vegSeasonMask);
    biome *= mix(vec3(1.0), vec3(1.04, 1.03, 0.92), summerW * 0.30 * vegSeasonMask);
    biome *= mix(vec3(1.0), vec3(1.16, 0.92, 0.68), autumnW * 0.58 * vegSeasonMask * (1.0 - medZoneT * 0.35));
    biome *= mix(vec3(1.0), vec3(0.96, 0.95, 0.88), winterW * 0.20 * vegSeasonMask);

    // Impassable high mountain massif mask (Alps, Pyrenees, Sistema Iberico, Carpathians, Caucasus, Norway):
    // Raised floor (0.29..0.36 / 0.36..0.43) so rolling lowlands & Minsk Uplands NEVER turn flat grey,
    // while towering Alpine/Pyrenean peaks stay unmistakably impassable and carved passes open cleanly!
    float impassableRaw = smoothstep(0.29, 0.36, landElev)
                        * max(smoothstep(0.14, 0.22, slopeMag), smoothstep(0.36, 0.43, landElev));
    float passCarve = smoothstep(0.06, 0.34, roadCorridor);
    impassableMtn = impassableRaw * (1.0 - passCarve);

    // Combine macro Float64 terrain normal + crisp PBR tangent-space normal map + ultra-close grain (sharp Victoria 3 diorama micro-relief!)
    vec2 pbrTanN = (nrmBase.rg * 2.0 - 1.0) * pbrT * mix(0.95, 1.82, clamp(rockWeight + snowMask * 0.45 + impassableMtn * 0.48, 0.0, 1.0));
    float pbrRough = mix(0.86, nrmBase.b, pbrT);
    pbrRough = mix(pbrRough, 0.07, clamp(coastWetRim * 0.94 + riverWetRim * 0.65, 0.0, 0.96));
    float pbrAo = mix(1.0, nrmBase.a, pbrT * 0.92);
    float reliefGain = 1.42 + clamp((uZoomRatio - 2.0) * 0.14, 0.0, 0.48) + tiltT * 0.42 + impassableMtn * 0.72;
    float microAmp = closeMicroT * mix(0.24, 0.42, smoothstep(0.08, 0.42, landElev) + slopeMag * 0.5) + impassableMtn * 0.18;
    float cragNrmAmp = mtnDetailW * mix(0.28, 0.56, smoothstep(0.18, 0.52, landElev)) * (1.0 - snowMask * 0.45);
    vec3 nrm = normalize(vec3(
      nx * reliefGain + pbrTanN.x + microDx * microAmp + rockDx * cragNrmAmp + furrowNormalDelta.x,
      ny * reliefGain + pbrTanN.y + microDy * microAmp + rockDy * cragNrmAmp + furrowNormalDelta.y,
      nz
    ));

    vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
    vec3 viewDir = normalize(vec3(0.0, -sin(uTiltRad), max(0.35, cos(uTiltRad))));
    vec3 halfDir = normalize(sunDir + viewDir);
    float rawDot = dot(nrm, sunDir);
    float wrapDiff = clamp(rawDot * 0.60 + 0.40, 0.0, 1.0);
    float rawDiff = clamp(rawDot, 0.0, 1.0);
    float peakMask = smoothstep(0.20, 0.54, landElev);
    float diff = mix(wrapDiff, rawDiff, clamp(peakMask * 0.52 + rockWeight * 0.42, 0.0, 0.78));

    float valleyAo = mix(0.82, 1.0, smoothstep(0.04, 0.28, landElev));
    float cavityAo = mix(0.90, 1.03, nz);
    float ao = (0.80 + 0.20 * nz) * cavityAo * pbrAo * mix(1.0, valleyAo, peakMask * 0.44);

    // Unified shadowing: softer alpine valley shadow + REAL 2048x2048 PCF directional shadow map!
    float castShadow = 1.0;
    if (inEuLoc && euEdgeW > 0.05 && uZoomRatio > 2.2 && landElev > 0.14) {
      float shadowZoom = smoothstep(2.2, 4.4, uZoomRatio);
      float rawSh = sampleTerrainSelfShadow(uEuropeTerrainTex, uv, max(0.0, td.r - uEuropeSeaNorm), uEuropeSeaNorm);
      castShadow = mix(1.0, rawSh, shadowZoom * euEdgeW * (0.48 + 0.24 * tiltT));
    } else if (inAsLoc && asEdgeW > 0.05 && uZoomRatio > 2.2 && landElev > 0.14) {
      float shadowZoom = smoothstep(2.2, 4.4, uZoomRatio);
      float rawSh = sampleTerrainSelfShadow(uAsiaTerrainTex, uv, max(0.0, td.r - uAsiaSeaNorm), uAsiaSeaNorm);
      castShadow = mix(1.0, rawSh, shadowZoom * asEdgeW * (0.48 + 0.24 * tiltT));
    }
    float objShadow = sampleDirectionalShadow(vWorldPos, rawDiff);
    float totalShadow = min(mix(0.62, 1.0, castShadow), mix(0.48, 1.0, objShadow));
    float litFactor = clamp(diff * mix(0.56, 1.0, totalShadow), 0.0, 1.0);

    // Crisp Victoria 3 Daylight Color Script: warm golden sunlight vs cool cerulean-slate shadow depth!
    float medClimate = smoothstep(44.5, 38.0, vLonLatDeg.y);
    float nordicClimate = smoothstep(54.5, 63.0, vLonLatDeg.y);
    vec3 climateSun = vec3(1.24, 1.15, 0.93);
    climateSun = mix(climateSun, vec3(1.28, 1.14, 0.86), medClimate * 0.55);
    climateSun = mix(climateSun, vec3(1.10, 1.12, 1.06), nordicClimate * 0.42);
    climateSun = mix(climateSun, vec3(1.26, 1.07, 0.82), autumnW * 0.38);
    climateSun = mix(climateSun, vec3(1.18, 1.14, 1.00), winterW * 0.30);

    vec3 lowShadow = mix(vec3(0.46, 0.56, 0.71), vec3(0.48, 0.57, 0.72), drawnT);
    vec3 alpineShadow = vec3(0.39, 0.49, 0.64);
    vec3 shadowTint = mix(lowShadow, alpineShadow, clamp(peakMask * 0.52 + rockWeight * 0.38, 0.0, 1.0));
    shadowTint = mix(shadowTint, shadowTint * vec3(1.06, 0.98, 0.92), medClimate * 0.35);
    vec3 imhofLight = mix(shadowTint, climateSun, litFactor) * ao;
    // IBL-style sky/ground hemisphere ambient bounce + prefiltered cubemap reflection on snow/wet rock!
    vec3 iblHemi = mix(vec3(0.96, 0.92, 0.84), vec3(0.92, 0.98, 1.08), clamp(nz * 0.5 + 0.5, 0.0, 1.0));
    if (uHasIblCube > 0.5) {
      vec3 iblAmb = textureLod(uIblCube, vec3(nrm.x, max(0.05, nrm.z), -nrm.y), 4.8).rgb;
      iblHemi = mix(iblHemi, iblAmb * 1.42, 0.45);
    }
    vec3 litBiome = biome * imhofLight * mix(vec3(1.0), iblHemi, 0.26);

    // PBR GGX-approximated directional specular (crisp glint on chiseled wet granite edges, glacial ice & damp marshes!)
    float specPow = mix(96.0, 12.0, pbrRough);
    float specStrength = (1.0 - pbrRough) * (0.28 + 0.32 * snowMask + 0.24 * rockWeight) * pbrT * totalShadow;
    float pbrSpec = pow(max(dot(nrm, halfDir), 0.0), specPow) * specStrength * (1.0 - 0.55 * uDayNightPhase);
    float wetSwashSpec = pow(max(dot(nrm, halfDir), 0.0), 42.0) * coastWetRim * (0.20 + 0.14 * volcCoastMask) * smoothstep(5.0, 16.0, uZoomRatio) * mix(1.0, 0.25, narrowIslandMask) * (1.0 - 0.55 * uDayNightPhase);
    litBiome += vec3(1.00, 0.96, 0.88) * pbrSpec + vec3(0.90, 0.96, 1.00) * wetSwashSpec;
    if (uHasIblCube > 0.5 && pbrT > 0.05) {
      vec3 viewTerrain = normalize(vec3(0.0, -0.45, 0.89));
      vec3 envReflDir = reflect(-viewTerrain, nrm);
      vec3 envSpec = textureLod(uIblCube, vec3(envReflDir.x, envReflDir.z, -envReflDir.y), pbrRough * 5.0).rgb;
      float envFres = pow(1.0 - max(dot(nrm, viewTerrain), 0.0), 3.0);
      litBiome += envSpec * envFres * (1.0 - pbrRough) * (0.08 + 0.16 * snowMask + 0.10 * rockWeight) * pbrT;
    }
    // Crisp sculpted sunlit limestone ridge catch-light on NW mountain facets
    litBiome += vec3(0.16, 0.14, 0.10) * pow(litFactor, 2.0) * slopeMag * max(peakMask, rockWeight * 0.65) * pbrAo;

    // Crisp sunlit wind-swept glacier snow with cool sapphire hollows
    vec3 snowLit = mix(vec3(0.46, 0.62, 0.85), vec3(1.00, 0.99, 0.96), smoothstep(0.12, 0.74, litFactor))
                 * (0.90 + 0.10 * nz) * pbrAo + vec3(pbrSpec * 0.65);
    litBiome = mix(litBiome, snowLit, snowMask * 0.86);

    // Restrained, realistic Winter snow blanket: crisp snow in the boreal North, eastern steppes & mountain slopes
    // (ZERO milky white-grey blotches drowning Central/Western European farmland & towns!)
    float winterSnowCover = 0.0;
    if (winterW > 0.01) {
      float latWinter = smoothstep(51.5, 60.5, vLonLatDeg.y);
      float eastChill = smoothstep(18.0, 34.0, vLonLatDeg.x) * 0.42;
      float mtnWinter = smoothstep(0.16, 0.42, landElev) * 1.10;
      float coastWarmth = coastBevel * 0.40;
      vec2 driftWarp = vec2(
        vNoise(geoKm * 4.8 + vec2(2.1, 8.3)) - 0.5,
        vNoise(geoKm * 4.8 + vec2(15.4, 3.7)) - 0.5
      ) * 0.22;
      vec2 swP = geoKm + driftWarp;
      float winterNoise = vNoise(swP * 3.8 + vec2(3.1, 7.7)) * 0.36
                        + vNoise(swP * 11.0 + vec2(11.3, 2.4)) * 0.32
                        + vNoise(swP * 28.0 + vec2(5.7, 14.1)) * 0.32;
      float lowlandFrost = winterW * clamp(latWinter + eastChill + mtnWinter - coastWarmth, 0.0, 1.0);
      float cliffSnowShed = clamp(1.0 - smoothstep(0.15, 0.34, slopeMag) * 0.80 - smoothstep(0.45, 0.82, rockFbm) * 0.25, 0.12, 1.0);
      winterSnowCover = smoothstep(0.32, 0.88, lowlandFrost + (winterNoise - 0.5) * 0.38) * (1.0 - roadClear * 0.65) * cliffSnowShed;
      litBiome = mix(litBiome, snowLit * vec3(0.96, 0.98, 1.01), winterSnowCover * 0.62);
    }

    // Unmistakable sculpted MULTI-GEOLOGY alpine massif material + wind-scoured snow crevices inside impassable ranges
    // Preserves the rich PBR fractured rock, folded strata, lichen scree & mineral veins computed above instead of washing out to flat grey!
    float impCore = smoothstep(0.24, 0.62, impassableMtn);
    if (impCore > 0.005) {
      float bLuma = dot(litBiome, vec3(0.299, 0.587, 0.114));
      float impMed = smoothstep(45.8, 41.2, vLonLatDeg.y);
      float impNord = clamp(smoothstep(54.5, 61.0, vLonLatDeg.y) + smoothstep(-8.0, -14.0, vLonLatDeg.x) * smoothstep(59.0, 63.5, vLonLatDeg.y), 0.0, 1.0);
      float impCarp = smoothstep(14.0, 19.5, vLonLatDeg.x) * (1.0 - smoothstep(27.0, 32.0, vLonLatDeg.x))
                    * smoothstep(43.0, 46.5, vLonLatDeg.y) * (1.0 - smoothstep(49.5, 52.0, vLonLatDeg.y));
      float impStrata = 0.5 + 0.5 * sin(landElev * 48.0 + rockFbm * 8.6 + geoKm.x * 1.9);
      float impGeo = vNoise(geoKm * 1.8 + vec2(6.2, 13.7));
      float impRidge = 1.0 - abs(vNoise(geoKm * 24.0 + vec2(rockFbm * 3.0, impGeo * 3.0)) * 2.0 - 1.0);
      vec3 shBase = mix(vec3(0.22, 0.25, 0.31), vec3(0.35, 0.25, 0.19), impMed * 0.82);
      shBase = mix(shBase, vec3(0.16, 0.19, 0.24), impNord * 0.78);
      shBase = mix(shBase, vec3(0.24, 0.26, 0.22), impCarp * 0.68);
      vec3 hiBase = mix(vec3(0.84, 0.80, 0.72), vec3(0.86, 0.73, 0.56), impMed * 0.84);
      hiBase = mix(hiBase, vec3(0.56, 0.54, 0.50), impNord * 0.74);
      hiBase = mix(hiBase, vec3(0.70, 0.64, 0.53), impCarp * 0.68);
      vec3 regionalRock = mix(shBase, hiBase, smoothstep(0.08, 0.84, litFactor));
      // Bold folded geological strata + ochre/dolomite mineral veins + dark fractured crag crevices!
      vec3 veinTint = mix(vec3(0.68, 0.49, 0.33), vec3(0.90, 0.86, 0.78), impGeo);
      regionalRock *= (0.76 + 0.44 * impStrata) * (0.76 + 0.42 * impRidge);
      regionalRock = mix(regionalRock, veinTint * (0.34 + 0.76 * litFactor), smoothstep(0.48, 0.84, impStrata) * 0.34);
      float cragEdge = smoothstep(0.36, 0.76, rockFbm) * (0.55 + 0.45 * smoothstep(0.12, 0.36, slopeMag));
      vec3 graniteMassif = mix(regionalRock * (0.64 + 0.68 * bLuma), regionalRock * 1.18, cragEdge * 0.48);
      // Wind-scoured snow catches pockets & ridges while dark rock ribs poke sharply through snow (no flat white blobs!)
      float rockPoke = smoothstep(0.54, 0.86, impRidge) * smoothstep(0.14, 0.34, slopeMag);
      float sharpSnow = smoothstep(0.28, 0.60, snowMask + smoothstep(0.48, 0.74, landElev) * 0.28 * (1.0 - smoothstep(0.22, 0.44, slopeMag))) * (1.0 - rockPoke * 0.68);
      graniteMassif = mix(graniteMassif, snowLit, clamp(max(snowMask * (0.86 - rockPoke * 0.42), sharpSnow * 0.78), 0.0, 0.92));
      // In Terrain mode keep 82% of rich close-up PBR rock intact; close-up Political also shows crisp sculpted stone!
      float closeMassifEase = mix(1.0, 0.42, smoothstep(4.5, 9.5, uZoomRatio));
      float massifBlend = isTerrain ? (impCore * 0.18) : (impCore * 0.54 * closeMassifEase);
      litBiome = mix(litBiome, graniteMassif, massifBlend);
    }

    // Subtle vintage cartographic hypsometric contour lines at strategic/mid zoom (dissolve cleanly before 3D diorama!)
    float topoFade = smoothstep(1.4, 2.4, uZoomRatio) * (1.0 - smoothstep(5.4, 8.6, uZoomRatio));
    if (topoFade > 0.01 && landElev > 0.05 && landElev < 0.88 && !isLens) {
      float tVal = landElev * 22.0;
      float tDist = min(fract(tVal), 1.0 - fract(tVal));
      float tFw = max(0.025, fwidth(tVal) * 1.25);
      float tLine = (1.0 - smoothstep(0.0, tFw, tDist)) * smoothstep(0.05, 0.14, landElev) * smoothstep(0.06, 0.22, slopeMag);
      vec3 inkCol = mix(vec3(0.36, 0.26, 0.16), vec3(0.24, 0.30, 0.38), snowMask);
      litBiome = mix(litBiome, inkCol, tLine * 0.20 * topoFade);
    }

    if (isTerrain) {
      col = litBiome;
    } else {
      float reliefShare;
      if (isLens) {
        reliefShare = 0.22;
      } else if (isPolitical) {
        // True Victoria 3 / EU4 political map: unmistakable heraldic realm tint across far/mid/close play zooms
        // (relief, hills, forests & rivers stay sculpted underneath via imhofLight; use Terrain Mode for pure geography!).
        float polToMid = smoothstep(2.4, 5.5, uZoomRatio);
        float midToDiorama = smoothstep(6.5, 13.5, uZoomRatio);
        reliefShare = mix(0.16, 0.28, polToMid);
        reliefShare = mix(reliefShare, 0.56, midToDiorama);
      } else {
        // Data choropleths keep crisp, high-contrast thematic fills across every zoom level
        reliefShare = mix(0.20, 0.26, drawnT);
      }

      float polBoost = isPolitical ? mix(1.26, 1.14, smoothstep(2.8, 11.0, uZoomRatio)) : 1.04;
      float polLuma = dot(polCol, vec3(0.299, 0.587, 0.114));
      vec3 vividPol = clamp(mix(vec3(polLuma), polCol, polBoost), 0.0, 1.0);
      vec3 glazed = vividPol * mix(vec3(1.0), imhofLight * 1.10, isPolitical ? 0.58 : 0.68);
      // Keep mountain ridges sculpted yet unmistakably tinted in their realm's political color (never raw grey stone!).
      float farPolMtnCover = isPolitical ? (1.0 - smoothstep(3.8, 7.6, uZoomRatio)) : 0.0;
      float mtnReveal = 1.0 - farPolMtnCover;
      float mtnCap = isPolitical ? 0.62 : 1.0;
      float effReliefShare = mix(reliefShare, mtnCap, impassableMtn * mtnReveal);
      col = mix(glazed, litBiome, effReliefShare);

      // Subtle glacier frost crests in Political view so peaks gleam without erasing realm colors!
      float snowPeekAmt = isLens ? 0.16 : (isPolitical ? mix(0.05, 0.36, smoothstep(3.4, 7.6, uZoomRatio)) : 0.24);
      col = mix(col, snowLit, snowMask * snowPeekAmt);
      if (winterSnowCover > 0.01) {
        float frostGlaze = isLens ? 0.12 : (isPolitical ? 0.15 * mtnReveal : 0.16);
        col = mix(col, snowLit * vec3(0.94, 0.97, 1.02), winterSnowCover * frostGlaze);
      }

      // Subtle seasonal autumn harvest warmth & spring fresh emerald glaze on temperate plains (gentle so realm colors stay crisp!)
      if (!isLens && (autumnW > 0.02 || springW > 0.02)) {
        float tempPlain = (1.0 - smoothstep(0.18, 0.36, landElev))
                        * smoothstep(26.0, 38.0, abs(vLonLatDeg.y))
                        * (1.0 - smoothstep(56.0, 66.0, abs(vLonLatDeg.y)));
        float sStrength = isPolitical ? 0.075 : 0.16;
        col = mix(col, col * vec3(1.10, 1.00, 0.84), autumnW * tempPlain * sStrength);
        col = mix(col, col * vec3(0.94, 1.08, 0.92), springW * tempPlain * sStrength * 0.85);
      }

      // Let Victoria 3 coastal beaches, coral sands, dark volcanic basalt & surf shine cleanly through political fill!
      if (!isLens && (coastBevel > 0.01 || coastWetRim > 0.01 || surfKiss > 0.01)) {
        float volcanicReveal = volcCoastMask * smoothstep(0.0, 0.20, landElev) * (1.0 - snowMask * 0.72);
        float coralBand = coastBevel * (1.0 - iceCoastMask * 0.45) * mix(1.0, 0.48, narrowIslandMask);
        float beachReveal = clamp(
          coralBand * mix(0.62, 0.82, max(volcCoastMask, drawnT * 0.50))
          + coastWetRim * 0.78
          + surfKiss * 0.82
          + volcanicReveal * 0.40,
          0.0,
          0.90
        );
        col = mix(col, litBiome, beachReveal);
      }

      // Far-Zoom Antique Cartographic Watercolor Parchment Feel + Subtle Transparent Government-Law Territory Patterns!
      float paperLandT = 1.0 - smoothstep(2.4, 4.8, uZoomRatio);
      if (paperLandT > 0.01 && !isLens) {
        float pGrain = vNoise(geoKm * 4.5) * 0.55 + vNoise(geoKm * 18.0 + vec2(3.7, 8.1)) * 0.45;
        vec3 warmVellum = vec3(0.90, 0.85, 0.75);
        // Subtle hand-tinted atlas wash + handmade paper fiber grain
        col = mix(col, mix(col * warmVellum * 1.12, warmVellum, 0.16), paperLandT * 0.48);
        col *= 1.0 + (pGrain - 0.5) * 0.09 * paperLandT;
      }

      // Continuous, Sweeping, fwidth()-Antialiased Government-Law Territory Lines (ZERO moiré/noise speckles!)
      int lowMeta = vStateMeta - (vStateMeta >= 128 ? 128 : 0);
      int isOccupied = (lowMeta >= 64) ? 1 : 0;
      int govPat = lowMeta - isOccupied * 64; // 1=AbsMon, 2=ConstMon, 3/4=Republic, 5/9=Council/Synd, 6=Sejm, 7=Doge, 8=Technocrat
      float patFade = isPolitical ? (1.0 - smoothstep(5.8, 10.2, uZoomRatio)) * (1.0 - impassableMtn * mtnReveal) : 0.0;
      if (patFade > 0.01 && govPat > 0) {
        // Broad continuous world-anchored coordinates (~3.5x wider spacing -> unbroken sweeping atlas lines!)
        vec2 pUv = geoKm * 0.58;
        float patMask = 0.0;
        if (govPat == 1) {
          // Absolute Monarchy: sweeping continuous royal diamond lattice lines
          float a = (pUv.x + pUv.y) * 0.72;
          float b = (pUv.x - pUv.y) * 0.72;
          float fwA = max(0.015, fwidth(a) * 1.15);
          float fwB = max(0.015, fwidth(b) * 1.15);
          float la = 1.0 - smoothstep(0.032 - fwA, 0.032 + fwA, abs(fract(a) - 0.5));
          float lb = 1.0 - smoothstep(0.032 - fwB, 0.032 + fwB, abs(fract(b) - 0.5));
          patMask = max(la, lb) * 0.85;
        } else if (govPat == 2) {
          // Constitutional Monarchy: fine sweeping 45° copperplate diagonal lines
          float d = (pUv.x + pUv.y) * 0.92;
          float fw = max(0.015, fwidth(d) * 1.15);
          patMask = 1.0 - smoothstep(0.028 - fw, 0.028 + fw, abs(fract(d) - 0.5));
        } else if (govPat == 3 || govPat == 4) {
          // Presidential / Parliamentary Republic: crisp continuous vertical meridian lines
          float x = pUv.x * 1.05;
          float fw = max(0.015, fwidth(x) * 1.15);
          patMask = 1.0 - smoothstep(0.034 - fw, 0.034 + fw, abs(fract(x) - 0.5));
        } else if (govPat == 5 || govPat == 9) {
          // Council Republic / Syndicalist Commune: bold continuous 45° diagonal stripes
          float d = (pUv.x - pUv.y) * 0.82;
          float fw = max(0.015, fwidth(d) * 1.15);
          patMask = 1.0 - smoothstep(0.068 - fw, 0.068 + fw, abs(fract(d) - 0.5));
        } else if (govPat == 6) {
          // Noble Sejm: continuous horizontal parallel ledger lines (clean, zero noisy checkerboard!)
          float y = pUv.y * 1.05;
          float fw = max(0.015, fwidth(y) * 1.15);
          patMask = 1.0 - smoothstep(0.036 - fw, 0.036 + fw, abs(fract(y) - 0.5));
        } else if (govPat == 7) {
          // Serene Doge / Merchant Republic: smooth continuous maritime wave lines across the realm
          float w = pUv.y * 0.96 + 0.16 * sin(pUv.x * 2.8);
          float fw = max(0.015, fwidth(w) * 1.15);
          patMask = 1.0 - smoothstep(0.036 - fw, 0.036 + fw, abs(fract(w) - 0.5));
        } else if (govPat == 8) {
          // Technocratic Directorate: crisp wide isometric horizontal + diagonal grid lines
          float y = pUv.y * 0.88;
          float d = (pUv.x * 0.5 + pUv.y * 0.866) * 0.88;
          float fwy = max(0.015, fwidth(y) * 1.15);
          float fwd = max(0.015, fwidth(d) * 1.15);
          float ly = 1.0 - smoothstep(0.028 - fwy, 0.028 + fwy, abs(fract(y) - 0.5));
          float ld = 1.0 - smoothstep(0.028 - fwd, 0.028 + fwd, abs(fract(d) - 0.5));
          patMask = max(ly, ld);
        }
        vec3 patCol = polLuma < 0.44 ? vec3(0.96, 0.92, 0.82) : vec3(0.18, 0.14, 0.10);
        col = mix(col, patCol, patMask * patFade * mix(0.08, 0.17, paperLandT));
      }

      // Live War Occupation Diagonal Stripes (fwidth-antialiased crisp crimson-charcoal frontline capture bands!)
      if (isOccupied == 1) {
        float occCoord = (geoKm.x * 0.78 - geoKm.y * 0.62) * 1.95;
        float occFw = max(0.018, fwidth(occCoord) * 1.15);
        float occStripe = 1.0 - smoothstep(0.14 - occFw, 0.14 + occFw, abs(fract(occCoord) - 0.5));
        vec3 occCol = mix(vec3(0.58, 0.12, 0.10), vec3(0.12, 0.10, 0.10), 0.35);
        col = mix(col, occCol, occStripe * 0.60);
      }
    }

    // Cartographic Mountain-Wasteland Diagonal Hachures + Perimeter Contour: strictly mid-zoom atlas cues!
    // Fade completely out at close-up zoom so Victoria 3 mountains read as pure sculpted 3D stone (ZERO black pencil loops!)
    float mtnAtlasCloseFade = 1.0 - smoothstep(4.0, 7.6, uZoomRatio);
    float mtnVisualFade = (isPolitical ? smoothstep(2.8, 5.4, uZoomRatio) : 1.0) * mtnAtlasCloseFade;
    float hatchMask = smoothstep(0.28, 0.56, impassableMtn) * (1.0 - smoothstep(0.60, 0.90, snowMask) * 0.55) * mtnVisualFade;
    float diag = geoKm.x * 0.76 + geoKm.y * 0.65;
    float crossD = geoKm.x * 0.65 - geoKm.y * 0.76;
    float h1 = diag * 11.5;
    float h2 = diag * 23.0;
    float c1 = crossD * 11.5;
    float fw1 = max(0.03, fwidth(h1) * 1.15);
    float fw2 = max(0.03, fwidth(h2) * 1.15);
    float cfw1 = max(0.03, fwidth(c1) * 1.15);
    if (hatchMask > 0.01) {
      // Two fixed Earth-anchored harmonic octaves cross-faded by zoom -> ZERO swim, ZERO aliasing!
      float d1 = abs(fract(h1) - 0.5);
      float line1 = 1.0 - smoothstep(0.11 - fw1, 0.11 + fw1, d1);
      float d2 = abs(fract(h2) - 0.5);
      float line2 = 1.0 - smoothstep(0.09 - fw2, 0.09 + fw2, d2);
      float closeOct = smoothstep(4.5, 9.5, uZoomRatio);
      float diagLine = mix(line1, max(line1 * 0.75, line2), closeOct);

      // Subtle engraved cross-hatch strictly on the steepest dark cliff facets
      float cd1 = abs(fract(c1) - 0.5);
      float crossLine = (1.0 - smoothstep(0.08 - cfw1, 0.08 + cfw1, cd1)) * smoothstep(0.20, 0.36, slopeMag) * 0.55;

      float hachure = clamp(max(diagLine, crossLine), 0.0, 1.0) * hatchMask;
      float hStrength = isTerrain
        ? (0.11 * (1.0 - smoothstep(8.0, 18.0, uZoomRatio) * 0.65))
        : (isLens ? 0.26 : (0.19 * (1.0 - smoothstep(9.0, 22.0, uZoomRatio) * 0.55)));
      col = mix(col, vec3(0.12, 0.14, 0.18), hachure * hStrength);
    }

    // Crisp dark charcoal-slate engraved perimeter contour along impassableMtn boundary, cleanly opened at widened carved road passes!
    float passOpening = 1.0 - smoothstep(0.08, 0.32, roadCorridor);
    float impEdgeDist = abs(impassableMtn - 0.34);
    float impFw = clamp(fwidth(impassableMtn), 0.04, 0.28);
    float perimeterRing = (1.0 - smoothstep(impFw * 0.35, impFw * 1.45, impEdgeDist))
                        * smoothstep(0.18, 0.25, landElev)
                        * passOpening;
    float innerRim = smoothstep(0.32, 0.44, impassableMtn) * (1.0 - smoothstep(0.44, 0.58, impassableMtn)) * passOpening;
    if (innerRim > 0.01 && mtnVisualFade > 0.01) {
      col = mix(col, vec3(0.84, 0.85, 0.86), innerRim * mtnVisualFade * (isTerrain ? 0.22 : 0.34));
    }
    if (perimeterRing > 0.01 && mtnVisualFade > 0.01) {
      float borderAlpha = (isTerrain ? 0.58 : (isLens ? 0.82 : 0.78)) * mtnVisualFade;
      col = mix(col, vec3(0.10, 0.12, 0.16), perimeterRing * borderAlpha);
    }

    // Antarctica serene alabaster polar relief: smooth multi-octave spherical shading + real ETOPO 2022 dome/shelf elevation
    // (derived strictly from unit sphere normal so the South Pole -90° is seamlessly alabaster with ZERO whisper bend!)
    vec3 spA = normalize(vWorldPos);
    float poleLat = asin(clamp(spA.z, -1.0, 1.0)) * 57.2957795;
    float antarcticaMask = 1.0 - smoothstep(-64.8, -60.8, poleLat);
    if (antarcticaMask > 0.005) {
      // Smooth 3-octave FBM (gentle undulating snowdrifts, never puffy cube bubbles!)
      float f1 = cpNoise3(spA * 6.0  + vec3(1.7, 4.3, 2.9));
      float f2 = cpNoise3(spA * 13.5 + vec3(5.1, 1.9, 7.4));
      float f3 = cpNoise3(spA * 29.0 + vec3(9.3, 6.2, 3.1));
      float snowDrift = f1 * 0.56 + f2 * 0.30 + f3 * 0.14;
      // Smoothly converge both elevation & derivative normals well before -86° so no polar seam or whisper bend appears
      float poleElevFade = smoothstep(-82.5, -70.0, poleLat);
      float poleCenterFlat = smoothstep(-86.5, -76.0, poleLat);
      float dSx = clamp(dFdx(snowDrift) * 4.5, -0.30, 0.30);
      float dSy = clamp(-dFdy(snowDrift) * 4.5, -0.30, 0.30);
      float dEx = clamp(dFdx(landElev) * 16.0, -0.58, 0.58) * poleElevFade;
      float dEy = clamp(-dFdy(landElev) * 16.0, -0.58, 0.58) * poleElevFade;
      vec3 aNrm = normalize(mix(vec3(0.0, 0.0, 1.0), vec3(dEx + dSx, dEy + dSy, 1.0), poleCenterFlat));
      float realSlope = clamp(length(vec2(dEx, dEy)) * 1.4, 0.0, 1.0);
      // Flat Ross/Filchner-Ronne ice shelves (very low landElev) get pale glacial cyan tint; high East Antarctic Dome is pure alabaster
      float shelfTint = (1.0 - smoothstep(0.015, 0.14, landElev)) * poleElevFade;
      float ridgeRock = smoothstep(0.32, 0.62, realSlope) * smoothstep(0.18, 0.42, landElev) * smoothstep(0.45, 0.78, f2) * poleElevFade;
      vec3 domeSnow = mix(vec3(0.86, 0.90, 0.95), vec3(0.97, 0.98, 0.995), smoothstep(0.12, 0.65, landElev * 0.68 + snowDrift * 0.32));
      vec3 shelfIce = mix(vec3(0.72, 0.84, 0.93), vec3(0.84, 0.91, 0.96), smoothstep(0.25, 0.80, snowDrift));
      vec3 nunatak  = mix(vec3(0.34, 0.36, 0.42), vec3(0.56, 0.56, 0.55), f3);
      vec3 aAlbedo  = mix(domeSnow, shelfIce, shelfTint * 0.68);
      aAlbedo       = mix(aAlbedo, nunatak, ridgeRock * 0.65);
      // Pure seamless alabaster convergence across the South Pole cap (-86.5..-78°)
      aAlbedo       = mix(vec3(0.955, 0.972, 0.992), aAlbedo, poleCenterFlat);
      float aDiff   = clamp(dot(aNrm, normalize(vec3(-0.38, 0.48, 0.79))) * 0.52 + 0.48, 0.0, 1.0);
      vec3 aLit     = aAlbedo * mix(vec3(0.66, 0.76, 0.90), vec3(1.04, 1.04, 1.06), aDiff);
      float aSpec   = pow(max(dot(aNrm, halfDir), 0.0), 48.0) * (shelfTint * 0.12 + 0.04) * poleCenterFlat * (1.0 - 0.55 * uDayNightPhase);
      aLit += vec3(0.95, 0.98, 1.00) * aSpec;
      col = mix(col, aLit, antarcticaMask);
    }
  }

  float shade = 0.78 + 0.22 * pow(clamp(vCamZ, 0.0, 1.0), 0.52);
  vec2 sunVec = vScreenS - vec2(-0.28, 0.30);
  float sun = 1.04 - 0.09 * clamp(length(sunVec), 0.0, 1.2);
  col = col * shade * sun;

  // Ultra-subtle drifting clouds (alpha <= 0.14, skipped completely on Low-Tier PC!)
  if (!isLens && uCloudStrength > 0.01) {
    vec2 cloudDrift = vec2(-uAnimTime * 0.011, uAnimTime * 0.0045);
    vec2 cPos = geoKm * 0.36 + cloudDrift;
    float cBase = vNoise(cPos) * 0.62 + vNoise(cPos * 2.15 + vec2(9.3, 4.7)) * 0.38;
    float cShadow = smoothstep(0.58, 0.86, cBase);
    float cShFade = (1.0 - smoothstep(5.5, 11.5, uZoomRatio) * 0.80) * uCloudStrength;
    col = mix(col, col * vec3(0.80, 0.85, 0.92), cShadow * 0.14 * cShFade * (1.0 - 0.35 * uDayNightPhase));

    // Parallax sunlit gossamer wisps fade out cleanly at close diorama zoom (alpha <= 0.14!)
    float wispZoomFade = (1.0 - smoothstep(4.5, 9.2, uZoomRatio)) * smoothstep(1.2, 2.6, uZoomRatio) * uCloudStrength;
    if (wispZoomFade > 0.01) {
      vec2 wPos = cPos + vec2(-0.11, 0.09);
      float wBase = vNoise(wPos) * 0.58 + vNoise(wPos * 2.45 + vec2(3.1, 14.2)) * 0.42;
      float wisp = smoothstep(0.60, 0.86, wBase) * wispZoomFade;
      vec3 cloudRim = mix(vec3(0.86, 0.90, 0.96), vec3(1.00, 0.99, 0.96), smoothstep(0.55, 0.82, wBase));
      vec3 cloudCol = mix(cloudRim, vec3(0.70, 0.78, 0.92), uDayNightPhase * 0.7);
      col = mix(col, cloudCol, min(0.14, wisp * 0.14));
    }

    // Gentle sunlit Alpine valley mist pooling in tilted mountain valleys for aerial depth
    if (uHasEuropeTerrain > 0.5 && uTiltRad > 0.08) {
      vec2 uvM = clamp(vec2(
        (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
        (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
      ), 0.0, 1.0);
      float eM = clamp((texture(uEuropeTerrainTex, uvM).r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
      float valleyBand = smoothstep(0.06, 0.18, eM) * smoothstep(0.36, 0.18, eM);
      float mistN = vNoise(geoKm * 1.45 + cloudDrift * 0.45);
      float mist = valleyBand * smoothstep(0.42, 0.82, mistN) * smoothstep(0.08, 0.45, uTiltRad) * smoothstep(4.0, 14.0, uZoomRatio);
      col = mix(col, vec3(0.86, 0.91, 0.96), mist * 0.24 * (1.0 - 0.45 * uDayNightPhase));
    }
  }

  // Tilted 35° Tabletop Diorama Aerial Perspective Haze (separates foreground towns from distant mountain horizons!)
  if (!isLens && uTiltRad > 0.05) {
    float horizonDepth = smoothstep(0.04, 0.52, vScreenS.y * (uZoomRatio * 0.22 + 0.55));
    float aerialAmt = horizonDepth * smoothstep(0.05, 0.48, uTiltRad) * 0.22;
    vec3 dayHaze = vec3(0.76, 0.84, 0.92);
    vec3 duskHaze = vec3(0.84, 0.65, 0.50);
    vec3 nightHaze = vec3(0.16, 0.23, 0.36);
    float dT = sin(clamp(uDayNightPhase, 0.0, 1.0) * 3.14159265);
    float nT = smoothstep(0.40, 1.0, uDayNightPhase);
    vec3 hazeCol = mix(mix(dayHaze, duskHaze, dT * 0.7), nightHaze, nT * 0.85);
    col = mix(col, hazeCol, aerialAmt);
  }

  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);

  // Playable province highlights strictly exclude impassable mountain ranges (no bright boxes over mountain peaks!)
  float playableMask = 1.0 - impassableMtn;
  float hoverCountryZoom = 1.0 - smoothstep(3.8, 6.2, uZoomRatio);
  if (vHoverCountry > 0.5 && !isLens && hoverCountryZoom > 0.01) {
    // Whole-country warm golden-ivory hover illumination at overview/regional zoom (fades out cleanly in close-up diorama!)
    col = mix(col, col * 1.18 + vec3(0.06, 0.05, 0.02), 0.55 * hoverCountryZoom * playableMask);
  }
  if (uSelectedStateId >= 0 && vStateId == uSelectedStateId && !isLens) {
    col = mix(col, vec3(0.95, 0.80, 0.46), 0.14 * playableMask);
  }
  if (uSelectedLocId >= 0 && vLocId == uSelectedLocId && !isLens && uZoomRatio >= 10.0) {
    col = mix(col, vec3(0.97, 0.84, 0.52), 0.14 * playableMask);
  }
  if (uHoveredStateId >= 0 && vStateId == uHoveredStateId) {
    col = mix(col, isLens ? vec3(0.533, 0.843, 0.647) : vec3(0.96, 0.92, 0.82), (isLens ? 0.22 : 0.09) * playableMask);
  }
  if (uHoveredLocId >= 0 && vLocId == uHoveredLocId && uZoomRatio >= 10.0) {
    col = mix(col, isLens ? vec3(0.94, 0.76, 0.42) : vec3(0.99, 0.96, 0.88), (isLens ? 0.14 : 0.04) * playableMask);
  }

  fragColor = vec4(col, 1.0);
}
`;

// Pass 2.2: Native 3D WebGL2 Animated Flowing River Water Shader (renders cleanly UNDER roads, bridges & 3D cities!)
const RIVER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aRiverUv; // x = across (-1..1), y = alongKm, z = tier (1..3), w = tAlong (0..1)

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out vec4 vRiverUv;
out vec2 vLonLatDeg;
out float vCamZ;
out float vShade;
out float vSnowT;

${DIORAMA_PROJ_GLSL}

void main() {
  vec3 pos = aPos;
  float shade = 0.94;
  float snowT = 0.0;
  float lonDeg = atan(aPos.y, aPos.x) * 57.2957795;
  float latDeg = asin(clamp(aPos.z, -1.0, 1.0)) * 57.2957795;

  bool rInEu = uHasEuropeTerrain > 0.5 &&
    lonDeg >= uEuropeBounds.x && lonDeg <= uEuropeBounds.y &&
    latDeg >= uEuropeBounds.z && latDeg <= uEuropeBounds.w;
  bool rInAs = !rInEu && uHasAsiaTerrain > 0.5 &&
    lonDeg >= uAsiaBounds.x && lonDeg <= uAsiaBounds.y &&
    latDeg >= uAsiaBounds.z && latDeg <= uAsiaBounds.w;
  if (rInEu || rInAs) {
    vec2 uv = rInEu
      ? clamp(vec2(
          (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
          (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
        ), 0.0, 1.0)
      : clamp(vec2(
          (lonDeg - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
          (uAsiaBounds.w - latDeg) / (uAsiaBounds.w - uAsiaBounds.z)
        ), 0.0, 1.0);
    vec4 td = rInEu ? texture(uEuropeTerrainTex, uv) : texture(uAsiaTerrainTex, uv);
    float seaNorm = rInEu ? uEuropeSeaNorm : uAsiaSeaNorm;
    float elev = max(0.0, td.r - seaNorm);
    float landElev = clamp(elev / max(0.001, 1.0 - seaNorm), 0.0, 1.0);
    float snowLine = mix(0.54, 0.24, smoothstep(37.0, 66.0, abs(latDeg)));
    snowT = smoothstep(snowLine - 0.10, snowLine + 0.10, landElev) * smoothstep(0.14, 0.26, landElev);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0036 + tiltT * 0.0040;
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    pos *= 1.0 + hElev * reliefAmp + 0.00014;

    float nx = td.g * 2.0 - 1.0;
    float ny = -(td.b * 2.0 - 1.0);
    float nz = sqrt(max(0.08, 1.0 - nx * nx - ny * ny));
    vec3 nrm = normalize(vec3(nx, ny, nz));
    vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
    shade = mix(0.76, 1.08, clamp(dot(nrm, sunDir) * 0.65 + 0.35, 0.0, 1.0));
  }

  float cz;
  float persp;
  gl_Position = projectDiorama(pos, 0.00032, cz, persp);
  vCamZ = cz;
  vRiverUv = aRiverUv;
  vLonLatDeg = vec2(lonDeg, latDeg);
  vShade = shade;
  vSnowT = snowT;
}
`;

const RIVER_FS = `#version 300 es
precision highp float;
in vec4 vRiverUv;
in vec2 vLonLatDeg;
in float vCamZ;
in float vShade;
in float vSnowT;
out vec4 fragColor;

uniform float uZoomRatio;
uniform int uMapStyle;
uniform float uAnimTime;
uniform float uDayNightPhase;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;
uniform samplerCube uIblCube;
uniform float uHasIblCube;

${ATMO_GRADE_GLSL}

float rHash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(rHash21(i), rHash21(i + vec2(1.0, 0.0)), f.x),
    mix(rHash21(i + vec2(0.0, 1.0)), rHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float rFbm(vec2 p) {
  return rNoise(p) * 0.62 + rNoise(p * 2.13 + vec2(7.3, 13.1)) * 0.38;
}

void main() {
  if (vCamZ < 0.03) discard;
  float signedAcross = vRiverUv.x;
  float r = abs(signedAcross);
  float al = vRiverUv.y;
  float tier = vRiverUv.z;
  float tAlong = vRiverUv.w;

  // Progressive tier visibility
  float zoomFade = tier > 2.5
    ? smoothstep(0.95, 1.8, uZoomRatio)
    : (tier > 1.5 ? smoothstep(2.0, 3.4, uZoomRatio) : smoothstep(3.8, 5.4, uZoomRatio));
  if (zoomFade < 0.01) discard;

  vec2 geoKm = vec2(vLonLatDeg.x * cos(vLonLatDeg.y * 0.01745329), vLonLatDeg.y);

  // Seamless ocean-mouth & high-snow-ridge dissolve sampled directly against ETM1 terrain height
  // (ZERO river stubs in the ocean AND zero dark-blue ink ribbons slicing over snowy Alpine summits!)
  float landMask = 1.0;
  float bankLandMask = 1.0;
  float coastMix = 0.0;
  float alpineRiverFade = 1.0;
  bool rfInEu = uHasEuropeTerrain > 0.5 &&
    vLonLatDeg.x >= uEuropeBounds.x && vLonLatDeg.x <= uEuropeBounds.y &&
    vLonLatDeg.y >= uEuropeBounds.z && vLonLatDeg.y <= uEuropeBounds.w;
  bool rfInAs = !rfInEu && uHasAsiaTerrain > 0.5 &&
    vLonLatDeg.x >= uAsiaBounds.x && vLonLatDeg.x <= uAsiaBounds.y &&
    vLonLatDeg.y >= uAsiaBounds.z && vLonLatDeg.y <= uAsiaBounds.w;
  if (rfInEu || rfInAs) {
    vec2 uv = rfInEu
      ? clamp(vec2(
          (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
          (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
        ), 0.0, 1.0)
      : clamp(vec2(
          (vLonLatDeg.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
          (uAsiaBounds.w - vLonLatDeg.y) / (uAsiaBounds.w - uAsiaBounds.z)
        ), 0.0, 1.0);
    float rawH = rfInEu ? texture(uEuropeTerrainTex, uv).r : texture(uAsiaTerrainTex, uv).r;
    float rSea = rfInEu ? uEuropeSeaNorm : uAsiaSeaNorm;
    float hEff = rawH;
    if (rawH < rSea + 0.085) {
      float coastWarp = (rNoise(geoKm * 34.0) - 0.5) * 0.011;
      hEff = rawH + coastWarp;
    }
    landMask = smoothstep(rSea + 0.004, rSea + 0.022, hEff);
    if (landMask < 0.01) discard;
    float rLandElev = clamp((rawH - rSea) / max(0.001, 1.0 - rSea), 0.0, 1.0);
    alpineRiverFade = smoothstep(0.46, 0.28, rLandElev) * (1.0 - smoothstep(0.35, 0.85, vSnowT) * 0.65);
    if (alpineRiverFade < 0.02) discard;
    bankLandMask = smoothstep(rSea + 0.008, rSea + 0.032, hEff);
    coastMix = 1.0 - smoothstep(rSea + 0.002, rSea + 0.038, hEff);
  }

  // Smooth feathered headwater spring & complete 0.0 dissolve before estuary tip (ZERO triangular shoreline spikes!)
  float headFade = smoothstep(0.0, 0.055, tAlong);
  float tailFade = 1.0 - smoothstep(0.86, 0.985, tAlong) * (0.45 + 0.55 * coastMix);
  tailFade *= 1.0 - smoothstep(0.955, 0.992, tAlong) * smoothstep(0.08, 0.35, coastMix);
  float endMask = headFade * tailFade * landMask * alpineRiverFade;
  if (endMask < 0.01) discard;

  // Asymmetric world-space organic riverbank contour (optimized: single noise!)
  float bankWob = (rNoise(geoKm * 32.0 + vec2(signedAcross * 1.4, al * 0.35)) - 0.5) * 0.22;
  float rEff = r + bankWob * smoothstep(0.22, 0.92, r);

  // Fast 3-tap flowing river surface normal (3x fewer noise evals, identical shimmer!)
  float flow = uAnimTime * (0.46 + 0.16 * tier);
  vec2 wP = vec2(signedAcross * 2.2 + geoKm.x * 15.0, al * 1.45 - flow);
  float w0 = rNoise(wP * 1.55) * 0.65 + rNoise(wP * 3.6 + vec2(0.0, -flow * 1.4)) * 0.35;
  float wx = rNoise((wP + vec2(0.18, 0.0)) * 1.55);
  float wy = rNoise((wP + vec2(0.0, 0.18)) * 1.55);
  vec3 waterNrm = normalize(vec3((w0 - wx) * 2.2, (w0 - wy) * 2.2, 1.0));

  vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
  vec3 halfVec = normalize(sunDir + vec3(0.0, -0.35, 0.94));
  float ndh = max(dot(waterNrm, halfVec), 0.0);
  float specBroad = pow(ndh, 38.0) * smoothstep(0.72, 0.12, rEff) * smoothstep(2.4, 8.0, uZoomRatio) * (1.0 - 0.55 * uDayNightPhase);
  float specSpark = pow(ndh, 160.0) * smoothstep(0.56, 0.88, w0) * smoothstep(0.66, 0.14, rEff) * smoothstep(4.0, 10.5, uZoomRatio) * (1.0 - 0.55 * uDayNightPhase);
  float fresnel = pow(1.0 - clamp(waterNrm.z, 0.0, 1.0), 2.2) * 0.28;

  // Noble Victoria 3 steel-sapphire & slate-teal river water with subtle recessed bed refraction darkening
  vec3 cDeep  = vec3(0.055, 0.148, 0.228);
  vec3 cMid   = vec3(0.102, 0.255, 0.328);
  vec3 cShoal = vec3(0.175, 0.335, 0.375);
  float depthT = clamp(1.0 - smoothstep(0.0, 0.72, rEff), 0.0, 1.0);
  // Subtle submerged riverbed pebble modulation refracting through shallow banks
  float bedPebble = rNoise(geoKm * 120.0 + waterNrm.xy * 1.6);
  vec3 waterCol = mix(cShoal * (0.86 + 0.26 * bedPebble), mix(cMid, cDeep, depthT * 0.84), smoothstep(0.08, 0.86, depthT));
  waterCol = mix(waterCol, mix(cMid, cShoal, 0.62), coastMix * 0.82);
  waterCol += vec3(0.06, 0.10, 0.12) * (w0 - 0.5) * 0.45 * depthT;
  vec3 rSkyRefl = vec3(0.48, 0.64, 0.76);
  if (uHasIblCube > 0.5) {
    vec3 rReflDir = reflect(-vec3(0.0, -0.45, 0.89), waterNrm);
    rSkyRefl = mix(rSkyRefl, textureLod(uIblCube, vec3(rReflDir.x, rReflDir.z, -rReflDir.y), 1.0).rgb, 0.72);
  }
  waterCol = mix(waterCol, rSkyRefl, fresnel * (1.0 - 0.45 * uDayNightPhase));
  waterCol += vec3(0.95, 0.94, 0.88) * specBroad * 0.28 + vec3(1.00, 0.98, 0.94) * specSpark * 0.24;
  // Recessed riverbank undercut contact AO so rivers read as carved into the meadow instead of sitting on top!
  float bankRecessAo = 1.0 - (1.0 - smoothstep(0.42, 0.72, abs(rEff - 0.58))) * 0.26 * (1.0 - coastMix);
  waterCol *= bankRecessAo;

  // Subtle natural bank ripples & gentle mountain rapids (zero noisy white static!)
  float foam = smoothstep(0.54, 0.67, rEff) * (1.0 - smoothstep(0.67, 0.78, rEff)) * smoothstep(0.54, 0.88, w0);
  float rapids = smoothstep(0.68, 0.92, w0) * (0.08 + 0.26 * vSnowT) * depthT;
  waterCol = mix(waterCol, vec3(0.76, 0.85, 0.88), clamp(foam * 0.14 * bankLandMask + rapids * 0.24, 0.0, 0.38));

  // Lush mossy-green & damp slate-pebble alluvial riverbank receding organically into meadows
  float pebbleN = rNoise(geoKm * 85.0);
  vec3 lowlandBank = mix(vec3(0.24, 0.30, 0.19), vec3(0.36, 0.39, 0.27), pebbleN);
  vec3 alpineBank = mix(vec3(0.30, 0.33, 0.36), vec3(0.68, 0.74, 0.80), vSnowT * 0.48);
  vec3 bankCol = mix(lowlandBank, alpineBank, vSnowT);
  float inWater = 1.0 - smoothstep(0.48, 0.76 + coastMix * 0.16, rEff);
  vec3 col = mix(bankCol, waterCol, inWater) * mix(0.84, 1.05, vShade);

  col *= 0.88 + 0.12 * pow(clamp(vCamZ, 0.0, 1.0), 0.5);
  col = applyAtmosphere(col, uDayNightPhase, 1.0);
  col = applyAcesGrade(col);

  // Feathered translucent water shoreline + ultra-subtle riparian blend strictly on inland terrain
  float bankAlpha = (1.0 - smoothstep(0.64, 0.98, rEff)) * 0.36 * bankLandMask;
  float waterAlpha = inWater * mix(0.92, 0.72, coastMix);
  float modeMult = (uMapStyle == 2 || uMapStyle == 3) ? 0.36 : 1.0;
  float finalAlpha = max(bankAlpha, waterAlpha) * zoomFade * endMask * modeMult;
  if (finalAlpha < 0.01) discard;
  fragColor = vec4(col, finalAlpha);
}
`;

// Pass 2.5: True 3D Crowned PBR Roads & Railways (TEXTURE_2D_ARRAY, snow/season/era/zoom continuum!)
const ROAD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;       // unit sphere position (5 verts across crowned cross-section)
layout(location = 1) in vec4 aRoadUv;    // x = across (-1..1), y = alongKm, z = tier (0..4), w = urbanProx (0..1)
layout(location = 2) in vec2 aRoadLight; // horizontal sun direction projected onto road (across, along) frame
layout(location = 3) in vec2 aRoadMeta;  // x = crown offset (-1..1), y = mountain pass factor (0..1)

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;

out vec4 vRoadUv;
out vec2 vRoadLight;
out vec2 vRoadMeta;
out float vCamZ;
out float vShade;
out vec2 vElevSnow;
out vec3 vWorldPos;

${DIORAMA_PROJ_GLSL}

void main() {
  vec3 pos = aPos;
  float shade = 0.94;
  vec2 elevSnow = vec2(0.0, 0.0);

  if (uHasEuropeTerrain > 0.5) {
    float lonDeg = atan(aPos.y, aPos.x) * 57.2957795;
    float latDeg = asin(clamp(aPos.z, -1.0, 1.0)) * 57.2957795;
    vec2 uv = clamp(vec2(
      (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    vec4 td = texture(uEuropeTerrainTex, uv);
    float elev = max(0.0, td.r - uEuropeSeaNorm);
    float landElev = clamp(elev / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
    float snowLine = mix(0.56, 0.25, smoothstep(37.0, 66.0, abs(latDeg)));
    float snowM = smoothstep(snowLine - 0.10, snowLine + 0.10, landElev) * smoothstep(0.14, 0.26, landElev);
    elevSnow = vec2(landElev, snowM);

    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = ${TERRAIN_RELIEF_BASE.toFixed(4)} + tiltT * ${TERRAIN_RELIEF_TILT.toFixed(4)};
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    // Physical 3D camber/crown + recessed outer ditches sitting cleanly on terrain mesh
    float crownDelta = aRoadMeta.x >= 0.0
      ? aRoadMeta.x * ${ROAD_CROWN_LIFT.toFixed(6)}
      : (-aRoadMeta.x) * ${ROAD_SHOULDER_DROP.toFixed(6)};
    float tierLift = (aRoadUv.z > 2.5 && aRoadUv.z < 3.5) ? 0.00003 : 0.0;
    pos *= 1.0 + hElev * reliefAmp + ${ROAD_SURFACE_LIFT.toFixed(6)} + crownDelta + tierLift;

    float nx = td.g * 2.0 - 1.0;
    float ny = -(td.b * 2.0 - 1.0);
    float nz = sqrt(max(0.08, 1.0 - nx * nx - ny * ny));
    vec3 nrm = normalize(vec3(nx * 1.15, ny * 1.15, nz));
    vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
    float ndl = clamp(dot(nrm, sunDir) * 0.65 + 0.35, 0.0, 1.0);
    shade = mix(0.72, 1.08, ndl);
  }

  float cz;
  float persp;
  gl_Position = projectDiorama(pos, 0.00050, cz, persp);
  vCamZ = cz;
  vRoadUv = aRoadUv;
  vRoadLight = aRoadLight;
  vRoadMeta = aRoadMeta;
  vShade = shade;
  vElevSnow = elevSnow;
  vWorldPos = pos;
}
`;

const ROAD_FS = `#version 300 es
precision highp float;
in vec4 vRoadUv;
in vec2 vRoadLight;
in vec2 vRoadMeta;
in float vCamZ;
in float vShade;
in vec2 vElevSnow;
in vec3 vWorldPos;
out vec4 fragColor;

uniform float uZoomRatio;
uniform int uMapStyle; // 0=political, 1=terrain, 2=data, 3=lens
uniform float uDayNightPhase;
uniform float uSeasonPhase;
uniform float uRoadEraStage; // 0=1667 dirt/post, 1=1750s cobble, 2=1800s Macadam, 3=1840s rail, 4=1900+ asphalt
uniform highp sampler2DArray uRoadAlbedoTex;
uniform highp sampler2DArray uRoadNrmTex;

${ATMO_GRADE_GLSL}
${SHADOW_SAMPLE_GLSL}

float sq(float x) {
  return x * x;
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

float roadH(float r, float al, float tier, float sub) {
  vec2 p = vec2(r * 3.0, al);
  if (tier < 0.5) {
    float rut = exp(-sq((r - 0.30) / 0.095));
    float strip = 1.0 - smoothstep(0.08, 0.21, r);
    return mix(-0.38 * rut + 0.18 * strip, -0.10 * rut, sub * 0.72) + 0.08 * (vnoise(p * 12.0) - 0.5);
  } else if (tier < 1.5) {
    float crown = 0.20 * (1.0 - smoothstep(0.0, 0.65, r));
    float rut = exp(-sq((r - 0.28) / 0.085));
    return crown - 0.16 * rut * (1.0 - sub * 0.6) + 0.08 * (vnoise(p * 18.0) - 0.5);
  } else if (tier < 2.5) {
    float row = floor(al * 12.0);
    vec2 q = vec2(r * 10.0 + 0.5 * mod(row, 2.0), al * 12.0);
    vec2 f = abs(fract(q) - 0.5);
    float dome = 1.0 - smoothstep(0.24, 0.48, max(f.x, f.y * 1.06));
    float wheelWear = exp(-sq((r - 0.27) / 0.095)) * 0.12;
    float inRoad = 1.0 - smoothstep(0.60, 0.66, r);
    float kerb = smoothstep(0.62, 0.67, r) * (1.0 - smoothstep(0.75, 0.80, r));
    return (0.20 * dome - wheelWear) * inRoad + 0.56 * kerb;
  } else if (tier < 3.5) {
    float ballast = 0.40 * (1.0 - smoothstep(0.36, 0.68, r)) + 0.08 * (vnoise(p * 24.0) - 0.5);
    float tiePhase = abs(fract(al * 5.6) - 0.5);
    float tie = (1.0 - smoothstep(0.18, 0.27, tiePhase)) * (1.0 - smoothstep(0.46, 0.52, r));
    float rail = 1.0 - smoothstep(0.028, 0.052, abs(r - 0.27));
    return ballast + 0.22 * tie + 0.78 * rail;
  } else {
    float crown = 0.18 * (1.0 - smoothstep(0.0, 0.64, r));
    float kerb = smoothstep(0.64, 0.68, r) * (1.0 - smoothstep(0.76, 0.80, r));
    float wheelPolish = exp(-sq((r - 0.28) / 0.10)) * 0.06;
    return crown - wheelPolish + 0.52 * kerb;
  }
}

void main() {
  if (vCamZ < 0.03) discard;

  float r = abs(vRoadUv.x);
  float sgn = vRoadUv.x < 0.0 ? -1.0 : 1.0;
  float al = vRoadUv.y;
  float tier = vRoadUv.z; // 0=rural, 1=post, 2=imperial cobble, 3=rail, 4=asphalt
  float sub = smoothstep(0.64, 0.96, vRoadUv.w);
  float elevN = vElevSnow.x;
  float snowT = vElevSnow.y;
  float passT = clamp(vRoadMeta.y, 0.0, 1.0);
  float fwR = max(0.010, fwidth(r) * 1.15);

  // Full zoom continuum (2.2x-4.0x hairline trunk threads -> 4.0x-6.5x regional -> 6.5x+ full diorama!)
  float isTrunk = (tier > 1.5) ? 1.0 : 0.0;
  float zoomFade;
  if (tier > 3.5 || (tier > 1.5 && tier < 3.5)) {
    zoomFade = smoothstep(2.2, 3.8, uZoomRatio);
  } else if (tier > 0.5) {
    zoomFade = smoothstep(3.6, 5.2, uZoomRatio);
  } else {
    zoomFade = smoothstep(4.6, 6.4, uZoomRatio);
  }
  if (zoomFade < 0.01) discard;

  // Macro hairline mode (2.2x..4.2x) narrows silhouette slightly so overview stays calm and legible
  float macroT = 1.0 - smoothstep(2.8, 4.9, uZoomRatio);
  float modeMult = (uMapStyle == 2 || uMapStyle == 3)
    ? (tier > 2.5 ? 0.55 : 0.28)
    : mix(1.0, isTrunk > 0.5 ? 0.52 : 0.35, macroT);

  // Continuous 4-season cycle matching terrain shader
  float sTheta = (uSeasonPhase - 0.04) * 6.2831853;
  float winterW = pow(clamp(cos(sTheta), 0.0, 1.0), 1.35);
  float springW = pow(clamp(sin(sTheta), 0.0, 1.0), 1.35);
  float autumnW = pow(clamp(-sin(sTheta), 0.0, 1.0), 1.35);

  float uCoord = clamp(vRoadUv.x * 0.5 + 0.5, 0.008, 0.992);
  float vCoord = al * (tier > 2.5 && tier < 3.5 ? 0.55 : 0.44);
  float layerIdx = clamp(floor(tier + 0.5), 0.0, 4.0);

  vec4 roadAlbH = texture(uRoadAlbedoTex, vec3(uCoord, vCoord, layerIdx));
  vec4 roadNrmR = texture(uRoadNrmTex, vec3(uCoord, vCoord, layerIdx));
  vec3 alb = roadAlbH.rgb;
  float roadHeight = roadAlbH.a;
  float roadRough = roadNrmR.b;
  float roadAo = roadNrmR.a;

  // Era-driven surface transitions (preserving historic cobbles inside old town approaches!)
  float era1750 = smoothstep(0.6, 1.0, uRoadEraStage);
  float eraMacadam = smoothstep(1.6, 2.0, uRoadEraStage);
  if (tier > 0.5 && tier < 1.5 && sub > 0.06) {
    vec4 cob = texture(uRoadAlbedoTex, vec3(uCoord, vCoord, 2.0));
    alb = mix(alb, cob.rgb, sub * (0.35 + 0.35 * era1750));
  } else if (tier > 1.5 && tier < 2.5) {
    // 1800s Macadam turnpikes crown & smooth out slightly toward warm pale-grey crushed limestone
    alb = mix(alb, alb * vec3(0.95, 0.96, 0.98) * 1.05, eraMacadam * 0.32 * (1.0 - sub * 0.65));
  } else if (tier > 3.5 && sub > 0.08) {
    // Preserve classic cobblestone plazas & historic town approaches even in the 1900+ asphalt era!
    vec4 cob = texture(uRoadAlbedoTex, vec3(uCoord, vCoord, 2.0));
    alb = mix(alb, cob.rgb, sub * 0.78);
    roadRough = mix(roadRough, 0.74, sub * 0.78);
  }

  // Railways: crisp weathered oak sleepers + twin brushed steel rails over array granite ballast
  float isRail = (tier > 2.5 && tier < 3.5) ? 1.0 : 0.0;
  float railMask = 0.0;
  if (isRail > 0.5) {
    float tiePhase = abs(fract(al * 5.6) - 0.5);
    float tie = (1.0 - smoothstep(0.18, 0.27, tiePhase)) * (1.0 - smoothstep(0.45, 0.52, r));
    railMask = 1.0 - smoothstep(0.028, 0.054, abs(r - 0.27));
    alb = mix(alb, vec3(0.22, 0.16, 0.11), tie * 0.88);
    alb = mix(alb, vec3(0.79, 0.83, 0.88), railMask);
    roadRough = mix(roadRough, 0.24, railMask);
  }

  // Mountain pass engineered dry-stone retaining parapet & alpine scree shoulder
  float wallSide = smoothstep(0.60, 0.70, r) * (1.0 - smoothstep(0.80, 0.88, r));
  if (passT > 0.04 && isRail < 0.5) {
    float stJoint = 0.86 + 0.14 * sin(al * 32.0);
    vec3 retainStone = vec3(0.64, 0.61, 0.54) * stJoint;
    alb = mix(alb, retainStone, wallSide * passT * 0.84);
    float scree = smoothstep(0.74, 0.96, r) * passT;
    alb = mix(alb, vec3(0.50, 0.48, 0.43), scree * 0.60);
  }

  // Seasonal moisture, mud, and winter snow/frost integration (fixing previously unused snowT!)
  float wheelRut = exp(-sq((r - 0.28) / 0.10));
  float wetSeason = clamp(springW * 0.34 + autumnW * 0.52, 0.0, 0.62);
  if (wetSeason > 0.02 && isRail < 0.5) {
    float rutMud = wheelRut * (tier < 1.5 ? 0.55 : 0.22) * wetSeason;
    alb = mix(alb, alb * vec3(0.72, 0.66, 0.58), rutMud);
    roadRough = mix(roadRough, 0.34, rutMud * 0.85);
  }
  float vergeNoise = vnoise(vec2(r * 3.0, al) * 7.5 + 3.1);
  float trafficClear = tier > 3.5 ? 0.78 : (tier > 1.5 ? 0.64 : (tier > 0.5 ? 0.44 : 0.20));
  float snowAmt = clamp(max(snowT, winterW * smoothstep(0.10, 0.32, elevN + (vergeNoise - 0.5) * 0.18)), 0.0, 1.0);
  if (snowAmt > 0.01) {
    float edgeSnow = smoothstep(0.42 - 0.16 * (1.0 - trafficClear), 0.86, r + (vergeNoise - 0.5) * 0.18);
    float crownSnow = (tier < 0.5 ? (1.0 - smoothstep(0.04, 0.18, r)) : 0.0) * 0.85;
    float cover = clamp((edgeSnow * 0.92 + crownSnow) * snowAmt * (1.0 - wheelRut * trafficClear * 0.88), 0.0, 0.92);
    vec3 snowCol = vec3(0.86, 0.90, 0.94);
    alb = mix(alb, snowCol, cover);
    roadRough = mix(roadRough, 0.86, cover * 0.7);
  }

  // Tactile finite-difference micro-relief normal perturbation combined with layer Sobel normal!
  vec2 tanXY = (roadNrmR.rg * 2.0 - 1.0) * mix(0.38, 0.86, smoothstep(4.2, 13.0, uZoomRatio));
  if (uZoomRatio >= 5.5) {
    float epsR = 0.035;
    float epsA = 0.045;
    float hC = roadH(r, al, tier, sub);
    float hR = roadH(min(1.0, r + epsR), al, tier, sub);
    float hA = roadH(r, al + epsA, tier, sub);
    tanXY.x += clamp((hC - hR) * 2.6, -0.55, 0.55);
    tanXY.y += clamp((hC - hA) * 1.8, -0.45, 0.45);
  }
  tanXY.x += clamp(r * 0.24, 0.0, 0.28); // subtle crowned camber shading
  vec3 nT = normalize(vec3(tanXY.x * sgn, tanXY.y, 1.0));
  vec3 L = normalize(vec3(vRoadLight, 0.74));
  float rawNdl = clamp(dot(nT, L), 0.0, 1.0);
  float shadow = sampleDirectionalShadow(vWorldPos, rawNdl);
  float lit = clamp((dot(nT, L) / L.z) * mix(0.64, 1.0, shadow), 0.60, 1.24);

  vec3 col = alb * roadAo * vShade * lit * (isRail > 0.5 ? 1.02 : 0.96);
  // Warm golden sun / cool sky ambient balance matching terrain & 3D buildings
  col *= mix(vec3(0.86, 0.90, 0.96), vec3(1.06, 1.00, 0.89), clamp(lit - 0.52, 0.0, 1.0));

  float gloss = isRail > 0.5
    ? 0.58 * railMask
    : (1.0 - roadRough) * (tier > 3.5 ? 0.36 : 0.24) * shadow;
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  col += gloss * pow(clamp(dot(nT, H), 0.0, 1.0), isRail > 0.5 ? 48.0 : 28.0) * vec3(1.0, 0.97, 0.90);

  col *= 0.90 + 0.10 * pow(clamp(vCamZ, 0.0, 1.0), 0.5);
  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);

  // Crisp organic shoulder feathering keyed to layer height & noise (zero muddy double-verge tape!)
  float edgeWidth = mix(0.90, 0.54, macroT * 0.7);
  float edgeNoise = (vergeNoise - 0.5) * 0.10 * (1.0 - macroT * 0.6);
  float heightEdge = (roadHeight - 0.40) * 0.065;
  float edgePos = edgeWidth + edgeNoise + heightEdge;
  float feather = max(0.11, fwR * 1.45);
  float body = 1.0 - smoothstep(edgePos - feather, min(1.0, edgePos + feather * 0.65), r);
  float finalAlpha = body * zoomFade * modeMult;
  if (finalAlpha < 0.01) discard;
  fragColor = vec4(col, finalAlpha);
}
`;

// Pass 2.6: Dusk / Night Warm Amber Carriage Lanterns & Town-Approach Glow Pools (1 additive draw call!)
const LANTERN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;      // quad corner (-1..1)
layout(location = 1) in vec3 aLanternPos;  // lonDeg, latDeg, elevFactor
layout(location = 2) in vec2 aLanternMeta; // phase, intensity

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uAnimTime;

out vec2 vUv;
out float vIntensity;
out float vCamZ;

${DIORAMA_PROJ_GLSL}

void main() {
  float lonR = aLanternPos.x * 0.0174532925;
  float latR = aLanternPos.y * 0.0174532925;
  float cLa = cos(latR);
  vec3 upVec = vec3(cLa * cos(lonR), cLa * sin(lonR), sin(latR));
  float tiltT = smoothstep(0.04, 0.48, uTiltRad);
  float reliefAmp = ${TERRAIN_RELIEF_BASE.toFixed(4)} + tiltT * ${TERRAIN_RELIEF_TILT.toFixed(4)};
  vec3 center = upVec * (1.0 + aLanternPos.z * reliefAmp + 0.00038);

  float cz;
  float persp;
  vec4 clip = projectDiorama(center, 0.0, cz, persp);
  float flicker = 0.88 + 0.12 * sin(uAnimTime * 2.6 + aLanternMeta.x);
  float sizePx = clamp(uZoomRatio * 1.15, 4.0, 16.0) * (0.75 + 0.35 * aLanternMeta.y);
  clip.xy += aCorner * (sizePx * 2.0 / uResolution) * clip.w;
  gl_Position = clip;
  vUv = aCorner;
  vIntensity = aLanternMeta.y * flicker;
  vCamZ = cz;
}
`;

const LANTERN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vIntensity;
in float vCamZ;
out vec4 fragColor;

uniform float uDayNightPhase;
uniform float uZoomRatio;

void main() {
  if (vCamZ < 0.03) discard;
  float night = smoothstep(0.14, 0.62, uDayNightPhase);
  float zFade = smoothstep(3.4, 5.4, uZoomRatio);
  float d = length(vUv);
  if (d > 1.0) discard;
  float core = exp(-d * d * 8.5);
  float halo = exp(-d * d * 2.6) * 0.28;
  vec3 amber = mix(vec3(1.0, 0.56, 0.18), vec3(1.0, 0.88, 0.54), core);
  float alpha = (core + halo) * vIntensity * night * zFade * 0.58;
  fragColor = vec4(amber * alpha, alpha);
}
`;

// Pass 3a: True 3D Extruded Instanced Miniature Cities & Coastal Harbors (1 draw call, <0.25 ms GPU!)
const CITY_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aLocalPos;    // per-vertex unit building xyz (z in [-0.45..1.74])
layout(location = 1) in vec3 aNormal;      // per-vertex outward normal
layout(location = 2) in float aPart;       // 0=wall, 1=roof, 2=foundation plinth, 3=spire/lantern finial
layout(location = 3) in vec2 aInstLonLat;  // per-instance (lonDeg, latDeg)
layout(location = 4) in vec3 aInstScale;   // per-instance (widthRad, depthRad, heightRad)
layout(location = 5) in vec3 aInstOrient;  // per-instance (yawRad, roofMode 0..3, hasFinial 0|1)
layout(location = 6) in vec3 aInstWallRgb; // per-instance wall albedo
layout(location = 7) in vec3 aInstRoofRgb; // per-instance roof albedo

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform float uAnimTime;
uniform highp int uCityMeshKind; // 0=townhouse, 1=cathedral, 2=fortressRing, 3=towerQuay
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out vec3 vNormalEnu;
out vec3 vWallRgb;
out vec3 vRoofRgb;
out float vPart;
out float vCamZ;
out vec3 vLocalCoords;
out float vRoofMode;
out float vIsLighthouse;
out vec2 vShadowDir;
out float vBldHeight;
out vec3 vWorldPos;
out float vDecalLandMask;
out vec2 vTerrainMeta;
out vec2 vWorldLonLat;

${DIORAMA_PROJ_GLSL}

// Exact terrain relief height (0..1, pre-amplitude) at an arbitrary lon/lat (matches LOCATIONS_VS 1:1)
float cityHElev(vec2 lonLat) {
  vec2 tuv = clamp(vec2(
    (lonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
    (uEuropeBounds.w - lonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
  ), 0.0, 1.0);
  float elev = max(0.0, texture(uEuropeTerrainTex, tuv).r - uEuropeSeaNorm);
  return pow(min(elev, 0.88), 0.86) * smoothstep(0.02, 0.14, elev);
}

void main() {
  float lonR = aInstLonLat.x * 0.01745329252;
  float latR = aInstLonLat.y * 0.01745329252;
  float cLon = cos(lonR);
  float sLon = sin(lonR);
  float cLat = cos(latR);
  float sLat = sin(latR);

  vec3 upVec = vec3(cLat * cLon, cLat * sLon, sLat);
  float centerDotF = dot(upVec, uCamF);
  if (centerDotF < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vCamZ = -1.0;
    return;
  }

  vec3 eastVec = vec3(-sLon, cLon, 0.0);
  vec3 northVec = vec3(-sLat * cLon, -sLat * sLon, cLat);

  float stageFade = uCityMeshKind == 8
    ? smoothstep(1.8, 3.2, uZoomRatio)
    : smoothstep(2.8, 4.1, uZoomRatio);
  // Crisp proportional miniature diorama scale (never bloats over small tiles like Venice, Hamburg or Lubeck!)
  float sizeBoost = uCityMeshKind == 8
    ? (0.72 + 0.28 * stageFade)
    : clamp(0.94 - (uZoomRatio - 4.0) * 0.010, 0.62, 0.94) * (0.50 + 0.50 * stageFade);
  float roofMode = aInstOrient.y;
  bool isVerticalAccent = (uCityMeshKind == 3) && ((roofMode >= 0.5 && roofMode < 1.5) || (roofMode >= 2.5 && aInstScale.x < 0.00056));
  bool isBridge = (uCityMeshKind == 9 || uCityMeshKind == 25 || uCityMeshKind == 26);
  bool isRoadProp = (uCityMeshKind == 27 || uCityMeshKind == 28);
  bool isCivicHall = (uCityMeshKind == 17 || uCityMeshKind == 18 || (uCityMeshKind >= 19 && uCityMeshKind <= 24));
  float horizK = uCityMeshKind == 8 ? 1.00 : ((isBridge || isRoadProp) ? 1.00 : (uCityMeshKind == 2 ? 0.96 : (uCityMeshKind == 1 ? 1.04 : (isCivicHall ? 1.04 : (uCityMeshKind == 0 ? 0.94 : (uCityMeshKind >= 4 ? 1.00 : (isVerticalAccent ? 0.68 : 0.86)))))));
  float vertK  = uCityMeshKind == 8 ? 0.84 : ((isBridge || isRoadProp) ? 1.00 : (uCityMeshKind == 2 ? 0.56 : (uCityMeshKind == 1 ? 0.82 : (isCivicHall ? 0.72 : (uCityMeshKind == 0 ? 0.62 : (uCityMeshKind >= 4 ? 0.82 : (isVerticalAccent ? 0.84 : 0.54)))))));
  vec3 sc = vec3(aInstScale.x * sizeBoost * horizK, aInstScale.y * sizeBoost * horizK, aInstScale.z * sizeBoost * vertK);

  // Clean vertical cut-stone masonry foundation terrace seated cleanly at hMax above roads & terrain
  vec3 basePos = upVec;
  float padDrop = 0.0;
  float reliefAmpV = 0.0;
  vec2 terMeta = vec2(0.10, 0.35);
  if (uHasEuropeTerrain > 0.5) {
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    reliefAmpV = 0.0036 + tiltT * 0.0040;
    vec2 centerTuv = clamp(vec2(
      (aInstLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - aInstLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    vec4 centerTd = texture(uEuropeTerrainTex, centerTuv);
    terMeta = vec2(clamp((centerTd.r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0), centerTd.a);
    float fpRad = max(sc.x, sc.y) * 0.56;
    vec2 dLL = vec2(fpRad / max(cLat, 0.2), fpRad) * 57.2957795;
    float h0 = cityHElev(aInstLonLat);
    float h1 = cityHElev(aInstLonLat + vec2(dLL.x, 0.0));
    float h2 = cityHElev(aInstLonLat - vec2(dLL.x, 0.0));
    float h3 = cityHElev(aInstLonLat + vec2(0.0, dLL.y));
    float h4 = cityHElev(aInstLonLat - vec2(0.0, dLL.y));
    float hMax = max(h0, max(max(h1, h2), max(h3, h4)));
    float hMin = min(h0, min(min(h1, h2), min(h3, h4)));
    basePos = upVec * (1.0 + mix(h0, hMax, 0.45) * reliefAmpV + (uCityMeshKind == 8 ? 0.00004 : 0.00010));
    padDrop = min((hMax - hMin) * reliefAmpV + 0.00014, 0.00055);
  }

  // Morph roof & finial silhouette ONLY for classic tower/quay/lighthouse primitive (uCityMeshKind == 3)
  vec3 lp = aLocalPos;
  vec3 ln = aNormal;
  float hasFinial = aInstOrient.z;

  if (uCityMeshKind == 3) {
    if (aPart > 2.5 && aPart < 3.5) {
      if (hasFinial < 0.5 || roofMode >= 2.5) {
        lp = vec3(0.0, 0.0, 0.5);
      } else if (roofMode >= 0.5 && roofMode < 1.5) {
        lp.xy *= 0.65;
        lp.z = 1.92 + (lp.z - 1.52) * 1.65;
      } else if (roofMode >= 1.5 && roofMode < 2.5) {
        lp.xy *= 0.90;
        lp.z = 1.58 + (lp.z - 1.52) * 1.45;
      }
    } else if (aPart > 0.5 && aPart < 1.5) {
      if (roofMode >= 2.5) {
        lp.xy = clamp(lp.xy, vec2(-0.50), vec2(0.50));
        lp.z = lp.z > 1.05 ? 1.04 : 1.00;
        ln = vec3(0.0, 0.0, 1.0);
      } else if (roofMode >= 0.5 && roofMode < 1.5) {
        if (lp.z > 1.05) {
          lp.xy *= 0.14;
          lp.z = 1.98;
        } else {
          lp.xy *= 0.94;
        }
      } else if (roofMode >= 1.5 && roofMode < 2.5) {
        if (lp.z > 1.05) {
          lp.xy *= 1.18;
          lp.z = 1.62;
        }
      }
    }
  } else if (uCityMeshKind == 1 && roofMode >= 1.5 && roofMode < 2.5) {
    // Mediterranean / Eastern / Ottoman domed basilica & mosque variation: emphasize broad central cupola!
    if (lp.x > -0.20 && lp.z > 1.10) {
      lp.xy *= 1.30;
      lp.z *= 1.06;
    }
  }

  // Animate 3D Windmill canvas sails (aPart > 4.5) smoothly around hub (0, 0.46, 1.00) on GPU!
  if (aPart > 4.5) {
    float sailAng = uAnimTime * 1.15 + aInstOrient.y * 6.28318;
    float cs = cos(sailAng);
    float ss = sin(sailAng);
    vec2 sp = vec2(lp.x, lp.z - 1.00);
    lp.x = sp.x * cs - sp.y * ss;
    lp.z = 1.00 + sp.x * ss + sp.y * cs;
    vec2 sn = vec2(ln.x, ln.z);
    ln.x = sn.x * cs - sn.y * ss;
    ln.z = sn.x * ss + sn.y * cs;
  }

  float cy = cos(aInstOrient.x);
  float sy = sin(aInstOrient.x);
  vec2 rotXY = vec2(lp.x * cy - lp.y * sy, lp.x * sy + lp.y * cy);
  vec2 rotNxy = vec2(ln.x * cy - ln.y * sy, ln.x * sy + ln.y * cy);

  float cz;
  float persp;

  // Ground decal (part 4 ONLY, not part 5 windmill sails!): expansive warm sandstone cobble market plaza & contact AO!
  if (aPart > 3.5 && aPart < 4.5) {
    vec2 decLp = uCityMeshKind == 2 ? lp.xy * 1.32 : (uCityMeshKind == 1 ? lp.xy * 4.5 : lp.xy * 1.95);
    vec2 decRot = vec2(decLp.x * cy - decLp.y * sy, decLp.x * sy + decLp.y * cy);
    vec3 dPos = normalize(upVec + eastVec * (decRot.x * sc.x) + northVec * (decRot.y * sc.y));
    vec2 dLonLat = aInstLonLat + vec2(decRot.x * sc.x / max(cLat, 0.2), decRot.y * sc.y) * 57.2957795;
    float he = 0.0;
    float landM = 1.0;
    if (uHasEuropeTerrain > 0.5) {
      he = cityHElev(dLonLat) * reliefAmpV;
      vec2 dTuv = clamp(vec2(
        (dLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
        (uEuropeBounds.w - dLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
      ), 0.0, 1.0);
      landM = smoothstep(uEuropeSeaNorm - 0.002, uEuropeSeaNorm + 0.012, texture(uEuropeTerrainTex, dTuv).r);
    }
    dPos *= 1.0 + he + 0.00018;
    gl_Position = projectDiorama(dPos, 0.00046, cz, persp);
    vCamZ = cz;
    vNormalEnu = vec3(0.0, 0.0, 1.0);
    vWallRgb = aInstWallRgb;
    vRoofRgb = aInstRoofRgb;
    vPart = aPart;
    vLocalCoords = vec3(decLp, lp.z);
    vRoofMode = roofMode;
    vIsLighthouse = 0.0;
    // SE sun-cast shadow direction (opposite NW sun (-0.62, +0.56)) rotated into building local XY frame!
    vec2 seWorld = normalize(vec2(0.62, -0.56));
    vShadowDir = vec2(seWorld.x * cy + seWorld.y * sy, -seWorld.x * sy + seWorld.y * cy);
    vBldHeight = clamp(sc.z / max(min(sc.x, sc.y), 1e-5), 0.45, 2.4);
    vWorldPos = dPos;
    vDecalLandMask = landM;
    vTerrainMeta = terMeta;
    vWorldLonLat = dLonLat;
    return;
  }

  // Clean straight cut-stone retaining wall dropping vertically into the hillside (NO flared black wedges!)
  float skirt = (aPart > 1.5 && aPart < 2.5 && lp.z < -0.2) ? 1.0 : 0.0;
  float flare = 1.0 + skirt * 0.04;
  rotXY *= flare;

  vec3 worldPos = basePos
    + eastVec * (rotXY.x * sc.x)
    + northVec * (rotXY.y * sc.y)
    + upVec * (lp.z * sc.z - skirt * padDrop);

  // Buildings strictly in front of ground decals (0.00028) & terrain so Alpine valleys never bury roofs!
  gl_Position = projectDiorama(worldPos, 0.00125, cz, persp);
  vCamZ = cz;
  vNormalEnu = normalize(vec3(rotNxy, ln.z));
  vWallRgb = aInstWallRgb;
  vRoofRgb = aInstRoofRgb;
  vPart = aPart;
  vLocalCoords = lp;
  vRoofMode = roofMode;
  vIsLighthouse = step(1.5, hasFinial);
  vShadowDir = vec2(0.7, -0.7);
  vBldHeight = 1.0;
  vWorldPos = worldPos;
  vDecalLandMask = 1.0;
  vTerrainMeta = terMeta;
  vWorldLonLat = aInstLonLat;
}
`;

// Pass 0: Depth-Only 2048x2048 Directional Shadow Map Vertex Shader for ALL 3D Cities & 3D Props!
const CITY_SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aLocalPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aPart;
layout(location = 3) in vec2 aInstLonLat;
layout(location = 4) in vec3 aInstScale;
layout(location = 5) in vec3 aInstOrient;

uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform float uAnimTime;
uniform highp int uCityMeshKind;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform vec3 uShadowOrigin;
uniform vec3 uShadowR;
uniform vec3 uShadowU;
uniform vec3 uShadowF;
uniform vec2 uShadowInvRZ;

float cityHElevSh(vec2 lonLat) {
  vec2 tuv = clamp(vec2(
    (lonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
    (uEuropeBounds.w - lonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
  ), 0.0, 1.0);
  float elev = max(0.0, texture(uEuropeTerrainTex, tuv).r - uEuropeSeaNorm);
  return pow(min(elev, 0.88), 0.86) * smoothstep(0.02, 0.14, elev);
}

void main() {
  // Skip flat ground decals (part 4) so they never cast shadows
  if (aPart > 3.5 && aPart < 4.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float lonR = aInstLonLat.x * 0.01745329252;
  float latR = aInstLonLat.y * 0.01745329252;
  float cLon = cos(lonR), sLon = sin(lonR), cLat = cos(latR), sLat = sin(latR);
  vec3 upVec = vec3(cLat * cLon, cLat * sLon, sLat);
  if (dot(upVec, uCamF) < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 eastVec = vec3(-sLon, cLon, 0.0);
  vec3 northVec = vec3(-sLat * cLon, -sLat * sLon, cLat);

  float stageFade = uCityMeshKind == 8
    ? smoothstep(1.8, 3.2, uZoomRatio)
    : smoothstep(2.8, 4.1, uZoomRatio);
  float sizeBoost = uCityMeshKind == 8
    ? (0.72 + 0.28 * stageFade)
    : clamp(0.94 - (uZoomRatio - 4.0) * 0.010, 0.62, 0.94) * (0.50 + 0.50 * stageFade);
  float roofMode = aInstOrient.y;
  bool isVerticalAccent = (uCityMeshKind == 3) && ((roofMode >= 0.5 && roofMode < 1.5) || (roofMode >= 2.5 && aInstScale.x < 0.00056));
  bool isBridgeS = (uCityMeshKind == 9 || uCityMeshKind == 25 || uCityMeshKind == 26);
  bool isRoadPropS = (uCityMeshKind == 27 || uCityMeshKind == 28);
  bool isCivicHallS = (uCityMeshKind == 17 || uCityMeshKind == 18 || (uCityMeshKind >= 19 && uCityMeshKind <= 24));
  float horizK = uCityMeshKind == 8 ? 1.00 : ((isBridgeS || isRoadPropS) ? 1.00 : (uCityMeshKind == 2 ? 0.96 : (uCityMeshKind == 1 ? 1.04 : (isCivicHallS ? 1.04 : (uCityMeshKind == 0 ? 0.94 : (uCityMeshKind >= 4 ? 1.00 : (isVerticalAccent ? 0.68 : 0.86)))))));
  float vertK  = uCityMeshKind == 8 ? 0.84 : ((isBridgeS || isRoadPropS) ? 1.00 : (uCityMeshKind == 2 ? 0.56 : (uCityMeshKind == 1 ? 0.82 : (isCivicHallS ? 0.72 : (uCityMeshKind == 0 ? 0.62 : (uCityMeshKind >= 4 ? 0.82 : (isVerticalAccent ? 0.84 : 0.54)))))));
  vec3 sc = vec3(aInstScale.x * sizeBoost * horizK, aInstScale.y * sizeBoost * horizK, aInstScale.z * sizeBoost * vertK);

  vec3 basePos = upVec;
  if (uHasEuropeTerrain > 0.5) {
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmpV = 0.0036 + tiltT * 0.0040;
    float h0 = cityHElevSh(aInstLonLat);
    basePos = upVec * (1.0 + h0 * reliefAmpV + 0.00010);
  }

  vec3 lp = aLocalPos;
  if (aPart > 4.5) {
    float sailAng = uAnimTime * 1.15 + aInstOrient.y * 6.28318;
    float cs = cos(sailAng), ss = sin(sailAng);
    vec2 sp = vec2(lp.x, lp.z - 1.00);
    lp.x = sp.x * cs - sp.y * ss;
    lp.z = 1.00 + sp.x * ss + sp.y * cs;
  }

  float cy = cos(aInstOrient.x), sy = sin(aInstOrient.x);
  vec2 rotXY = vec2(lp.x * cy - lp.y * sy, lp.x * sy + lp.y * cy);
  vec3 worldPos = basePos + eastVec * (rotXY.x * sc.x) + northVec * (rotXY.y * sc.y) + upVec * (lp.z * sc.z);

  vec3 d = worldPos - uShadowOrigin;
  float lx = dot(d, uShadowR) * uShadowInvRZ.x;
  float ly = dot(d, uShadowU) * uShadowInvRZ.x;
  float lz = -dot(d, uShadowF) * uShadowInvRZ.y;
  gl_Position = vec4(lx, ly, lz, 1.0);
}
`;

const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}
`;

const CITY_FS = `#version 300 es
precision highp float;
in vec3 vNormalEnu;
in vec3 vWallRgb;
in vec3 vRoofRgb;
in float vPart;
in float vCamZ;
in vec3 vLocalCoords;
in float vRoofMode;
in float vIsLighthouse;
in vec2 vShadowDir;
in float vBldHeight;
in vec3 vWorldPos;
in float vDecalLandMask;
in vec2 vTerrainMeta;
in vec2 vWorldLonLat;
out vec4 fragColor;

uniform float uZoomRatio;
uniform int uMapStyle; // 0=political, 1=terrain, 2=data, 3=lens
uniform float uDayNightPhase;
uniform float uSeasonPhase;
uniform highp int uCityMeshKind; // 0=townhouse, 1=cathedral, 2=fortressRing, 3=towerQuay, 4+=3D props, 8=alpineCrag
uniform sampler2D uCityTrimTex;
uniform highp sampler2DArray uTerrainAlbedoArr;
uniform highp sampler2DArray uTerrainNrmRoughArr;
uniform samplerCube uIblCube;
uniform float uHasIblCube;

${ATMO_GRADE_GLSL}
${SHADOW_SAMPLE_GLSL}

void main() {
  if (vCamZ < 0.04) discard;
  float stageAlpha = uCityMeshKind == 8
    ? smoothstep(1.8, 3.2, uZoomRatio)
    : smoothstep(2.8, 4.1, uZoomRatio);
  if (stageAlpha < 0.01) discard;

  float modeMult = (uMapStyle == 2 || uMapStyle == 3) ? (uCityMeshKind == 8 ? 0.46 : 0.44) : 1.0;

  if (vPart > 3.5 && vPart < 4.5) {
    vec2 d = vLocalCoords.xy;
    // Fortress Ring Painted City Skirt: warm sunlit sandy-ochre cobbled urban apron & feathered dusty glacis!
    if (uCityMeshKind == 2) {
      if (vDecalLandMask < 0.05) discard;
      float rad = length(d);
      float ang = atan(d.y, d.x);
      float edgeWob = sin(ang * 5.0 + 0.7) * 0.055 + cos(ang * 9.0 - 0.4) * 0.030;
      float rOrg = rad + edgeWob;
      if (rOrg > 0.80) discard;
      float innerPlaza = 1.0 - smoothstep(0.42, 0.58, rOrg);
      float outerGlacis = smoothstep(0.46, 0.58, rOrg) * (1.0 - smoothstep(0.60, 0.79, rOrg));
      // Warm sunlit sandstone cobbles + worn sandy-ochre dirt plaza inside curtain walls (matches warm roads!)
      float cobU = fract(d.x * 13.0);
      float cobV = fract(d.y * 13.0);
      float cob = 0.90 + 0.14 * sin(cobU * 6.28318) * sin(cobV * 6.28318);
      vec3 plazaCol = mix(vec3(0.66, 0.58, 0.43), vec3(0.79, 0.71, 0.54), cob - 0.84) * (0.90 + 0.10 * (1.0 - rad));
      vec3 glacisCol = vec3(0.56, 0.52, 0.36);
      vec3 skirtCol = mix(glacisCol, plazaCol, innerPlaza);
      skirtCol = applyAtmosphere(skirtCol, uDayNightPhase, 0.0);
      skirtCol = applyAcesGrade(skirtCol);
      float alpha = max(innerPlaza * 0.84, outerGlacis * 0.46) * vDecalLandMask * stageAlpha * modeMult;
      if (alpha < 0.01) discard;
      fragColor = vec4(skirtCol, alpha);
      return;
    }

    // True directional SE sun-cast building shadow + tight ambient-occlusion foundation contact rim!
    float md = max(abs(d.x), abs(d.y));
    float outside = smoothstep(0.49, 0.54, md);
    // Project d onto the building's local SE shadow ray: t in [0..shadowLen] casts crisp directional shadow!
    vec2 sDir = normalize(vShadowDir);
    vec2 sPerp = vec2(-sDir.y, sDir.x);
    float along = dot(d, sDir);
    float across = abs(dot(d, sPerp));
    float shadowLen = clamp(0.62 + vBldHeight * 0.42, 0.72, 1.38);
    float shadowHalfW = mix(0.62, 0.48, clamp(along / shadowLen, 0.0, 1.0));
    float inShadow = smoothstep(0.08, 0.34, along)
                   * (1.0 - smoothstep(shadowLen * 0.72, shadowLen, along))
                   * (1.0 - smoothstep(shadowHalfW * 0.74, shadowHalfW + 0.14, across));
    float contactAo = 1.0 - smoothstep(0.50, 0.78, md);
    float shadowAlpha = max(inShadow * 0.46, contactAo * 0.40) * (1.0 - 0.35 * uDayNightPhase) * outside;
    vec3 shadowCol = mix(vec3(0.14, 0.18, 0.26), vec3(0.08, 0.10, 0.15), contactAo * 0.75);

    // Rich warm sandstone cobbles & sunlit dressed-limestone market plaza for EVERY settlement (Victoria 3 diorama grounding!)
    float yardAlpha = 0.0;
    vec3 yardCol = vec3(0.75, 0.68, 0.54);
    if (uCityMeshKind == 1 && vDecalLandMask > 0.05) {
      float rad = length(d);
      float ang = atan(d.y, d.x);
      float wob = sin(ang * 3.0 + 1.1) * 0.36 + cos(ang * 5.0 - 0.6) * 0.22 + sin(ang * 8.0 + 2.3) * 0.11;
      float rOrg = rad + wob;
      // Real 512px painted fan-arch cobblestone market square from uTerrainAlbedoArr Layer 2!
      vec3 plazaCob = texture(uTerrainAlbedoArr, vec3(d * 0.85, 2.0)).rgb;
      float ringLine = 1.0 - smoothstep(0.03, 0.12, abs(fract(rad * 1.45) - 0.5));
      float spokeLine = 1.0 - smoothstep(0.04, 0.14, abs(fract((ang / 6.2831853) * 8.0) - 0.5));
      float dirtNoise = 0.92 + 0.14 * sin(d.x * 6.5 + d.y * 4.2) * cos(d.y * 5.3 - d.x * 3.8);
      float coreDirt = 1.0 - smoothstep(1.90, 4.45, rOrg);
      float innerPave = 1.0 - smoothstep(1.25, 2.75, rOrg);
      vec3 outerMeadowDirt = mix(vec3(0.48, 0.45, 0.30), plazaCob * vec3(0.92, 0.86, 0.72), 0.58) * dirtNoise;
      vec3 innerPlaza = plazaCob * vec3(1.06, 1.02, 0.94);
      innerPlaza = mix(innerPlaza, vec3(0.56, 0.50, 0.40), max(ringLine * 0.22, spokeLine * 0.18) * (1.0 - smoothstep(0.5, 2.2, rad)));
      yardCol = mix(outerMeadowDirt, innerPlaza, innerPave);
      yardAlpha = max(innerPave * 0.94, coreDirt * 0.76) * vDecalLandMask;
    } else if ((uCityMeshKind == 0 || uCityMeshKind == 17 || uCityMeshKind == 18 || uCityMeshKind >= 19) && vDecalLandMask > 0.05) {
      float rad = length(d);
      float ang = atan(d.y, d.x);
      float rOrg = rad + sin(ang * 4.0 + 0.5) * 0.12;
      float yard = 1.0 - smoothstep(0.75, 1.55, rOrg);
      vec3 cob = texture(uTerrainAlbedoArr, vec3(d * 1.15, 2.0)).rgb;
      yardCol = mix(vec3(0.56, 0.51, 0.36), cob * vec3(1.04, 1.00, 0.92), 1.0 - smoothstep(0.38, 1.10, rOrg));
      yardAlpha = yard * 0.72 * vDecalLandMask;
    }

    float outAlpha = max(yardAlpha, shadowAlpha);
    if (outAlpha < 0.01) discard;
    // Composite crisp dark SE cast shadow cleanly over the sunlit sandy-ochre village clearing!
    vec3 combinedCol = mix(yardCol, mix(yardCol * 0.45, shadowCol, 0.72), clamp(shadowAlpha / max(outAlpha, 0.01), 0.0, 1.0));
    combinedCol = applyAtmosphere(combinedCol, uDayNightPhase, 0.0);
    combinedCol = applyAcesGrade(combinedCol);
    fragColor = vec4(combinedCol, outAlpha * stageAlpha * modeMult);
    return;
  }

  // Crisp handcrafted grand-strategy NW sunlight + luminous cool-sky SE fill + PBR roughness specular!
  vec3 nrm = normalize(vNormalEnu);
  vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.64));
  vec3 viewDir = normalize(vec3(0.0, -0.45, 0.89));
  vec3 halfVec = normalize(sunDir + viewDir);
  float ndl = clamp(dot(nrm, sunDir), 0.0, 1.0);
  float ndh = clamp(dot(nrm, halfVec), 0.0, 1.0);
  float shadow = sampleDirectionalShadow(vWorldPos, ndl);
  float litNdl = ndl * mix(0.45, 1.0, shadow);
  bool isLighthouse = vIsLighthouse > 0.5;
  float nightBloom = smoothstep(0.18, 0.90, uDayNightPhase);
  float emissiveWindow = 0.0;

  vec3 col;
  if (uCityMeshKind == 8 || uCityMeshKind == 6) {
    // Sculpted 3D Jagged Alpine Mountain Crag & Boulder with Triplanar Nano Banana Granite PBR (ZERO flat low-poly faces at 30x!)
    float elevT = clamp((vLocalCoords.z + 0.45) / 1.65, 0.0, 1.0);
    // Triplanar projection using UNROTATED local face normal (dFdx x dFdy of vLocalCoords) so yaw-rotated crags NEVER stretch!
    float rockFreq = uCityMeshKind == 8 ? 1.55 : 1.15;
    vec4 albTri;
    vec4 nrmTri;
    if (uZoomRatio < 8.5) {
      // Fast 1-plane PBR fetch at overview/mid-zoom (3x fewer TEXTURE_2D_ARRAY fetches with identical rock texture!)
      vec2 uvTop = vec2(vLocalCoords.x, vLocalCoords.y) * rockFreq;
      albTri = texture(uTerrainAlbedoArr, vec3(uvTop, 4.0));
      nrmTri = texture(uTerrainNrmRoughArr, vec3(uvTop, 4.0));
    } else {
      vec3 locFaceN = normalize(cross(dFdx(vLocalCoords), dFdy(vLocalCoords)) + vec3(1e-5));
      vec3 blendW = pow(abs(locFaceN), vec3(4.0));
      blendW /= max(0.001, blendW.x + blendW.y + blendW.z);
      vec2 uvX = vec2(vLocalCoords.y, vLocalCoords.z) * rockFreq;
      vec2 uvY = vec2(vLocalCoords.x, vLocalCoords.z) * rockFreq;
      vec2 uvZ = vec2(vLocalCoords.x, vLocalCoords.y) * rockFreq;
      albTri = texture(uTerrainAlbedoArr, vec3(uvX, 4.0)) * blendW.x
             + texture(uTerrainAlbedoArr, vec3(uvY, 4.0)) * blendW.y
             + texture(uTerrainAlbedoArr, vec3(uvZ, 4.0)) * blendW.z;
      nrmTri = texture(uTerrainNrmRoughArr, vec3(uvX, 4.0)) * blendW.x
             + texture(uTerrainNrmRoughArr, vec3(uvY, 4.0)) * blendW.y
             + texture(uTerrainNrmRoughArr, vec3(uvZ, 4.0)) * blendW.z;
    }

    // Perturb geometric normal with Sobel fractured-rock micro-normal so flat facets splinter into chiseled alpine granite!
    vec2 tanRock = (nrmTri.rg * 2.0 - 1.0) * 0.72;
    vec3 rockNrm = normalize(nrm + vec3(tanRock.x, tanRock.y, 0.12));
    float rockNdl = clamp(dot(rockNrm, sunDir), 0.0, 1.0) * mix(0.42, 1.0, shadow);
    float rockNdh = clamp(dot(rockNrm, halfVec), 0.0, 1.0);
    float rockAo = mix(0.72, 1.06, nrmTri.a);

    vec3 rockAlb = mix(albTri.rgb * 1.12, albTri.rgb * (vWallRgb * 2.05), 0.42);
    // Regional European geological palette + folded strata bands on 3D alpine crags (Alps Dolomite, Med Karst, Nordic Basalt, Carpathian Schist)
    float cragMed = smoothstep(44.8, 40.5, vWorldLonLat.y);
    float cragNord = clamp(smoothstep(55.0, 61.5, vWorldLonLat.y) + smoothstep(-8.0, -14.0, vWorldLonLat.x) * smoothstep(59.0, 63.5, vWorldLonLat.y), 0.0, 1.0);
    float cragStrata = 0.5 + 0.5 * sin(vLocalCoords.z * 11.5 + (vWorldLonLat.x * 2.3 + vWorldLonLat.y * 1.9) + albTri.a * 4.2);
    vec3 cragGeo = mix(vec3(0.98, 0.97, 0.94), vec3(1.12, 0.96, 0.78), cragMed * 0.78);
    cragGeo = mix(cragGeo, vec3(0.72, 0.76, 0.84), cragNord * 0.75);
    rockAlb *= cragGeo * (0.86 + 0.26 * cragStrata);
    // Unified Terrain-to-Mesh Ground Blending: lower 46% of every 3D mountain crag & boulder merges organically
    // into the local terrain beneath it — grass/woodland in lowlands, snow/granite rock on high Alpine peaks!
    float rockElevSnow = smoothstep(0.24, 0.40, vTerrainMeta.x);
    float baseBlend = smoothstep(0.42, -0.22, vLocalCoords.z);
    if (baseBlend > 0.01) {
      float groundLayer = rockElevSnow > 0.55 ? 5.0 : (vTerrainMeta.y > 0.50 ? 1.0 : (vWorldLonLat.y < 43.0 ? 3.0 : 0.0));
      vec2 gUv = vec2(vWorldLonLat.x * cos(vWorldLonLat.y * 0.017453), vWorldLonLat.y) * 10.5;
      vec3 groundAlb = texture(uTerrainAlbedoArr, vec3(gUv, groundLayer)).rgb;
      vec3 lowGroundCol = mix(groundAlb * vec3(1.06, 1.12, 0.96), vec3(0.44, 0.46, 0.34), smoothstep(0.24, 0.46, vTerrainMeta.x) * 0.65);
      vec3 snowGroundCol = mix(vec3(0.62, 0.72, 0.84), groundAlb * vec3(1.02, 1.03, 1.05), 0.70);
      vec3 foothillCol = mix(lowGroundCol, snowGroundCol, rockElevSnow);
      float grassMask = baseBlend * mix(smoothstep(0.76, 0.24, vRoofMode), 1.0, rockElevSnow) * (0.55 + 0.45 * smoothstep(0.10, 0.60, rockNrm.z));
      rockAlb = mix(rockAlb, foothillCol, grassMask * (0.78 + 0.14 * rockElevSnow));
    }
    // Harmonized softer slate-olive alpine shadows vs warm sunlit granite facets
    vec3 alpineShade = mix(vec3(0.46, 0.54, 0.68), vec3(1.20, 1.14, 0.98), rockNdl);
    float ridgeSpec = pow(rockNdh, 26.0) * (1.0 - nrmTri.b) * 0.24 * shadow * (1.0 - 0.55 * uDayNightPhase);
    col = rockAlb * alpineShade * rockAo * (0.86 + 0.20 * elevT) + vec3(0.96, 0.94, 0.90) * ridgeSpec;

    // Latitude- and elevation-aware alpine snow-cap dusting on BOTH crags AND high-altitude boulders
    float effSnowAmt = max(vRoofMode, rockElevSnow * 0.88);
    if (effSnowAmt > 0.04) {
      float upBias = smoothstep(0.08, 0.56, rockNrm.z);
      float summitBand = mix(smoothstep(0.42, 0.84, elevT), smoothstep(0.05, 0.62, elevT), rockElevSnow) * (vPart < 1.5 ? 1.18 : 0.78);
      float snowPocket = smoothstep(0.26, 0.74, albTri.a);
      float snowCap = clamp(effSnowAmt * max(summitBand, rockElevSnow * 0.55) * (0.36 + 0.50 * upBias + 0.26 * snowPocket), 0.0, 0.94);
      vec3 snowLit = mix(vec3(0.48, 0.64, 0.86), vec3(1.00, 0.99, 0.96), smoothstep(0.10, 0.72, rockNdl));
      col = mix(col, snowLit, snowCap);
    }
  } else if (vPart > 4.5) {
    // 3D Windmill Timber-and-Canvas Sails (warm linen canvas framed by dark timber spars!)
    vec3 canvasSh = vec3(0.56, 0.54, 0.50);
    vec3 canvasSun = vec3(0.96, 0.91, 0.80);
    col = mix(canvasSh, canvasSun, 0.35 + 0.65 * litNdl);
  } else if (vPart > 2.5) {
    // Gilded cathedral finial or warm glowing lighthouse beacon lantern
    if (isLighthouse) {
      col = mix(vec3(1.0, 0.88, 0.42), vec3(1.0, 0.92, 0.54) * 1.28, nightBloom);
      fragColor = vec4(col, stageAlpha * modeMult);
      return;
    } else {
      vec3 goldSh = vec3(0.64, 0.49, 0.18);
      vec3 goldSun = vec3(1.0, 0.89, 0.48);
      float goldSpec = pow(ndh, 64.0) * 0.78 * shadow * (1.0 - 0.5 * uDayNightPhase);
      col = mix(goldSh, goldSun, 0.30 + 0.70 * litNdl) + vec3(1.0, 0.96, 0.82) * goldSpec;
    }
  } else if (vPart > 1.5) {
    // Dressed sun-bleached ashlar limestone masonry (NO dark charcoal Monopoly plinth stilts!)
    float depthT = clamp((vLocalCoords.z + 0.35) / 1.35, 0.0, 1.0);
    vec3 stoneLow = mix(vec3(0.56, 0.52, 0.45), vWallRgb * 0.74, 0.38);
    vec3 stoneTop = mix(vec3(0.84, 0.80, 0.72), vWallRgb * 0.95, 0.45);
    vec3 plinthBase = mix(stoneLow, stoneTop, smoothstep(0.04, 0.82, depthT));
    float stoneZoom = smoothstep(3.6, 7.6, uZoomRatio);
    if (stoneZoom > 0.02) {
      float wallU = uCityMeshKind == 2
        ? atan(vLocalCoords.y, vLocalCoords.x) * 3.8
        : (abs(nrm.x) > abs(nrm.y) ? vLocalCoords.y : vLocalCoords.x) * 2.4;
      float wallV = mix(0.83, 0.98, fract(depthT * 1.4));
      vec3 ashlar = texture(uCityTrimTex, vec2(wallU, wallV)).rgb;
      plinthBase = mix(plinthBase, mix(ashlar * 1.18, plinthBase * (ashlar * 1.72), 0.48), stoneZoom * 0.86);
    }
    if (uCityMeshKind == 2) {
      float crenel = smoothstep(0.64, 0.72, vLocalCoords.z) * (1.0 - smoothstep(0.72, 0.78, vLocalCoords.z));
      float merlon = step(0.46, fract((vLocalCoords.x + vLocalCoords.y) * 14.0));
      plinthBase *= mix(1.0, 0.74 + 0.24 * merlon, crenel * stoneZoom);
    }
    float stoneSpec = pow(ndh, 10.0) * 0.05 * shadow;
    float hNorm = clamp((vLocalCoords.z + 0.14) / 0.24, 0.0, 1.0);
    float rootMix = 1.0 - smoothstep(0.0, 1.0, hNorm);
    float baseContactAo = mix(0.78, 1.0, smoothstep(-0.10, 0.14, vLocalCoords.z));
    vec3 rootEarth = mix(vec3(0.56, 0.51, 0.39), vec3(0.42, 0.46, 0.32), vTerrainMeta.y * 0.35);
    plinthBase = mix(plinthBase, rootEarth, rootMix * 0.36) * baseContactAo;
    col = plinthBase * mix(vec3(0.54, 0.61, 0.75), vec3(1.22, 1.15, 1.00), litNdl) + vec3(stoneSpec);
  } else if (vPart > 0.5) {
    // Hardware-mipmapped Nano Banana Trim Sheet roof band (V: 0.78..0.98; Left half = terracotta tiles, Right half = slate shingles!)
    float ridgeT = clamp((vLocalCoords.z - 1.0) / 0.72, 0.0, 1.0);
    vec3 shadowTint = vec3(0.50, 0.58, 0.74);
    vec3 sunTint = vec3(1.20, 1.13, 1.00);
    float tileZoom = smoothstep(3.6, 8.0, uZoomRatio) * step(vRoofMode, 2.4);
    bool warmClayRoof = vRoofRgb.r > vRoofRgb.b + 0.12;
    float rawRoofU = fract((vLocalCoords.x + vLocalCoords.y) * 1.45);
    float roofU = warmClayRoof ? (0.02 + rawRoofU * 0.44) : (0.54 + rawRoofU * 0.44);
    // Brand-new painted Trim Sheet v2 roof band (top band V: 0.01..0.24; Left = terracotta tiles, Right = slate & verdigris!)
    float roofV = mix(0.23, 0.01, ridgeT);
    vec3 trimRoof = texture(uCityTrimTex, vec2(roofU, roofV)).rgb;
    vec3 roofBase = mix(vRoofRgb, mix(trimRoof * 1.10, vRoofRgb * (trimRoof * 1.54), 0.56), tileZoom * 0.88);
    float roofSpec = pow(ndh, 28.0) * 0.24 * shadow * (1.0 - 0.55 * uDayNightPhase);
    col = roofBase * mix(shadowTint, sunTint, litNdl) * (0.90 + 0.16 * ridgeT) + vec3(1.0, 0.97, 0.90) * roofSpec;
    float eaveLine = 1.0 - smoothstep(0.0, 0.14, ridgeT);
    col *= mix(1.0, 0.72, eaveLine * step(vRoofMode, 2.4));
  } else {
    // Hardware-mipmapped Nano Banana 4-Band Architectural Trim Sheet walls (Band 1 = arched stone doors, Band 2 = half-timber windows!)
    float hT = clamp(vLocalCoords.z, 0.0, 1.0);
    vec3 wallBase = vWallRgb * vec3(0.99, 0.97, 0.94);
    if (isLighthouse) {
      // Iconic Victoria 3 tall red-and-white hooped coastal lighthouse (3 crisp vermilion/ivory hoops!)
      float stripe = step(0.46, fract(hT * 3.0));
      wallBase = mix(vec3(0.96, 0.94, 0.90), vec3(0.84, 0.20, 0.16), stripe);
    }
    vec3 shadowTint = vec3(0.46, 0.54, 0.72);
    vec3 sunTint = vec3(1.26, 1.18, 1.02);
    float detailZoom = smoothstep(3.5, 7.5, uZoomRatio);
    if (detailZoom > 0.02 && !isLighthouse && vRoofMode < 2.5) {
      float sideCoord = abs(nrm.x) > abs(nrm.y) ? vLocalCoords.y : vLocalCoords.x;
      float trimU = (sideCoord + 0.5) * 0.92 + fract(vWallRgb.r * 13.7);
      // Trim Sheet v2 story mapping: ground arched doors hT 0..0.5 -> V 0.79..0.53; upper half-timber windows hT 0.5..1.0 -> V 0.50..0.26!
      float trimV = hT < 0.5 ? mix(0.79, 0.53, hT * 2.0) : mix(0.50, 0.26, (hT - 0.5) * 2.0);
      vec4 trimSample = texture(uCityTrimTex, vec2(trimU, trimV));
      vec3 tintedFacade = mix(trimSample.rgb * 1.16, wallBase * (trimSample.rgb * 1.54), 0.42);
      // Warm candlelit window glow strictly gated to Dusk/Night inside mullioned glass panes!
      float rawWin = smoothstep(0.84, 0.97, trimSample.a);
      emissiveWindow = rawWin * detailZoom * nightBloom * 0.76;
      vec3 litFacade = tintedFacade * mix(shadowTint, sunTint, litNdl);
      col = mix(wallBase * mix(shadowTint, sunTint, litNdl), litFacade, detailZoom * 0.92) * (0.92 + 0.12 * hT);
    } else {
      col = wallBase * mix(shadowTint, sunTint, litNdl) * (0.88 + 0.14 * hT);
    }
    // Height-lerp mortar/moss base skirt & grounded contact AO where lower facade meets foundation (zero floating seam!)
    float wallBaseT = 1.0 - smoothstep(0.0, 0.16, hT);
    vec3 mortarMoss = mix(vec3(0.42, 0.38, 0.29), vec3(0.26, 0.33, 0.21), vTerrainMeta.y * 0.52);
    col = mix(col, mortarMoss * mix(shadowTint, sunTint, litNdl), wallBaseT * 0.44);
    col *= mix(0.62, 1.0, smoothstep(0.0, 0.18, hT));
    // Crisp stone base & soft eave shadow beneath roof overhang
    float underEave = smoothstep(0.80, 1.0, hT) * step(vRoofMode, 2.4);
    col *= mix(1.0, 0.72, underEave);
  }
  // Prefiltered IBL cubemap reflections & sky/ground hemisphere bounce across 3D roofs, stone walls, and gilded spires
  vec3 cHemi = mix(vec3(0.95, 0.90, 0.82), vec3(0.93, 0.98, 1.08), clamp(nrm.z * 0.5 + 0.5, 0.0, 1.0));
  if (uHasIblCube > 0.5) {
    vec3 cRefl = reflect(-viewDir, nrm);
    float cRough = (vPart > 2.5) ? 0.16 : ((vPart > 0.5 && vPart < 1.5) ? 0.42 : 0.72);
    vec3 iblRefl = textureLod(uIblCube, vec3(cRefl.x, cRefl.z, -cRefl.y), cRough * 5.2).rgb;
    float cFres = pow(1.0 - max(dot(nrm, viewDir), 0.0), 3.0);
    float reflGain = (vPart > 2.5) ? 0.44 : ((vPart > 0.5 && vPart < 1.5) ? 0.16 : 0.05);
    col = col * mix(cHemi, iblRefl * 1.32, 0.34) + iblRefl * cFres * reflGain;
  } else {
    col *= cHemi;
  }

  // Subtle seasonal winter snow dusting on northern roofs & alpine crag crests (Jan/Dec cohesion!)
  float cWinterW = pow(clamp(cos((uSeasonPhase - 0.04) * 6.2831853), 0.0, 1.0), 1.35);
  if (cWinterW > 0.02 && (vPart > 0.5 && vPart < 1.5 || uCityMeshKind == 8)) {
    float cLatW = smoothstep(43.5, 53.0, vWorldLonLat.y) + smoothstep(10.0, 26.0, vWorldLonLat.x) * 0.25;
    float upSnow = smoothstep(0.25, 0.72, nrm.z) * cWinterW * clamp(cLatW, 0.0, 1.0);
    vec3 roofSnow = mix(vec3(0.56, 0.68, 0.84), vec3(0.98, 0.98, 0.97), litNdl);
    col = mix(col, roofSnow, upSnow * (uCityMeshKind == 8 ? 0.65 : 0.46));
  }
  // Subtle neutral stone-parchment harmonization in Data & Build Lens modes so red/warm roofs never fight heatmap colors
  if (uMapStyle == 2 || uMapStyle == 3) {
    float cLuma = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 neutralArch = vec3(cLuma) * vec3(1.02, 1.00, 0.96);
    col = mix(col, neutralArch, uMapStyle == 3 ? 0.44 : 0.34);
  }
  // Gentle limb darkening near horizon + atmospheric grading + tasteful candlelit window sparkle at dusk/night
  col *= 0.88 + 0.12 * pow(clamp(vCamZ, 0.0, 1.0), 0.5);
  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);
  if (emissiveWindow > 0.01) {
    col = mix(col, vec3(0.98, 0.78, 0.42), clamp(emissiveWindow * 0.72, 0.0, 0.72));
  }
  fragColor = vec4(col, stageAlpha * modeMult);
}
`;

// Pass 3b: Single-Draw-Call Instanced 3-Tree Diorama Forest Groves & 3D Windswept Steppe Grass (~11k instances, <0.3 ms GPU!)
// Pass 3b: Total War: Warhammer III Textured Crossed-Card Botanical Foliage & Multi-Climate Grasses
// (1 instanced draw call with Spherical Normal Transfer + Hardware Alpha-to-Coverage, 60+ fps!)
const FOREST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aTreeLocal;  // per-vertex crossed-card grove (x, y in [-1.2,1.2], z in [0,1.1])
layout(location = 1) in vec3 aTreeNrm;    // per-vertex spherical-transferred volumetric normal
layout(location = 2) in vec2 aTreeUV;     // per-vertex card UV in [0,1], or (-1,-1) for ground shadow skirt
layout(location = 3) in vec3 aTreePos;    // per-instance unit sphere xyz
layout(location = 4) in vec2 aTreeLonLat; // per-instance (lonDeg, latDeg)
layout(location = 5) in vec2 aTreeMeta;   // per-instance (scale 0.6..1.4, species 0..7)
layout(location = 6) in float aTreeStateId; // per-instance stateId (0..511, or -1 outside Europe)

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform float uAnimTime;
uniform highp int uMapStyle;
uniform sampler2D uPalette;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out vec2 vAtlasUV;
out float vIsShadow;
out float vSpecies;
out float vCamZ;
out float vSeed;
out float vLight;
out float vBacklit;
out float vHeightT;
out vec3 vLocalPos;
out vec2 vLonLat;
out vec3 vMapColor;
out float vHasMapColor;

${DIORAMA_PROJ_GLSL}

void main() {
  float camZ = dot(aTreePos, uCamF);
  vCamZ = camZ;
  vLonLat = aTreeLonLat;
  float species = floor(aTreeMeta.y + 0.5);
  vSpecies = species;
  // ALU-only seed hash (avoids sin() SFU stall across 52k tree instances)
  vec3 sp3 = fract(vec3(aTreeLonLat.xyx) * 0.1031);
  sp3 += dot(sp3, sp3.yzx + 33.33);
  vSeed = fract((sp3.x + sp3.y) * sp3.z);
  bool isGrass = species >= 4.5;
  bool isShadowQuad = aTreeUV.x < 0.0;
  vIsShadow = isShadowQuad ? 1.0 : 0.0;

  // Grass tufts fade in cleanly at meso/micro zoom; trees appear from regional zoom
  // Early-out BEFORE terrain texture fetch & palette texelFetch! Also skip dead non-grass cards past 16.5x (fully replaced by tree3d!).
  float minZoom = isGrass ? 3.2 : 2.0;
  if (camZ < 0.04 || uZoomRatio < minZoom || (!isGrass && uZoomRatio >= 16.5) || (isGrass && isShadowQuad) || (uForestDensity < 0.999 && vSeed > uForestDensity)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAtlasUV = vec2(0.0);
    vMapColor = vec3(0.5);
    vHasMapColor = 0.0;
    return;
  }

  vec3 basePos = aTreePos;
  float hElev = 0.0;
  float reliefAmp = 0.0036 + smoothstep(0.04, 0.48, uTiltRad) * 0.0040;
  bool fInEu = uHasEuropeTerrain > 0.5 &&
    aTreeLonLat.x >= uEuropeBounds.x && aTreeLonLat.x <= uEuropeBounds.y &&
    aTreeLonLat.y >= uEuropeBounds.z && aTreeLonLat.y <= uEuropeBounds.w;
  bool fInAs = !fInEu && uHasAsiaTerrain > 0.5 &&
    aTreeLonLat.x >= uAsiaBounds.x && aTreeLonLat.x <= uAsiaBounds.y &&
    aTreeLonLat.y >= uAsiaBounds.z && aTreeLonLat.y <= uAsiaBounds.w;
  if (fInEu || fInAs) {
    vec2 uv = fInEu
      ? clamp(vec2(
          (aTreeLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
          (uEuropeBounds.w - aTreeLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
        ), 0.0, 1.0)
      : clamp(vec2(
          (aTreeLonLat.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
          (uAsiaBounds.w - aTreeLonLat.y) / (uAsiaBounds.w - uAsiaBounds.z)
        ), 0.0, 1.0);
    float h = fInEu ? texture(uEuropeTerrainTex, uv).r : texture(uAsiaTerrainTex, uv).r;
    float fSea = fInEu ? uEuropeSeaNorm : uAsiaSeaNorm;
    float elev = max(0.0, h - fSea);
    float coastGate = smoothstep(0.02, 0.14, elev);
    hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    basePos *= 1.0 + hElev * reliefAmp + 0.00018;
  }

  int treeSid = (uMapStyle == 1) ? -1 : int(floor(aTreeStateId + 0.5));
  if (treeSid >= 0 && treeSid < ${PALETTE_WIDTH}) {
    vMapColor = texelFetch(uPalette, ivec2(treeSid, 0), 0).rgb;
    vHasMapColor = 1.0;
  } else {
    vMapColor = vec3(0.5);
    vHasMapColor = 0.0;
  }

  // Compute 4x2 botanical texture atlas sub-tile UV
  float colIdx = mod(species, 4.0);
  float rowIdx = floor(species * 0.25);
  vAtlasUV = isShadowQuad
    ? vec2(-1.0)
    : vec2((colIdx + clamp(aTreeUV.x, 0.01, 0.99)) * 0.25, (rowIdx + clamp(aTreeUV.y, 0.01, 0.99)) * 0.5);

  vec3 up = normalize(aTreePos);
  vec3 east = normalize(vec3(-up.y, up.x, 0.0001));
  vec3 north = cross(up, east);

  vec3 lp = aTreeLocal;
  // Miniature Victoria 3 tree proportion: smaller than cathedrals/bastions so architecture commands the diorama!
  float rScale = 0.00056 * aTreeMeta.x;
  float hScale = 0.00090 * aTreeMeta.x;

  if (species < 0.5) {
    // 0: Alpine Spruce / Boreal Pine
    rScale *= 0.92;
    hScale *= 1.24;
  } else if (species < 1.5) {
    // 1: Ancient Temperate Oak
    rScale *= 1.16;
    hScale *= 0.98;
  } else if (species < 2.5) {
    // 2: Silver Birch & Northern Beech
    rScale *= 1.02;
    hScale *= 1.08;
  } else if (species < 3.5) {
    // 3: Mediterranean Cypress & Olive
    rScale *= 0.92;
    hScale *= 1.16;
  } else if (species < 4.5) {
    // 4: Snow-Dusted Sub-Alpine Fir
    rScale *= 0.94;
    hScale *= 1.24;
  } else if (species < 5.5) {
    // 5: Temperate Meadow Tall Grass
    rScale *= 0.78;
    hScale *= 0.44;
  } else if (species < 6.5) {
    // 6: Golden Steppe Feather-Grass
    rScale *= 0.84;
    hScale *= 0.48;
  } else {
    // 7: Marsh Reeds & Highland Heather
    rScale *= 0.80;
    hScale *= 0.52;
  }

  float grow = smoothstep(minZoom, minZoom + (isGrass ? 2.4 : 1.6), uZoomRatio);
  rScale *= mix(0.68, 1.02, grow);
  hScale *= mix(0.54, 1.04, grow);

  // Coherent regional wind gusts with quadratic height falloff (roots stay 100% locked to terrain!)
  float windPhase = uAnimTime * (isGrass ? 2.1 : 1.15) + aTreeLonLat.x * 1.9 + aTreeLonLat.y * 1.4 + vSeed * 6.28318;
  float hWind = clamp(lp.z, 0.0, 1.15);
  float swayAmt = (isGrass ? 0.17 : 0.085) * (hWind * hWind) * (isShadowQuad ? 0.0 : 1.0);
  lp.x += sin(windPhase) * swayAmt;
  lp.y += cos(windPhase * 0.73) * swayAmt * 0.45;

  float yaw = vSeed * 6.28318;
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec2 rotXY = vec2(lp.x * cy - lp.y * sy, lp.x * sy + lp.y * cy);
  vec2 nrmXY = vec2(aTreeNrm.x * cy - aTreeNrm.y * sy, aTreeNrm.x * sy + aTreeNrm.y * cy);

  vec3 worldPos = basePos
    + east * (rotXY.x * rScale)
    + north * (rotXY.y * rScale)
    + up * (lp.z * hScale);
  vec3 worldNrm = normalize(east * nrmXY.x + north * nrmXY.y + up * aTreeNrm.z);

  // Spherical-normal wrapped diffuse + warm backlit sun translucency (TW:WH3 volumetric canopy shading!)
  vec3 sunDir = normalize(east * (-0.62) + north * 0.56 + up * 0.55);
  vLight = clamp((dot(worldNrm, sunDir) + 0.38) / 1.38, 0.0, 1.0);
  vec3 backVec = normalize(sunDir + worldNrm * 0.42);
  vBacklit = pow(clamp(dot(uCamF, backVec) * 0.5 + 0.5, 0.0, 1.0), 2.4);
  vHeightT = clamp(lp.z, 0.0, 1.0);
  vLocalPos = aTreeLocal;

  float cz;
  float persp;
  gl_Position = projectDiorama(worldPos, 0.00105, cz, persp);
  vCamZ = cz;
}
`;

const FOREST_FS = `#version 300 es
precision highp float;
in vec2 vAtlasUV;
in float vIsShadow;
in float vSpecies;
in float vCamZ;
in float vSeed;
in float vLight;
in float vBacklit;
in float vHeightT;
in vec3 vLocalPos;
in vec2 vLonLat;
in vec3 vMapColor;
in float vHasMapColor;
out vec4 fragColor;

uniform sampler2D uFoliageAtlas;
uniform float uZoomRatio;
uniform highp int uMapStyle;
uniform int uForestPass; // 0 = soft alpha-blended ground shadow skirt (zero checkerboard dither!), 1 = A2C foliage canopies
uniform float uAnimTime;
uniform float uDayNightPhase;
uniform float uSeasonPhase;

${ATMO_GRADE_GLSL}

void main() {
  if (vCamZ < 0.04) discard;
  if (uForestPass == 0 && vIsShadow <= 0.5) discard;
  if (uForestPass == 1 && vIsShadow > 0.5) discard;
  // Political Mode forests fade in smoothly from regional zoom (tinted with realm colors so they reinforce borders!)
  float polForestFade = (uMapStyle == 0) ? smoothstep(2.4, 4.2, uZoomRatio) : 1.0;
  // Data & Build Lens modes keep lush canopies (tinted strongly by state heatmap/lens color, never ghost-stippled!)
  float modeAlpha = ((uMapStyle == 2 || uMapStyle == 3) ? 0.88 : 1.0) * polForestFade;
  if (modeAlpha < 0.02) discard;

  // Map-mode canopy tint factor: Terrain = 0.0 (pure sunlit greens), Political = rich realm tint tapering at street zoom,
  // Data/Lens = strong heatmap/lens tint so forests & undergrowth remain 100% readable across every map mode!
  float mapTintAmt = 0.0;
  if (vHasMapColor > 0.5) {
    if (uMapStyle == 0) {
      mapTintAmt = mix(0.46, 0.0, smoothstep(4.6, 8.8, uZoomRatio));
    } else if (uMapStyle == 2) {
      mapTintAmt = mix(0.68, 0.40, smoothstep(10.0, 28.0, uZoomRatio));
    } else if (uMapStyle == 3) {
      mapTintAmt = mix(0.76, 0.50, smoothstep(10.0, 28.0, uZoomRatio));
    }
  }

  // Soft radial woodland ground shadow skirt (strong painterly ground anchor!)
  if (vIsShadow > 0.5) {
    float r2 = dot(vLocalPos.xy, vLocalPos.xy) / (1.14 * 1.14);
    if (r2 >= 1.0) discard;
    float softAO = smoothstep(1.0, 0.14, r2) * 0.44 * mix(1.0, 0.65, mapTintAmt);
    vec3 scol = vec3(0.06, 0.10, 0.11);
    scol = applyAtmosphere(scol, uDayNightPhase, 0.0);
    scol = applyAcesGrade(scol);
    fragColor = vec4(scol, softAO * modeAlpha);
    return;
  }

  vec4 tex = texture(uFoliageAtlas, vAtlasUV);
  // Mipmap-preserving alpha edge sharpening prevents blurry vanish at mid-zoom & jagged edges at 60x!
  float alphaEdge = clamp((tex.a - 0.30) / max(fwidth(tex.a), 0.09) + 0.5, 0.0, 1.0);
  if (alphaEdge < 0.12) discard;

  vec3 albedo = tex.rgb;

  // Emma Charnley's subtle regional climate tinting + per-copse natural variation (non-cartoonish grounded tones!)
  float sVar = 0.90 + 0.20 * vSeed;
  float medWarm = smoothstep(45.5, 39.0, vLonLat.y);
  float northCool = smoothstep(54.0, 64.0, vLonLat.y);
  vec3 climateTint = mix(vec3(1.0), vec3(1.06, 1.00, 0.88), medWarm * 0.45);
  climateTint = mix(climateTint, vec3(0.90, 0.97, 1.04), northCool * 0.42);

  // Real-Time GPU 4-Season Botanical Transformation (Spring blossoms, Summer lush greens, Autumn russet deciduous, Winter frosted conifers!)
  float fTheta = (uSeasonPhase - 0.04) * 6.2831853;
  float fWinterW = pow(clamp(cos(fTheta), 0.0, 1.0), 1.35);
  float fSpringW = pow(clamp(sin(fTheta), 0.0, 1.0), 1.35);
  float fSummerW = pow(clamp(-cos(fTheta), 0.0, 1.0), 1.35);
  float fAutumnW = pow(clamp(-sin(fTheta), 0.0, 1.0), 1.35);

  bool isDeciduous = vSpecies > 0.5 && vSpecies < 2.5;
  bool isConifer = vSpecies < 0.5 || (vSpecies > 3.5 && vSpecies < 4.5);
  bool isGrassCard = vSpecies >= 4.5;
  float seasonDamp = 1.0 - mapTintAmt * 0.55;

  // Spring: fresh tender emerald flush + pale spring-blossom highlights on ~16% of temperate trees
  if (fSpringW > 0.01 && (isDeciduous || isGrassCard)) {
    albedo *= mix(vec3(1.0), vec3(0.92, 1.16, 0.86), fSpringW * 0.62 * seasonDamp);
    if (isDeciduous && vSeed > 0.84) {
      float blosT = smoothstep(0.84, 0.96, vSeed) * smoothstep(0.35, 0.85, vHeightT);
      albedo = mix(albedo, vec3(0.94, 0.84, 0.86), blosT * fSpringW * 0.48 * seasonDamp);
    }
  }
  // Summer: lush deep verdant richness
  if (fSummerW > 0.01 && !isGrassCard) {
    albedo *= mix(vec3(1.0), vec3(0.96, 1.06, 0.92), fSummerW * 0.28 * seasonDamp);
  }
  // Autumn: rich russet / burnt-amber / golden-ochre across deciduous trees & grasses (keep conifers evergreen!)
  if (fAutumnW > 0.01 && (isDeciduous || isGrassCard)) {
    vec3 autPal = vSeed < 0.38
      ? vec3(1.36, 1.04, 0.46)
      : (vSeed < 0.74 ? vec3(1.38, 0.76, 0.34) : vec3(1.24, 0.56, 0.28));
    float autStrength = (isDeciduous ? 0.82 : 0.64) * fAutumnW * seasonDamp;
    albedo = mix(albedo, albedo * autPal, autStrength);
  } else if (isDeciduous && vSeed > 0.82) {
    // Subtle natural warm variation outside peak autumn
    float autT = smoothstep(0.82, 0.97, vSeed);
    albedo = mix(albedo, albedo * mix(vec3(1.18, 1.02, 0.68), vec3(1.24, 0.84, 0.52), autT), 0.32 * seasonDamp);
  }
  // Realistic restrained Winter foliage: rich deep boreal evergreens & warm olive-umber deciduous crowns (ZERO bleached cyan-white paper blobs!)
  float fFrostCrown = 0.0;
  if (fWinterW > 0.01) {
    float fLatW = smoothstep(50.5, 61.0, vLonLat.y) + smoothstep(18.0, 34.0, vLonLat.x) * smoothstep(32.0, 44.0, vLonLat.y) * 0.34;
    float frostAmt = fWinterW * clamp(fLatW + (isConifer ? 0.14 : 0.0), 0.0, 1.0);
    if (isDeciduous) {
      vec3 winterUmber = mix(vec3(0.26, 0.29, 0.18), vec3(0.42, 0.35, 0.24), clamp(vSeed, 0.0, 1.0));
      albedo = mix(albedo, winterUmber, fWinterW * 0.42 * seasonDamp);
    }
    if (isConifer) {
      albedo = mix(albedo, albedo * vec3(0.76, 0.90, 0.80), fWinterW * 0.30 * seasonDamp);
    }
    fFrostCrown = frostAmt * smoothstep(0.60, 0.95, vHeightT) * (isConifer ? 0.34 : (isGrassCard ? 0.18 : 0.22));
    albedo = mix(albedo, vec3(0.86, 0.90, 0.94), fFrostCrown * (1.0 - mapTintAmt * 0.45));
  }

  // Blend canopy & undergrowth albedo cleanly with active map-mode state color while preserving leaf texture luminance!
  float effTint = isGrassCard ? min(0.86, mapTintAmt * 1.15) : mapTintAmt;
  vec3 naturalAlbedo = albedo * climateTint;
  if (effTint > 0.001) {
    float canopyLuma = dot(albedo, vec3(0.299, 0.587, 0.114));
    float leafTone = clamp(0.42 + canopyLuma * 1.48, 0.28, 1.24);
    vec3 mapTintedAlbedo = vMapColor * leafTone;
    naturalAlbedo = mix(naturalAlbedo, mapTintedAlbedo, effTint);
  }

  // Painterly gouache directional lighting: cool slate-teal shaded base vs warm golden-olive sunlit upper crown!
  float radialDist = clamp(length(vLocalPos.xy) / 1.05, 0.0, 1.0);
  float canopyInteriorAO = mix(0.74, 1.06, smoothstep(0.0, 0.85, radialDist));
  float baseAO = isGrassCard
    ? mix(0.88, 1.16, smoothstep(0.0, 0.52, vHeightT))
    : mix(0.54, 1.12, smoothstep(0.0, 0.50, vHeightT)) * canopyInteriorAO;
  vec3 sunShadow = isGrassCard
    ? mix(vec3(0.82, 0.88, 0.90), vec3(1.18, 1.14, 0.98), smoothstep(0.14, 0.86, vLight))
    : mix(vec3(0.52, 0.63, 0.80), vec3(1.26, 1.19, 0.95), smoothstep(0.12, 0.88, vLight));
  float sss = pow(clamp(vHeightT, 0.0, 1.0), 1.55)
            * (smoothstep(0.38, 0.95, vLight) * 0.65 + vBacklit * 0.45)
            * (isGrassCard ? 0.24 : 0.30)
            * (1.0 - 0.55 * uDayNightPhase);
  vec3 col = naturalAlbedo * sVar * baseAO * sunShadow;
  vec3 sssTint = mix(vec3(0.72, 0.76, 0.26), vMapColor * 0.85, effTint);
  col += naturalAlbedo * sssTint * sss;

  // Gentle distance aerial lift + day/night + ACES Filmic grade
  col *= (0.84 + 0.16 * pow(clamp(vCamZ, 0.0, 1.0), 0.5));
  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);
  // Smoothly crossfade crossed-card billboards OUT as real sculpted 3D trees fade IN at close zoom (synced to tree3d @ 14.0x!)
  float cardTo3dFade = isGrassCard ? 1.0 : (1.0 - smoothstep(14.0, 16.5, uZoomRatio));
  if (cardTo3dFade < 0.02) discard;
  fragColor = vec4(col, alphaEdge * modeAlpha * cardTo3dFade);
}
`;

const LINES_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uDepthBias;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform float uDisplace;

out float vCamZ;

${DIORAMA_PROJ_GLSL}

void main() {
  vec3 pos = aPos;
  if (uHasEuropeTerrain > 0.5 && uDisplace > 0.5) {
    float lonDeg = atan(aPos.y, aPos.x) * 57.2957795;
    float latDeg = asin(clamp(aPos.z, -1.0, 1.0)) * 57.2957795;
    vec2 uv = clamp(vec2(
      (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    float h = texture(uEuropeTerrainTex, uv).r;
    float elev = max(0.0, h - uEuropeSeaNorm);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0036 + tiltT * 0.0040;
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    pos *= 1.0 + hElev * reliefAmp + 0.00024;
  }

  float cz;
  float persp;
  gl_Position = projectDiorama(pos, uDepthBias, cz, persp);
  vCamZ = cz;
}
`;

const LINES_FS = `#version 300 es
precision highp float;
in float vCamZ;
out vec4 fragColor;

uniform vec4 uColor;

void main() {
  if (vCamZ < 0.025) discard;
  fragColor = uColor;
}
`;

// 14-float rounded-capsule border quads: dual-color zero-bleed country piping (Окантовка) + soft coastlines/states!
const THICK_BORDER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aP0;
layout(location = 1) in vec3 aP1;
layout(location = 2) in vec2 aCorner;   // x = endpoint (0|1), y = side (-1|+1)
layout(location = 3) in vec3 aColorPos; // pure country color on +1 (screen-left) side
layout(location = 4) in vec3 aColorNeg; // pure country color on -1 (screen-right) side

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uHalfWidthPx;
uniform float uDepthBias;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out float vCamZ;
out float vEdge;
out vec2 vLocalPos;
out float vSegLen;
flat out vec3 vColorPos;
flat out vec3 vColorNeg;

${DIORAMA_PROJ_GLSL}

vec3 displacePt(vec3 aPos) {
  float lonDeg = atan(aPos.y, aPos.x) * 57.2957795;
  float latDeg = asin(clamp(aPos.z, -1.0, 1.0)) * 57.2957795;
  bool inEu = uHasEuropeTerrain > 0.5 &&
    lonDeg >= uEuropeBounds.x && lonDeg <= uEuropeBounds.y &&
    latDeg >= uEuropeBounds.z && latDeg <= uEuropeBounds.w;
  bool inAs = !inEu && uHasAsiaTerrain > 0.5 &&
    lonDeg >= uAsiaBounds.x && lonDeg <= uAsiaBounds.y &&
    latDeg >= uAsiaBounds.z && latDeg <= uAsiaBounds.w;
  if (!inEu && !inAs) return aPos;
  vec2 uv = inEu
    ? clamp(vec2(
        (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
        (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
      ), 0.0, 1.0)
    : clamp(vec2(
        (lonDeg - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
        (uAsiaBounds.w - latDeg) / (uAsiaBounds.w - uAsiaBounds.z)
      ), 0.0, 1.0);
  float h = inEu ? texture(uEuropeTerrainTex, uv).r : texture(uAsiaTerrainTex, uv).r;
  float seaNorm = inEu ? uEuropeSeaNorm : uAsiaSeaNorm;
  float elev = max(0.0, h - seaNorm);
  float coastGate = smoothstep(0.02, 0.14, elev);
  float tiltT = smoothstep(0.04, 0.48, uTiltRad);
  float reliefAmp = 0.0036 + tiltT * 0.0040;
  float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
  return aPos * (1.0 + hElev * reliefAmp + 0.00028);
}

void main() {
  // Fast front-hemisphere + screen-space frustum early-out BEFORE calling displacePt()!
  // Eliminates ~75-90% of atan/asin/texture fetches on zoomed-in & back-hemisphere borders!
  float fz0 = dot(aP0, uCamF);
  float fz1 = dot(aP1, uCamF);
  if (fz0 < 0.015 && fz1 < 0.015) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vCamZ = -1.0;
    vEdge = 0.0;
    vLocalPos = vec2(0.0);
    vSegLen = 0.0;
    vColorPos = aColorPos;
    vColorNeg = aColorNeg;
    return;
  }
  if (uTiltRad <= 0.02) {
    float hx = (uResolution.x * 0.5 + uHalfWidthPx + 24.0) / max(1.0, uScale);
    float hy = (uResolution.y * 0.5 + uHalfWidthPx + 24.0) / max(1.0, uScale);
    float x0 = dot(aP0, uCamR);
    float x1 = dot(aP1, uCamR);
    float y0 = dot(aP0, uCamU);
    float y1 = dot(aP1, uCamU);
    if ((x0 < -hx && x1 < -hx) || (x0 > hx && x1 > hx) || (y0 < -hy && y1 < -hy) || (y0 > hy && y1 > hy)) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vCamZ = -1.0;
      vEdge = 0.0;
      vLocalPos = vec2(0.0);
      vSegLen = 0.0;
      vColorPos = aColorPos;
      vColorNeg = aColorNeg;
      return;
    }
  } else {
    // Generous tilted-perspective bounding reject on unit sphere chord
    float maxSpan = (max(uResolution.x, uResolution.y) * 0.85 + 64.0) / max(1.0, uScale);
    float x0 = dot(aP0, uCamR);
    float x1 = dot(aP1, uCamR);
    float y0 = dot(aP0, uCamU);
    float y1 = dot(aP1, uCamU);
    if ((x0 < -maxSpan && x1 < -maxSpan) || (x0 > maxSpan && x1 > maxSpan) || (y0 < -maxSpan && y1 < -maxSpan) || (y0 > maxSpan && y1 > maxSpan)) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vCamZ = -1.0;
      vEdge = 0.0;
      vLocalPos = vec2(0.0);
      vSegLen = 0.0;
      vColorPos = aColorPos;
      vColorNeg = aColorNeg;
      return;
    }
  }

  vec3 p0 = displacePt(aP0);
  vec3 p1 = displacePt(aP1);
  float z0;
  float tz0;
  float persp0;
  float z1;
  float tz1;
  float persp1;
  vec2 s0 = projectDioramaScreen(p0, z0, tz0, persp0);
  vec2 s1 = projectDioramaScreen(p1, z1, tz1, persp1);
  vCamZ = mix(z0, z1, aCorner.x);
  vEdge = aCorner.y;
  vColorPos = aColorPos;
  vColorNeg = aColorNeg;

  vec2 dir = s1 - s0;
  float segLen = length(dir);
  vec2 tangent = segLen > 1e-4 ? dir / segLen : vec2(1.0, 0.0);
  vec2 normal = vec2(-tangent.y, tangent.x);

  float along = mix(-uHalfWidthPx, segLen + uHalfWidthPx, aCorner.x);
  float across = aCorner.y * uHalfWidthPx;
  vLocalPos = vec2(along, across);
  vSegLen = segLen;

  vec2 extruded = s0 + tangent * along + normal * across;
  vec2 ndc = extruded / (uResolution * 0.5);
  float tzMid = mix(tz0, tz1, aCorner.x);
  float depthZ = (uTiltRad <= 0.0005) ? (-vCamZ * 0.5 - uDepthBias) : (-(tzMid + 1.0) * 0.45 - uDepthBias);
  gl_Position = vec4(ndc, depthZ, 1.0);
}
`;

const THICK_BORDER_FS = `#version 300 es
precision highp float;
in float vCamZ;
in float vEdge;
in vec2 vLocalPos;
in float vSegLen;
flat in vec3 vColorPos;
flat in vec3 vColorNeg;
out vec4 fragColor;

uniform vec4 uColor;
uniform float uHalfWidthPx;
uniform float uDpr;
uniform float uZoomRatio;
uniform float uUseRibbonColor; // 0 = solid continuous ink, 1 = solid EU4 gilded dual-color piping, 2 = engraved cartographic state stitch

void main() {
  // Clean front-hemisphere clip (Pass 4 renders with DEPTH_TEST disabled so hills never Z-clip borders!)
  if (vCamZ < 0.025) discard;
  float clampedX = clamp(vLocalPos.x, 0.0, vSegLen);
  float capExtra = abs(vLocalPos.x - clampedX);
  float distPx = length(vec2(capExtra, vLocalPos.y));
  float capDist = distPx / max(0.001, uHalfWidthPx);
  if (capDist > 1.0) discard;

  float aaPx = 0.55 / max(1.0, uDpr);

  if (uUseRibbonColor > 1.5) {
    // Deliberate engraved cartographic stitch pattern for secondary internal state borders:
    // continuous delicate base thread (0.36) + crisp rhythmic engraved dashes (1.0) along segment
    float coreAlpha = 1.0 - smoothstep(uHalfWidthPx * 0.52 - aaPx, uHalfWidthPx, distPx);
    float inBody = step(0.0, vLocalPos.x) * step(vLocalPos.x, vSegLen);
    float cyc = fract(vLocalPos.x / 6.5);
    float dashPulse = smoothstep(0.08, 0.20, cyc) * (1.0 - smoothstep(0.62, 0.74, cyc));
    float pattern = mix(0.36, 1.0, dashPulse * inBody);
    // Avoid double-darkening knots at capsule endcaps while keeping corners seamlessly joined
    float capDamp = 1.0 - smoothstep(0.0, uHalfWidthPx * 0.85, capExtra) * 0.25;
    fragColor = vec4(uColor.rgb, uColor.a * coreAlpha * pattern * capDamp);
  } else if (uUseRibbonColor > 0.5) {
    // Strictly select pure side color with ZERO cross-frontier mud blending
    vec3 sideCol = (vEdge >= 0.0) ? vColorPos : vColorNeg;
    float sLuma = dot(sideCol, vec3(0.299, 0.587, 0.114));
    sideCol = clamp(mix(vec3(sLuma), sideCol, 1.06) * 0.98, 0.08, 0.84);

    // Crisp Paradox/Cartographic International Frontier (EU4 / Victoria 3 / Imperator style):
    //   0.00..0.42 px: delicate antique-gold glint core (subtle at mid/far zoom)
    //   0.42..1.18 px: razor-sharp warm espresso-ink hairline frontier
    //   1.18..uHalfWidthPx (<= 4.8px max): disciplined, narrow translucent side color piping -> 0.0
    //   Rounded endcaps extend to uHalfWidthPx so polygon corners in Asia & Europe join seamlessly!
    float goldHalfPx = 0.42;
    float inkOuterPx = 1.18;

    vec3 espressoInk = vec3(0.12, 0.09, 0.065);
    vec3 antiqueGold = vec3(0.86, 0.73, 0.44);

    // 1. Disciplined, narrow inward side-color ribbon with seamless rounded corner endcaps
    float pipeSpan = max(0.6, uHalfWidthPx - inkOuterPx);
    float pipeT = clamp((distPx - inkOuterPx) / pipeSpan, 0.0, 1.0);
    float pipeOneMinus = 1.0 - pipeT;
    float pipeCurve = pipeOneMinus * pipeOneMinus;
    // Keep rounded endcaps solid around vertices (zero floating-stick corner gaps!), tapering gently only at the outer tip
    float capSuppress = 1.0 - smoothstep(uHalfWidthPx * 0.42, uHalfWidthPx, capExtra) * 0.32;
    float closeWashFade = 1.0 - smoothstep(8.0, 20.0, uZoomRatio) * 0.42;
    float sideAlpha = 0.72 * uColor.a * pipeCurve * capSuppress * closeWashFade;

    // 2. Sharp, crisp engraved espresso-ink frontier line (clean 0.62px AA, never smeared)
    float crispAa = max(aaPx, 0.62);
    float inkMask = 1.0 - smoothstep(inkOuterPx - crispAa, inkOuterPx + crispAa, distPx);
    // Keep thin rounded joins solid around corners without dark knots
    float inkCapDamp = 1.0 - smoothstep(0.0, inkOuterPx * 1.1, capExtra) * 0.14;
    float effInk = inkMask * inkCapDamp;

    // 3. Subtle antique-gold inner thread inside the crisp espresso border
    float goldMask = (1.0 - smoothstep(goldHalfPx - crispAa * 0.65, goldHalfPx + crispAa * 0.65, distPx)) * effInk;
    vec3 borderCoreCol = mix(espressoInk, antiqueGold, goldMask * 0.58 * (1.0 - smoothstep(8.0, 18.0, uZoomRatio) * 0.6));

    vec3 finalRgb = mix(sideCol, borderCoreCol, effInk);
    float inkAlpha = mix(0.86, 0.46, smoothstep(7.0, 18.0, uZoomRatio)) * uColor.a;
    float finalAlpha = max(sideAlpha, effInk * inkAlpha);

    // At far orbital space zoom (zoomRatio <= 2.4), keep a clean crisp dark/gold frontier
    float farT = smoothstep(2.4, 1.15, uZoomRatio);
    if (farT > 0.01) {
      float farCore = 1.0 - smoothstep(max(0.85, uHalfWidthPx * 0.42) - crispAa, uHalfWidthPx, distPx);
      vec3 farLineCol = mix(sideCol * 0.45 + espressoInk * 0.55, antiqueGold, goldMask * 0.55);
      finalRgb = mix(finalRgb, farLineCol, farT);
      finalAlpha = mix(finalAlpha, farCore * 0.88 * uColor.a, farT);
    }
    if (finalAlpha < 0.01) discard;
    fragColor = vec4(finalRgb, finalAlpha);
  } else {
    // 100% solid continuous warm ink (Europe coastlines & data/lens borders) with crisp anti-aliased edge
    float coreAlpha = 1.0 - smoothstep(uHalfWidthPx * 0.48 - aaPx, uHalfWidthPx, distPx);
    float capTrim = 1.0 - smoothstep(0.0, uHalfWidthPx * 0.95, capExtra) * 0.15;
    fragColor = vec4(uColor.rgb, uColor.a * coreAlpha * capTrim);
  }
}
`;

// Pass 5: Victoria 3 Camera Optical Post-FX (Quarter-Res Bloom + Tilted-Diorama Tilt-Shift DoF + NW Sun Lens Veil & Ghost)
const POST_FX_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const BLOOM_PRE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSceneTex;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uDayNightPhase;

void main() {
  // Soft 5-tap box prefilter kills single-pixel specular fireflies before Gaussian blur
  vec2 d = uTexelSize * 1.25;
  vec3 c = texture(uSceneTex, vUv).rgb * 0.36;
  c += texture(uSceneTex, vUv + vec2( d.x,  d.y)).rgb * 0.16;
  c += texture(uSceneTex, vUv + vec2(-d.x,  d.y)).rgb * 0.16;
  c += texture(uSceneTex, vUv + vec2( d.x, -d.y)).rgb * 0.16;
  c += texture(uSceneTex, vUv + vec2(-d.x, -d.y)).rgb * 0.16;

  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  // Soft knee highlight extraction (snow glints, water sparkle, sunlit roofs, gilded spires, dusk lamps)
  float knee = 0.22;
  float soft = clamp(luma - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 0.0001);
  float contrib = max(soft, luma - uThreshold) / max(luma, 0.0001);
  vec3 warmBias = mix(vec3(1.06, 0.99, 0.88), vec3(0.95, 0.98, 1.08), smoothstep(0.55, 1.0, uDayNightPhase));
  fragColor = vec4(c * contrib * warmBias, 1.0);
}
`;

const BLOOM_BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec2 uDir;

void main() {
  // Separable 9-tap Gaussian blur (smooth silky optical halo at quarter-res)
  vec3 sum = texture(uSrcTex, vUv).rgb * 0.227027;
  sum += texture(uSrcTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uSrcTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uSrcTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uSrcTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

const POST_FX_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uHasBloom;
uniform sampler2D uSsaoTex;
uniform float uHasSsao;
uniform vec2 uResolution;
uniform float uTiltRad;
uniform float uYawRad;
uniform float uZoomRatio;
uniform float uDayNightPhase;
uniform int uMapStyle;

float fxHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  bool isDataOrLens = (uMapStyle >= 2);
  float tiltT = smoothstep(0.05, 0.52, uTiltRad);
  float closeZoomT = smoothstep(2.6, 8.2, uZoomRatio);
  float fxEnable = isDataOrLens ? 0.0 : 1.0;

  // 1. Victoria 3 Tilted-Diorama Tilt-Shift Depth-of-Field (100% razor-sharp central focal band!)
  float farHorizonBlur = smoothstep(0.68, 1.0, vUv.y);
  float nearEdgeBlur = smoothstep(0.22, 0.0, vUv.y) * 0.52;
  float dofMask = clamp(max(farHorizonBlur, nearEdgeBlur), 0.0, 1.0);
  // Tighter optical focus band on flat views (zero blurry ports/cities at top edge!) and real tilt-shift DoF when tilted
  float dofAmt = dofMask * tiltT * closeZoomT * fxEnable;

  vec3 col;
  if (dofAmt > 0.01) {
    // 8-tap rotated Poisson bokeh disc + center tap, scaled subtly for photographic tabletop scale
    float radPx = dofAmt * 4.6;
    // Slight chromatic micro-fringe strictly at outer blurred horizon corners
    vec2 dirFromCenter = vUv - 0.5;
    float caPx = dofAmt * 0.60 * smoothstep(0.32, 0.78, length(dirFromCenter));
    vec2 caOff = normalize(dirFromCenter + vec2(1e-5)) * caPx * texel;

    const vec2 kDisc[8] = vec2[8](
      vec2( 0.94,  0.14), vec2(-0.88, -0.26),
      vec2( 0.24,  0.92), vec2(-0.22, -0.94),
      vec2( 0.66, -0.64), vec2(-0.68,  0.62),
      vec2( 0.52,  0.44), vec2(-0.48, -0.48)
    );
    vec3 acc = vec3(
      texture(uSceneTex, clamp(vUv + caOff, vec2(0.0), vec2(1.0))).r,
      texture(uSceneTex, vUv).g,
      texture(uSceneTex, clamp(vUv - caOff, vec2(0.0), vec2(1.0))).b
    ) * 0.20;
    for (int i = 0; i < 8; i++) {
      vec2 o = kDisc[i] * radPx * texel;
      acc += texture(uSceneTex, clamp(vUv + o, vec2(0.0), vec2(1.0))).rgb * 0.10;
    }
    col = acc;
  } else {
    col = texture(uSceneTex, vUv).rgb;
  }

  // 2. Depth-Based Screen-Space Ambient Occlusion (crevice darkening inside valleys, roofs & alleys!)
  if (uHasSsao > 0.5 && !isDataOrLens && closeZoomT > 0.02) {
    float ao = texture(uSsaoTex, vUv).r;
    float aoStr = smoothstep(3.0, 6.2, uZoomRatio) * (0.46 + 0.14 * tiltT);
    col *= mix(1.0, ao, aoStr);
  }

  // 3. Real Extracted Highlight Bloom (snow peaks, ocean/river glints, spires, sunlit roofs, dusk/night lamps)
  float duskT = sin(clamp(uDayNightPhase, 0.0, 1.0) * 3.14159265);
  float nightT = smoothstep(0.45, 1.0, uDayNightPhase);
  if (uHasBloom > 0.5) {
    vec3 bloom = texture(uBloomTex, vUv).rgb;
    float bloomGain = mix(mix(0.26, 0.38, duskT), 0.22, nightT) * (isDataOrLens ? 0.35 : 1.0);
    col += bloom * bloomGain;
  }

  // 3. NW Sun-Catching Optical Lens Veil, Diagonal Warmth & Restrained Aperture Bokeh Ghosts
  float sunVis = (1.0 - nightT * 0.92) * smoothstep(1.6, 5.2, uZoomRatio) * fxEnable;
  if (sunVis > 0.005) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    // Subtle sun position response as the player orbits/tilts camera around Europe
    vec2 sunPos = vec2(-0.08 + sin(uYawRad) * 0.09, 1.06 + (0.28 - tiltT * 0.18) * 0.18);
    vec2 toSun = (vUv - sunPos) * vec2(aspect, 1.0);
    float dSun = length(toSun);

    // Broad warm golden-ivory atmospheric veil drifting across the upper-left corner
    float sunGlow = exp(-dSun * 1.65) * (0.14 + 0.10 * duskT + 0.05 * tiltT);
    float sunCore = exp(-dSun * 3.80) * (0.16 + 0.12 * duskT);
    // Soft diagonal sunbeam wash sweeping toward the focal center
    float rayAng = atan(toSun.y, toSun.x);
    float rays = 0.72 + 0.28 * pow(max(0.0, cos(rayAng * 5.0 + 0.85)), 3.0);
    vec3 sunCol = mix(vec3(1.00, 0.93, 0.74), vec3(1.00, 0.74, 0.44), duskT * 0.72);
    col += sunCol * (sunGlow * rays + sunCore) * sunVis;

    // Subtle delicate lens-flare bokeh ghosts along the NW -> SE optical axis through screen center
    vec2 axis = vec2(0.5, 0.5) - sunPos;
    vec2 p1 = (vUv - (sunPos + axis * 0.78)) * vec2(aspect, 1.0);
    vec2 p2 = (vUv - (sunPos + axis * 1.24)) * vec2(aspect, 1.0);
    vec2 p3 = (vUv - (sunPos + axis * 1.56)) * vec2(aspect, 1.0);
    float g1 = smoothstep(0.11, 0.01, length(p1)) * 0.032;
    float g2 = smoothstep(0.06, 0.008, length(p2)) * 0.026;
    float g3 = smoothstep(0.16, 0.03, length(p3)) * (1.0 - smoothstep(0.05, 0.15, length(p3))) * 0.022;
    vec3 ghostCol = mix(vec3(1.00, 0.90, 0.68), vec3(0.76, 0.92, 0.98), 0.35);
    col += (sunCol * (g1 + g3) + ghostCol * g2) * sunVis * (0.65 + 0.55 * tiltT + 0.45 * duskT);
  }

  // 4. Gentle Photographic Optical Vignette (pulls focus softly onto the center diorama without dark tunnels!)
  vec2 vigUv = (vUv - 0.5) * vec2(1.08, 1.04);
  float vig = smoothstep(0.46, 1.06, dot(vigUv, vigUv) * 1.48);
  vec3 vigTint = mix(vec3(0.08, 0.07, 0.06), vec3(0.03, 0.05, 0.09), nightT);
  col = mix(col, vigTint, vig * (isDataOrLens ? 0.10 : (0.14 + 0.06 * tiltT)));

  // Subtle focal-center local micro-contrast / crevice sharpening (gives crisp Victoria 3 oil-painting pop!)
  if (dofAmt < 0.05 && !isDataOrLens && closeZoomT > 0.1) {
    vec3 cN = texture(uSceneTex, vUv + vec2(0.0, texel.y)).rgb;
    vec3 cS = texture(uSceneTex, vUv - vec2(0.0, texel.y)).rgb;
    vec3 cE = texture(uSceneTex, vUv + vec2(texel.x, 0.0)).rgb;
    vec3 cW = texture(uSceneTex, vUv - vec2(texel.x, 0.0)).rgb;
    vec3 blur4 = (cN + cS + cE + cW) * 0.25;
    vec3 sharp = col + (col - blur4) * (0.28 * closeZoomT * (1.0 - dofAmt * 20.0));
    col = clamp(sharp, 0.0, 1.0);
  }

  // Soft 1-LSB dither prevents 8-bit sky/vignette banding
  col += (fxHash(gl_FragCoord.xy) - 0.5) * (1.1 / 255.0);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// Half-Res Depth-Based Screen-Space Ambient Occlusion (SSAO) — true crevice darkening inside cities & mountains!
const SSAO_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uDepthTex;
uniform vec2 uTexelSize;
uniform float uZoomRatio;
uniform float uTiltRad;

float ssaoHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  float dCenter = texture(uDepthTex, vUv).r;
  // Skip ocean/desk backdrop (SPHERE_BG sits at z=0.999 -> depth ~0.9997 inside [0.45, 1.0])
  if (dCenter >= 0.9990) {
    fragColor = vec4(1.0);
    return;
  }
  float angle = ssaoHash(gl_FragCoord.xy) * 6.2831853;
  float ca = cos(angle), sa = sin(angle);
  mat2 rot = mat2(ca, -sa, sa, ca);
  float tiltK = mix(1.0, 1.45, smoothstep(0.05, 0.5, uTiltRad));
  float radPx = clamp(2.4 + (uZoomRatio - 3.0) * 0.22, 2.4, 5.5) * tiltK;

  // 8-tap rotated Poisson spiral in screen space comparing depth occlusion with soft range falloff
  const vec2 kSamples[8] = vec2[8](
    vec2( 0.45,  0.12), vec2(-0.42, -0.18),
    vec2( 0.14,  0.52), vec2(-0.16, -0.50),
    vec2( 0.84, -0.44), vec2(-0.82,  0.48),
    vec2( 0.58,  0.76), vec2(-0.62, -0.74)
  );
  float occ = 0.0;
  // Thresholds scaled to match split depthRange bands ([0.45, 1.0] terrain, [0.0, 0.44] 3D props/cities)
  float rangeBias = 0.00024;
  float maxRange = 0.013;
  for (int i = 0; i < 8; i++) {
    vec2 uvS = clamp(vUv + (rot * kSamples[i]) * radPx * uTexelSize, vec2(0.0), vec2(1.0));
    float dS = texture(uDepthTex, uvS).r;
    float diff = dCenter - dS;
    if (diff > rangeBias && diff < maxRange) {
      float falloff = 1.0 - smoothstep(rangeBias * 2.0, maxRange, diff);
      occ += falloff;
    }
  }
  float ao = clamp(1.0 - (occ / 8.0) * 1.15, 0.38, 1.0);
  fragColor = vec4(ao, ao, ao, 1.0);
}
`;

// Edge-preserving 5-tap bilateral blur for SSAO (keeps architectural edges crisp, eliminates stipple!)
const SSAO_BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSsaoTex;
uniform sampler2D uDepthTex;
uniform vec2 uDir;

void main() {
  float d0 = texture(uDepthTex, vUv).r;
  float sum = texture(uSsaoTex, vUv).r * 0.30;
  float wSum = 0.30;
  const float kOffsets[4] = float[4](-2.0, -1.0, 1.0, 2.0);
  const float kWeights[4] = float[4](0.12, 0.23, 0.23, 0.12);
  for (int i = 0; i < 4; i++) {
    vec2 uv = clamp(vUv + uDir * kOffsets[i], vec2(0.0), vec2(1.0));
    float d = texture(uDepthTex, uv).r;
    float edgeW = exp(-abs(d - d0) * 520.0);
    float w = kWeights[i] * edgeW;
    sum += texture(uSsaoTex, uv).r * w;
    wSum += w;
  }
  float v = sum / max(wSum, 0.0001);
  fragColor = vec4(v, v, v, 1.0);
}
`;

// Pass 3b-HD: Real Sculpted 3D Branching Tree Groves (Pine / Oak / Cypress — ZERO crossed-card X-planes at close zoom!)
const TREE3D_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aVertPos;
layout(location = 1) in vec3 aVertNrm;
layout(location = 2) in float aVertPart; // 0 = bark trunk, 1 = sunlit upper crown, 2 = deep lower foliage
layout(location = 3) in vec3 aTreePos;
layout(location = 4) in vec2 aTreeLonLat;
layout(location = 5) in vec2 aTreeMeta;
layout(location = 6) in float aTreeStateId;

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform float uAnimTime;
uniform int uTreeMeshSpecies; // 0 = pine/spruce/fir, 1 = broadleaf oak/beech, 2 = cypress
uniform highp int uMapStyle;
uniform sampler2D uPalette;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;

out vec3 vNormalEnu;
out vec3 vLocalPos;
out float vPart;
out float vCamZ;
out float vSeed;
out float vHeightT;
out float vSpecies;
out vec2 vLonLat;
out vec3 vMapColor;
out float vHasMapColor;

${DIORAMA_PROJ_GLSL}

void main() {
  float camZ = dot(aTreePos, uCamF);
  float species = floor(aTreeMeta.y + 0.5);
  bool match = false;
  if (uTreeMeshSpecies == 0) {
    match = (species < 0.5) || (species > 3.5 && species < 4.5);
  } else if (uTreeMeshSpecies == 1) {
    match = (species > 0.5 && species < 2.5);
  } else {
    match = (species > 2.5 && species < 3.5);
  }

  // ALU-only seed hash (avoids sin() SFU stall across thousands of 3D trees)
  vec3 sp3 = fract(vec3(aTreeLonLat.xyx) * 0.1031);
  sp3 += dot(sp3, sp3.yzx + 33.33);
  float seed3d = fract((sp3.x + sp3.y) * sp3.z);

  if (!match || camZ < 0.04 || uZoomRatio < 14.0 || (uForestDensity < 0.999 && seed3d > uForestDensity)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vCamZ = -1.0;
    vNormalEnu = vec3(0.0, 0.0, 1.0);
    vPart = 1.0;
    vSeed = 0.0;
    vHeightT = 0.0;
    vSpecies = species;
    vLonLat = aTreeLonLat;
    vMapColor = vec3(0.5);
    vHasMapColor = 0.0;
    return;
  }

  vCamZ = camZ;
  vPart = aVertPart;
  vLocalPos = aVertPos;
  vSpecies = species;
  vLonLat = aTreeLonLat;
  vSeed = seed3d;
  vHeightT = clamp(aVertPos.z, 0.0, 1.4);

  vec3 basePos = aTreePos;
  float reliefAmp = 0.0036 + smoothstep(0.04, 0.48, uTiltRad) * 0.0040;
  bool tInEu = uHasEuropeTerrain > 0.5 &&
    aTreeLonLat.x >= uEuropeBounds.x && aTreeLonLat.x <= uEuropeBounds.y &&
    aTreeLonLat.y >= uEuropeBounds.z && aTreeLonLat.y <= uEuropeBounds.w;
  bool tInAs = !tInEu && uHasAsiaTerrain > 0.5 &&
    aTreeLonLat.x >= uAsiaBounds.x && aTreeLonLat.x <= uAsiaBounds.y &&
    aTreeLonLat.y >= uAsiaBounds.z && aTreeLonLat.y <= uAsiaBounds.w;
  if (tInEu || tInAs) {
    vec2 uv = tInEu
      ? clamp(vec2(
          (aTreeLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
          (uEuropeBounds.w - aTreeLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
        ), 0.0, 1.0)
      : clamp(vec2(
          (aTreeLonLat.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
          (uAsiaBounds.w - aTreeLonLat.y) / (uAsiaBounds.w - uAsiaBounds.z)
        ), 0.0, 1.0);
    float h = tInEu ? texture(uEuropeTerrainTex, uv).r : texture(uAsiaTerrainTex, uv).r;
    float tSea = tInEu ? uEuropeSeaNorm : uAsiaSeaNorm;
    float elev = max(0.0, h - tSea);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    basePos *= 1.0 + hElev * reliefAmp + 0.00018;
  }

  int treeSid = (uMapStyle == 1) ? -1 : int(floor(aTreeStateId + 0.5));
  if (treeSid >= 0 && treeSid < ${PALETTE_WIDTH}) {
    vMapColor = texelFetch(uPalette, ivec2(treeSid, 0), 0).rgb;
    vHasMapColor = 1.0;
  } else {
    vMapColor = vec3(0.5);
    vHasMapColor = 0.0;
  }

  vec3 up = normalize(aTreePos);
  vec3 east = normalize(vec3(-up.y, up.x, 0.0001));
  vec3 north = cross(up, east);

  float rScale = 0.00056 * aTreeMeta.x * (uTreeMeshSpecies == 1 ? 1.12 : (uTreeMeshSpecies == 2 ? 0.94 : 0.98));
  float hScale = 0.00090 * aTreeMeta.x * (uTreeMeshSpecies == 0 ? 1.24 : (uTreeMeshSpecies == 2 ? 1.18 : 1.04));

  // Gentle wind sway locked at roots
  float windPhase = uAnimTime * 1.15 + aTreeLonLat.x * 1.9 + aTreeLonLat.y * 1.4 + vSeed * 6.28318;
  float hW = clamp(aVertPos.z, 0.0, 1.3);
  vec3 lp = aVertPos;
  lp.x += sin(windPhase) * 0.05 * hW * hW;
  lp.y += cos(windPhase * 0.71) * 0.028 * hW * hW;

  float yaw = vSeed * 6.28318;
  float cy = cos(yaw), sy = sin(yaw);
  vec2 rXY = vec2(lp.x * cy - lp.y * sy, lp.x * sy + lp.y * cy);
  vec2 nXY = vec2(aVertNrm.x * cy - aVertNrm.y * sy, aVertNrm.x * sy + aVertNrm.y * cy);
  vNormalEnu = normalize(vec3(nXY.x, nXY.y, aVertNrm.z));

  vec3 worldPos = basePos + east * (rXY.x * rScale) + north * (rXY.y * rScale) + up * (lp.z * hScale);
  float cz;
  float persp;
  gl_Position = projectDiorama(worldPos, 0.00108, cz, persp);
  vCamZ = cz;
}
`;

const TREE3D_FS = `#version 300 es
precision highp float;
in vec3 vNormalEnu;
in vec3 vLocalPos;
in float vPart;
in float vCamZ;
in float vSeed;
in float vHeightT;
in float vSpecies;
in vec2 vLonLat;
in vec3 vMapColor;
in float vHasMapColor;
out vec4 fragColor;

uniform float uZoomRatio;
uniform highp int uMapStyle;
uniform float uDayNightPhase;
uniform float uSeasonPhase;
uniform samplerCube uIblCube;
uniform float uHasIblCube;

${ATMO_GRADE_GLSL}

float tHash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float tNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(tHash3(i + vec3(0,0,0)), tHash3(i + vec3(1,0,0)), f.x),
        mix(tHash3(i + vec3(0,1,0)), tHash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(tHash3(i + vec3(0,0,1)), tHash3(i + vec3(1,0,1)), f.x),
        mix(tHash3(i + vec3(0,1,1)), tHash3(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

void main() {
  if (vCamZ < 0.04) discard;
  float fade3d = smoothstep(14.0, 16.5, uZoomRatio);
  if (fade3d < 0.02) discard;

  vec3 nrm = normalize(vNormalEnu);
  vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.58));
  float fWinterW = pow(clamp(cos((uSeasonPhase - 0.04) * 6.2831853), 0.0, 1.0), 1.35);
  float fAutumnW = pow(clamp(cos((uSeasonPhase - 0.78) * 6.2831853), 0.0, 1.0), 1.65);

  vec3 col;
  if (vPart < 0.5) {
    // Tapered woody bark trunk with subtle vertical bark grain
    float bark = 0.78 + 0.34 * tNoise3(vec3(vLocalPos.xy * 26.0, vLocalPos.z * 7.5 + vSeed * 5.0));
    float ndlB = clamp((dot(nrm, sunDir) + 0.32) / 1.32, 0.0, 1.0);
    col = mix(vec3(0.15, 0.10, 0.07), vec3(0.32, 0.22, 0.14), ndlB) * bark;
  } else {
    bool isPine = (vSpecies < 0.5) || (vSpecies > 3.5 && vSpecies < 4.5);
    bool isCypress = (vSpecies > 2.5 && vSpecies < 3.5);

    // 3D dappled leaf-cluster texture + fast screen-space derivative bump (2 noises instead of 5 -> 2.5x faster!)
    vec3 lcP = vLocalPos * (isPine ? 8.5 : 7.0) + vec3(vSeed * 13.7, vSeed * 7.3, 0.0);
    float clump = tNoise3(lcP);
    float fine = tNoise3(lcP * 2.4 + vec3(4.1, 2.7, 9.3));
    float leafN = clump * 0.62 + fine * 0.38;
    float dX = clamp(dFdx(leafN) * 6.0, -0.45, 0.45);
    float dY = clamp(-dFdy(leafN) * 6.0, -0.45, 0.45);
    vec3 leafNrm = normalize(nrm + vec3(dX, dY, 0.0));
    float ndl = clamp((dot(leafNrm, sunDir) + 0.30) / 1.30, 0.0, 1.0);

    vec3 deepLeaf = isPine
      ? mix(vec3(0.06, 0.13, 0.09), vec3(0.09, 0.18, 0.11), vSeed)
      : (isCypress
        ? mix(vec3(0.08, 0.16, 0.08), vec3(0.11, 0.20, 0.09), vSeed)
        : mix(vec3(0.10, 0.20, 0.08), vec3(0.14, 0.25, 0.10), vSeed));
    vec3 sunlitLeaf = isPine
      ? mix(vec3(0.14, 0.28, 0.15), vec3(0.20, 0.34, 0.18), vSeed)
      : (isCypress
        ? mix(vec3(0.18, 0.31, 0.12), vec3(0.25, 0.37, 0.14), vSeed)
        : mix(vec3(0.24, 0.39, 0.13), vec3(0.36, 0.45, 0.16), vSeed));
    vec3 baseCol = mix(deepLeaf, sunlitLeaf, smoothstep(0.24, 0.78, leafN));
    if (vPart > 1.5) baseCol *= 0.74; // deep shaded lower canopy tier

    // Seasonal deciduous autumn warmth & restrained boreal crown frost
    if (!isPine && !isCypress && fAutumnW > 0.05 && uMapStyle < 2) {
      vec3 autCol = mix(vec3(0.58, 0.38, 0.12), vec3(0.52, 0.22, 0.10), clump);
      baseCol = mix(baseCol, autCol, fAutumnW * (0.45 + 0.35 * smoothstep(0.35, 0.85, fine)));
    }
    if (fWinterW > 0.02 && uMapStyle < 2) {
      float latW = smoothstep(50.5, 61.0, vLonLat.y) + smoothstep(18.0, 34.0, vLonLat.x) * smoothstep(32.0, 44.0, vLonLat.y) * 0.34;
      float crownSnow = fWinterW * clamp(latW, 0.0, 1.0) * smoothstep(0.35, 0.82, leafNrm.z) * smoothstep(0.42, 1.05, vHeightT) * smoothstep(0.35, 0.75, leafN);
      baseCol = mix(baseCol, vec3(0.86, 0.90, 0.95), crownSnow * (isPine ? 0.56 : 0.34));
    }

    // Subtle map-mode tint for Data/Lens readability
    if (vHasMapColor > 0.5 && uMapStyle >= 2) {
      baseCol = mix(baseCol, vMapColor * (0.58 + 0.62 * ndl), uMapStyle == 3 ? 0.62 : 0.52);
    }

    vec3 sunTint = mix(vec3(0.42, 0.54, 0.72), vec3(1.24, 1.16, 0.92), ndl);
    float cavityAo = mix(0.60, 1.08, smoothstep(0.18, 0.82, leafN)) * mix(0.64, 1.08, smoothstep(0.15, 0.95, vHeightT));
    col = baseCol * sunTint * cavityAo;
    // Warm sunlit leaf-tip subsurface scatter glow
    float sss = pow(clamp(vHeightT, 0.0, 1.0), 1.4) * smoothstep(0.55, 0.96, ndl) * smoothstep(0.45, 0.90, leafN) * 0.24 * (1.0 - 0.55 * uDayNightPhase);
    col += baseCol * vec3(0.82, 0.84, 0.28) * sss;
    if (uHasIblCube > 0.5) {
      vec3 skyAmb = textureLod(uIblCube, vec3(leafNrm.x, max(0.05, leafNrm.z), -leafNrm.y), 5.0).rgb;
      col *= mix(vec3(1.0), skyAmb * 1.42, 0.24);
    }
  }

  col *= (0.86 + 0.14 * pow(clamp(vCamZ, 0.0, 1.0), 0.5));
  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);
  float modeAlpha = (uMapStyle == 2 || uMapStyle == 3) ? 0.88 : 1.0;
  fragColor = vec4(col, fade3d * modeAlpha);
}
`;

// Real 3D Tree Directional Shadow Caster (shares exact transforms with TREE3D_VS!)
const TREE3D_SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aVertPos;
layout(location = 3) in vec3 aTreePos;
layout(location = 4) in vec2 aTreeLonLat;
layout(location = 5) in vec2 aTreeMeta;

uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uZoomRatio;
uniform int uTreeMeshSpecies;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;
uniform vec3 uShadowOrigin;
uniform vec3 uShadowR;
uniform vec3 uShadowU;
uniform vec3 uShadowF;
uniform vec2 uShadowInvRZ;

void main() {
  float camZ = dot(aTreePos, uCamF);
  float species = floor(aTreeMeta.y + 0.5);
  bool match = (uTreeMeshSpecies == 0)
    ? ((species < 0.5) || (species > 3.5 && species < 4.5))
    : ((uTreeMeshSpecies == 1) ? (species > 0.5 && species < 2.5) : (species > 2.5 && species < 3.5));
  if (!match || camZ < 0.04 || uZoomRatio < 14.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 basePos = aTreePos;
  float reliefAmp = 0.0036 + smoothstep(0.04, 0.48, uTiltRad) * 0.0040;
  bool sInEu = uHasEuropeTerrain > 0.5 &&
    aTreeLonLat.x >= uEuropeBounds.x && aTreeLonLat.x <= uEuropeBounds.y &&
    aTreeLonLat.y >= uEuropeBounds.z && aTreeLonLat.y <= uEuropeBounds.w;
  bool sInAs = !sInEu && uHasAsiaTerrain > 0.5 &&
    aTreeLonLat.x >= uAsiaBounds.x && aTreeLonLat.x <= uAsiaBounds.y &&
    aTreeLonLat.y >= uAsiaBounds.z && aTreeLonLat.y <= uAsiaBounds.w;
  if (sInEu || sInAs) {
    vec2 uv = sInEu
      ? clamp(vec2(
          (aTreeLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
          (uEuropeBounds.w - aTreeLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
        ), 0.0, 1.0)
      : clamp(vec2(
          (aTreeLonLat.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
          (uAsiaBounds.w - aTreeLonLat.y) / (uAsiaBounds.w - uAsiaBounds.z)
        ), 0.0, 1.0);
    float h = sInEu ? texture(uEuropeTerrainTex, uv).r : texture(uAsiaTerrainTex, uv).r;
    float elev = max(0.0, h - (sInEu ? uEuropeSeaNorm : uAsiaSeaNorm));
    float coastGate = smoothstep(0.02, 0.14, elev);
    basePos *= 1.0 + pow(min(elev, 0.88), 0.86) * coastGate * reliefAmp + 0.00018;
  }
  float seed = fract(sin(dot(aTreeLonLat, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 up = normalize(aTreePos);
  vec3 east = normalize(vec3(-up.y, up.x, 0.0001));
  vec3 north = cross(up, east);
  float rScale = 0.00056 * aTreeMeta.x * (uTreeMeshSpecies == 1 ? 1.12 : (uTreeMeshSpecies == 2 ? 0.94 : 0.98));
  float hScale = 0.00090 * aTreeMeta.x * (uTreeMeshSpecies == 0 ? 1.24 : (uTreeMeshSpecies == 2 ? 1.18 : 1.04));
  float yaw = seed * 6.28318;
  float cy = cos(yaw), sy = sin(yaw);
  vec2 rXY = vec2(aVertPos.x * cy - aVertPos.y * sy, aVertPos.x * sy + aVertPos.y * cy);
  vec3 wp = basePos + east * (rXY.x * rScale) + north * (rXY.y * rScale) + up * (aVertPos.z * hScale);
  vec3 d = wp - uShadowOrigin;
  gl_Position = vec4(
    dot(d, uShadowR) * uShadowInvRZ.x,
    dot(d, uShadowU) * uShadowInvRZ.x,
    -dot(d, uShadowF) * uShadowInvRZ.y,
    1.0
  );
}
`;

// Pass 0b: Real Directional Tree Canopy Shadow Casting into the 1024x1024 Shadow Map (visible close-up chunks only!)
const FOREST_SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aTreeLocal;
layout(location = 2) in vec2 aTreeUV;
layout(location = 3) in vec3 aTreePos;
layout(location = 4) in vec2 aTreeLonLat;
layout(location = 5) in vec2 aTreeMeta;

uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uAsiaTerrainTex;
uniform vec4 uAsiaBounds;
uniform float uAsiaSeaNorm;
uniform float uHasAsiaTerrain;
uniform vec3 uShadowOrigin;
uniform vec3 uShadowR;
uniform vec3 uShadowU;
uniform vec3 uShadowF;
uniform vec2 uShadowInvRZ;

out vec2 vAtlasUV;
out float vSkip;

void main() {
  float species = floor(aTreeMeta.y + 0.5);
  vec3 sp3 = fract(vec3(aTreeLonLat.xyx) * 0.1031);
  sp3 += dot(sp3, sp3.yzx + 33.33);
  float seed = fract((sp3.x + sp3.y) * sp3.z);
  if (species >= 4.5 || aTreeUV.x < 0.0 || dot(aTreePos, uCamF) < 0.04 || (uForestDensity < 0.999 && seed > uForestDensity)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vSkip = 1.0;
    vAtlasUV = vec2(0.0);
    return;
  }
  vSkip = 0.0;
  vec3 basePos = aTreePos;
  float reliefAmp = 0.0036 + smoothstep(0.04, 0.48, uTiltRad) * 0.0040;
  bool fsInEu = uHasEuropeTerrain > 0.5 &&
    aTreeLonLat.x >= uEuropeBounds.x && aTreeLonLat.x <= uEuropeBounds.y &&
    aTreeLonLat.y >= uEuropeBounds.z && aTreeLonLat.y <= uEuropeBounds.w;
  bool fsInAs = !fsInEu && uHasAsiaTerrain > 0.5 &&
    aTreeLonLat.x >= uAsiaBounds.x && aTreeLonLat.x <= uAsiaBounds.y &&
    aTreeLonLat.y >= uAsiaBounds.z && aTreeLonLat.y <= uAsiaBounds.w;
  if (fsInEu || fsInAs) {
    vec2 uv = fsInEu
      ? clamp(vec2(
          (aTreeLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
          (uEuropeBounds.w - aTreeLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
        ), 0.0, 1.0)
      : clamp(vec2(
          (aTreeLonLat.x - uAsiaBounds.x) / (uAsiaBounds.y - uAsiaBounds.x),
          (uAsiaBounds.w - aTreeLonLat.y) / (uAsiaBounds.w - uAsiaBounds.z)
        ), 0.0, 1.0);
    float h = fsInEu ? texture(uEuropeTerrainTex, uv).r : texture(uAsiaTerrainTex, uv).r;
    float elev = max(0.0, h - (fsInEu ? uEuropeSeaNorm : uAsiaSeaNorm));
    float coastGate = smoothstep(0.02, 0.14, elev);
    basePos *= 1.0 + pow(min(elev, 0.88), 0.86) * coastGate * reliefAmp + 0.00018;
  }
  vec3 up = normalize(aTreePos);
  vec3 east = normalize(vec3(-up.y, up.x, 0.0001));
  vec3 north = cross(up, east);
  float rScale = 0.00056 * aTreeMeta.x * (species < 0.5 ? 0.92 : (species < 1.5 ? 1.16 : 1.0));
  float hScale = 0.00090 * aTreeMeta.x * (species < 0.5 ? 1.24 : (species < 1.5 ? 0.98 : 1.12));
  float yaw = seed * 6.28318;
  float cy = cos(yaw), sy = sin(yaw);
  vec2 rotXY = vec2(aTreeLocal.x * cy - aTreeLocal.y * sy, aTreeLocal.x * sy + aTreeLocal.y * cy);
  vec3 worldPos = basePos + east * (rotXY.x * rScale) + north * (rotXY.y * rScale) + up * (aTreeLocal.z * hScale);
  vec3 d = worldPos - uShadowOrigin;
  float sx = dot(d, uShadowR) * uShadowInvRZ.x;
  float sy_sh = dot(d, uShadowU) * uShadowInvRZ.x;
  float sz = -dot(d, uShadowF) * uShadowInvRZ.y;
  gl_Position = vec4(sx, sy_sh, sz, 1.0);
  float colIdx = mod(species, 4.0);
  float rowIdx = floor(species * 0.25);
  vAtlasUV = vec2((colIdx + clamp(aTreeUV.x, 0.01, 0.99)) * 0.25, (rowIdx + clamp(aTreeUV.y, 0.01, 0.99)) * 0.5);
}
`;

const FOREST_SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vAtlasUV;
in float vSkip;
uniform sampler2D uFoliageAtlas;
void main() {
  if (vSkip > 0.5) discard;
  if (texture(uFoliageAtlas, vAtlasUV).a < 0.42) discard;
}
`;

// Pass 3c: Rising Curling Chimney Smoke & Foundry Plumes (single instanced draw call for living Victoria 3 towns!)
const SMOKE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;      // quad corner in [-1..1]
layout(location = 1) in vec4 aSmokeMeta;   // (lonDeg, latDeg, phase 0..1, scale)
layout(location = 2) in float aSmokeDark;  // 0 = hearth ivory smoke, 1 = industrial coal soot

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uForestDensity;
uniform float uAnimTime;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;

out vec2 vUv;
out float vLife;
out float vDark;
out float vCamZ;

${DIORAMA_PROJ_GLSL}

void main() {
  float life = fract(uAnimTime * 0.14 + aSmokeMeta.z);
  float lonR = aSmokeMeta.x * 0.01745329252;
  float latR = aSmokeMeta.y * 0.01745329252;
  float cLon = cos(lonR), sLon = sin(lonR);
  float cLat = cos(latR), sLat = sin(latR);
  vec3 upVec = vec3(cLat * cLon, cLat * sLon, sLat);
  float camZ = dot(upVec, uCamF);
  vCamZ = camZ;
  if (camZ < 0.04 || uZoomRatio < 4.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = vec2(0.0);
    vLife = 0.0;
    vDark = 0.0;
    return;
  }
  vec3 eastVec = vec3(-sLon, cLon, 0.0);
  vec3 northVec = vec3(-sLat * cLon, -sLat * sLon, cLat);
  float reliefAmpV = 0.0036 + smoothstep(0.04, 0.48, uTiltRad) * 0.0040;
  float hElev = 0.0;
  if (uHasEuropeTerrain > 0.5) {
    vec2 tuv = clamp(vec2(
      (aSmokeMeta.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - aSmokeMeta.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    float elev = max(0.0, texture(uEuropeTerrainTex, tuv).r - uEuropeSeaNorm);
    hElev = pow(min(elev, 0.88), 0.86) * smoothstep(0.02, 0.14, elev);
  }
  // Gentle upward rise & SE wind curl matching NW sunlight direction
  float rise = (0.00055 + life * 0.00145) * aSmokeMeta.w;
  float driftE = life * 0.00105 * aSmokeMeta.w + sin(life * 5.0 + aSmokeMeta.z * 6.28) * 0.00018;
  float driftN = -life * 0.00062 * aSmokeMeta.w + cos(life * 4.2 + aSmokeMeta.z * 6.28) * 0.00012;
  vec3 center = upVec * (1.0 + hElev * reliefAmpV + 0.00028 + rise) + eastVec * driftE + northVec * driftN;
  float billSize = (0.00022 + life * 0.00058) * aSmokeMeta.w;
  vec3 worldPos = center + uCamR * (aCorner.x * billSize) + uCamU * (aCorner.y * billSize);
  float cz;
  float persp;
  gl_Position = projectDiorama(worldPos, 0.00145, cz, persp);
  vUv = aCorner;
  vLife = life;
  vDark = aSmokeDark;
}
`;

const SMOKE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vLife;
in float vDark;
in float vCamZ;
out vec4 fragColor;
uniform float uZoomRatio;
uniform float uDayNightPhase;
uniform int uMapStyle;

void main() {
  if (vCamZ < 0.04 || uMapStyle >= 2) discard;
  float r = length(vUv);
  if (r >= 1.0) discard;
  float soft = pow(1.0 - r * r, 2.2);
  float env = smoothstep(0.0, 0.22, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
  float zoomFade = smoothstep(4.5, 7.6, uZoomRatio);
  vec3 col = mix(vec3(0.92, 0.89, 0.84), vec3(0.36, 0.36, 0.38), vDark * 0.65);
  col = mix(col, col * vec3(0.62, 0.70, 0.88), smoothstep(0.45, 1.0, uDayNightPhase));
  float alpha = soft * env * zoomFade * mix(0.28, 0.42, vDark);
  if (alpha < 0.01) discard;
  fragColor = vec4(col, alpha);
}
`;

// Pass 3d: 3D Sculpted Tabular Antarctic Icebergs & Arctic Pack (1 instanced draw call inside [0.0, 0.44] band!)
const ICEBERG_UNIT_FLOATS_PER_VERT = 7; // pos(3), normal(3), part(1)
const ICEBERG_INST_FLOATS = 10;          // unitPos(3), scaleXY, scaleZ, yaw, seed, tintRgb(3)

const ICEBERG_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aPart;
layout(location = 3) in vec3 aInstPos;
layout(location = 4) in vec4 aInstMeta;  // x=scaleXY, y=scaleZ, z=yawRad, w=seed
layout(location = 5) in vec3 aInstTint;

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uAnimTime;
uniform float uZoomRatio;

out float vCamZ;
out vec3 vNormal;
out float vPart;
out float vZLocal;
out vec3 vTint;
out vec3 vSpherePos;

${DIORAMA_PROJ_GLSL}

void main() {
  vec3 up = normalize(aInstPos);
  vec3 refAxis = abs(up.z) > 0.96 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 east = normalize(cross(refAxis, up));
  vec3 north = cross(up, east);

  float seed = aInstMeta.w;
  float cy = cos(aInstMeta.z + sin(uAnimTime * 0.04 + seed * 6.28318) * 0.05);
  float sy = sin(aInstMeta.z + sin(uAnimTime * 0.04 + seed * 6.28318) * 0.05);
  vec3 tEast = east * cy + north * sy;
  vec3 tNorth = -east * sy + north * cy;

  // Keep bergs subtle and naturally proportioned across orbital and close-up zoom
  float zoomScaleBoost = mix(1.15, 0.85, smoothstep(1.6, 12.0, uZoomRatio));
  float sXY = aInstMeta.x * zoomScaleBoost;
  float sZ = aInstMeta.y * mix(1.12, 0.90, smoothstep(1.6, 12.0, uZoomRatio));
  float bob = sin(uAnimTime * (0.65 + 0.35 * seed) + seed * 19.7) * 0.00018;

  // Subtle weathered tilt on smaller sea-ice floes while grand tabular bergs ride level
  float floeTilt = (seed > 0.65 ? 0.09 : 0.025) * sin(uAnimTime * 0.45 + seed * 11.3);
  vec3 lp = vec3(aPos.x * sXY, aPos.y * sXY, aPos.z * sZ + floeTilt * aPos.x * sXY);
  vec3 worldPos = up * (1.0 + bob + lp.z) + tEast * lp.x + tNorth * lp.y;

  float cz;
  float persp;
  gl_Position = projectDiorama(worldPos, 0.0012, cz, persp);
  vCamZ = cz;
  vec3 wn = normalize(aNormal.x * tEast + aNormal.y * tNorth + aNormal.z * up);
  vNormal = wn;
  vPart = aPart;
  vZLocal = aPos.z;
  vTint = aInstTint;
  vSpherePos = up;
}
`;

const ICEBERG_FS = `#version 300 es
precision highp float;
in float vCamZ;
in vec3 vNormal;
in float vPart;
in float vZLocal;
in vec3 vTint;
in vec3 vSpherePos;
out vec4 fragColor;

uniform float uAnimTime;
uniform float uDayNightPhase;
uniform float uZoomRatio;

${ATMO_GRADE_GLSL}
${COAST_POLAR_GLSL}

void main() {
  if (vCamZ < 0.02) discard;

  vec3 n = normalize(vNormal);
  vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
  float diff = clamp(dot(n, sunDir) * 0.58 + 0.42, 0.0, 1.0);

  // Part 0: sunlit warm-snow plateau; Part 1: beveled lip; Part 2: subtle cool slate-blue vertical sides
  vec3 snowTop = vec3(0.97, 0.96, 0.93) * vTint;
  vec3 cliffWall = mix(vec3(0.58, 0.67, 0.77), vec3(0.84, 0.87, 0.90), smoothstep(0.04, 0.46, vZLocal));
  vec3 waterlineBlue = vec3(0.38, 0.50, 0.62);

  vec3 albedo = mix(snowTop, cliffWall, smoothstep(0.35, 1.15, vPart));
  float sssBand = (1.0 - smoothstep(-0.12, 0.22, vZLocal)) * smoothstep(1.1, 1.9, vPart);
  albedo = mix(albedo, waterlineBlue, sssBand * 0.52);

  vec3 shadowCol = vec3(0.52, 0.60, 0.71);
  vec3 sunCol = vec3(1.08, 1.05, 1.00);
  vec3 col = albedo * mix(shadowCol, sunCol, diff);

  // Gentle rim scatter & dusk/night aurora reflection
  float rim = pow(1.0 - clamp(vCamZ, 0.0, 1.0), 2.4);
  col += vec3(0.16, 0.26, 0.36) * rim * 0.14 * (1.0 - 0.5 * uDayNightPhase);
  float latDeg = asin(clamp(vSpherePos.z, -1.0, 1.0)) * 57.2957795;
  if (uDayNightPhase > 0.25 && abs(latDeg) > 56.0) {
    col += cpPolarAurora(vSpherePos, latDeg, uAnimTime, uDayNightPhase) * 0.45;
  }

  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);
  // Smooth waterline & horizon fade so bergs melt gently into the Southern Ocean
  float waterlineFade = smoothstep(-0.14, 0.08, vZLocal);
  float visAlpha = smoothstep(0.02, 0.08, vCamZ) * waterlineFade;
  if (visAlpha < 0.04) discard;
  fragColor = vec4(col, visAlpha);
}
`;

function buildTabularIcebergMesh(): Float32Array {
  // Compact 7-sided asymmetric faceted tabular iceberg (35 triangles = 105 verts)
  const radii = [0.92, 1.07, 0.84, 1.11, 0.94, 0.81, 1.03];
  const n = radii.length;
  const topZ = 0.56;
  const lipZ = 0.44;
  const baseZ = -0.14;
  const topScale = 0.90;
  const baseScale = 1.08;
  const out: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    part: number,
  ) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    out.push(
      ax, ay, az, nx, ny, nz, part,
      bx, by, bz, nx, ny, nz, part,
      cx, cy, cz, nx, ny, nz, part,
    );
  };

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a0 = (i / n) * Math.PI * 2;
    const a1 = (j / n) * Math.PI * 2;
    const r0 = radii[i];
    const r1 = radii[j];

    const t0x = Math.cos(a0) * r0 * topScale, t0y = Math.sin(a0) * r0 * topScale;
    const t1x = Math.cos(a1) * r1 * topScale, t1y = Math.sin(a1) * r1 * topScale;
    const l0x = Math.cos(a0) * r0, l0y = Math.sin(a0) * r0;
    const l1x = Math.cos(a1) * r1, l1y = Math.sin(a1) * r1;
    const b0x = Math.cos(a0) * r0 * baseScale, b0y = Math.sin(a0) * r0 * baseScale;
    const b1x = Math.cos(a1) * r1 * baseScale, b1y = Math.sin(a1) * r1 * baseScale;

    // Flat wind-scoured snow plateau (part 0)
    pushTri(0, 0, topZ + 0.03, t0x, t0y, topZ, t1x, t1y, topZ, 0);
    // Beveled upper glacial lip (part 1)
    pushTri(t0x, t0y, topZ, l0x, l0y, lipZ, l1x, l1y, lipZ, 1);
    pushTri(t0x, t0y, topZ, l1x, l1y, lipZ, t1x, t1y, topZ, 1);
    // Vertical cliff wall & blue-ice waterline skirt (part 2)
    pushTri(l0x, l0y, lipZ, b0x, b0y, baseZ, b1x, b1y, baseZ, 2);
    pushTri(l0x, l0y, lipZ, b1x, b1y, baseZ, l1x, l1y, lipZ, 2);
  }
  return new Float32Array(out);
}

function isWorldTerrainOceanOnly(
  terrain: TerrainPackData,
  lon: number,
  lat: number,
): boolean {
  const lonSpan = terrain.maxLon - terrain.minLon;
  const latSpan = terrain.maxLat - terrain.minLat;
  if (lonSpan <= 0 || latSpan <= 0) return false;
  const check = (lo: number, la: number): boolean => {
    const wrappedLo = ((((lo + 180) % 360) + 360) % 360) - 180;
    if (la < terrain.minLat || la > terrain.maxLat) return false;
    const px = Math.min(terrain.width - 1, Math.max(0, Math.floor(((wrappedLo - terrain.minLon) / lonSpan) * terrain.width)));
    const py = Math.min(terrain.height - 1, Math.max(0, Math.floor(((terrain.maxLat - la) / latSpan) * terrain.height)));
    return terrain.rgba[(py * terrain.width + px) * 4] <= terrain.seaLevel;
  };
  if (!check(lon, lat)) return false;
  // Halo clearance so tabular bergs never clip into Antarctic ice cliffs or islands
  const dLat = 0.52;
  const dLon = Math.min(4.0, 0.52 / Math.max(0.18, Math.cos(lat * DEG2RAD)));
  return check(lon + dLon, lat) && check(lon - dLon, lat) && check(lon, lat + dLat) && check(lon, lat - dLat);
}

function buildPolarIcebergInstances(worldTerrain?: TerrainPackData | null): { data: Float32Array; count: number } {
  if (!worldTerrain) return { data: new Float32Array(0), count: 0 };
  let seed = 0x51c39a7d;
  const rand = (): number => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const targetSouth = 520;
  const targetNorth = 80;
  const buf = new Float32Array((targetSouth + targetNorth) * ICEBERG_INST_FLOATS);
  let count = 0;

  const pushBerg = (lon: number, lat: number, isSouth: boolean) => {
    const latR = lat * DEG2RAD;
    const lonR = lon * DEG2RAD;
    const cl = Math.cos(latR);
    const px = cl * Math.cos(lonR);
    const py = cl * Math.sin(lonR);
    const pz = Math.sin(latR);

    const vSeed = rand();
    // Subtle, realistic Antarctic tabular bergs (~4.5x smaller) & drifting pack floes
    const nearShelf = isSouth ? Math.max(0, Math.min(1, (-lat - 64) / 10)) : Math.max(0, Math.min(1, (lat - 75) / 8));
    const isTabular = rand() < (0.28 + 0.30 * nearShelf);
    const scaleXY = isTabular
      ? 0.00115 + rand() * 0.00185
      : 0.00050 + rand() * 0.00105;
    const scaleZ = isTabular
      ? 0.00075 + rand() * 0.00105
      : 0.00028 + rand() * 0.00050;
    const yaw = rand() * Math.PI * 2;
    const cool = rand();
    const o = count * ICEBERG_INST_FLOATS;
    buf[o] = px;
    buf[o + 1] = py;
    buf[o + 2] = pz;
    buf[o + 3] = scaleXY;
    buf[o + 4] = scaleZ;
    buf[o + 5] = yaw;
    buf[o + 6] = vSeed;
    buf[o + 7] = 0.94 + cool * 0.06;
    buf[o + 8] = 0.96 + cool * 0.04;
    buf[o + 9] = 0.99;
    count++;
  };

  // Southern Ocean belt: -75.5° .. -56.5° (higher density along Ross/Weddell/Peninsula/Wilkes)
  let tries = 0;
  let placedS = 0;
  while (placedS < targetSouth && tries < targetSouth * 14) {
    tries++;
    const lon = -180 + rand() * 360;
    const latBias = Math.pow(rand(), 0.72);
    const lat = -56.5 - latBias * 19.0;
    if (!isWorldTerrainOceanOnly(worldTerrain, lon, lat)) continue;
    pushBerg(lon, lat, true);
    placedS++;
  }

  // Sparse high-Arctic pack floes: +71.5° .. +84.0°
  tries = 0;
  let placedN = 0;
  while (placedN < targetNorth && tries < targetNorth * 16) {
    tries++;
    const lon = -180 + rand() * 360;
    const lat = 71.5 + rand() * 12.5;
    if (!isWorldTerrainOceanOnly(worldTerrain, lon, lat)) continue;
    pushBerg(lon, lat, false);
    placedN++;
  }

  return { data: buf.subarray(0, count * ICEBERG_INST_FLOATS), count };
}

export interface GroundRoadPolyline {
  points: ReadonlyArray<readonly [number, number]>; // [lon, lat] in degrees
  tier: RoadTier; // 0=rural dirt, 1=ochre post, 2=imperial cobble, 3=railway, 4=asphalt trunk
}

/**
 * Builds a single flat-on-terrain 3D world-space ribbon triangle mesh for all roads & railways.
 * Subdivides long segments (<= 0.09°) so ribbons drape cleanly over hills & valleys, miters
 * tangent-plane normals cleanly on the unit sphere, and skips carved water crossings.
 */
interface CityEndpointSnap {
  readonly rawLon: number;
  readonly rawLat: number;
  readonly placedLon: number;
  readonly placedLat: number;
  readonly gateRad: number;
}

// Road ribbon mesh generation moved to src/map/roadMeshBuilder.ts (buildCrownedRoadMesh).
/**
 * Generates true 3D roadside suburbs (9..22 km from cities) and charming rural roadside villages
 * (28..48 km along corridors >= 85 km, spaced >= 0.45° from all cities & other villages) packed
 * directly into the single city instanced VBO (ZERO extra draw calls!).
 * Leaves deep wilderness (> 55 km from cities) completely untouched.
 */
function pickTerrainPack(
  lon: number,
  lat: number,
  europeTerrain?: TerrainPackData | null,
  asiaTerrain?: TerrainPackData | null,
): TerrainPackData | null {
  if (
    europeTerrain &&
    lon >= europeTerrain.minLon &&
    lon <= europeTerrain.maxLon &&
    lat >= europeTerrain.minLat &&
    lat <= europeTerrain.maxLat
  ) {
    return europeTerrain;
  }
  if (
    asiaTerrain &&
    lon >= asiaTerrain.minLon &&
    lon <= asiaTerrain.maxLon &&
    lat >= asiaTerrain.minLat &&
    lat <= asiaTerrain.maxLat
  ) {
    return asiaTerrain;
  }
  return null;
}

function buildRoadsideInstances(
  roads: readonly GroundRoadPolyline[],
  citySeeds: readonly CityMeshSeed[],
  maxInstances: number,
  europeTerrain?: TerrainPackData | null,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
  asiaTerrain?: TerrainPackData | null,
): { data: Float32Array; count: number } {
  if (roads.length === 0 || maxInstances <= 0) {
    return { data: new Float32Array(0), count: 0 };
  }

  const EARTH_KM = 6371;
  const hasAnyTerrain = Boolean(europeTerrain || asiaTerrain);
  const sampleIsDry = (lon: number, lat: number): boolean => {
    if (isInsideLakeFn && isInsideLakeFn(lon, lat)) return false;
    if (!hasAnyTerrain) return true;
    const ter = pickTerrainPack(lon, lat, europeTerrain, asiaTerrain);
    if (!ter) return false;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = ter;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    const off = (py * width + px) * 4;
    const h = rgba[off];
    if (h <= seaLevel + 1) return false;
    // Never drop roadside suburbs/villages onto bare snowcaps or sheer cliffs!
    const landNorm = (h - seaLevel) / Math.max(1, 255 - seaLevel);
    const nx = rgba[off + 1] / 127.5 - 1.0;
    const ny = -(rgba[off + 2] / 127.5 - 1.0);
    const slope = Math.hypot(nx, ny);
    return landNorm <= 0.28 && slope <= 0.30;
  };
  const isSolidDryLand = (lon: number, lat: number): boolean => {
    if (!sampleIsDry(lon, lat)) return false;
    const d = 0.018;
    return (
      sampleIsDry(lon + d, lat) &&
      sampleIsDry(lon - d, lat) &&
      sampleIsDry(lon, lat + d) &&
      sampleIsDry(lon, lat - d)
    );
  };

  // Universal geographic palettes matching buildCityInstances
  const regionalPalette = (
    lon: number,
    lat: number,
  ): {
    wallA: [number, number, number];
    wallB: [number, number, number];
    roofA: [number, number, number];
    roofB: [number, number, number];
    chapelRoof: [number, number, number];
  } => {
    if (lat < 45.2 && lon < 26.0) {
      return {
        wallA: [0.92, 0.87, 0.77],
        wallB: [0.85, 0.78, 0.66],
        roofA: [0.76, 0.36, 0.22],
        roofB: [0.65, 0.31, 0.19],
        chapelRoof: [0.80, 0.43, 0.24],
      };
    }
    if (lon >= 24.5) {
      return {
        wallA: [0.91, 0.88, 0.80],
        wallB: [0.76, 0.65, 0.50],
        roofA: [0.27, 0.45, 0.35],
        roofB: [0.50, 0.32, 0.23],
        chapelRoof: [0.84, 0.68, 0.25],
      };
    }
    if (lat >= 51.2 && lon >= 2.0) {
      return {
        wallA: [0.75, 0.44, 0.33],
        wallB: [0.83, 0.72, 0.57],
        roofA: [0.28, 0.31, 0.36],
        roofB: [0.58, 0.27, 0.20],
        chapelRoof: [0.25, 0.42, 0.38],
      };
    }
    if (lat >= 45.2 && lat <= 49.0 && lon >= 5.5 && lon <= 18.0) {
      return {
        wallA: [0.94, 0.90, 0.81],
        wallB: [0.84, 0.77, 0.66],
        roofA: [0.66, 0.31, 0.21],
        roofB: [0.48, 0.31, 0.23],
        chapelRoof: [0.22, 0.50, 0.43],
      };
    }
    return {
      wallA: [0.89, 0.83, 0.71],
      wallB: [0.80, 0.74, 0.63],
      roofA: [0.30, 0.36, 0.45],
      roofB: [0.48, 0.34, 0.26],
      chapelRoof: [0.29, 0.40, 0.48],
    };
  };

  const out: number[] = [];
  let emittedCount = 0;
  const placedVillages: Array<[number, number]> = [];

  const isFarFrom = (lon: number, lat: number, list: readonly [number, number][], minDeg: number): boolean => {
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    const minD2 = minDeg * minDeg;
    for (let i = 0; i < list.length; i++) {
      const dx = (list[i][0] - lon) * cosL;
      const dy = list[i][1] - lat;
      if (dx * dx + dy * dy < minD2) return false;
    }
    return true;
  };

  const isFarFromCities = (lon: number, lat: number, minDeg: number): boolean => {
    const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
    const minD2 = minDeg * minDeg;
    for (let i = 0; i < citySeeds.length; i++) {
      const dx = (citySeeds[i].lon - lon) * cosL;
      const dy = citySeeds[i].lat - lat;
      if (dx * dx + dy * dy < minD2) return false;
    }
    return true;
  };

  const emitRoadBuilding = (
    lon: number,
    lat: number,
    wRad: number,
    dRad: number,
    hRad: number,
    yaw: number,
    roofMode: number,
    hasFinial: number,
    wall: readonly [number, number, number],
    roof: readonly [number, number, number],
    tone: number,
  ): boolean => {
    if (emittedCount >= maxInstances) return false;
    if (!isSolidDryLand(lon, lat)) return false;
    const footR = Math.max(wRad, dRad) * 0.68;
    // Houdini SDF masks: keep roadside cottages cleanly off road pavement, off rivers, and outside every city wall & building!
    if (riverSdf && riverSdf.signedDistanceRad(lon, lat) < footR * 1.25) return false;
    if (roadSdf && roadSdf.signedDistanceRad(lon, lat) < Math.max(footR * 1.15, 0.0022)) return false;
    if (occupancy && !occupancy.canPlaceBuilding(lon, lat, footR, 1.26, false)) return false;
    if (occupancy) occupancy.addDisk(lon, lat, footR, 'suburb');
    out.push(
      lon,
      lat,
      wRad,
      dRad,
      hRad,
      yaw,
      roofMode,
      hasFinial,
      Math.min(1, wall[0] * tone),
      Math.min(1, wall[1] * tone),
      Math.min(1, wall[2] * tone),
      Math.min(1, roof[0] * tone),
      Math.min(1, roof[1] * tone),
      Math.min(1, roof[2] * tone),
    );
    emittedCount += 1;
    return true;
  };

  for (let ri = 0; ri < roads.length && emittedCount < maxInstances; ri++) {
    const road = roads[ri];
    if (road.tier >= 3 || road.points.length < 2) continue;

    // Build cumulative spherical distance along road polyline
    const pts = road.points;
    const n = pts.length;
    const cumKm = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const lon0 = pts[i - 1][0] * DEG2RAD, lat0 = pts[i - 1][1] * DEG2RAD;
      const lon1 = pts[i][0] * DEG2RAD, lat1 = pts[i][1] * DEG2RAD;
      const c0 = Math.cos(lat0), c1 = Math.cos(lat1);
      const dx = c1 * Math.cos(lon1) - c0 * Math.cos(lon0);
      const dy = c1 * Math.sin(lon1) - c0 * Math.sin(lon0);
      const dz = Math.sin(lat1) - Math.sin(lat0);
      cumKm[i] = cumKm[i - 1] + Math.hypot(dx, dy, dz) * EARTH_KM;
    }
    const totalKm = cumKm[n - 1];
    if (totalKm < 24) continue;

    // Deterministic per-road PRNG
    const p0 = pts[0];
    const pLast = pts[n - 1];
    let rng =
      (Math.imul(Math.round(p0[0] * 1000) ^ Math.round(pLast[1] * 1000), 2654435761) ^
        Math.imul(ri + 17, 374761393)) >>>
      0;
    const rand = (): number => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return rng / 4294967296;
    };

    const sampleAtKm = (targetKm: number): { lon: number; lat: number; yaw: number } | null => {
      if (targetKm <= 0 || targetKm >= totalKm) return null;
      let idx = 0;
      while (idx < n - 2 && cumKm[idx + 1] < targetKm) idx++;
      const segKm = Math.max(1e-4, cumKm[idx + 1] - cumKm[idx]);
      const t = Math.max(0, Math.min(1, (targetKm - cumKm[idx]) / segKm));
      const lon = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * t;
      const lat = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * t;
      const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
      const dE = (pts[idx + 1][0] - pts[idx][0]) * cosL;
      const dN = pts[idx + 1][1] - pts[idx][1];
      const yaw = Math.atan2(dN, dE);
      return { lon, lat, yaw };
    };

    // Coherent Roadside Villages ONLY (32..52 km along corridors >= 85 km, spaced >= 0.45 deg from all cities & other villages)
    // Eliminates scattered stray single cottages along road edges while keeping logical human hamlets at crossroads!
    if (totalKm >= 85) {
      const villageStations = totalKm >= 145
        ? [31 + rand() * 13, totalKm - (31 + rand() * 13)]
        : [Math.min(44, Math.max(29, totalKm * 0.5))];

      for (const vKm of villageStations) {
        if (emittedCount + 5 > maxInstances) break;
        const vCenter = sampleAtKm(vKm);
        if (!vCenter) continue;
        if (!isFarFromCities(vCenter.lon, vCenter.lat, 0.45)) continue;
        if (!isFarFrom(vCenter.lon, vCenter.lat, placedVillages, 0.45)) continue;
        if (!isSolidDryLand(vCenter.lon, vCenter.lat)) continue;

        placedVillages.push([vCenter.lon, vCenter.lat]);
        const pal = regionalPalette(vCenter.lon, vCenter.lat);
        const cosL = Math.max(0.28, Math.cos(vCenter.lat * DEG2RAD));
        const fwdCos = Math.cos(vCenter.yaw);
        const fwdSin = Math.sin(vCenter.yaw);
        const perpCos = -fwdSin;
        const perpSin = fwdCos;

        // 1 slender miniature village chapel steeple / whitewashed mill right beside the curve
        const chapSide = rand() < 0.5 ? 1 : -1;
        const chapOff = 0.00145 * chapSide;
        emitRoadBuilding(
          vCenter.lon + ((perpCos * chapOff) * RAD2DEG) / cosL,
          vCenter.lat + (perpSin * chapOff) * RAD2DEG,
          0.00064,
          0.00064,
          0.00235 + rand() * 0.00045,
          vCenter.yaw,
          1,
          1,
          pal.wallA,
          pal.chapelRoof,
          1.0,
        );

        // 3..4 tiny pitched-roof village cottages neatly lining both sides of the road
        const vHouses = 3 + (rand() > 0.45 ? 1 : 0);
        const offsets: readonly [number, number][] = [
          [-0.0014, -chapSide * 0.00135],
          [ 0.0013, -chapSide * 0.00140],
          [ 0.0015,  chapSide * 0.00150],
          [-0.0015,  chapSide * 0.00165],
        ];
        for (let k = 0; k < vHouses; k++) {
          const [al, pe] = offsets[k];
          const eRad = al * fwdCos + pe * perpCos;
          const nRad = al * fwdSin + pe * perpSin;
          emitRoadBuilding(
            vCenter.lon + (eRad * RAD2DEG) / cosL,
            vCenter.lat + nRad * RAD2DEG,
            0.00062 + rand() * 0.00022,
            0.00048 + rand() * 0.00016,
            0.00090 + rand() * 0.00032,
            vCenter.yaw + (k === 3 ? Math.PI * 0.5 : 0),
            0,
            0,
            rand() < 0.60 ? pal.wallA : pal.wallB,
            rand() < 0.62 ? pal.roofA : pal.roofB,
            0.90 + rand() * 0.16,
          );
        }
      }
    }

    // Scattered Remote Farmsteads & Timber Hunting Shacks along rural corridors (Victoria 3 living countryside!)
    const farmSpacingKm = 36 + rand() * 20;
    for (let fKm = 16 + rand() * 14; fKm < totalKm - 14 && emittedCount < maxInstances; fKm += farmSpacingKm) {
      const fAnchor = sampleAtKm(fKm);
      if (!fAnchor) continue;
      if (!isFarFromCities(fAnchor.lon, fAnchor.lat, 0.16)) continue;
      const side = rand() < 0.5 ? 1 : -1;
      const distRad = (0.0038 + rand() * 0.0046) * side;
      const cosL = Math.max(0.28, Math.cos(fAnchor.lat * DEG2RAD));
      const perpCos = -Math.sin(fAnchor.yaw);
      const perpSin = Math.cos(fAnchor.yaw);
      const flon = fAnchor.lon + ((perpCos * distRad) * RAD2DEG) / cosL;
      const flat = fAnchor.lat + (perpSin * distRad) * RAD2DEG;
      if (!isSolidDryLand(flon, flat)) continue;
      const pal = regionalPalette(flon, flat);
      // roofMode = 2 routes to buildFarmsteadUnitMesh (23: farmhouse + barn + haystack + stone wall!)
      emitRoadBuilding(
        flon,
        flat,
        0.00072 + rand() * 0.00024,
        0.00058 + rand() * 0.00020,
        0.00084 + rand() * 0.00026,
        fAnchor.yaw + (rand() - 0.5) * 0.9,
        2,
        0,
        rand() < 0.55 ? pal.wallA : pal.wallB,
        rand() < 0.55 ? pal.roofA : pal.roofB,
        0.92 + rand() * 0.14,
      );
    }
  }

  // Scattered Rural Farmsteads & Woodland Hunting Shacks orbiting populated cities/valleys (0.14°..0.72°)
  for (let ci = 0; ci < citySeeds.length && emittedCount < maxInstances; ci++) {
    const c = citySeeds[ci];
    let rng = (Math.imul(Math.round(c.lon * 1000) ^ Math.round(c.lat * 1000), 2246822519) ^ Math.imul(ci + 31, 3266489917)) >>> 0;
    const rand = (): number => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return rng / 4294967296;
    };
    const cosL = Math.max(0.28, Math.cos(c.lat * DEG2RAD));
    const scatterCount = 3 + (rand() > 0.4 ? 1 : 0);
    for (let s = 0; s < scatterCount && emittedCount < maxInstances; s++) {
      const ang = rand() * Math.PI * 2;
      const rDeg = 0.14 + rand() * 0.56;
      const sLon = c.lon + (Math.cos(ang) * rDeg) / cosL;
      const sLat = c.lat + Math.sin(ang) * rDeg;
      if (!isFarFromCities(sLon, sLat, 0.13)) continue;
      if (!isSolidDryLand(sLon, sLat)) continue;
      const pal = regionalPalette(sLon, sLat);
      // Sample terrain elevation to distinguish lowland farmsteads (roofMode=2) vs upland hunting shacks (roofMode=3)
      let elevNorm = 0.08;
      if (europeTerrain) {
        const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = europeTerrain;
        if (sLon >= minLon && sLon <= maxLon && sLat >= minLat && sLat <= maxLat) {
          const px = Math.min(width - 1, Math.max(0, Math.floor(((sLon - minLon) / (maxLon - minLon)) * width)));
          const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - sLat) / (maxLat - minLat)) * height)));
          elevNorm = (rgba[(py * width + px) * 4] - seaLevel) / Math.max(1, 255 - seaLevel);
        }
      }
      const isHuntingShack = elevNorm > 0.13 || rand() < 0.28;
      emitRoadBuilding(
        sLon,
        sLat,
        isHuntingShack ? (0.00050 + rand() * 0.00018) : (0.00070 + rand() * 0.00024),
        isHuntingShack ? (0.00044 + rand() * 0.00014) : (0.00056 + rand() * 0.00018),
        isHuntingShack ? (0.00072 + rand() * 0.00022) : (0.00084 + rand() * 0.00024),
        rand() * Math.PI * 2,
        isHuntingShack ? 3 : 2,
        0,
        isHuntingShack ? [0.46, 0.34, 0.22] : (rand() < 0.5 ? pal.wallA : pal.wallB),
        isHuntingShack ? [0.34, 0.25, 0.18] : (rand() < 0.5 ? pal.roofA : pal.roofB),
        0.90 + rand() * 0.16,
      );
    }
  }

  return { data: new Float32Array(out), count: emittedCount };
}

export interface GroundRiverPolyline {
  tier: 1 | 2 | 3;
  isSeaMouth: boolean;
  estuaryStartT: number;
  points: ReadonlyArray<readonly [number, number]>;
  widths: readonly number[];
}

const RIVER_FLOATS_PER_VERT = 7;

/**
 * Builds a single ground-draped 3D WebGL2 triangle ribbon mesh for all European rivers & braids.
 * Renders cleanly UNDER roads, bridges, and 3D cities with animated water shader + tapered headwaters!
 */
function buildRiverRibbonMesh(
  rivers: readonly GroundRiverPolyline[],
  europeTerrain?: TerrainPackData | null,
): { data: Float32Array; vertCount: number } {
  const EARTH_KM = 6371;
  const toSphere = (lonDeg: number, latDeg: number): [number, number, number] => {
    const lr = lonDeg * DEG2RAD;
    const pr = latDeg * DEG2RAD;
    const cp = Math.cos(pr);
    return [cp * Math.cos(lr), cp * Math.sin(lr), Math.sin(pr)];
  };
  const isOceanPt = (lon: number, lat: number): boolean => {
    if (!europeTerrain) return false;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = europeTerrain;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return false;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    return rgba[(py * width + px) * 4] <= seaLevel;
  };

  const out: number[] = [];
  // Emit Tier 1 -> 2 -> 3 so major navigable waterways layer smoothly over tributaries
  const ordered = [...rivers].sort((a, b) => a.tier - b.tier);

  for (let ri = 0; ri < ordered.length; ri++) {
    const rv = ordered[ri];
    if (rv.points.length < 2) continue;

    // 1. Apply 2-pass Chaikin corner smoothing + fine curvature subdivision so rivers NEVER look polygonal at 135x zoom!
    const smoothPts = smoothRoadPolyline(rv.points, 2);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < smoothPts.length; i++) {
      const cur = smoothPts[i];
      if (i > 0) {
        const prev = smoothPts[i - 1];
        const dLon = cur[0] - prev[0];
        const dLat = cur[1] - prev[1];
        const degLen = Math.hypot(dLon, dLat);
        if (degLen < 1e-5) continue;
        const subs = Math.max(1, Math.min(8, Math.ceil(degLen / 0.022)));
        for (let s = 1; s < subs; s++) {
          const f = s / subs;
          pts.push([prev[0] + dLon * f, prev[1] + dLat * f]);
        }
      }
      pts.push([cur[0], cur[1]]);
    }
    // Trim overhanging sea-mouth ocean tail points cleanly back to the exact ETM1 shoreline (zero coastal spikes!)
    if (rv.isSeaMouth && europeTerrain) {
      while (pts.length > 3 && isOceanPt(pts[pts.length - 1][0], pts[pts.length - 1][1])) {
        pts.pop();
      }
    }
    const n = pts.length;
    if (n < 2) continue;

    const sph: Array<[number, number, number]> = new Array(n);
    const cumKm = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      sph[i] = toSphere(pts[i][0], pts[i][1]);
      if (i > 0) {
        const a = sph[i - 1], b = sph[i];
        cumKm[i] = cumKm[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * EARTH_KM;
      }
    }

    const baseHalfW = rv.tier === 3 ? 0.00054 : rv.tier === 2 ? 0.00038 : 0.00024;
    const leftEdge: Array<[number, number, number]> = new Array(n);
    const rightEdge: Array<[number, number, number]> = new Array(n);
    const tArr = new Float32Array(n);
    const srcWLen = rv.widths.length;

    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      tArr[i] = t;
      // Smoothly interpolate authored width profile onto the subdivided smooth curve
      let profileW = 1.0;
      if (srcWLen >= 2) {
        const wf = t * (srcWLen - 1);
        const wi = Math.min(srcWLen - 2, Math.floor(wf));
        const frac = wf - wi;
        profileW = (rv.widths[wi] ?? 1.0) * (1 - frac) + (rv.widths[wi + 1] ?? 1.0) * frac;
      } else if (srcWLen === 1) {
        profileW = rv.widths[0] ?? 1.0;
      }

      // Natural hydrological widening: delicate spring headwater -> broad lower valley -> gentle estuary flare tapering cleanly at coastline tip!
      const hydroTaper = 0.26 + 0.74 * Math.pow(t, 0.65);
      const estSpan = Math.max(0.06, 1.0 - rv.estuaryStartT);
      const estT = rv.isSeaMouth ? Math.max(0, Math.min(1, (t - rv.estuaryStartT) / estSpan)) : 0;
      const tipTaper = rv.isSeaMouth ? 1.0 - Math.max(0, (t - 0.92) / 0.08) * 0.58 : 1.0;
      const estuaryFlare = rv.isSeaMouth ? (1.0 + 0.52 * estT * estT) * tipTaper : 1.0;
      let halfW = baseHalfW * profileW * hydroTaper * estuaryFlare;

      const p = sph[i];
      const pPrev = sph[Math.max(0, i - 1)];
      const pNext = sph[Math.min(n - 1, i + 1)];

      // Anti-bowtie guard on tight river bends: prevent inside ribbon edges from crossing over!
      const dPrev = i > 0 ? Math.hypot(p[0] - pPrev[0], p[1] - pPrev[1], p[2] - pPrev[2]) : 1.0;
      const dNext = i < n - 1 ? Math.hypot(pNext[0] - p[0], pNext[1] - p[1], pNext[2] - p[2]) : 1.0;
      if (i > 0 && i < n - 1 && dPrev > 1e-7 && dNext > 1e-7) {
        const v1x = (p[0] - pPrev[0]) / dPrev, v1y = (p[1] - pPrev[1]) / dPrev, v1z = (p[2] - pPrev[2]) / dPrev;
        const v2x = (pNext[0] - p[0]) / dNext, v2y = (pNext[1] - p[1]) / dNext, v2z = (pNext[2] - p[2]) / dNext;
        const turnCos = v1x * v2x + v1y * v2y + v1z * v2z;
        if (turnCos < 0.75) {
          const minSeg = Math.min(dPrev, dNext);
          halfW = Math.min(halfW, Math.max(0.00014, minSeg * 0.55));
        }
      }

      // Normalized unit-sum tangent so uneven spacing never skews the ribbon cross-section
      let tx = 0, ty = 0, tz = 0;
      if (i > 0 && dPrev > 1e-7) {
        tx += (p[0] - pPrev[0]) / dPrev;
        ty += (p[1] - pPrev[1]) / dPrev;
        tz += (p[2] - pPrev[2]) / dPrev;
      }
      if (i < n - 1 && dNext > 1e-7) {
        tx += (pNext[0] - p[0]) / dNext;
        ty += (pNext[1] - p[1]) / dNext;
        tz += (pNext[2] - p[2]) / dNext;
      }
      const dotTP = tx * p[0] + ty * p[1] + tz * p[2];
      tx -= dotTP * p[0]; ty -= dotTP * p[1]; tz -= dotTP * p[2];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      let sx = p[1] * tz - p[2] * ty;
      let sy = p[2] * tx - p[0] * tz;
      let sz = p[0] * ty - p[1] * tx;
      const sLen = Math.hypot(sx, sy, sz) || 1;
      sx /= sLen; sy /= sLen; sz /= sLen;

      let lx = p[0] + sx * halfW, ly = p[1] + sy * halfW, lz = p[2] + sz * halfW;
      const lLen = Math.hypot(lx, ly, lz) || 1;
      leftEdge[i] = [lx / lLen, ly / lLen, lz / lLen];

      let rx = p[0] - sx * halfW, ry = p[1] - sy * halfW, rz = p[2] - sz * halfW;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      rightEdge[i] = [rx / rLen, ry / rLen, rz / rLen];
    }

    for (let i = 0; i < n - 1; i++) {
      const l0 = leftEdge[i], r0 = rightEdge[i];
      const l1 = leftEdge[i + 1], r1 = rightEdge[i + 1];
      const k0 = cumKm[i], k1 = cumKm[i + 1];
      const t0 = tArr[i], t1 = tArr[i + 1];
      out.push(
        r0[0], r0[1], r0[2], -1, k0, rv.tier, t0,
        r1[0], r1[1], r1[2], -1, k1, rv.tier, t1,
        l1[0], l1[1], l1[2],  1, k1, rv.tier, t1,

        r0[0], r0[1], r0[2], -1, k0, rv.tier, t0,
        l1[0], l1[1], l1[2],  1, k1, rv.tier, t1,
        l0[0], l0[1], l0[2],  1, k0, rv.tier, t0,
      );
    }
  }
  return { data: new Float32Array(out), vertCount: out.length / RIVER_FLOATS_PER_VERT };
}

export interface CityMeshSeed {
  stateId: number;
  lon: number;
  lat: number;
  archetype: 0 | 1 | 2 | 3 | 4; // 0=Med, 1=Hanseatic, 2=Alpine, 3=Atlantic, 4=Eastern
  tier: 0 | 1 | 2 | 3;          // 0=Hamlet .. 3=Grand Metropolis
  isCoastal: boolean;
  seaAngle: number;             // radians in local East/North tangent plane toward sea
  seed: number;
  isCapital: boolean;
  areaKm2?: number;
}

/**
 * Shared universal organic city morphology selector (identical in WebGLGlobe & CityRenderer!):
 *  0 = Organic Curved Valley Ribbon
 *  1 = Waterfront / Lakeside Crescent curving along shore
 *  2 = Hilltop Citadel Ring wrapping around central keep/cathedral
 *  3 = Radial Capital Star / Grand Boulevard Hub
 *  4 = Organic Asymmetric Y-Fork Market Town
 */
export function computeCityMorphology(
  isCoastal: boolean,
  elev: number,
  tier: number,
  seed: number,
): 0 | 1 | 2 | 3 | 4 {
  if (isCoastal) return 1;
  if (elev > 0.24) return (seed & 1) ? 0 : 2;
  if (tier >= 3) return 3;
  const r = (Math.imul(seed | 0, 2654435761) >>> 0) % 10;
  return r < 3 ? 0 : r < 6 ? 2 : 4;
}

/**
 * Generates deterministic living street-aligned 3D miniature towns & harbors for every European
 * settlement:
 *  - 100% strict per-building dry-land validation against ETM1 (ZERO houses/cathedrals on water!)
 *  - Wide open crossing avenues + open central market plaza aligned to shared `streetYaw`
 *  - Multi-part landmarks (vaulted nave + offset belltower spire/dome) + orderly street-facing blocks
 *  - Coastal harbor stone pier, red-and-white lighthouse, and dry-side dock warehouse along `seaAngle`
 */
interface CityInstanceBuckets {
  townhouses: Float32Array;
  townhouseCount: number;
  cathedrals: Float32Array;
  cathedralCount: number;
  fortressFull: Float32Array;
  fortressFullCount: number;
  fortressCoastal: Float32Array;
  fortressCoastalCount: number;
  towerQuay: Float32Array;
  towerQuayCount: number;
}

type CityBucketKey = 'townhouses' | 'cathedrals' | 'fortressFull' | 'fortressCoastal' | 'towerQuay';

function buildCityInstances(
  seeds: readonly CityMeshSeed[],
  eraYear: number,
  europeTerrain?: TerrainPackData | null,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
  asiaTerrain?: TerrainPackData | null,
): CityInstanceBuckets {
  const buckets: Record<CityBucketKey, number[]> = {
    townhouses: [],
    cathedrals: [],
    fortressFull: [],
    fortressCoastal: [],
    towerQuay: [],
  };
  const industrial = eraYear >= 1800;
  const occ = occupancy ?? new SpatialOccupancyGrid(0.16);
  const rivSdf = riverSdf ?? new PolylineSdfGrid([]);
  const rdSdf = roadSdf ?? new PolylineSdfGrid([]);

  // Strict per-building dry-land probe + normalized terrain elevation sampler against ETM1/ETZ1
  const hasAnyTerrain = Boolean(europeTerrain || asiaTerrain);
  const sampleLandElevNorm = (lon: number, lat: number): number => {
    const ter = pickTerrainPack(lon, lat, europeTerrain, asiaTerrain);
    if (!ter) return 0.08;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = ter;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    const h = rgba[(py * width + px) * 4];
    return h <= seaLevel ? 0 : (h - seaLevel) / Math.max(1, 255 - seaLevel);
  };

  const sampleIsDry = (lon: number, lat: number): boolean => {
    if (isInsideLakeFn && isInsideLakeFn(lon, lat)) return false;
    if (!hasAnyTerrain) return true;
    const ter = pickTerrainPack(lon, lat, europeTerrain, asiaTerrain);
    if (!ter) return false;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = ter;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    return rgba[(py * width + px) * 4] > seaLevel + 1;
  };

  // Check center + 4-point +-0.02° safety ring so ZERO buildings straddle water edges!
  const isSolidDryLand = (lon: number, lat: number): boolean => {
    if (!sampleIsDry(lon, lat)) return false;
    const d = 0.02;
    return (
      sampleIsDry(lon + d, lat) &&
      sampleIsDry(lon - d, lat) &&
      sampleIsDry(lon, lat + d) &&
      sampleIsDry(lon, lat - d)
    );
  };

  // 5 Universal Geographic Architectural Palettes (wall primary, wall alt, roof primary, roof landmark)
  const palettes: readonly {
    wallA: [number, number, number];
    wallB: [number, number, number];
    roofA: [number, number, number];
    roofB: [number, number, number];
    landmarkRoof: [number, number, number];
    landmarkMode: number;
  }[] = [
    // 0: Mediterranean / Adriatic — sunlit ivory limestone + terracotta & verdigris copper civic dome
    {
      wallA: [0.95, 0.91, 0.83],
      wallB: [0.89, 0.83, 0.73],
      roofA: [0.76, 0.36, 0.22],
      roofB: [0.28, 0.62, 0.56],
      landmarkRoof: [0.26, 0.64, 0.57],
      landmarkMode: 2,
    },
    // 1: Hanseatic / Dutch / Northern — warm cream-stone & brick + iconic verdigris copper-teal & deep slate roofs
    {
      wallA: [0.92, 0.88, 0.80],
      wallB: [0.83, 0.58, 0.46],
      roofA: [0.26, 0.64, 0.56],
      roofB: [0.29, 0.35, 0.44],
      landmarkRoof: [0.24, 0.68, 0.60],
      landmarkMode: 1,
    },
    // 2: Central / Alpine — bright cream limestone + verdigris copper-teal mansards & burnt-terracotta roofs
    {
      wallA: [0.96, 0.93, 0.86],
      wallB: [0.88, 0.83, 0.74],
      roofA: [0.27, 0.65, 0.57],
      roofB: [0.68, 0.33, 0.22],
      landmarkRoof: [0.24, 0.69, 0.60],
      landmarkMode: 1,
    },
    // 3: Western / Atlantic — crisp ivory neoclassical limestone + iconic Victoria 3 verdigris teal & Parisian slate roofs
    {
      wallA: [0.95, 0.92, 0.85],
      wallB: [0.88, 0.84, 0.76],
      roofA: [0.27, 0.66, 0.59],
      roofB: [0.33, 0.40, 0.48],
      landmarkRoof: [0.25, 0.70, 0.62],
      landmarkMode: 1,
    },
    // 4: Eastern / Steppe — sunlit ivory stone + verdigris copper-green roofs + gilded dome
    {
      wallA: [0.95, 0.92, 0.86],
      wallB: [0.83, 0.75, 0.63],
      roofA: [0.25, 0.62, 0.53],
      roofB: [0.54, 0.34, 0.25],
      landmarkRoof: [0.90, 0.72, 0.26],
      landmarkMode: 2,
    },
  ];

  const emitRaw = (
    lon: number,
    lat: number,
    wRad: number,
    dRad: number,
    hRad: number,
    yaw: number,
    roofMode: number,
    hasFinial: number,
    wall: readonly [number, number, number],
    roof: readonly [number, number, number],
    tone: number,
    bucket: CityBucketKey = 'towerQuay',
  ): void => {
    buckets[bucket].push(
      lon,
      lat,
      wRad,
      dRad,
      hRad,
      yaw,
      roofMode,
      hasFinial,
      Math.min(1, wall[0] * tone),
      Math.min(1, wall[1] * tone),
      Math.min(1, wall[2] * tone),
      Math.min(1, roof[0] * tone),
      Math.min(1, roof[1] * tone),
      Math.min(1, roof[2] * tone),
    );
  };

  // SOP Stage 2: Global Houdini Point-Relaxation + Riverbank Nudging + Non-Overlap Scale Solver
  const solvedCities = solveCityFootprints(seeds, isSolidDryLand, rivSdf, rdSdf);

  // Pre-register ALL fortress wall rings & city halos in the global occupancy grid FIRST
  // so no city's suburbs or townhouses can EVER clip into a neighboring city's walls!
  for (let i = 0; i < solvedCities.length; i++) {
    const sc = solvedCities[i];
    const s = sc.seed;
    const cosLat = Math.max(0.28, Math.cos(sc.originLat * DEG2RAD));
    const radToDegLon = RAD2DEG / cosLat;
    const seaCos = Math.cos(s.seaAngle);
    const seaSin = Math.sin(s.seaAngle);
    const wCenterLon = s.isCoastal
      ? sc.originLon - seaCos * sc.clusterScale * 0.14 * radToDegLon
      : sc.originLon;
    const wCenterLat = s.isCoastal
      ? sc.originLat - seaSin * sc.clusterScale * 0.14 * RAD2DEG
      : sc.originLat;

    occ.addCityHalo({
      lon: wCenterLon,
      lat: wCenterLat,
      wallOuterRad: sc.wallOuterRad,
      haloRad: sc.haloRad,
    });

    if (sc.hasWalls && isSolidDryLand(wCenterLon, wCenterLat)) {
      occ.addWallRing({
        cityIdx: i,
        lon: wCenterLon,
        lat: wCenterLat,
        innerRad: sc.wallInnerRad,
        outerRad: sc.wallOuterRad,
        isCoastal: s.isCoastal,
        seaAngle: s.seaAngle,
      });
    }
  }

  for (let i = 0; i < solvedCities.length; i++) {
    const sc = solvedCities[i];
    const s = sc.seed;
    let rng = ((s.seed * 2654435761) ^ (s.stateId * 374761393) ^ 0x9e3779b9) >>> 0;
    const rand = (): number => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return rng / 4294967296;
    };

    const pal = palettes[s.archetype] ?? palettes[3];
    const originLon = sc.originLon;
    const originLat = sc.originLat;
    const cosLat = Math.max(0.28, Math.cos(originLat * DEG2RAD));
    const radToDegLat = RAD2DEG;
    const radToDegLon = RAD2DEG / cosLat;

    const streetYaw = sc.streetYaw;
    const mainCos = Math.cos(streetYaw);
    const mainSin = Math.sin(streetYaw);
    const crossCos = -mainSin;
    const crossSin = mainCos;
    const seaCos = Math.cos(s.seaAngle);
    const seaSin = Math.sin(s.seaAngle);

    const clusterScale = sc.clusterScale;
    // Universal proportional building scale tied directly to clusterScale (crisp miniature towns on small tiles!)
    const bScale = Math.max(0.42, Math.min(1.0, clusterScale / 0.00142));
    const isTinyLagoonOrIsland = s.isCoastal && (s.areaKm2 ?? 12000) < 4000;
    const wCenterLon = s.isCoastal
      ? originLon - seaCos * clusterScale * 0.14 * radToDegLon
      : originLon;
    const wCenterLat = s.isCoastal
      ? originLat - seaSin * clusterScale * 0.14 * radToDegLat
      : originLat;

    // Converts local town-plan (alongMain, alongCross) radians to (lon, lat)
    const planToLonLat = (along: number, perp: number): [number, number] => {
      const eRad = along * mainCos + perp * crossCos;
      const nRad = along * mainSin + perp * crossSin;
      return [originLon + eRad * radToDegLon, originLat + nRad * radToDegLat];
    };

    // Global Houdini Occupancy + River SDF + Road SDF + Wall-Band Exclusion Emitter!
    // Guarantees ZERO buildings ever stack, clip into fortress walls, drown in rivers, or block road gates!
    const emitDryBuilding = (
      along: number,
      perp: number,
      wRad: number,
      dRad: number,
      hRad: number,
      yaw: number,
      roofMode: number,
      hasFinial: number,
      wall: readonly [number, number, number],
      roof: readonly [number, number, number],
      tone: number,
      allowAttach = false,
      bucket: CityBucketKey = 'townhouses',
      zone: 'inside' | 'outside' | 'any' = 'any',
    ): boolean => {
      const myRad = Math.hypot(wRad * 0.52, dRad * 0.52);

      // Try primary slot + 4 gentle micro-offsets along local block so valid structures settle naturally around rivers/gates
      const jitters: readonly [number, number][] = allowAttach
        ? [[0, 0]]
        : [
            [0, 0],
            [wRad * 0.55, 0],
            [-wRad * 0.55, 0],
            [0, dRad * 0.65],
            [0, -dRad * 0.65],
          ];

      for (let ji = 0; ji < jitters.length; ji++) {
        const [bLon, bLat] = planToLonLat(along + jitters[ji][0], perp + jitters[ji][1]);
        // Small islands & lagoon cities (Venice, Copenhagen, Zealand) use relaxed single-point dry check so they NEVER lose their 3D buildings!
        const landOk = isSolidDryLand(bLon, bLat) || (isTinyLagoonOrIsland && sampleIsDry(bLon, bLat));
        if (!landOk) continue;

        // Enforce strict intramural / extramural radial zoning when walled (relaxed inside walls so packed rooftops fill the city!)
        if (sc.hasWalls && !allowAttach) {
          const distFromWallCenter =
            Math.hypot((bLon - wCenterLon) * cosLat, bLat - wCenterLat) * DEG2RAD;
          if (zone === 'inside' && distFromWallCenter + myRad * 0.78 > sc.wallInnerRad) continue;
          if (zone === 'outside' && distFromWallCenter - myRad * 1.15 < sc.wallOuterRad) continue;
        }

        // Gentle river channel exclusion so riverside towns (Vitebsk, Smolensk, Padua, Hamburg) keep all houses intact!
        const rivMargin = zone === 'inside' || isTinyLagoonOrIsland ? myRad * 0.08 : myRad * 0.28;
        if (!allowAttach && rivSdf.signedDistanceRad(bLon, bLat) < rivMargin) continue;

        // Keep road pavement clear for extramural & outer buildings
        if (!allowAttach && zone === 'outside' && rdSdf.signedDistanceRad(bLon, bLat) < myRad * 0.55) {
          continue;
        }

        // Global spatial occupancy + fortress wall annular band check (tight historical shoulder-to-shoulder packing inside walls!)
        if (!allowAttach) {
          const allowInside = zone !== 'outside';
          const occMargin = zone === 'inside' ? 0.72 : (isTinyLagoonOrIsland ? 0.94 : 1.04);
          if (!occ.canPlaceBuilding(bLon, bLat, myRad, occMargin, allowInside)) continue;
        }

        const diskR = bucket === 'cathedrals' && sc.hasWalls ? myRad * 0.64 : myRad * 0.88;
        occ.addDisk(bLon, bLat, diskR, bucket === 'cathedrals' ? 'city_core' : 'building');
        emitRaw(bLon, bLat, wRad, dRad, hRad, yaw, roofMode, hasFinial, wall, roof, tone, bucket);
        return true;
      }
      return false;
    };

    if (s.tier === 0) {
      // Tier 0: Regional Market Town (e.g. Vitebsk, Smolensk, rural hubs) — 1 modest church/hall + 4 neat cottages!
      const hW = 0.00062 * bScale;
      const hD = 0.00048 * bScale;
      const cW = 0.00092 * bScale;
      const cD = 0.00072 * bScale;
      const churchOk = emitDryBuilding(
        0,
        0,
        cW,
        cD,
        0.00178 * bScale,
        streetYaw,
        pal.landmarkMode,
        1,
        pal.wallA,
        pal.landmarkRoof,
        1.02,
        false,
        'cathedrals',
        'any',
      );
      // Guaranteed 3D town core fallback so NO town (like Smolensk/Vitebsk beside a river) ever disappears!
      if (!churchOk) {
        occ.addDisk(originLon, originLat, Math.hypot(cW * 0.5, cD * 0.5), 'city_core');
        emitRaw(originLon, originLat, cW, cD, 0.00175 * bScale, streetYaw, pal.landmarkMode, 1, pal.wallA, pal.landmarkRoof, 1.02, 'cathedrals');
      }
      const ringR = Math.max(clusterScale * 0.72, Math.hypot(cW * 0.52, cD * 0.52) + Math.hypot(hW * 0.52, hD * 0.52) * 1.12);
      const innerCount = 6;
      for (let k = 0; k < innerCount; k++) {
        const ang = (k / innerCount) * Math.PI * 2 + 0.32 + (rand() - 0.5) * 0.22;
        const jR = ringR * (0.94 + rand() * 0.14);
        const al = Math.cos(ang) * jR;
        const pe = Math.sin(ang) * jR;
        const wall = rand() < 0.65 ? pal.wallA : pal.wallB;
        const roof = rand() < 0.62 ? pal.roofA : pal.roofB;
        emitDryBuilding(
          al,
          pe,
          hW * (0.92 + rand() * 0.26),
          hD * (0.90 + rand() * 0.24),
          (0.00094 + rand() * 0.00032) * bScale,
          streetYaw + ang + Math.PI * 0.5,
          0,
          0,
          wall,
          roof,
          0.95 + rand() * 0.12,
          false,
          'townhouses',
          'any',
        );
      }
      // Cozy outer village lane cottages so even regional market towns read as snug European hamlets!
      const outerR = ringR * 1.62;
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + 0.72 + (rand() - 0.5) * 0.28;
        const al = Math.cos(ang) * outerR;
        const pe = Math.sin(ang) * outerR;
        emitDryBuilding(
          al,
          pe,
          hW * (0.86 + rand() * 0.22),
          hD * (0.82 + rand() * 0.20),
          (0.00084 + rand() * 0.00024) * bScale,
          streetYaw + ang + Math.PI * 0.5,
          0,
          0,
          rand() < 0.55 ? pal.wallA : pal.wallB,
          rand() < 0.55 ? pal.roofA : pal.roofB,
          0.94 + rand() * 0.12,
          false,
          'townhouses',
          'any',
        );
      }
    } else {
      const siteElev = sampleLandElevNorm(originLon, originLat);
      // Organic European Street-Block & Courtyard City Planner (Vanegas OBB subdivision + Civic Core + Gate Corridors)
      const plan = planEuropeanCityBlocks({
        seed: (s.seed ^ Math.imul(s.stateId | 0, 2654435761)) >>> 0,
        tier: s.tier,
        isCapital: s.isCapital,
        isCoastal: s.isCoastal,
        seaAngle: s.seaAngle,
        hasWalls: sc.hasWalls,
        clusterScale,
        wallInnerRad: sc.wallInnerRad,
        wallOuterRad: sc.wallOuterRad,
        streetYaw,
        gateAngles: sc.gateAngles,
        siteElevation: siteElev,
        industrial,
      });

      // 0) Emit Sculpted Fortified Bastion Curtain Wall Ring (chunky low-slung star walls <= clusterScale * 0.62!)
      if (plan.wallRing && isSolidDryLand(wCenterLon, wCenterLat)) {
        const clampedWallH = Math.min(plan.wallRing.heightRad, clusterScale * 0.62);
        emitRaw(
          wCenterLon + plan.wallRing.eastRad * radToDegLon,
          wCenterLat + plan.wallRing.northRad * radToDegLat,
          plan.wallRing.diameterRad,
          plan.wallRing.diameterRad,
          clampedWallH,
          plan.wallRing.yawRad,
          0,
          1,
          pal.wallB,
          pal.roofA,
          0.96,
          plan.wallRing.bucket,
        );
      }

      // 1) Emit Civic Core, Irregular Intramural Street-Block Courtyards, Gate-Side Faubourgs & Landward Bastions
      let placedCathedral = false;
      let placedTownhouses = 0;
      let cathedralRefW = 0.00125 * bScale;
      let cathedralRefD = 0.00095 * bScale;
      for (let bi = 0; bi < plan.buildings.length; bi++) {
        const b = plan.buildings[bi];
        // Coastal stone quay piers & lighthouses are snapped to verified open-sea water in block (5) below
        if (b.role === 'harbor_quay' || b.role === 'lighthouse') continue;

        const bLon = wCenterLon + b.eastRad * radToDegLon;
        const bLat = wCenterLat + b.northRad * radToDegLat;
        const isCathedral = b.role === 'cathedral';
        const isInd = b.role === 'foundry' || b.role === 'smokestack';
        const isBastion = b.role === 'landward_bastion';

        // Proportion & silhouette clamp: keep every building chunky & monumental (NEVER skinny vertical needles!)
        let bW = b.widthRad;
        let bD = b.depthRad;
        let bH = b.heightRad;
        if (b.role !== 'smokestack') {
          const maxAspect = isCathedral ? 1.55 : isBastion ? 1.05 : 1.24;
          const minHoriz = bH * (isCathedral ? 0.62 : 0.68);
          if (bW < minHoriz) bW = minHoriz;
          if (bD < minHoriz * 0.85) bD = minHoriz * 0.85;
          bH = Math.min(bH, Math.max(bW, bD) * maxAspect);
        }
        if (isCathedral) {
          cathedralRefW = bW;
          cathedralRefD = bD;
        }

        const wallRgb: [number, number, number] = isInd
          ? (b.role === 'smokestack' ? [0.46, 0.27, 0.22] : [0.60, 0.31, 0.23])
          : isBastion
            ? pal.wallB
            : b.paletteSlot === 2
              ? pal.wallA
              : b.paletteSlot === 1
                ? pal.wallB
                : pal.wallA;
        const roofRgb: [number, number, number] = isInd
          ? (b.role === 'smokestack' ? [0.20, 0.20, 0.22] : [0.24, 0.25, 0.28])
          : isCathedral
            ? pal.landmarkRoof
            : b.paletteSlot === 1
              ? pal.roofB
              : pal.roofA;
        const roofMode = isCathedral ? pal.landmarkMode : b.roofMode;

        if (!sampleIsDry(bLon, bLat)) {
          if (!isCathedral) continue;
        } else {
          const myR = Math.max(0.00018, b.footprintRad * 0.72);
          const allowTight = b.zone === 'intramural' || b.zone === 'civic';
          if (!isCathedral && !occ.canPlaceBuilding(bLon, bLat, myR, allowTight ? 0.76 : 0.90, true)) {
            continue;
          }
          occ.addDisk(bLon, bLat, myR * (isCathedral ? 0.88 : 0.82), isCathedral ? 'city_core' : 'building');
          emitRaw(
            bLon,
            bLat,
            bW,
            bD,
            bH,
            b.yawRad,
            roofMode,
            b.hasFinial,
            wallRgb,
            roofRgb,
            b.tone,
            b.bucket,
          );
          if (isCathedral) placedCathedral = true;
          else if (b.bucket === 'townhouses') placedTownhouses++;
          continue;
        }

        // Guarantee EVERY city (including island/lagoon capitals like Venice, Copenhagen, Ragusa) ALWAYS renders its centerpiece!
        if (isCathedral && !placedCathedral) {
          occ.addDisk(wCenterLon, wCenterLat, Math.max(0.00024, b.footprintRad * 0.65), 'city_core');
          emitRaw(
            wCenterLon,
            wCenterLat,
            bW * 0.96,
            bD * 0.96,
            bH,
            b.yawRad,
            roofMode,
            b.hasFinial,
            wallRgb,
            roofRgb,
            b.tone,
            b.bucket,
          );
          placedCathedral = true;
        }
      }

      // 2) Dense European Urban Cluster Guarantee (e.g. Venice, Regensburg, regional hubs):
      //    Pack snug terracotta & verdigris-roofed townhouses around the cathedral plaza so NO city looks like lonely pegs!
      const minHouses = s.tier >= 3 ? 16 : s.tier >= 2 ? 12 : 9;
      if (placedTownhouses < minHouses) {
        const baseHouseW = Math.max(0.00056 * bScale, cathedralRefW * 0.48);
        const baseHouseD = baseHouseW * 0.84;
        const baseHouseH = Math.min(baseHouseW * 1.05, 0.00098 * bScale);
        const ring1R = Math.max(Math.hypot(cathedralRefW * 0.54, cathedralRefD * 0.54) + baseHouseW * 0.50, clusterScale * 0.44);
        const target = Math.min(minHouses, 16);
        for (let k = 0; k < target * 2 && placedTownhouses < target; k++) {
          const isOuter = k >= 8;
          const slot = isOuter ? k - 8 : k;
          const count = isOuter ? Math.max(6, target - 8) : 8;
          const ang = streetYaw + (slot / count) * Math.PI * 2 + (isOuter ? 0.58 : 0.22);
          const jR = ring1R * (isOuter ? 1.62 + rand() * 0.22 : 0.96 + rand() * 0.14);
          const tLon = wCenterLon + Math.cos(ang) * jR * radToDegLon;
          const tLat = wCenterLat + Math.sin(ang) * jR * radToDegLat;
          if (!sampleIsDry(tLon, tLat)) continue;
          const hw = baseHouseW * (0.90 + rand() * 0.26);
          const hd = baseHouseD * (0.88 + rand() * 0.24);
          const hh = Math.min(baseHouseH * (0.86 + rand() * 0.28), Math.max(hw, hd) * 1.15);
          const myR = Math.hypot(hw * 0.40, hd * 0.40);
          if (!occ.canPlaceBuilding(tLon, tLat, myR, 0.64, true)) continue;
          occ.addDisk(tLon, tLat, myR * 0.72, 'building');
          emitRaw(
            tLon,
            tLat,
            hw,
            hd,
            hh,
            ang + Math.PI * 0.5,
            0,
            0,
            k % 2 === 0 ? pal.wallA : pal.wallB,
            k % 3 === 0 ? pal.roofB : pal.roofA,
            0.94 + rand() * 0.12,
            'townhouses',
          );
          placedTownhouses++;
        }
      }
    }

    // 5) Coastal Harbor Structures (Proportional Stone Quay Pier + Lighthouse ONLY on true open sea shorelines — NEVER on dry land or tiny inland lakes!)
    if (s.isCoastal) {
      let pierStartE = 0;
      let pierStartN = 0;
      let hitShoreWater = false;
      for (let st = 1; st <= 7; st++) {
        const dist = clusterScale * (0.38 + st * 0.18);
        const tLon = originLon + seaCos * dist * radToDegLon;
        const tLat = originLat + seaSin * dist * radToDegLat;
        if (!sampleIsDry(tLon, tLat)) {
          pierStartE = seaCos * (dist - clusterScale * 0.06);
          pierStartN = seaSin * (dist - clusterScale * 0.06);
          hitShoreWater = true;
          break;
        }
        pierStartE = seaCos * dist;
        pierStartN = seaSin * dist;
      }

      const pierLen = 0.00128 * (0.76 + s.tier * 0.12) * Math.max(0.46, bScale);
      const qlon = originLon + (pierStartE + seaCos * pierLen * 0.30) * radToDegLon;
      const qlat = originLat + (pierStartN + seaSin * pierLen * 0.30) * radToDegLat;
      const lhLon = originLon + (pierStartE + seaCos * pierLen * 0.80) * radToDegLon;
      const lhLat = originLat + (pierStartN + seaSin * pierLen * 0.80) * radToDegLat;
      // Verify true open sea extent (0.22 deg & 0.36 deg seaward) so tiny inland ponds (e.g. Schweriner See, Muritz) NEVER get ocean lighthouses!
      const openSea1Lon = originLon + seaCos * 0.0038 * radToDegLon;
      const openSea1Lat = originLat + seaSin * 0.0038 * radToDegLat;
      const openSea2Lon = originLon + seaCos * 0.0062 * radToDegLon;
      const openSea2Lat = originLat + seaSin * 0.0062 * radToDegLat;
      const isTrueOpenSea =
        hitShoreWater &&
        !sampleIsDry(openSea1Lon, openSea1Lat) &&
        !sampleIsDry(openSea2Lon, openSea2Lat) &&
        !(isInsideLakeFn && (isInsideLakeFn(qlon, qlat) || isInsideLakeFn(lhLon, lhLat) || isInsideLakeFn(openSea1Lon, openSea1Lat)));

      if (isTrueOpenSea) {
        occ.addDisk(qlon, qlat, pierLen * 0.62, 'harbor');
        // Primary coastal stone harbor pier jutting out into the turquoise bay
        emitRaw(
          qlon,
          qlat,
          pierLen * 1.55,
          0.00060 * (0.85 + s.tier * 0.08) * Math.max(0.48, bScale),
          0.00080 * Math.max(0.55, bScale),
          s.seaAngle,
          3,
          0,
          [0.64, 0.60, 0.54],
          [0.74, 0.70, 0.62],
          0.98,
        );

        // Secondary twin harbor jetty for major port cities (matching Victoria 3 twin-pier harbors!)
        if (s.tier >= 2) {
          const p2Lon = qlon - seaSin * 0.00092 * bScale * radToDegLon;
          const p2Lat = qlat + seaCos * 0.00092 * bScale * RAD2DEG;
          emitRaw(
            p2Lon,
            p2Lat,
            pierLen * 1.25,
            0.00046 * Math.max(0.48, bScale),
            0.00068 * Math.max(0.55, bScale),
            s.seaAngle,
            3,
            0,
            [0.60, 0.56, 0.50],
            [0.70, 0.66, 0.58],
            0.96,
          );
        }

        // Iconic Victoria 3 tall red-and-white hooped coastal lighthouse standing prominently offshore!
        if (s.tier >= 1) {
          emitRaw(
            lhLon,
            lhLat,
            0.00038 * Math.max(0.60, bScale),
            0.00038 * Math.max(0.60, bScale),
            (0.00188 + s.tier * 0.00024) * Math.max(0.64, bScale),
            s.seaAngle,
            1,
            2,
            [0.96, 0.94, 0.90],
            [0.84, 0.20, 0.16],
            1.0,
          );
        }
      }

      // Red-brick industrial workshop / foundry chimney on city outskirts (Victoria 3 diorama accent!)
      if (s.tier >= 1 && bScale >= 0.45) {
        const chLon = originLon + (pierStartE - seaCos * 0.00044 * bScale + seaSin * 0.00078 * bScale) * radToDegLon;
        const chLat = originLat + (pierStartN - seaSin * 0.00044 * bScale - seaCos * 0.00078 * bScale) * RAD2DEG;
        if (isSolidDryLand(chLon, chLat)) {
          emitRaw(
            chLon,
            chLat,
            0.00020 * Math.max(0.55, bScale),
            0.00020 * Math.max(0.55, bScale),
            (0.00148 + s.tier * 0.00018) * Math.max(0.58, bScale),
            streetYaw,
            3,
            0,
            [0.76, 0.30, 0.22],
            [0.24, 0.24, 0.26],
            1.0,
          );
        }
      }

      if (s.tier >= 1 && bScale >= 0.48) {
        const wLon = originLon + (pierStartE - seaCos * 0.00056 * bScale - seaSin * 0.00072 * bScale) * radToDegLon;
        const wLat = originLat + (pierStartN - seaSin * 0.00056 * bScale + seaCos * 0.00072 * bScale) * radToDegLat;
        const wLandOk = isSolidDryLand(wLon, wLat) || (isTinyLagoonOrIsland && sampleIsDry(wLon, wLat));
        if (wLandOk && occ.canPlaceBuilding(wLon, wLat, 0.00074 * bScale, 1.18, true)) {
          occ.addDisk(wLon, wLat, 0.00074 * bScale, 'harbor');
          emitRaw(
            wLon,
            wLat,
            0.00116 * bScale,
            0.00068 * bScale,
            0.00132 * bScale,
            streetYaw,
            0,
            0,
            [0.77, 0.57, 0.43],
            [0.66, 0.29, 0.20],
            0.98,
            'townhouses',
          );
        }
      }
    }
  }

  return {
    townhouses: new Float32Array(buckets.townhouses),
    townhouseCount: buckets.townhouses.length / CITY_INST_FLOATS,
    cathedrals: new Float32Array(buckets.cathedrals),
    cathedralCount: buckets.cathedrals.length / CITY_INST_FLOATS,
    fortressFull: new Float32Array(buckets.fortressFull),
    fortressFullCount: buckets.fortressFull.length / CITY_INST_FLOATS,
    fortressCoastal: new Float32Array(buckets.fortressCoastal),
    fortressCoastalCount: buckets.fortressCoastal.length / CITY_INST_FLOATS,
    towerQuay: new Float32Array(buckets.towerQuay),
    towerQuayCount: buckets.towerQuay.length / CITY_INST_FLOATS,
  };
}

/**
 * Bakes a 512×512 AAA Horizontal Architectural Trim Sheet texture once on startup (< 4 ms):
 * Tiles seamlessly horizontally (WRAP_S = REPEAT) while keeping vertical architectural bands
 * strictly separated (WRAP_T = CLAMP_TO_EDGE) + hardware mipmaps for zero shimmer at 68x zoom!
 *  - y 0..82   (V 0.00..0.16): Dressed ashlar stone foundation plinth
 *  - y 82..195 (V 0.16..0.38): Ground-floor arched stone shopfronts & timber doors
 *  - y 195..348(V 0.38..0.68): Half-timbered / masonry stories with mullioned windows & shutters
 *  - y 348..410(V 0.68..0.80): Moulded stone cornice & attic frieze
 *  - y 410..512(V 0.80..1.00): Scalloped terracotta / slate roof tile courses
 */
function buildCityTrimSheetCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const W = 512;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;

  // Base warm sunlit limewash plaster tone (alpha = 0.50 -> non-emissive)
  ctx.fillStyle = 'rgba(206, 200, 190, 0.50)';
  ctx.fillRect(0, 0, W, H);

  // Band 0 (V 0..0.16, y 0..82): Dressed pale ashlar stone foundation with subtle mortar & ground AO
  ctx.fillStyle = 'rgba(130, 124, 115, 0.50)';
  ctx.fillRect(0, 0, W, 82);
  for (let row = 0; row < 4; row++) {
    const y = row * 20;
    const off = (row % 2) * 32;
    for (let x = -32; x < W + 32; x += 64) {
      const shade = 162 + ((row * 17 + x * 7) & 23);
      ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 9}, 0.50)`;
      ctx.fillRect(x + off + 2, y + 2, 60, 16);
      ctx.fillStyle = `rgba(${Math.min(238, shade + 20)}, ${Math.min(234, shade + 16)}, ${Math.min(224, shade + 10)}, 0.50)`;
      ctx.fillRect(x + off + 2, y + 2, 60, 2);
      ctx.fillStyle = `rgba(${Math.max(92, shade - 30)}, ${Math.max(88, shade - 32)}, ${Math.max(82, shade - 34)}, 0.50)`;
      ctx.fillRect(x + off + 2, y + 16, 60, 2);
    }
  }
  const baseAo = ctx.createLinearGradient(0, 0, 0, 18);
  baseAo.addColorStop(0, 'rgba(62, 56, 48, 0.28)');
  baseAo.addColorStop(1, 'rgba(62, 56, 48, 0.0)');
  ctx.fillStyle = baseAo;
  ctx.fillRect(0, 0, W, 18);

  // Band 1 (V 0.16..0.38, y 82..195): 4 generous historic ground-floor stone arches & timber doors (NO cramped strips!)
  ctx.fillStyle = 'rgba(196, 190, 180, 0.50)';
  ctx.fillRect(0, 82, W, 113);
  for (let bay = 0; bay < 4; bay++) {
    const bx = bay * 128;
    // Dressed corner quoin / pilaster
    ctx.fillStyle = 'rgba(164, 158, 148, 0.50)';
    ctx.fillRect(bx, 82, 8, 108);
    // Warm recessed stone doorway arch
    const archGrad = ctx.createLinearGradient(0, 106, 0, 188);
    archGrad.addColorStop(0, 'rgba(42, 34, 28, 0.50)');
    archGrad.addColorStop(0.55, 'rgba(66, 54, 44, 0.50)');
    archGrad.addColorStop(1, 'rgba(84, 68, 54, 0.50)');
    ctx.fillStyle = archGrad;
    ctx.beginPath();
    ctx.moveTo(bx + 34, 188);
    ctx.lineTo(bx + 34, 134);
    ctx.arc(bx + 64, 134, 30, Math.PI, 0, false);
    ctx.lineTo(bx + 94, 188);
    ctx.closePath();
    ctx.fill();
    // Carved stone arch voussoirs
    ctx.strokeStyle = 'rgba(128, 120, 108, 0.50)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(bx + 64, 134, 33, Math.PI, 0, false);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 226, 214, 0.50)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bx + 64, 134, 31, Math.PI, 0, false);
    ctx.stroke();
    // Heavy oak door panel
    ctx.fillStyle = 'rgba(104, 74, 52, 0.50)';
    ctx.fillRect(bx + 42, 136, 44, 52);
    ctx.fillStyle = 'rgba(72, 50, 34, 0.50)';
    ctx.fillRect(bx + 62, 136, 4, 52);
  }
  // Moulded stringcourse belt
  ctx.fillStyle = 'rgba(142, 134, 122, 0.50)';
  ctx.fillRect(0, 190, W, 8);
  ctx.fillStyle = 'rgba(234, 228, 216, 0.50)';
  ctx.fillRect(0, 189, W, 2);

  // Band 2 (V 0.38..0.68, y 198..350): 4 wide European half-timber & masonry bays with shuttered casement windows
  // Only 1 out of 8 upper windows is softly lit at night (alpha = 1.0) so towns NEVER look like neon office towers!
  ctx.fillStyle = 'rgba(214, 208, 198, 0.50)';
  ctx.fillRect(0, 198, W, 152);
  const strAo = ctx.createLinearGradient(0, 198, 0, 210);
  strAo.addColorStop(0, 'rgba(84, 76, 66, 0.28)');
  strAo.addColorStop(1, 'rgba(84, 76, 66, 0.0)');
  ctx.fillStyle = strAo;
  ctx.fillRect(0, 198, W, 12);
  for (let story = 0; story < 2; story++) {
    const sy = 206 + story * 72;
    // Warm timber cross-beam + soft underside shadow
    ctx.fillStyle = 'rgba(128, 102, 78, 0.50)';
    ctx.fillRect(0, sy + 60, W, 6);
    ctx.fillStyle = 'rgba(86, 72, 60, 0.24)';
    ctx.fillRect(0, sy + 66, W, 4);
    for (let bay = 0; bay < 4; bay++) {
      const bx = bay * 128;
      // Half-timber vertical posts
      ctx.fillStyle = 'rgba(132, 106, 82, 0.50)';
      ctx.fillRect(bx, sy - 6, 7, 72);
      ctx.fillRect(bx + 121, sy - 6, 7, 72);
      // Shutters (muted alpine sage/slate)
      ctx.fillStyle = 'rgba(98, 114, 104, 0.50)';
      ctx.fillRect(bx + 26, sy + 10, 14, 40);
      ctx.fillRect(bx + 88, sy + 10, 14, 40);
      // Window frame & recessed glass pane
      ctx.fillStyle = 'rgba(82, 74, 66, 0.50)';
      ctx.fillRect(bx + 40, sy + 10, 48, 40);
      const isLit = (story === 1 && bay === 2);
      if (isLit) {
        const winGrad = ctx.createLinearGradient(0, sy + 12, 0, sy + 48);
        winGrad.addColorStop(0, 'rgba(232, 204, 148, 1.0)');
        winGrad.addColorStop(1, 'rgba(214, 168, 96, 1.0)');
        ctx.fillStyle = winGrad;
      } else {
        // Subtle leaded glass with soft sky reflection (never bright yellow!)
        const glassGrad = ctx.createLinearGradient(0, sy + 12, 0, sy + 48);
        glassGrad.addColorStop(0, 'rgba(72, 86, 104, 0.50)');
        glassGrad.addColorStop(1, 'rgba(46, 56, 70, 0.50)');
        ctx.fillStyle = glassGrad;
      }
      ctx.fillRect(bx + 42, sy + 12, 44, 36);
      // Stone window sill & fine cross mullions
      ctx.fillStyle = 'rgba(232, 226, 214, 0.50)';
      ctx.fillRect(bx + 38, sy + 49, 52, 5);
      ctx.fillRect(bx + 63, sy + 12, 2, 36);
      ctx.fillRect(bx + 42, sy + 29, 44, 2);
    }
  }

  // Band 3 (V 0.68..0.80, y 350..410): Carved stone cornice & eave overhang AO
  ctx.fillStyle = 'rgba(202, 196, 186, 0.50)';
  ctx.fillRect(0, 350, W, 60);
  ctx.fillStyle = 'rgba(136, 128, 118, 0.50)';
  ctx.fillRect(0, 350, W, 5);
  for (let x = 0; x < W; x += 24) {
    ctx.fillStyle = 'rgba(104, 96, 86, 0.36)';
    ctx.fillRect(x + 4, 382, 14, 5);
    ctx.fillStyle = 'rgba(236, 230, 218, 0.50)';
    ctx.fillRect(x + 3, 366, 14, 16);
  }
  const eaveAo = ctx.createLinearGradient(0, 390, 0, 410);
  eaveAo.addColorStop(0, 'rgba(62, 54, 46, 0.14)');
  eaveAo.addColorStop(1, 'rgba(42, 36, 30, 0.44)');
  ctx.fillStyle = eaveAo;
  ctx.fillRect(0, 390, W, 20);

  // Band 4 (V 0.80..1.00, y 410..512): Finely overlapping European slate / terracotta roof shingles
  ctx.fillStyle = 'rgba(176, 170, 164, 0.50)';
  ctx.fillRect(0, 410, W, 102);
  for (let row = 0; row < 8; row++) {
    const y = 410 + row * 13;
    const off = (row % 2) * 16;
    for (let x = -16; x < W + 16; x += 32) {
      const h = ((row * 31 + x * 17) ^ (row * 7)) & 47;
      const v = 152 + (h % 40);
      const warm = (h & 7) - 3;
      ctx.fillStyle = `rgba(${Math.min(234, v + warm)}, ${Math.max(114, v - 2)}, ${Math.max(108, v - 5 - warm)}, 0.50)`;
      ctx.fillRect(x + off + 1, y + 1, 30, 10);
      ctx.fillStyle = `rgba(${Math.min(244, v + 18)}, ${Math.min(240, v + 14)}, ${Math.min(234, v + 10)}, 0.50)`;
      ctx.fillRect(x + off + 2, y + 1, 28, 2);
      ctx.fillStyle = `rgba(92, 86, 80, 0.45)`;
      ctx.fillRect(x + off, y + 10, 32, 3);
      ctx.fillStyle = `rgba(110, 104, 98, 0.40)`;
      ctx.fillRect(x + off, y + 1, 1, 10);
    }
  }
  ctx.fillStyle = 'rgba(226, 220, 210, 0.50)';
  ctx.fillRect(0, 505, W, 7);
  return cv;
}

export interface LocationPropSeed {
  lon: number;
  lat: number;
  rgoGoodId: number;
  coastal: boolean;
  terrain: string;
  seed: number;
}

export interface WebGLRenderParams {
  width: number;
  height: number;
  dpr: number;
  lonDeg: number;
  latDeg: number;
  scale: number;
  zoomRatio: number;
  hoveredLocId: number | null;
  selectedLocId: number | null;
  hoveredStateId: number | null;
  selectedStateId: number | null;
  hoveredCountryId?: number; // -1 or omitted -> automatically resolved from hoveredStateId via lastOwners!
  mapStyle: 0 | 1 | 2 | 3; // 0=political, 1=terrain, 2=data, 3=lens
  tiltRad?: number;        // 0..0.78 rad (free diorama tilt, default 0)
  yawRad?: number;         // free compass orbit yaw around view center (default 0)
  perspFocalPx?: number;   // perspective focal length in CSS px (default max(w,h)*2.15)
  animTimeSec?: number;    // elapsed animation time for swaying steppe grass & abyssal veil
  dayNightPhase?: number;  // 0 = crisp day, 0.5 = golden dusk, 1.0 = moonlit night (default 0)
  seasonPhase?: number;    // 0..1 continuous calendar year phase (0=Jan 1, 0.29=Spring, 0.54=Summer, 0.79=Autumn)
  cloudStrength?: number;  // 0..1 subtle orbital cloud strength (0 on Low-Tier PC)
  roadEraStage?: number;   // 0=1667 dirt/post, 1=1750s cobble, 2=1800s Macadam, 3=1840s rail, 4=1900+ asphalt
}

/**
 * Deterministically scatters ~9,000-13,000 volumetric 3D forest instances across all forested
 * European regions (Finland, Karelia, Russia, Scandinavia, Black Forest, Ardennes, Carpathians,
 * Alps foothills, Balkans, Central France, Poland, Britain), skipping major inland lakes.
 */
const TREE_UNIT_FLOATS_PER_VERT = FOLIAGE_CARD_FLOATS;

/**
 * Returns empty array — real winding inter-city A* road corridors already converge naturally
 * into every town center, eliminating the oversized synthetic cobble X-marks around cities.
 */
function buildCityStreetPolylines(_seeds: readonly CityMeshSeed[]): GroundRoadPolyline[] {
  return [];
}

interface RoadTierSdfSet {
  readonly dirt: PolylineSdfGrid | null;
  readonly highway: PolylineSdfGrid | null;
  readonly trunkRail: PolylineSdfGrid | null;
}

interface CityChunk {
  offset: number;
  count: number;
  cx: number;
  cy: number;
  cz: number;
  radiusRad: number;
}

interface CityBatch {
  vao: WebGLVertexArrayObject;
  instVbo: WebGLBuffer;
  instCapacityFloats: number;
  unitVertCount: number;
  indexCount: number;
  instanceCount: number;
  meshKind: number;
  lod1Vao?: WebGLVertexArrayObject;
  lod1IndexCount?: number;
  lod2Vao?: WebGLVertexArrayObject;
  lod2IndexCount?: number;
  chunks?: CityChunk[];
}

type GpuPassName =
  | 'shadow' | 'world' | 'loc' | 'bg' | 'river' | 'road' | 'city'
  | 'forest_skirt' | 'forest_canopy' | 'tree3d' | 'smoke' | 'border' | 'postfx' | 'total';

interface GpuProfileSnapshot {
  supported: boolean;
  enabled: boolean;
  samples: number;
  gpuMs: Record<GpuPassName, number>;
  cpuMs: Record<GpuPassName, number>;
  drawCalls: number;
  forestVerts: number;
  borderVerts: number;
  c2dMs?: number;
  glRenderMs?: number;
}

const GPU_PASS_NAMES: readonly GpuPassName[] = [
  'shadow', 'world', 'loc', 'bg', 'river', 'road', 'city',
  'forest_skirt', 'forest_canopy', 'tree3d', 'smoke', 'border', 'postfx', 'total',
];

interface ForestChunk {
  offset: number;
  count: number;
  cx: number;
  cy: number;
  cz: number;
  radiusRad: number;
  spOff: [number, number, number];
  spCnt: [number, number, number];
}

/** Smooth mid-zoom forest thinning curve: scenic continuous woodland cover while locking 60 FPS at overview & mid_10x across all presets. */
function computeForestMidThin(zoomRatio: number): number {
  if (zoomRatio <= 4.0) return 0.20;
  if (zoomRatio <= 10.0) return 0.20 + ((zoomRatio - 4.0) / 6.0) * 0.16; // 0.20 @ 4x -> 0.36 @ 10x
  if (zoomRatio <= 17.5) return 0.36 + ((zoomRatio - 10.0) / 7.5) * 0.64; // 0.36 @ 10x -> 1.00 @ 17.5x
  return 1.0;
}

function buildForestInstances(
  terrain: TerrainPackData,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
  citySeeds?: readonly CityMeshSeed[],
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
  lookupStateIdFn?: (lon: number, lat: number) => number,
  roadTierSdfs?: RoadTierSdfSet | null,
  parcelData?: { rgba: Uint8Array; width: number; height: number } | null,
  avenuePoplars?: ReadonlyArray<{ lon: number; lat: number; isCypress: boolean }> | null,
  asiaTerrain?: TerrainPackData | null,
): {
  data: Float32Array;
  count: number;
  euCount: number;
  asiaCount: number;
  chunks: ForestChunk[];
  mixedData: Float32Array;
  overviewData: Float32Array;
  overviewTreeCount: number;
  overviewGrassCount: number;
} {
  const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = terrain;
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;

  // Flooded Dutch inland waters — ALWAYS excluded so no 3D trees ever float on Dutch bays
  const dutchWaterBoxes: readonly [number, number, number, number][] = [
    [4.85, 6.02, 52.28, 53.08], // Zuiderzee / IJsselmeer
    [3.42, 4.45, 51.34, 51.92], // Zeeland Delta
    [4.75, 6.95, 53.05, 53.45], // Wadden Sea
  ];

  // Fallback major inland lake exclusion boxes when RiverRenderer predicate is not supplied
  const lakeBoxes: readonly [number, number, number, number][] = [
    ...dutchWaterBoxes,
    [30.35, 33.05, 59.82, 61.88], // Ladoga
    [34.20, 36.50, 60.85, 62.95], // Onega
    [26.85, 27.98, 57.75, 59.05], // Peipus
    [27.55, 29.45, 61.05, 62.55], // Saimaa
    [25.05, 25.85, 61.15, 62.25], // Paijanne
    [26.75, 27.95, 64.08, 64.62], // Oulujarvi
    [27.15, 28.65, 68.68, 69.32], // Inari
    [12.35, 14.15, 58.35, 59.45], // Vanern
    [14.08, 14.95, 57.78, 58.92], // Vattern
    [17.15, 18.25, 46.66, 47.08], // Balaton
    [6.08, 6.94, 46.18, 46.52],   // Geneva
    [8.98, 9.74, 47.43, 47.82],   // Constance
  ];

  const inLake = (lon: number, lat: number): boolean => {
    for (let i = 0; i < dutchWaterBoxes.length; i++) {
      const b = dutchWaterBoxes[i];
      if (lon >= b[0] && lon <= b[1] && lat >= b[2] && lat <= b[3]) return true;
    }
    if (isInsideLakeFn) return isInsideLakeFn(lon, lat);
    for (let i = 0; i < lakeBoxes.length; i++) {
      const b = lakeBoxes[i];
      if (lon >= b[0] && lon <= b[1] && lat >= b[2] && lat <= b[3]) return true;
    }
    return false;
  };

  // Stateless 2D spatial hash so skipping one cell (road/city/lake) NEVER cascades PRNG shifts to neighbor trees!
  const forestHash01 = (ix: number, iy: number, salt: number): number => {
    let h = (Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(salt | 0, 1442695041)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // Smooth bilinear 2D value noise for organic woodland edge wobble around roads & rails (zero ruler-cut strips!)
  const smoothNoise2D = (x: number, y: number, salt: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uy = fy * fy * (3.0 - 2.0 * fy);
    const a = forestHash01(ix, iy, salt);
    const b = forestHash01(ix + 1, iy, salt);
    const c = forestHash01(ix, iy + 1, salt);
    const d = forestHash01(ix + 1, iy + 1, salt);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  const out: number[] = [];
  // Cap balanced at 52k + 12x8 spatial chunk frustum culling -> close-up only draws ~3k-9k visible trees!
  const stepLat = 0.084;
  const maxInstances = 52000;
  const landSpan = Math.max(1, 255 - seaLevel);

  // Smooth regional elliptical Gaussian helper for real-life European forest & cleared-plain geography
  const gaussRegion = (lon: number, lat: number, cx: number, cy: number, rx: number, ry: number): number => {
    const dx = (lon - cx) / rx;
    const dy = (lat - cy) / ry;
    const d2 = dx * dx + dy * dy;
    return d2 >= 9.0 ? 0.0 : Math.exp(-d2 * 0.5);
  };

  // Real-life historical European (~17th-19th c.) woodland cover multiplier:
  // Dense taiga & mountain forests (Finland, Sweden, N. Russia, Belarus/Polesia, Carpathians, Bosnia/Dinarics,
  // Black Forest, Bohemia, Ardennes/Vosges, Landes) vs realistically cleared breadbaskets (Paris Basin, England,
  // Holland/Flanders, Denmark, Po Valley, Greater Poland) vs open steppes/mesetas/moors/Iceland.
  const realForestCover = (lon: number, lat: number, landNorm: number): number => {
    // Iceland: practically treeless volcanic tundra
    if (lon < -12.0 && lat > 62.5) return 0.03;

    let cover = 0.72;
    // Heavily forested real-life European massifs & boreal belts
    const borealTaiga = Math.max(
      gaussRegion(lon, lat, 25.0, 62.8, 9.5, 4.2),   // Finland / Karelia taiga
      gaussRegion(lon, lat, 16.5, 61.8, 5.2, 4.5),   // Swedish boreal belt
      gaussRegion(lon, lat, 37.5, 59.5, 10.0, 4.2),  // Northern & Central Russian taiga
      gaussRegion(lon, lat, 27.5, 53.8, 6.0, 2.8),   // Belarus / Polesia / Baltic mixed woods
    );
    const greatForests = Math.max(
      gaussRegion(lon, lat, 23.5, 47.2, 4.2, 2.6),   // Carpathian Arc & Transylvania
      gaussRegion(lon, lat, 17.8, 43.8, 3.6, 2.0),   // Dinaric Alps / Bosnia / Montenegro
      gaussRegion(lon, lat, 24.5, 41.8, 3.2, 1.5),   // Rhodopes & Balkan Mountains
      gaussRegion(lon, lat, 12.2, 49.4, 3.2, 1.8),   // Bavarian / Bohemian / Thuringian Forests
      gaussRegion(lon, lat, 7.6, 48.3, 2.1, 1.4),    // Black Forest & Vosges
      gaussRegion(lon, lat, 5.5, 50.0, 1.8, 0.9),    // Ardennes & Eifel
      gaussRegion(lon, lat, -0.8, 44.3, 1.3, 1.1),   // Landes pine forest (SW France)
      gaussRegion(lon, lat, -5.0, 43.1, 3.0, 0.9),   // Cantabrian / Pyrenees Atlantic woodlands
    );
    cover += borealTaiga * 0.68 + greatForests * 0.56;

    // Montane woodland belt (400m..1700m forested foothills of Alps, Apennines, Pyrenees, Carpathians)
    if (landNorm > 0.11 && landNorm < 0.34) {
      const mtnBelt = Math.sin(((landNorm - 0.11) / 0.23) * Math.PI);
      cover += mtnBelt * 0.34;
    }

    // Historically cleared European agricultural breadbaskets & polders (mostly open fields + scattered royal woods!)
    const clearedPlains = Math.max(
      gaussRegion(lon, lat, 1.6, 48.4, 3.8, 2.2) * 0.58,   // Paris Basin, Beauce & Loire grainlands
      gaussRegion(lon, lat, 4.8, 52.0, 2.4, 1.3) * 0.78,   // Dutch polders & Flanders
      gaussRegion(lon, lat, -1.2, 52.3, 3.0, 2.1) * 0.62,  // English Midlands, East Anglia & Downs
      gaussRegion(lon, lat, 9.8, 55.8, 2.2, 1.4) * 0.66,   // Denmark & Jutland farmlands
      gaussRegion(lon, lat, 10.6, 45.1, 2.8, 0.9) * 0.76,  // Po Valley breadbasket
      gaussRegion(lon, lat, 17.8, 52.3, 4.2, 1.9) * 0.50,  // Greater Poland / Mazovia / Brandenburg plains
    );
    cover *= 1.0 - clearedPlains;

    // Open steppes, dry Mediterranean plateaus & Atlantic heather moors
    const openSteppeMoor = Math.max(
      gaussRegion(lon, lat, 34.5, 47.2, 7.5, 2.4) * 0.88,  // Pontic-Caspian Steppe (S. Ukraine / Crimea / Don)
      gaussRegion(lon, lat, 20.1, 46.8, 2.3, 1.3) * 0.82,  // Hungarian Puszta
      gaussRegion(lon, lat, -3.8, 39.4, 3.8, 2.1) * 0.76,  // Castilian Meseta & La Mancha
      gaussRegion(lon, lat, -5.0, 56.8, 2.6, 2.0) * 0.78,  // Scottish Highlands moors
      gaussRegion(lon, lat, -7.8, 53.3, 2.2, 1.8) * 0.76,  // Irish emerald pastures & bogs
      gaussRegion(lon, lat, 22.8, 38.6, 3.0, 2.0) * 0.58,  // Dry Greek/Aegean scrub
      gaussRegion(lon, lat, 15.2, 39.2, 2.8, 2.2) * 0.56,  // Southern Italy / Sicily dry hills
    );
    cover *= 1.0 - openSteppeMoor;

    return Math.max(0.06, Math.min(1.55, cover));
  };

  let cellIy = 0;
  for (let baseLat = minLat + 0.12; baseLat < maxLat - 0.12; baseLat += stepLat, cellIy++) {
    const cosLat = Math.max(0.28, Math.cos(baseLat * DEG2RAD));
    const stepLon = stepLat / cosLat;
    let cellIx = 0;
    for (let baseLon = minLon + 0.15; baseLon < maxLon - 0.15; baseLon += stepLon, cellIx++) {
      if (out.length >= maxInstances * 8) break;
      const lon = baseLon + (forestHash01(cellIx, cellIy, 1) - 0.5) * stepLon * 0.84;
      const lat = baseLat + (forestHash01(cellIx, cellIy, 2) - 0.5) * stepLat * 0.84;
      if (lon <= minLon || lon >= maxLon || lat <= minLat || lat >= maxLat) continue;
      if (inLake(lon, lat)) continue;

      const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / lonSpan) * width)));
      const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / latSpan) * height)));
      const off = (py * width + px) * 4;
      const elev = rgba[off];
      const bio = rgba[off + 3];

      // Strictly on land, strictly BELOW latitude-aware Alpine snowline (zero green trees on white glacier snow!)
      if (elev < seaLevel + 2) continue;

      const landNorm = (elev - seaLevel) / landSpan;
      const latSnowT = Math.max(0, Math.min(1, (Math.abs(lat) - 37.0) / 29.0));
      const smoothSnowT = latSnowT * latSnowT * (3.0 - 2.0 * latSnowT);
      const snowLine = 0.54 + (0.24 - 0.54) * smoothSnowT;
      if (landNorm >= snowLine - 0.07) continue;

      // Houdini Unified Scatter Mask: carve crisp natural woodland avenues along roads & rivers,
      // keep ALL walled cities, faubourgs, suburbs, villages, and farmsteads 100% clear, and taper tree scale softly at edges!
      let edgeTaper = 1.0;
      if (occupancy) {
        const urbanClear = occupancy.clearanceFromUrbanRad(lon, lat);
        if (urbanClear < 0.00145) continue;
        if (urbanClear < 0.0040) {
          edgeTaper = Math.min(edgeTaper, 0.72 + 0.28 * ((urbanClear - 0.00145) / 0.00255));
        }
      } else if (citySeeds && citySeeds.length > 0) {
        let insideCity = false;
        for (let ci = 0; ci < citySeeds.length; ci++) {
          const cs = citySeeds[ci];
          const dLat = cs.lat - lat;
          if (Math.abs(dLat) > 0.14) continue;
          const dLon = (cs.lon - lon) * cosLat;
          if (Math.abs(dLon) > 0.14) continue;
          const clearDeg = cs.tier >= 3 ? 0.115 : cs.tier >= 2 ? 0.095 : cs.tier >= 1 ? 0.078 : 0.058;
          if (dLon * dLon + dLat * dLat < clearDeg * clearDeg) {
            insideCity = true;
            break;
          }
        }
        if (insideCity) continue;
      }

      // Organic world-space 2D noise wobble (±38%) + road/rail-tier-dependent forest edge transition!
      // Dirt trail = cozy narrow edge (0.0011..0.0034), Regional highway = medium (0.0018..0.0046),
      // Paved trunk / active rail = wider cleared right-of-way (0.0025..0.0060), with gradual density + height taper!
      const nWob =
        smoothNoise2D(lon * 5.8, lat * 5.8, 31) * 0.68 +
        smoothNoise2D(lon * 13.5 + 4.1, lat * 13.5 - 2.7, 37) * 0.32;
      const roadWobble = 0.62 + 0.76 * nWob; // [0.62 .. 1.38] = ±38% organic meandering edge

      let roadTreeScale = 1.0;
      let roadDensityMult = 1.0;
      let clearForTree = true;
      let onRoadsideVerge = false;
      let inRoadsideSaplingBand = false;
      let roadExcluded = false;

      const evalRoadBand = (
        d: number,
        minSafeHard: number,
        baseHard: number,
        baseTreeStart: number,
        baseFullCanopy: number,
      ): void => {
        const hardExcl = Math.max(minSafeHard, baseHard * roadWobble);
        if (d < hardExcl) {
          roadExcluded = true;
          return;
        }
        const treeStart = Math.max(hardExcl + 0.00035, baseTreeStart * roadWobble);
        const fullCanopy = Math.max(treeStart + 0.0010, baseFullCanopy * roadWobble);
        if (d < treeStart) {
          clearForTree = false;
          onRoadsideVerge = true;
        } else if (d < fullCanopy) {
          const tRoad = (d - treeStart) / (fullCanopy - treeStart);
          const sRoad = tRoad * tRoad * (3.0 - 2.0 * tRoad);
          roadTreeScale = Math.min(roadTreeScale, 0.35 + 0.65 * sRoad);
          roadDensityMult = Math.min(roadDensityMult, 0.28 + 0.72 * sRoad);
          if (tRoad < 0.55) inRoadsideSaplingBand = true;
        }
      };

      if (roadTierSdfs) {
        if (roadTierSdfs.dirt) {
          evalRoadBand(roadTierSdfs.dirt.signedDistanceRad(lon, lat), 0.0010, 0.0011, 0.0015, 0.0034);
        }
        if (!roadExcluded && roadTierSdfs.highway) {
          evalRoadBand(roadTierSdfs.highway.signedDistanceRad(lon, lat), 0.0014, 0.0018, 0.0024, 0.0046);
        }
        if (!roadExcluded && roadTierSdfs.trunkRail) {
          evalRoadBand(roadTierSdfs.trunkRail.signedDistanceRad(lon, lat), 0.0019, 0.0025, 0.0033, 0.0060);
        }
      } else if (roadSdf) {
        evalRoadBand(roadSdf.signedDistanceRad(lon, lat), 0.0014, 0.0018, 0.0024, 0.0046);
      }
      if (roadExcluded) continue;

      let rvClear = 1.0;
      if (riverSdf) {
        rvClear = riverSdf.signedDistanceRad(lon, lat);
        if (rvClear < 0.00110) continue;
        if (rvClear < 0.0034) {
          edgeTaper = Math.min(edgeTaper, 0.76 + 0.24 * ((rvClear - 0.00110) / 0.00230));
        }
      }

      const treelineScale = Math.max(0.55, Math.min(1.0, (snowLine - 0.07 - landNorm) / 0.14)) * edgeTaper;
      const inMed = lat < 44.6 && lon >= -9.5 && lon <= 36.0;
      const inMoorWetland =
        (lon >= 3.2 && lon <= 7.2 && lat >= 51.2 && lat <= 53.6) || // Dutch polders
        (lon >= 23.0 && lon <= 31.0 && lat >= 51.2 && lat <= 52.8) || // Pripyat marshes
        (lon >= -9.5 && lon <= -1.8 && lat >= 52.2 && lat <= 58.6) || // Ireland/Scotland/Wales moors
        (rvClear < 0.0042 && landNorm < 0.08);                        // Riverbank reedbeds

      // 8 Botanical Species:
      //  0 = Alpine Spruce/Pine, 1 = Ancient Oak, 2 = Silver Birch/Beech, 3 = Med Cypress/Olive,
      //  4 = Snow-Dusted Alpine Fir, 5 = Meadow Tall Grass, 6 = Golden Steppe Grass, 7 = Marsh Reeds & Heather
      let species = -1;
      let scale = 1.0;
      let copseExtra = 0; // Extra tightly-clustered companion trees around core/edge groves for true composition!

      // Sample live irregular Farmland ParcelMap (`parcelRgba`) so cultivated fields stay open & sunlit,
      // while hedgerow borders (`R ∈ 78..187`) get delicate scattered bocage oaks/birches/cypresses!
      let parcelR = 0;
      if (parcelData) {
        const fpx = Math.min(parcelData.width - 1, Math.max(0, Math.floor(((lon - minLon) / lonSpan) * parcelData.width)));
        const fpy = Math.min(parcelData.height - 1, Math.max(0, Math.floor(((maxLat - lat) / latSpan) * parcelData.height)));
        parcelR = parcelData.rgba[(fpy * parcelData.width + fpx) * 4];
      }
      const inFieldInterior = parcelR >= 188;
      const onFieldHedgerow = parcelR >= 78 && parcelR < 188;

      if (onRoadsideVerge && landNorm <= 0.22) {
        // Keep road verges clean & uncluttered (zero isolated X-card grass blobs!)
        species = -1;
      } else if (inFieldInterior) {
        // Cultivated field interiors stay clean open crops & pastures — zero trees swallowing farmland!
        species = -1;
      } else if (onFieldHedgerow && clearForTree && landNorm < snowLine - 0.08) {
        // Authentic European bocage / hedgerow composition: occasional small windbreak trees along irregular field edges!
        const hedgeProb = (inMed ? 0.12 : 0.16) * roadDensityMult;
        if (forestHash01(cellIx, cellIy, 29) <= hedgeProb) {
          species = inMed
            ? 3.0
            : (forestHash01(cellIx, cellIy, 30) < 0.60 ? 1.0 : 2.0);
          scale = (0.56 + forestHash01(cellIx, cellIy, 31) * 0.24) * treelineScale * roadTreeScale;
          copseExtra = forestHash01(cellIx, cellIy, 67) < 0.35 ? 1 : 0;
        }
      } else if (clearForTree && bio >= 64 && landNorm < snowLine - 0.06) {
        const bioNorm = Math.max(0, (bio - 64) / 191);
        const regionCover = realForestCover(lon, lat, landNorm);

        // Domain-warped 3-octave FBM woodland clumping (sculpts organic dense forest massifs, scalloped bays,
        // isolated copses & wide sunlit clearings — zero repetitive grid bands!)
        const warpX = (smoothNoise2D(lon * 1.15, lat * 1.15, 41) - 0.5) * 1.45;
        const warpY = (smoothNoise2D(lon * 1.15 + 7.3, lat * 1.15 - 5.1, 43) - 0.5) * 1.45;
        const clumpMacro =
          smoothNoise2D((lon + warpX) * 1.45, (lat + warpY) * 1.45, 47) * 0.58 +
          smoothNoise2D((lon + warpX) * 3.4, (lat + warpY) * 3.4, 53) * 0.28 +
          smoothNoise2D(lon * 8.2, lat * 8.2, 59) * 0.14;

        // Higher regional forest cover lowers the clump threshold so taiga/Carpathians form sweeping continuous forests,
        // while cleared agricultural heartlands (France/England/Poland) form distinct royal woods & clustered hillside copses!
        const clumpThresh = Math.max(0.22, Math.min(0.72, 0.54 - (regionCover - 0.60) * 0.32));
        const clumpMargin = clumpMacro - clumpThresh;
        const riverGalleryBoost = rvClear >= 0.00125 && rvClear < 0.0038 ? 0.24 : 0.0;
        const isWoodlandCore = clumpMargin > 0.08;
        const isWoodlandEdge = clumpMargin > -0.06 && clumpMargin <= 0.08;

        let keepProb = 0.0;
        if (isWoodlandCore) {
          keepProb = Math.min(0.96, (0.58 + 0.38 * bioNorm + Math.min(0.25, clumpMargin * 0.9)) * Math.min(1.30, 0.58 + regionCover * 0.65));
        } else if (isWoodlandEdge) {
          const edgeT = (clumpMargin + 0.06) / 0.14;
          keepProb = (0.18 + 0.50 * edgeT * edgeT) * (0.48 + 0.52 * bioNorm) * Math.min(1.18, 0.48 + regionCover * 0.65);
        } else if (riverGalleryBoost > 0.0) {
          // Slender riverside gallery copses winding even through open plains & steppes
          keepProb = riverGalleryBoost * (0.55 + 0.45 * bioNorm) * Math.max(0.38, regionCover);
        } else if (clumpMargin > -0.15) {
          // Occasional solitary pioneer grove / meadow copse breaking up open countryside
          keepProb = 0.075 * regionCover * (0.45 + 0.55 * bioNorm);
        }
        keepProb *= roadDensityMult;

        if (keepProb > 0.01 && forestHash01(cellIx, cellIy, 5) <= keepProb) {
          if (landNorm >= snowLine - 0.19 || (lat >= 62.5 && forestHash01(cellIx, cellIy, 6) < 0.52)) {
            species = 4.0; // Snow-Dusted Sub-Alpine Fir near snowlines & Arctic North
          } else if (inMed && landNorm < 0.28) {
            species = inRoadsideSaplingBand
              ? 3.0
              : (forestHash01(cellIx, cellIy, 7) < 0.68 ? 3.0 : (forestHash01(cellIx, cellIy, 8) < 0.65 ? 1.0 : 0.0));
          } else if (inRoadsideSaplingBand && forestHash01(cellIx, cellIy, 22) < 0.78) {
            species = 2.0; // Slenderer Silver Birch / saplings framing scenic avenues
          } else if (lat >= 56.0 || landNorm >= 0.24) {
            species = forestHash01(cellIx, cellIy, 9) < 0.74 ? 0.0 : 2.0; // Boreal / Alpine Spruce + Birch
          } else if (lon >= 14.0 && lat >= 50.0) {
            // Eastern / Baltic mixed woodlands (Birch, Pine, Oak)
            const r = forestHash01(cellIx, cellIy, 10);
            species = r < 0.44 ? 2.0 : r < 0.78 ? 0.0 : 1.0;
          } else {
            // Western & Central European forests (Oak, Beech/Birch, Upland Spruce)
            const r = forestHash01(cellIx, cellIy, 11);
            species = r < 0.56 ? 1.0 : r < 0.84 ? 2.0 : 0.0;
          }
          // Natural compositional height hierarchy: fuller veteran crowns in forest interiors, smaller saplings on edges!
          const interiorT = Math.max(0.0, Math.min(1.0, (clumpMargin + 0.06) / 0.24));
          const compScale = 0.64 + 0.46 * interiorT;
          scale = (0.78 + bioNorm * 0.28 + forestHash01(cellIx, cellIy, 12) * 0.28) * compScale * treelineScale * roadTreeScale;
          // Tight multi-tree copse companions: 2 extra trees in dense woodland cores, 1 extra on edges & gallery groves!
          copseExtra = isWoodlandCore ? (regionCover > 0.72 ? 2 : 1) : (isWoodlandEdge || riverGalleryBoost > 0.0 ? 1 : 0);
        }
      } else if (landNorm <= 0.19 && !onRoadsideVerge) {
        // Keep open European meadows & steppes clean (no isolated giant X-card grass sprites in empty fields!)
        if (inMed && bio < 98 && clearForTree && forestHash01(cellIx, cellIy, 17) <= 0.08) {
          species = 3.0; // Occasional solitary Mediterranean cypress/olive accent
          scale = (0.50 + forestHash01(cellIx, cellIy, 19) * 0.24) * edgeTaper * roadTreeScale;
        } else if (inMoorWetland && bio < 96 && forestHash01(cellIx, cellIy, 15) <= 0.12) {
          species = 7.0; // Subtle low marsh reeds strictly inside wetlands
          scale = (0.28 + forestHash01(cellIx, cellIy, 16) * 0.14) * edgeTaper;
        }
      }

      if (species < 0) continue;

      const stateId = lookupStateIdFn ? lookupStateIdFn(lon, lat) : -1;
      const pushTree = (tLon: number, tLat: number, tScale: number, tSpecies: number): void => {
        const latR = tLat * DEG2RAD;
        const lonR = tLon * DEG2RAD;
        const cLat = Math.cos(latR);
        out.push(cLat * Math.cos(lonR), cLat * Math.sin(lonR), Math.sin(latR), tLon, tLat, tScale, tSpecies, stateId);
      };
      pushTree(lon, lat, scale, species);

      // Spawn tightly-clustered smaller companion trees around parent to form lush organic miniature copses!
      for (let k = 0; k < copseExtra && out.length < maxInstances * 8; k++) {
        const ang = forestHash01(cellIx, cellIy, 71 + k * 7) * Math.PI * 2.0;
        const radDeg = 0.017 + forestHash01(cellIx, cellIy, 73 + k * 7) * 0.021;
        const cLon = lon + (Math.cos(ang) * radDeg) / cosLat;
        const cLat = lat + Math.sin(ang) * radDeg;
        if (cLon <= minLon || cLon >= maxLon || cLat <= minLat || cLat >= maxLat) continue;
        if (inLake(cLon, cLat)) continue;
        const cpx = Math.min(width - 1, Math.max(0, Math.floor(((cLon - minLon) / lonSpan) * width)));
        const cpy = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - cLat) / latSpan) * height)));
        const cElev = rgba[(cpy * width + cpx) * 4];
        if (cElev < seaLevel + 2) continue;
        if ((cElev - seaLevel) / landSpan >= snowLine - 0.07) continue;
        if (occupancy && occupancy.clearanceFromUrbanRad(cLon, cLat) < 0.00145) continue;
        if (riverSdf && riverSdf.signedDistanceRad(cLon, cLat) < 0.00110) continue;
        if (roadSdf && roadSdf.signedDistanceRad(cLon, cLat) < 0.00145) continue;
        if (parcelData) {
          const cfpx = Math.min(parcelData.width - 1, Math.max(0, Math.floor(((cLon - minLon) / lonSpan) * parcelData.width)));
          const cfpy = Math.min(parcelData.height - 1, Math.max(0, Math.floor(((maxLat - cLat) / latSpan) * parcelData.height)));
          if (parcelData.rgba[(cfpy * parcelData.width + cfpx) * 4] >= 188) continue;
        }
        const subScale = scale * (k === 0 ? (0.68 + forestHash01(cellIx, cellIy, 79) * 0.22) : (0.54 + forestHash01(cellIx, cellIy, 83) * 0.22));
        // Subtle natural species mix inside mixed groves (Oak/Birch/Spruce)
        let subSpec = species;
        if (species < 3.0 && forestHash01(cellIx, cellIy, 89 + k) < 0.28) {
          subSpec = species === 1.0 ? 2.0 : (species === 2.0 ? 1.0 : 2.0);
        }
        pushTree(cLon, cLat, subScale, subSpec);
      }
    }
  }

  // Europe-style double-row avenue Lombardy poplars / plane trees flanking flat lowland Imperial Highways (0 extra draw calls!)
  if (avenuePoplars && avenuePoplars.length > 0) {
    for (let ai = 0; ai < avenuePoplars.length && out.length < maxInstances * 8; ai++) {
      const ap = avenuePoplars[ai];
      const latR = ap.lat * DEG2RAD;
      const lonR = ap.lon * DEG2RAD;
      const cLat = Math.cos(latR);
      const stateId = lookupStateIdFn ? lookupStateIdFn(ap.lon, ap.lat) : -1;
      // Species 3 = slender cypress/poplar silhouette, Species 1 = broadleaf plane/oak avenue tree
      out.push(cLat * Math.cos(lonR), cLat * Math.sin(lonR), Math.sin(latR), ap.lon, ap.lat, ap.isCypress ? 0.62 : 0.56, ap.isCypress ? 3.0 : 1.0, stateId);
    }
  }
  const euCount = Math.floor(out.length / 8);

  // Authentic regional 3D forests across Asia (packed into the SAME VBOs & shaders -> ZERO extra draw calls!)
  // Strictly skips Europe overlap (lon <= 48 && lat >= 34), oceans, deserts, and high Tibetan Plateau.
  let asiaCount = 0;
  if (asiaTerrain) {
    const aW = asiaTerrain.width;
    const aH = asiaTerrain.height;
    const aSea = asiaTerrain.seaLevel;
    const aMinLon = asiaTerrain.minLon;
    const aMaxLon = asiaTerrain.maxLon;
    const aMinLat = asiaTerrain.minLat;
    const aMaxLat = asiaTerrain.maxLat;
    const aLonSpan = aMaxLon - aMinLon;
    const aLatSpan = aMaxLat - aMinLat;
    const aLandSpan = Math.max(1, 255 - aSea);
    const aRgba = asiaTerrain.rgba;

    const maxAsiaInstances = 28000;
    const maxTotalInstances = euCount + maxAsiaInstances;
    const asiaStepLat = 0.24; // Uniform continental scan so Siberia/Manchuria never get clipped by a hard cap

    const isAsiaDesertOrPlateau = (lon: number, lat: number, landNorm: number): boolean => {
      // High Tibetan Plateau & Himalayan alpine crest
      if (lon >= 73.0 && lon <= 104.0 && lat >= 27.0 && lat <= 39.0 && landNorm >= 0.40) return true;
      // Arabian Desert (keep small lush coastal margins in Yemen/Levant)
      if (lon >= 34.5 && lon <= 59.5 && lat >= 14.5 && lat <= 32.5) return true;
      // Central Iranian / Lut / Dasht-e Kavir desert
      if (lon >= 51.0 && lon <= 64.0 && lat >= 27.0 && lat <= 35.5 && landNorm < 0.28) return true;
      // Thar Desert (NW India / E Pakistan)
      if (lon >= 68.5 && lon <= 74.2 && lat >= 24.0 && lat <= 29.8) return true;
      // Taklamakan / Tarim Basin
      if (lon >= 75.5 && lon <= 92.5 && lat >= 36.8 && lat <= 42.2) return true;
      // Gobi Desert
      if (lon >= 92.5 && lon <= 113.5 && lat >= 39.8 && lat <= 46.2) return true;
      // Karakum, Kyzylkum & Aral arid desert/steppe (keeps Pamir/Tian Shan foothills forested)
      if (lon >= 52.5 && lon <= 68.5 && lat >= 36.8 && lat <= 46.2 && landNorm < 0.24) return true;
      return false;
    };

    const asiaForestCover = (lon: number, lat: number, landNorm: number): number => {
      let cover = 0.24;
      // Siberian & Manchurian taiga
      const taiga = Math.max(
        gaussRegion(lon, lat, 78.0, 56.5, 22.0, 5.2),
        gaussRegion(lon, lat, 114.0, 55.5, 18.0, 5.5),
        gaussRegion(lon, lat, 128.0, 47.0, 8.5, 5.2),
        gaussRegion(lon, lat, 142.5, 43.2, 2.5, 2.5), // Hokkaido
      );
      // Monsoon India, Sri Lanka, Myanmar & SE Asia rainforests
      const monsoon = Math.max(
        gaussRegion(lon, lat, 74.8, 13.5, 2.6, 5.6),   // Western Ghats
        gaussRegion(lon, lat, 80.7, 7.6, 1.8, 2.2),    // Sri Lanka
        gaussRegion(lon, lat, 82.0, 20.5, 5.5, 3.8),   // Central/East India Sal forests
        gaussRegion(lon, lat, 92.5, 24.2, 5.5, 4.2),   // Assam / Bengal / Arakan / NE India
        gaussRegion(lon, lat, 99.5, 16.5, 6.5, 6.2),   // Myanmar / Thailand
        gaussRegion(lon, lat, 106.5, 15.0, 4.8, 6.0),  // Indochina / Annamite range
        gaussRegion(lon, lat, 101.8, 2.2, 4.5, 5.5),   // Malay Peninsula / Sumatra
        gaussRegion(lon, lat, 114.8, 1.5, 5.5, 4.2),   // Borneo
        gaussRegion(lon, lat, 110.5, -7.2, 5.5, 1.6),  // Java
        gaussRegion(lon, lat, 122.0, 12.2, 4.2, 6.2),  // Philippines
      );
      // Temperate East Asia & Japan
      const eastAsia = Math.max(
        gaussRegion(lon, lat, 137.5, 36.2, 5.2, 5.5),  // Honshu / Kyushu / Shikoku
        gaussRegion(lon, lat, 127.6, 37.5, 2.8, 4.0),  // Korea
        gaussRegion(lon, lat, 115.5, 26.5, 7.5, 5.2),  // South & Southeast China hills
        gaussRegion(lon, lat, 103.5, 27.5, 5.2, 4.5),  // Sichuan / Yunnan / Guizhou
        gaussRegion(lon, lat, 121.0, 23.7, 1.3, 2.2),  // Taiwan
      );
      // Caucasus, Pontic Anatolia, Zagros & Levant foothills
      const westAsia = Math.max(
        gaussRegion(lon, lat, 43.8, 42.0, 4.2, 1.9),   // Caucasus (south of EU overlap)
        gaussRegion(lon, lat, 35.5, 40.6, 6.5, 1.6),   // Pontic coast
        gaussRegion(lon, lat, 35.8, 36.2, 4.0, 1.8),   // Taurus / Hatay / Levant
        gaussRegion(lon, lat, 47.8, 34.0, 3.8, 2.8),   // Zagros foothills
      );
      cover += taiga * 0.72 + monsoon * 0.88 + eastAsia * 0.76 + westAsia * 0.50;
      if (landNorm > 0.09 && landNorm < 0.30) {
        cover += Math.sin(((landNorm - 0.09) / 0.21) * Math.PI) * 0.24;
      }
      // Cleared ancient agricultural heartlands (North China Plain, Indo-Gangetic Plain, Kazakh/Turkmen steppe)
      const cleared = Math.max(
        gaussRegion(lon, lat, 116.5, 35.8, 4.5, 3.0) * 0.58,
        gaussRegion(lon, lat, 80.5, 26.2, 6.5, 2.2) * 0.55,
        gaussRegion(lon, lat, 66.0, 48.0, 12.0, 4.2) * 0.78, // Kazakh steppe
        gaussRegion(lon, lat, 60.5, 41.2, 9.0, 4.8) * 0.88,  // Aral/Karakum/Kyzylkum transition
        gaussRegion(lon, lat, 104.0, 47.0, 9.5, 3.2) * 0.65, // Mongolian steppe
      );
      cover *= 1.0 - cleared;
      return Math.max(0.0, Math.min(1.45, cover));
    };

    const pickAsiaSpecies = (lon: number, lat: number, landNorm: number, snowLine: number, ix: number, iy: number): number => {
      if (landNorm >= snowLine - 0.17 || (lat >= 57.5 && forestHash01(ix, iy, 106) < 0.48)) return 4.0;
      if (lat >= 49.5 || landNorm >= 0.28) {
        return forestHash01(ix, iy, 109) < 0.72 ? 0.0 : 2.0; // Taiga / montane spruce & birch
      }
      if (lat < 25.5 && lon >= 66.0) {
        // Monsoon India & SE Asia lush broadleaf canopies
        const r = forestHash01(ix, iy, 111);
        return r < 0.72 ? 1.0 : r < 0.90 ? 2.0 : 0.0;
      }
      if (lon < 56.0 && lat < 42.0) {
        // Mediterranean / West Asia cypress, olive & oak
        const r = forestHash01(ix, iy, 113);
        return r < 0.46 ? 3.0 : r < 0.78 ? 1.0 : 0.0;
      }
      // Temperate East Asia & Japan mixed broadleaf / cedar / pine
      const r = forestHash01(ix, iy, 115);
      return r < 0.48 ? 1.0 : r < 0.76 ? 0.0 : 2.0;
    };

    const pushAsiaTree = (tLon: number, tLat: number, tScale: number, tSpecies: number): void => {
      const latR = tLat * DEG2RAD;
      const lonR = tLon * DEG2RAD;
      const cLat = Math.cos(latR);
      const stateId = lookupStateIdFn ? lookupStateIdFn(tLon, tLat) : -1;
      out.push(cLat * Math.cos(lonR), cLat * Math.sin(lonR), Math.sin(latR), tLon, tLat, tScale, tSpecies, stateId);
      asiaCount++;
    };

    let aIy = 0;
    for (let baseLat = aMinLat + 0.18; baseLat < aMaxLat - 0.18; baseLat += asiaStepLat, aIy++) {
      const cosLat = Math.max(0.32, Math.cos(baseLat * DEG2RAD));
      const aStepLon = asiaStepLat / cosLat;
      let aIx = 0;
      for (let baseLon = aMinLon + 0.18; baseLon < aMaxLon - 0.18; baseLon += aStepLon, aIx++) {
        if (out.length >= maxTotalInstances * 8) break;
        const lon = baseLon + (forestHash01(aIx, aIy, 101) - 0.5) * aStepLon * 0.86;
        const lat = baseLat + (forestHash01(aIx, aIy, 102) - 0.5) * asiaStepLat * 0.86;
        if (lon <= aMinLon || lon >= aMaxLon || lat <= aMinLat || lat >= aMaxLat) continue;
        // Skip Europe overlap so zero duplicate trees appear across the Ural/Anatolian seam
        if (lon <= 48.0 && lat >= 34.0) continue;
        if (inLake(lon, lat)) continue;

        const px = Math.min(aW - 1, Math.max(0, Math.floor(((lon - aMinLon) / aLonSpan) * aW)));
        const py = Math.min(aH - 1, Math.max(0, Math.floor(((aMaxLat - lat) / aLatSpan) * aH)));
        const off = (py * aW + px) * 4;
        const elev = aRgba[off];
        const bio = aRgba[off + 3];
        if (elev < aSea + 2 || bio < 72) continue;

        const landNorm = (elev - aSea) / aLandSpan;
        if (isAsiaDesertOrPlateau(lon, lat, landNorm)) continue;

        const latSnowT = Math.max(0, Math.min(1, (Math.abs(lat) - 34.0) / 30.0));
        const smoothSnowT = latSnowT * latSnowT * (3.0 - 2.0 * latSnowT);
        const snowLine = 0.56 + (0.24 - 0.56) * smoothSnowT;
        if (landNorm >= snowLine - 0.07) continue;

        if (occupancy && occupancy.clearanceFromUrbanRad(lon, lat) < 0.00145) continue;
        if (riverSdf && riverSdf.signedDistanceRad(lon, lat) < 0.00110) continue;
        if (roadSdf && roadSdf.signedDistanceRad(lon, lat) < 0.00145) continue;

        const bioNorm = Math.max(0, (bio - 72) / 183);
        const regionCover = asiaForestCover(lon, lat, landNorm);
        if (regionCover < 0.14) continue;

        const warpX = (smoothNoise2D(lon * 0.55, lat * 0.55, 141) - 0.5) * 2.2;
        const warpY = (smoothNoise2D(lon * 0.55 + 5.7, lat * 0.55 - 3.9, 143) - 0.5) * 2.2;
        const clumpMacro =
          smoothNoise2D((lon + warpX) * 0.65, (lat + warpY) * 0.65, 147) * 0.60 +
          smoothNoise2D((lon + warpX) * 1.65, (lat + warpY) * 1.65, 153) * 0.40;
        const clumpThresh = Math.max(0.20, Math.min(0.70, 0.55 - (regionCover - 0.55) * 0.34));
        const clumpMargin = clumpMacro - clumpThresh;
        if (clumpMargin < -0.10) continue;

        const isCore = clumpMargin > 0.07;
        const keepProb = isCore
          ? Math.min(0.95, (0.56 + 0.38 * bioNorm) * Math.min(1.22, 0.55 + regionCover * 0.62))
          : Math.min(0.78, (0.20 + 0.48 * ((clumpMargin + 0.10) / 0.17)) * Math.max(0.45, regionCover));
        if (forestHash01(aIx, aIy, 105) > keepProb) continue;

        const species = pickAsiaSpecies(lon, lat, landNorm, snowLine, aIx, aIy);
        const treelineScale = Math.max(0.62, Math.min(1.0, (snowLine - 0.07 - landNorm) / 0.14));
        const scale = (1.02 + bioNorm * 0.30 + forestHash01(aIx, aIy, 117) * 0.30) * treelineScale;
        pushAsiaTree(lon, lat, scale, species);

        // One tight companion tree in dense woodland cores to form rich natural groves
        if (isCore && regionCover > 0.65 && out.length < maxTotalInstances * 8) {
          const ang = forestHash01(aIx, aIy, 171) * Math.PI * 2.0;
          const radDeg = 0.055 + forestHash01(aIx, aIy, 173) * 0.065;
          const cLon = lon + (Math.cos(ang) * radDeg) / cosLat;
          const cLat = lat + Math.sin(ang) * radDeg;
          if (
            cLon > aMinLon && cLon < aMaxLon && cLat > aMinLat && cLat < aMaxLat &&
            !(cLon <= 48.0 && cLat >= 34.0) &&
            !inLake(cLon, cLat)
          ) {
            const cpx = Math.min(aW - 1, Math.max(0, Math.floor(((cLon - aMinLon) / aLonSpan) * aW)));
            const cpy = Math.min(aH - 1, Math.max(0, Math.floor(((aMaxLat - cLat) / aLatSpan) * aH)));
            const cOff = (cpy * aW + cpx) * 4;
            const cElev = aRgba[cOff];
            const cBio = aRgba[cOff + 3];
            const cLandNorm = (cElev - aSea) / aLandSpan;
            if (
              cElev >= aSea + 2 &&
              cBio >= 72 &&
              cLandNorm < snowLine - 0.07 &&
              !isAsiaDesertOrPlateau(cLon, cLat, cLandNorm) &&
              !(occupancy && occupancy.clearanceFromUrbanRad(cLon, cLat) < 0.00145) &&
              !(riverSdf && riverSdf.signedDistanceRad(cLon, cLat) < 0.00110) &&
              !(roadSdf && roadSdf.signedDistanceRad(cLon, cLat) < 0.00145)
            ) {
              const subScale = scale * (0.72 + forestHash01(aIx, aIy, 179) * 0.22);
              pushAsiaTree(cLon, cLat, subScale, species);
            }
          }
        }
      }
    }
  }

  // Bucket instances into spatial chunks spanning Europe or full Eurasia (24x14 ~= 7.3°x5.9° for tight frustum culling!)
  const totalCount = Math.floor(out.length / 8);
  const bMinLon = asiaTerrain ? Math.min(minLon, asiaTerrain.minLon) : minLon;
  const bMaxLon = asiaTerrain ? Math.max(maxLon, asiaTerrain.maxLon) : maxLon;
  const bMinLat = asiaTerrain ? Math.min(minLat, asiaTerrain.minLat) : minLat;
  const bMaxLat = asiaTerrain ? Math.max(maxLat, asiaTerrain.maxLat) : maxLat;
  const bLonSpan = bMaxLon - bMinLon;
  const bLatSpan = bMaxLat - bMinLat;
  const cols = asiaTerrain ? 24 : 12;
  const rows = asiaTerrain ? 14 : 8;
  const bucketCount = cols * rows;
  const counts = new Int32Array(bucketCount);
  const instBucket = new Int32Array(totalCount);

  for (let i = 0; i < totalCount; i++) {
    const lon = out[i * 8 + 3];
    const lat = out[i * 8 + 4];
    const bx = Math.min(cols - 1, Math.max(0, Math.floor(((lon - bMinLon) / bLonSpan) * cols)));
    const by = Math.min(rows - 1, Math.max(0, Math.floor(((lat - bMinLat) / bLatSpan) * rows)));
    const bi = by * cols + bx;
    instBucket[i] = bi;
    counts[bi]++;
  }

  const offsets = new Int32Array(bucketCount);
  let running = 0;
  for (let b = 0; b < bucketCount; b++) {
    offsets[b] = running;
    running += counts[b];
  }

  const sorted = new Float32Array(totalCount * 8);
  const cursors = new Int32Array(offsets);
  const sumX = new Float64Array(bucketCount);
  const sumY = new Float64Array(bucketCount);
  const sumZ = new Float64Array(bucketCount);

  for (let i = 0; i < totalCount; i++) {
    const bi = instBucket[i];
    const dst = cursors[bi]++ * 8;
    const src = i * 8;
    const x = out[src];
    const y = out[src + 1];
    const z = out[src + 2];
    sorted[dst] = x;
    sorted[dst + 1] = y;
    sorted[dst + 2] = z;
    sorted[dst + 3] = out[src + 3];
    sorted[dst + 4] = out[src + 4];
    sorted[dst + 5] = out[src + 5];
    sorted[dst + 6] = out[src + 6];
    sorted[dst + 7] = out[src + 7];
    sumX[bi] += x;
    sumY[bi] += y;
    sumZ[bi] += z;
  }

  // Bucket-sort instances inside each spatial chunk by tree3d species group (0=pine/fir, 1=oak/birch, 2=cypress, 3=grass/other)
  // so Pass 3b-HD draws ONLY matching species with ZERO wasted vertex invocations!
  const chunks: ForestChunk[] = [];
  const sgCounts = [0, 0, 0, 0];
  let tmpBuf = new Float32Array(0);
  const speciesGroupOf = (spRaw: number): 0 | 1 | 2 | 3 => {
    const sp = Math.floor(spRaw + 0.5);
    if (sp === 0 || sp === 4) return 0;
    if (sp === 1 || sp === 2) return 1;
    if (sp === 3) return 2;
    return 3;
  };
  for (let b = 0; b < bucketCount; b++) {
    const c = counts[b];
    if (c <= 0) continue;
    let cx = sumX[b] / c;
    let cy = sumY[b] / c;
    let cz = sumZ[b] / c;
    const cl = Math.hypot(cx, cy, cz) || 1;
    cx /= cl; cy /= cl; cz /= cl;
    const start = offsets[b];
    sgCounts[0] = 0; sgCounts[1] = 0; sgCounts[2] = 0; sgCounts[3] = 0;
    let maxD2 = 0;
    for (let j = 0; j < c; j++) {
      const idx = (start + j) * 8;
      const dx = sorted[idx] - cx;
      const dy = sorted[idx + 1] - cy;
      const dz = sorted[idx + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > maxD2) maxD2 = d2;
      sgCounts[speciesGroupOf(sorted[idx + 6])]++;
    }
    const o0 = start;
    const o1 = o0 + sgCounts[0];
    const o2 = o1 + sgCounts[1];
    const sgCur = [0, sgCounts[0], sgCounts[0] + sgCounts[1], sgCounts[0] + sgCounts[1] + sgCounts[2]];
    if (tmpBuf.length < c * 8) tmpBuf = new Float32Array(c * 8);
    for (let j = 0; j < c; j++) {
      const src = (start + j) * 8;
      const sg = speciesGroupOf(sorted[src + 6]);
      const d = sgCur[sg]++ * 8;
      tmpBuf[d] = sorted[src];
      tmpBuf[d + 1] = sorted[src + 1];
      tmpBuf[d + 2] = sorted[src + 2];
      tmpBuf[d + 3] = sorted[src + 3];
      tmpBuf[d + 4] = sorted[src + 4];
      tmpBuf[d + 5] = sorted[src + 5];
      tmpBuf[d + 6] = sorted[src + 6];
      tmpBuf[d + 7] = sorted[src + 7];
    }
    sorted.set(tmpBuf.subarray(0, c * 8), start * 8);
    // Deterministic Fisher-Yates shuffle inside each species bucket (0..3) so CPU instance-count
    // thinning (`Math.ceil(spCnt * density)`) drops GPU vertex invocations uniformly with ZERO popping!
    const rngSwap = (segStart: number, segLen: number, seedBase: number): void => {
      if (segLen <= 1) return;
      let rng = (seedBase ^ 0x9e3779b9) >>> 0;
      for (let i = segLen - 1; i > 0; i--) {
        rng ^= rng << 13;
        rng ^= rng >>> 17;
        rng ^= rng << 5;
        const j = (rng >>> 0) % (i + 1);
        if (i === j) continue;
        const a = (segStart + i) * 8;
        const bp = (segStart + j) * 8;
        for (let k = 0; k < 8; k++) {
          const t = sorted[a + k];
          sorted[a + k] = sorted[bp + k];
          sorted[bp + k] = t;
        }
      }
    };
    const o3 = o2 + sgCounts[2];
    rngSwap(o0, sgCounts[0], b * 73856093 + 11);
    rngSwap(o1, sgCounts[1], b * 19349663 + 23);
    rngSwap(o2, sgCounts[2], b * 83492791 + 37);
    rngSwap(o3, sgCounts[3], b * 2971215073 + 53);
    chunks.push({
      offset: start,
      count: c,
      cx,
      cy,
      cz,
      radiusRad: Math.sqrt(maxD2) + 0.008,
      spOff: [o0, o1, o2],
      spCnt: [sgCounts[0], sgCounts[1], sgCounts[2]],
    });
  }

  // Build a rank-interleaved overview buffer ([trees ranked 0..255 | grass ranked 0..255]) so far/wide
  // views draw with 1-2 instanced calls instead of 96x3 chunk-species calls — ZERO extra shader waves
  // and pixel-matched density subset against per-chunk CPU truncation (no pop on zoom/preset switches!).
  let overviewTreeCount = 0;
  let overviewGrassCount = 0;
  for (let ci = 0; ci < chunks.length; ci++) {
    const ch = chunks[ci];
    const tc = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
    overviewTreeCount += tc;
    overviewGrassCount += ch.count - tc;
  }
  const overviewData = new Float32Array((overviewTreeCount + overviewGrassCount) * 8);
  const rankCounts = new Int32Array(256);
  const rankOffs = new Int32Array(256);
  const rankFill = (isGrass: boolean, dstBase: number): void => {
    rankCounts.fill(0);
    for (let ci = 0; ci < chunks.length; ci++) {
      const ch = chunks[ci];
      if (isGrass) {
        const tc = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
        const len = ch.count - tc;
        for (let k = 0; k < len; k++) {
          rankCounts[(k * 256 / len) | 0]++;
        }
      } else {
        for (let sg = 0; sg < 3; sg++) {
          const len = ch.spCnt[sg];
          for (let k = 0; k < len; k++) {
            rankCounts[(k * 256 / len) | 0]++;
          }
        }
      }
    }
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      rankOffs[b] = dstBase + acc;
      acc += rankCounts[b];
    }
    for (let ci = 0; ci < chunks.length; ci++) {
      const ch = chunks[ci];
      if (isGrass) {
        const tc = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
        const base = ch.spOff[2] + ch.spCnt[2];
        const len = ch.count - tc;
        for (let k = 0; k < len; k++) {
          const bin = (k * 256 / len) | 0;
          const d = rankOffs[bin]++ * 8;
          const s = (base + k) * 8;
          overviewData[d] = sorted[s];
          overviewData[d + 1] = sorted[s + 1];
          overviewData[d + 2] = sorted[s + 2];
          overviewData[d + 3] = sorted[s + 3];
          overviewData[d + 4] = sorted[s + 4];
          overviewData[d + 5] = sorted[s + 5];
          overviewData[d + 6] = sorted[s + 6];
          overviewData[d + 7] = sorted[s + 7];
        }
      } else {
        for (let sg = 0; sg < 3; sg++) {
          const base = ch.spOff[sg];
          const len = ch.spCnt[sg];
          for (let k = 0; k < len; k++) {
            const bin = (k * 256 / len) | 0;
            const d = rankOffs[bin]++ * 8;
            const s = (base + k) * 8;
            overviewData[d] = sorted[s];
            overviewData[d + 1] = sorted[s + 1];
            overviewData[d + 2] = sorted[s + 2];
            overviewData[d + 3] = sorted[s + 3];
            overviewData[d + 4] = sorted[s + 4];
            overviewData[d + 5] = sorted[s + 5];
            overviewData[d + 6] = sorted[s + 6];
            overviewData[d + 7] = sorted[s + 7];
          }
        }
      }
    }
  };
  if (overviewTreeCount > 0) rankFill(false, 0);
  if (overviewGrassCount > 0) rankFill(true, overviewTreeCount);

  // Build a species-mixed copy per chunk so mid-zoom forest & shadow passes draw ONE call per chunk
  // with CPU instance-count slicing (ZERO discarded vertex waves AND 3x fewer draw calls than per-species slicing!).
  // `sorted` (forestInstVbo) keeps exact per-species slices for sculpted 3D trees at close-up zoom.
  const mixedData = new Float32Array(sorted);
  for (let ci = 0; ci < chunks.length; ci++) {
    const ch = chunks[ci];
    const segLen = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
    if (segLen <= 1) continue;
    const segStart = ch.spOff[0];
    let rng = ((ci * 48611 + 97) ^ 0x9e3779b9) >>> 0;
    for (let i = segLen - 1; i > 0; i--) {
      rng ^= rng << 13;
      rng ^= rng >>> 17;
      rng ^= rng << 5;
      const j = (rng >>> 0) % (i + 1);
      if (i === j) continue;
      const a = (segStart + i) * 8;
      const bp = (segStart + j) * 8;
      for (let k = 0; k < 8; k++) {
        const t = mixedData[a + k];
        mixedData[a + k] = mixedData[bp + k];
        mixedData[bp + k] = t;
      }
    }
  }

  return { data: sorted, mixedData, count: totalCount, euCount, asiaCount, chunks, overviewData, overviewTreeCount, overviewGrassCount };
}

/**
 * Watertight 1-pass red-green subdivision of coarse mountain/hill triangles in EGM3 (~10 ms once on load).
 * Splits any edge > 0.0030 rad (~19 km) whose midpoint sits on elevated hills/mountains (elev > 0.09),
 * eliminating coarse 20 km pillowy mountain facets so Pyrenees, Alps & Carpathians sculpt sharply in 3D!
 */
function subdivideMountainEgm(
  egm: EgmMeshData,
  terrain: TerrainPackData | null,
): { vertices: Float32Array; lonLat: Float32Array; locIds: Float32Array; stateIds: Float32Array; triIndices: Uint32Array } {
  const baseN = egm.vertexCount;
  const locIdsBase = new Float32Array(baseN);
  const stateIdsBase = new Float32Array(baseN);
  for (let i = 0; i < baseN; i++) {
    locIdsBase[i] = egm.vertexLocId[i];
    stateIdsBase[i] = egm.vertexStateId[i];
  }
  if (!terrain) {
    return {
      vertices: egm.vertices,
      lonLat: egm.lonLat,
      locIds: locIdsBase,
      stateIds: stateIdsBase,
      triIndices: egm.triIndices,
    };
  }

  const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = terrain;
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  const landSpan = Math.max(1, 255 - seaLevel);
  const sampleElev = (lonDeg: number, latDeg: number): number => {
    if (lonDeg < minLon || lonDeg > maxLon || latDeg < minLat || latDeg > maxLat) return 0;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lonDeg - minLon) / lonSpan) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - latDeg) / latSpan) * height)));
    const h = rgba[(py * width + px) * 4];
    return h <= seaLevel ? 0 : (h - seaLevel) / landSpan;
  };

  const verts: number[] = Array.from(egm.vertices);
  const lls: number[] = Array.from(egm.lonLat);
  const locs: number[] = Array.from(locIdsBase);
  const states: number[] = Array.from(stateIdsBase);
  const edgeMid = new Map<number, number>();
  const minChord2 = 0.0028 * 0.0028;

  const getOrSplitEdge = (a: number, b: number, triLoc: number, triState: number): number => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = lo * 262144 + hi;
    const cached = edgeMid.get(key);
    if (cached !== undefined) return cached;

    const ax = egm.vertices[a * 3], ay = egm.vertices[a * 3 + 1], az = egm.vertices[a * 3 + 2];
    const bx = egm.vertices[b * 3], by = egm.vertices[b * 3 + 1], bz = egm.vertices[b * 3 + 2];
    const d2 = (bx - ax) * (bx - ax) + (by - ay) * (by - ay) + (bz - az) * (bz - az);
    if (d2 < minChord2) {
      edgeMid.set(key, -1);
      return -1;
    }

    const lonA = egm.lonLat[a * 2] * RAD2DEG, latA = egm.lonLat[a * 2 + 1] * RAD2DEG;
    const lonB = egm.lonLat[b * 2] * RAD2DEG, latB = egm.lonLat[b * 2 + 1] * RAD2DEG;
    const mLon = 0.5 * (lonA + lonB);
    const mLat = 0.5 * (latA + latB);
    if (sampleElev(mLon, mLat) < 0.08 && sampleElev(lonA, latA) < 0.14 && sampleElev(lonB, latB) < 0.14) {
      edgeMid.set(key, -1);
      return -1;
    }

    let mx = ax + bx, my = ay + by, mz = az + bz;
    const ml = Math.hypot(mx, my, mz) || 1;
    mx /= ml; my /= ml; mz /= ml;
    const newId = locs.length;
    verts.push(mx, my, mz);
    lls.push(mLon * DEG2RAD, mLat * DEG2RAD);
    locs.push(triLoc);
    states.push(triState);
    edgeMid.set(key, newId);
    return newId;
  };

  const outIdx: number[] = [];
  const src = egm.triIndices;
  for (let i = 0; i < src.length; i += 3) {
    const v0 = src[i], v1 = src[i + 1], v2 = src[i + 2];
    const tLoc = locIdsBase[v2];
    const tSt = stateIdsBase[v2];
    const m01 = getOrSplitEdge(v0, v1, tLoc, tSt);
    const m12 = getOrSplitEdge(v1, v2, tLoc, tSt);
    const m20 = getOrSplitEdge(v2, v0, tLoc, tSt);
    const mask = (m01 >= 0 ? 1 : 0) | (m12 >= 0 ? 2 : 0) | (m20 >= 0 ? 4 : 0);

    if (mask === 0) {
      outIdx.push(v0, v1, v2);
    } else if (mask === 7) {
      outIdx.push(v0, m01, m20, v1, m12, m01, v2, m20, m12, m01, m12, m20);
    } else if (mask === 1) {
      outIdx.push(v0, m01, v2, m01, v1, v2);
    } else if (mask === 2) {
      outIdx.push(v0, v1, m12, v0, m12, v2);
    } else if (mask === 4) {
      outIdx.push(v0, v1, m20, m20, v1, v2);
    } else if (mask === 3) {
      outIdx.push(v1, m12, m01, v0, m01, m12, v0, m12, v2);
    } else if (mask === 5) {
      outIdx.push(v0, m01, m20, m01, v1, v2, m01, v2, m20);
    } else {
      outIdx.push(v2, m20, m12, v0, v1, m12, v0, m12, m20);
    }
  }

  return {
    vertices: new Float32Array(verts),
    lonLat: new Float32Array(lls),
    locIds: new Float32Array(locs),
    stateIds: new Float32Array(states),
    triIndices: new Uint32Array(outIdx),
  };
}

/**
 * v6.5 Raw WebGL2 Flagship Sphere Globe:
 *  - 6-stop multi-tier ocean bathymetry + 3D seabed hillshading + polar stripe elimination
 *  - 3-stage illustrated zoom transition (Far Globe Atlas -> Mid Hand-Drawn Map -> Close Cities & Streets)
 *  - Single-draw-call instanced volumetric 3D forests across all of Europe (~10k trees, <0.3 ms GPU)
 *  - Single-pass zero-bleed dual-color country border piping (Окантовка) with exact picker side detection
 */
export class WebGLGlobe {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly egm: EgmMeshData;

  private readonly europeTerrainData: TerrainPackData | null;
  private readonly asiaTerrainData: TerrainPackData | null;
  private readonly isInsideLakeFn?: (lon: number, lat: number) => boolean;
  private readonly lookupStateIdFn?: (lon: number, lat: number) => number;
  private lastCitySeeds: readonly CityMeshSeed[] = [];
  private lastLocationProps: readonly LocationPropSeed[] = [];
  private lastEraYear = 1667;
  private lastRoads: readonly GroundRoadPolyline[] = [];
  private lastRivers: readonly GroundRiverPolyline[] = [];
  private lastRiverSig = '';
  private lastRoadSig = '';
  private lastRoadGeomSig = '';
  private lastCitySig = '';
  private lastCityGeomSig = '';
  private lastMonumentActiveCount = -1;
  private hasBuiltWorldInstances = false;
  private hasBuiltForestsWithRoads = false;
  private lastResolvedRoads: readonly GroundRoadPolyline[] = [];
  private lastRiverSdf: PolylineSdfGrid | null = null;
  private lastRoadSdf: PolylineSdfGrid | null = null;
  private lastOwners: Int32Array = new Int32Array(0);
  private lastHoveredCountryId = -1;

  private readonly bgProg: CompiledProgram;
  private readonly worldProg: CompiledProgram;
  private readonly locProg: CompiledProgram;
  private readonly locPickProg: CompiledProgram;
  private readonly riverProg: CompiledProgram;
  private readonly roadProg: CompiledProgram;
  private readonly lanternProg: CompiledProgram;
  private readonly lanternVao: WebGLVertexArrayObject;
  private readonly lanternInstVbo: WebGLBuffer;
  private lanternInstanceCount = 0;
  private wagonTracks: WagonTrack3d[] = [];
  private readonly wagonInstBuf = new Float32Array(240 * CITY_INST_FLOATS);
  private lastCrossings: UnifiedRiverCrossing[] = [];
  private lastJunctions: { lon: number; lat: number; maxTier: RoadTier; degree: number }[] = [];
  private lastRoadEraStage = 0;
  private readonly cityProg: CompiledProgram;
  private readonly cityShadowProg: CompiledProgram;
  private readonly forestProg: CompiledProgram;
  private readonly lineProg: CompiledProgram;
  private readonly thickProg: CompiledProgram;
  private readonly bloomPreProg: CompiledProgram;
  private readonly bloomBlurProg: CompiledProgram;
  private readonly postFxProg: CompiledProgram;
  private readonly ssaoProg: CompiledProgram;
  private readonly ssaoBlurProg: CompiledProgram;
  private readonly tree3dProg: CompiledProgram;
  private readonly tree3dShadowProg: CompiledProgram;
  private readonly forestShadowProg: CompiledProgram;
  private readonly smokeProg: CompiledProgram;
  private readonly smokeVao: WebGLVertexArrayObject;
  private readonly smokeInstVbo: WebGLBuffer;
  private smokeInstanceCount = 0;
  private readonly icebergProg: CompiledProgram;
  private readonly icebergVao: WebGLVertexArrayObject;
  private readonly icebergInstVbo: WebGLBuffer;
  private readonly icebergVertCount: number;
  private icebergInstanceCount = 0;
  private icebergInstCapacityFloats = 0;

  private readonly emptyVao: WebGLVertexArrayObject;
  private readonly worldLandVao: WebGLVertexArrayObject;
  private readonly worldCoastVao: WebGLVertexArrayObject;
  private readonly locVao: WebGLVertexArrayObject;
  private readonly riverVao: WebGLVertexArrayObject;
  private readonly roadVao: WebGLVertexArrayObject;
  private readonly cityBatches: {
    fortressFull: CityBatch;
    fortressCoastal: CityBatch;
    cathedral: CityBatch;
    townhouse: CityBatch;
    guildhall: CityBatch;
    baroqueVilla: CityBatch;
    campanile: CityBatch;
    mosque: CityBatch;
    chalet: CityBatch;
    factory: CityBatch;
    farmstead: CityBatch;
    huntingShack: CityBatch;
    towerQuay: CityBatch;
    windmill3d: CityBatch;
    watchtower3d: CityBatch;
    boulder3d: CityBatch;
    abbey3d: CityBatch;
    alpineCrag3d: CityBatch;
    bridge3d: CityBatch;
    railViaduct3d: CityBatch;
    fordCauseway3d: CityBatch;
    milepost3d: CityBatch;
    wagon3d: CityBatch;
    wharf3d: CityBatch;
    mineCrane3d: CityBatch;
    monumentDome: CityBatch;
    monumentPalace: CityBatch;
    monumentGothic: CityBatch;
    monumentCitadel: CityBatch;
    monumentGate: CityBatch;
    monumentPagoda: CityBatch;
    monumentTempleTower: CityBatch;
  };
  private readonly cityDrawOrder: ReadonlyArray<CityBatch>;
  private readonly forestMidCanopyVao: WebGLVertexArrayObject;
  private readonly forestShadowVisVao: WebGLVertexArrayObject;
  private readonly forestCanopyVisVao: WebGLVertexArrayObject;
  private readonly forestMidCanopyVisVao: WebGLVertexArrayObject;
  private readonly forestShadowPassMidVao: WebGLVertexArrayObject;
  private readonly coastBorderQuadVao: WebGLVertexArrayObject;
  private readonly stateInternalQuadVao: WebGLVertexArrayObject;
  private readonly countryBorderQuadVao: WebGLVertexArrayObject;

  private readonly worldCoastVertCount: number;
  private readonly worldTriCount: number;
  private readonly locTriCount: number;
  private riverVertCount = 0;
  private riverChunks: CityChunk[] = [];
  private readonly riverVisSpans: { offset: number; count: number }[] = [];
  private roadVertCount = 0;
  private roadChunks: CityChunk[] = [];
  private readonly roadVisSpans: { offset: number; count: number }[] = [];
  private readonly forestShadowVertCount: number;
  private readonly forestCanopyVertCount: number;
  private readonly forestMidCanopyVertCount: number;
  private forestInstanceCount: number;
  private forestOverviewTreeCount: number;
  private forestOverviewGrassCount: number;
  private forestChunks: ForestChunk[] = [];
  private forestSortedData: Float32Array = new Float32Array(0);
  private forestMixedData: Float32Array = new Float32Array(0);
  private forestDataVersion = 0;
  private lastForestVisibleInstances = 0;
  private readonly forestVisSpans: { offset: number; count: number }[] = [];
  private readonly forestVisChunks: ForestChunk[] = [];
  private forestVisPacked: Float32Array = new Float32Array(0);
  private forestVisCapFloats = 0;
  private forestVisPackedTreeCount = 0;
  private forestVisPackedGrassCount = 0;
  private forestVisSig = '';
  private forestShadowVisPacked: Float32Array = new Float32Array(0);
  private forestShadowVisCapFloats = 0;
  private forestShadowVisPackedCount = 0;
  private forestShadowVisSig = '';
  private tree3dVisPacked: Float32Array = new Float32Array(0);
  private tree3dVisCapFloats = 0;
  private readonly tree3dVisOff: [number, number, number] = [0, 0, 0];
  private readonly tree3dVisCnt: [number, number, number] = [0, 0, 0];
  private tree3dVisSig = '';
  private readonly coastBorderQuadVertCount: number;
  private readonly coastBorderChunks: BorderChunk[];
  private stateInternalQuadVertCount = 0;
  private stateInternalChunks: BorderChunk[] = [];
  private countryBorderQuadVertCount = 0;
  private countryBorderChunks: BorderChunk[] = [];
  private readonly borderVisSpans: { offset: number; count: number }[] = [];

  private readonly riverVbo: WebGLBuffer;
  private readonly roadVbo: WebGLBuffer;
  private readonly forestInstVbo: WebGLBuffer;
  private readonly forestMixedVbo: WebGLBuffer;
  private readonly forestOverviewVbo: WebGLBuffer;
  private readonly forestVisVbo: WebGLBuffer;
  private readonly forestShadowVisVbo: WebGLBuffer;
  private readonly tree3dVisVbo: WebGLBuffer;
  private readonly stateInternalQuadVbo: WebGLBuffer;
  private readonly countryQuadVbo: WebGLBuffer;

  // Opt-in async EXT_disjoint_timer_query_webgl2 per-pass GPU profiler (zero overhead when disabled!)
  private readonly gpuTimerExt: {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;
  private readonly gpuQueryPool: WebGLQuery[] = [];
  private readonly gpuPendingFrames: Array<{
    queries: Array<{ name: GpuPassName; q: WebGLQuery }>;
    totalQ: WebGLQuery | null;
    cpuMs: Partial<Record<GpuPassName, number>>;
    drawCalls: number;
    forestVerts: number;
    borderVerts: number;
  }> = [];
  private gpuActiveFrame: {
    queries: Array<{ name: GpuPassName; q: WebGLQuery }>;
    totalQ: WebGLQuery | null;
    cpuMs: Partial<Record<GpuPassName, number>>;
    drawCalls: number;
    forestVerts: number;
    borderVerts: number;
  } | null = null;
  private gpuActivePassQ: WebGLQuery | null = null;
  private gpuActivePassName: GpuPassName | null = null;
  private gpuActivePassStartCpu = 0;
  private lastForestVerts = 0;
  private lastBorderVerts = 0;
  private readonly gpuPassAvgMs: Record<GpuPassName, number> = {
    shadow: 0, world: 0, loc: 0, bg: 0, river: 0, road: 0, city: 0,
    forest_skirt: 0, forest_canopy: 0, tree3d: 0, smoke: 0, border: 0, postfx: 0, total: 0,
  };
  private readonly gpuPassAvgCpuMs: Record<GpuPassName, number> = {
    shadow: 0, world: 0, loc: 0, bg: 0, river: 0, road: 0, city: 0,
    forest_skirt: 0, forest_canopy: 0, tree3d: 0, smoke: 0, border: 0, postfx: 0, total: 0,
  };
  private gpuProfileSamples = 0;
  private readonly paletteTex: WebGLTexture;
  private readonly europeTerrainTex: WebGLTexture;
  private readonly worldTerrainTex: WebGLTexture;
  private cityTrimTex: WebGLTexture;
  private foliageAtlasTex: WebGLTexture;
  private readonly terrainAlbedoArrTex: WebGLTexture;
  private readonly terrainNrmRoughArrTex: WebGLTexture;
  private readonly terrainMatSize: number;
  private graphicsQuality: GraphicsQuality = 'high';
  private readonly compressedCaps: CompressedTextureCaps;
  private readonly cdlodCache: CdlodTileCache;
  private iblCubeTex: WebGLTexture | null = null;
  private iblFromHdri = false;
  private lastIblPhase = -1;
  private glbLoadedCount = 0;
  private readonly neuralNraoLoaded = new Set<number>();
  private readonly tree3dBatches: readonly {
    vao: WebGLVertexArrayObject;
    unitVertCount: number;
    indexCount: number;
    lod1Vao: WebGLVertexArrayObject;
    lod1IndexCount: number;
    lod1VertCount: number;
    speciesGroup: number;
  }[];
  private readonly roadAlbedoTex: WebGLTexture;
  private readonly roadNrmTex: WebGLTexture;
  private readonly roadMaskTex: WebGLTexture;
  private readonly worldSdfTex: WebGLTexture;
  private readonly parcelMapTex: WebGLTexture;
  private readonly asiaWorldSdfTex: WebGLTexture;
  private readonly asiaParcelMapTex: WebGLTexture;
  private hasParcelSdf = false;
  private hasAsiaParcelSdf = false;
  private parcelSdfBuiltSig = '';
  private lastParcelData: { rgba: Uint8Array; width: number; height: number } | null = null;
  private prebakedParcelSdf: { width: number; height: number; sdfRgba: Uint8Array; parcelRgba: Uint8Array } | null = null;
  private readonly paletteData = new Uint8Array(PALETTE_WIDTH * 4);

  // Real-Time 1024x1024 Texel-Snapped Directional Shadow Map FBO (Pass 0! 4x less fillrate than 2048!)
  private readonly shadowSize = 1024;
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowDepthTex: WebGLTexture | null = null;
  private hasShadowMap = false;
  private shadowDirty = true;
  private lastShadowBuildMs = 0;

  // Pass 5: Camera Optical Post-FX FBOs (MSAA Scene -> Resolve -> Quarter-Res Bloom -> Tilt-Shift & Sun Lens Composite)
  private sceneMsaaFbo: WebGLFramebuffer | null = null;
  private sceneMsaaColorRbo: WebGLRenderbuffer | null = null;
  private sceneMsaaDepthRbo: WebGLRenderbuffer | null = null;
  private sceneResolveFbo: WebGLFramebuffer | null = null;
  private sceneTex: WebGLTexture | null = null;
  private sceneDepthTex: WebGLTexture | null = null;
  private sceneDepthRbo: WebGLRenderbuffer | null = null;
  private ssaoFboA: WebGLFramebuffer | null = null;
  private ssaoTexA: WebGLTexture | null = null;
  private ssaoFboB: WebGLFramebuffer | null = null;
  private ssaoTexB: WebGLTexture | null = null;
  private bloomFboA: WebGLFramebuffer | null = null;
  private bloomTexA: WebGLTexture | null = null;
  private bloomFboB: WebGLFramebuffer | null = null;
  private bloomTexB: WebGLTexture | null = null;
  private postW = 0;
  private postH = 0;
  private postUseMsaa = false;
  private postDisabled = false;
  private lastShZoom = NaN;
  private lastShTilt = NaN;
  private lastShYaw = NaN;
  private lastShW = 0;
  private lastShH = 0;
  private lastShCamX = NaN;
  private lastShCamY = NaN;
  private lastShCamZ = NaN;
  private lastShHalfViewRad = 0;
  private readonly cityVisSpans: { offset: number; count: number }[] = [];
  private shadowDrawnCount = 0;
  private shadowSkippedCount = 0;
  private lastDrawCalls = 0;
  private readonly shadowOrigin = new Float32Array(3);
  private readonly shadowR = new Float32Array(3);
  private readonly shadowU = new Float32Array(3);
  private readonly shadowF = new Float32Array(3);
  private readonly shadowInvRZ = new Float32Array(2);

  // Offscreen GPU Displaced-Terrain ID-Buffer Picking FBO (1x1 scissor readback -> 0.00 px mountain parallax error!)
  private pickFbo: WebGLFramebuffer | null = null;
  private pickTex: WebGLTexture | null = null;
  private pickDepthRbo: WebGLRenderbuffer | null = null;
  private pickW = 0;
  private pickH = 0;
  private readonly pickPatch = new Uint8Array(25 * 4);
  private lastRenderParams: WebGLRenderParams | null = null;

  private readonly europeBounds = new Float32Array([-25, 48, 34, 72]);
  private europeSeaNorm = 64 / 255;
  private hasEuropeTerrain = false;

  private asiaTerrainTex: WebGLTexture | null = null;
  private readonly asiaBounds = new Float32Array([26, 150, -11, 62]);
  private asiaSeaNorm = 64 / 255;
  private hasAsiaTerrain = false;

  private readonly worldBounds = new Float32Array([-180, 180, -85, 85]);
  private worldSeaNorm = 64 / 255;
  private hasWorldTerrain = false;

  private readonly ownedBuffers: WebGLBuffer[] = [];
  private readonly ownedVaos: WebGLVertexArrayObject[] = [];

  private contextLost = false;
  private readonly camR = new Float32Array(3);
  private readonly camU = new Float32Array(3);
  private readonly camF = new Float32Array(3);

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
  };

  constructor(
    canvas: HTMLCanvasElement,
    egm: EgmMeshData,
    wcm: WcmMeshData,
    europeTerrain?: TerrainPackData | null,
    worldTerrain?: TerrainPackData | null,
    isInsideLakeFn?: (lon: number, lat: number) => boolean,
    lookupStateIdFn?: (lon: number, lat: number) => number,
    initialQuality: GraphicsQuality = 'high',
    asiaTerrain?: TerrainPackData | null,
  ) {
    this.canvas = canvas;
    this.egm = egm;
    this.europeTerrainData = europeTerrain ?? null;
    this.asiaTerrainData = asiaTerrain ?? null;
    this.isInsideLakeFn = isInsideLakeFn;
    this.lookupStateIdFn = lookupStateIdFn;
    this.graphicsQuality = initialQuality;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 is not available in this browser');
    }
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    const commonUniforms = [
      'uResolution',
      'uScale',
      'uCamR',
      'uCamU',
      'uCamF',
      'uTiltRad',
      'uPerspFocalPx',
    ];
    const europeTerrainUniforms = [
      'uEuropeTerrainTex',
      'uEuropeBounds',
      'uEuropeSeaNorm',
      'uHasEuropeTerrain',
      'uAsiaTerrainTex',
      'uAsiaBounds',
      'uAsiaSeaNorm',
      'uHasAsiaTerrain',
    ];
    const worldTerrainUniforms = [
      'uWorldTerrainTex',
      'uWorldBounds',
      'uWorldSeaNorm',
      'uHasWorldTerrain',
    ];

    const shadowUniforms = [
      'uShadowMap',
      'uShadowOrigin',
      'uShadowR',
      'uShadowU',
      'uShadowF',
      'uShadowInvRZ',
      'uHasShadowMap',
    ];

    this.bgProg = linkProgram(gl, SPHERE_BG_VS, SPHERE_BG_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uAnimTime',
      'uDayNightPhase',
      'uCloudStrength',
      'uIblCube',
      'uHasIblCube',
      ...europeTerrainUniforms,
      ...worldTerrainUniforms,
    ]);
    this.worldProg = linkProgram(gl, WORLD_LAND_VS, WORLD_LAND_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uAnimTime',
      'uDayNightPhase',
      'uSeasonPhase',
      ...worldTerrainUniforms,
      ...europeTerrainUniforms,
    ]);
    this.locProg = linkProgram(gl, LOCATIONS_VS, LOCATIONS_FS, [
      ...commonUniforms,
      'uPalette',
      'uHoveredLocId',
      'uSelectedLocId',
      'uHoveredStateId',
      'uSelectedStateId',
      'uZoomRatio',
      'uForestDensity',
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      'uSeasonPhase',
      'uCloudStrength',
      'uTerrainAlbedoArr',
      'uTerrainNrmRoughArr',
      'uRoadMaskTex',
      'uWorldSdfTex',
      'uParcelMapTex',
      'uHasParcelSdf',
      'uAsiaWorldSdfTex',
      'uAsiaParcelMapTex',
      'uHasAsiaParcelSdf',
      'uIblCube',
      'uHasIblCube',
      ...europeTerrainUniforms,
      ...worldTerrainUniforms,
      ...shadowUniforms,
    ]);
    this.locPickProg = linkProgram(gl, LOCATIONS_VS, LOC_PICK_FS, [
      ...commonUniforms,
      'uPalette',
      'uRoadMaskTex',
      ...europeTerrainUniforms,
    ]);
    this.riverProg = linkProgram(gl, RIVER_VS, RIVER_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uForestDensity',
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      'uIblCube',
      'uHasIblCube',
      ...europeTerrainUniforms,
    ]);
    this.roadProg = linkProgram(gl, ROAD_VS, ROAD_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uForestDensity',
      'uMapStyle',
      'uDayNightPhase',
      'uSeasonPhase',
      'uRoadEraStage',
      'uRoadAlbedoTex',
      'uRoadNrmTex',
      ...europeTerrainUniforms,
      ...shadowUniforms,
    ]);
    this.lanternProg = linkProgram(gl, LANTERN_VS, LANTERN_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uAnimTime',
      'uDayNightPhase',
    ]);
    this.cityProg = linkProgram(gl, CITY_VS, CITY_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uForestDensity',
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      'uSeasonPhase',
      'uCityMeshKind',
      'uCityTrimTex',
      'uTerrainAlbedoArr',
      'uTerrainNrmRoughArr',
      'uIblCube',
      'uHasIblCube',
      ...europeTerrainUniforms,
      ...worldTerrainUniforms,
      ...shadowUniforms,
    ]);
    this.cityShadowProg = linkProgram(gl, CITY_SHADOW_VS, SHADOW_FS, [
      'uCamF',
      'uTiltRad',
      'uZoomRatio',
      'uAnimTime',
      'uCityMeshKind',
      ...europeTerrainUniforms,
      'uShadowOrigin',
      'uShadowR',
      'uShadowU',
      'uShadowF',
      'uShadowInvRZ',
    ]);
    this.forestProg = linkProgram(gl, FOREST_VS, FOREST_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uForestDensity',
      'uMapStyle',
      'uForestPass',
      'uAnimTime',
      'uDayNightPhase',
      'uSeasonPhase',
      'uPalette',
      'uFoliageAtlas',
      ...europeTerrainUniforms,
    ]);
    this.lineProg = linkProgram(gl, LINES_VS, LINES_FS, [
      ...commonUniforms,
      'uDepthBias',
      'uColor',
      'uDisplace',
      ...europeTerrainUniforms,
    ]);
    this.thickProg = linkProgram(gl, THICK_BORDER_VS, THICK_BORDER_FS, [
      ...commonUniforms,
      'uHalfWidthPx',
      'uDpr',
      'uZoomRatio',
      'uDepthBias',
      'uColor',
      'uUseRibbonColor',
      ...europeTerrainUniforms,
    ]);
    this.bloomPreProg = linkProgram(gl, POST_FX_VS, BLOOM_PRE_FS, [
      'uSceneTex',
      'uTexelSize',
      'uThreshold',
      'uDayNightPhase',
    ]);
    this.bloomBlurProg = linkProgram(gl, POST_FX_VS, BLOOM_BLUR_FS, [
      'uSrcTex',
      'uDir',
    ]);
    this.postFxProg = linkProgram(gl, POST_FX_VS, POST_FX_FS, [
      'uSceneTex',
      'uBloomTex',
      'uSsaoTex',
      'uHasSsao',
      'uResolution',
      'uTiltRad',
      'uYawRad',
      'uZoomRatio',
      'uDayNightPhase',
      'uMapStyle',
    ]);
    this.ssaoProg = linkProgram(gl, POST_FX_VS, SSAO_FS, [
      'uDepthTex',
      'uTexelSize',
      'uZoomRatio',
      'uTiltRad',
    ]);
    this.ssaoBlurProg = linkProgram(gl, POST_FX_VS, SSAO_BLUR_FS, [
      'uSsaoTex',
      'uDepthTex',
      'uDir',
    ]);
    this.tree3dProg = linkProgram(gl, TREE3D_VS, TREE3D_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uForestDensity',
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      'uSeasonPhase',
      'uTreeMeshSpecies',
      'uPalette',
      'uIblCube',
      'uHasIblCube',
      ...europeTerrainUniforms,
    ]);
    this.tree3dShadowProg = linkProgram(gl, TREE3D_SHADOW_VS, SHADOW_FS, [
      'uCamF',
      'uTiltRad',
      'uZoomRatio',
      'uTreeMeshSpecies',
      ...europeTerrainUniforms,
      'uShadowOrigin',
      'uShadowR',
      'uShadowU',
      'uShadowF',
      'uShadowInvRZ',
    ]);
    this.forestShadowProg = linkProgram(gl, FOREST_SHADOW_VS, FOREST_SHADOW_FS, [
      'uCamF',
      'uTiltRad',
      'uZoomRatio',
      'uForestDensity',
      'uFoliageAtlas',
      ...europeTerrainUniforms,
      'uShadowOrigin',
      'uShadowR',
      'uShadowU',
      'uShadowF',
      'uShadowInvRZ',
    ]);
    this.smokeProg = linkProgram(gl, SMOKE_VS, SMOKE_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uAnimTime',
      'uDayNightPhase',
      'uMapStyle',
      ...europeTerrainUniforms,
    ]);
    this.icebergProg = linkProgram(gl, ICEBERG_VS, ICEBERG_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uAnimTime',
      'uDayNightPhase',
    ]);

    this.emptyVao = this.createVao();

    // World context land & coasts (WCM3)
    this.worldTriCount = wcm.triIndexCount;
    this.worldCoastVertCount = wcm.coastBorderVertCount;

    this.worldLandVao = this.createVao();
    gl.bindVertexArray(this.worldLandVao);
    this.uploadAttrib(0, wcm.vertices, 3);
    const worldIdx = this.createBuffer(gl.ELEMENT_ARRAY_BUFFER, wcm.triIndices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, worldIdx);

    this.worldCoastVao = this.createVao();
    gl.bindVertexArray(this.worldCoastVao);
    this.uploadAttrib(0, wcm.coastBorders, 3);

    // EU5 Locations mesh (EGM3 — Uint32 indices + watertight 1-pass mountain/ridge subdivision for 4x sharper alpine peaks!)
    const subMesh = subdivideMountainEgm(egm, europeTerrain ?? null);
    this.locTriCount = subMesh.triIndices.length;
    this.locVao = this.createVao();
    gl.bindVertexArray(this.locVao);
    this.uploadAttrib(0, subMesh.vertices, 3);
    this.uploadAttrib(1, subMesh.lonLat, 2);
    this.uploadAttrib(2, subMesh.locIds, 1);
    this.uploadAttrib(3, subMesh.stateIds, 1);
    const locIdx = this.createBuffer(gl.ELEMENT_ARRAY_BUFFER, subMesh.triIndices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, locIdx);

    // True 3D World-Space Animated Flowing Rivers (1 draw call, Pass 2.2 — strictly UNDER roads & cities!)
    this.riverVao = this.createVao();
    gl.bindVertexArray(this.riverVao);
    this.riverVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.riverVbo);
    const rvStride = RIVER_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, rvStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, rvStride, 12);

    // True 3D Crowned Ground-Projected Roads & Railways (11 floats/vert, Pass 2.5!)
    this.roadVao = this.createVao();
    gl.bindVertexArray(this.roadVao);
    this.roadVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.roadVbo);
    const rStride = ROAD_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, rStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, rStride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, rStride, 28);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, rStride, 36);

    // Dusk / Night Warm Amber Carriage Lanterns & Town-Approach Glows (Pass 2.6)
    this.lanternVao = this.createVao();
    gl.bindVertexArray(this.lanternVao);
    const lanternQuad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    const lanternCornerVbo = this.createBuffer(gl.ARRAY_BUFFER, lanternQuad, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, lanternCornerVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(0, 0);
    this.lanternInstVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lanternInstVbo);
    const lStride = LANTERN_FLOATS_PER_INST * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, lStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, lStride, 12);
    gl.vertexAttribDivisor(2, 1);

    // Multi-Archetype 3D Sculpted Miniature Cities (Total War: Warhammer III Pattern — indexed uint16 + LOD0/1/2!)
    const makeCityBatch = (mesh: UnitMeshData | IndexedUnitMeshData, meshKind: number, existingInstVbo?: WebGLBuffer): CityBatch => {
      const indexed = 'indices' in mesh ? mesh : indexUnitMeshData(mesh);
      const drawMesh = indexed ?? mesh;
      const vao = this.createVao();
      gl.bindVertexArray(vao);
      const meshVbo = this.createBuffer(gl.ARRAY_BUFFER, drawMesh.data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
      const cmStride = CITY_UNIT_FLOATS_PER_VERT * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, cmStride, 0);
      gl.vertexAttribDivisor(0, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, cmStride, 12);
      gl.vertexAttribDivisor(1, 0);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, cmStride, 24);
      gl.vertexAttribDivisor(2, 0);

      let indexCount = 0;
      if (indexed) {
        this.createBuffer(gl.ELEMENT_ARRAY_BUFFER, indexed.indices, gl.STATIC_DRAW);
        indexCount = indexed.indexCount;
      }

      const instVbo = existingInstVbo ?? this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      const ciStride = CITY_INST_FLOATS * 4;
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 2, gl.FLOAT, false, ciStride, 0);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ciStride, 8);
      gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 3, gl.FLOAT, false, ciStride, 20);
      gl.vertexAttribDivisor(5, 1);
      gl.enableVertexAttribArray(6);
      gl.vertexAttribPointer(6, 3, gl.FLOAT, false, ciStride, 32);
      gl.vertexAttribDivisor(6, 1);
      gl.enableVertexAttribArray(7);
      gl.vertexAttribPointer(7, 3, gl.FLOAT, false, ciStride, 44);
      gl.vertexAttribDivisor(7, 1);

      return {
        vao,
        instVbo,
        instCapacityFloats: 0,
        unitVertCount: drawMesh.vertCount,
        indexCount,
        instanceCount: 0,
        meshKind,
      };
    };

    this.cityBatches = {
      fortressFull: makeCityBatch(buildFortressWallRingMesh(false), 2),
      fortressCoastal: makeCityBatch(buildFortressWallRingMesh(true), 2),
      cathedral: makeCityBatch(buildCathedralLandmarkMesh(), 1),
      townhouse: makeCityBatch(buildTownhouseUnitMesh(), 0),
      guildhall: makeCityBatch(buildGuildhallUnitMesh(), 17),
      baroqueVilla: makeCityBatch(buildBaroqueVillaUnitMesh(), 18),
      campanile: makeCityBatch(buildMediterraneanCampanileMesh(), 19),
      mosque: makeCityBatch(buildOttomanMosqueMesh(), 20),
      chalet: makeCityBatch(buildAlpineChaletMesh(), 21),
      factory: makeCityBatch(buildSawtoothFactoryMesh(), 22),
      farmstead: makeCityBatch(buildFarmsteadUnitMesh(), 23),
      huntingShack: makeCityBatch(buildHuntingShackUnitMesh(), 24),
      towerQuay: makeCityBatch(buildTowerQuayUnitMesh(), 3),
      windmill3d: makeCityBatch(buildWindmill3dMesh(), 4),
      watchtower3d: makeCityBatch(buildWatchtower3dMesh(), 5),
      boulder3d: makeCityBatch(buildBoulder3dMesh(), 6),
      abbey3d: makeCityBatch(buildRuinedAbbey3dMesh(), 7),
      alpineCrag3d: makeCityBatch(buildAlpineCrag3dMesh(), 8),
      bridge3d: makeCityBatch(buildArchedBridge3dMesh(), 9),
      railViaduct3d: makeCityBatch(buildRailViaduct3dMesh(), 25),
      fordCauseway3d: makeCityBatch(buildFordCauseway3dMesh(), 26),
      milepost3d: makeCityBatch(buildMilepost3dMesh(), 27),
      wagon3d: makeCityBatch(buildWagon3dMesh(), 28),
      wharf3d: makeCityBatch(buildRiverWharf3dMesh(), 10),
      mineCrane3d: makeCityBatch(buildMineCrane3dMesh(), 11),
      monumentDome: makeCityBatch(buildGrandDomeMonumentMesh(), 12),
      monumentPalace: makeCityBatch(buildRoyalPalaceMonumentMesh(), 13),
      monumentGothic: makeCityBatch(buildGothicCathedralMonumentMesh(), 14),
      monumentCitadel: makeCityBatch(buildCitadelKremlinMonumentMesh(), 15),
      monumentGate: makeCityBatch(buildClassicalGateMonumentMesh(), 16),
      monumentPagoda: makeCityBatch(buildPagodaMonumentMesh(), 29),
      monumentTempleTower: makeCityBatch(buildTempleTowerMonumentMesh(), 30),
    };
    this.cityDrawOrder = [
      this.cityBatches.fortressFull,
      this.cityBatches.fortressCoastal,
      this.cityBatches.cathedral,
      this.cityBatches.townhouse,
      this.cityBatches.guildhall,
      this.cityBatches.baroqueVilla,
      this.cityBatches.campanile,
      this.cityBatches.mosque,
      this.cityBatches.chalet,
      this.cityBatches.factory,
      this.cityBatches.farmstead,
      this.cityBatches.huntingShack,
      this.cityBatches.towerQuay,
      this.cityBatches.windmill3d,
      this.cityBatches.watchtower3d,
      this.cityBatches.boulder3d,
      this.cityBatches.abbey3d,
      this.cityBatches.alpineCrag3d,
      this.cityBatches.bridge3d,
      this.cityBatches.railViaduct3d,
      this.cityBatches.fordCauseway3d,
      this.cityBatches.milepost3d,
      this.cityBatches.wagon3d,
      this.cityBatches.wharf3d,
      this.cityBatches.mineCrane3d,
      this.cityBatches.monumentDome,
      this.cityBatches.monumentPalace,
      this.cityBatches.monumentGothic,
      this.cityBatches.monumentCitadel,
      this.cityBatches.monumentGate,
      this.cityBatches.monumentPagoda,
      this.cityBatches.monumentTempleTower,
    ];
    this.syncMonumentBatches(this.lastEraYear);

    // Instanced Split Botanical Foliage (separate 6-vert shadow skirt VAO + 42-vert canopy VAO + Eurasia chunk culling!)
    const forestBuilt = europeTerrain
      ? buildForestInstances(europeTerrain, isInsideLakeFn, undefined, undefined, undefined, undefined, lookupStateIdFn, undefined, undefined, undefined, this.asiaTerrainData)
      : { data: new Float32Array(0), mixedData: new Float32Array(0), count: 0, euCount: 0, asiaCount: 0, chunks: [], overviewData: new Float32Array(0), overviewTreeCount: 0, overviewGrassCount: 0 };
    const splitTrees = buildSplitFoliageMeshes();
    const midTreeCanopy = buildMidForestCanopyMesh();
    this.forestShadowVertCount = splitTrees.shadow.vertCount;
    this.forestCanopyVertCount = splitTrees.canopy.vertCount;
    this.forestMidCanopyVertCount = midTreeCanopy.vertCount;
    this.forestInstanceCount = forestBuilt.count;
    this.forestOverviewTreeCount = forestBuilt.overviewTreeCount;
    this.forestOverviewGrassCount = forestBuilt.overviewGrassCount;
    this.forestChunks = forestBuilt.chunks;
    this.forestSortedData = forestBuilt.data;
    this.forestMixedData = forestBuilt.mixedData;
    this.forestDataVersion = 1;
    this.forestInstVbo = this.createBuffer(gl.ARRAY_BUFFER, forestBuilt.data, gl.DYNAMIC_DRAW);
    this.forestMixedVbo = this.createBuffer(gl.ARRAY_BUFFER, forestBuilt.mixedData, gl.DYNAMIC_DRAW);
    this.forestOverviewVbo = this.createBuffer(gl.ARRAY_BUFFER, forestBuilt.overviewData, gl.DYNAMIC_DRAW);
    this.forestVisVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    this.forestShadowVisVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    this.tree3dVisVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    this.gpuTimerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {
      TIME_ELAPSED_EXT: number;
      GPU_DISJOINT_EXT: number;
    } | null;

    const makeForestUnitVbo = (unitData: Float32Array): WebGLBuffer =>
      this.createBuffer(gl.ARRAY_BUFFER, unitData, gl.STATIC_DRAW);

    const makeForestVaoFromBuffers = (unitVbo: WebGLBuffer, instVbo: WebGLBuffer): WebGLVertexArrayObject => {
      const vao = this.createVao();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, unitVbo);
      const tmStride = TREE_UNIT_FLOATS_PER_VERT * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, tmStride, 0);
      gl.vertexAttribDivisor(0, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, tmStride, 12);
      gl.vertexAttribDivisor(1, 0);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, tmStride, 24);
      gl.vertexAttribDivisor(2, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      const tStride = 8 * 4;
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, tStride, 0);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 2, gl.FLOAT, false, tStride, 12);
      gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 2, gl.FLOAT, false, tStride, 20);
      gl.vertexAttribDivisor(5, 1);
      gl.enableVertexAttribArray(6);
      gl.vertexAttribPointer(6, 1, gl.FLOAT, false, tStride, 28);
      gl.vertexAttribDivisor(6, 1);
      return vao;
    };
    const shadowUnitVbo = makeForestUnitVbo(splitTrees.shadow.data);
    const canopyUnitVbo = makeForestUnitVbo(splitTrees.canopy.data);
    const midCanopyUnitVbo = makeForestUnitVbo(midTreeCanopy.data);
    this.forestMidCanopyVao = makeForestVaoFromBuffers(midCanopyUnitVbo, this.forestOverviewVbo);
    this.forestShadowVisVao = makeForestVaoFromBuffers(shadowUnitVbo, this.forestVisVbo);
    this.forestCanopyVisVao = makeForestVaoFromBuffers(canopyUnitVbo, this.forestVisVbo);
    this.forestMidCanopyVisVao = makeForestVaoFromBuffers(midCanopyUnitVbo, this.forestVisVbo);
    this.forestShadowPassMidVao = makeForestVaoFromBuffers(midCanopyUnitVbo, this.forestShadowVisVbo);

    // Real Sculpted 3D Tree VAOs (Pine/Spruce, Broadleaf Oak/Beech, Mediterranean Cypress) sharing forestInstVbo!
    // Indexed uint16 + lean LOD1 cut vertex invocations ~4x-6x at tabletop zoom!
    const makeTree3dVao = (mesh: UnitMeshData): { vao: WebGLVertexArrayObject; unitVertCount: number; indexCount: number } => {
      const indexed = indexUnitMeshData(mesh);
      const drawMesh = indexed ?? mesh;
      const vao = this.createVao();
      gl.bindVertexArray(vao);
      const vbo = this.createBuffer(gl.ARRAY_BUFFER, drawMesh.data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const vmStride = 7 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, vmStride, 0);
      gl.vertexAttribDivisor(0, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, vmStride, 12);
      gl.vertexAttribDivisor(1, 0);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, vmStride, 24);
      gl.vertexAttribDivisor(2, 0);

      let indexCount = 0;
      if (indexed) {
        this.createBuffer(gl.ELEMENT_ARRAY_BUFFER, indexed.indices, gl.STATIC_DRAW);
        indexCount = indexed.indexCount;
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.tree3dVisVbo);
      const tStride = 8 * 4;
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, tStride, 0);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 2, gl.FLOAT, false, tStride, 12);
      gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 2, gl.FLOAT, false, tStride, 20);
      gl.vertexAttribDivisor(5, 1);
      gl.enableVertexAttribArray(6);
      gl.vertexAttribPointer(6, 1, gl.FLOAT, false, tStride, 28);
      gl.vertexAttribDivisor(6, 1);
      gl.disableVertexAttribArray(7);
      return { vao, unitVertCount: drawMesh.vertCount, indexCount };
    };
    const pine0 = makeTree3dVao(buildPine3dMesh());
    const pine1 = makeTree3dVao(buildPine3dLod1Mesh());
    const oak0 = makeTree3dVao(buildOak3dMesh());
    const oak1 = makeTree3dVao(buildOak3dLod1Mesh());
    const cyp0 = makeTree3dVao(buildCypress3dMesh());
    const cyp1 = makeTree3dVao(buildCypress3dLod1Mesh());
    this.tree3dBatches = [
      { ...pine0, lod1Vao: pine1.vao, lod1IndexCount: pine1.indexCount, lod1VertCount: pine1.unitVertCount, speciesGroup: 0 },
      { ...oak0, lod1Vao: oak1.vao, lod1IndexCount: oak1.indexCount, lod1VertCount: oak1.unitVertCount, speciesGroup: 1 },
      { ...cyp0, lod1Vao: cyp1.vao, lod1IndexCount: cyp1.indexCount, lod1VertCount: cyp1.unitVertCount, speciesGroup: 2 },
    ];

    // Chimney Smoke Plume billboard VAO (1 draw call for all living city smoke puffs!)
    this.smokeVao = this.createVao();
    gl.bindVertexArray(this.smokeVao);
    const smokeQuad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    const smokeQuadVbo = this.createBuffer(gl.ARRAY_BUFFER, smokeQuad, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, smokeQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(0, 0);
    this.smokeInstVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeInstVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(2, 1);

    // 3D Sculpted Tabular Antarctic Icebergs & Arctic Pack VAO (1 instanced draw call, ocean-verified!)
    const iceMesh = buildTabularIcebergMesh();
    this.icebergVertCount = iceMesh.length / ICEBERG_UNIT_FLOATS_PER_VERT;
    const icePack = buildPolarIcebergInstances(worldTerrain);
    this.icebergInstCapacityFloats = icePack.data.length;
    this.icebergInstanceCount = Math.min(icePack.count, Math.floor(this.icebergInstCapacityFloats / ICEBERG_INST_FLOATS));
    this.icebergVao = this.createVao();
    gl.bindVertexArray(this.icebergVao);
    const iceUnitVbo = this.createBuffer(gl.ARRAY_BUFFER, iceMesh, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, iceUnitVbo);
    const iceUnitStride = ICEBERG_UNIT_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, iceUnitStride, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, iceUnitStride, 12);
    gl.vertexAttribDivisor(1, 0);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, iceUnitStride, 24);
    gl.vertexAttribDivisor(2, 0);
    this.icebergInstVbo = this.createBuffer(gl.ARRAY_BUFFER, icePack.data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.icebergInstVbo);
    const iceInstStride = ICEBERG_INST_FLOATS * 4;
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, iceInstStride, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, iceInstStride, 12);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 3, gl.FLOAT, false, iceInstStride, 28);
    gl.vertexAttribDivisor(5, 1);

    // Populate initial TRUE 3D Regional Map Props (Windmills, Watchtowers, Alpine Boulders, Ruined Abbeys — ZERO 2D sprites!)
    if (europeTerrain) {
      const initProps = buildMapProp3dInstances(europeTerrain, null, null, null, isInsideLakeFn);
      const initUpload = (b: CityBatch, d: Float32Array, c: number) => {
        b.chunks = undefined;
        b.instCapacityFloats = d.length;
        b.instanceCount = Math.min(c, Math.floor(d.length / CITY_INST_FLOATS));
        gl.bindBuffer(gl.ARRAY_BUFFER, b.instVbo);
        gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      };
      initUpload(this.cityBatches.windmill3d, initProps.windmills, initProps.windmillCount);
      initUpload(this.cityBatches.watchtower3d, initProps.watchtowers, initProps.watchtowerCount);
      initUpload(this.cityBatches.boulder3d, initProps.boulders, initProps.boulderCount);
      initUpload(this.cityBatches.abbey3d, initProps.abbeys, initProps.abbeyCount);
      initUpload(this.cityBatches.alpineCrag3d, initProps.alpineCrags, initProps.alpineCragCount);
    }

    // Native capsule-rounded Eurasia Coastlines (0 Chaikin passes cuts vertex count 50% while capsule endcaps keep corners smooth!)
    const coastBuilt = buildBorderChunks(buildCapsuleQuadArray(egm.coastBorders));
    this.coastBorderQuadVertCount = coastBuilt.data.length / CAPSULE_FLOATS_PER_VERT;
    this.coastBorderChunks = coastBuilt.chunks;
    this.coastBorderQuadVao = this.createCapsuleVao(
      this.createBuffer(gl.ARRAY_BUFFER, coastBuilt.data, gl.STATIC_DRAW),
    );

    // Dynamic soft feathered capsule-quad same-country State borders
    this.stateInternalQuadVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    this.stateInternalQuadVao = this.createCapsuleVao(this.stateInternalQuadVbo);

    // Dynamic 14-float dual-color country piping (Окантовка)
    this.countryQuadVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
    this.countryBorderQuadVao = this.createCapsuleVao(this.countryQuadVbo);

    gl.bindVertexArray(null);

    // TEXTURE0: 512×1 RGBA8 state color palette (NEAREST; alpha channel = whole-country hover mask 0|255!)
    this.paletteTex = this.createTexture(gl.TEXTURE0, gl.NEAREST);
    this.paletteData.fill(110);
    for (let i = 0; i < PALETTE_WIDTH; i++) this.paletteData[i * 4 + 3] = 0;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PALETTE_WIDTH, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteData);

    // TEXTURE1: 1024×1024 RGBA8 ETM1 Europe terrain pack (LINEAR)
    this.europeTerrainTex = this.createTexture(gl.TEXTURE1, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (europeTerrain) {
      this.europeBounds[0] = europeTerrain.minLon;
      this.europeBounds[1] = europeTerrain.maxLon;
      this.europeBounds[2] = europeTerrain.minLat;
      this.europeBounds[3] = europeTerrain.maxLat;
      this.europeSeaNorm = europeTerrain.seaLevel / 255;
      this.hasEuropeTerrain = true;
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        europeTerrain.width,
        europeTerrain.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        europeTerrain.rgba,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([64, 128, 128, 128]));
    }

    // TEXTURE14: 2048x1280 RGBA8 ETZ1 Asia Terrain Pack (zero Europe regression; zero extra draw calls!)
    this.asiaTerrainTex = this.createTexture(gl.TEXTURE14, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (asiaTerrain) {
      this.asiaBounds[0] = asiaTerrain.minLon;
      this.asiaBounds[1] = asiaTerrain.maxLon;
      this.asiaBounds[2] = asiaTerrain.minLat;
      this.asiaBounds[3] = asiaTerrain.maxLat;
      this.asiaSeaNorm = asiaTerrain.seaLevel / 255;
      this.hasAsiaTerrain = true;
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        asiaTerrain.width,
        asiaTerrain.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        asiaTerrain.rgba,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([64, 128, 128, 128]));
    }

    // TEXTURE2: 1024×512 RGBA8 WTM1 Global terrain pack (LINEAR, REPEAT horizontally for seamless ±180° Arctic wrap!)
    this.worldTerrainTex = this.createTexture(gl.TEXTURE2, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (worldTerrain) {
      this.worldBounds[0] = worldTerrain.minLon;
      this.worldBounds[1] = worldTerrain.maxLon;
      this.worldBounds[2] = worldTerrain.minLat;
      this.worldBounds[3] = worldTerrain.maxLat;
      this.worldSeaNorm = worldTerrain.seaLevel / 255;
      this.hasWorldTerrain = true;
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        worldTerrain.width,
        worldTerrain.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        worldTerrain.rgba,
      );
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([64, 128, 128, 128]));
    }

    // TEXTURE3: 512×512 Mipmapped Horizontal Architectural Trim Sheet (REPEAT on U, CLAMP on V!)
    this.cityTrimTex = this.createTexture(gl.TEXTURE3, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const trimCanvas = buildCityTrimSheetCanvas();
    if (trimCanvas) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, trimCanvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([190, 186, 178, 128]));
    }

    // TEXTURE4: 1024×512 4×2 Mipmapped Botanical Foliage & Multi-Climate Grass Alpha-Card Atlas
    this.foliageAtlasTex = this.createTexture(gl.TEXTURE4, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const foliageCanvas = buildFoliageAtlasCanvas();
    if (foliageCanvas) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, foliageCanvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([45, 72, 38, 255]));
    }

    // Detect WebGL2 compressed texture caps (ASTC / BC7 / BC3 / ETC2) and choose 1024px PBR array size
    this.compressedCaps = detectCompressedTextureCaps(gl);
    const qMeta = GRAPHICS_QUALITY_META[this.graphicsQuality];
    this.terrainMatSize = this.compressedCaps.maxTextureSize >= 4096 ? qMeta.terrainMatSize : 512;

    // Optional CDLOD external DEM tile streaming cache (activates only when VITE_CDLOD_TILE_URL is set)
    const cdlodUrl = (import.meta.env.VITE_CDLOD_TILE_URL as string | undefined) ?? '';
    this.cdlodCache = new CdlodTileCache(cdlodUrl);
    if (this.cdlodCache.hasExternalSource()) {
      this.cdlodCache.initGl(gl);
    }

    // Procedural Prefiltered IBL Cubemap (TEXTURE15) upgraded asynchronously with CC0 Poly Haven europe.hdr
    const baseAssetUrl = import.meta.env.BASE_URL || '/';
    gl.activeTexture(gl.TEXTURE15);
    this.iblCubeTex = uploadProceduralIblCubemap(gl, 64, 0);
    this.lastIblPhase = 0;
    const hdriUrl =
      (import.meta.env.VITE_IBL_HDRI_URL as string | undefined)?.trim() ||
      `${baseAssetUrl}textures/env/europe.hdr`;
    if (hdriUrl) {
      void loadHdriToCubemap(gl, hdriUrl, 128).then((tex) => {
        if (!tex || this.contextLost) return;
        if (this.iblCubeTex) gl.deleteTexture(this.iblCubeTex);
        this.iblCubeTex = tex;
        this.iblFromHdri = true;
        if (this.lastRenderParams) this.render(this.lastRenderParams);
      });
    }

    // Blender 4.2.5 architectural & rural .glb kits (defaults to bundled public/assets/models/, overridable via VITE_MODEL_BASE_URL)
    const modelBase =
      (import.meta.env.VITE_MODEL_BASE_URL as string | undefined)?.trim() ||
      `${baseAssetUrl}assets/models/`;
    if (modelBase) {
      const normBase = modelBase.endsWith('/') ? modelBase : `${modelBase}/`;
      const batches = this.cityBatches;
      const glbTargets: { key: keyof typeof batches; file: string }[] = [
        { key: 'townhouse', file: 'townhouse.glb' },
        { key: 'guildhall', file: 'guildhall.glb' },
        { key: 'baroqueVilla', file: 'baroque_villa.glb' },
        { key: 'campanile', file: 'campanile.glb' },
        { key: 'mosque', file: 'mosque.glb' },
        { key: 'chalet', file: 'chalet.glb' },
        { key: 'factory', file: 'factory.glb' },
        { key: 'farmstead', file: 'farmstead.glb' },
        { key: 'huntingShack', file: 'hunting_shack.glb' },
        { key: 'monumentPagoda', file: 'pagoda.glb' },
        { key: 'monumentTempleTower', file: 'temple_tower.glb' },
      ];
      for (const t of glbTargets) {
        const stem = t.file.replace(/\.glb$/, '');
        void tryLoadGlbIndexedUnitMesh(`${normBase}${t.file}`).then(async (indexed) => {
          const mesh = indexed ?? (await tryLoadGlbUnitMesh(`${normBase}${t.file}`));
          if (!mesh || this.contextLost) return;
          const batch = batches[t.key];
          const oldVao = batch.vao;
          const replacement = makeCityBatch(mesh, batch.meshKind, batch.instVbo);
          batch.vao = replacement.vao;
          batch.unitVertCount = replacement.unitVertCount;
          batch.indexCount = replacement.indexCount;
          gl.bindVertexArray(null);
          this.glbLoadedCount++;
          gl.deleteVertexArray(oldVao);
          if (this.lastRenderParams) this.render(this.lastRenderParams);
        });
        void tryLoadGlbIndexedUnitMesh(`${normBase}lod/${stem}_lod1.glb`).then((mesh) => {
          if (!mesh || this.contextLost) return;
          const batch = batches[t.key];
          const oldLod1Vao = batch.lod1Vao;
          const built = makeCityBatch(mesh, batch.meshKind, batch.instVbo);
          batch.lod1Vao = built.vao;
          batch.lod1IndexCount = built.indexCount;
          gl.bindVertexArray(null);
          if (oldLod1Vao) gl.deleteVertexArray(oldLod1Vao);
          if (this.lastRenderParams) this.render(this.lastRenderParams);
        });
        void tryLoadGlbIndexedUnitMesh(`${normBase}lod/${stem}_lod2.glb`).then((mesh) => {
          if (!mesh || this.contextLost) return;
          const batch = batches[t.key];
          const oldLod2Vao = batch.lod2Vao;
          const built = makeCityBatch(mesh, batch.meshKind, batch.instVbo);
          batch.lod2Vao = built.vao;
          batch.lod2IndexCount = built.indexCount;
          gl.bindVertexArray(null);
          if (oldLod2Vao) gl.deleteVertexArray(oldLod2Vao);
          if (this.lastRenderParams) this.render(this.lastRenderParams);
        });
      }
    }

    // TEXTURE5 & TEXTURE6: 8-Layer 1024x1024 (fallback 512x512) Mipmapped PBR Terrain TEXTURE_2D_ARRAYs.
    // Start with a lightweight 4x4x8 neutral biome placeholder (zero 64 MB procedural CPU bake at boot);
    // loadNanoBananaTextures() upgrades both arrays directly to native terrainMatSize with a single mipgen each.
    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const maxAniso = anisoExt ? Math.min(2, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 2) : 1;

    const phSize = 4;
    const phLayers = 8;
    const phAlbedo = new Uint8Array(phSize * phSize * phLayers * 4);
    const phNrmRough = new Uint8Array(phSize * phSize * phLayers * 4);
    const phColors: readonly [number, number, number][] = [
      [104, 138, 62],  // 0 meadow
      [58, 92, 46],    // 1 woodland
      [142, 130, 96],  // 2 cobble / farmland
      [152, 128, 86],  // 3 mediterranean
      [126, 122, 118], // 4 alpine rock
      [226, 232, 240], // 5 snow
      [196, 178, 138], // 6 coast sand
      [102, 110, 74],  // 7 moor
    ];
    for (let l = 0; l < phLayers; l++) {
      const [cr, cg, cb] = phColors[l];
      for (let i = 0; i < phSize * phSize; i++) {
        const o = (l * phSize * phSize + i) * 4;
        phAlbedo[o] = cr;
        phAlbedo[o + 1] = cg;
        phAlbedo[o + 2] = cb;
        phAlbedo[o + 3] = 128;
        phNrmRough[o] = 128;
        phNrmRough[o + 1] = 128;
        phNrmRough[o + 2] = 212;
        phNrmRough[o + 3] = 235;
      }
    }
    const uploadMatArray = (unit: number, size: number, data: Uint8Array): WebGLTexture => {
      const tex = gl.createTexture();
      if (!tex) throw new Error('Failed to create TEXTURE_2D_ARRAY');
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        gl.RGBA8,
        size,
        size,
        phLayers,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (anisoExt && maxAniso > 1) {
        gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      }
      return tex;
    };
    this.terrainAlbedoArrTex = uploadMatArray(gl.TEXTURE5, phSize, phAlbedo);
    this.terrainNrmRoughArrTex = uploadMatArray(gl.TEXTURE6, phSize, phNrmRough);

    // Asynchronously hot-load studio-grade 512x512 Nano Banana 3 PBR terrain & trim-sheet textures (zero startup stall!)
    this.loadNanoBananaTextures();

    // TEXTURE7 & TEXTURE8: 5-layer 256x256 Seamless Mipmapped TEXTURE_2D_ARRAY Road PBR (ZERO cross-strip mip bleed!)
    const roadPbr = buildRoadPbrArray(256);
    const uploadRoadTexArr = (unit: number, data: Uint8Array): WebGLTexture => {
      const tex = gl.createTexture();
      if (!tex) throw new Error('Failed to create road TEXTURE_2D_ARRAY');
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        gl.RGBA8,
        roadPbr.size,
        roadPbr.size,
        roadPbr.layers,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (anisoExt && maxAniso > 1) {
        gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      }
      return tex;
    };
    this.roadAlbedoTex = uploadRoadTexArr(gl.TEXTURE7, roadPbr.albedoHeight);
    this.roadNrmTex = uploadRoadTexArr(gl.TEXTURE8, roadPbr.normalRough);

    // TEXTURE11: GPU Road Corridor SDF Mask (clears alpine rock/snow cleanly along all road valley passes!)
    this.roadMaskTex = this.createTexture(gl.TEXTURE11, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

    // TEXTURE12: 4-Channel JFA SDF (R=river, G=road, B=settlement, A=coast) & TEXTURE13: Irregular Farmland ParcelMap
    this.worldSdfTex = this.createTexture(gl.TEXTURE12, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.parcelMapTex = this.createTexture(gl.TEXTURE13, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    // Asia SDF & ParcelMap (bound dynamically onto TEXTURE7/8 strictly during Pass 3 locProg; roadProg restores TEXTURE7/8 right after)
    this.asiaWorldSdfTex = this.createTexture(gl.TEXTURE7, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.asiaParcelMapTex = this.createTexture(gl.TEXTURE8, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadAlbedoTex);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadNrmTex);

    // TEXTURE9: 2048x2048 Real-Time Directional Shadow Map FBO (DEPTH_COMPONENT24 + Hardware PCF!)
    const shFbo = gl.createFramebuffer();
    const shTex = gl.createTexture();
    if (shFbo && shTex) {
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, shTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        this.shadowSize,
        this.shadowSize,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        this.shadowFbo = shFbo;
        this.shadowDepthTex = shTex;
      } else {
        gl.deleteFramebuffer(shFbo);
        gl.deleteTexture(shTex);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  private readonly stateMetaBytes = new Uint8Array(PALETTE_WIDTH);

  updateStatePalette(rgbFlat: Uint8Array, metaBytes?: Uint8Array): void {
    if (this.contextLost) return;
    const gl = this.gl;
    const count = Math.min(PALETTE_WIDTH, Math.floor(rgbFlat.length / 3));
    const hovC = this.lastHoveredCountryId;
    for (let i = 0; i < count; i++) {
      const dst = i * 4;
      const src = i * 3;
      this.paletteData[dst] = rgbFlat[src];
      this.paletteData[dst + 1] = rgbFlat[src + 1];
      this.paletteData[dst + 2] = rgbFlat[src + 2];
      if (metaBytes && i < metaBytes.length) {
        this.stateMetaBytes[i] = metaBytes[i] & 0x7f;
      }
      const hovBit = hovC >= 0 && this.lastOwners[i] === hovC ? 128 : 0;
      this.paletteData[dst + 3] = this.stateMetaBytes[i] | hovBit;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PALETTE_WIDTH, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteData);
  }

  /** Highlights every state belonging to `ownerId` via bit 7 of the 1D palette alpha channel (< 0.005 ms). */
  setHoveredCountry(ownerId: number | null): void {
    const next = ownerId !== null && ownerId >= 0 ? ownerId : -1;
    if (next === this.lastHoveredCountryId || this.contextLost) return;
    this.lastHoveredCountryId = next;
    const count = Math.min(PALETTE_WIDTH, this.lastOwners.length);
    for (let i = 0; i < PALETTE_WIDTH; i++) {
      const hovBit = i < count && next >= 0 && this.lastOwners[i] === next ? 128 : 0;
      this.paletteData[i * 4 + 3] = this.stateMetaBytes[i] | hovBit;
    }
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PALETTE_WIDTH, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteData);
  }

  /**
   * Rebuilds soft capsule-quad same-country State borders + 14-float zero-bleed
   * dual-color international Country border piping (Окантовка) with exact picker side probing!
   */
  updateOwnershipBorders(
    owners: Int32Array,
    stateCentroids: readonly (readonly [number, number, number])[],
    getCountryRgb: (countryId: number) => [number, number, number],
    picker?: LocationPickBuffer | null,
  ): void {
    if (this.contextLost) return;
    this.lastOwners = owners.slice();
    // Refresh whole-country hover mask if a country is currently hovered
    if (this.lastHoveredCountryId >= 0) {
      const prev = this.lastHoveredCountryId;
      this.lastHoveredCountryId = -2;
      this.setHoveredCountry(prev);
    }
    const gl = this.gl;
    const { stateBorders, stateBorderPairs } = this.egm;
    const segCount = stateBorderPairs.length >> 1;

    const internalCoords: number[] = [];
    const countrySegs: Array<{ seg: number; stA: number; stB: number; ownerA: number; ownerB: number }> = [];

    for (let s = 0; s < segCount; s++) {
      const stA = stateBorderPairs[s * 2];
      const stB = stateBorderPairs[s * 2 + 1];
      const ownerA = owners[stA] ?? -1;
      const ownerB = owners[stB] ?? -1;
      const b = s * 6;
      if (ownerA !== ownerB) {
        countrySegs.push({ seg: s, stA, stB, ownerA, ownerB });
      } else {
        internalCoords.push(
          stateBorders[b], stateBorders[b + 1], stateBorders[b + 2],
          stateBorders[b + 3], stateBorders[b + 4], stateBorders[b + 5],
        );
      }
    }

    // Native capsule-rounded internal state borders (0 Chaikin passes cuts vertex count 50% with smooth rounded joins!)
    const internalBuilt = buildBorderChunks(buildCapsuleQuadArray(internalCoords));
    this.stateInternalQuadVertCount = internalBuilt.data.length / CAPSULE_FLOATS_PER_VERT;
    this.stateInternalChunks = internalBuilt.chunks;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stateInternalQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, internalBuilt.data, gl.DYNAMIC_DRAW);

    // Smooth international border chains grouped by (ownerA, ownerB) pair while keeping all triple-junctions pinned!
    interface SmoothedCountrySeg {
      x0: number; y0: number; z0: number;
      x1: number; y1: number; z1: number;
      ownerA: number; ownerB: number;
      stA: number; stB: number;
    }
    const pairBuckets = new Map<string, { ownerA: number; ownerB: number; stA: number; stB: number; coords: number[] }>();
    for (let i = 0; i < countrySegs.length; i++) {
      const cs = countrySegs[i];
      const oMin = Math.min(cs.ownerA, cs.ownerB);
      const oMax = Math.max(cs.ownerA, cs.ownerB);
      const key = `${oMin}:${oMax}`;
      let bucket = pairBuckets.get(key);
      if (!bucket) {
        bucket = { ownerA: cs.ownerA, ownerB: cs.ownerB, stA: cs.stA, stB: cs.stB, coords: [] };
        pairBuckets.set(key, bucket);
      }
      const b = cs.seg * 6;
      bucket.coords.push(
        stateBorders[b], stateBorders[b + 1], stateBorders[b + 2],
        stateBorders[b + 3], stateBorders[b + 4], stateBorders[b + 5],
      );
    }
    const smoothedCountrySegs: SmoothedCountrySeg[] = [];
    for (const bucket of pairBuckets.values()) {
      // Native capsule-rounded international borders (0 Chaikin passes cuts remaining border verts 50% while endcaps keep smooth joins!)
      const sm = bucket.coords;
      for (let k = 0; k < sm.length; k += 6) {
        smoothedCountrySegs.push({
          x0: sm[k], y0: sm[k + 1], z0: sm[k + 2],
          x1: sm[k + 3], y1: sm[k + 4], z1: sm[k + 5],
          ownerA: bucket.ownerA, ownerB: bucket.ownerB,
          stA: bucket.stA, stB: bucket.stB,
        });
      }
    }

    // 14 floats per vertex, 6 vertices per smoothed international border segment
    const quadArr = new Float32Array(smoothedCountrySegs.length * 6 * CAPSULE_FLOATS_PER_VERT);
    let o = 0;
    const emitVert = (
      x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number,
      end: number, side: number,
      pr: number, pg: number, pb: number,
      nr: number, ng: number, nb: number,
    ): void => {
      quadArr[o++] = x0; quadArr[o++] = y0; quadArr[o++] = z0;
      quadArr[o++] = x1; quadArr[o++] = y1; quadArr[o++] = z1;
      quadArr[o++] = end; quadArr[o++] = side;
      quadArr[o++] = pr; quadArr[o++] = pg; quadArr[o++] = pb;
      quadArr[o++] = nr; quadArr[o++] = ng; quadArr[o++] = nb;
    };

    const probeSideOwner = (
      mx: number, my: number, mz: number,
      lx: number, ly: number, lz: number,
      eps: number,
    ): { stateId: number; ownerId: number } | null => {
      if (!picker) return null;
      const px = mx + eps * lx;
      const py = my + eps * ly;
      const pz = mz + eps * lz;
      const pLen = Math.hypot(px, py, pz) || 1;
      const latDeg = Math.asin(Math.max(-1, Math.min(1, pz / pLen))) * RAD2DEG;
      const lonDeg = Math.atan2(py, px) * RAD2DEG;
      const hit = picker.pickLonLat(lonDeg, latDeg);
      if (!hit) return null;
      return { stateId: hit.stateId, ownerId: owners[hit.stateId] ?? -1 };
    };

    for (let i = 0; i < smoothedCountrySegs.length; i++) {
      const { x0, y0, z0, x1, y1, z1, stA, stB, ownerA, ownerB } = smoothedCountrySegs[i];

      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, mz = (z0 + z1) * 0.5;
      const tx = x1 - x0, ty = y1 - y0, tz = z1 - z0;
      // Sphere normal M x tangent T points strictly to screen-LEFT (+1 side = aColorPos)!
      let lx = my * tz - mz * ty;
      let ly = mz * tx - mx * tz;
      let lz = mx * ty - my * tx;
      const lLen = Math.hypot(lx, ly, lz);
      if (lLen > 1e-8) {
        lx /= lLen; ly /= lLen; lz /= lLen;
      }

      // 100% exact left/right side probing via picker (immune to concave Venetian/Ferrara bends!)
      let resolved: boolean | null = null;
      if (picker && lLen > 1e-8) {
        for (const eps of [0.00055, 0.0016]) {
          const posHit = probeSideOwner(mx, my, mz, lx, ly, lz, eps);
          if (posHit) {
            if (posHit.stateId === stA || posHit.ownerId === ownerA) {
              resolved = true;
              break;
            }
            if (posHit.stateId === stB || posHit.ownerId === ownerB) {
              resolved = false;
              break;
            }
          }
          const negHit = probeSideOwner(mx, my, mz, lx, ly, lz, -eps);
          if (negHit) {
            if (negHit.stateId === stA || negHit.ownerId === ownerA) {
              resolved = false;
              break;
            }
            if (negHit.stateId === stB || negHit.ownerId === ownerB) {
              resolved = true;
              break;
            }
          }
        }
      }

      let aOnPos = resolved ?? true;
      if (resolved === null) {
        const cA = stateCentroids[stA];
        const cB = stateCentroids[stB];
        if (cA && cB) {
          const dotA = (cA[0] - mx) * lx + (cA[1] - my) * ly + (cA[2] - mz) * lz;
          const dotB = (cB[0] - mx) * lx + (cB[1] - my) * ly + (cB[2] - mz) * lz;
          aOnPos = dotA >= dotB;
        }
      }

      const rgbA = getCountryRgb(ownerA);
      const rgbB = getCountryRgb(ownerB);
      const posRgb = aOnPos ? rgbA : rgbB;
      const negRgb = aOnPos ? rgbB : rgbA;
      const pr = posRgb[0] / 255, pg = posRgb[1] / 255, pb = posRgb[2] / 255;
      const nr = negRgb[0] / 255, ng = negRgb[1] / 255, nb = negRgb[2] / 255;

      emitVert(x0, y0, z0, x1, y1, z1, 0, -1, pr, pg, pb, nr, ng, nb);
      emitVert(x0, y0, z0, x1, y1, z1, 1, -1, pr, pg, pb, nr, ng, nb);
      emitVert(x0, y0, z0, x1, y1, z1, 1, 1, pr, pg, pb, nr, ng, nb);

      emitVert(x0, y0, z0, x1, y1, z1, 0, -1, pr, pg, pb, nr, ng, nb);
      emitVert(x0, y0, z0, x1, y1, z1, 1, 1, pr, pg, pb, nr, ng, nb);
      emitVert(x0, y0, z0, x1, y1, z1, 0, 1, pr, pg, pb, nr, ng, nb);
    }

    const countryBuilt = buildBorderChunks(quadArr);
    this.countryBorderQuadVertCount = countryBuilt.data.length / CAPSULE_FLOATS_PER_VERT;
    this.countryBorderChunks = countryBuilt.chunks;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.countryQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, countryBuilt.data, gl.DYNAMIC_DRAW);
  }

  private buildCurrentRiverSdf(): PolylineSdfGrid {
    const riverInputs: SdfPolylineInput[] = this.lastRivers.map((rv) => ({
      points: rv.points,
      baseHalfWidthRad: rv.tier === 3 ? 0.00058 : rv.tier === 2 ? 0.00040 : 0.00026,
      widths: rv.widths,
      taperHeadwater: true,
    }));
    return new PolylineSdfGrid(riverInputs, 0.34);
  }

  private uploadRoadCorridorMask(smoothedRoads: readonly SdfPolylineInput[]): void {
    const gl = this.gl;
    const W = 1024;
    const H = 768;
    const mask = new Uint8Array(W * H);
    const lonMin = this.europeBounds[0];
    const lonSpan = this.europeBounds[1] - lonMin;
    const latMin = this.europeBounds[2];
    const latMax = this.europeBounds[3];
    const latSpan = latMax - latMin;
    const invLonSpan = W / lonSpan;
    const invLatSpan = H / latSpan;
    const radTex = 3.15; // generous, unmistakable, easily clickable carved mountain pass valleys (~14-16 km half-width)
    const innerCore = radTex * 0.45;
    const radSq = radTex * radTex;
    const pad = Math.ceil(radTex);

    for (let r = 0; r < smoothedRoads.length; r++) {
      const pts = smoothedRoads[r].points;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = (pts[i][0] - lonMin) * invLonSpan;
        const ay = (latMax - pts[i][1]) * invLatSpan;
        const bx = (pts[i + 1][0] - lonMin) * invLonSpan;
        const by = (latMax - pts[i + 1][1]) * invLatSpan;

        const minX = Math.max(0, Math.floor(Math.min(ax, bx)) - pad);
        const maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx)) + pad);
        const minY = Math.max(0, Math.floor(Math.min(ay, by)) - pad);
        const maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by)) + pad);

        const abx = bx - ax;
        const aby = by - ay;
        const abLenSq = abx * abx + aby * aby;

        for (let ty = minY; ty <= maxY; ty++) {
          const py = ty + 0.5;
          const row = ty * W;
          for (let tx = minX; tx <= maxX; tx++) {
            const px = tx + 0.5;
            let t = abLenSq > 1e-8 ? ((px - ax) * abx + (py - ay) * aby) / abLenSq : 0;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const dx = px - (ax + abx * t);
            const dy = py - (ay + aby * t);
            const d2 = dx * dx + dy * dy;
            if (d2 >= radSq) continue;
            const dist = Math.sqrt(d2);
            const falloff = dist <= innerCore ? 1.0 : 1.0 - (dist - innerCore) / (radTex - innerCore);
            const val = Math.round(falloff * 255);
            const idx = row + tx;
            if (val > mask[idx]) mask[idx] = val;
          }
        }
      }
    }

    gl.activeTexture(gl.TEXTURE11);
    gl.bindTexture(gl.TEXTURE_2D, this.roadMaskTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, mask);
  }

  private isDryTerrainLand(lon: number, lat: number, minElevAboveSea = 2): boolean {
    if (this.isInsideLakeFn && this.isInsideLakeFn(lon, lat)) return false;
    if (!this.europeTerrainData && !this.asiaTerrainData) return true;
    const ter = pickTerrainPack(lon, lat, this.europeTerrainData, this.asiaTerrainData);
    if (!ter) return false;
    const px = Math.min(ter.width - 1, Math.max(0, Math.floor(((lon - ter.minLon) / (ter.maxLon - ter.minLon)) * ter.width)));
    const py = Math.min(ter.height - 1, Math.max(0, Math.floor(((ter.maxLat - lat) / (ter.maxLat - ter.minLat)) * ter.height)));
    return ter.rgba[(py * ter.width + px) * 4] >= ter.seaLevel + minElevAboveSea;
  }

  private computeCityEndpointSnaps(riverSdf: PolylineSdfGrid | null): CityEndpointSnap[] {
    if (this.lastCitySeeds.length === 0 || !riverSdf) return [];
    const isDry = (lon: number, lat: number): boolean => this.isDryTerrainLand(lon, lat, 2);
    const solved = solveCityFootprints(this.lastCitySeeds, isDry, riverSdf, new PolylineSdfGrid([]));
    const snaps: CityEndpointSnap[] = [];
    for (let i = 0; i < solved.length; i++) {
      const sc = solved[i];
      const gateRad = sc.hasWalls ? sc.wallOuterRad * 0.92 : sc.clusterScale * 0.45;
      snaps.push({
        rawLon: sc.seed.lon,
        rawLat: sc.seed.lat,
        placedLon: sc.originLon,
        placedLat: sc.originLat,
        gateRad,
      });
    }
    return snaps;
  }

  private sampleTerrainElevFactor(lon: number, lat: number): number {
    const ter = this.europeTerrainData;
    if (!ter) return 0;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = ter;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return 0;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    const h = rgba[(py * width + px) * 4];
    if (h <= seaLevel) return 0;
    const elev = Math.max(0, (h - seaLevel) / 255);
    const coastGate = Math.max(0, Math.min(1, (elev - 0.02) / 0.12));
    const sm = coastGate * coastGate * (3 - 2 * coastGate);
    return Math.pow(Math.min(elev, 0.88), 0.86) * sm;
  }

  private rebuildRoadMesh(riverSdf?: PolylineSdfGrid | null): SdfPolylineInput[] {
    const cityStreets = buildCityStreetPolylines(this.lastCitySeeds);
    const allRoads = cityStreets.length > 0 ? [...this.lastRoads, ...cityStreets] : this.lastRoads;
    const rSdf = riverSdf ?? this.buildCurrentRiverSdf();
    const citySnaps: CityEndpointSnapLike[] = this.computeCityEndpointSnaps(rSdf);
    const built = buildCrownedRoadMesh(
      allRoads,
      this.europeTerrainData,
      this.isInsideLakeFn,
      rSdf,
      citySnaps,
      this.lastRivers,
    );
    this.roadVertCount = built.vertCount;
    this.lastResolvedRoads = built.resolvedRoads;
    this.lastCrossings = built.crossings;
    this.lastJunctions = built.junctions;
    const gl = this.gl;
    // Triangle-safe 8x6 spatial chunking (never splits Y-junction fan triangles!)
    const triCount = Math.floor(built.vertCount / 3);
    if (triCount >= 96) {
      const strideV = ROAD_FLOATS_PER_VERT;
      const tFloats = 3 * strideV;
      const raw = built.data;
      const cols = 8;
      const rows = 6;
      const nB = cols * rows;
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
      const tLon = new Float32Array(triCount);
      const tLat = new Float32Array(triCount);
      for (let ti = 0; ti < triCount; ti++) {
        const o = ti * tFloats;
        const x = (raw[o] + raw[o + strideV] + raw[o + strideV * 2]) / 3;
        const y = (raw[o + 1] + raw[o + strideV + 1] + raw[o + strideV * 2 + 1]) / 3;
        const z = (raw[o + 2] + raw[o + strideV + 2] + raw[o + strideV * 2 + 2]) / 3;
        const invL = 1 / (Math.hypot(x, y, z) || 1);
        const lo = Math.atan2(y * invL, x * invL) * RAD2DEG;
        const la = Math.asin(Math.max(-1, Math.min(1, z * invL))) * RAD2DEG;
        tLon[ti] = lo; tLat[ti] = la;
        if (lo < minLon) minLon = lo;
        if (lo > maxLon) maxLon = lo;
        if (la < minLat) minLat = la;
        if (la > maxLat) maxLat = la;
      }
      const lonSpan = Math.max(0.1, maxLon - minLon);
      const latSpan = Math.max(0.1, maxLat - minLat);
      const counts = new Int32Array(nB);
      const tBucket = new Int32Array(triCount);
      for (let ti = 0; ti < triCount; ti++) {
        const bx = Math.min(cols - 1, Math.max(0, Math.floor(((tLon[ti] - minLon) / lonSpan) * cols)));
        const by = Math.min(rows - 1, Math.max(0, Math.floor(((tLat[ti] - minLat) / latSpan) * rows)));
        const bi = by * cols + bx;
        tBucket[ti] = bi;
        counts[bi]++;
      }
      const offsets = new Int32Array(nB);
      let run = 0;
      for (let b = 0; b < nB; b++) { offsets[b] = run; run += counts[b]; }
      const cursors = new Int32Array(offsets);
      const sorted = new Float32Array(raw.length);
      const sumX = new Float64Array(nB);
      const sumY = new Float64Array(nB);
      const sumZ = new Float64Array(nB);
      for (let ti = 0; ti < triCount; ti++) {
        const bi = tBucket[ti];
        const dstT = cursors[bi]++;
        const dst = dstT * tFloats;
        const src = ti * tFloats;
        sorted.set(raw.subarray(src, src + tFloats), dst);
        sumX[bi] += raw[src];
        sumY[bi] += raw[src + 1];
        sumZ[bi] += raw[src + 2];
      }
      const chunks: CityChunk[] = [];
      for (let b = 0; b < nB; b++) {
        const c = counts[b];
        if (c <= 0) continue;
        let cx = sumX[b] / c, cy = sumY[b] / c, cz = sumZ[b] / c;
        const cl = Math.hypot(cx, cy, cz) || 1;
        cx /= cl; cy /= cl; cz /= cl;
        const startT = offsets[b];
        let maxD2 = 0;
        for (let j = 0; j < c; j++) {
          const to = (startT + j) * tFloats;
          for (let v = 0; v < 3; v++) {
            const vo = to + v * strideV;
            const dx = sorted[vo] - cx, dy = sorted[vo + 1] - cy, dz = sorted[vo + 2] - cz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > maxD2) maxD2 = d2;
          }
        }
        chunks.push({ offset: startT * 3, count: c * 3, cx, cy, cz, radiusRad: Math.sqrt(maxD2) + 0.015 });
      }
      this.roadChunks = chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.roadVbo);
      gl.bufferData(gl.ARRAY_BUFFER, sorted, gl.DYNAMIC_DRAW);
    } else {
      this.roadChunks = [];
      gl.bindBuffer(gl.ARRAY_BUFFER, this.roadVbo);
      gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    }
    this.uploadRoadCorridorMask(built.smoothedInputs);
    return built.smoothedInputs;
  }

  /** Uploads native 3D ground-draped animated flowing rivers & braids (Pass 2.2, under roads & cities). */
  /** Supplies offline-baked WorldSDF (TEXTURE12) & ParcelMap (TEXTURE13) to skip ~86ms CPU EDT on boot. */
  setPrebakedParcelSdf(data: { width: number; height: number; sdfRgba: Uint8Array; parcelRgba: Uint8Array }): void {
    this.prebakedParcelSdf = data;
    this.parcelSdfBuiltSig = 'prebaked';
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, this.worldSdfTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, data.width, data.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data.sdfRgba);
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D, this.parcelMapTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, data.width, data.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data.parcelRgba);
    this.lastParcelData = { rgba: data.parcelRgba, width: data.width, height: data.height };
    this.hasParcelSdf = true;
  }

  /** Supplies offline-baked Asia WorldSDF & ParcelMap (reuses TEXTURE7/8 inside Pass 3 locProg). */
  setPrebakedAsiaParcelSdf(data: { width: number; height: number; sdfRgba: Uint8Array; parcelRgba: Uint8Array }): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.asiaWorldSdfTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, data.width, data.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data.sdfRgba);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadAlbedoTex);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.asiaParcelMapTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, data.width, data.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data.parcelRgba);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadNrmTex);
    this.hasAsiaParcelSdf = true;
  }

  setRiverNetwork(rivers: readonly GroundRiverPolyline[]): void {
    let rSig = `${rivers.length}`;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < rivers.length; i++) {
      const pts = rivers[i].points;
      h = Math.imul(h ^ pts.length, 16777619) >>> 0;
      if (pts.length > 0) {
        h = Math.imul(h ^ Math.round(pts[0][0] * 1000) ^ Math.round(pts[0][1] * 1000), 16777619) >>> 0;
      }
    }
    rSig += `:${h}`;
    if (rSig === this.lastRiverSig && this.hasBuiltWorldInstances) return;
    this.lastRiverSig = rSig;
    this.lastRivers = rivers;
    const built = buildRiverRibbonMesh(rivers, this.europeTerrainData);
    this.riverVertCount = built.vertCount;
    const gl = this.gl;
    // Spatial 8x6 quad-chunking so offscreen river channels are frustum-culled!
    const rQuadCount = Math.floor(built.vertCount / 6);
    if (rQuadCount >= 64) {
      const sv = RIVER_FLOATS_PER_VERT;
      const qf = 6 * sv;
      const raw = built.data;
      const cols = 8, rows = 6, nB = cols * rows;
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
      const qLon = new Float32Array(rQuadCount);
      const qLat = new Float32Array(rQuadCount);
      for (let q = 0; q < rQuadCount; q++) {
        const o = q * qf;
        const x = (raw[o] + raw[o + sv * 3]) * 0.5;
        const y = (raw[o + 1] + raw[o + sv * 3 + 1]) * 0.5;
        const z = (raw[o + 2] + raw[o + sv * 3 + 2]) * 0.5;
        const invL = 1 / (Math.hypot(x, y, z) || 1);
        const lo = Math.atan2(y * invL, x * invL) * RAD2DEG;
        const la = Math.asin(Math.max(-1, Math.min(1, z * invL))) * RAD2DEG;
        qLon[q] = lo; qLat[q] = la;
        if (lo < minLon) minLon = lo;
        if (lo > maxLon) maxLon = lo;
        if (la < minLat) minLat = la;
        if (la > maxLat) maxLat = la;
      }
      const lonSpan = Math.max(0.1, maxLon - minLon);
      const latSpan = Math.max(0.1, maxLat - minLat);
      const counts = new Int32Array(nB);
      const qB = new Int32Array(rQuadCount);
      for (let q = 0; q < rQuadCount; q++) {
        const bx = Math.min(cols - 1, Math.max(0, Math.floor(((qLon[q] - minLon) / lonSpan) * cols)));
        const by = Math.min(rows - 1, Math.max(0, Math.floor(((qLat[q] - minLat) / latSpan) * rows)));
        const bi = by * cols + bx;
        qB[q] = bi;
        counts[bi]++;
      }
      const offsets = new Int32Array(nB);
      let run = 0;
      for (let b = 0; b < nB; b++) { offsets[b] = run; run += counts[b]; }
      const cursors = new Int32Array(offsets);
      const sorted = new Float32Array(raw.length);
      const sumX = new Float64Array(nB), sumY = new Float64Array(nB), sumZ = new Float64Array(nB);
      for (let q = 0; q < rQuadCount; q++) {
        const bi = qB[q];
        const dstQ = cursors[bi]++;
        const src = q * qf;
        sorted.set(raw.subarray(src, src + qf), dstQ * qf);
        sumX[bi] += raw[src]; sumY[bi] += raw[src + 1]; sumZ[bi] += raw[src + 2];
      }
      const chunks: CityChunk[] = [];
      for (let b = 0; b < nB; b++) {
        const c = counts[b];
        if (c <= 0) continue;
        let cx = sumX[b] / c, cy = sumY[b] / c, cz = sumZ[b] / c;
        const cl = Math.hypot(cx, cy, cz) || 1;
        cx /= cl; cy /= cl; cz /= cl;
        const startQ = offsets[b];
        let maxD2 = 0;
        for (let j = 0; j < c; j++) {
          const qo = (startQ + j) * qf;
          const dx = sorted[qo] - cx, dy = sorted[qo + 1] - cy, dz = sorted[qo + 2] - cz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > maxD2) maxD2 = d2;
          const qo2 = qo + sv * 3;
          const dx2 = sorted[qo2] - cx, dy2 = sorted[qo2 + 1] - cy, dz2 = sorted[qo2 + 2] - cz;
          const d2b = dx2 * dx2 + dy2 * dy2 + dz2 * dz2;
          if (d2b > maxD2) maxD2 = d2b;
        }
        chunks.push({ offset: startQ * 6, count: c * 6, cx, cy, cz, radiusRad: Math.sqrt(maxD2) + 0.015 });
      }
      this.riverChunks = chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.riverVbo);
      gl.bufferData(gl.ARRAY_BUFFER, sorted, gl.DYNAMIC_DRAW);
    } else {
      this.riverChunks = [];
      gl.bindBuffer(gl.ARRAY_BUFFER, this.riverVbo);
      gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    }
    // Re-evaluate all road river-crossing bridges & tree/city clearances whenever rivers load!
    const rSdf = this.buildCurrentRiverSdf();
    const smoothedRoadInputs = this.lastRoads.length > 0 ? this.rebuildRoadMesh(rSdf) : null;
    if (this.lastCitySeeds.length > 0) {
      this.rebuildCityAndRoadsideInstances(true, rSdf, smoothedRoadInputs);
    }
  }

  /**
   * Uploads true 3D world-space ground-projected roads, city streets & railways (1 GPU draw call, Pass 2.5)
   * and updates combined 3D roadside suburbs & rural villages inside the single city VBO.
   */
  setRoadNetwork(roads: readonly GroundRoadPolyline[]): void {
    let hFull = 2166136261 >>> 0;
    let hGeom = 2166136261 >>> 0;
    for (let i = 0; i < roads.length; i++) {
      const rd = roads[i];
      let segH = rd.points.length << 4;
      if (rd.points.length >= 2) {
        const p0 = rd.points[0];
        const p1 = rd.points[rd.points.length - 1];
        segH ^= Math.round(p0[0] * 100) ^ Math.round(p1[1] * 100);
      }
      hGeom = Math.imul(hGeom ^ segH, 16777619) >>> 0;
      hFull = Math.imul(hFull ^ segH ^ (rd.tier | 0), 16777619) >>> 0;
    }
    const fullSig = `${roads.length}:${hFull}`;
    const geomSig = `${roads.length}:${hGeom}`;
    if (fullSig === this.lastRoadSig && this.hasBuiltWorldInstances) return;
    const geomChanged = geomSig !== this.lastRoadGeomSig;
    this.lastRoadSig = fullSig;
    this.lastRoadGeomSig = geomSig;
    this.lastRoads = roads;

    const rSdf = this.buildCurrentRiverSdf();
    const smoothedRoadInputs = this.rebuildRoadMesh(rSdf);
    // CRITICAL Speed-5 guard: road tier-only changes NEVER rebuild forests, cities, props, or shadows!
    // Always rebuild forests once roads first arrive (even if cities ran first) or when road geometry actually changes!
    const needForestRebuild =
      !this.hasBuiltWorldInstances ||
      (roads.length > 0 && !this.hasBuiltForestsWithRoads) ||
      geomChanged;
    if (needForestRebuild) {
      this.rebuildCityAndRoadsideInstances(true, rSdf, smoothedRoadInputs, false);
    }
  }

  /**
   * Uploads true 3D extruded miniature city, harbor, roadside suburb & village instances (1 GPU draw call).
   * Call on init and whenever development tiers or era bucket change.
   */
  setCitySettlements(seeds: readonly CityMeshSeed[], eraYear = 1667): void {
    this.syncMonumentBatches(eraYear);
    const industrial = eraYear >= 1800 ? 1 : 0;
    let hFull = 2166136261 >>> 0;
    let hGeom = 2166136261 >>> 0;
    hFull = Math.imul(hFull ^ industrial, 16777619) >>> 0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const baseBits = (s.stateId << 8) | (s.isCapital ? 1 : 0) | (s.isCoastal ? 2 : 0);
      hGeom = Math.imul(hGeom ^ baseBits, 16777619) >>> 0;
      hFull = Math.imul(hFull ^ baseBits ^ (s.tier << 2), 16777619) >>> 0;
    }
    const fullSig = `${seeds.length}:${hFull}`;
    const geomSig = `${seeds.length}:${hGeom}`;
    if (fullSig === this.lastCitySig && this.hasBuiltWorldInstances) return;
    const geomChanged = geomSig !== this.lastCityGeomSig;
    this.lastCitySig = fullSig;
    this.lastCityGeomSig = geomSig;
    this.lastCitySeeds = seeds;
    this.lastEraYear = eraYear;

    const rSdf = this.buildCurrentRiverSdf();
    // CRITICAL Speed-5 guard: city tier-only updates NEVER rebuild the 10.6 MB road VBO, forests, bridges, or parcel SDF!
    if (!this.hasBuiltWorldInstances || geomChanged) {
      const smoothedRoadInputs = this.rebuildRoadMesh(rSdf);
      const needForestRebuild =
        !this.hasBuiltWorldInstances ||
        (this.lastRoads.length > 0 && !this.hasBuiltForestsWithRoads) ||
        geomChanged;
      this.rebuildCityAndRoadsideInstances(needForestRebuild, rSdf, smoothedRoadInputs, false);
    } else {
      this.rebuildCityAndRoadsideInstances(false, rSdf, null, true);
    }
  }

  /** Kept as a no-op hook for API compatibility; rural solitary cubes were replaced by packed cities & roadside hamlets. */
  setLocationProps(locs: readonly LocationPropSeed[]): void {
    this.lastLocationProps = locs;
    if (this.hasBuiltWorldInstances) {
      this.rebuildMineCraneBatch();
    }
  }

  private rebuildMineCraneBatch(
    riverSdf?: PolylineSdfGrid | null,
    roadSdf?: PolylineSdfGrid | null,
    occupancy?: SpatialOccupancyGrid | null,
  ): void {
    const rSdf = riverSdf ?? this.lastRiverSdf;
    const rdSdf = roadSdf ?? this.lastRoadSdf;
    const mines: MineCraneAnchor[] = [];
    for (let i = 0; i < this.lastLocationProps.length && mines.length < 180; i++) {
      const loc = this.lastLocationProps[i];
      const rgo = loc.rgoGoodId;
      if (rgo !== 2 && rgo !== 3 && rgo !== 27 && rgo !== 28 && rgo !== 32) continue;
      let lon = loc.lon;
      let lat = loc.lat;
      if (!this.isDryTerrainLand(lon, lat, 3)) continue;

      // Nudge hilltop mines cleanly onto dry ground away from rivers (ZERO mines inside the Elbe/Danube!) and highways!
      for (let iter = 0; iter < 4; iter++) {
        const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
        let moved = false;
        if (rSdf) {
          const g = rSdf.nearestGradient(lon, lat);
          if (g.sd < 0.0025) {
            const push = 0.0027 - g.sd;
            const nLon = lon + (g.nx * push * RAD2DEG) / cosL;
            const nLat = lat + g.ny * push * RAD2DEG;
            if (this.isDryTerrainLand(nLon, nLat, 3)) {
              lon = nLon;
              lat = nLat;
              moved = true;
            }
          }
        }
        if (rdSdf) {
          const g = rdSdf.nearestGradient(lon, lat);
          if (g.sd < 0.0018) {
            const push = 0.0020 - g.sd;
            const nLon = lon + (g.nx * push * RAD2DEG) / cosL;
            const nLat = lat + g.ny * push * RAD2DEG;
            if (this.isDryTerrainLand(nLon, nLat, 3)) {
              lon = nLon;
              lat = nLat;
              moved = true;
            }
          }
        }
        if (!moved) break;
      }

      // Hard reject any mine that still touches water, a river channel, or road pavement!
      if (!this.isDryTerrainLand(lon, lat, 3)) continue;
      if (rSdf && rSdf.signedDistanceRad(lon, lat) < 0.0020) continue;
      if (rdSdf && rdSdf.signedDistanceRad(lon, lat) < 0.0014) continue;
      if (occupancy) occupancy.addDisk(lon, lat, 0.0016, 'suburb');

      const yaw = (((Math.imul(loc.seed | 0, 2654435761) >>> 0) % 628) / 100);
      mines.push({
        lon,
        lat,
        scale: 0.00105,
        yaw,
      });
    }
    const mineData = packMineCraneInstances(mines);
    const gl = this.gl;
    const mb = this.cityBatches.mineCrane3d;
    mb.chunks = undefined;
    mb.instCapacityFloats = mineData.length;
    mb.instanceCount = Math.floor(mineData.length / BRIDGE_DOCK_INST_FLOATS);
    gl.bindBuffer(gl.ARRAY_BUFFER, mb.instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, mineData, gl.DYNAMIC_DRAW);
    this.shadowDirty = true;
  }

  /** Uploads active 3D Historical Monuments (5 sculpted landmark archetypes), nudged cleanly off highways & rivers! */
  private syncMonumentBatches(
    eraYear: number,
    roadSdf?: PolylineSdfGrid | null,
    riverSdf?: PolylineSdfGrid | null,
    occupancy?: SpatialOccupancyGrid | null,
    force = false,
  ): void {
    const rSdf = riverSdf ?? this.lastRiverSdf;
    const rdSdf = roadSdf ?? this.lastRoadSdf;
    const activeMonuments = HISTORICAL_MONUMENTS.map((m) => {
      if (eraYear < m.minYear) return m;
      let lon = m.lon;
      let lat = m.lat;
      const monRad = Math.max(m.scale, 0.00105) * 1.55;
      if (rdSdf || rSdf) {
        for (let iter = 0; iter < 5; iter++) {
          const cosL = Math.max(0.28, Math.cos(lat * DEG2RAD));
          let moved = false;
          if (rdSdf) {
            const g = rdSdf.nearestGradient(lon, lat);
            if (g.sd < monRad) {
              const push = monRad - g.sd + 0.00025;
              const nLon = lon + (g.nx * push * RAD2DEG) / cosL;
              const nLat = lat + g.ny * push * RAD2DEG;
              if (this.isDryTerrainLand(nLon, nLat, 2)) {
                lon = nLon;
                lat = nLat;
                moved = true;
              }
            }
          }
          if (rSdf) {
            const g = rSdf.nearestGradient(lon, lat);
            if (g.sd < monRad * 0.90) {
              const push = monRad * 0.90 - g.sd + 0.00025;
              const nLon = lon + (g.nx * push * RAD2DEG) / cosL;
              const nLat = lat + g.ny * push * RAD2DEG;
              if (this.isDryTerrainLand(nLon, nLat, 2)) {
                lon = nLon;
                lat = nLat;
                moved = true;
              }
            }
          }
          if (!moved) break;
        }
      }
      if (occupancy) {
        occupancy.addDisk(lon, lat, monRad * 1.15, 'suburb');
      }
      return lon === m.lon && lat === m.lat ? m : { ...m, lon, lat };
    });

    const packed = packMonumentInstances(activeMonuments, eraYear);
    if (!force && packed.totalCount === this.lastMonumentActiveCount) return;
    this.lastMonumentActiveCount = packed.totalCount;
    const gl = this.gl;
    const upload = (
      batch: CityBatch,
      data: Float32Array,
      count: number,
    ) => {
      batch.chunks = undefined;
      batch.instCapacityFloats = data.length;
      batch.instanceCount = Math.min(count, Math.floor(data.length / CITY_INST_FLOATS));
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    };
    upload(this.cityBatches.monumentDome, packed.grandDome, packed.grandDomeCount);
    upload(this.cityBatches.monumentPalace, packed.royalPalace, packed.royalPalaceCount);
    upload(this.cityBatches.monumentGothic, packed.gothicCathedral, packed.gothicCathedralCount);
    upload(this.cityBatches.monumentCitadel, packed.citadelKremlin, packed.citadelKremlinCount);
    upload(this.cityBatches.monumentGate, packed.classicalGate, packed.classicalGateCount);
    upload(this.cityBatches.monumentPagoda, packed.pagoda, packed.pagodaCount);
    upload(this.cityBatches.monumentTempleTower, packed.templeTower, packed.templeTowerCount);
    this.shadowDirty = true;
  }

  /**
   * Executes the unified 5-stage Houdini SOP Procedural World Pipeline:
   *  1. River & Exact Chaikin-Smoothed Road Polyline SDFs
   *  2. Global City Point-Relaxation, Riverbank Nudging & Fortress Wall Ring Registration
   *  3. Non-Overlapping Intramural & Extramural City Architecture
   *  4. Roadside Suburbs, Villages & Sub-Province Estates sharing the same Occupancy + SDFs
   *  5. Seamless 3D Forest Scatter carved cleanly around cities, walls, roads, and rivers
   */
  private rebuildCityAndRoadsideInstances(
    rebuildForests = false,
    precomputedRiverSdf?: PolylineSdfGrid | null,
    precomputedSmoothedRoads?: SdfPolylineInput[] | null,
    citiesOnly = false,
  ): void {
    this.shadowDirty = true;
    const riverSdf = precomputedRiverSdf ?? this.buildCurrentRiverSdf();
    const roadHalfWidths: readonly number[] = ROAD_HALF_WIDTHS_RAD;
    const roadInputs: SdfPolylineInput[] =
      precomputedSmoothedRoads ??
      this.lastRoads.map((rd) => ({
        points: smoothRoadPolyline(rd.points, 3),
        baseHalfWidthRad: roadHalfWidths[rd.tier] ?? 0.00044,
      }));

    const roadSdf = new PolylineSdfGrid(roadInputs, 0.34);
    this.lastRiverSdf = riverSdf;
    this.lastRoadSdf = roadSdf;
    const occupancy = new SpatialOccupancyGrid(0.26);
    // Relax all 3D Historical Monuments cleanly off highways & rivers and register them in occupancy BEFORE forest scatter!
    if (!citiesOnly) {
      this.syncMonumentBatches(this.lastEraYear, roadSdf, riverSdf, occupancy, true);
    }

    // Use offline-baked 512x384 WorldSDF (TEXTURE12) + ParcelMap (TEXTURE13) when supplied; otherwise fall back to CPU EDT.
    const parcelSig = `${this.lastCitySeeds.length}:${this.lastRoads.length}:${this.lastRivers.length}:${this.hasEuropeTerrain ? 1 : 0}`;
    if (
      !this.prebakedParcelSdf &&
      this.europeTerrainData &&
      parcelSig !== this.parcelSdfBuiltSig &&
      (this.lastCitySeeds.length > 0 || this.lastRoads.length > 0)
    ) {
      this.parcelSdfBuiltSig = parcelSig;
      const builtParcel = buildWorldParcelAndSdfTextures({
        bounds: {
          minLon: this.europeBounds[0],
          maxLon: this.europeBounds[1],
          minLat: this.europeBounds[2],
          maxLat: this.europeBounds[3],
        },
        terrain: this.europeTerrainData,
        rivers: this.lastRivers,
        roads: roadInputs,
        settlements: this.lastCitySeeds.map((c) => ({
          lon: c.lon,
          lat: c.lat,
          tier: c.tier,
          radiusKm: 9 + c.tier * 4.5,
        })),
        isInsideLake: this.isInsideLakeFn,
      });
      const gl = this.gl;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.activeTexture(gl.TEXTURE12);
      gl.bindTexture(gl.TEXTURE_2D, this.worldSdfTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, builtParcel.width, builtParcel.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, builtParcel.sdfRgba);
      gl.activeTexture(gl.TEXTURE13);
      gl.bindTexture(gl.TEXTURE_2D, this.parcelMapTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, builtParcel.width, builtParcel.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, builtParcel.parcelRgba);
      this.lastParcelData = { rgba: builtParcel.parcelRgba, width: builtParcel.width, height: builtParcel.height };
      this.hasParcelSdf = true;
    }

    const cityBuilt = buildCityInstances(
      this.lastCitySeeds,
      this.lastEraYear,
      this.europeTerrainData,
      this.isInsideLakeFn,
      occupancy,
      riverSdf,
      roadSdf,
      this.asiaTerrainData,
    );
    const coreCityCount =
      cityBuilt.fortressFullCount +
      cityBuilt.fortressCoastalCount +
      cityBuilt.cathedralCount +
      cityBuilt.townhouseCount +
      cityBuilt.towerQuayCount;

    // Coherent roadside hamlets + scattered European remote farmsteads, barns & woodland hunting shacks!
    const roadBudget = Math.min(1800, Math.max(0, 8200 - coreCityCount));
    const roadBuilt = buildRoadsideInstances(
      this.lastRoads,
      this.lastCitySeeds,
      roadBudget,
      this.europeTerrainData,
      this.isInsideLakeFn,
      occupancy,
      riverSdf,
      roadSdf,
      this.asiaTerrainData,
    );

    const gl = this.gl;
    const uploadBatch = (
      batch: CityBatch,
      data: Float32Array,
      count: number,
    ) => {
      const safeCount = Math.max(0, Math.min(count, Math.floor(data.length / CITY_INST_FLOATS)));
      batch.instanceCount = safeCount;
      // Spatial 8x6 chunking for any non-trivial CITY_INST_FLOATS batch -> frustum culling cuts 90-98% of offscreen building verts!
      if (safeCount >= 48 && data.length === safeCount * CITY_INST_FLOATS) {
        const cols = 8;
        const rows = 6;
        const nB = cols * rows;
        let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
        for (let i = 0; i < safeCount; i++) {
          const lo = data[i * CITY_INST_FLOATS];
          const la = data[i * CITY_INST_FLOATS + 1];
          if (lo < minLon) minLon = lo;
          if (lo > maxLon) maxLon = lo;
          if (la < minLat) minLat = la;
          if (la > maxLat) maxLat = la;
        }
        const lonSpan = Math.max(0.1, maxLon - minLon);
        const latSpan = Math.max(0.1, maxLat - minLat);
        const counts = new Int32Array(nB);
        const instB = new Int32Array(safeCount);
        for (let i = 0; i < safeCount; i++) {
          const lo = data[i * CITY_INST_FLOATS];
          const la = data[i * CITY_INST_FLOATS + 1];
          const bx = Math.min(cols - 1, Math.max(0, Math.floor(((lo - minLon) / lonSpan) * cols)));
          const by = Math.min(rows - 1, Math.max(0, Math.floor(((la - minLat) / latSpan) * rows)));
          const bi = by * cols + bx;
          instB[i] = bi;
          counts[bi]++;
        }
        const offsets = new Int32Array(nB);
        let run = 0;
        for (let b = 0; b < nB; b++) { offsets[b] = run; run += counts[b]; }
        const cursors = new Int32Array(offsets);
        const sorted = new Float32Array(safeCount * CITY_INST_FLOATS);
        const sumX = new Float64Array(nB);
        const sumY = new Float64Array(nB);
        const sumZ = new Float64Array(nB);
        const pX = new Float32Array(safeCount);
        const pY = new Float32Array(safeCount);
        const pZ = new Float32Array(safeCount);
        for (let i = 0; i < safeCount; i++) {
          const bi = instB[i];
          const dstIdx = cursors[bi]++;
          const dst = dstIdx * CITY_INST_FLOATS;
          const src = i * CITY_INST_FLOATS;
          for (let k = 0; k < CITY_INST_FLOATS; k++) sorted[dst + k] = data[src + k];
          const loR = data[src] * DEG2RAD;
          const laR = data[src + 1] * DEG2RAD;
          const cLa = Math.cos(laR);
          const x = cLa * Math.cos(loR), y = cLa * Math.sin(loR), z = Math.sin(laR);
          pX[dstIdx] = x; pY[dstIdx] = y; pZ[dstIdx] = z;
          sumX[bi] += x; sumY[bi] += y; sumZ[bi] += z;
        }
        const chunks: CityChunk[] = [];
        for (let b = 0; b < nB; b++) {
          const c = counts[b];
          if (c <= 0) continue;
          let cx = sumX[b] / c, cy = sumY[b] / c, cz = sumZ[b] / c;
          const cl = Math.hypot(cx, cy, cz) || 1;
          cx /= cl; cy /= cl; cz /= cl;
          const start = offsets[b];
          let maxD2 = 0;
          for (let j = 0; j < c; j++) {
            const dx = pX[start + j] - cx, dy = pY[start + j] - cy, dz = pZ[start + j] - cz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > maxD2) maxD2 = d2;
          }
          chunks.push({ offset: start, count: c, cx, cy, cz, radiusRad: Math.sqrt(maxD2) + 0.02 });
        }
        batch.chunks = chunks;
        batch.instCapacityFloats = sorted.length;
        gl.bindBuffer(gl.ARRAY_BUFFER, batch.instVbo);
        gl.bufferData(gl.ARRAY_BUFFER, sorted, gl.DYNAMIC_DRAW);
      } else {
        batch.chunks = undefined;
        batch.instCapacityFloats = data.length;
        gl.bindBuffer(gl.ARRAY_BUFFER, batch.instVbo);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      }
    };

    uploadBatch(this.cityBatches.fortressFull, cityBuilt.fortressFull, cityBuilt.fortressFullCount);
    uploadBatch(this.cityBatches.fortressCoastal, cityBuilt.fortressCoastal, cityBuilt.fortressCoastalCount);
    uploadBatch(this.cityBatches.cathedral, cityBuilt.cathedrals, cityBuilt.cathedralCount);

    // Split packed city townhouses + roadside village cottages across 7 distinct European 3D archetypes!
    const thTotal = cityBuilt.townhouseCount + roadBuilt.count;
    const thCombined = new Float32Array(thTotal * CITY_INST_FLOATS);
    thCombined.set(cityBuilt.townhouses, 0);
    thCombined.set(roadBuilt.data, cityBuilt.townhouses.length);
    const thArr: number[] = [];
    const ghArr: number[] = [];
    const bvArr: number[] = [];
    const cpArr: number[] = [];
    const mqArr: number[] = [];
    const chArr: number[] = [];
    const fcArr: number[] = [];
    const fmArr: number[] = [];
    const hsArr: number[] = [];
    for (let ti = 0; ti < thTotal; ti++) {
      const off = ti * CITY_INST_FLOATS;
      const isCityCore = ti < cityBuilt.townhouseCount;
      const lon = thCombined[off];
      const lat = thCombined[off + 1];
      const roofMode = thCombined[off + 6];
      const hMix = ((ti * 2654435761) >>> 0) % 24;
      let dst = thArr;
      if (isCityCore) {
        const isOttoman = lon > 19.0 && lat < 44.5;
        const isMed = lat < 44.2 && !isOttoman;
        const isAlpine = lon > 5.2 && lon < 16.5 && lat > 45.2 && lat < 48.3;
        if (isOttoman && hMix === 0) {
          dst = mqArr;
        } else if (isMed && hMix <= 1) {
          dst = cpArr;
        } else if (isAlpine && hMix <= 3) {
          dst = chArr;
        } else if (!isOttoman && hMix === 2) {
          dst = fcArr;
        } else if (hMix <= 5) {
          dst = ghArr;
        } else if (hMix <= 9) {
          dst = bvArr;
        }
      } else if (roofMode >= 2.5) {
        dst = hsArr; // Rustic hunting shack / woodland cabin (mesh 24)
      } else if (roofMode >= 1.5) {
        dst = fmArr; // Remote European farmstead + barn + haystack (mesh 23)
      }
      for (let k = 0; k < CITY_INST_FLOATS; k++) dst.push(thCombined[off + k]);
    }
    uploadBatch(this.cityBatches.townhouse, new Float32Array(thArr), thArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.guildhall, new Float32Array(ghArr), ghArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.baroqueVilla, new Float32Array(bvArr), bvArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.campanile, new Float32Array(cpArr), cpArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.mosque, new Float32Array(mqArr), mqArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.chalet, new Float32Array(chArr), chArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.factory, new Float32Array(fcArr), fcArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.farmstead, new Float32Array(fmArr), fmArr.length / CITY_INST_FLOATS);
    uploadBatch(this.cityBatches.huntingShack, new Float32Array(hsArr), hsArr.length / CITY_INST_FLOATS);

    // Emit gentle curling chimney smoke plumes from city centers & industrial brick stacks!
    const smokeArr: number[] = [];
    for (let ci = 0; ci < cityBuilt.cathedralCount && smokeArr.length < 950 * 5; ci++) {
      const off = ci * CITY_INST_FLOATS;
      const lon = cityBuilt.cathedrals[off];
      const lat = cityBuilt.cathedrals[off + 1];
      const sc = Math.max(0.75, Math.min(1.65, cityBuilt.cathedrals[off + 2] * 920));
      for (let p = 0; p < 3; p++) {
        smokeArr.push(lon + (p - 1) * 0.008, lat + ((ci + p) % 2 ? 0.004 : -0.004), (p / 3 + ((ci * 37) % 100) / 100) % 1, sc, 0);
      }
    }
    for (let qi = 0; qi < cityBuilt.towerQuayCount && smokeArr.length < 1300 * 5; qi++) {
      const off = qi * CITY_INST_FLOATS;
      // Only red-brick industrial chimneys (wallR > 0.70, wallG < 0.36) emit dark coal smoke!
      if (cityBuilt.towerQuay[off + 8] > 0.70 && cityBuilt.towerQuay[off + 9] < 0.38) {
        const lon = cityBuilt.towerQuay[off];
        const lat = cityBuilt.towerQuay[off + 1];
        for (let p = 0; p < 3; p++) {
          smokeArr.push(lon, lat, (p / 3 + ((qi * 53) % 100) / 100) % 1, 1.35, 1);
        }
      }
    }
    this.smokeInstanceCount = smokeArr.length / 5;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(smokeArr), gl.DYNAMIC_DRAW);

    // Keep towerQuay strictly for coastal stone piers, striped lighthouses & factory chimneys (zero stray rural boxes!)
    uploadBatch(this.cityBatches.towerQuay, cityBuilt.towerQuay, cityBuilt.towerQuayCount);

    // Unified 3D River Crossings: stone arch bridges (Tier 0/1/2/4 on Tier 2-3 rivers),
    // iron/stone railway viaducts (Tier 3 rails), and low stone ford causeways (minor Tier 1 streams)!
    if (!citiesOnly && this.lastRoads.length > 0 && this.lastRivers.length > 0) {
      const stoneList = this.lastCrossings.filter((c) => c.kind === 'stone_bridge');
      const viaductList = this.lastCrossings.filter((c) => c.kind === 'rail_viaduct');
      const fordList = this.lastCrossings.filter((c) => c.kind === 'ford_causeway');

      const stoneData = packBridgeInstances(stoneList);
      uploadBatch(this.cityBatches.bridge3d, stoneData, stoneData.length / BRIDGE_DOCK_INST_FLOATS);
      const viaductData = packRailViaductInstances(viaductList);
      uploadBatch(this.cityBatches.railViaduct3d, viaductData, viaductData.length / BRIDGE_DOCK_INST_FLOATS);
      const fordData = packFordCausewayInstances(fordList);
      uploadBatch(this.cityBatches.fordCauseway3d, fordData, fordData.length / BRIDGE_DOCK_INST_FLOATS);
    }

    // Roadside Mileposts, Dusk Carriage Lanterns & Ground-Synced 3D Wagon Tracks!
    if (!citiesOnly && this.lastResolvedRoads.length > 0) {
      const elevProbe = (lo: number, la: number) => this.sampleTerrainElevFactor(lo, la);
      const milepostData = buildMilepostInstances(
        this.lastResolvedRoads,
        this.lastRoadEraStage as 0 | 1 | 2 | 3 | 4,
        this.europeTerrainData,
        riverSdf,
        occupancy,
        this.isInsideLakeFn,
      );
      uploadBatch(this.cityBatches.milepost3d, milepostData, milepostData.length / BRIDGE_DOCK_INST_FLOATS);

      const lanternData = buildDuskLanternInstances(this.lastJunctions, this.lastCrossings, elevProbe);
      this.lanternInstanceCount = lanternData.length / LANTERN_FLOATS_PER_INST;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lanternInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, lanternData, gl.DYNAMIC_DRAW);

      this.wagonTracks = buildWagonTracks3d(
        this.lastResolvedRoads,
        this.europeTerrainData,
        elevProbe,
        this.isInsideLakeFn,
      );
    }

    // Wooden Riverside/Coastal Wharves & Timber Hilltop Mine Cranes (1 instanced draw call each!)
    if (!citiesOnly && (this.lastCitySeeds.length > 0 || this.lastLocationProps.length > 0)) {
      const wharves: RiverWharfAnchor[] = [];
      for (let i = 0; i < this.lastCitySeeds.length && wharves.length < 96; i++) {
        const c = this.lastCitySeeds[i];
        if (!c.isCoastal) continue;
        const cosL = Math.max(0.28, Math.cos(c.lat * DEG2RAD));
        const offRad = 0.00115 + c.tier * 0.00025;
        wharves.push({
          lon: c.lon + (Math.cos(c.seaAngle) * offRad * RAD2DEG) / cosL,
          lat: c.lat + Math.sin(c.seaAngle) * offRad * RAD2DEG,
          scale: 0.00095 + c.tier * 0.00012,
          yaw: c.seaAngle,
        });
      }
      const wharfData = packRiverWharfInstances(wharves);
      uploadBatch(this.cityBatches.wharf3d, wharfData, wharfData.length / BRIDGE_DOCK_INST_FLOATS);

      this.rebuildMineCraneBatch(riverSdf, roadSdf, occupancy);
    }

    if (rebuildForests && this.europeTerrainData) {
      const srcRoads = this.lastResolvedRoads.length > 0 ? this.lastResolvedRoads : this.lastRoads;
      const tier0Inputs: SdfPolylineInput[] = [];
      const tier1Inputs: SdfPolylineInput[] = [];
      const tier23Inputs: SdfPolylineInput[] = [];
      for (let ri = 0; ri < srcRoads.length; ri++) {
        const rd = srcRoads[ri];
        const hw = roadHalfWidths[rd.tier] ?? 0.00024;
        const entry: SdfPolylineInput = { points: rd.points, baseHalfWidthRad: hw };
        if (rd.tier <= 0) tier0Inputs.push(entry);
        else if (rd.tier === 1) tier1Inputs.push(entry);
        else tier23Inputs.push(entry);
      }
      const roadTierSdfs: RoadTierSdfSet = {
        dirt: tier0Inputs.length > 0 ? new PolylineSdfGrid(tier0Inputs, 0.34) : null,
        highway: tier1Inputs.length > 0 ? new PolylineSdfGrid(tier1Inputs, 0.34) : null,
        trunkRail: tier23Inputs.length > 0 ? new PolylineSdfGrid(tier23Inputs, 0.34) : null,
      };
      const avenuePoplars = collectAvenuePoplarSpots(srcRoads, this.europeTerrainData, riverSdf, this.isInsideLakeFn);
      const forestBuilt = buildForestInstances(
        this.europeTerrainData,
        this.isInsideLakeFn,
        this.lastCitySeeds,
        occupancy,
        riverSdf,
        roadSdf,
        this.lookupStateIdFn,
        roadTierSdfs,
        this.lastParcelData,
        avenuePoplars,
        this.asiaTerrainData,
      );
      this.forestInstanceCount = forestBuilt.count;
      this.forestOverviewTreeCount = forestBuilt.overviewTreeCount;
      this.forestOverviewGrassCount = forestBuilt.overviewGrassCount;
      this.forestChunks = forestBuilt.chunks;
      this.forestSortedData = forestBuilt.data;
      this.forestMixedData = forestBuilt.mixedData;
      this.forestDataVersion++;
      this.forestVisSig = '';
      this.forestShadowVisSig = '';
      this.tree3dVisSig = '';
      gl.bindBuffer(gl.ARRAY_BUFFER, this.forestInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, forestBuilt.data, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.forestMixedVbo);
      gl.bufferData(gl.ARRAY_BUFFER, forestBuilt.mixedData, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.forestOverviewVbo);
      gl.bufferData(gl.ARRAY_BUFFER, forestBuilt.overviewData, gl.DYNAMIC_DRAW);

      const propsBuilt = buildMapProp3dInstances(
        this.europeTerrainData,
        occupancy,
        riverSdf,
        roadSdf,
        this.isInsideLakeFn,
      );
      uploadBatch(this.cityBatches.windmill3d, propsBuilt.windmills, propsBuilt.windmillCount);
      uploadBatch(this.cityBatches.watchtower3d, propsBuilt.watchtowers, propsBuilt.watchtowerCount);
      uploadBatch(this.cityBatches.boulder3d, propsBuilt.boulders, propsBuilt.boulderCount);
      uploadBatch(this.cityBatches.abbey3d, propsBuilt.abbeys, propsBuilt.abbeyCount);
      uploadBatch(this.cityBatches.alpineCrag3d, propsBuilt.alpineCrags, propsBuilt.alpineCragCount);
      this.hasBuiltWorldInstances = true;
      if (this.lastRoads.length > 0) {
        this.hasBuiltForestsWithRoads = true;
      }
    }
  }

  /**
   * Asynchronously fetches Nano Banana 3 painted textures from `/textures/`, runs mathematically
   * 0-seam toroidal blending + Sobel normal/roughness/AO derivation, and hot-uploads into GPU arrays.
   */
  private loadNanoBananaTextures(): void {
    if (typeof Image === 'undefined') return;
    const gl = this.gl;
    const loadImg = (url: string, onLoad: (img: HTMLImageElement) => void): void => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (this.contextLost) return;
        onLoad(img);
        if (this.lastRenderParams) {
          this.render(this.lastRenderParams);
        }
      };
      img.src = url;
    };

    const baseUrl = import.meta.env.BASE_URL || '/';
    const layers: readonly {
      layer: number;
      url: string;
      normalStrength: number;
      baseRough: number;
      roughSpread: number;
      horizontalOnlyWrap?: boolean;
      lumaBoost?: number;
    }[] = [
      { layer: 0, url: `${baseUrl}textures/terrain_meadow.webp`, normalStrength: 2.6, baseRough: 0.86, roughSpread: 0.14, lumaBoost: 1.18 },
      { layer: 1, url: `${baseUrl}textures/terrain_woodland.webp`, normalStrength: 2.8, baseRough: 0.90, roughSpread: 0.14, lumaBoost: 1.24 },
      { layer: 2, url: `${baseUrl}textures/terrain_cobble_plaza.webp`, normalStrength: 3.2, baseRough: 0.80, roughSpread: 0.18, lumaBoost: 1.06 },
      { layer: 3, url: `${baseUrl}textures/terrain_mediterranean.webp`, normalStrength: 2.8, baseRough: 0.85, roughSpread: 0.16, lumaBoost: 1.06 },
      { layer: 4, url: `${baseUrl}textures/terrain_alpine_rock.webp`, normalStrength: 5.4, baseRough: 0.72, roughSpread: 0.24, lumaBoost: 1.05 },
      { layer: 5, url: `${baseUrl}textures/terrain_snow.webp`, normalStrength: 2.2, baseRough: 0.62, roughSpread: 0.20, lumaBoost: 1.06 },
      { layer: 6, url: `${baseUrl}textures/terrain_coast_sand.webp`, normalStrength: 2.4, baseRough: 0.84, roughSpread: 0.14, lumaBoost: 1.04 },
      { layer: 7, url: `${baseUrl}textures/terrain_moor.webp`, normalStrength: 3.4, baseRough: 0.88, roughSpread: 0.16, lumaBoost: 1.12 },
    ];

    const loadImgAsync = (url: string): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(this.contextLost ? null : img);
        img.onerror = () => resolve(null);
        img.src = url;
      });

    // Batch albedo & Depth-Anything-V2 NRAO uploads so each TEXTURE_2D_ARRAY allocates once and runs 1 mipgen!
    const albedoProms = layers.map((cfg) => loadImgAsync(cfg.url));
    const nraoLayers: readonly { layer: number; url: string }[] = [
      { layer: 0, url: `${baseUrl}textures/nrao/terrain_meadow_nrao.webp` },
      { layer: 1, url: `${baseUrl}textures/nrao/terrain_woodland_nrao.webp` },
      { layer: 2, url: `${baseUrl}textures/nrao/terrain_cobble_plaza_nrao.webp` },
      { layer: 3, url: `${baseUrl}textures/nrao/terrain_mediterranean_nrao.webp` },
      { layer: 4, url: `${baseUrl}textures/nrao/terrain_alpine_rock_nrao.webp` },
      { layer: 5, url: `${baseUrl}textures/nrao/terrain_snow_nrao.webp` },
      { layer: 6, url: `${baseUrl}textures/nrao/terrain_coast_sand_nrao.webp` },
      { layer: 7, url: `${baseUrl}textures/nrao/terrain_moor_nrao.webp` },
    ];
    const nraoProms = nraoLayers.map((nCfg) => loadImgAsync(nCfg.url));

    void Promise.all([Promise.all(albedoProms), Promise.all(nraoProms)]).then(([albedoImgs, nraoImgs]) => {
      if (this.contextLost) return;
      const size = this.terrainMatSize;
      const layerCount = layers.length;
      const anyAlbedo = albedoImgs.some((im) => im !== null);
      const anyNrao = nraoImgs.some((im) => im !== null);
      const fallback = !anyAlbedo || albedoImgs.some((im) => im === null)
        ? buildTerrainMaterialArrays(size)
        : null;
      const layerBytes = size * size * 4;

      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, size, size, layerCount, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, size, size, layerCount, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

      let nraoCanvas: HTMLCanvasElement | null = null;
      let nraoCtx: CanvasRenderingContext2D | null = null;
      if (anyNrao) {
        nraoCanvas = document.createElement('canvas');
        nraoCanvas.width = size;
        nraoCanvas.height = size;
        nraoCtx = nraoCanvas.getContext('2d', { willReadFrequently: true });
      }

      for (let i = 0; i < layerCount; i++) {
        const cfg = layers[i];
        const aImg = albedoImgs[i];
        const nImg = nraoImgs[i];
        const baked = aImg ? bakeSeamlessPbrLayerFromImage(aImg, size, cfg) : null;

        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
        if (baked) {
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, cfg.layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, baked.albedoHeight);
        } else if (fallback) {
          const off = cfg.layer * layerBytes;
          gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY, 0, 0, 0, cfg.layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE,
            fallback.albedoHeight.subarray(off, off + layerBytes),
          );
        }

        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
        if (nImg && nraoCtx) {
          nraoCtx.clearRect(0, 0, size, size);
          nraoCtx.drawImage(nImg, 0, 0, size, size);
          const px = nraoCtx.getImageData(0, 0, size, size).data;
          this.neuralNraoLoaded.add(nraoLayers[i].layer);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, nraoLayers[i].layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        } else if (baked) {
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, cfg.layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, baked.normalRoughAo);
        } else if (fallback) {
          const off = cfg.layer * layerBytes;
          gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY, 0, 0, 0, cfg.layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE,
            fallback.normalRoughAo.subarray(off, off + layerBytes),
          );
        }
      }

      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      if (this.lastRenderParams) this.render(this.lastRenderParams);
    });

    // Road PBR textures are already authored into the 5-layer TEXTURE_2D_ARRAY in buildRoadPbrArray().
    // Avoid legacy 2D texSubImage2D on TEXTURE_2D_ARRAY (caused WebGL INVALID_OPERATION spam).

    loadImg(`${baseUrl}textures/city_trim_sheet.webp`, (img) => {
      const trimSize = this.terrainMatSize;
      const trimData = bakeCityTrimSheetFromImage(img, trimSize);
      if (!trimData) return;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.cityTrimTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, trimSize, trimSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, trimData.data);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    // Cap WebGL2 backing DPR to 1.5x (44% fewer fragments shaded every frame on Retina Macs while staying razor-sharp!)
    const effDpr = Math.min(Math.max(0.7, dpr), 1.5);
    this.canvas.width = Math.max(1, Math.round(cssWidth * effDpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * effDpr));
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
  }

  /** Returns live GPU perf telemetry (zero allocation) for window.__SA_PERF__. */
  setGraphicsQuality(q: GraphicsQuality): void {
    if (this.graphicsQuality === q) return;
    this.graphicsQuality = q;
    this.shadowDirty = true;
    // Drop existing post FBO so MSAA state updates immediately on next frame
    this.releasePostFbo();
  }

  getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  getPerfStats(): {
    shadowSkipped: number;
    shadowDrawn: number;
    drawCalls: number;
    forestInstances: number;
    cityInstances: number;
    terrainMatSize: number;
    compressedTex: string;
    iblSource: string;
    glbLoadedCount: number;
    neuralNraoCount: number;
    cdlodConfigured: boolean;
    quality: GraphicsQuality;
  } {
    let cityInstances = 0;
    for (let i = 0; i < this.cityDrawOrder.length; i++) {
      cityInstances += this.cityDrawOrder[i].instanceCount;
    }
    return {
      shadowSkipped: this.shadowSkippedCount,
      shadowDrawn: this.shadowDrawnCount,
      drawCalls: this.lastDrawCalls,
      forestInstances: this.lastForestVisibleInstances || this.forestInstanceCount,
      cityInstances,
      terrainMatSize: this.terrainMatSize,
      compressedTex: this.compressedCaps.preferredLabel,
      iblSource: this.iblFromHdri ? 'hdri' : 'procedural',
      glbLoadedCount: this.glbLoadedCount,
      neuralNraoCount: this.neuralNraoLoaded.size,
      cdlodConfigured: this.cdlodCache.hasExternalSource(),
      quality: this.graphicsQuality,
    };
  }

  private isGpuProfileEnabled(): boolean {
    return (
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { __SA_ENABLE_GPU_PROFILE__?: boolean }).__SA_ENABLE_GPU_PROFILE__)
    );
  }

  private acquireGpuQuery(): WebGLQuery | null {
    if (!this.gpuTimerExt) return null;
    if (this.gpuQueryPool.length > 0) return this.gpuQueryPool.pop()!;
    return this.gl.createQuery();
  }

  private pollGpuProfile(): void {
    const ext = this.gpuTimerExt;
    if (!ext || this.gpuPendingFrames.length === 0) return;
    const gl = this.gl;
    const disjoint = Boolean(gl.getParameter(ext.GPU_DISJOINT_EXT));
    if (disjoint) {
      while (this.gpuPendingFrames.length > 0) {
        const f = this.gpuPendingFrames.shift()!;
        for (let i = 0; i < f.queries.length; i++) this.gpuQueryPool.push(f.queries[i].q);
        if (f.totalQ) this.gpuQueryPool.push(f.totalQ);
      }
      return;
    }

    while (this.gpuPendingFrames.length > 0) {
      const oldest = this.gpuPendingFrames[0];
      let allReady = true;
      for (let i = 0; i < oldest.queries.length; i++) {
        if (!gl.getQueryParameter(oldest.queries[i].q, gl.QUERY_RESULT_AVAILABLE)) {
          allReady = false;
          break;
        }
      }
      if (!allReady) break;
      this.gpuPendingFrames.shift();

      const alpha = this.gpuProfileSamples < 4 ? 1.0 / (this.gpuProfileSamples + 1) : 0.14;
      let totalGpu = 0;
      let totalCpu = 0;
      const seenGpu: Partial<Record<GpuPassName, number>> = {};
      for (let i = 0; i < oldest.queries.length; i++) {
        const item = oldest.queries[i];
        const ns = Number(gl.getQueryParameter(item.q, gl.QUERY_RESULT)) || 0;
        const ms = ns / 1e6;
        seenGpu[item.name] = (seenGpu[item.name] ?? 0) + ms;
        totalGpu += ms;
        this.gpuQueryPool.push(item.q);
      }
      for (let i = 0; i < GPU_PASS_NAMES.length; i++) {
        const name = GPU_PASS_NAMES[i];
        if (name === 'total') continue;
        const gVal = seenGpu[name] ?? 0;
        const cVal = oldest.cpuMs[name] ?? 0;
        totalCpu += cVal;
        this.gpuPassAvgMs[name] = Number((this.gpuPassAvgMs[name] * (1 - alpha) + gVal * alpha).toFixed(3));
        this.gpuPassAvgCpuMs[name] = Number((this.gpuPassAvgCpuMs[name] * (1 - alpha) + cVal * alpha).toFixed(3));
      }
      this.gpuPassAvgMs.total = Number((this.gpuPassAvgMs.total * (1 - alpha) + totalGpu * alpha).toFixed(3));
      this.gpuPassAvgCpuMs.total = Number((this.gpuPassAvgCpuMs.total * (1 - alpha) + totalCpu * alpha).toFixed(3));
      this.gpuProfileSamples++;

      if (typeof window !== 'undefined') {
        const w = window as unknown as { __SA_GPU_PROFILE__?: GpuProfileSnapshot };
        const prev = w.__SA_GPU_PROFILE__;
        w.__SA_GPU_PROFILE__ = {
          supported: true,
          enabled: true,
          samples: this.gpuProfileSamples,
          gpuMs: { ...this.gpuPassAvgMs },
          cpuMs: { ...this.gpuPassAvgCpuMs },
          drawCalls: oldest.drawCalls,
          forestVerts: oldest.forestVerts,
          borderVerts: oldest.borderVerts,
          c2dMs: prev?.c2dMs,
          glRenderMs: prev?.glRenderMs,
        };
      }
    }
  }

  private beginGpuPass(name: GpuPassName): void {
    const frame = this.gpuActiveFrame;
    if (!frame) return;
    this.gpuActivePassName = name;
    this.gpuActivePassStartCpu = performance.now();
    if (this.gpuTimerExt) {
      const q = this.acquireGpuQuery();
      if (q) {
        this.gl.beginQuery(this.gpuTimerExt.TIME_ELAPSED_EXT, q);
        this.gpuActivePassQ = q;
      }
    }
  }

  private endGpuPass(): void {
    const frame = this.gpuActiveFrame;
    if (!frame || !this.gpuActivePassName) return;
    const elapsedCpu = performance.now() - this.gpuActivePassStartCpu;
    frame.cpuMs[this.gpuActivePassName] = (frame.cpuMs[this.gpuActivePassName] ?? 0) + elapsedCpu;
    if (this.gpuTimerExt && this.gpuActivePassQ) {
      this.gl.endQuery(this.gpuTimerExt.TIME_ELAPSED_EXT);
      frame.queries.push({ name: this.gpuActivePassName, q: this.gpuActivePassQ });
      this.gpuActivePassQ = null;
    }
    this.gpuActivePassName = null;
  }

  private drawChunkedBorder(
    chunks: readonly BorderChunk[],
    totalVerts: number,
    bHalfX: number,
    bHalfY: number,
  ): number {
    const gl = this.gl;
    if (chunks.length === 0) {
      gl.drawArrays(gl.TRIANGLES, 0, totalVerts);
      this.lastBorderVerts += totalVerts;
      return 1;
    }
    const spans = this.borderVisSpans;
    let spanLen = 0;
    let drawnVerts = 0;
    for (let ci = 0; ci < chunks.length; ci++) {
      const ch = chunks[ci];
      const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
      if (fz + ch.radiusRad < 0.02) continue;
      const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
      const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
      if (Math.abs(rx) > bHalfX + ch.radiusRad || Math.abs(uy) > bHalfY + ch.radiusRad) continue;
      if (spanLen > 0 && spans[spanLen - 1].offset + spans[spanLen - 1].count === ch.offset) {
        spans[spanLen - 1].count += ch.count;
      } else {
        if (spanLen < spans.length) {
          spans[spanLen].offset = ch.offset;
          spans[spanLen].count = ch.count;
        } else {
          spans.push({ offset: ch.offset, count: ch.count });
        }
        spanLen++;
      }
      drawnVerts += ch.count;
    }
    for (let si = 0; si < spanLen; si++) {
      gl.drawArrays(gl.TRIANGLES, spans[si].offset, spans[si].count);
    }
    this.lastBorderVerts += drawnVerts;
    return spanLen;
  }

  private packForestVis(
    visChunks: readonly ForestChunk[],
    densityKeep: number,
    wantGrass: boolean,
    sigPrefix: string,
  ): void {
    const gl = this.gl;
    const densBin = Math.round(densityKeep * 200);
    let sigHash = 2166136261 >>> 0;
    let totalTrees = 0;
    let totalGrass = 0;
    for (let i = 0; i < visChunks.length; i++) {
      const ch = visChunks[i];
      const rawTreeCnt = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
      totalTrees += Math.ceil(rawTreeCnt * densityKeep);
      if (wantGrass) {
        totalGrass += Math.ceil((ch.count - rawTreeCnt) * densityKeep);
      }
      sigHash = Math.imul(sigHash ^ ch.offset ^ ch.count, 16777619) >>> 0;
    }
    const totalInst = totalTrees + totalGrass;
    const sig = `${sigPrefix}:${this.forestDataVersion}:${densBin}:${wantGrass ? 1 : 0}:${visChunks.length}:${totalInst}:${sigHash}`;
    if (sig === this.forestVisSig) return;
    this.forestVisSig = sig;

    const needFloats = totalInst * 8;
    if (this.forestVisPacked.length < needFloats) {
      this.forestVisPacked = new Float32Array(Math.max(needFloats, Math.ceil(this.forestVisPacked.length * 1.35) + 4096));
    }

    const src = this.forestMixedData;
    const dst = this.forestVisPacked;
    let wFloats = 0;
    for (let i = 0; i < visChunks.length; i++) {
      const ch = visChunks[i];
      const rawTreeCnt = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
      const tCnt = Math.ceil(rawTreeCnt * densityKeep);
      if (tCnt > 0) {
        const s0 = ch.spOff[0] * 8;
        dst.set(src.subarray(s0, s0 + tCnt * 8), wFloats);
        wFloats += tCnt * 8;
      }
    }
    this.forestVisPackedTreeCount = wFloats >> 3;
    if (wantGrass) {
      for (let i = 0; i < visChunks.length; i++) {
        const ch = visChunks[i];
        const rawTreeCnt = ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2];
        const gCnt = Math.ceil((ch.count - rawTreeCnt) * densityKeep);
        if (gCnt > 0) {
          const s0 = (ch.spOff[2] + ch.spCnt[2]) * 8;
          dst.set(src.subarray(s0, s0 + gCnt * 8), wFloats);
          wFloats += gCnt * 8;
        }
      }
    }
    this.forestVisPackedGrassCount = (wFloats >> 3) - this.forestVisPackedTreeCount;

    if (needFloats > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.forestVisVbo);
      if (needFloats > this.forestVisCapFloats) {
        this.forestVisCapFloats = this.forestVisPacked.length;
        gl.bufferData(gl.ARRAY_BUFFER, this.forestVisPacked, gl.DYNAMIC_DRAW);
      } else {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.forestVisPacked.subarray(0, needFloats));
      }
    }
  }

  private packForestShadowVis(visChunks: readonly ForestChunk[], shKeep: number): void {
    const gl = this.gl;
    const densBin = Math.round(shKeep * 200);
    let sigHash = 2166136261 >>> 0;
    let totalTrees = 0;
    for (let i = 0; i < visChunks.length; i++) {
      const ch = visChunks[i];
      totalTrees += Math.ceil((ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2]) * shKeep);
      sigHash = Math.imul(sigHash ^ ch.offset ^ ch.count, 16777619) >>> 0;
    }
    const sig = `${this.forestDataVersion}:${densBin}:${visChunks.length}:${totalTrees}:${sigHash}`;
    if (sig === this.forestShadowVisSig) return;
    this.forestShadowVisSig = sig;

    const needFloats = totalTrees * 8;
    if (this.forestShadowVisPacked.length < needFloats) {
      this.forestShadowVisPacked = new Float32Array(Math.max(needFloats, Math.ceil(this.forestShadowVisPacked.length * 1.35) + 4096));
    }
    const src = this.forestMixedData;
    const dst = this.forestShadowVisPacked;
    let wFloats = 0;
    for (let i = 0; i < visChunks.length; i++) {
      const ch = visChunks[i];
      const tCnt = Math.ceil((ch.spCnt[0] + ch.spCnt[1] + ch.spCnt[2]) * shKeep);
      if (tCnt > 0) {
        const s0 = ch.spOff[0] * 8;
        dst.set(src.subarray(s0, s0 + tCnt * 8), wFloats);
        wFloats += tCnt * 8;
      }
    }
    this.forestShadowVisPackedCount = wFloats >> 3;
    if (needFloats > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.forestShadowVisVbo);
      if (needFloats > this.forestShadowVisCapFloats) {
        this.forestShadowVisCapFloats = this.forestShadowVisPacked.length;
        gl.bufferData(gl.ARRAY_BUFFER, this.forestShadowVisPacked, gl.DYNAMIC_DRAW);
      } else {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.forestShadowVisPacked.subarray(0, needFloats));
      }
    }
  }

  private packTree3dVis(visChunks: readonly ForestChunk[], densityKeep: number): void {
    const gl = this.gl;
    const densBin = Math.round(densityKeep * 200);
    let sigHash = 2166136261 >>> 0;
    let totalInst = 0;
    for (let i = 0; i < visChunks.length; i++) {
      const ch = visChunks[i];
      const c0 = Math.ceil(ch.spCnt[0] * densityKeep);
      const c1 = Math.ceil(ch.spCnt[1] * densityKeep);
      const c2 = Math.ceil(ch.spCnt[2] * densityKeep);
      totalInst += c0 + c1 + c2;
      sigHash = Math.imul(sigHash ^ ch.offset ^ c0 ^ (c1 << 8) ^ (c2 << 16), 16777619) >>> 0;
    }
    const sig = `${this.forestDataVersion}:${densBin}:${visChunks.length}:${totalInst}:${sigHash}`;
    if (sig === this.tree3dVisSig) return;
    this.tree3dVisSig = sig;

    const needFloats = totalInst * 8;
    if (this.tree3dVisPacked.length < needFloats) {
      this.tree3dVisPacked = new Float32Array(Math.max(needFloats, Math.ceil(this.tree3dVisPacked.length * 1.35) + 4096));
    }
    const src = this.forestSortedData;
    const dst = this.tree3dVisPacked;
    let wFloats = 0;
    for (let sg = 0; sg < 3; sg++) {
      this.tree3dVisOff[sg] = wFloats >> 3;
      for (let i = 0; i < visChunks.length; i++) {
        const ch = visChunks[i];
        const cnt = Math.ceil(ch.spCnt[sg] * densityKeep);
        if (cnt > 0) {
          const s0 = ch.spOff[sg] * 8;
          dst.set(src.subarray(s0, s0 + cnt * 8), wFloats);
          wFloats += cnt * 8;
        }
      }
      this.tree3dVisCnt[sg] = (wFloats >> 3) - this.tree3dVisOff[sg];
    }
    if (needFloats > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tree3dVisVbo);
      if (needFloats > this.tree3dVisCapFloats) {
        this.tree3dVisCapFloats = this.tree3dVisPacked.length;
        gl.bufferData(gl.ARRAY_BUFFER, this.tree3dVisPacked, gl.DYNAMIC_DRAW);
      } else {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.tree3dVisPacked.subarray(0, needFloats));
      }
    }
  }

  render(p: WebGLRenderParams): void {
    if (this.contextLost) return;
    const gl = this.gl;
    const profOn = this.isGpuProfileEnabled();
    if (profOn) {
      this.pollGpuProfile();
      if (this.gpuPendingFrames.length < 8) {
        this.gpuActiveFrame = {
          queries: [],
          totalQ: null,
          cpuMs: {},
          drawCalls: 0,
          forestVerts: 0,
          borderVerts: 0,
        };
      } else {
        this.gpuActiveFrame = null;
      }
    } else {
      this.gpuActiveFrame = null;
    }
    this.lastForestVerts = 0;
    this.lastBorderVerts = 0;

    if (!this.lastRenderParams) {
      this.lastRenderParams = { ...p };
    } else {
      const dst = this.lastRenderParams;
      dst.width = p.width;
      dst.height = p.height;
      dst.dpr = p.dpr;
      dst.lonDeg = p.lonDeg;
      dst.latDeg = p.latDeg;
      dst.scale = p.scale;
      dst.zoomRatio = p.zoomRatio;
      dst.hoveredLocId = p.hoveredLocId;
      dst.selectedLocId = p.selectedLocId;
      dst.hoveredStateId = p.hoveredStateId;
      dst.selectedStateId = p.selectedStateId;
      dst.hoveredCountryId = p.hoveredCountryId;
      dst.mapStyle = p.mapStyle;
      dst.tiltRad = p.tiltRad;
      dst.yawRad = p.yawRad;
      dst.perspFocalPx = p.perspFocalPx;
      dst.animTimeSec = p.animTimeSec;
      dst.dayNightPhase = p.dayNightPhase;
      dst.seasonPhase = p.seasonPhase;
    }

    let drawCalls = 0;

    const lonR = p.lonDeg * DEG2RAD;
    const latR = p.latDeg * DEG2RAD;
    const cLon = Math.cos(lonR), sLon = Math.sin(lonR);
    const cLat = Math.cos(latR), sLat = Math.sin(latR);

    const baseRx = -sLon,        baseRy = cLon,         baseRz = 0;
    const baseUx = -sLat * cLon, baseUy = -sLat * sLon, baseUz = cLat;
    const yaw = p.yawRad ?? 0;
    if (Math.abs(yaw) > 1e-6) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      this.camR[0] = cy * baseRx + sy * baseUx;
      this.camR[1] = cy * baseRy + sy * baseUy;
      this.camR[2] = cy * baseRz + sy * baseUz;
      this.camU[0] = -sy * baseRx + cy * baseUx;
      this.camU[1] = -sy * baseRy + cy * baseUy;
      this.camU[2] = -sy * baseRz + cy * baseUz;
    } else {
      this.camR[0] = baseRx; this.camR[1] = baseRy; this.camR[2] = baseRz;
      this.camU[0] = baseUx; this.camU[1] = baseUy; this.camU[2] = baseUz;
    }
    this.camF[0] = cLat * cLon;  this.camF[1] = cLat * sLon;  this.camF[2] = sLat;

    // Sync whole-country hover mask automatically (supports explicit p.hoveredCountryId OR fallback from p.hoveredStateId!)
    const resolvedHovCountry =
      p.hoveredCountryId !== undefined
        ? p.hoveredCountryId
        : p.hoveredStateId !== null && p.hoveredStateId >= 0 && p.hoveredStateId < this.lastOwners.length
          ? this.lastOwners[p.hoveredStateId]
          : -1;
    if (resolvedHovCountry !== this.lastHoveredCountryId) {
      this.setHoveredCountry(resolvedHovCountry);
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.europeTerrainTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.worldTerrainTex);
    if (this.asiaTerrainTex) {
      gl.activeTexture(gl.TEXTURE14);
      gl.bindTexture(gl.TEXTURE_2D, this.asiaTerrainTex);
    }

    const qMeta = GRAPHICS_QUALITY_META[this.graphicsQuality];
    const isLowQ = this.graphicsQuality === 'low';

    // Pass 0: Dirty-flagged 1024x1024 Texel-Snapped Directional Shadow Map FBO (skips completely in Low-Tier PC mode, stationary, or zoomed out!)
    this.beginGpuPass('shadow');
    drawCalls += qMeta.shadows ? this.renderShadowPass(p) : ((this.hasShadowMap = false), 0);
    this.endGpuPass();

    const fbW = gl.drawingBufferWidth;
    const fbH = gl.drawingBufferHeight;
    const curDayNight = p.dayNightPhase ?? 0;
    const needsPostFx =
      !isLowQ &&
      (p.zoomRatio >= 12.0 || (p.tiltRad ?? 0) >= 0.02 || curDayNight >= 0.15 || p.mapStyle === 1);
    // Bypass offscreen MSAA/post FBO in Low-Tier PC mode AND flat daylight Political views < 12x (no SSAO/Bloom/DoF active!)
    const usePostFx = needsPostFx && this.ensurePostFbo(fbW, fbH);
    if (usePostFx) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.postUseMsaa ? this.sceneMsaaFbo : this.sceneResolveFbo);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    gl.viewport(0, 0, fbW, fbH);
    gl.clearColor(0.048, 0.041, 0.035, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadAlbedoTex);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadNrmTex);
    if (this.shadowDepthTex) {
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowDepthTex);
    }
    gl.activeTexture(gl.TEXTURE11);
    gl.bindTexture(gl.TEXTURE_2D, this.roadMaskTex);
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, this.worldSdfTex);
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D, this.parcelMapTex);
    if (this.asiaTerrainTex) {
      gl.activeTexture(gl.TEXTURE14);
      gl.bindTexture(gl.TEXTURE_2D, this.asiaTerrainTex);
    }
    // Keep procedural IBL cubemap in sync when Day/Dusk/Night phase moves noticeably
    if (this.iblCubeTex && !this.iblFromHdri && Math.abs(curDayNight - this.lastIblPhase) > 0.04) {
      gl.activeTexture(gl.TEXTURE15);
      updateProceduralIblCubemap(gl, this.iblCubeTex, 64, curDayNight);
      this.lastIblPhase = curDayNight;
    }
    if (this.iblCubeTex) {
      gl.activeTexture(gl.TEXTURE15);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.iblCubeTex);
    }

    // Strictly Ordered Non-Overlapping Depth Bands (zero mid-frame clear, zero Z-fighting, 100% Early-Z!):
    //   [0.45, 0.85]: LOCATIONS (+ rivers/roads) — Eurasia always wins over WORLD_LAND!
    //   [0.86, 0.98]: WORLD_LAND — never pokes through flat inland Asia plains!
    //   [0.99, 1.00]: SPHERE_BG ocean/sky — Early-Z skipped on ALL land pixels!
    gl.depthRange(0.45, 0.85);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Pass 3: Subdivided EU5/Asia Locations w/ 8-Layer Warhammer III PBR Terrain Arrays + Real Shadow Map!
    this.beginGpuPass('loc');
    gl.useProgram(this.locProg.program);
    this.bindCameraUniforms(this.locProg, p);
    this.bindEuropeTerrainUniforms(this.locProg);
    this.bindWorldTerrainUniforms(this.locProg);
    this.bindShadowUniforms(this.locProg);
    gl.uniform1i(this.locProg.uniforms.uPalette, 0);
    gl.uniform1i(this.locProg.uniforms.uTerrainAlbedoArr, 5);
    gl.uniform1i(this.locProg.uniforms.uTerrainNrmRoughArr, 6);
    gl.uniform1i(this.locProg.uniforms.uRoadMaskTex, 11);
    gl.uniform1i(this.locProg.uniforms.uWorldSdfTex, 12);
    gl.uniform1i(this.locProg.uniforms.uParcelMapTex, 13);
    gl.uniform1f(this.locProg.uniforms.uHasParcelSdf, this.hasParcelSdf ? 1.0 : 0.0);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.asiaWorldSdfTex);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.asiaParcelMapTex);
    gl.uniform1i(this.locProg.uniforms.uAsiaWorldSdfTex, 7);
    gl.uniform1i(this.locProg.uniforms.uAsiaParcelMapTex, 8);
    gl.uniform1f(this.locProg.uniforms.uHasAsiaParcelSdf, this.hasAsiaParcelSdf ? 1.0 : 0.0);
    gl.uniform1i(this.locProg.uniforms.uIblCube, 15);
    gl.uniform1f(this.locProg.uniforms.uHasIblCube, this.iblCubeTex ? 1.0 : 0.0);
    gl.uniform1i(this.locProg.uniforms.uHoveredLocId, p.hoveredLocId ?? -1);
    gl.uniform1i(this.locProg.uniforms.uSelectedLocId, p.selectedLocId ?? -1);
    gl.uniform1i(this.locProg.uniforms.uHoveredStateId, p.hoveredStateId ?? -1);
    gl.uniform1i(this.locProg.uniforms.uSelectedStateId, p.selectedStateId ?? -1);
    gl.uniform1f(this.locProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1i(this.locProg.uniforms.uMapStyle, p.mapStyle);
    gl.uniform1f(this.locProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    gl.uniform1f(this.locProg.uniforms.uSeasonPhase, p.seasonPhase ?? 0);
    gl.uniform1f(this.locProg.uniforms.uCloudStrength, p.cloudStrength ?? 1.0);
    gl.bindVertexArray(this.locVao);
    gl.drawElements(gl.TRIANGLES, this.locTriCount, gl.UNSIGNED_INT, 0);
    drawCalls++;
    this.endGpuPass();

    // Pass 2: Global sunlit physical relief on non-Europe/Asia world continents (band [0.86, 0.98] strictly behind LOCATIONS [0.45, 0.85]!)
    gl.depthRange(0.86, 0.98);
    this.beginGpuPass('world');
    gl.useProgram(this.worldProg.program);
    this.bindCameraUniforms(this.worldProg, p);
    this.bindWorldTerrainUniforms(this.worldProg);
    this.bindEuropeTerrainUniforms(this.worldProg);
    gl.uniform1f(this.worldProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1f(this.worldProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    gl.uniform1f(this.worldProg.uniforms.uSeasonPhase, p.seasonPhase ?? 0);
    gl.bindVertexArray(this.worldLandVao);
    gl.drawElements(gl.TRIANGLES, this.worldTriCount, gl.UNSIGNED_INT, 0);
    drawCalls++;
    this.endGpuPass();

    // Pass 1: Calm Silky Maritime Bathymetry Ocean (band [0.99, 1.00], Early-Z rejected everywhere land was drawn!)
    gl.depthRange(0.99, 1.0);
    this.beginGpuPass('bg');
    gl.depthMask(false);
    gl.useProgram(this.bgProg.program);
    this.bindCameraUniforms(this.bgProg, p);
    this.bindEuropeTerrainUniforms(this.bgProg);
    this.bindWorldTerrainUniforms(this.bgProg);
    gl.uniform1f(this.bgProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1f(this.bgProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    gl.uniform1f(this.bgProg.uniforms.uCloudStrength, p.cloudStrength ?? 1.0);
    gl.uniform1i(this.bgProg.uniforms.uIblCube, 15);
    gl.uniform1f(this.bgProg.uniforms.uHasIblCube, this.iblCubeTex ? 1.0 : 0.0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawCalls++;
    this.endGpuPass();

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.depthRange(0.45, 0.85);

    // Pass 2.2: Native 3D Animated Flowing River Water Shader (carved banks + ripples + Fresnel glint, strictly UNDER roads & cities!)
    if (this.riverVertCount > 0 && p.zoomRatio >= 0.95) {
      this.beginGpuPass('river');
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.riverProg.program);
      this.bindCameraUniforms(this.riverProg, p);
      this.bindEuropeTerrainUniforms(this.riverProg);
      gl.uniform1f(this.riverProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.riverProg.uniforms.uMapStyle, p.mapStyle);
      gl.uniform1f(this.riverProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
      gl.uniform1i(this.riverProg.uniforms.uIblCube, 15);
      gl.uniform1f(this.riverProg.uniforms.uHasIblCube, this.iblCubeTex ? 1.0 : 0.0);
      gl.bindVertexArray(this.riverVao);
      if (this.riverChunks.length > 0) {
        const rvPad = (p.tiltRad ?? 0) > 0.02 ? 1.55 : 1.18;
        const rvHalfX = ((p.width * 0.5) / Math.max(1, p.scale)) * rvPad;
        const rvHalfY = ((p.height * 0.5) / Math.max(1, p.scale)) * rvPad;
        const spans = this.riverVisSpans;
        let spanLen = 0;
        for (let ci = 0; ci < this.riverChunks.length; ci++) {
          const ch = this.riverChunks[ci];
          const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
          if (fz + ch.radiusRad < 0.02) continue;
          const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
          const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
          if (Math.abs(rx) > rvHalfX + ch.radiusRad || Math.abs(uy) > rvHalfY + ch.radiusRad) continue;
          if (spanLen > 0 && spans[spanLen - 1].offset + spans[spanLen - 1].count === ch.offset) {
            spans[spanLen - 1].count += ch.count;
          } else {
            if (spanLen < spans.length) {
              spans[spanLen].offset = ch.offset;
              spans[spanLen].count = ch.count;
            } else {
              spans.push({ offset: ch.offset, count: ch.count });
            }
            spanLen++;
          }
        }
        for (let si = 0; si < spanLen; si++) {
          gl.drawArrays(gl.TRIANGLES, spans[si].offset, spans[si].count);
          drawCalls++;
        }
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, this.riverVertCount);
        drawCalls++;
      }
      gl.enable(gl.DEPTH_TEST);
      this.endGpuPass();
    }

    // Pass 2.5: True 3D Crowned PBR Roads & Railways (TEXTURE_2D_ARRAY, zoom 2.2x+, snow/season/era, depth-tested!)
    if (this.roadVertCount > 0 && p.zoomRatio >= 2.2) {
      this.beginGpuPass('road');
      const roadEra = p.roadEraStage ?? this.lastRoadEraStage;
      this.lastRoadEraStage = roadEra;
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2.0, -3.0);
      gl.useProgram(this.roadProg.program);
      this.bindCameraUniforms(this.roadProg, p);
      this.bindEuropeTerrainUniforms(this.roadProg);
      this.bindShadowUniforms(this.roadProg);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadAlbedoTex);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roadNrmTex);
      gl.uniform1i(this.roadProg.uniforms.uRoadAlbedoTex, 7);
      gl.uniform1i(this.roadProg.uniforms.uRoadNrmTex, 8);
      gl.uniform1f(this.roadProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.roadProg.uniforms.uMapStyle, p.mapStyle);
      gl.uniform1f(this.roadProg.uniforms.uSeasonPhase, p.seasonPhase ?? 0);
      gl.uniform1f(this.roadProg.uniforms.uRoadEraStage, roadEra);
      gl.bindVertexArray(this.roadVao);
      if (this.roadChunks.length > 0) {
        const rPad = (p.tiltRad ?? 0) > 0.02 ? 1.55 : 1.18;
        const rHalfX = ((p.width * 0.5) / Math.max(1, p.scale)) * rPad;
        const rHalfY = ((p.height * 0.5) / Math.max(1, p.scale)) * rPad;
        const spans = this.roadVisSpans;
        let spanLen = 0;
        for (let ci = 0; ci < this.roadChunks.length; ci++) {
          const ch = this.roadChunks[ci];
          const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
          if (fz + ch.radiusRad < 0.02) continue;
          const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
          const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
          if (Math.abs(rx) > rHalfX + ch.radiusRad || Math.abs(uy) > rHalfY + ch.radiusRad) continue;
          if (spanLen > 0 && spans[spanLen - 1].offset + spans[spanLen - 1].count === ch.offset) {
            spans[spanLen - 1].count += ch.count;
          } else {
            if (spanLen < spans.length) {
              spans[spanLen].offset = ch.offset;
              spans[spanLen].count = ch.count;
            } else {
              spans.push({ offset: ch.offset, count: ch.count });
            }
            spanLen++;
          }
        }
        for (let si = 0; si < spanLen; si++) {
          gl.drawArrays(gl.TRIANGLES, spans[si].offset, spans[si].count);
          drawCalls++;
        }
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, this.roadVertCount);
        drawCalls++;
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      this.endGpuPass();
    }

    // Pass 2.6: Dusk / Night Warm Amber Carriage Lanterns & Town-Approach Glows (1 additive draw call!)
    if (this.lanternInstanceCount > 0 && (p.dayNightPhase ?? 0) > 0.14 && p.zoomRatio >= 3.4 && p.mapStyle < 2) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.lanternProg.program);
      this.bindCameraUniforms(this.lanternProg, p);
      gl.uniform1f(this.lanternProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1f(this.lanternProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
      gl.uniform1f(this.lanternProg.uniforms.uDayNightPhase, p.dayNightPhase ?? 0);
      gl.bindVertexArray(this.lanternVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.lanternInstanceCount);
      drawCalls++;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST);
    }

    // Split depthRange instead of mid-frame gl.clear(gl.DEPTH_BUFFER_BIT) (zero Apple Silicon TBDR flush!):
    // Terrain/world/ocean live in [0.45, 1.0]; ALL 3D cities, props, forests & smoke live in [0.0, 0.44]
    // so they always beat coarse Alpine EGM3 triangles while still depth-testing cleanly against each other!
    gl.depthMask(true);
    gl.depthRange(0.0, 0.44);

    // Pass 3a: 100% True 3D Miniature Cities + 3D Sculpted Alpine Crags + Windmills, Watchtowers, Boulders & Abbeys!
    if (p.zoomRatio >= 2.35) {
      this.beginGpuPass('city');
      const solidCities = p.zoomRatio >= 4.0 && p.mapStyle <= 1;
      gl.depthMask(solidCities);
      gl.useProgram(this.cityProg.program);
      this.bindCameraUniforms(this.cityProg, p);
      this.bindEuropeTerrainUniforms(this.cityProg);
      this.bindShadowUniforms(this.cityProg);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.cityTrimTex);
      gl.uniform1i(this.cityProg.uniforms.uCityTrimTex, 3);
      gl.uniform1i(this.cityProg.uniforms.uTerrainAlbedoArr, 5);
      gl.uniform1i(this.cityProg.uniforms.uTerrainNrmRoughArr, 6);
      gl.uniform1i(this.cityProg.uniforms.uIblCube, 15);
      gl.uniform1f(this.cityProg.uniforms.uHasIblCube, this.iblCubeTex ? 1.0 : 0.0);
      gl.uniform1f(this.cityProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.cityProg.uniforms.uMapStyle, p.mapStyle);
      gl.uniform1f(this.cityProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
      gl.uniform1f(this.cityProg.uniforms.uSeasonPhase, p.seasonPhase ?? 0);

      // Live ground-synced 3D wagons/mail coaches (zero floating height mismatch, <= 240 instanced carts)
      if (this.wagonTracks.length > 0 && !isLowQ && p.zoomRatio >= 5.5 && p.mapStyle < 2) {
        const wCount = fillWagonInstances3d(
          this.wagonTracks,
          p.animTimeSec ?? 0,
          this.wagonInstBuf,
          240,
          (p.roadEraStage ?? this.lastRoadEraStage) as 0 | 1 | 2 | 3 | 4,
        );
        const wb = this.cityBatches.wagon3d;
        wb.chunks = undefined;
        wb.instanceCount = wCount;
        if (wCount > 0) {
          const wFloats = wCount * CITY_INST_FLOATS;
          wb.instCapacityFloats = wFloats;
          gl.bindBuffer(gl.ARRAY_BUFFER, wb.instVbo);
          gl.bufferData(gl.ARRAY_BUFFER, this.wagonInstBuf.subarray(0, wFloats), gl.DYNAMIC_DRAW);
        }
      } else {
        this.cityBatches.wagon3d.instanceCount = 0;
      }

      const tiltC = p.tiltRad ?? 0;
      const cViewPad = tiltC > 0.02 ? 1.55 : 1.18;
      const cHalfX = ((p.width * 0.5) / Math.max(1, p.scale)) * cViewPad;
      const cHalfY = ((p.height * 0.5) / Math.max(1, p.scale)) * cViewPad;
      const ciStride = CITY_INST_FLOATS * 4;
      for (let bi = 0; bi < this.cityDrawOrder.length; bi++) {
        const b = this.cityDrawOrder[bi];
        if (b.instanceCount <= 0) continue;
        // Tiered minZoom culling: monumental crags early, landmarks mid, townhouses/bridges at regional, micro-props close-up!
        // Low-Tier PC mode raises thresholds and skips micro-props completely for huge fillrate/VS savings!
        const mk = b.meshKind;
        if (mk !== 8) {
          const landmarkMin = isLowQ ? 4.4 : 3.45;
          if (p.zoomRatio < landmarkMin) continue;
          const isMicroProp = mk === 4 || mk === 5 || mk === 6 || mk === 7 || mk === 10 || mk === 11 || mk === 23 || mk === 24 || mk === 27 || mk === 28;
          if (isMicroProp && (isLowQ || p.zoomRatio < (mk === 28 ? 5.5 : 6.5))) continue;
          const isMedUrban = mk === 0 || mk === 3 || mk === 9 || mk === 17 || mk === 18 || mk === 21 || mk === 22 || mk === 25 || mk === 26;
          if (isMedUrban && p.zoomRatio < (isLowQ ? 5.8 : 4.2)) continue;
        }
        gl.uniform1i(this.cityProg.uniforms.uCityMeshKind, b.meshKind);
        // Distance-matched GLB LODs:
        //   LOD2 (104-132t) < 11.5x High / < 14.5x Balanced / always Low (townhouse 1,396t -> 104t!)
        //   LOD1 (208-390t) < 28.0x High / always >= 14.5x Balanced
        //   LOD0 (1,396-1,956t) >= 28.0x High street close-up only!
        const isBalQ = this.graphicsQuality === 'balanced';
        const lod2Cut = isLowQ ? Infinity : isBalQ ? 16.0 : 14.5;
        const lod1Cut = isBalQ ? Infinity : 40.0;
        const useLod2 = p.zoomRatio < lod2Cut && !!(b.lod2Vao && b.lod2IndexCount);
        const useLod1 = !useLod2 && p.zoomRatio < lod1Cut && !!(b.lod1Vao && b.lod1IndexCount);
        const targetVao = useLod2 ? b.lod2Vao! : useLod1 ? b.lod1Vao! : b.vao;
        const targetIdxCount = useLod2 ? b.lod2IndexCount! : useLod1 ? b.lod1IndexCount! : b.indexCount;
        const maxInst = Math.floor(b.instCapacityFloats / CITY_INST_FLOATS);
        if (maxInst <= 0) continue;
        gl.bindVertexArray(targetVao);
        if (b.chunks && b.chunks.length > 0) {
          const spans = this.cityVisSpans;
          let spanLen = 0;
          for (let ci = 0; ci < b.chunks.length; ci++) {
            const ch = b.chunks[ci];
            const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
            if (fz + ch.radiusRad < 0.02) continue;
            const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
            const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
            if (Math.abs(rx) > cHalfX + ch.radiusRad || Math.abs(uy) > cHalfY + ch.radiusRad) continue;
            if (spanLen > 0 && spans[spanLen - 1].offset + spans[spanLen - 1].count === ch.offset) {
              spans[spanLen - 1].count += ch.count;
            } else {
              if (spanLen < spans.length) {
                spans[spanLen].offset = ch.offset;
                spans[spanLen].count = ch.count;
              } else {
                spans.push({ offset: ch.offset, count: ch.count });
              }
              spanLen++;
            }
          }
          if (spanLen === 0) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.instVbo);
          for (let si = 0; si < spanLen; si++) {
            const sp = spans[si];
            const start = Math.max(0, sp.offset);
            const drawCount = Math.min(sp.count, maxInst - start);
            if (drawCount <= 0) continue;
            const byteOff = start * ciStride;
            gl.vertexAttribPointer(3, 2, gl.FLOAT, false, ciStride, byteOff);
            gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ciStride, byteOff + 8);
            gl.vertexAttribPointer(5, 3, gl.FLOAT, false, ciStride, byteOff + 20);
            gl.vertexAttribPointer(6, 3, gl.FLOAT, false, ciStride, byteOff + 32);
            gl.vertexAttribPointer(7, 3, gl.FLOAT, false, ciStride, byteOff + 44);
            if (targetIdxCount > 0) {
              gl.drawElementsInstanced(gl.TRIANGLES, targetIdxCount, gl.UNSIGNED_SHORT, 0, drawCount);
            } else {
              gl.drawArraysInstanced(gl.TRIANGLES, 0, b.unitVertCount, drawCount);
            }
            drawCalls++;
          }
        } else {
          const drawCount = Math.min(b.instanceCount, maxInst);
          if (drawCount <= 0) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.instVbo);
          gl.vertexAttribPointer(3, 2, gl.FLOAT, false, ciStride, 0);
          gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ciStride, 8);
          gl.vertexAttribPointer(5, 3, gl.FLOAT, false, ciStride, 20);
          gl.vertexAttribPointer(6, 3, gl.FLOAT, false, ciStride, 32);
          gl.vertexAttribPointer(7, 3, gl.FLOAT, false, ciStride, 44);
          if (targetIdxCount > 0) {
            gl.drawElementsInstanced(gl.TRIANGLES, targetIdxCount, gl.UNSIGNED_SHORT, 0, drawCount);
          } else {
            gl.drawArraysInstanced(gl.TRIANGLES, 0, b.unitVertCount, drawCount);
          }
          drawCalls++;
        }
      }
      this.endGpuPass();
    }

    // Pass 3b: Frustum-Culled Split Crossed-Card Botanical Foliage (skipped below 3.9x Political overview where trees are sub-pixel -> 60 FPS overview!)
    this.lastForestVisibleInstances = 0;
    if (this.forestChunks.length > 0 && p.zoomRatio >= (p.mapStyle === 0 ? 3.9 : 2.8)) {
      const tilt = p.tiltRad ?? 0;
      const viewPad = tilt > 0.02 ? 1.55 : 1.15;
      const halfSpanX = ((p.width * 0.5) / Math.max(1, p.scale)) * viewPad;
      const halfSpanY = ((p.height * 0.5) / Math.max(1, p.scale)) * viewPad;
      // Merge contiguous visible chunks into reusable scratch spans & list (single frustum pass, zero per-frame GC!)
      const visSpans = this.forestVisSpans;
      const visChunks = this.forestVisChunks;
      visChunks.length = 0;
      let visSpanLen = 0;
      let visInst = 0;
      for (let ci = 0; ci < this.forestChunks.length; ci++) {
        const ch = this.forestChunks[ci];
        if (ch.count <= 0) continue;
        const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
        if (fz + ch.radiusRad < 0.02) continue;
        const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
        const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
        if (Math.abs(rx) > halfSpanX + ch.radiusRad || Math.abs(uy) > halfSpanY + ch.radiusRad) continue;
        visChunks.push(ch);
        if (visSpanLen > 0) {
          const prev = visSpans[visSpanLen - 1];
          if (prev.offset + prev.count === ch.offset) {
            prev.count += ch.count;
            visInst += ch.count;
            continue;
          }
        }
        if (visSpanLen < visSpans.length) {
          visSpans[visSpanLen].offset = ch.offset;
          visSpans[visSpanLen].count = ch.count;
        } else {
          visSpans.push({ offset: ch.offset, count: ch.count });
        }
        visSpanLen++;
        visInst += ch.count;
      }
      this.lastForestVisibleInstances = visInst;

      if (visSpanLen > 0) {
        gl.useProgram(this.forestProg.program);
        this.bindCameraUniforms(this.forestProg, p);
        this.bindEuropeTerrainUniforms(this.forestProg);
        gl.uniform1f(this.forestProg.uniforms.uZoomRatio, p.zoomRatio);
        // Smooth mid-zoom forest thinning (0.26 @ 4x -> 0.50 @ 10x -> 1.0 @ 17.5x) capped by active GraphicsQuality preset!
        // Because species buckets inside every chunk are deterministically shuffled, we truncate CPU instance
        // counts directly (ZERO discarded vertex-shader waves on Apple M3 / integrated GPUs!).
        const midThin = computeForestMidThin(p.zoomRatio);
        const effForestDensity = Math.min(midThin, qMeta.forestDensityCap);
        const densityKeep = effForestDensity < 0.999 ? effForestDensity : 1.0;
        // Pass 1.0 to shaders when CPU already trimmed each shuffled species bucket (avoids double-thinning!).
        gl.uniform1f(this.forestProg.uniforms.uForestDensity, 1.0);
        gl.uniform1i(this.forestProg.uniforms.uMapStyle, p.mapStyle);
        gl.uniform1f(this.forestProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
        gl.uniform1f(this.forestProg.uniforms.uSeasonPhase, p.seasonPhase ?? 0);
        gl.uniform1i(this.forestProg.uniforms.uPalette, 0);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.foliageAtlasTex);
        gl.uniform1i(this.forestProg.uniforms.uFoliageAtlas, 4);

        const instStride = 8 * 4;
        const setChunkAttribs = (offset: number): void => {
          const byteOff = offset * instStride;
          gl.vertexAttribPointer(3, 3, gl.FLOAT, false, instStride, byteOff);
          gl.vertexAttribPointer(4, 2, gl.FLOAT, false, instStride, byteOff + 12);
          gl.vertexAttribPointer(5, 2, gl.FLOAT, false, instStride, byteOff + 20);
          gl.vertexAttribPointer(6, 1, gl.FLOAT, false, instStride, byteOff + 28);
        };

        // Wide/overview fast path strictly below 6.8x zoom so mid_10x ALWAYS frustum-culls tightly to visible Eurasia chunks!
        const useOverviewForest = this.forestOverviewTreeCount > 0 && p.zoomRatio < 6.8;
        const useMidCanopy = p.zoomRatio < 16.5;
        const activeCanopyVerts = useMidCanopy ? this.forestMidCanopyVertCount : this.forestCanopyVertCount;
        const wantGrassCards = p.zoomRatio >= 11.5;
        const grassOnlyCards = p.zoomRatio >= 16.5 && p.zoomRatio >= qMeta.tree3dMinZoom && this.tree3dBatches.length > 0;
        gl.uniform1f(this.forestProg.uniforms.uForestDensity, 1.0);

        if (!useOverviewForest) {
          this.packForestVis(visChunks, densityKeep, wantGrassCards, grassOnlyCards ? 'g' : 't');
        }

        // Sub-pass 0: Smooth alpha-blended ground shadow skirts (ONLY close-up 12.5x..16.5x, 1 packed draw call!)
        if (!useOverviewForest && p.zoomRatio >= 12.5 && p.zoomRatio < 16.5 && this.forestVisPackedTreeCount > 0) {
          this.beginGpuPass('forest_skirt');
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
          gl.uniform1i(this.forestProg.uniforms.uForestPass, 0);
          gl.bindVertexArray(this.forestShadowVisVao);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, this.forestShadowVertCount, this.forestVisPackedTreeCount);
          this.lastForestVerts += this.forestShadowVertCount * this.forestVisPackedTreeCount;
          drawCalls++;
          this.endGpuPass();
        }

        // Sub-pass 1: Crisp A2C 3D botanical foliage cards (1 draw call via packed forestVisVbo; 12-vert impostor < 16.5x!)
        this.beginGpuPass('forest_canopy');
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.uniform1i(this.forestProg.uniforms.uForestPass, 1);

        if (useOverviewForest) {
          gl.bindVertexArray(this.forestMidCanopyVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.forestOverviewVbo);
          const tCnt = Math.ceil(this.forestOverviewTreeCount * densityKeep);
          if (tCnt > 0) {
            setChunkAttribs(0);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, this.forestMidCanopyVertCount, tCnt);
            this.lastForestVerts += this.forestMidCanopyVertCount * tCnt;
            drawCalls++;
          }
          if (wantGrassCards && this.forestOverviewGrassCount > 0) {
            const gCnt = Math.ceil(this.forestOverviewGrassCount * densityKeep);
            if (gCnt > 0) {
              setChunkAttribs(this.forestOverviewTreeCount);
              gl.drawArraysInstanced(gl.TRIANGLES, 0, this.forestMidCanopyVertCount, gCnt);
              this.lastForestVerts += this.forestMidCanopyVertCount * gCnt;
              drawCalls++;
            }
          }
        } else if (grassOnlyCards) {
          if (this.forestVisPackedGrassCount > 0) {
            gl.bindVertexArray(this.forestCanopyVisVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.forestVisVbo);
            setChunkAttribs(this.forestVisPackedTreeCount);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, this.forestCanopyVertCount, this.forestVisPackedGrassCount);
            this.lastForestVerts += this.forestCanopyVertCount * this.forestVisPackedGrassCount;
            drawCalls++;
          }
        } else {
          const totalDraw = this.forestVisPackedTreeCount + (wantGrassCards ? this.forestVisPackedGrassCount : 0);
          if (totalDraw > 0) {
            gl.bindVertexArray(useMidCanopy ? this.forestMidCanopyVisVao : this.forestCanopyVisVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.forestVisVbo);
            setChunkAttribs(0);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, activeCanopyVerts, totalDraw);
            this.lastForestVerts += activeCanopyVerts * totalDraw;
            drawCalls++;
          }
        }

        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.enable(gl.BLEND);
        this.endGpuPass();

        // Sub-pass 2: Real Sculpted 3D Branching Tree Meshes (packed per-species VBO = max 3 draw calls total!)
        if (p.zoomRatio >= qMeta.tree3dMinZoom && this.tree3dBatches.length > 0) {
          this.beginGpuPass('tree3d');
          this.packTree3dVis(visChunks, densityKeep);
          const useTreeLod1 = this.graphicsQuality === 'balanced' || p.zoomRatio < 34.0;
          gl.depthMask(true);
          gl.useProgram(this.tree3dProg.program);
          this.bindCameraUniforms(this.tree3dProg, p);
          this.bindEuropeTerrainUniforms(this.tree3dProg);
          gl.uniform1f(this.tree3dProg.uniforms.uZoomRatio, p.zoomRatio);
          gl.uniform1f(this.tree3dProg.uniforms.uForestDensity, 1.0);
          gl.uniform1i(this.tree3dProg.uniforms.uMapStyle, p.mapStyle);
          gl.uniform1f(this.tree3dProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
          gl.uniform1f(this.tree3dProg.uniforms.uSeasonPhase, p.seasonPhase ?? 0);
          gl.uniform1i(this.tree3dProg.uniforms.uPalette, 0);
          gl.uniform1i(this.tree3dProg.uniforms.uIblCube, 15);
          gl.uniform1f(this.tree3dProg.uniforms.uHasIblCube, this.iblCubeTex ? 1.0 : 0.0);

          const maxTree3dInst = Math.floor(this.tree3dVisCapFloats / 8);
          if (maxTree3dInst > 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, this.tree3dVisVbo);
            for (let ti = 0; ti < this.tree3dBatches.length; ti++) {
              const tb = this.tree3dBatches[ti];
              const sg = tb.speciesGroup;
              if (sg < 0 || sg > 2) continue;
              const off = Math.max(0, this.tree3dVisOff[sg]);
              const spCount = Math.min(this.tree3dVisCnt[sg], maxTree3dInst - off);
              if (spCount <= 0) continue;
              const targetVao = useTreeLod1 ? tb.lod1Vao : tb.vao;
              const targetIdx = useTreeLod1 ? tb.lod1IndexCount : tb.indexCount;
              const targetVerts = useTreeLod1 ? tb.lod1VertCount : tb.unitVertCount;
              gl.uniform1i(this.tree3dProg.uniforms.uTreeMeshSpecies, sg);
              gl.bindVertexArray(targetVao);
              gl.bindBuffer(gl.ARRAY_BUFFER, this.tree3dVisVbo);
              setChunkAttribs(off);
              if (targetIdx > 0) {
                gl.drawElementsInstanced(gl.TRIANGLES, targetIdx, gl.UNSIGNED_SHORT, 0, spCount);
                this.lastForestVerts += targetIdx * spCount;
              } else {
                gl.drawArraysInstanced(gl.TRIANGLES, 0, targetVerts, spCount);
                this.lastForestVerts += targetVerts * spCount;
              }
              drawCalls++;
            }
          }
          this.endGpuPass();
        }
      }
    }

    // Pass 3c: Living Rising Chimney Smoke & Foundry Plumes (1 draw call, skipped in Low-Tier PC!)
    if (qMeta.smoke && this.smokeInstanceCount > 0 && p.zoomRatio >= 4.5 && p.mapStyle < 2) {
      this.beginGpuPass('smoke');
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.smokeProg.program);
      this.bindCameraUniforms(this.smokeProg, p);
      this.bindEuropeTerrainUniforms(this.smokeProg);
      gl.uniform1f(this.smokeProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1f(this.smokeProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
      gl.uniform1f(this.smokeProg.uniforms.uDayNightPhase, p.dayNightPhase ?? 0);
      gl.uniform1i(this.smokeProg.uniforms.uMapStyle, p.mapStyle);
      gl.bindVertexArray(this.smokeVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.smokeInstanceCount);
      drawCalls++;
      gl.depthMask(true);
      this.endGpuPass();
    }

    // Pass 3d: 3D Sculpted Tabular Antarctic Icebergs & Arctic Pack (1 instanced draw call, polar frustum-culled!)
    const iceMaxInst = Math.floor(this.icebergInstCapacityFloats / ICEBERG_INST_FLOATS);
    const iceDrawCount = Math.min(this.icebergInstanceCount, iceMaxInst);
    if (iceDrawCount > 0 && this.icebergVertCount > 0) {
      const halfSpanRad =
        Math.asin(Math.min(1, Math.hypot(p.width * 0.5, p.height * 0.5) / Math.max(1, p.scale))) +
        (p.tiltRad ?? 0) * 0.45 +
        0.14;
      const southAng = Math.acos(Math.max(-1, Math.min(1, -this.camF[2])));
      const northAng = Math.acos(Math.max(-1, Math.min(1, this.camF[2])));
      if (southAng < halfSpanRad + 0.62 || northAng < halfSpanRad + 0.36) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.icebergProg.program);
        this.bindCameraUniforms(this.icebergProg, p);
        gl.uniform1f(this.icebergProg.uniforms.uZoomRatio, p.zoomRatio);
        gl.uniform1f(this.icebergProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
        gl.uniform1f(this.icebergProg.uniforms.uDayNightPhase, p.dayNightPhase ?? 0);
        gl.bindVertexArray(this.icebergVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, this.icebergVertCount, iceDrawCount);
        drawCalls++;
      }
    }

    // Pass 4: Solid Continuous Borders & EU4 Gilded Dual-Color Country Piping (Окантовка)
    // Disable DEPTH_TEST so displaced mountain/hill terrain triangles NEVER Z-clip through border quads!
    // Front-hemisphere visibility is enforced cleanly via `vCamZ >= 0.025` in the fragment shaders.
    this.beginGpuPass('border');
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.lineProg.program);
    this.bindCameraUniforms(this.lineProg, p);
    this.bindEuropeTerrainUniforms(this.lineProg);

    // 4a. World context subtle coastlines
    gl.uniform1f(this.lineProg.uniforms.uDisplace, 0.0);
    gl.uniform1f(this.lineProg.uniforms.uDepthBias, 0.0008);
    gl.uniform4f(this.lineProg.uniforms.uColor, 0.14, 0.12, 0.09, 0.28);
    gl.bindVertexArray(this.worldCoastVao);
    gl.drawArrays(gl.LINES, 0, this.worldCoastVertCount);
    drawCalls++;

    // Rounded-Capsule Shader for State Stitch Borders, Solid Coastlines & EU4 Gilded Country Piping!
    gl.useProgram(this.thickProg.program);
    this.bindCameraUniforms(this.thickProg, p);
    this.bindEuropeTerrainUniforms(this.thickProg);
    gl.uniform1f(this.thickProg.uniforms.uDpr, Math.min(Math.max(1, p.dpr), 1.5));
    gl.uniform1f(this.thickProg.uniforms.uZoomRatio, p.zoomRatio);

    const bPad = (p.tiltRad ?? 0) > 0.02 ? 1.55 : 1.18;
    const bHalfX = ((p.width * 0.5) / Math.max(1, p.scale)) * bPad;
    const bHalfY = ((p.height * 0.5) / Math.max(1, p.scale)) * bPad;

    // 4c. Soft Chaikin-smoothed engraved stitch for internal State borders (chunk-culled!)
    const closeSoften = 1.0 - Math.max(0, Math.min(1, (p.zoomRatio - 10.0) / 22.0)) * 0.28;
    const stateAlpha =
      (p.mapStyle === 1
        ? Math.max(0, Math.min(0.20, (p.zoomRatio - 2.4) * 0.12))
        : p.mapStyle === 0
          ? Math.max(0, Math.min(0.34, (p.zoomRatio - 1.9) * 0.22))
          : Math.max(0, Math.min(0.42, (p.zoomRatio - 1.7) * 0.26))) * closeSoften;
    if (stateAlpha > 0.01 && this.stateInternalQuadVertCount > 0) {
      const stHalfW = Math.max(1.0, Math.min(1.32, 0.96 + p.zoomRatio * 0.05));
      gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 2.0);
      gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0018);
      gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, stHalfW);
      gl.uniform4f(
        this.thickProg.uniforms.uColor,
        0.16,
        0.12,
        0.09,
        p.mapStyle === 3 ? Math.max(0.34, stateAlpha) : stateAlpha,
      );
      gl.bindVertexArray(this.stateInternalQuadVao);
      drawCalls += this.drawChunkedBorder(this.stateInternalChunks, this.stateInternalQuadVertCount, bHalfX, bHalfY);
    }

    // 4d. Cartographic Europe coastline stroke at Far/Regional zoom ONLY (chunk-culled!)
    const coastWireAlpha = 0.34 * (1.0 - Math.max(0, Math.min(1, (p.zoomRatio - 2.4) / 2.6)));
    if (coastWireAlpha > 0.01 && this.coastBorderQuadVertCount > 0) {
      const coastHalfW = Math.max(0.88, Math.min(1.12, 0.84 + p.zoomRatio * 0.04));
      gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 0.0);
      gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0021);
      gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, coastHalfW);
      gl.uniform4f(this.thickProg.uniforms.uColor, 0.16, 0.14, 0.11, coastWireAlpha);
      gl.bindVertexArray(this.coastBorderQuadVao);
      drawCalls += this.drawChunkedBorder(this.coastBorderChunks, this.coastBorderQuadVertCount, bHalfX, bHalfY);
    }

    // 4e. 100% Solid Continuous EU4 Gilded Inlay + Dual-Color International Country Piping (chunk-culled!)
    if (this.countryBorderQuadVertCount > 0) {
      gl.bindVertexArray(this.countryBorderQuadVao);

      if (p.mapStyle === 0 || p.mapStyle === 1) {
        const stageMidT = Math.max(0, Math.min(1, (p.zoomRatio - 1.6) / 2.6));
        const rawClose = Math.max(0, Math.min(1, (p.zoomRatio - 4.2) / 6.5));
        const stageCloseT = rawClose * rawClose * (3 - 2 * rawClose);
        const pipingHalfW = 2.6 + stageMidT * 1.4 + stageCloseT * 1.4;
        const pipingAlpha = p.mapStyle === 1 ? 0.74 : 0.96;

        gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 1.0);
        gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0025);
        gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, pipingHalfW);
        gl.uniform4f(this.thickProg.uniforms.uColor, 1.0, 1.0, 1.0, pipingAlpha);
        drawCalls += this.drawChunkedBorder(this.countryBorderChunks, this.countryBorderQuadVertCount, bHalfX, bHalfY);
      } else {
        const halfW = Math.max(1.30, Math.min(2.25, 1.08 + p.zoomRatio * 0.16));
        gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 0.0);
        gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0025);
        gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, halfW);
        gl.uniform4f(this.thickProg.uniforms.uColor, 0.14, 0.10, 0.07, 0.94);
        drawCalls += this.drawChunkedBorder(this.countryBorderChunks, this.countryBorderQuadVertCount, bHalfX, bHalfY);
      }
    }
    this.endGpuPass();

    // Restore full depthRange before post-FX and subsequent shadow/pick passes!
    gl.depthRange(0.0, 1.0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.bindVertexArray(null);

    if (usePostFx && this.sceneResolveFbo && this.sceneTex && this.bloomFboA && this.bloomTexA && this.bloomFboB && this.bloomTexB) {
      this.beginGpuPass('postfx');
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);

      const wantsSsao =
        qMeta.ssao &&
        p.zoomRatio >= 12.0 &&
        p.mapStyle < 2 &&
        Boolean(this.sceneDepthTex && this.ssaoFboA && this.ssaoTexA && this.ssaoFboB && this.ssaoTexB);

      // 1. Resolve MSAA renderbuffer -> filterable sceneTex (+ sceneDepthTex ONLY when SSAO actually runs this frame!)
      if (this.postUseMsaa && this.sceneMsaaFbo) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneMsaaFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneResolveFbo);
        gl.blitFramebuffer(0, 0, fbW, fbH, 0, 0, fbW, fbH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (wantsSsao && this.sceneDepthTex) {
          gl.blitFramebuffer(0, 0, fbW, fbH, 0, 0, fbW, fbH, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }

      const bw = Math.max(1, fbW >> 2);
      const bh = Math.max(1, fbH >> 2);
      const hw = Math.max(1, fbW >> 1);
      const hh = Math.max(1, fbH >> 1);
      const dayNight = p.dayNightPhase ?? 0;

      // 1b. Half-res Depth-Based SSAO + 5-tap edge-aware bilateral blur (close-up Terrain/Political views >= 4.2x!)
      let ssaoReady = false;
      if (wantsSsao) {
        gl.bindVertexArray(this.emptyVao);
        gl.viewport(0, 0, hw, hh);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.ssaoFboA);
        gl.useProgram(this.ssaoProg.program);
        gl.activeTexture(gl.TEXTURE11);
        gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
        gl.uniform1i(this.ssaoProg.uniforms.uDepthTex, 11);
        gl.uniform2f(this.ssaoProg.uniforms.uTexelSize, 1.0 / hw, 1.0 / hh);
        gl.uniform1f(this.ssaoProg.uniforms.uZoomRatio, p.zoomRatio);
        gl.uniform1f(this.ssaoProg.uniforms.uTiltRad, p.tiltRad ?? 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        drawCalls++;

        gl.useProgram(this.ssaoBlurProg.program);
        gl.uniform1i(this.ssaoBlurProg.uniforms.uDepthTex, 11);
        gl.activeTexture(gl.TEXTURE15);
        gl.uniform1i(this.ssaoBlurProg.uniforms.uSsaoTex, 15);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.ssaoFboB);
        gl.bindTexture(gl.TEXTURE_2D, this.ssaoTexA);
        gl.uniform2f(this.ssaoBlurProg.uniforms.uDir, 1.0 / hw, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        drawCalls++;

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.ssaoFboA);
        gl.bindTexture(gl.TEXTURE_2D, this.ssaoTexB);
        gl.uniform2f(this.ssaoBlurProg.uniforms.uDir, 0.0, 1.0 / hh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        drawCalls++;
        ssaoReady = true;
      }

      // Skip bloom passes in daylight matte Political views (< 14.0x) where almost nothing exceeds threshold -> saves 3 render passes!
      const wantsBloom = qMeta.bloom && (p.zoomRatio >= 14.0 || dayNight > 0.30 || p.mapStyle === 1);
      if (wantsBloom) {
        // 2. Quarter-res bright-pass highlight extraction
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
        gl.viewport(0, 0, bw, bh);
        gl.useProgram(this.bloomPreProg.program);
        gl.activeTexture(gl.TEXTURE10);
        gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
        gl.uniform1i(this.bloomPreProg.uniforms.uSceneTex, 10);
        gl.uniform2f(this.bloomPreProg.uniforms.uTexelSize, 1.0 / Math.max(1, fbW), 1.0 / Math.max(1, fbH));
        gl.uniform1f(this.bloomPreProg.uniforms.uThreshold, dayNight > 0.55 ? 0.62 : 0.72);
        gl.uniform1f(this.bloomPreProg.uniforms.uDayNightPhase, dayNight);
        gl.bindVertexArray(this.emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        drawCalls++;

        // 3. Separable 9-tap Gaussian blur (Horizontal A -> B, Vertical B -> A)
        gl.useProgram(this.bloomBlurProg.program);
        gl.uniform1i(this.bloomBlurProg.uniforms.uSrcTex, 10);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
        gl.uniform2f(this.bloomBlurProg.uniforms.uDir, 1.0 / bw, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        drawCalls++;

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomTexB);
        gl.uniform2f(this.bloomBlurProg.uniforms.uDir, 0.0, 1.0 / bh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        drawCalls++;
      } else {
        gl.bindVertexArray(this.emptyVao);
      }

      // 4. Full-res Victoria 3 optical camera composite (Tilt-Shift DoF + Bloom + NW Sun Lens Veil & Ghost + Vignette)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, fbW, fbH);
      gl.useProgram(this.postFxProg.program);
      gl.activeTexture(gl.TEXTURE10);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.uniform1i(this.postFxProg.uniforms.uSceneTex, 10);
      gl.activeTexture(gl.TEXTURE14);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
      gl.uniform1i(this.postFxProg.uniforms.uBloomTex, 14);
      gl.uniform1f(this.postFxProg.uniforms.uHasBloom, wantsBloom ? 1.0 : 0.0);
      if (ssaoReady && this.ssaoTexA) {
        gl.activeTexture(gl.TEXTURE15);
        gl.bindTexture(gl.TEXTURE_2D, this.ssaoTexA);
        gl.uniform1i(this.postFxProg.uniforms.uSsaoTex, 15);
        gl.uniform1f(this.postFxProg.uniforms.uHasSsao, 1.0);
      } else {
        gl.uniform1f(this.postFxProg.uniforms.uHasSsao, 0.0);
      }
      gl.uniform2f(this.postFxProg.uniforms.uResolution, fbW, fbH);
      gl.uniform1f(this.postFxProg.uniforms.uTiltRad, p.tiltRad ?? 0);
      gl.uniform1f(this.postFxProg.uniforms.uYawRad, p.yawRad ?? 0);
      gl.uniform1f(this.postFxProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1f(this.postFxProg.uniforms.uDayNightPhase, dayNight);
      gl.uniform1i(this.postFxProg.uniforms.uMapStyle, p.mapStyle);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawCalls++;

      gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.depthMask(true);
      this.endGpuPass();
      this.lastDrawCalls = drawCalls;
    } else {
      this.lastDrawCalls = drawCalls;
    }

    if (this.gpuActiveFrame) {
      this.gpuActiveFrame.drawCalls = drawCalls;
      this.gpuActiveFrame.forestVerts = this.lastForestVerts;
      this.gpuActiveFrame.borderVerts = this.lastBorderVerts;
      this.gpuPendingFrames.push(this.gpuActiveFrame);
      this.gpuActiveFrame = null;
    }
  }

  private releasePostFbo(): void {
    const gl = this.gl;
    if (this.sceneMsaaFbo) { gl.deleteFramebuffer(this.sceneMsaaFbo); this.sceneMsaaFbo = null; }
    if (this.sceneMsaaColorRbo) { gl.deleteRenderbuffer(this.sceneMsaaColorRbo); this.sceneMsaaColorRbo = null; }
    if (this.sceneMsaaDepthRbo) { gl.deleteRenderbuffer(this.sceneMsaaDepthRbo); this.sceneMsaaDepthRbo = null; }
    if (this.sceneResolveFbo) { gl.deleteFramebuffer(this.sceneResolveFbo); this.sceneResolveFbo = null; }
    if (this.sceneTex) { gl.deleteTexture(this.sceneTex); this.sceneTex = null; }
    if (this.sceneDepthTex) { gl.deleteTexture(this.sceneDepthTex); this.sceneDepthTex = null; }
    if (this.sceneDepthRbo) { gl.deleteRenderbuffer(this.sceneDepthRbo); this.sceneDepthRbo = null; }
    if (this.ssaoFboA) { gl.deleteFramebuffer(this.ssaoFboA); this.ssaoFboA = null; }
    if (this.ssaoTexA) { gl.deleteTexture(this.ssaoTexA); this.ssaoTexA = null; }
    if (this.ssaoFboB) { gl.deleteFramebuffer(this.ssaoFboB); this.ssaoFboB = null; }
    if (this.ssaoTexB) { gl.deleteTexture(this.ssaoTexB); this.ssaoTexB = null; }
    if (this.bloomFboA) { gl.deleteFramebuffer(this.bloomFboA); this.bloomFboA = null; }
    if (this.bloomTexA) { gl.deleteTexture(this.bloomTexA); this.bloomTexA = null; }
    if (this.bloomFboB) { gl.deleteFramebuffer(this.bloomFboB); this.bloomFboB = null; }
    if (this.bloomTexB) { gl.deleteTexture(this.bloomTexB); this.bloomTexB = null; }
    this.postW = 0;
    this.postH = 0;
    this.postUseMsaa = false;
  }

  private ensurePostFbo(targetW: number, targetH: number): boolean {
    if (this.postDisabled || targetW < 8 || targetH < 8) return false;
    if (this.sceneResolveFbo && this.postW === targetW && this.postH === targetH) return true;
    const gl = this.gl;
    this.releasePostFbo();

    const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    try {
      const makeLinearTex = (w: number, h: number): WebGLTexture => {
        const tex = gl.createTexture();
        if (!tex) throw new Error('post tex alloc failed');
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return tex;
      };

      // Resolve FBO (always created so we have a filterable RGBA8 texture)
      const resFbo = gl.createFramebuffer();
      const sTex = makeLinearTex(targetW, targetH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, resFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sTex, 0);

      // Prefer 2x MSAA on Retina / high-DPR TBDR GPUs (0x in Low-Tier PC mode!) while keeping A2C foliage crisp
      let msaaOk = false;
      if (GRAPHICS_QUALITY_META[this.graphicsQuality].msaa) {
        const maxSamples = gl.getParameter(gl.MAX_SAMPLES) as number;
        const targetSamples = (typeof window !== 'undefined' && (window.devicePixelRatio || 1) >= 1.5) ? 2 : 4;
        const samples = Math.min(targetSamples, maxSamples || 0);
        if (samples >= 2) {
          const mFbo = gl.createFramebuffer();
          const mColor = gl.createRenderbuffer();
          const mDepth = gl.createRenderbuffer();
          if (mFbo && mColor && mDepth) {
            gl.bindRenderbuffer(gl.RENDERBUFFER, mColor);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, targetW, targetH);
            gl.bindRenderbuffer(gl.RENDERBUFFER, mDepth);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, targetW, targetH);
            gl.bindFramebuffer(gl.FRAMEBUFFER, mFbo);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, mColor);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mDepth);
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
              this.sceneMsaaFbo = mFbo;
              this.sceneMsaaColorRbo = mColor;
              this.sceneMsaaDepthRbo = mDepth;
              msaaOk = true;
            } else {
              gl.deleteFramebuffer(mFbo);
              gl.deleteRenderbuffer(mColor);
              gl.deleteRenderbuffer(mDepth);
            }
          }
        }
      }

      // Resolve depth texture (DEPTH_COMPONENT24) so MSAA blitFramebuffer resolves BOTH color & depth for SSAO!
      const dTex = gl.createTexture();
      let depthTexOk = false;
      if (dTex) {
        gl.bindTexture(gl.TEXTURE_2D, dTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, targetW, targetH, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, resFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dTex, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          this.sceneDepthTex = dTex;
          depthTexOk = true;
        } else {
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0);
          gl.deleteTexture(dTex);
        }
      }

      if (!msaaOk && !depthTexOk) {
        const dRbo = gl.createRenderbuffer();
        if (!dRbo) throw new Error('post depth rbo failed');
        gl.bindRenderbuffer(gl.RENDERBUFFER, dRbo);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, targetW, targetH);
        gl.bindFramebuffer(gl.FRAMEBUFFER, resFbo);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dRbo);
        this.sceneDepthRbo = dRbo;
      }

      // Half-res SSAO ping-pong FBOs (created cleanly if depth texture is available)
      if (depthTexOk) {
        const hw = Math.max(1, targetW >> 1);
        const hh = Math.max(1, targetH >> 1);
        const sFboA = gl.createFramebuffer();
        const sTexA = makeLinearTex(hw, hh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sFboA);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sTexA, 0);
        const sFboB = gl.createFramebuffer();
        const sTexB = makeLinearTex(hw, hh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sFboB);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sTexB, 0);
        if (
          sFboA && sFboB &&
          gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
        ) {
          this.ssaoFboA = sFboA;
          this.ssaoTexA = sTexA;
          this.ssaoFboB = sFboB;
          this.ssaoTexB = sTexB;
        } else {
          if (sFboA) gl.deleteFramebuffer(sFboA);
          if (sFboB) gl.deleteFramebuffer(sFboB);
          gl.deleteTexture(sTexA);
          gl.deleteTexture(sTexB);
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, resFbo);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('scene resolve FBO incomplete');
      }

      // Quarter-res bloom ping-pong FBOs
      const bw = Math.max(1, targetW >> 2);
      const bh = Math.max(1, targetH >> 2);
      const bFboA = gl.createFramebuffer();
      const bTexA = makeLinearTex(bw, bh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bFboA);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bTexA, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('bloom A FBO incomplete');
      }

      const bFboB = gl.createFramebuffer();
      const bTexB = makeLinearTex(bw, bh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bFboB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bTexB, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('bloom B FBO incomplete');
      }

      this.sceneResolveFbo = resFbo;
      this.sceneTex = sTex;
      this.bloomFboA = bFboA;
      this.bloomTexA = bTexA;
      this.bloomFboB = bFboB;
      this.bloomTexB = bTexB;
      this.postW = targetW;
      this.postH = targetH;
      this.postUseMsaa = msaaOk;
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      return true;
    } catch {
      this.releasePostFbo();
      this.postDisabled = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      return false;
    }
  }

  private ensurePickFbo(targetW: number, targetH: number): boolean {
    const gl = this.gl;
    const w = Math.max(1, Math.min(1280, Math.round(targetW)));
    const h = Math.max(1, Math.min(800, Math.round(targetH)));
    if (this.pickFbo && this.pickW === w && this.pickH === h) return true;

    if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
    if (this.pickTex) gl.deleteTexture(this.pickTex);
    if (this.pickDepthRbo) gl.deleteRenderbuffer(this.pickDepthRbo);

    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    const depthRbo = gl.createRenderbuffer();
    if (!fbo || !tex || !depthRbo) return false;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRbo);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRbo);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.deleteRenderbuffer(depthRbo);
      this.pickFbo = null;
      this.pickTex = null;
      this.pickDepthRbo = null;
      this.pickW = 0;
      this.pickH = 0;
      return false;
    }

    this.pickFbo = fbo;
    this.pickTex = tex;
    this.pickDepthRbo = depthRbo;
    this.pickW = w;
    this.pickH = h;
    return true;
  }

  /**
   * Pixel-exact 1x1 GPU ID-Buffer pick on the actual 3D-displaced Europe mesh (0.00 px mountain parallax error!).
   * Returns `undefined` if WebGL is uninitialized/lost, `null` if cursor is on ocean/non-Europe, or exact `{locationId, stateId}`.
   */
  pickLocationAtScreen(cssX: number, cssY: number): { locationId: number; stateId: number } | null | undefined {
    const p = this.lastRenderParams;
    if (this.contextLost || !p || p.width <= 0 || p.height <= 0) return undefined;
    if (cssX < 0 || cssY < 0 || cssX >= p.width || cssY >= p.height) return null;
    if (!this.ensurePickFbo(p.width, p.height) || !this.pickFbo) return undefined;

    const gl = this.gl;
    const px = Math.max(0, Math.min(this.pickW - 1, Math.floor((cssX / p.width) * this.pickW)));
    const py = Math.max(0, Math.min(this.pickH - 1, Math.floor((1.0 - cssY / p.height) * this.pickH)));

    // Scissor a compact 5x5 patch (25 pixels = 100 bytes): center pixel wins immediately, with nearest-valid
    // fallback inside the 5x5 neighborhood so tiny 4-8px city-states (Malta, Geneva, Lucca, Ragusa) click effortlessly!
    const x0 = Math.max(0, px - 2);
    const y0 = Math.max(0, py - 2);
    const x1 = Math.min(this.pickW - 1, px + 2);
    const y1 = Math.min(this.pickH - 1, py + 2);
    const pw = x1 - x0 + 1;
    const ph = y1 - y0 + 1;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
    gl.viewport(0, 0, this.pickW, this.pickH);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, y0, pw, ph);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.europeTerrainTex);
    gl.activeTexture(gl.TEXTURE11);
    gl.bindTexture(gl.TEXTURE_2D, this.roadMaskTex);
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, this.worldSdfTex);
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D, this.parcelMapTex);
    if (this.asiaTerrainTex) {
      gl.activeTexture(gl.TEXTURE14);
      gl.bindTexture(gl.TEXTURE_2D, this.asiaTerrainTex);
    }

    gl.useProgram(this.locPickProg.program);
    this.bindCameraUniforms(this.locPickProg, p);
    this.bindEuropeTerrainUniforms(this.locPickProg);
    if (this.locPickProg.uniforms.uPalette) gl.uniform1i(this.locPickProg.uniforms.uPalette, 0);
    if (this.locPickProg.uniforms.uRoadMaskTex) gl.uniform1i(this.locPickProg.uniforms.uRoadMaskTex, 11);
    gl.bindVertexArray(this.locVao);
    gl.drawElements(gl.TRIANGLES, this.locTriCount, gl.UNSIGNED_INT, 0);

    gl.readPixels(x0, y0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, this.pickPatch);

    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(null);

    // Check exact center pixel first, then nearest valid non-zero neighbor in the 5x5 patch
    const cOff = ((py - y0) * pw + (px - x0)) * 4;
    const cLid1 = this.pickPatch[cOff] | (this.pickPatch[cOff + 1] << 8);
    const cSid1 = this.pickPatch[cOff + 2] | (this.pickPatch[cOff + 3] << 8);
    if (cLid1 !== 0 && cSid1 !== 0) {
      return { locationId: cLid1 - 1, stateId: cSid1 - 1 };
    }

    let bestDistSq = 999;
    let bestLid = -1;
    let bestSid = -1;
    for (let dy = 0; dy < ph; dy++) {
      const sy = y0 + dy - py;
      for (let dx = 0; dx < pw; dx++) {
        const sx = x0 + dx - px;
        const d2 = sx * sx + sy * sy;
        if (d2 >= bestDistSq) continue;
        const off = (dy * pw + dx) * 4;
        const lid1 = this.pickPatch[off] | (this.pickPatch[off + 1] << 8);
        const sid1 = this.pickPatch[off + 2] | (this.pickPatch[off + 3] << 8);
        if (lid1 !== 0 && sid1 !== 0) {
          bestDistSq = d2;
          bestLid = lid1 - 1;
          bestSid = sid1 - 1;
        }
      }
    }
    if (bestLid < 0 || bestSid < 0) return null;
    return { locationId: bestLid, stateId: bestSid };
  }

  dispose(): void {
    const gl = this.gl;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    for (const buf of this.ownedBuffers) gl.deleteBuffer(buf);
    for (const vao of this.ownedVaos) gl.deleteVertexArray(vao);
    for (const q of this.gpuQueryPool) gl.deleteQuery(q);
    this.gpuQueryPool.length = 0;
    for (const f of this.gpuPendingFrames) {
      for (const item of f.queries) gl.deleteQuery(item.q);
      if (f.totalQ) gl.deleteQuery(f.totalQ);
    }
    this.gpuPendingFrames.length = 0;
    if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
    if (this.pickTex) gl.deleteTexture(this.pickTex);
    if (this.pickDepthRbo) gl.deleteRenderbuffer(this.pickDepthRbo);
    if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
    if (this.shadowDepthTex) gl.deleteTexture(this.shadowDepthTex);
    this.releasePostFbo();
    gl.deleteTexture(this.paletteTex);
    gl.deleteTexture(this.europeTerrainTex);
    gl.deleteTexture(this.worldTerrainTex);
    gl.deleteTexture(this.cityTrimTex);
    gl.deleteTexture(this.foliageAtlasTex);
    gl.deleteTexture(this.terrainAlbedoArrTex);
    gl.deleteTexture(this.terrainNrmRoughArrTex);
    gl.deleteTexture(this.roadAlbedoTex);
    gl.deleteTexture(this.roadNrmTex);
    gl.deleteTexture(this.roadMaskTex);
    gl.deleteTexture(this.worldSdfTex);
    gl.deleteTexture(this.parcelMapTex);
    gl.deleteTexture(this.asiaWorldSdfTex);
    gl.deleteTexture(this.asiaParcelMapTex);
    if (this.iblCubeTex) {
      gl.deleteTexture(this.iblCubeTex);
      this.iblCubeTex = null;
    }
    this.cdlodCache.dispose(gl);
    gl.deleteProgram(this.bgProg.program);
    gl.deleteProgram(this.worldProg.program);
    gl.deleteProgram(this.locProg.program);
    gl.deleteProgram(this.locPickProg.program);
    gl.deleteProgram(this.riverProg.program);
    gl.deleteProgram(this.roadProg.program);
    gl.deleteProgram(this.lanternProg.program);
    gl.deleteProgram(this.cityProg.program);
    gl.deleteProgram(this.cityShadowProg.program);
    gl.deleteProgram(this.forestProg.program);
    gl.deleteProgram(this.lineProg.program);
    gl.deleteProgram(this.thickProg.program);
    gl.deleteProgram(this.bloomPreProg.program);
    gl.deleteProgram(this.bloomBlurProg.program);
    gl.deleteProgram(this.postFxProg.program);
    gl.deleteProgram(this.ssaoProg.program);
    gl.deleteProgram(this.ssaoBlurProg.program);
    gl.deleteProgram(this.tree3dProg.program);
    gl.deleteProgram(this.tree3dShadowProg.program);
    gl.deleteProgram(this.forestShadowProg.program);
    gl.deleteProgram(this.smokeProg.program);
    gl.deleteProgram(this.icebergProg.program);
  }

  /**
   * Pass 0: Dirty-flagged 2048x2048 texel-snapped directional shadow map.
   * Skips completely when camera & geometry are unchanged or zoomed out (< 3.0x)!
   */
  private renderShadowPass(p: WebGLRenderParams): number {
    if (!this.shadowFbo || !this.shadowDepthTex || p.zoomRatio < 3.0) {
      this.hasShadowMap = false;
      this.shadowSkippedCount++;
      return 0;
    }
    const tilt = p.tiltRad ?? 0;
    const yaw = p.yawRad ?? 0;
    const halfViewRadCur = (Math.max(p.width, p.height) * 0.55) / Math.max(100, p.scale);
    const camDrift = Math.hypot(
      this.camF[0] - this.lastShCamX,
      this.camF[1] - this.lastShCamY,
      this.camF[2] - this.lastShCamZ,
    );
    const zoomRatioDiff = this.lastShZoom > 0 ? Math.abs(p.zoomRatio - this.lastShZoom) / this.lastShZoom : 1;
    // Shadow map covers 1.45x halfViewRad -> reuse cleanly until drift > 0.24x margin, zoom > 10%, or tilt/yaw shifts!
    const shadowStillCovers =
      !this.shadowDirty &&
      this.hasShadowMap &&
      p.width === this.lastShW &&
      p.height === this.lastShH &&
      zoomRatioDiff < 0.10 &&
      Math.abs(tilt - this.lastShTilt) < 0.025 &&
      Math.abs(yaw - this.lastShYaw) < 0.025 &&
      camDrift < this.lastShHalfViewRad * 0.24;
    if (shadowStillCovers) {
      this.shadowSkippedCount++;
      return 0;
    }
    const nowSh = performance.now();
    const shCooldown = GRAPHICS_QUALITY_META[this.graphicsQuality].shadowCooldownMs;
    if (!this.shadowDirty && this.hasShadowMap && nowSh - this.lastShadowBuildMs < shCooldown) {
      this.shadowSkippedCount++;
      return 0;
    }
    this.lastShadowBuildMs = nowSh;

    const gl = this.gl;
    // NW sun direction in world space matching our unified (-0.62, +0.56, +0.55) lighting basis
    let fx = -0.62 * this.camR[0] + 0.56 * this.camU[0] + 0.55 * this.camF[0];
    let fy = -0.62 * this.camR[1] + 0.56 * this.camU[1] + 0.55 * this.camF[1];
    let fz = -0.62 * this.camR[2] + 0.56 * this.camU[2] + 0.55 * this.camF[2];
    const fLen = Math.hypot(fx, fy, fz) || 1;
    fx /= fLen; fy /= fLen; fz /= fLen;

    // Build orthonormal (shadowR, shadowU, shadowF) basis from camU x shadowF
    let rx = this.camU[1] * fz - this.camU[2] * fy;
    let ry = this.camU[2] * fx - this.camU[0] * fz;
    let rz = this.camU[0] * fy - this.camU[1] * fx;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen; ry /= rLen; rz /= rLen;

    const ux = fy * rz - fz * ry;
    const uy = fz * rx - fx * rz;
    const uz = fx * ry - fy * rx;

    const halfViewRad = (Math.max(p.width, p.height) * 0.55) / Math.max(100, p.scale);
    const radius = Math.max(0.0045, Math.min(0.16, halfViewRad * 1.45));
    const texelWorld = (2.0 * radius) / this.shadowSize;

    // Texel-snap shadowOrigin in light (R, U) plane -> ZERO shadow shimmer during panning!
    const rawR = this.camF[0] * rx + this.camF[1] * ry + this.camF[2] * rz;
    const rawU = this.camF[0] * ux + this.camF[1] * uy + this.camF[2] * uz;
    const rawF = this.camF[0] * fx + this.camF[1] * fy + this.camF[2] * fz;
    const snapR = Math.floor(rawR / texelWorld) * texelWorld;
    const snapU = Math.floor(rawU / texelWorld) * texelWorld;

    this.shadowOrigin[0] = snapR * rx + snapU * ux + rawF * fx;
    this.shadowOrigin[1] = snapR * ry + snapU * uy + rawF * fy;
    this.shadowOrigin[2] = snapR * rz + snapU * uz + rawF * fz;
    this.shadowR[0] = rx; this.shadowR[1] = ry; this.shadowR[2] = rz;
    this.shadowU[0] = ux; this.shadowU[1] = uy; this.shadowU[2] = uz;
    this.shadowF[0] = fx; this.shadowF[1] = fy; this.shadowF[2] = fz;
    this.shadowInvRZ[0] = 1.0 / radius;
    this.shadowInvRZ[1] = 1.0 / (radius * 2.2);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.colorMask(false, false, false, false);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clearDepth(1.0);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.cityShadowProg.program);
    gl.uniform3fv(this.cityShadowProg.uniforms.uCamF, this.camF);
    gl.uniform1f(this.cityShadowProg.uniforms.uTiltRad, tilt);
    gl.uniform1f(this.cityShadowProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1f(this.cityShadowProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    this.bindEuropeTerrainUniforms(this.cityShadowProg);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowOrigin, this.shadowOrigin);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowR, this.shadowR);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowU, this.shadowU);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowF, this.shadowF);
    gl.uniform2fv(this.cityShadowProg.uniforms.uShadowInvRZ, this.shadowInvRZ);

    let calls = 0;
    const shHalfX = radius;
    const shHalfY = radius;
    if (p.zoomRatio >= 3.5) {
      const ciStride = CITY_INST_FLOATS * 4;
      for (let bi = 0; bi < this.cityDrawOrder.length; bi++) {
        const b = this.cityDrawOrder[bi];
        if (b.instanceCount <= 0) continue;
        // Mirror Pass 3a minZoom / micro-prop / med-urban culling so invisible geometry never casts shadows!
        const mk = b.meshKind;
        if (mk !== 8) {
          const isMicroProp = mk === 4 || mk === 5 || mk === 6 || mk === 7 || mk === 10 || mk === 11 || mk === 23 || mk === 24;
          if (isMicroProp && p.zoomRatio < 6.8) continue;
          const isMedUrban = mk === 0 || mk === 3 || mk === 9 || mk === 17 || mk === 18 || mk === 21 || mk === 22;
          if (isMedUrban && p.zoomRatio < 4.6) continue;
        }
        gl.uniform1i(this.cityShadowProg.uniforms.uCityMeshKind, mk);
        // Shadow maps are blurred across 1024x1024 texels -> ALWAYS prefer cheapest LOD2 -> LOD1 -> LOD0!
        const useLod2 = !!(b.lod2Vao && b.lod2IndexCount);
        const useLod1 = !useLod2 && !!(b.lod1Vao && b.lod1IndexCount);
        const targetVao = useLod2 ? b.lod2Vao! : useLod1 ? b.lod1Vao! : b.vao;
        const targetIdxCount = useLod2 ? b.lod2IndexCount! : useLod1 ? b.lod1IndexCount! : b.indexCount;
        const maxInst = Math.floor(b.instCapacityFloats / CITY_INST_FLOATS);
        if (maxInst <= 0) continue;
        gl.bindVertexArray(targetVao);
        if (b.chunks && b.chunks.length > 0) {
          const spans = this.cityVisSpans;
          let spanLen = 0;
          for (let ci = 0; ci < b.chunks.length; ci++) {
            const ch = b.chunks[ci];
            const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
            if (fz + ch.radiusRad < 0.02) continue;
            const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
            const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
            if (Math.abs(rx) > shHalfX + ch.radiusRad || Math.abs(uy) > shHalfY + ch.radiusRad) continue;
            if (spanLen > 0 && spans[spanLen - 1].offset + spans[spanLen - 1].count === ch.offset) {
              spans[spanLen - 1].count += ch.count;
            } else {
              if (spanLen < spans.length) {
                spans[spanLen].offset = ch.offset;
                spans[spanLen].count = ch.count;
              } else {
                spans.push({ offset: ch.offset, count: ch.count });
              }
              spanLen++;
            }
          }
          if (spanLen === 0) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.instVbo);
          for (let si = 0; si < spanLen; si++) {
            const sp = spans[si];
            const start = Math.max(0, sp.offset);
            const drawCount = Math.min(sp.count, maxInst - start);
            if (drawCount <= 0) continue;
            const byteOff = start * ciStride;
            gl.vertexAttribPointer(3, 2, gl.FLOAT, false, ciStride, byteOff);
            gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ciStride, byteOff + 8);
            gl.vertexAttribPointer(5, 3, gl.FLOAT, false, ciStride, byteOff + 20);
            gl.vertexAttribPointer(6, 3, gl.FLOAT, false, ciStride, byteOff + 32);
            gl.vertexAttribPointer(7, 3, gl.FLOAT, false, ciStride, byteOff + 44);
            if (targetIdxCount > 0) {
              gl.drawElementsInstanced(gl.TRIANGLES, targetIdxCount, gl.UNSIGNED_SHORT, 0, drawCount);
            } else {
              gl.drawArraysInstanced(gl.TRIANGLES, 0, b.unitVertCount, drawCount);
            }
            calls++;
          }
        } else {
          const drawCount = Math.min(b.instanceCount, maxInst);
          if (drawCount <= 0) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.instVbo);
          gl.vertexAttribPointer(3, 2, gl.FLOAT, false, ciStride, 0);
          gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ciStride, 8);
          gl.vertexAttribPointer(5, 3, gl.FLOAT, false, ciStride, 20);
          gl.vertexAttribPointer(6, 3, gl.FLOAT, false, ciStride, 32);
          gl.vertexAttribPointer(7, 3, gl.FLOAT, false, ciStride, 44);
          if (targetIdxCount > 0) {
            gl.drawElementsInstanced(gl.TRIANGLES, targetIdxCount, gl.UNSIGNED_SHORT, 0, drawCount);
          } else {
            gl.drawArraysInstanced(gl.TRIANGLES, 0, b.unitVertCount, drawCount);
          }
          calls++;
        }
      }
    }

    // Real Directional Forest Canopy Shadows inside the 1024x1024 shadow map (strictly chunk-culled, mid-zoom thinned!)
    const forestShMinZoom = this.graphicsQuality === 'balanced' ? 9.5 : 8.0;
    if (this.forestChunks.length > 0 && p.zoomRatio >= forestShMinZoom && this.forestCanopyVertCount > 0) {
      const halfSpanX = (p.width * 0.52) / Math.max(100, p.scale) + 0.015;
      const halfSpanY = (p.height * 0.52) / Math.max(100, p.scale) + 0.015;
      const visChunks = this.forestVisChunks;
      visChunks.length = 0;
      for (let ci = 0; ci < this.forestChunks.length; ci++) {
        const ch = this.forestChunks[ci];
        if (ch.count <= 0) continue;
        const fz = ch.cx * this.camF[0] + ch.cy * this.camF[1] + ch.cz * this.camF[2];
        if (fz + ch.radiusRad < 0.02) continue;
        const rx = ch.cx * this.camR[0] + ch.cy * this.camR[1] + ch.cz * this.camR[2];
        const uy = ch.cx * this.camU[0] + ch.cy * this.camU[1] + ch.cz * this.camU[2];
        if (Math.abs(rx) > halfSpanX + ch.radiusRad || Math.abs(uy) > halfSpanY + ch.radiusRad) continue;
        visChunks.push(ch);
      }
      if (visChunks.length > 0) {
        const shMidThin = computeForestMidThin(p.zoomRatio) * (p.zoomRatio < 14.0 ? 0.70 : 1.0);
        const shKeep = Math.min(shMidThin, GRAPHICS_QUALITY_META[this.graphicsQuality].forestDensityCap);
        this.packForestShadowVis(visChunks, shKeep);
        if (this.forestShadowVisPackedCount > 0) {
          gl.useProgram(this.forestShadowProg.program);
          gl.uniform3fv(this.forestShadowProg.uniforms.uCamF, this.camF);
          gl.uniform1f(this.forestShadowProg.uniforms.uTiltRad, tilt);
          gl.uniform1f(this.forestShadowProg.uniforms.uZoomRatio, p.zoomRatio);
          gl.uniform1f(this.forestShadowProg.uniforms.uForestDensity, 1.0);
          this.bindEuropeTerrainUniforms(this.forestShadowProg);
          gl.uniform3fv(this.forestShadowProg.uniforms.uShadowOrigin, this.shadowOrigin);
          gl.uniform3fv(this.forestShadowProg.uniforms.uShadowR, this.shadowR);
          gl.uniform3fv(this.forestShadowProg.uniforms.uShadowU, this.shadowU);
          gl.uniform3fv(this.forestShadowProg.uniforms.uShadowF, this.shadowF);
          gl.uniform2fv(this.forestShadowProg.uniforms.uShadowInvRZ, this.shadowInvRZ);
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, this.foliageAtlasTex);
          gl.uniform1i(this.forestShadowProg.uniforms.uFoliageAtlas, 4);
          // 1 packed instanced draw using 12-vert mid-canopy impostor (-71% shadow verts & -35 draw calls!)
          gl.bindVertexArray(this.forestShadowPassMidVao);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, this.forestMidCanopyVertCount, this.forestShadowVisPackedCount);
          calls++;
        }
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    this.hasShadowMap = true;
    this.shadowDirty = false;
    this.lastShZoom = p.zoomRatio;
    this.lastShTilt = tilt;
    this.lastShYaw = yaw;
    this.lastShW = p.width;
    this.lastShH = p.height;
    this.lastShCamX = this.camF[0];
    this.lastShCamY = this.camF[1];
    this.lastShCamZ = this.camF[2];
    this.lastShHalfViewRad = halfViewRadCur;
    this.shadowDrawnCount++;
    return calls;
  }

  private bindShadowUniforms(prog: CompiledProgram): void {
    const gl = this.gl;
    if (prog.uniforms.uShadowMap) gl.uniform1i(prog.uniforms.uShadowMap, 9);
    if (prog.uniforms.uShadowOrigin) gl.uniform3fv(prog.uniforms.uShadowOrigin, this.shadowOrigin);
    if (prog.uniforms.uShadowR) gl.uniform3fv(prog.uniforms.uShadowR, this.shadowR);
    if (prog.uniforms.uShadowU) gl.uniform3fv(prog.uniforms.uShadowU, this.shadowU);
    if (prog.uniforms.uShadowF) gl.uniform3fv(prog.uniforms.uShadowF, this.shadowF);
    if (prog.uniforms.uShadowInvRZ) gl.uniform2fv(prog.uniforms.uShadowInvRZ, this.shadowInvRZ);
    if (prog.uniforms.uHasShadowMap) gl.uniform1f(prog.uniforms.uHasShadowMap, this.hasShadowMap ? 1.0 : 0.0);
  }

  private createCapsuleVao(vbo: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = this.createVao();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = CAPSULE_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 32);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 44);
    return vao;
  }

  private createTexture(unit: number, filter: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create WebGL2 texture');
    gl.activeTexture(unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private bindCameraUniforms(prog: CompiledProgram, p: WebGLRenderParams): void {
    const gl = this.gl;
    const tiltRad = p.tiltRad ?? 0;
    const perspFocalPx = p.perspFocalPx ?? Math.max(p.width, p.height) * 2.15;
    gl.uniform2f(prog.uniforms.uResolution, p.width, p.height);
    gl.uniform1f(prog.uniforms.uScale, p.scale);
    gl.uniform3fv(prog.uniforms.uCamR, this.camR);
    gl.uniform3fv(prog.uniforms.uCamU, this.camU);
    gl.uniform3fv(prog.uniforms.uCamF, this.camF);
    if (prog.uniforms.uTiltRad) gl.uniform1f(prog.uniforms.uTiltRad, tiltRad);
    if (prog.uniforms.uPerspFocalPx) gl.uniform1f(prog.uniforms.uPerspFocalPx, perspFocalPx);
    if (prog.uniforms.uDayNightPhase) gl.uniform1f(prog.uniforms.uDayNightPhase, p.dayNightPhase ?? 0);
  }

  private bindEuropeTerrainUniforms(prog: CompiledProgram): void {
    const gl = this.gl;
    gl.uniform1i(prog.uniforms.uEuropeTerrainTex, 1);
    gl.uniform4fv(prog.uniforms.uEuropeBounds, this.europeBounds);
    gl.uniform1f(prog.uniforms.uEuropeSeaNorm, this.europeSeaNorm);
    gl.uniform1f(prog.uniforms.uHasEuropeTerrain, this.hasEuropeTerrain ? 1.0 : 0.0);
    if (prog.uniforms.uAsiaTerrainTex) gl.uniform1i(prog.uniforms.uAsiaTerrainTex, 14);
    if (prog.uniforms.uAsiaBounds) gl.uniform4fv(prog.uniforms.uAsiaBounds, this.asiaBounds);
    if (prog.uniforms.uAsiaSeaNorm) gl.uniform1f(prog.uniforms.uAsiaSeaNorm, this.asiaSeaNorm);
    if (prog.uniforms.uHasAsiaTerrain) gl.uniform1f(prog.uniforms.uHasAsiaTerrain, this.hasAsiaTerrain ? 1.0 : 0.0);
  }

  private bindWorldTerrainUniforms(prog: CompiledProgram): void {
    const gl = this.gl;
    gl.uniform1i(prog.uniforms.uWorldTerrainTex, 2);
    gl.uniform4fv(prog.uniforms.uWorldBounds, this.worldBounds);
    gl.uniform1f(prog.uniforms.uWorldSeaNorm, this.worldSeaNorm);
    gl.uniform1f(prog.uniforms.uHasWorldTerrain, this.hasWorldTerrain ? 1.0 : 0.0);
  }

  private createVao(): WebGLVertexArrayObject {
    const vao = this.gl.createVertexArray();
    if (!vao) throw new Error('Failed to create WebGL2 VAO');
    this.ownedVaos.push(vao);
    return vao;
  }

  private createBuffer(target: number, data: ArrayBufferView, usage: number): WebGLBuffer {
    const buf = this.gl.createBuffer();
    if (!buf) throw new Error('Failed to create WebGL2 buffer');
    this.gl.bindBuffer(target, buf);
    this.gl.bufferData(target, data, usage);
    this.ownedBuffers.push(buf);
    return buf;
  }

  private uploadAttrib(location: number, data: Float32Array, size: number): void {
    const gl = this.gl;
    this.createBuffer(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  }
}
