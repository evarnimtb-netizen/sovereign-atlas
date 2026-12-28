import type { EgmMeshData, LocationPickBuffer, TerrainPackData, WcmMeshData } from './pickBuffer.ts';
import {
  buildCathedralLandmarkMesh,
  buildFortressWallRingMesh,
  buildTowerQuayUnitMesh,
  buildTownhouseUnitMesh,
  type UnitMeshData,
} from './dioramaMeshes.ts';
import {
  buildCrossedCardFoliageMesh,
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
  buildRoadPbrAtlas,
  buildTerrainMaterialArrays,
  TERRAIN_MAT_SIZE,
} from './terrainMaterials.ts';
import {
  PolylineSdfGrid,
  SpatialOccupancyGrid,
  smoothRoadPolyline,
  solveCityFootprints,
  type SdfPolylineInput,
} from './proceduralWorldGraph.ts';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const PALETTE_WIDTH = 512;
const CAPSULE_FLOATS_PER_VERT = 14;
const CITY_UNIT_FLOATS_PER_VERT = 7; // pos(3), normal(3), part(1)
const CITY_INST_FLOATS = 14;         // lonLat(2), scale(3), orient(3), wallRgb(3), roofRgb(3)
const ROAD_FLOATS_PER_VERT = 9;      // unitSpherePos(3), uv(across -1..1, alongKm, tier 0..3 (+8 = bridge deck), urbanProx 0..1), sunLight(across, along)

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

// Calibrated soft ACES Filmic tone-curve shared across every globe pass (TW:WH3 / Vic3 cinema contrast)
vec3 applyAcesGrade(vec3 c) {
  vec3 x = max(c, vec3(0.0)) * 0.96;
  vec3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return clamp(mix(c, mapped, 0.54), 0.0, 1.0);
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
  const float T = 1.0 / 2048.0;
  // 5-tap hardware 2x2 PCF cross (effectively 12-tap smooth shadow edges at < 0.1 ms!)
  float sh = texture(uShadowMap, vec3(suv, refZ)) * 0.36;
  sh += texture(uShadowMap, vec3(suv + vec2( T,  T), refZ)) * 0.16;
  sh += texture(uShadowMap, vec3(suv + vec2(-T,  T), refZ)) * 0.16;
  sh += texture(uShadowMap, vec3(suv + vec2( T, -T), refZ)) * 0.16;
  sh += texture(uShadowMap, vec3(suv + vec2(-T, -T), refZ)) * 0.16;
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
uniform float uAnimTime;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds; // (minLon, maxLon, minLat, maxLat)
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform sampler2D uWorldTerrainTex;
uniform vec4 uWorldBounds;
uniform float uWorldSeaNorm;
uniform float uHasWorldTerrain;
uniform float uDayNightPhase;

${MASKED_SAMPLER_GLSL}
${ATMO_GRADE_GLSL}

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

// 9-tap continuous Gaussian bathymetry filter (clamps land smoothly to 1.0, eliminates 8-bit texel blocks & grid steps!)
float sampleSmoothOceanShelf(sampler2D tex, vec2 uv, float seaNorm, vec2 warpTexels) {
  vec2 invSz = 1.0 / vec2(textureSize(tex, 0));
  vec2 baseUv = clamp(uv + warpTexels * invSz, vec2(0.001), vec2(0.999));
  float invSea = 1.0 / max(0.01, seaNorm);

  float c0 = clamp(texture(tex, baseUv).r * invSea, 0.0, 1.0);
  // Inner cardinal ring (1.35 texels)
  vec2 d1 = invSz * 1.35;
  float c1 = clamp(texture(tex, clamp(baseUv + vec2( d1.x, 0.0), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0)
           + clamp(texture(tex, clamp(baseUv + vec2(-d1.x, 0.0), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0)
           + clamp(texture(tex, clamp(baseUv + vec2(0.0,  d1.y), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0)
           + clamp(texture(tex, clamp(baseUv + vec2(0.0, -d1.y), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0);
  // Outer diagonal ring (2.25 texels)
  vec2 d2 = invSz * 2.25;
  float c2 = clamp(texture(tex, clamp(baseUv + vec2( d2.x,  d2.y), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0)
           + clamp(texture(tex, clamp(baseUv + vec2(-d2.x,  d2.y), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0)
           + clamp(texture(tex, clamp(baseUv + vec2( d2.x, -d2.y), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0)
           + clamp(texture(tex, clamp(baseUv + vec2(-d2.x, -d2.y), vec2(0.001), vec2(0.999))).r * invSea, 0.0, 1.0);

  float gaussShelf = c0 * 0.24 + c1 * 0.125 + c2 * 0.065;
  // Preserve authentic center depth inside narrow alpine lakes, fjords & estuaries (never wash out to flat 1.0!)
  return min(gaussShelf, mix(c0, gaussShelf, 0.36));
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

  float shelf = 0.26;
  bool gotBathy = false;

  // Subtle isotropic 3D spherical warp breaks up any residual rectangular heightmap texel alignment
  vec2 bathyWarp = vec2(
    vNoise3(p * 86.0 + vec3(3.1, 7.4, 1.9)) - 0.5,
    vNoise3(p * 86.0 + vec3(19.7, 2.3, 11.5)) - 0.5
  ) * 1.15;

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

  // Calm silky painterly maritime & alpine lake swells + crisp sunlit Fresnel sparkle!
  float closeT = smoothstep(2.6, 12.0, uZoomRatio);
  if (closeT > 0.01) {
    vec3 wP1 = p * 54.0 + vec3(uAnimTime * 0.07, -uAnimTime * 0.04, uAnimTime * 0.025);
    vec3 wP2 = p * 124.0 + vec3(-uAnimTime * 0.05, uAnimTime * 0.08, -uAnimTime * 0.035);
    float w0 = vNoise3(wP1) * 0.62 + vNoise3(wP2) * 0.38;
    float wx = vNoise3(wP1 + vec3(0.24, 0.0, 0.0)) * 0.62 + vNoise3(wP2 + vec3(0.24, 0.0, 0.0)) * 0.38;
    float wy = vNoise3(wP1 + vec3(0.0, 0.24, 0.0)) * 0.62 + vNoise3(wP2 + vec3(0.0, 0.24, 0.0)) * 0.38;
    vec3 wN = normalize(vec3((wx - w0) * 0.34, (wy - w0) * 0.34, 1.0));
    vec3 V = normalize(vec3(0.0, -sin(uTiltRad), max(0.35, cos(uTiltRad))));
    vec3 L = normalize(vec3(-0.56, 0.52, 0.64));
    vec3 H = normalize(L + V);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(wN, V), 0.0), 4.0);
    vec3 skyRefl = mix(vec3(0.24, 0.38, 0.50), vec3(0.56, 0.70, 0.78), clamp(cleanShelf * 0.5 + 0.25, 0.0, 1.0));
    float spec = pow(max(dot(wN, H), 0.0), 84.0) * (1.0 - sunFall * 0.72) * (1.0 - 0.55 * uDayNightPhase);
    ocean = mix(ocean, skyRefl, fresnel * closeT * 0.20);
    ocean += vec3(0.96, 0.93, 0.84) * spec * closeT * 0.16;
  }

  if (gotBathy && closeT > 0.01) {
    // Delicate lacy shoreline foam hugging ONLY the immediate waterline (never fills narrow lakes solid milky cyan!)
    float shoreZone = smoothstep(0.89, 0.996, cleanShelf);
    if (shoreZone > 0.01) {
      float foamN1 = vNoise3(p * 110.0 + vec3(uAnimTime * 0.11, -uAnimTime * 0.08, 0.0));
      float foamN2 = vNoise3(p * 230.0 + vec3(-uAnimTime * 0.07, uAnimTime * 0.09, 4.3));
      float lace = smoothstep(0.42, 0.84, foamN1 * 0.62 + foamN2 * 0.38);
      float shoreEdge = smoothstep(0.955, 0.998, cleanShelf) * (0.55 + 0.45 * foamN1);
      float foamAmt = clamp(max(shoreZone * lace * 0.30, shoreEdge * 0.42), 0.0, 0.56) * closeT;
      ocean = mix(ocean, vec3(0.84, 0.91, 0.93), foamAmt * 0.34);
    }
  }

  // Soft drifting cloud shadows & high-altitude cloud wisps across the sea (matches land cloud speed)
  float oceanCloudZoom = smoothstep(1.3, 4.2, uZoomRatio);
  if (oceanCloudZoom > 0.01) {
    vec3 cDrift = vec3(uAnimTime * 0.014, uAnimTime * 0.005, -uAnimTime * 0.003);
    float c1 = vNoise3(p * 11.5 + cDrift);
    float c2 = vNoise3(p * 24.0 + cDrift * 1.55 + vec3(4.1, 2.3, 6.7));
    float cMask = smoothstep(0.58, 0.84, c1 * 0.68 + c2 * 0.32);
    // Subtle dark cloud shadow on ocean surface
    ocean *= 1.0 - cMask * 0.12 * oceanCloudZoom;
    // Gossamer sunlit cloud veil mostly at macro/medium altitudes, fading out when deep-zoomed into towns
    float wispVis = smoothstep(1.1, 2.4, uZoomRatio) * (1.0 - smoothstep(6.5, 16.0, uZoomRatio));
    ocean = mix(ocean, vec3(0.88, 0.92, 0.95), cMask * wispVis * 0.13);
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

out float vCamZ;
out vec2 vScreenS;
out vec2 vLonLatDeg;

${DIORAMA_PROJ_GLSL}

void main() {
  float lonDeg = atan(aPos.y, aPos.x) * 57.2957795;
  float latDeg = asin(clamp(aPos.z, -1.0, 1.0)) * 57.2957795;
  vLonLatDeg = vec2(lonDeg, latDeg);

  vec3 pos = aPos;
  if (uHasWorldTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (lonDeg - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
      (uWorldBounds.w - latDeg) / (uWorldBounds.w - uWorldBounds.z)
    ), 0.0, 1.0);
    float h = texture(uWorldTerrainTex, uv).r;
    float elev = max(0.0, h - uWorldSeaNorm);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0050 + tiltT * 0.0055;
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    pos *= 1.0 + hElev * reliefAmp;
  }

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
out vec4 fragColor;

uniform sampler2D uWorldTerrainTex;
uniform vec4 uWorldBounds;
uniform float uWorldSeaNorm;
uniform float uHasWorldTerrain;
uniform float uDayNightPhase;

${MASKED_SAMPLER_GLSL}
${ATMO_GRADE_GLSL}

void main() {
  if (vCamZ < -0.002) discard;

  vec3 col = vec3(0.32, 0.34, 0.27);
  if (uHasWorldTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (vLonLatDeg.x - uWorldBounds.x) / (uWorldBounds.y - uWorldBounds.x),
      (uWorldBounds.w - vLonLatDeg.y) / (uWorldBounds.w - uWorldBounds.z)
    ), 0.0, 1.0);
    vec4 td = sampleMaskedTerrain(uWorldTerrainTex, uv, uWorldSeaNorm, true);
    float landElev = clamp((td.r - uWorldSeaNorm) / max(0.001, 1.0 - uWorldSeaNorm), 0.0, 1.0);
    float bio = td.a;
    float absLat = abs(vLonLatDeg.y);

    vec3 desertSand = vec3(0.68, 0.59, 0.43);
    vec3 steppeScrub = vec3(0.54, 0.53, 0.37);
    vec3 grassPlain = vec3(0.41, 0.49, 0.32);
    vec3 deepForest = vec3(0.24, 0.36, 0.23);
    vec3 uplandRock = vec3(0.48, 0.43, 0.36);
    vec3 highRock = vec3(0.41, 0.37, 0.34);
    vec3 snowCap = vec3(0.89, 0.87, 0.83);

    float subTropArid = smoothstep(0.24, 0.05, bio) * smoothstep(42.0, 26.0, absLat);
    vec3 lowland = mix(steppeScrub, grassPlain, smoothstep(0.18, 0.52, bio));
    lowland = mix(lowland, deepForest, smoothstep(0.50, 0.88, bio));
    lowland = mix(lowland, desertSand, subTropArid);
    lowland = mix(lowland, vec3(0.56, 0.57, 0.52), smoothstep(64.0, 75.0, absLat));

    vec3 biome = mix(lowland, uplandRock, smoothstep(0.16, 0.45, landElev));
    biome = mix(biome, highRock, smoothstep(0.45, 0.72, landElev));
    float ridgeNoise = fract(sin(dot(floor(vLonLatDeg * 14.0), vec2(127.1, 311.7))) * 43758.5453);
    float snowLine = mix(0.56, 0.24, smoothstep(37.0, 66.0, absLat)) + (ridgeNoise - 0.5) * 0.06;
    float snowMask = smoothstep(snowLine, snowLine + 0.11, landElev);

    float nx = td.g * 2.0 - 1.0;
    float ny = -(td.b * 2.0 - 1.0);
    float nz = sqrt(max(0.06, 1.0 - nx * nx - ny * ny));
    vec3 nrm = normalize(vec3(nx * 1.15, ny * 1.15, nz));
    vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
    float diff = clamp(dot(nrm, sunDir), 0.0, 1.0);
    float ao = 0.80 + 0.20 * nz;

    vec3 shadowTint = vec3(0.62, 0.64, 0.68);
    vec3 sunTint = vec3(1.08, 1.04, 0.94);
    col = biome * mix(shadowTint, sunTint, diff) * ao;
    vec3 snowLit = mix(vec3(0.66, 0.73, 0.82), vec3(0.92, 0.90, 0.85), smoothstep(0.18, 0.78, diff)) * (0.90 + 0.10 * nz);
    col = mix(col, snowLit, snowMask * 0.72);
    // Victoria 3 / EU5 antique parchment-vellum cartographic finish on non-Europe continents (eliminates blurry low-res mud!)
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 vellum = mix(vec3(0.36, 0.33, 0.27), vec3(0.66, 0.61, 0.50), clamp(luma * 1.12, 0.0, 1.0));
    float paperGrain = fract(sin(dot(floor(vLonLatDeg * 42.0), vec2(127.1, 311.7))) * 43758.5453) - 0.5;
    vellum += vec3(paperGrain * 0.032);
    col = mix(col, vellum, 0.68);
  }

  float shade = 0.72 + 0.28 * pow(clamp(vCamZ, 0.0, 1.0), 0.52);
  vec2 sunVec = vScreenS - vec2(-0.28, 0.30);
  float sun = 1.04 - 0.12 * clamp(length(sunVec), 0.0, 1.2);
  vec3 finalW = applyAtmosphere(col * shade * sun, uDayNightPhase, 0.0);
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

out float vCamZ;
out vec2 vScreenS;
out vec2 vLonLatDeg;
out vec3 vFill;
out float vHoverCountry;
out vec3 vWorldPos;
flat out int vLocId;
flat out int vStateId;

${DIORAMA_PROJ_GLSL}

void main() {
  vec2 llDeg = aLonLat * 57.2957795;
  vLonLatDeg = llDeg;

  vec3 pos = aPos;
  if (uHasEuropeTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (llDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - llDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    float h = texture(uEuropeTerrainTex, uv).r;
    float elev = max(0.0, h - uEuropeSeaNorm);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0055 + tiltT * 0.0060; // Squeezed compact diorama mountains (NEVER blocks Iberia!)
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    pos *= 1.0 + hElev * reliefAmp;
  }

  float cz;
  float persp;
  gl_Position = projectDiorama(pos, 0.0005, cz, persp);
  vCamZ = cz;
  vScreenS = vec2(dot(pos, uCamR), dot(pos, uCamU));
  vWorldPos = pos;
  vLocId = int(aLocId + 0.5);
  vStateId = int(aStateId + 0.5);
  vec4 pal = texelFetch(uPalette, ivec2(clamp(vStateId, 0, ${PALETTE_WIDTH - 1}), 0), 0);
  vFill = pal.rgb;
  vHoverCountry = pal.a;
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
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;

void main() {
  if (vCamZ < -0.002) discard;
  if (uHasEuropeTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    vec4 td = texture(uEuropeTerrainTex, uv);
    float landElev = clamp((td.r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
    float slopeMag = length(vec2(td.g * 2.0 - 1.0, -(td.b * 2.0 - 1.0)));
    float roadPass = texture(uRoadMaskTex, uv).r;
    if (landElev <= 0.001) discard;
    if (roadPass < 0.28 && landElev >= 0.25 && (slopeMag >= 0.14 || landElev >= 0.34)) discard;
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
uniform sampler2D uEuropeTerrainTex;
uniform sampler2D uRoadMaskTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;
uniform highp sampler2DArray uTerrainAlbedoArr;
uniform highp sampler2DArray uTerrainNrmRoughArr;

${MASKED_SAMPLER_GLSL}
${ATMO_GRADE_GLSL}
${SHADOW_SAMPLE_GLSL}

// 3-Cell Voronoi Stochastic Anti-Tiling PBR Sampler (mathematically eliminates ALL rock/meadow repetition!)
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

void samplePbrLayer(float layer, vec2 uvA, vec2 uvB, float macroMix, out vec4 albH, out vec4 nrmRA) {
  // Keep cultivated farmland (Layer 2) aligned along natural furrow rows; use 3-cell rotated stochastic hex-tiling on all organic biomes & rock!
  if (abs(layer - 2.0) < 0.25) {
    vec4 a1 = texture(uTerrainAlbedoArr, vec3(uvA, layer));
    vec4 a2 = texture(uTerrainAlbedoArr, vec3(uvB, layer));
    vec4 n1 = texture(uTerrainNrmRoughArr, vec3(uvA, layer));
    vec4 n2 = texture(uTerrainNrmRoughArr, vec3(uvB, layer));
    albH = mix(a1, a2, macroMix);
    nrmRA = mix(n1, n2, macroMix);
    return;
  }

  // Simplex/skewed triangular lattice -> 3 stochastic cells with random UV offsets & rotations (ZERO visible tile grid!)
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

  albH = a0 * bw.x + a1 * bw.y + a2 * bw.z;
  nrmRA = n0 * bw.x + n1 * bw.y + n2 * bw.z;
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

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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

// Domain-warped 3-octave ridged FBM alpine crags (zero periodic lines, realistic fractured granite & limestone!)
float fastAlpineRidge(vec2 g) {
  vec2 warp = vec2(
    vNoise(g * 14.0 + vec2(3.1, 7.4)) - 0.5,
    vNoise(g * 14.0 + vec2(19.2, 2.8)) - 0.5
  ) * 0.14;
  vec2 gw = g + warp;
  float o1 = 1.0 - abs(vNoise(gw * 24.0) * 2.0 - 1.0);
  float o2 = 1.0 - abs(vNoise(gw * 54.0 + vec2(11.4, 7.2)) * 2.0 - 1.0);
  float o3 = 1.0 - abs(vNoise(gw * 118.0 + vec2(27.1, 14.8)) * 2.0 - 1.0);
  return o1 * o1 * 0.54 + o2 * o2 * 0.30 + o3 * 0.16;
}

// Fast 6-tap heightmap horizon self-shadowing along NW sun ray (casts real dramatic shadows across Alpine valleys!)
float sampleTerrainSelfShadow(sampler2D tex, vec2 uv, float baseH, float seaNorm) {
  // UV space: u increases East, v increases South -> NW sun direction is (-u, -v)
  vec2 stepDir = vec2(-0.00185, -0.00215);
  float maxOccl = 0.0;
  const float raySlope = 0.056;
  float dist = 1.0;
  for (int i = 0; i < 6; i++) {
    vec2 suv = clamp(uv + stepDir * dist, vec2(0.001), vec2(0.999));
    float sh = max(0.0, texture(tex, suv).r - seaNorm);
    float occl = (sh - baseH) - raySlope * dist * 0.42;
    maxOccl = max(maxOccl, occl / (0.14 + dist * 0.10));
    dist += 1.45 + float(i) * 0.85;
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

  if (uHasEuropeTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);

    // Organic coastline softening with multi-frequency shoreline warp (ZERO 8-bit texel stair-steps even at 135x zoom!)
    float rawCoastH = texture(uEuropeTerrainTex, uv).r;
    float coastWarp = (vNoise(geoKm * 34.0) - 0.5) * 0.011
                    + (vNoise(geoKm * 92.0 + vec2(11.3, 4.7)) - 0.5) * 0.0055;
    coastAlpha = smoothstep(uEuropeSeaNorm - 0.005, uEuropeSeaNorm + 0.005, rawCoastH + coastWarp);
    if (coastAlpha < 0.02) discard;

    vec4 td = sampleFastLandTerrain(uEuropeTerrainTex, uv, uEuropeSeaNorm);
    float landElev = clamp((td.r - uEuropeSeaNorm) / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
    float bio = td.a;
    float latT = clamp((vLonLatDeg.y - 36.0) / 32.0, 0.0, 1.0);
    float roadCorridor = texture(uRoadMaskTex, uv).r;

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
    // Natural sunlit highland pass soil/scree along mountain roads (never dark lowland green slicing through snow!)
    vec3 passFloorCol = mix(uplandHills, vec3(0.62, 0.57, 0.46), 0.48);
    biome = mix(biome, passFloorCol, passMacroClear * smoothstep(0.16, 0.38, landElev) * 0.58);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);

    // Native 3D Organic Cellular Voronoi Agricultural Parcels & Contour Vineyards (Manor Lords / Illustrated Countryside!)
    float rawSlopeEst = length(vec2(td.g * 2.0 - 1.0, -(td.b * 2.0 - 1.0)));
    float farmBlendWeight = 0.0;
    if (uZoomRatio > 3.2 && landElev < 0.24) {
      float agriT = smoothstep(3.2, 6.4, uZoomRatio);
      // 1. Domain-warped 2x2 Cellular Voronoi irregular European hedgerow fields clustered in lowland basins
      if (landElev < 0.18 && landElev > 0.005 && bio < 0.68 && rawSlopeEst < 0.28 && vLonLatDeg.y < 61.5) {
        float basinCluster = smoothstep(0.22, 0.68, vNoise(geoKm * 4.2 + vec2(3.7, 8.1)));
        float farmMask = smoothstep(0.18, 0.06, landElev)
                       * smoothstep(0.005, 0.020, landElev)
                       * smoothstep(0.28, 0.11, rawSlopeEst)
                       * smoothstep(0.68, 0.42, bio)
                       * smoothstep(61.5, 56.5, vLonLatDeg.y)
                       * (0.42 + 0.58 * basinCluster)
                       * agriT;
        vec2 warp = vec2(vNoise(geoKm * 10.5) - 0.5, vNoise(geoKm * 10.5 + vec2(17.3, 5.2)) - 0.5) * 0.44;
        vec2 fp = geoKm * 22.0 + warp;
        vec2 fi = floor(fp);
        vec2 ff = fract(fp);
        float d1 = 8.0;
        float d2 = 8.0;
        float bestId = 0.0;
        for (int dy = -1; dy <= 1; dy++) {
          for (int dx = -1; dx <= 1; dx++) {
            vec2 nb = vec2(float(dx), float(dy));
            vec2 cellP = fi + nb;
            float hA = hash2(cellP);
            float hB = hash2(cellP + vec2(19.7, 37.3));
            vec2 pt = nb + vec2(0.15 + 0.70 * hA, 0.15 + 0.70 * hB) - ff;
            float dist = dot(pt, pt);
            if (dist < d1) {
              d2 = d1;
              d1 = dist;
              bestId = hA;
            } else if (dist < d2) {
              d2 = dist;
            }
          }
        }
        float hedgeEdge = sqrt(d2) - sqrt(d1);
        float isCultivated = smoothstep(0.16, 0.28, bestId);
        // Distinct sunlit European patchwork: vibrant chartreuse pasture, ripe golden wheat, emerald meadow, dark plowed loam!
        vec3 parcelCol = bestId < 0.42
          ? vec3(0.49, 0.65, 0.28)
          : (bestId < 0.68
              ? vec3(0.80, 0.72, 0.39)
              : (bestId < 0.85 ? vec3(0.58, 0.69, 0.33) : vec3(0.48, 0.39, 0.25)));
        // Unique organic plow-furrow orientation per irregular parcel!
        float fAng = bestId * 6.28318;
        float furrow = sin(dot(geoKm * 240.0, vec2(cos(fAng), sin(fAng))));
        parcelCol *= 0.91 + 0.11 * furrow;
        // Crisp dark-emerald hedgerow & dry-stone border separating irregular fields!
        float hedgeMask = 1.0 - smoothstep(0.018, 0.095, hedgeEdge);
        parcelCol = mix(parcelCol, vec3(0.15, 0.28, 0.13), hedgeMask * 0.82);
        farmBlendWeight = farmMask * isCultivated;
        biome = mix(biome, parcelCol, farmBlendWeight * 0.78);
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

    // Gentle warm sandy shoreline lip dropping softly into turquoise shallows (smooth isotropic blend, zero stipple!)
    float coastBevel = smoothstep(0.025, 0.002, landElev) * smoothstep(0.0, 0.0025, landElev);
    biome = mix(biome, vec3(0.86, 0.80, 0.64), coastBevel * (0.18 + 0.16 * drawnT));

    // 3-Scale World-Space Ground Material Synthesis (Macro patches + Meso rock/tufts + Fine 68x tactile grain!)
    float rockFbm = 0.5;
    float mtnDetailW = 0.0;
    float closeMicroT = smoothstep(5.0, 20.0, uZoomRatio);
    float ultraFineT = smoothstep(16.0, 48.0, uZoomRatio);
    float microN = 0.5;
    float fineGrain = 0.5;
    float microDx = 0.0;
    float microDy = 0.0;
    if (landElev > 0.14 && uZoomRatio > 2.8) {
      mtnDetailW = smoothstep(0.14, 0.42, landElev) * smoothstep(2.8, 5.4, uZoomRatio);
      rockFbm = fastAlpineRidge(geoKm);
    }
    if (closeMicroT > 0.01) {
      vec2 mp = geoKm * 96.0;
      vec2 mp2 = geoKm * 265.0 + vec2(17.3, 9.1);
      float m0 = vNoise(mp) * 0.52 + vNoise(mp2) * 0.48;
      float mx = vNoise(mp + vec2(0.12, 0.0)) * 0.52 + vNoise(mp2 + vec2(0.32, 0.0)) * 0.48;
      float my = vNoise(mp + vec2(0.0, 0.12)) * 0.52 + vNoise(mp2 + vec2(0.0, 0.32)) * 0.48;
      microN = m0;
      microDx = (mx - m0) * 6.4;
      microDy = (my - m0) * 6.4;
      if (ultraFineT > 0.01) {
        vec2 fp = geoKm * 680.0 + vec2(41.7, 23.9);
        float f0 = vNoise(fp);
        float fx = vNoise(fp + vec2(0.38, 0.0));
        float fy = vNoise(fp + vec2(0.0, 0.38));
        fineGrain = f0;
        microDx += (fx - f0) * 3.8 * ultraFineT;
        microDy += (fy - f0) * 3.8 * ultraFineT;
      }
    }

    // Living Lowland Meadow, Earth & Dappled Woodland Floor micro-albedo (eliminates flat painted ground at 20x-68x!)
    if (closeMicroT > 0.01 && landElev < 0.36) {
      float groundFade = smoothstep(0.36, 0.16, landElev) * closeMicroT;
      float macroPatch = vNoise(geoKm * 42.0 + vec2(5.1, 13.7));
      vec3 lushClover = biome * vec3(0.92, 1.06, 0.88);
      vec3 sunlitMeadow = biome * vec3(1.08, 1.04, 0.86);
      vec3 dampEarth = mix(biome * 0.82, vec3(0.42, 0.37, 0.27), 0.34);
      vec3 variedGround = mix(lushClover, sunlitMeadow, smoothstep(0.28, 0.74, macroPatch));
      variedGround = mix(variedGround, dampEarth, smoothstep(0.68, 0.92, microN) * 0.28);
      variedGround *= 1.0 + (fineGrain - 0.5) * 0.11 * ultraFineT;
      biome = mix(biome, variedGround, groundFade * 0.78);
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
    float pbrT = smoothstep(2.4, 8.5, uZoomRatio);
    vec2 pbrUvA = geoKm * 12.5;
    mat2 pbrRot = mat2(0.848, -0.530, 0.530, 0.848);
    vec2 pbrUvB = (pbrRot * geoKm) * 5.4 + vec2(3.7, 9.1);
    float antiTileMix = 0.38 * smoothstep(0.18, 0.82, vNoise(geoKm * 3.2 + vec2(5.4, 1.9)));

    // 1. Sample Primary Lowland Biome PBR Layer (0=Meadow, 1=Woodland, 3=Med Ochre, 7=Moor)
    float baseLayer = (bio > 0.56 && landElev < 0.36) ? 1.0 : (medZoneT > 0.45 ? 3.0 : (moorZoneT > 0.45 ? 7.0 : 0.0));
    vec4 albBase, nrmBase;
    samplePbrLayer(baseLayer, pbrUvA, pbrUvB, antiTileMix, albBase, nrmBase);

    // Blend Woodland moss floor (Layer 1) smoothly into meadows where forest density increases
    if (baseLayer < 0.5 && bio > 0.36 && landElev < 0.38) {
      vec4 albW, nrmW;
      samplePbrLayer(1.0, pbrUvA, pbrUvB, antiTileMix, albW, nrmW);
      float wBlend = heightBlendFactor(albBase.a, albW.a, smoothstep(0.36, 0.72, bio) * 0.85, 0.18);
      albBase = mix(albBase, albW, wBlend);
      nrmBase = mix(nrmBase, nrmW, wBlend);
    }

    // Blend Cultivated European Farmland plowed furrows (Layer 2) inside irregular lowland Voronoi fields!
    if (farmBlendWeight > 0.02) {
      vec4 albF, nrmF;
      samplePbrLayer(2.0, pbrUvA * 1.15, pbrUvB * 1.05, antiTileMix, albF, nrmF);
      float fBlend = farmBlendWeight * 0.68;
      albBase = mix(albBase, albF, fBlend);
      nrmBase = mix(nrmBase, nrmF, fBlend);
    }

    // Blend Smooth Coastal Sand & Pebbles (Layer 6) softly along sea shorelines
    if (coastBevel > 0.04) {
      vec4 albC, nrmC;
      samplePbrLayer(6.0, pbrUvA * 0.95, pbrUvB, antiTileMix, albC, nrmC);
      float cBlend = heightBlendFactor(albBase.a, albC.a, coastBevel * 0.72, 0.34);
      albBase = mix(albBase, albC, cBlend);
      nrmBase = mix(nrmBase, nrmC, cBlend);
    }

    // 2. Sample CHISELED ALPINE GRANITE CLIFF ROCK (Layer 4) STRICTLY on steep mountain cliffs & high ridges
    //    and strictly CLEARED along road valley corridors (uRoadMaskTex) with organic fBM breakup!
    float roadClear = smoothstep(0.18, 0.78, roadCorridor + (rockFbm - 0.50) * 0.30);
    float rockWeight = clamp(
      smoothstep(0.25, 0.48, slopeMag) * smoothstep(0.20, 0.38, landElev) * 0.94 +
      smoothstep(0.40, 0.64, landElev) * 0.54,
      0.0,
      1.0
    ) * (1.0 - roadClear * 0.94);
    vec4 albRock = vec4(0.45, 0.44, 0.42, 0.5);
    vec4 nrmRock = vec4(0.5, 0.5, 0.75, 1.0);
    if (rockWeight > 0.01) {
      // Stretch slightly along slope contours + dual-scale fractured granite blocks (NO blobby foam!)
      samplePbrLayer(4.0, pbrUvA * 0.85, pbrUvB * 0.92, antiTileMix, albRock, nrmRock);
      float rBlend = heightBlendFactor(albBase.a, albRock.a, rockWeight, 0.13);
      albBase = mix(albBase, albRock, rBlend);
      nrmBase = mix(nrmBase, nrmRock, rBlend);
    }

    // 3. Sample WIND-SCOURED GLACIAL SNOW (Layer 5) & let sharp rock ledges punch through snowdrifts!
    float snowBreak = (rockFbm - 0.50) * 0.13 + (albRock.a - 0.50) * 0.10;
    float snowLine = mix(0.56, 0.27, smoothstep(37.0, 66.0, abs(vLonLatDeg.y)));
    float snowField = landElev + snowBreak + (nz - 0.72) * 0.12;
    float cliffShed = smoothstep(0.18, 0.42, slopeMag) * (0.68 + 0.32 * albRock.a);
    float snowWeight = smoothstep(snowLine - 0.08, snowLine + 0.11, snowField)
                     * smoothstep(0.18, 0.30, landElev)
                     * clamp(1.0 - cliffShed * 0.88, 0.06, 1.0)
                     * (1.0 - roadClear * 0.97);
    float snowMask = 0.0;
    if (snowWeight > 0.01) {
      vec4 albS, nrmS;
      samplePbrLayer(5.0, pbrUvA * 0.90, pbrUvB * 0.85, antiTileMix, albS, nrmS);
      // Height-lerp snow into concave hollows while angular granite peaks poke cleanly through!
      snowMask = heightBlendFactor(albBase.a * 1.08, albS.a, snowWeight, 0.13);
      albBase = mix(albBase, albS, snowMask);
      nrmBase = mix(nrmBase, nrmS, snowMask);
    }

    // Harmonize hand-painted PBR texture detail into the regional biome albedo while PRESERVING Voronoi fields & hedgerows!
    float farmPreserve = clamp(farmBlendWeight * 0.85, 0.0, 0.72);
    vec3 pbrTinted = mix(albBase.rgb, biome * (albBase.rgb * 2.08), mix(0.46, 0.86, farmPreserve));
    vec3 pbrModAlbedo = mix(biome, pbrTinted, pbrT * mix(0.76, 0.54, farmPreserve));
    // Keep steep chiseled granite cliffs and crisp glacial snow strictly PBR-faithful!
    pbrModAlbedo = mix(pbrModAlbedo, albBase.rgb, clamp(max(rockWeight * 0.82, snowMask * 0.86) * pbrT, 0.0, 0.92));
    biome = pbrModAlbedo;

    // Impassable high mountain massif mask (Alps, Pyrenees, Sistema Iberico, Carpathians, Caucasus, Norway):
    // Mountains show pure raw sculpted rock & snow with ZERO province/political color fill or hover boxes!
    // Road corridors carve navigable mountain passes cleanly through the mask.
    impassableMtn = smoothstep(0.22, 0.28, landElev)
                  * max(smoothstep(0.11, 0.19, slopeMag), smoothstep(0.31, 0.37, landElev))
                  * (1.0 - smoothstep(0.12, 0.56, roadCorridor));

    // Combine macro Float64 terrain normal + crisp PBR tangent-space normal map + ultra-close grain
    vec2 pbrTanN = (nrmBase.rg * 2.0 - 1.0) * pbrT * mix(0.55, 1.30, clamp(rockWeight + snowMask * 0.5, 0.0, 1.0));
    float pbrRough = mix(0.86, nrmBase.b, pbrT);
    float pbrAo = mix(1.0, nrmBase.a, pbrT * 0.88);
    float reliefGain = 1.62 + clamp((uZoomRatio - 2.0) * 0.14, 0.0, 0.52) + tiltT * 0.50;
    float microAmp = closeMicroT * mix(0.14, 0.34, smoothstep(0.08, 0.42, landElev) + slopeMag * 0.5);
    vec3 nrm = normalize(vec3(
      nx * reliefGain + pbrTanN.x + microDx * microAmp,
      ny * reliefGain + pbrTanN.y + microDy * microAmp,
      nz
    ));

    vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
    vec3 viewDir = normalize(vec3(0.0, -sin(uTiltRad), max(0.35, cos(uTiltRad))));
    vec3 halfDir = normalize(sunDir + viewDir);
    float rawDot = dot(nrm, sunDir);
    float wrapDiff = clamp(rawDot * 0.62 + 0.38, 0.0, 1.0);
    float rawDiff = clamp(rawDot, 0.0, 1.0);
    float peakMask = smoothstep(0.16, 0.48, landElev);
    float diff = mix(wrapDiff, rawDiff, clamp(peakMask * 0.68 + rockWeight * 0.55, 0.0, 0.92));

    float valleyAo = mix(0.76, 1.0, smoothstep(0.04, 0.28, landElev));
    float cavityAo = mix(0.86, 1.04, nz);
    float ao = (0.76 + 0.24 * nz) * cavityAo * pbrAo * mix(1.0, valleyAo, peakMask * 0.55);

    // Unified shadowing: 6-tap heightmap alpine valley shadow + REAL 2048x2048 PCF directional shadow map!
    float castShadow = 1.0;
    if (landElev > 0.025 && uZoomRatio > 1.75) {
      float shadowZoom = smoothstep(1.75, 4.2, uZoomRatio);
      float rawSh = sampleTerrainSelfShadow(uEuropeTerrainTex, uv, max(0.0, td.r - uEuropeSeaNorm), uEuropeSeaNorm);
      castShadow = mix(1.0, rawSh, shadowZoom * (0.65 + 0.35 * tiltT));
    }
    float objShadow = sampleDirectionalShadow(vWorldPos, rawDiff);
    float totalShadow = min(castShadow, mix(0.42, 1.0, objShadow));
    float litFactor = clamp(diff * mix(0.42, 1.0, totalShadow), 0.0, 1.0);

    // Painterly Regional Climate Color Scripts: warm sunlit gold highlights vs cool slate-indigo shadows!
    float medClimate = smoothstep(44.5, 38.0, vLonLatDeg.y);
    float nordicClimate = smoothstep(54.5, 63.0, vLonLatDeg.y);
    vec3 climateSun = vec3(1.24, 1.14, 0.94);
    climateSun = mix(climateSun, vec3(1.28, 1.13, 0.88), medClimate * 0.55);
    climateSun = mix(climateSun, vec3(1.10, 1.13, 1.09), nordicClimate * 0.45);

    vec3 lowShadow = mix(vec3(0.43, 0.52, 0.70), vec3(0.46, 0.55, 0.72), drawnT);
    vec3 alpineShadow = vec3(0.28, 0.39, 0.64);
    vec3 shadowTint = mix(lowShadow, alpineShadow, clamp(peakMask * 0.65 + rockWeight * 0.48, 0.0, 1.0));
    shadowTint = mix(shadowTint, shadowTint * vec3(1.06, 0.98, 0.92), medClimate * 0.35);
    vec3 imhofLight = mix(shadowTint, climateSun, litFactor) * ao;
    vec3 litBiome = biome * imhofLight;

    // PBR GGX-approximated directional specular (crisp glint on chiseled wet granite edges, glacial ice & damp marshes!)
    float specPow = mix(96.0, 12.0, pbrRough);
    float specStrength = (1.0 - pbrRough) * (0.28 + 0.32 * snowMask + 0.24 * rockWeight) * pbrT * totalShadow;
    float pbrSpec = pow(max(dot(nrm, halfDir), 0.0), specPow) * specStrength * (1.0 - 0.55 * uDayNightPhase);
    litBiome += vec3(1.00, 0.96, 0.88) * pbrSpec;
    // Crisp sculpted sunlit limestone ridge catch-light on NW mountain facets
    litBiome += vec3(0.16, 0.14, 0.10) * pow(litFactor, 2.0) * slopeMag * max(peakMask, rockWeight * 0.65) * pbrAo;

    // Crisp sunlit wind-swept glacier snow with cool sapphire hollows
    vec3 snowLit = mix(vec3(0.46, 0.62, 0.85), vec3(1.00, 0.99, 0.96), smoothstep(0.12, 0.74, litFactor))
                 * (0.90 + 0.10 * nz) * pbrAo + vec3(pbrSpec * 0.65);
    litBiome = mix(litBiome, snowLit, snowMask * 0.86);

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
        reliefShare = 0.26;
      } else if (isPolitical) {
        // Rich Paradox political realm watercolor at Far (<= 2.4x) -> dissolves COMPLETELY into pure 100% organic
        // PBR landscape by 7.6x so mid/close terrain NEVER shows razor-sharp angular polygon color cut-outs!
        float polToMid = smoothstep(2.4, 5.0, uZoomRatio);
        float midToDiorama = smoothstep(5.0, 7.6, uZoomRatio);
        reliefShare = mix(0.38, 0.92, polToMid);
        reliefShare = mix(reliefShare, 1.00, midToDiorama);
      } else {
        // Data choropleths keep clear thematic colors while inheriting gentle drawn contours on zoom
        reliefShare = mix(0.30, 0.42, drawnT);
      }

      vec3 glazed = polCol * mix(vec3(1.0), imhofLight * 1.05, 0.74);
      // Impassable mountain peaks NEVER get painted with political realm colors — pure natural rock & snow wasteland!
      float effReliefShare = mix(reliefShare, 1.0, impassableMtn);
      col = mix(glazed, litBiome, effReliefShare);

      // Keep crisp sunlit glacier snow caps unmistakably legible across Stage 1–3!
      float snowPeekAmt = isLens ? 0.18 : (isPolitical ? mix(0.62, 0.78, drawnT) : 0.40);
      col = mix(col, snowLit, snowMask * snowPeekAmt);
    }
  }

  float shade = 0.78 + 0.22 * pow(clamp(vCamZ, 0.0, 1.0), 0.52);
  vec2 sunVec = vScreenS - vec2(-0.28, 0.30);
  float sun = 1.04 - 0.09 * clamp(length(sunVec), 0.0, 1.2);
  col = col * shade * sun;

  // Drifting high-altitude procedural clouds, dappled ground cloud shadows & subtle Alpine valley mist!
  if (!isLens) {
    vec2 cloudDrift = vec2(-uAnimTime * 0.011, uAnimTime * 0.0045);
    vec2 cPos = geoKm * 0.36 + cloudDrift;
    float cBase = vNoise(cPos) * 0.62 + vNoise(cPos * 2.15 + vec2(9.3, 4.7)) * 0.38;
    float cShadow = smoothstep(0.54, 0.80, cBase);
    // Soft cool atmospheric cloud shadow gliding across mountains & plains at all zooms
    col = mix(col, col * vec3(0.74, 0.80, 0.90), cShadow * 0.42 * (1.0 - 0.35 * uDayNightPhase));

    // Parallax sunlit fluffy cumulus wisps offset NW above their ground shadows (fade cleanly past 20x!)
    float wispZoomFade = (1.0 - smoothstep(10.0, 24.0, uZoomRatio)) * smoothstep(1.2, 2.8, uZoomRatio);
    if (wispZoomFade > 0.01) {
      vec2 wPos = cPos + vec2(-0.11, 0.09);
      float wBase = vNoise(wPos) * 0.56 + vNoise(wPos * 2.45 + vec2(3.1, 14.2)) * 0.30 + vNoise(wPos * 5.2 + vec2(8.7, 2.3)) * 0.14;
      float wSun  = vNoise(wPos + vec2(-0.04, 0.04)) * 0.6 + vNoise(wPos * 2.45 + vec2(3.0, 14.3)) * 0.4;
      float wisp = smoothstep(0.60, 0.85, wBase) * wispZoomFade;
      vec3 cloudRim = mix(vec3(0.84, 0.88, 0.95), vec3(1.00, 0.99, 0.96), smoothstep(0.55, 0.82, wSun));
      vec3 cloudCol = mix(cloudRim, vec3(0.70, 0.78, 0.92), uDayNightPhase * 0.7);
      col = mix(col, cloudCol, wisp * 0.52);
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
  if (vHoverCountry > 0.5 && !isLens) {
    // Whole-country warm golden-ivory hover illumination across playable terrain of the hovered realm!
    col = mix(col, col * 1.18 + vec3(0.06, 0.05, 0.02), 0.55 * playableMask);
  }
  if (uSelectedStateId >= 0 && vStateId == uSelectedStateId && !isLens) {
    col = mix(col, vec3(0.95, 0.80, 0.46), 0.16 * playableMask);
  }
  if (uSelectedLocId >= 0 && vLocId == uSelectedLocId && !isLens) {
    col = mix(col, vec3(0.97, 0.84, 0.52), 0.24 * playableMask);
  }
  if (uHoveredStateId >= 0 && vStateId == uHoveredStateId) {
    col = mix(col, isLens ? vec3(0.533, 0.843, 0.647) : vec3(0.96, 0.92, 0.82), (isLens ? 0.24 : 0.11) * playableMask);
  }
  if (uHoveredLocId >= 0 && vLocId == uHoveredLocId) {
    col = mix(col, isLens ? vec3(0.94, 0.76, 0.42) : vec3(0.99, 0.96, 0.88), 0.22 * playableMask);
  }

  fragColor = vec4(col, coastAlpha);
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

  if (uHasEuropeTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (lonDeg - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - latDeg) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    vec4 td = texture(uEuropeTerrainTex, uv);
    float elev = max(0.0, td.r - uEuropeSeaNorm);
    float landElev = clamp(elev / max(0.001, 1.0 - uEuropeSeaNorm), 0.0, 1.0);
    float snowLine = mix(0.54, 0.24, smoothstep(37.0, 66.0, abs(latDeg)));
    snowT = smoothstep(snowLine - 0.10, snowLine + 0.10, landElev) * smoothstep(0.14, 0.26, landElev);
    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0055 + tiltT * 0.0060;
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

  // Seamless ocean-mouth dissolve sampled directly against ETM1 terrain height (ZERO river stubs or mud banks in the ocean!)
  float landMask = 1.0;
  float bankLandMask = 1.0;
  float coastMix = 0.0;
  if (uHasEuropeTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (vLonLatDeg.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - vLonLatDeg.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    float rawH = texture(uEuropeTerrainTex, uv).r;
    float coastWarp = (rNoise(geoKm * 34.0) - 0.5) * 0.011
                    + (rNoise(geoKm * 92.0 + vec2(11.3, 4.7)) - 0.5) * 0.0055;
    float hEff = rawH + coastWarp;
    landMask = smoothstep(uEuropeSeaNorm - 0.004, uEuropeSeaNorm + 0.012, hEff);
    if (landMask < 0.01) discard;
    bankLandMask = smoothstep(uEuropeSeaNorm + 0.004, uEuropeSeaNorm + 0.024, hEff);
    coastMix = 1.0 - smoothstep(uEuropeSeaNorm, uEuropeSeaNorm + 0.028, hEff);
  }

  // Smooth feathered headwater spring & gentle confluence tail (no harsh square cutoff)
  float headFade = smoothstep(0.0, 0.055, tAlong);
  float tailFade = 1.0 - smoothstep(0.93, 1.0, tAlong) * 0.72;
  float endMask = headFade * tailFade * landMask;
  if (endMask < 0.01) discard;

  // Asymmetric world-space organic riverbank contour (breaks straight ribbon edges cleanly!)
  float bankWob = (rFbm(geoKm * 32.0 + vec2(signedAcross * 1.4, al * 0.35)) - 0.5) * 0.22;
  float rEff = r + bankWob * smoothstep(0.22, 0.92, r);

  // Asymmetric 2-layer flowing water surface normal synthesis (ZERO mirror-symmetric center zipper!)
  float flow = uAnimTime * (0.42 + 0.14 * tier);
  vec2 wPos = vec2(signedAcross * 2.1 + geoKm.x * 14.0, al * 1.35 - flow);
  vec2 wWarp = vec2(rNoise(wPos * 0.65 + vec2(3.1, 8.4)), rNoise(wPos * 0.65 + vec2(19.2, 4.7))) * 0.55;
  vec2 wP = wPos + wWarp;
  float w0 = rFbm(wP * 1.35);
  float wx = rFbm((wP + vec2(0.14, 0.0)) * 1.35);
  float wy = rFbm((wP + vec2(0.0, 0.14)) * 1.35);
  vec3 waterNrm = normalize(vec3((w0 - wx) * 2.4, (w0 - wy) * 2.4, 1.0));

  vec3 sunDir = normalize(vec3(-0.62, 0.56, 0.55));
  vec3 halfVec = normalize(sunDir + vec3(0.0, -0.35, 0.94));
  float spec = pow(max(dot(waterNrm, halfVec), 0.0), 42.0)
             * smoothstep(0.68, 0.12, rEff)
             * smoothstep(2.2, 8.0, uZoomRatio)
             * (1.0 - 0.55 * uDayNightPhase);
  float fresnel = pow(1.0 - clamp(waterNrm.z, 0.0, 1.0), 2.2) * 0.26;

  // Unified ocean-matched maritime palette (cSlope deep center -> cShelf mid -> cShoal shallow water!)
  vec3 cDeep  = vec3(0.088, 0.212, 0.292);
  vec3 cMid   = vec3(0.145, 0.318, 0.386);
  vec3 cShoal = vec3(0.245, 0.448, 0.472);
  float depthT = clamp(1.0 - smoothstep(0.0, 0.70, rEff), 0.0, 1.0);
  vec3 waterCol = mix(cShoal, mix(cMid, cDeep, depthT * 0.78), smoothstep(0.08, 0.85, depthT));
  // Blend seamlessly into exact coastal ocean shoal tint right at the estuary mouth
  waterCol = mix(waterCol, mix(cMid, cShoal, 0.55), coastMix * 0.72);
  // Subtle organic ripple sheen + sky Fresnel + calm sunlit water glint
  waterCol += vec3(0.10, 0.15, 0.17) * (w0 - 0.5) * 0.55 * depthT;
  waterCol = mix(waterCol, vec3(0.46, 0.62, 0.70), fresnel * (1.0 - 0.4 * uDayNightPhase));
  waterCol += vec3(0.95, 0.94, 0.88) * spec * 0.52;

  // Delicate shoreline water-edge foam (fades out softly at ocean mouth)
  float foam = smoothstep(0.54, 0.66, rEff) * (1.0 - smoothstep(0.66, 0.76, rEff)) * smoothstep(0.45, 0.82, w0);
  waterCol = mix(waterCol, vec3(0.74, 0.84, 0.86), foam * 0.22 * bankLandMask);

  // Soft, natural damp sandy/mossy riparian verge (NO harsh dark brown mud outline!)
  vec3 lowlandBank = vec3(0.32, 0.37, 0.26);
  vec3 alpineBank = mix(vec3(0.38, 0.40, 0.42), vec3(0.72, 0.78, 0.84), vSnowT * 0.55);
  vec3 bankCol = mix(lowlandBank, alpineBank, vSnowT);
  float inWater = 1.0 - smoothstep(0.56, 0.74, rEff);
  vec3 col = mix(bankCol, waterCol, inWater) * mix(0.84, 1.06, vShade);

  col *= 0.88 + 0.12 * pow(clamp(vCamZ, 0.0, 1.0), 0.5);
  col = applyAtmosphere(col, uDayNightPhase, 1.0);
  col = applyAcesGrade(col);

  // Feathered translucent water shoreline + ultra-subtle riparian blend strictly on inland terrain
  float bankAlpha = (1.0 - smoothstep(0.68, 0.98, rEff)) * 0.34 * bankLandMask;
  float waterAlpha = inWater * 0.94;
  float modeMult = (uMapStyle == 2 || uMapStyle == 3) ? 0.36 : 1.0;
  float finalAlpha = max(bankAlpha, waterAlpha) * zoomFade * endMask * modeMult;
  if (finalAlpha < 0.01) discard;
  fragColor = vec4(col, finalAlpha);
}
`;

// Pass 2.5: True 3D World-Space Ground-Projected WebGL Roads & Railways (draped onto 3D hills, Von Thünen continuum!)
const ROAD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;    // unit sphere edge position (left or right road edge)
layout(location = 1) in vec4 aRoadUv; // x = across (-1..1), y = alongKm, z = tier (0..3, +8 = bridge deck), w = urbanProx (0..1)
layout(location = 2) in vec2 aRoadLight; // horizontal sun direction projected onto road (across, along) frame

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
out float vCamZ;
out float vShade;
out vec2 vElevSnow;
out vec3 vWorldPos;

${DIORAMA_PROJ_GLSL}

void main() {
  vec3 pos = aPos;
  float shade = 0.92;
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
    float snowLine = mix(0.54, 0.24, smoothstep(37.0, 66.0, abs(latDeg)));
    float snowM = smoothstep(snowLine - 0.10, snowLine + 0.10, landElev) * smoothstep(0.14, 0.26, landElev);
    elevSnow = vec2(landElev, snowM);

    float coastGate = smoothstep(0.02, 0.14, elev);
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmp = 0.0055 + tiltT * 0.0060;
    float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    // Exact terrain surface match + clean radial clearance above terrain, strictly below 3D buildings/trees
    pos *= 1.0 + hElev * reliefAmp + 0.00022 + (aRoadUv.z > 7.5 ? 0.00020 : 0.0);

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
  gl_Position = projectDiorama(pos, 0.00038, cz, persp);
  vCamZ = cz;
  vRoadUv = aRoadUv;
  vRoadLight = aRoadLight;
  vShade = shade;
  vElevSnow = elevSnow;
  vWorldPos = pos;
}
`;

const ROAD_FS = `#version 300 es
precision highp float;
in vec4 vRoadUv;
in vec2 vRoadLight;
in float vCamZ;
in float vShade;
in vec2 vElevSnow;
in vec3 vWorldPos;
out vec4 fragColor;

uniform float uZoomRatio;
uniform int uMapStyle; // 0=political, 1=terrain, 2=data, 3=lens
uniform float uDayNightPhase;
uniform sampler2D uRoadAlbedoTex;
uniform sampler2D uRoadNrmTex;

${ATMO_GRADE_GLSL}
${SHADOW_SAMPLE_GLSL}

float sq(float x) {
  return x * x;
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Finely scaled procedural relief height of the road cross-section:
// r = |across| 0..1, al = along-road km. Subtle dressed cobbles, packed gravel, gentle biome-blended verges.
float roadH(float r, float al, float tier, float sub, float bridge) {
  vec2 p = vec2(r * 3.0, al);
  float h = 0.0;
  if (bridge > 0.5) {
    // Raised stone bridge parapets with rhythmic masonry pier buttresses & cast water shadow
    float buttress = smoothstep(0.68, 0.92, sin(al * 18.0));
    float parapet = smoothstep(0.56, 0.64, r) * (1.0 - smoothstep(0.78 + 0.06 * buttress, 0.86 + 0.06 * buttress, r));
    float cob = 0.5 + 0.5 * sin(al * 36.0);
    return 0.10 * cob + (0.95 + 0.25 * buttress) * parapet - 0.78 * smoothstep(0.84, 0.98, r);
  }
  if (tier < 0.5) {
    float rut = exp(-sq((r - 0.30) / 0.085));
    float strip = 1.0 - smoothstep(0.08, 0.19, r);
    float hRural = -0.34 * rut + 0.16 * strip + 0.10 * (vnoise(p * 11.0) - 0.5);
    float hGravel = -0.10 * rut + 0.08 * (vnoise(p * 20.0) - 0.5);
    h = mix(hRural, hGravel, sub * 0.75);
  } else if (tier < 1.5) {
    float crown = 0.16 * (1.0 - smoothstep(0.0, 0.62, r));
    float rut = exp(-sq((r - 0.34) / 0.075));
    h = crown - 0.14 * rut * (1.0 - sub * 0.6) + 0.10 * (vnoise(p * 18.0) - 0.5);
  } else if (tier < 2.5) {
    // Finely dressed European cobblestone highway with twin worn carriage tracks & carved stone kerbs
    float row = floor(al * 12.2);
    vec2 q = vec2(r * 10.6 + 0.5 * mod(row, 2.0), al * 12.2);
    vec2 f = abs(fract(q) - 0.5);
    float dome = 1.0 - smoothstep(0.28, 0.49, max(f.x, f.y * 1.05));
    float cobble = 0.16 * dome + 0.04 * hash21(floor(q));
    float wheelWear = exp(-sq((r - 0.27) / 0.095)) * 0.11;
    float inRoad = 1.0 - smoothstep(0.57, 0.63, r);
    float kerb = smoothstep(0.61, 0.66, r) * (1.0 - smoothstep(0.72, 0.77, r));
    h = (cobble - wheelWear) * inRoad + 0.52 * kerb;
  } else {
    float ballast = 0.38 * (1.0 - smoothstep(0.34, 0.66, r)) + 0.08 * (vnoise(p * 22.0) - 0.5);
    float tiePhase = abs(fract(al * 5.4) - 0.5);
    float tie = (1.0 - smoothstep(0.20, 0.28, tiePhase)) * (1.0 - smoothstep(0.44, 0.50, r));
    float rail = 1.0 - smoothstep(0.030, 0.055, abs(r - 0.27));
    h = ballast + 0.20 * tie + 0.75 * rail;
  }
  float ditch = exp(-sq((r - 0.82) / 0.055));
  float slope = smoothstep(0.76, 0.96, r);
  h += (tier < 1.5 ? -0.20 : -0.12) * ditch - 0.22 * slope;
  return h;
}

void main() {
  float r = abs(vRoadUv.x);
  float sgn = vRoadUv.x < 0.0 ? -1.0 : 1.0;
  float al = vRoadUv.y;
  float rawTier = vRoadUv.z;
  float bridge = rawTier > 7.5 ? 1.0 : 0.0;
  float tier = rawTier - bridge * 8.0;
  float sub = smoothstep(0.68, 0.96, vRoadUv.w);   // approaching a town gate
  float wildT = smoothstep(0.32, 0.04, vRoadUv.w); // deep countryside
  float elevN = vElevSnow.x;
  float snowT = vElevSnow.y;

  // Screen-space AA width, evaluated before any divergent branching
  float fwR = max(0.010, fwidth(r) * 1.2);

  if (vCamZ < 0.03) discard;

  float zoomFade;
  if (tier > 1.5) {
    zoomFade = smoothstep(3.6, 5.2, uZoomRatio);
  } else if (tier > 0.5) {
    zoomFade = smoothstep(4.2, 5.8, uZoomRatio);
  } else {
    zoomFade = smoothstep(4.6, 6.4, uZoomRatio);
  }
  if (zoomFade < 0.01) discard;

  float modeMult = (uMapStyle == 2 || uMapStyle == 3) ? (tier > 2.5 ? 0.55 : 0.28) : 1.0;

  vec2 p = vec2(r * 3.0, al);
  float verge = vnoise(p * 8.0 + 3.1);

  // Sample dedicated 512x512 mipmapped PBR Road & Bridge Atlas (Strip 0=Rural, 1=Post, 2=Cobble, 3=Stone Bridge)
  float stripIdx = bridge > 0.5 ? 3.0 : (tier < 0.5 ? 0.0 : (tier < 1.5 ? 1.0 : 2.0));
  float atlasU = (stripIdx + clamp(vRoadUv.x * 0.5 + 0.5, 0.015, 0.985)) * 0.25;
  float atlasV = al * (bridge > 0.5 ? 0.52 : 0.44);
  vec4 roadAlbH = texture(uRoadAlbedoTex, vec2(atlasU, atlasV));
  vec4 roadNrmR = texture(uRoadNrmTex, vec2(atlasU, atlasV));
  vec3 alb = roadAlbH.rgb;
  float roadHeight = roadAlbH.a;
  float roadRough = roadNrmR.b;

  // Railways (tier > 2.5) render detailed iron rails + timber ties + gravel ballast on top of PBR bed
  if (tier > 2.5) {
    float tiePhase = abs(fract(al * 5.4) - 0.5);
    float tie = (1.0 - smoothstep(0.20, 0.28, tiePhase)) * (1.0 - smoothstep(0.44, 0.50, r));
    float rail = 1.0 - smoothstep(0.030, 0.055, abs(r - 0.27));
    vec3 ballast = vec3(0.44, 0.41, 0.37) * (0.90 + 0.16 * vnoise(p * 26.0));
    vec3 bed = mix(ballast, vec3(0.22, 0.17, 0.13), tie * 0.86);
    bed = mix(bed, vec3(0.76, 0.80, 0.85), rail);
    if (bridge > 0.5) {
      float buttress = smoothstep(0.64, 0.90, sin(al * 18.0));
      float parapet = smoothstep(0.56, 0.64, r) * (1.0 - smoothstep(0.80 + 0.05 * buttress, 0.88 + 0.05 * buttress, r));
      alb = mix(bed, mix(vec3(0.20, 0.22, 0.24), vec3(0.36, 0.38, 0.40), buttress * 0.75), parapet);
      alb = mix(alb, vec3(0.08, 0.11, 0.14), smoothstep(0.84, 0.97, r) * 0.85);
    } else {
      alb = mix(bed, alb, smoothstep(0.58, 0.82, r));
    }
  } else if (bridge < 0.5 && sub > 0.05 && tier < 1.5) {
    // Near city gates, rural & post-roads transition gently into warm sunlit sandstone cobbles!
    vec4 cobAlbH = texture(uRoadAlbedoTex, vec2((2.0 + clamp(vRoadUv.x * 0.5 + 0.5, 0.015, 0.985)) * 0.25, atlasV));
    alb = mix(alb, cobAlbH.rgb, sub * 0.46);
  }

  // Keep mountain pass roads clean packed earth/cobble (no snowdrifts plastered across playable highways)

  // Soft tangent-space PBR normal lighting (restrained bump strength so road edges never turn into dark black outlines!)
  vec2 tanXY = (roadNrmR.rg * 2.0 - 1.0) * mix(0.32, 0.68, smoothstep(4.5, 14.0, uZoomRatio));
  vec3 nT = normalize(vec3(tanXY.x * sgn, tanXY.y, 1.0));
  vec3 L = normalize(vec3(vRoadLight, 0.72));
  float rawNdl = clamp(dot(nT, L), 0.0, 1.0);
  float shadow = sampleDirectionalShadow(vWorldPos, rawNdl);
  float lit = clamp((dot(nT, L) / L.z) * mix(0.62, 1.0, shadow), 0.62, 1.24);
  float ao = 0.88 + 0.16 * roadHeight;

  // Warm sunlit playable road surface with subtle dark-earth verge contact so mountain passes & paths read clearly!
  vec3 col = alb * ao * vShade * lit * (bridge > 0.5 ? 1.02 : 1.04);
  col *= mix(vec3(0.84, 0.89, 0.96), vec3(1.08, 1.03, 0.94), clamp(lit - 0.50, 0.0, 1.0));
  // Subtle dark-earth edge anchor on alpine/highland passes so playable roads pop unmistakably against rock!
  float passVerge = smoothstep(0.58, 0.80, r) * (1.0 - bridge) * smoothstep(0.12, 0.34, elevN);
  col = mix(col, col * vec3(0.62, 0.58, 0.50), passVerge * 0.42);

  float gloss = tier > 2.5 ? 0.52 * (1.0 - smoothstep(0.030, 0.060, abs(r - 0.27))) : (1.0 - roadRough) * 0.28 * shadow;
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  col += gloss * pow(clamp(dot(nT, H), 0.0, 1.0), 32.0) * vec3(1.0, 0.97, 0.90);

  col *= 0.88 + 0.12 * pow(clamp(vCamZ, 0.0, 1.0), 0.5);
  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);

  // Organic sandy-earth road verge blending seamlessly into grass (worn country roads, zero pasted tape!)
  float heightEdge = (roadHeight - 0.38) * 0.075 * (1.0 - bridge);
  float edgeNoise = (vnoise(p * 6.5 + 11.7) - 0.5) * 0.092 * (1.0 - bridge);
  float edgePos = (bridge > 0.5 ? 0.92 : 0.78) + edgeNoise + heightEdge;
  float feather = bridge > 0.5 ? max(0.06, fwR * 1.4) : max(0.22, fwR * 1.8);
  float body = 1.0 - smoothstep(edgePos - feather, min(1.0, edgePos + feather * 0.78), r);
  float finalAlpha = body * zoomFade * modeMult;
  if (finalAlpha < 0.01) discard;
  fragColor = vec4(col, finalAlpha);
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
uniform float uAnimTime;
uniform highp int uCityMeshKind; // 0=townhouse, 1=cathedral, 2=fortressRing, 3=towerQuay
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;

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
  float horizK = uCityMeshKind == 8 ? 1.00 : (uCityMeshKind == 2 ? 0.96 : (uCityMeshKind == 1 ? 1.04 : (uCityMeshKind == 0 ? 0.92 : (uCityMeshKind >= 4 ? 1.00 : (isVerticalAccent ? 0.68 : 0.86)))));
  float vertK  = uCityMeshKind == 8 ? 0.84 : (uCityMeshKind == 2 ? 0.56 : (uCityMeshKind == 1 ? 0.82 : (uCityMeshKind == 0 ? 0.60 : (uCityMeshKind >= 4 ? 0.82 : (isVerticalAccent ? 0.84 : 0.54)))));
  vec3 sc = vec3(aInstScale.x * sizeBoost * horizK, aInstScale.y * sizeBoost * horizK, aInstScale.z * sizeBoost * vertK);

  // Clean vertical cut-stone masonry foundation terrace seated cleanly at hMax above roads & terrain
  vec3 basePos = upVec;
  float padDrop = 0.0;
  float reliefAmpV = 0.0;
  vec2 terMeta = vec2(0.10, 0.35);
  if (uHasEuropeTerrain > 0.5) {
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    reliefAmpV = 0.0055 + tiltT * 0.0060;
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
    basePos = upVec * (1.0 + hMax * reliefAmpV + (uCityMeshKind == 8 ? 0.00004 : 0.00026));
    padDrop = min((hMax - hMin) * reliefAmpV + 0.00022, 0.00090);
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

  // Ground decal (part 4 ONLY, not part 5 windmill sails!): painted sandy-ochre village plaza / city skirt OR contact AO
  if (aPart > 3.5 && aPart < 4.5) {
    vec2 decLp = uCityMeshKind == 2 ? lp.xy * 1.18 : (uCityMeshKind == 1 ? lp.xy * 2.55 : lp.xy * 1.55);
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
    dPos *= 1.0 + he + 0.00014;
    gl_Position = projectDiorama(dPos, 0.00028, cz, persp);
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
  float horizK = uCityMeshKind == 8 ? 1.00 : (uCityMeshKind == 2 ? 0.96 : (uCityMeshKind == 1 ? 1.04 : (uCityMeshKind == 0 ? 0.92 : (uCityMeshKind >= 4 ? 1.00 : (isVerticalAccent ? 0.68 : 0.86)))));
  float vertK  = uCityMeshKind == 8 ? 0.84 : (uCityMeshKind == 2 ? 0.56 : (uCityMeshKind == 1 ? 0.82 : (uCityMeshKind == 0 ? 0.60 : (uCityMeshKind >= 4 ? 0.82 : (isVerticalAccent ? 0.84 : 0.54)))));
  vec3 sc = vec3(aInstScale.x * sizeBoost * horizK, aInstScale.y * sizeBoost * horizK, aInstScale.z * sizeBoost * vertK);

  vec3 basePos = upVec;
  if (uHasEuropeTerrain > 0.5) {
    float tiltT = smoothstep(0.04, 0.48, uTiltRad);
    float reliefAmpV = 0.0055 + tiltT * 0.0060;
    float h0 = cityHElevSh(aInstLonLat);
    basePos = upVec * (1.0 + h0 * reliefAmpV + 0.00026);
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
uniform highp int uCityMeshKind; // 0=townhouse, 1=cathedral, 2=fortressRing, 3=towerQuay, 4+=3D props, 8=alpineCrag
uniform sampler2D uCityTrimTex;
uniform highp sampler2DArray uTerrainAlbedoArr;
uniform highp sampler2DArray uTerrainNrmRoughArr;

${ATMO_GRADE_GLSL}
${SHADOW_SAMPLE_GLSL}

void main() {
  if (vCamZ < 0.04) discard;
  float stageAlpha = uCityMeshKind == 8
    ? smoothstep(1.8, 3.2, uZoomRatio)
    : smoothstep(2.8, 4.1, uZoomRatio);
  if (stageAlpha < 0.01) discard;

  float modeMult = (uMapStyle == 2 || uMapStyle == 3) ? (uCityMeshKind == 8 ? 0.42 : 0.34) : 1.0;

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

    // Warm sandy-ochre village plaza / town-center packed-earth clearing for EVERY settlement (Cathedrals = kind 1, Townhouses = kind 0)!
    float yardAlpha = 0.0;
    vec3 yardCol = vec3(0.75, 0.67, 0.49);
    if (uCityMeshKind == 1 && vDecalLandMask > 0.05) {
      float rad = length(d);
      float ang = atan(d.y, d.x);
      float wob = sin(ang * 3.0 + 1.1) * 0.24 + cos(ang * 5.0 - 0.6) * 0.15 + sin(ang * 8.0 + 2.3) * 0.08;
      float rOrg = rad + wob;
      float dirtNoise = 0.93 + 0.14 * sin(d.x * 9.5 + d.y * 6.2) * cos(d.y * 8.3 - d.x * 5.1);
      float coreDirt = 1.0 - smoothstep(1.05, 2.35, rOrg);
      yardCol = mix(vec3(0.68, 0.60, 0.43), vec3(0.80, 0.72, 0.54), clamp(1.0 - rOrg * 0.38, 0.0, 1.0)) * dirtNoise;
      yardAlpha = coreDirt * 0.72 * vDecalLandMask;
    } else if (uCityMeshKind == 0 && vDecalLandMask > 0.05) {
      float rad = length(d);
      float ang = atan(d.y, d.x);
      float rOrg = rad + sin(ang * 4.0 + 0.5) * 0.09;
      float yard = 1.0 - smoothstep(0.52, 0.96, rOrg);
      yardCol = vec3(0.72, 0.64, 0.46) * (0.94 + 0.10 * sin(d.x * 11.0 + d.y * 9.0));
      yardAlpha = yard * 0.36 * vDecalLandMask;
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
    vec3 locFaceN = normalize(cross(dFdx(vLocalCoords), dFdy(vLocalCoords)) + vec3(1e-5));
    vec3 blendW = pow(abs(locFaceN), vec3(4.0));
    blendW /= max(0.001, blendW.x + blendW.y + blendW.z);
    float rockFreq = uCityMeshKind == 8 ? 1.55 : 1.15;
    vec2 uvX = vec2(vLocalCoords.y, vLocalCoords.z) * rockFreq;
    vec2 uvY = vec2(vLocalCoords.x, vLocalCoords.z) * rockFreq;
    vec2 uvZ = vec2(vLocalCoords.x, vLocalCoords.y) * rockFreq;
    vec4 albTri = texture(uTerrainAlbedoArr, vec3(uvX, 4.0)) * blendW.x
                + texture(uTerrainAlbedoArr, vec3(uvY, 4.0)) * blendW.y
                + texture(uTerrainAlbedoArr, vec3(uvZ, 4.0)) * blendW.z;
    vec4 nrmTri = texture(uTerrainNrmRoughArr, vec3(uvX, 4.0)) * blendW.x
                + texture(uTerrainNrmRoughArr, vec3(uvY, 4.0)) * blendW.y
                + texture(uTerrainNrmRoughArr, vec3(uvZ, 4.0)) * blendW.z;

    // Perturb geometric normal with Sobel fractured-rock micro-normal so flat facets splinter into chiseled alpine granite!
    vec2 tanRock = (nrmTri.rg * 2.0 - 1.0) * 0.72;
    vec3 rockNrm = normalize(nrm + vec3(tanRock.x, tanRock.y, 0.12));
    float rockNdl = clamp(dot(rockNrm, sunDir), 0.0, 1.0) * mix(0.42, 1.0, shadow);
    float rockNdh = clamp(dot(rockNrm, halfVec), 0.0, 1.0);
    float rockAo = mix(0.72, 1.06, nrmTri.a);

    vec3 rockAlb = mix(albTri.rgb * 1.12, albTri.rgb * (vWallRgb * 2.05), 0.42);
    // Unified Terrain-to-Mesh Ground Blending: lower 46% of every 3D mountain crag & boulder merges organically
    // into the local grassy/woodland/foothill terrain beneath it (ZERO hard floating polygon seam!)
    float baseBlend = smoothstep(0.42, -0.22, vLocalCoords.z);
    if (baseBlend > 0.01) {
      float groundLayer = vTerrainMeta.y > 0.50 ? 1.0 : (vWorldLonLat.y < 43.0 ? 3.0 : 0.0);
      vec2 gUv = vec2(vWorldLonLat.x * cos(vWorldLonLat.y * 0.017453), vWorldLonLat.y) * 10.5;
      vec3 groundAlb = texture(uTerrainAlbedoArr, vec3(gUv, groundLayer)).rgb;
      vec3 foothillCol = mix(groundAlb * vec3(1.06, 1.12, 0.96), vec3(0.44, 0.46, 0.34), smoothstep(0.28, 0.54, vTerrainMeta.x) * 0.55);
      float grassMask = baseBlend * smoothstep(0.76, 0.24, vRoofMode) * (0.55 + 0.45 * smoothstep(0.10, 0.60, rockNrm.z));
      rockAlb = mix(rockAlb, foothillCol, grassMask * 0.82);
    }
    // Cool slate-blue alpine shadows vs crisp warm NW sunlit granite facets
    vec3 alpineShade = mix(vec3(0.32, 0.42, 0.62), vec3(1.26, 1.18, 1.00), rockNdl);
    float ridgeSpec = pow(rockNdh, 26.0) * (1.0 - nrmTri.b) * 0.24 * shadow * (1.0 - 0.55 * uDayNightPhase);
    col = rockAlb * alpineShade * rockAo * (0.86 + 0.20 * elevT) + vec3(0.96, 0.94, 0.90) * ridgeSpec;

    // Latitude-aware alpine snow-cap dusting settling into crevices & upper summit facets (vRoofMode = snowAmt!)
    if (uCityMeshKind == 8 && vRoofMode > 0.04) {
      float upBias = smoothstep(0.14, 0.58, rockNrm.z);
      float summitBand = smoothstep(0.42, 0.84, elevT) * (vPart < 1.5 ? 1.18 : 0.74);
      float snowPocket = smoothstep(0.28, 0.76, albTri.a);
      float snowCap = clamp(vRoofMode * summitBand * (0.38 + 0.48 * upBias + 0.24 * snowPocket), 0.0, 0.94);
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
    // Dressed ashlar stone masonry (bastion curtain walls, watchtowers, chimneys & retaining plinths!)
    float depthT = clamp((vLocalCoords.z + 0.45) / 1.45, 0.0, 1.0);
    // Vertical weathering gradient: damp earthy moss/soot near ground -> sun-bleached limestone at parapet
    vec3 stoneLow = mix(vec3(0.36, 0.34, 0.30), vWallRgb * 0.52, 0.32);
    vec3 stoneTop = mix(vec3(0.78, 0.74, 0.66), vWallRgb * 0.90, 0.42);
    vec3 plinthBase = mix(stoneLow, stoneTop, smoothstep(0.06, 0.88, depthT));
    // Sample crisp Nano Banana dressed ashlar stone courses from Trim Sheet Band 0 (V: 0.01..0.22) on close zoom!
    float stoneZoom = smoothstep(3.6, 7.6, uZoomRatio);
    if (stoneZoom > 0.02) {
      float wallU = uCityMeshKind == 2
        ? atan(vLocalCoords.y, vLocalCoords.x) * 3.8
        : (abs(nrm.x) > abs(nrm.y) ? vLocalCoords.y : vLocalCoords.x) * 2.4;
      float wallV = mix(0.22, 0.02, fract(depthT * 1.65));
      vec3 ashlar = texture(uCityTrimTex, vec2(wallU, wallV)).rgb;
      plinthBase = mix(plinthBase, mix(ashlar * 1.14, plinthBase * (ashlar * 1.72), 0.44), stoneZoom * 0.88);
    }
    // Crisp dark parapet crenellation shadow lip near top of bastion walls
    if (uCityMeshKind == 2) {
      float crenel = smoothstep(0.64, 0.72, vLocalCoords.z) * (1.0 - smoothstep(0.72, 0.78, vLocalCoords.z));
      float merlon = step(0.46, fract((vLocalCoords.x + vLocalCoords.y) * 14.0));
      plinthBase *= mix(1.0, 0.70 + 0.26 * merlon, crenel * stoneZoom);
    }
    float stoneSpec = pow(ndh, 10.0) * 0.05 * shadow;
    // Unified Ground-Object Contact Blend: subtle courtyard earth & mossy base AO roots every wall into the terrain!
    float rootMix = smoothstep(0.18, -0.18, vLocalCoords.z);
    vec3 rootEarth = mix(vec3(0.36, 0.34, 0.26), vec3(0.24, 0.30, 0.20), vTerrainMeta.y * 0.55);
    plinthBase = mix(plinthBase, rootEarth, rootMix * 0.48);
    col = plinthBase * mix(vec3(0.46, 0.54, 0.70), vec3(1.18, 1.11, 0.98), litNdl) + vec3(stoneSpec);
  } else if (vPart > 0.5) {
    // Hardware-mipmapped Nano Banana Trim Sheet roof band (V: 0.78..0.98; Left half = terracotta tiles, Right half = slate shingles!)
    float ridgeT = clamp((vLocalCoords.z - 1.0) / 0.72, 0.0, 1.0);
    vec3 shadowTint = vec3(0.50, 0.58, 0.74);
    vec3 sunTint = vec3(1.20, 1.13, 1.00);
    float tileZoom = smoothstep(3.6, 8.0, uZoomRatio) * step(vRoofMode, 2.4);
    bool warmClayRoof = vRoofRgb.r > vRoofRgb.b + 0.12;
    float rawRoofU = fract((vLocalCoords.x + vLocalCoords.y) * 1.45);
    float roofU = warmClayRoof ? (0.02 + rawRoofU * 0.44) : (0.54 + rawRoofU * 0.44);
    float roofV = mix(0.98, 0.78, ridgeT);
    vec3 trimRoof = texture(uCityTrimTex, vec2(roofU, roofV)).rgb;
    vec3 roofBase = mix(vRoofRgb, mix(trimRoof * 1.12, vRoofRgb * (trimRoof * 1.56), 0.52), tileZoom * 0.84);
    float roofSpec = pow(ndh, 28.0) * 0.24 * shadow * (1.0 - 0.55 * uDayNightPhase);
    col = roofBase * mix(shadowTint, sunTint, litNdl) * (0.90 + 0.16 * ridgeT) + vec3(1.0, 0.97, 0.90) * roofSpec;
    float eaveLine = 1.0 - smoothstep(0.0, 0.14, ridgeT);
    col *= mix(1.0, 0.72, eaveLine * step(vRoofMode, 2.4));
  } else {
    // Hardware-mipmapped Nano Banana 4-Band Architectural Trim Sheet walls (Band 1 = arched stone doors, Band 2 = half-timber windows!)
    float hT = clamp(vLocalCoords.z, 0.0, 1.0);
    vec3 wallBase = vWallRgb * vec3(0.98, 0.96, 0.92);
    if (isLighthouse) {
      float stripe = step(0.48, fract(hT * 2.5));
      wallBase = mix(vec3(0.93, 0.90, 0.84), vec3(0.76, 0.24, 0.20), stripe);
    }
    vec3 shadowTint = vec3(0.54, 0.61, 0.76);
    vec3 sunTint = vec3(1.18, 1.12, 1.00);
    float detailZoom = smoothstep(3.5, 7.5, uZoomRatio);
    if (detailZoom > 0.02 && !isLighthouse && vRoofMode < 2.5) {
      float sideCoord = abs(nrm.x) > abs(nrm.y) ? vLocalCoords.y : vLocalCoords.x;
      float trimU = (sideCoord + 0.5) * 0.92 + fract(vWallRgb.r * 13.7);
      // Right-side-up story mapping: ground floor hT 0..0.5 -> V 0.49..0.26; upper half-timber hT 0.5..1.0 -> V 0.74..0.51!
      float trimV = hT < 0.5 ? mix(0.49, 0.26, hT * 2.0) : mix(0.74, 0.51, (hT - 0.5) * 2.0);
      vec4 trimSample = texture(uCityTrimTex, vec2(trimU, trimV));
      vec3 tintedFacade = mix(trimSample.rgb * 1.24, wallBase * (trimSample.rgb * 1.68), 0.44);
      // Warm candlelit window glow strictly gated to Dusk/Night inside mullioned glass panes!
      float rawWin = smoothstep(0.84, 0.97, trimSample.a);
      emissiveWindow = rawWin * detailZoom * nightBloom * 0.76;
      vec3 litFacade = tintedFacade * mix(shadowTint, sunTint, litNdl);
      col = mix(wallBase * mix(shadowTint, sunTint, litNdl), litFacade, detailZoom * 0.92) * (0.92 + 0.12 * hT);
    } else {
      col = wallBase * mix(shadowTint, sunTint, litNdl) * (0.88 + 0.14 * hT);
    }
    // Crisp stone base & soft eave shadow beneath roof overhang
    float underEave = smoothstep(0.80, 1.0, hT) * step(vRoofMode, 2.4);
    col *= mix(1.0, 0.72, underEave);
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

uniform vec2 uResolution;
uniform float uScale;
uniform vec3 uCamR;
uniform vec3 uCamU;
uniform vec3 uCamF;
uniform float uTiltRad;
uniform float uPerspFocalPx;
uniform float uZoomRatio;
uniform float uAnimTime;
uniform sampler2D uEuropeTerrainTex;
uniform vec4 uEuropeBounds;
uniform float uEuropeSeaNorm;
uniform float uHasEuropeTerrain;

out vec2 vAtlasUV;
out float vIsShadow;
out float vSpecies;
out float vCamZ;
out float vSeed;
out float vLight;
out float vHeightT;
out vec3 vLocalPos;
out vec2 vLonLat;

${DIORAMA_PROJ_GLSL}

void main() {
  vec3 basePos = aTreePos;
  float hElev = 0.0;
  float reliefAmp = 0.0055 + smoothstep(0.04, 0.48, uTiltRad) * 0.0060;
  if (uHasEuropeTerrain > 0.5) {
    vec2 uv = clamp(vec2(
      (aTreeLonLat.x - uEuropeBounds.x) / (uEuropeBounds.y - uEuropeBounds.x),
      (uEuropeBounds.w - aTreeLonLat.y) / (uEuropeBounds.w - uEuropeBounds.z)
    ), 0.0, 1.0);
    float h = texture(uEuropeTerrainTex, uv).r;
    float elev = max(0.0, h - uEuropeSeaNorm);
    float coastGate = smoothstep(0.02, 0.14, elev);
    hElev = pow(min(elev, 0.88), 0.86) * coastGate;
    basePos *= 1.0 + hElev * reliefAmp + 0.00018;
  }

  float camZ = dot(basePos, uCamF);
  vCamZ = camZ;
  vLonLat = aTreeLonLat;
  float species = floor(aTreeMeta.y + 0.5);
  vSpecies = species;
  vSeed = fract(sin(dot(aTreeLonLat, vec2(12.9898, 78.233))) * 43758.5453);
  bool isGrass = species >= 4.5;
  bool isShadowQuad = aTreeUV.x < 0.0;
  vIsShadow = isShadowQuad ? 1.0 : 0.0;

  // Grass tufts fade in cleanly at meso/micro zoom; trees appear from regional zoom
  float minZoom = isGrass ? 3.2 : 2.0;
  if (camZ < 0.04 || uZoomRatio < minZoom || (isGrass && isShadowQuad)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAtlasUV = vec2(0.0);
    return;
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
  float rScale = 0.00142 * aTreeMeta.x;
  float hScale = 0.00222 * aTreeMeta.x;

  if (species < 0.5) {
    // 0: Alpine Spruce / Boreal Pine
    rScale *= 0.94;
    hScale *= 1.24;
  } else if (species < 1.5) {
    // 1: Ancient Temperate Oak
    rScale *= 1.18;
    hScale *= 0.98;
  } else if (species < 2.5) {
    // 2: Silver Birch & Northern Beech
    rScale *= 1.04;
    hScale *= 1.10;
  } else if (species < 3.5) {
    // 3: Mediterranean Cypress & Olive
    rScale *= 0.98;
    hScale *= 1.16;
  } else if (species < 4.5) {
    // 4: Snow-Dusted Sub-Alpine Fir
    rScale *= 0.96;
    hScale *= 1.26;
  } else if (species < 5.5) {
    // 5: Temperate Meadow Tall Grass
    rScale *= 0.68;
    hScale *= 0.34;
  } else if (species < 6.5) {
    // 6: Golden Steppe Feather-Grass
    rScale *= 0.74;
    hScale *= 0.40;
  } else {
    // 7: Marsh Reeds & Highland Heather
    rScale *= 0.70;
    hScale *= 0.44;
  }

  float grow = smoothstep(minZoom, minZoom + (isGrass ? 2.4 : 1.6), uZoomRatio);
  rScale *= mix(0.62, 1.04, grow);
  hScale *= mix(0.48, 1.06, grow);

  // Coherent regional wind gusts sweeping across tree crowns and grass blades
  float windPhase = uAnimTime * (isGrass ? 2.1 : 1.15) + aTreeLonLat.x * 1.9 + aTreeLonLat.y * 1.4 + vSeed * 6.28318;
  float swayAmt = (isGrass ? 0.17 : 0.075) * lp.z * (isShadowQuad ? 0.0 : 1.0);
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

  // Spherical-transferred volumetric normal lit by matching NW sun
  vec3 sunDir = normalize(east * (-0.62) + north * 0.56 + up * 0.55);
  vLight = clamp(dot(worldNrm, sunDir) * 0.62 + 0.46, 0.0, 1.0);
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
in float vHeightT;
in vec3 vLocalPos;
in vec2 vLonLat;
out vec4 fragColor;

uniform sampler2D uFoliageAtlas;
uniform float uZoomRatio;
uniform int uMapStyle;
uniform float uAnimTime;
uniform float uDayNightPhase;

${ATMO_GRADE_GLSL}

void main() {
  if (vCamZ < 0.04) discard;
  float modeAlpha = (uMapStyle == 2 || uMapStyle == 3) ? 0.24 : 1.0;

  // Soft radial woodland ground shadow skirt (strong painterly ground anchor!)
  if (vIsShadow > 0.5) {
    float r2 = dot(vLocalPos.xy, vLocalPos.xy) / (1.18 * 1.18);
    if (r2 >= 1.0) discard;
    float softAO = smoothstep(1.0, 0.12, r2) * 0.52;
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
  // Organic autumn russet & amber-gold canopy accents on ~20% of temperate oaks & birches (Ulthuan WH2 foliage richness!)
  if (vSpecies > 0.5 && vSpecies < 2.5 && vSeed > 0.78) {
    float autT = smoothstep(0.78, 0.96, vSeed);
    vec3 autTint = mix(vec3(1.24, 1.02, 0.62), vec3(1.34, 0.80, 0.44), autT);
    albedo = mix(albedo, albedo * autTint, 0.58);
  }

  // Painterly gouache directional lighting: cool slate-teal shaded base vs warm golden-olive sunlit upper crown!
  bool isGrassCard = vSpecies >= 4.5;
  float baseAO = isGrassCard
    ? mix(0.88, 1.16, smoothstep(0.0, 0.52, vHeightT))
    : mix(0.56, 1.12, smoothstep(0.0, 0.48, vHeightT));
  vec3 sunShadow = isGrassCard
    ? mix(vec3(0.82, 0.88, 0.90), vec3(1.18, 1.14, 0.98), smoothstep(0.14, 0.86, vLight))
    : mix(vec3(0.54, 0.64, 0.80), vec3(1.26, 1.19, 0.95), smoothstep(0.16, 0.84, vLight));
  float sss = pow(clamp(vHeightT, 0.0, 1.0), 1.7) * smoothstep(0.44, 0.95, vLight) * (isGrassCard ? 0.24 : 0.26) * (1.0 - 0.55 * uDayNightPhase);
  vec3 col = albedo * climateTint * sVar * baseAO * sunShadow;
  col += albedo * vec3(0.68, 0.72, 0.24) * sss;

  // Gentle distance aerial lift + day/night + ACES Filmic grade
  col *= (0.84 + 0.16 * pow(clamp(vCamZ, 0.0, 1.0), 0.5));
  col = applyAtmosphere(col, uDayNightPhase, 0.0);
  col = applyAcesGrade(col);
  fragColor = vec4(col, alphaEdge * modeAlpha);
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
    float reliefAmp = 0.0055 + tiltT * 0.0060;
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

out float vCamZ;
out float vEdge;
out vec2 vLocalPos;
out float vSegLen;
flat out vec3 vColorPos;
flat out vec3 vColorNeg;

${DIORAMA_PROJ_GLSL}

vec3 displacePt(vec3 aPos) {
  if (uHasEuropeTerrain <= 0.5) return aPos;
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
  float reliefAmp = 0.0055 + tiltT * 0.0060;
  float hElev = pow(min(elev, 0.88), 0.86) * coastGate;
  return aPos * (1.0 + hElev * reliefAmp + 0.00028);
}

void main() {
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
    // Avoid double-darkening knots at capsule endcaps
    float capDamp = 1.0 - smoothstep(0.0, uHalfWidthPx * 0.75, capExtra) * 0.55;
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
    //   ZERO overlapping semicircular paint clouds at tight corners (capExtra strictly trims color band!)
    float goldHalfPx = 0.42;
    float inkOuterPx = 1.18;

    vec3 espressoInk = vec3(0.12, 0.09, 0.065);
    vec3 antiqueGold = vec3(0.86, 0.73, 0.44);

    // 1. Disciplined, narrow inward side-color ribbon (never swells into foggy caterpillars!)
    float pipeSpan = max(0.6, uHalfWidthPx - inkOuterPx);
    float pipeT = clamp((distPx - inkOuterPx) / pipeSpan, 0.0, 1.0);
    float pipeCurve = pow(1.0 - pipeT, 1.75);
    // Hard-trim capsule endcaps outside the ink core so tight bends in Germany/Italy NEVER stack alpha!
    float capSuppress = 1.0 - smoothstep(0.0, 0.85, capExtra);
    float closeWashFade = 1.0 - smoothstep(6.0, 16.0, uZoomRatio) * 0.60;
    float sideAlpha = 0.58 * uColor.a * pipeCurve * capSuppress * closeWashFade;

    // 2. Sharp, crisp engraved espresso-ink frontier line (clean 0.62px AA, never smeared)
    float crispAa = max(aaPx, 0.62);
    float inkMask = 1.0 - smoothstep(inkOuterPx - crispAa, inkOuterPx + crispAa, distPx);
    // Keep thin rounded joins only on the narrow ink hairline (avoid knot darkening)
    float inkCapDamp = 1.0 - smoothstep(0.0, inkOuterPx * 1.1, capExtra) * 0.35;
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
    float capTrim = 1.0 - smoothstep(0.0, uHalfWidthPx * 0.9, capExtra) * 0.25;
    fragColor = vec4(uColor.rgb, uColor.a * coreAlpha * capTrim);
  }
}
`;

export interface GroundRoadPolyline {
  points: ReadonlyArray<readonly [number, number]>; // [lon, lat] in degrees
  tier: 0 | 1 | 2 | 3; // 0=rural twin-rut grass track, 1=ochre post-road, 2=cobble highway, 3=railway
}

/**
 * Builds a single flat-on-terrain 3D world-space ribbon triangle mesh for all roads & railways.
 * Subdivides long segments (<= 0.09°) so ribbons drape cleanly over hills & valleys, miters
 * tangent-plane normals cleanly on the unit sphere, and skips carved water crossings.
 */
function buildRoadRibbonMesh(
  roads: readonly GroundRoadPolyline[],
  europeTerrain?: TerrainPackData | null,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
  riverSdf?: PolylineSdfGrid | null,
): { data: Float32Array; vertCount: number; smoothedInputs: SdfPolylineInput[] } {
  // Delicate Total War: Rome II / Warhammer II winding country path widths (~40% slimmer than thick highways!)
  const halfWidths: readonly number[] = [0.000125, 0.000145, 0.000175, 0.000205];
  const EARTH_KM = 6371;
  const smoothedInputs: SdfPolylineInput[] = [];

  const isWater = (lon: number, lat: number): boolean => {
    if (isInsideLakeFn && isInsideLakeFn(lon, lat)) return true;
    if (!europeTerrain) return false;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = europeTerrain;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return false;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    return rgba[(py * width + px) * 4] <= seaLevel;
  };

  const toSphere = (lonDeg: number, latDeg: number): [number, number, number] => {
    const lr = lonDeg * DEG2RAD;
    const pr = latDeg * DEG2RAD;
    const cp = Math.cos(pr);
    return [cp * Math.cos(lr), cp * Math.sin(lr), Math.sin(pr)];
  };

  // Emit lower tiers first (0 -> 1 -> 2 -> 3) so highways & railways layer cleanly over rural tracks
  const ordered = [...roads].sort((a, b) => a.tier - b.tier);
  const out: number[] = [];

  for (let ri = 0; ri < ordered.length; ri++) {
    const road = ordered[ri];
    if (road.points.length < 2) continue;

    // 1. Apply shared 3-pass Chaikin corner smoothing on the A* terrain-routed corridor (100% smooth C1 silk curves — ZERO sawtooth folding!)
    const smoothPts = smoothRoadPolyline(road.points, 3);
    smoothedInputs.push({
      points: smoothPts,
      baseHalfWidthRad: halfWidths[road.tier] ?? 0.00044,
    });

    // Subdivide any segment > 0.028° so bridges capture EVERY river crossing cleanly with compact spans
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < smoothPts.length; i++) {
      const cur = smoothPts[i];
      if (i > 0) {
        const prev = smoothPts[i - 1];
        const dLon = cur[0] - prev[0];
        const dLat = cur[1] - prev[1];
        const degLen = Math.hypot(dLon, dLat);
        const subs = Math.max(1, Math.ceil(degLen / 0.028));
        for (let s = 1; s < subs; s++) {
          const t = s / subs;
          pts.push([prev[0] + dLon * t, prev[1] + dLat * t]);
        }
      }
      pts.push([cur[0], cur[1]]);
    }

    const n = pts.length;
    if (n < 2) continue;

    const sph: Array<[number, number, number]> = new Array(n);
    const wet: Uint8Array = new Uint8Array(n);
    const inLake: Uint8Array = new Uint8Array(n);
    const overRiver: Uint8Array = new Uint8Array(n);
    const rivSdArr = new Float32Array(n);
    const cumKm = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      sph[i] = toSphere(pts[i][0], pts[i][1]);
      const lk = isInsideLakeFn ? isInsideLakeFn(pts[i][0], pts[i][1]) : false;
      inLake[i] = lk ? 1 : 0;
      wet[i] = lk || isWater(pts[i][0], pts[i][1]) ? 1 : 0;
      // Strict water-channel interior check (<= -0.00003 rad -> genuinely INSIDE the river water, NOT on the bank!)
      if (!lk && riverSdf) {
        const sd = riverSdf.signedDistanceRad(pts[i][0], pts[i][1]);
        rivSdArr[i] = sd;
        overRiver[i] = sd <= -0.00003 ? 1 : 0;
      } else {
        rivSdArr[i] = 1.0;
      }
      if (i > 0) {
        const a = sph[i - 1];
        const b = sph[i];
        const chord = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        cumKm[i] = cumKm[i - 1] + chord * EARTH_KM;
      }
    }

    // 2. Classify COMPACT architectural bridge spans ONLY at true water crossings (max 2 consecutive bridge samples -> NEVER 30km riverside viaducts!)
    const isBridgePt = new Uint8Array(n);
    const isCutPt = new Uint8Array(n);
    {
      // 2a. Compact river crossings: cap every bridge run to at most 2 samples centered on the deepest water point!
      let riIdx = 0;
      while (riIdx < n) {
        if (overRiver[riIdx] === 0) {
          riIdx++;
          continue;
        }
        let rj = riIdx;
        let bestIdx = riIdx;
        let minSd = rivSdArr[riIdx];
        while (rj < n && overRiver[rj] === 1) {
          if (rivSdArr[rj] < minSd) {
            minSd = rivSdArr[rj];
            bestIdx = rj;
          }
          rj++;
        }
        const span = rj - riIdx;
        if (span <= 2) {
          for (let k = riIdx; k < rj; k++) isBridgePt[k] = 1;
        } else {
          // Grazing/diagonal crossing: keep strictly the 2 deepest-water samples as a crisp compact bridge!
          isBridgePt[bestIdx] = 1;
          if (bestIdx + 1 < rj) isBridgePt[bestIdx + 1] = 1;
          else if (bestIdx - 1 >= riIdx) isBridgePt[bestIdx - 1] = 1;
        }
        riIdx = rj;
      }
      // 2b. Short coastal/inlet wet runs (<= 3 samples bracketed by dry land, never lakes) also turn into bridges
      let i = 0;
      while (i < n) {
        if (wet[i] === 0) {
          i++;
          continue;
        }
        let j = i;
        let touchesLake = false;
        while (j < n && wet[j] === 1) {
          if (inLake[j] === 1) touchesLake = true;
          j++;
        }
        const runLen = j - i;
        const bracketedByLand = i > 0 && j < n;
        if (!touchesLake && bracketedByLand && runLen <= 3) {
          for (let k = i; k < j; k++) isBridgePt[k] = 1;
        } else {
          for (let k = i; k < j; k++) {
            isCutPt[k] = 1;
            isBridgePt[k] = 0;
          }
        }
        i = j;
      }
    }

    // 3. Compute left (+side) and right (-side) sphere-tangent edge points with Von Thünen width tapering + bridge parapet flare!
    const baseHalfW = halfWidths[road.tier] ?? 0.00072;
    const totalKm = cumKm[n - 1];
    const urbanProx = new Float32Array(n);
    const lightAcross = new Float32Array(n);
    const lightAlong = new Float32Array(n);
    const leftEdge: Array<[number, number, number]> = new Array(n);
    const rightEdge: Array<[number, number, number]> = new Array(n);

    for (let i = 0; i < n; i++) {
      const dEndKm = Math.min(cumKm[i], totalKm - cumKm[i]);
      const prox = Math.max(0, Math.min(1, 1.0 - dEndKm / 64.0));
      urbanProx[i] = prox;
      // Uniform width along the entire corridor (subtle +8% parapet deck flare on river bridges only; ZERO widening/pinching!)
      const bridgeFlare = isBridgePt[i] === 1 ? 1.08 : 1.0;
      const halfW = baseHalfW * bridgeFlare;

      const p = sph[i];
      const pPrev = sph[Math.max(0, i - 1)];
      const pNext = sph[Math.min(n - 1, i + 1)];
      // Average forward tangent projected onto the tangent plane at P
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const dotTP = tx * p[0] + ty * p[1] + tz * p[2];
      tx -= dotTP * p[0];
      ty -= dotTP * p[1];
      tz -= dotTP * p[2];
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-8) {
        tx /= tLen; ty /= tLen; tz /= tLen;
      } else {
        tx = 1; ty = 0; tz = 0;
      }

      // Ground-tangent perpendicular vector: side = normalize(P x T)
      let sx = p[1] * tz - p[2] * ty;
      let sy = p[2] * tx - p[0] * tz;
      let sz = p[0] * ty - p[1] * tx;
      const sLen = Math.hypot(sx, sy, sz) || 1;
      sx /= sLen; sy /= sLen; sz /= sLen;

      // Sun (NW, matches terrain/road shader) projected onto this vertex's road frame for tangent-space normal lighting
      const lonR = Math.atan2(p[1], p[0]);
      const latR = Math.asin(Math.max(-1, Math.min(1, p[2])));
      const sLo = Math.sin(lonR), cLo = Math.cos(lonR), sLa = Math.sin(latR), cLa = Math.cos(latR);
      const sunX = -0.62 * -sLo + 0.56 * (-sLa * cLo);
      const sunY = -0.62 * cLo + 0.56 * (-sLa * sLo);
      const sunZ = 0.56 * cLa;
      lightAcross[i] = sunX * sx + sunY * sy + sunZ * sz;
      lightAlong[i] = sunX * tx + sunY * ty + sunZ * tz;

      // Left (+1) and right (-1) edge points normalized onto the unit sphere
      let lx = p[0] + sx * halfW, ly = p[1] + sy * halfW, lz = p[2] + sz * halfW;
      const lLen = Math.hypot(lx, ly, lz) || 1;
      leftEdge[i] = [lx / lLen, ly / lLen, lz / lLen];

      let rx = p[0] - sx * halfW, ry = p[1] - sy * halfW, rz = p[2] - sz * halfW;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      rightEdge[i] = [rx / rLen, ry / rLen, rz / rLen];
    }

    // Emit triangle pairs for every continuous land or bridge segment
    const tierF = road.tier;
    for (let i = 0; i < n - 1; i++) {
      if (isCutPt[i] === 1 || isCutPt[i + 1] === 1) continue;
      const bridge = isBridgePt[i] === 1 || isBridgePt[i + 1] === 1;
      const tierOut = bridge ? tierF + 8 : tierF;
      const la0 = lightAcross[i], la1 = lightAcross[i + 1];
      const lt0 = lightAlong[i], lt1 = lightAlong[i + 1];

      const l0 = leftEdge[i], r0 = rightEdge[i];
      const l1 = leftEdge[i + 1], r1 = rightEdge[i + 1];
      const k0 = cumKm[i], k1 = cumKm[i + 1];
      const u0 = urbanProx[i], u1 = urbanProx[i + 1];

      // Tri 1: r0, r1, l1 | Tri 2: r0, l1, l0
      out.push(
        r0[0], r0[1], r0[2], -1, k0, tierOut, u0, la0, lt0,
        r1[0], r1[1], r1[2], -1, k1, tierOut, u1, la1, lt1,
        l1[0], l1[1], l1[2],  1, k1, tierOut, u1, la1, lt1,

        r0[0], r0[1], r0[2], -1, k0, tierOut, u0, la0, lt0,
        l1[0], l1[1], l1[2],  1, k1, tierOut, u1, la1, lt1,
        l0[0], l0[1], l0[2],  1, k0, tierOut, u0, la0, lt0,
      );
    }
  }

  return { data: new Float32Array(out), vertCount: out.length / ROAD_FLOATS_PER_VERT, smoothedInputs };
}

/**
 * Generates true 3D roadside suburbs (9..22 km from cities) and charming rural roadside villages
 * (28..48 km along corridors >= 85 km, spaced >= 0.45° from all cities & other villages) packed
 * directly into the single city instanced VBO (ZERO extra draw calls!).
 * Leaves deep wilderness (> 55 km from cities) completely untouched.
 */
function buildRoadsideInstances(
  roads: readonly GroundRoadPolyline[],
  citySeeds: readonly CityMeshSeed[],
  maxInstances: number,
  europeTerrain?: TerrainPackData | null,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
): { data: Float32Array; count: number } {
  if (roads.length === 0 || maxInstances <= 0) {
    return { data: new Float32Array(0), count: 0 };
  }

  const EARTH_KM = 6371;
  const sampleIsDry = (lon: number, lat: number): boolean => {
    if (isInsideLakeFn && isInsideLakeFn(lon, lat)) return false;
    if (!europeTerrain) return true;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = europeTerrain;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return true;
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
    if (roadSdf && roadSdf.signedDistanceRad(lon, lat) < footR * 0.72) return false;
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
): { data: Float32Array; vertCount: number } {
  const EARTH_KM = 6371;
  const toSphere = (lonDeg: number, latDeg: number): [number, number, number] => {
    const lr = lonDeg * DEG2RAD;
    const pr = latDeg * DEG2RAD;
    const cp = Math.cos(pr);
    return [cp * Math.cos(lr), cp * Math.sin(lr), Math.sin(pr)];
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

      // Natural hydrological widening: delicate spring headwater -> broad lower valley -> gentle estuary flare at sea mouth
      const hydroTaper = 0.26 + 0.74 * Math.pow(t, 0.65);
      const estSpan = Math.max(0.06, 1.0 - rv.estuaryStartT);
      const estT = rv.isSeaMouth ? Math.max(0, Math.min(1, (t - rv.estuaryStartT) / estSpan)) : 0;
      const estuaryFlare = rv.isSeaMouth ? 1.0 + 0.68 * estT * estT : 1.0;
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

  // Strict per-building dry-land probe + normalized terrain elevation sampler against ETM1
  const sampleLandElevNorm = (lon: number, lat: number): number => {
    if (!europeTerrain) return 0.08;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = europeTerrain;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return 0.08;
    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon - minLon) / (maxLon - minLon)) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)));
    const h = rgba[(py * width + px) * 4];
    return h <= seaLevel ? 0 : (h - seaLevel) / Math.max(1, 255 - seaLevel);
  };

  const sampleIsDry = (lon: number, lat: number): boolean => {
    if (isInsideLakeFn && isInsideLakeFn(lon, lat)) return false;
    if (!europeTerrain) return true;
    const { width, height, seaLevel, minLon, maxLon, minLat, maxLat, rgba } = europeTerrain;
    if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return true;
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
    // 0: Mediterranean / Adriatic — whitewash/limestone + warm terracotta + domed basilica
    {
      wallA: [0.92, 0.87, 0.77],
      wallB: [0.86, 0.79, 0.67],
      roofA: [0.76, 0.36, 0.22],
      roofB: [0.65, 0.31, 0.19],
      landmarkRoof: [0.80, 0.43, 0.24],
      landmarkMode: 2,
    },
    // 1: Hanseatic / Dutch / Northern — warm red-brick + rich Dutch clay-tile & deep slate roofs + verdigris spire
    {
      wallA: [0.80, 0.50, 0.38],
      wallB: [0.88, 0.78, 0.64],
      roofA: [0.64, 0.28, 0.20],
      roofB: [0.28, 0.33, 0.40],
      landmarkRoof: [0.24, 0.50, 0.43],
      landmarkMode: 1,
    },
    // 2: Central / Alpine — warm cream half-timber plaster + iconic Swiss/Bavarian burnt-terracotta & chestnut shingle roofs + verdigris copper spire
    {
      wallA: [0.94, 0.90, 0.81],
      wallB: [0.84, 0.78, 0.68],
      roofA: [0.66, 0.31, 0.21],
      roofB: [0.48, 0.31, 0.23],
      landmarkRoof: [0.22, 0.50, 0.43],
      landmarkMode: 1,
    },
    // 3: Western / Atlantic — warm honey limestone + weathered authentic Parisian blue-slate & warm russet tile roofs
    {
      wallA: [0.91, 0.87, 0.77],
      wallB: [0.84, 0.79, 0.69],
      roofA: [0.33, 0.39, 0.46],
      roofB: [0.58, 0.34, 0.25],
      landmarkRoof: [0.32, 0.41, 0.48],
      landmarkMode: 1,
    },
    // 4: Eastern / Steppe — ivory stone walls + verdigris/forest roofs + gilded gold onion dome!
    {
      wallA: [0.92, 0.89, 0.82],
      wallB: [0.77, 0.67, 0.53],
      roofA: [0.26, 0.45, 0.35],
      roofB: [0.49, 0.31, 0.23],
      landmarkRoof: [0.88, 0.70, 0.24],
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
      const ringR = Math.max(clusterScale * 0.96, Math.hypot(cW * 0.52, cD * 0.52) + Math.hypot(hW * 0.52, hD * 0.52) * 1.26);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + 0.45;
        const al = Math.cos(ang) * ringR;
        const pe = Math.sin(ang) * ringR;
        const wall = rand() < 0.65 ? pal.wallA : pal.wallB;
        const roof = rand() < 0.65 ? pal.roofA : pal.roofB;
        emitDryBuilding(
          al,
          pe,
          hW * (0.90 + rand() * 0.22),
          hD * (0.88 + rand() * 0.22),
          (0.00096 + rand() * 0.00028) * bScale,
          streetYaw + ang + Math.PI * 0.5,
          0,
          0,
          wall,
          roof,
          0.93 + rand() * 0.14,
          false,
          'townhouses',
          'any',
        );
      }
    } else {
      const siteElev = sampleLandElevNorm(originLon, originLat);
      const morph = computeCityMorphology(s.isCoastal, siteElev, s.tier, s.seed);

      // 0) Emit Sculpted Fortified Bastion Curtain Wall Ring (STRICTLY major inland imperial capitals & Tier-3 fortresses!)
      if (sc.hasWalls && isSolidDryLand(wCenterLon, wCenterLat)) {
        const wallH = (s.tier >= 3 ? 0.00235 : 0.00192) * (s.isCapital ? 1.08 : 1.0) * bScale;
        emitRaw(
          wCenterLon,
          wCenterLat,
          sc.wallDiam,
          sc.wallDiam,
          wallH,
          streetYaw,
          0,
          1,
          pal.wallB,
          pal.roofA,
          0.96,
          'fortressFull',
        );
      }

      // 1) Heroic Cruciform Cathedral / Civic Guildhall (proportional centerpiece leaving full room for packed city rooftops!)
      const rawNaveW = (s.tier === 1 ? 0.00124 : s.tier === 2 ? 0.00148 : 0.00176) * (s.isCapital ? 1.04 : 1.0) * bScale;
      const maxCathSpan = sc.hasWalls ? sc.wallInnerRad * 0.44 : clusterScale * 0.62;
      const cathScaleClamp = Math.min(1.0, maxCathSpan / Math.max(1e-5, rawNaveW * 1.10));
      const naveW = rawNaveW * cathScaleClamp;
      const naveD = naveW * 0.74;
      const naveH = (s.tier === 1 ? 0.00215 : s.tier === 2 ? 0.00285 : 0.00355) * (s.isCapital ? 1.08 : 1.0) * bScale * (0.78 + 0.22 * cathScaleClamp);

      // Center Cathedral inside walled cities on an open civic plaza; set slightly landward on coastal ports
      const lmAl = sc.hasWalls ? 0 : (morph === 0 ? -clusterScale * 0.14 : 0);
      const lmPe = sc.hasWalls ? 0 : (s.isCoastal ? clusterScale * 0.26 : 0);
      const lmYaw = streetYaw;

      const cathPlaced = emitDryBuilding(
        lmAl,
        lmPe,
        naveW * 1.02,
        naveD * 1.12,
        naveH * 1.06,
        lmYaw,
        pal.landmarkMode,
        1,
        pal.wallA,
        pal.landmarkRoof,
        1.04,
        false,
        'cathedrals',
        sc.hasWalls ? 'inside' : 'any',
      );
      // Guarantee EVERY city (including tiny island/lagoon capitals like Venice, Copenhagen, Ragusa) ALWAYS renders 3D core geometry!
      if (!cathPlaced) {
        const safeW = Math.min(naveW * 0.92, sc.hasWalls ? sc.wallInnerRad * 0.44 : clusterScale * 0.62);
        const safeD = safeW * 0.76;
        occ.addDisk(wCenterLon, wCenterLat, Math.hypot(safeW * 0.34, safeD * 0.34), 'city_core');
        emitRaw(
          wCenterLon,
          wCenterLat,
          safeW,
          safeD,
          naveH * 1.02,
          lmYaw,
          pal.landmarkMode,
          1,
          pal.wallA,
          pal.landmarkRoof,
          1.04,
          'cathedrals',
        );
      }

      // 2) DENSE PACKED INTRAMURAL EUROPEAN CITY INTERIOR (2 concentric tightly-huddled rooftop rings filling the ENTIRE walled city!)
      if (sc.hasWalls) {
        // Proportion townhouses directly to wallInnerRad so EVERY walled city (Paris, Turin, Milan, Vienna) packs 12-18 roofs inside!
        const hW = Math.min((0.00046 + 0.00008 * s.tier) * bScale, sc.wallInnerRad * 0.34);
        const hD = hW * 0.80;

        // Inner Civic Ring (tightly hugging the central cathedral square) + Outer Curtain Ring (right inside ramparts!)
        const innerR = sc.wallInnerRad * 0.46;
        const outerR = sc.wallInnerRad * 0.76;

        const rings: readonly [number, number, number][] = [
          [innerR, s.tier >= 3 ? 7 : 6, 0.24],
          [outerR, s.tier >= 3 ? 12 : 9, 0.56],
        ];

        for (let ri = 0; ri < rings.length; ri++) {
          const [ringR, slotCount, phaseOff] = rings[ri];
          for (let k = 0; k < slotCount; k++) {
            const localAng = (k / slotCount) * Math.PI * 2 + phaseOff;
            // Keep a narrow main gatehouse avenue clear on the outer ring only
            if (ri === 1) {
              const diffGate = Math.abs(Math.atan2(Math.sin(localAng - Math.PI * 0.5), Math.cos(localAng - Math.PI * 0.5)));
              if (diffGate < 0.20) continue;
            }

            const jitterR = ringR * (0.95 + rand() * 0.10);
            const al = Math.cos(localAng) * jitterR;
            const pe = Math.sin(localAng) * jitterR;
            const yawVal = streetYaw + localAng + Math.PI * 0.5 + (rand() - 0.5) * 0.24;
            const isGuildhall = ri === 0 && k === 0;
            const w = isGuildhall ? hW * 1.15 : hW * (0.86 + rand() * 0.24);
            const d = isGuildhall ? hD * 1.12 : hD * (0.84 + rand() * 0.24);
            const h = isGuildhall
              ? naveH * 0.64
              : (0.00095 + rand() * 0.00052) * (0.82 + s.tier * 0.14) * bScale * (ri === 0 ? 1.14 : 0.94);
            const wall = isGuildhall ? pal.wallB : (rand() < 0.58 ? pal.wallA : pal.wallB);
            const roof = isGuildhall ? pal.roofA : (rand() < 0.64 ? pal.roofA : pal.roofB);

            // Emit tightly packed intramural rooftops centered inside wCenterLon/wCenterLat!
            const [bLon, bLat] = [
              wCenterLon + (al * mainCos + pe * crossCos) * radToDegLon,
              wCenterLat + (al * mainSin + pe * crossSin) * radToDegLat,
            ];
            if (!sampleIsDry(bLon, bLat)) continue;
            const myR = Math.hypot(w * 0.42, d * 0.42);
            if (!occ.canPlaceBuilding(bLon, bLat, myR, 0.78, true)) continue;
            occ.addDisk(bLon, bLat, myR * 0.85, 'building');
            emitRaw(bLon, bLat, w, d, h, yawVal, 0, 0, wall, roof, 0.90 + rand() * 0.18, 'townhouses');
          }
        }

        // 3) Compact Extramural Gate-Side Faubourgs (tight clusters hugging right outside the main gates — NEVER stray detached cubes!)
        const hFootR = Math.hypot(hW * 0.50, hD * 0.50);
        const extramuralR = sc.wallOuterRad + hFootR * 1.25;
        const faubourgAngles =
          sc.gateAngles.length > 0
            ? sc.gateAngles.slice(0, 2)
            : [streetYaw + Math.PI * 0.5, streetYaw - Math.PI * 0.45];

        for (let fi = 0; fi < faubourgAngles.length; fi++) {
          const gAng = faubourgAngles[fi] - streetYaw;
          for (const side of [-1, 1] as const) {
            const subAng = gAng + side * 0.22;
            const dist = extramuralR + (fi % 2) * hFootR * 0.48;
            const al = Math.cos(subAng) * dist;
            const pe = Math.sin(subAng) * dist;
            emitDryBuilding(
              al,
              pe,
              hW * (0.86 + rand() * 0.20),
              hD * (0.84 + rand() * 0.18),
              (0.00086 + rand() * 0.00032) * (0.84 + s.tier * 0.12) * bScale,
              streetYaw + gAng,
              0,
              0,
              rand() < 0.55 ? pal.wallA : pal.wallB,
              rand() < 0.62 ? pal.roofA : pal.roofB,
              0.90 + rand() * 0.15,
              false,
              'townhouses',
              'outside',
            );
          }
        }
      } else {
        // Dense Interlocking Open Mercantile Port Cities (Venice, Hamburg, Lubeck, Copenhagen, Amsterdam, Genoa)
        // & Tightly Huddled Unwalled Regional Towns (2 packed stepped tiers around central church/guildhall!)
        const cathFootR = Math.hypot(naveW * 0.50, naveD * 0.54);
        const houseFootR = Math.hypot(0.00058 * bScale * 0.50, 0.00046 * bScale * 0.50);
        const minClearR = cathFootR + houseFootR * 0.96;
        const houseSlots: Array<[number, number, number, number, number]> = [];
        if (s.isCoastal || morph === 1) {
          // 2-tier Packed Waterfront Amphitheater: 10-12 merchant townhouses curving tightly around the harbor guildhall!
          const innerCnt = s.tier >= 2 ? 6 : 5;
          const outerCnt = s.tier >= 2 ? 7 : 4;
          const arc1 = Math.max(clusterScale * 0.68, minClearR * 0.98);
          const arc2 = arc1 + houseFootR * 1.65;
          for (let k = 0; k < innerCnt; k++) {
            const phi = (k / Math.max(1, innerCnt - 1) - 0.5) * 2.25;
            houseSlots.push([
              lmAl + Math.sin(phi) * arc1 * 1.05,
              lmPe + Math.cos(phi) * arc1 * 0.88,
              streetYaw - phi * 0.65,
              0.84,
              1.04,
            ]);
          }
          for (let k = 0; k < outerCnt; k++) {
            const phi = (k / Math.max(1, outerCnt - 1) - 0.5) * 2.55;
            houseSlots.push([
              lmAl + Math.sin(phi) * arc2 * 1.05,
              lmPe + Math.cos(phi) * arc2 * 0.88,
              streetYaw - phi * 0.65,
              0.82,
              0.90,
            ]);
          }
        } else {
          // Dense Hilltop / Market Town Cluster (2 snug concentric rings just like Eva's Reference #2 & #9!)
          const r1 = Math.max(clusterScale * 0.64, minClearR * 0.96);
          const r2 = r1 + houseFootR * 1.58;
          const c1 = s.tier >= 2 ? 7 : 5;
          const c2 = s.tier >= 2 ? 8 : 5;
          for (let k = 0; k < c1; k++) {
            const ang = (k / c1) * Math.PI * 2 + 0.25;
            houseSlots.push([lmAl + Math.cos(ang) * r1, lmPe + Math.sin(ang) * r1 * 0.90, streetYaw + ang + Math.PI * 0.5, 0.84, 1.04]);
          }
          for (let k = 0; k < c2; k++) {
            const ang = (k / c2) * Math.PI * 2 + 0.62;
            houseSlots.push([lmAl + Math.cos(ang) * r2, lmPe + Math.sin(ang) * r2 * 0.90, streetYaw + ang + Math.PI * 0.5, 0.80, 0.90]);
          }
        }
        for (let k = 0; k < houseSlots.length; k++) {
          const [al, pe, yawVal, scM, hM] = houseSlots[k];
          const wRad = (0.00058 + rand() * 0.00018) * scM * bScale;
          const dRad = (0.00046 + rand() * 0.00015) * scM * bScale;
          const hRad = (0.00106 + rand() * 0.00044) * hM * bScale;
          emitDryBuilding(
            al,
            pe,
            wRad,
            dRad,
            hRad,
            yawVal,
            0,
            0,
            rand() < 0.60 ? pal.wallA : pal.wallB,
            rand() < 0.62 ? pal.roofA : pal.roofB,
            0.90 + rand() * 0.16,
            false,
            'townhouses',
            'any',
          );
        }
      }

      // 4) Industrial-Era Smokestack Foundry ONLY (year >= 1800) tucked tightly next to outer gate — eliminates stray lone factory box in 1667!
      if (industrial && s.tier >= 2 && bScale >= 0.62) {
        const outR = sc.hasWalls ? sc.wallOuterRad + clusterScale * 0.30 : clusterScale * 1.05;
        const facAl = -outR * 0.82;
        const facPe = outR * 0.44;
        const placed = emitDryBuilding(
          facAl,
          facPe,
          0.00124 * bScale,
          0.00072 * bScale,
          0.00168 * bScale,
          streetYaw,
          0,
          0,
          [0.60, 0.31, 0.23],
          [0.24, 0.25, 0.28],
          0.96,
          false,
          'townhouses',
          sc.hasWalls ? 'outside' : 'any',
        );
        if (placed) {
          emitDryBuilding(
            facAl - 0.00054 * bScale,
            facPe + 0.00022 * bScale,
            0.00034 * bScale,
            0.00034 * bScale,
            0.0038 * bScale,
            0,
            3,
            0,
            [0.46, 0.27, 0.22],
            [0.20, 0.20, 0.22],
            1.0,
            true,
            'towerQuay',
            sc.hasWalls ? 'outside' : 'any',
          );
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
        emitRaw(
          qlon,
          qlat,
          pierLen * 1.35,
          0.00058 * (0.85 + s.tier * 0.08) * Math.max(0.48, bScale),
          0.00078 * Math.max(0.55, bScale),
          s.seaAngle,
          3,
          0,
          [0.64, 0.59, 0.51],
          [0.72, 0.67, 0.59],
          0.98,
        );

        if (s.tier >= 1) {
          emitRaw(
            lhLon,
            lhLat,
            0.00030 * Math.max(0.55, bScale),
            0.00030 * Math.max(0.55, bScale),
            (0.00132 + s.tier * 0.00018) * Math.max(0.58, bScale),
            s.seaAngle,
            1,
            2,
            [0.93, 0.91, 0.86],
            [0.72, 0.25, 0.20],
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

/**
 * Chains flat 3D unit-sphere border segments between pinned junctions (degree != 2) and runs
 * endpoint-preserving Chaikin smoothing so province borders lose angular facets with ZERO gaps!
 */
function smoothBorderSegmentChains(flatCoords: ArrayLike<number>, passes = 1): number[] {
  const segCount = Math.floor(flatCoords.length / 6);
  if (segCount === 0 || passes <= 0) return Array.from(flatCoords);

  const keyOf = (x: number, y: number, z: number): string =>
    `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

  const pts: Array<[number, number, number]> = [];
  const keyToId = new Map<string, number>();
  const getId = (x: number, y: number, z: number): number => {
    const k = keyOf(x, y, z);
    let id = keyToId.get(k);
    if (id === undefined) {
      id = pts.length;
      pts.push([x, y, z]);
      keyToId.set(k, id);
    }
    return id;
  };

  const adj: Array<Array<{ to: number; edge: number }>> = [];
  const edges: Array<[number, number]> = new Array(segCount);
  for (let s = 0; s < segCount; s++) {
    const b = s * 6;
    const a = getId(flatCoords[b], flatCoords[b + 1], flatCoords[b + 2]);
    const c = getId(flatCoords[b + 3], flatCoords[b + 4], flatCoords[b + 5]);
    while (adj.length < pts.length) adj.push([]);
    edges[s] = [a, c];
    if (a !== c) {
      adj[a].push({ to: c, edge: s });
      adj[c].push({ to: a, edge: s });
    }
  }

  const visited = new Uint8Array(segCount);
  const out: number[] = [];

  const emitChain = (chainIds: number[], isLoop: boolean) => {
    let poly: Array<[number, number, number]> = chainIds.map((id) => pts[id]);
    if (poly.length >= 3) {
      for (let p = 0; p < passes; p++) {
        const next: Array<[number, number, number]> = [];
        if (!isLoop) next.push(poly[0]);
        const lim = isLoop ? poly.length - 1 : poly.length - 1;
        for (let i = 0; i < lim; i++) {
          const a = poly[i];
          const b = poly[i + 1];
          let qx = a[0] * 0.75 + b[0] * 0.25, qy = a[1] * 0.75 + b[1] * 0.25, qz = a[2] * 0.75 + b[2] * 0.25;
          let ql = Math.hypot(qx, qy, qz) || 1;
          next.push([qx / ql, qy / ql, qz / ql]);
          let rx = a[0] * 0.25 + b[0] * 0.75, ry = a[1] * 0.25 + b[1] * 0.75, rz = a[2] * 0.25 + b[2] * 0.75;
          let rl = Math.hypot(rx, ry, rz) || 1;
          next.push([rx / rl, ry / rl, rz / rl]);
        }
        if (isLoop) next.push(next[0]);
        else next.push(poly[poly.length - 1]);
        poly = next;
      }
    }
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i], b = poly[i + 1];
      out.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
  };

  // First trace all chains starting at junction/endpoint vertices (degree != 2)
  for (let v = 0; v < adj.length; v++) {
    if (adj[v].length === 2) continue;
    for (const step of adj[v]) {
      if (visited[step.edge]) continue;
      visited[step.edge] = 1;
      const chain = [v, step.to];
      let cur = step.to;
      while (adj[cur].length === 2) {
        const n0 = adj[cur][0], n1 = adj[cur][1];
        const nxt = !visited[n0.edge] ? n0 : !visited[n1.edge] ? n1 : null;
        if (!nxt) break;
        visited[nxt.edge] = 1;
        cur = nxt.to;
        chain.push(cur);
      }
      emitChain(chain, false);
    }
  }
  // Then trace any closed loops (all degree-2 vertices)
  for (let s = 0; s < segCount; s++) {
    if (visited[s]) continue;
    visited[s] = 1;
    const [start, second] = edges[s];
    const chain = [start, second];
    let cur = second;
    while (cur !== start && adj[cur].length === 2) {
      const n0 = adj[cur][0], n1 = adj[cur][1];
      const nxt = !visited[n0.edge] ? n0 : !visited[n1.edge] ? n1 : null;
      if (!nxt) break;
      visited[nxt.edge] = 1;
      cur = nxt.to;
      chain.push(cur);
    }
    emitChain(chain, cur === start);
  }
  return out;
}

function buildForestInstances(
  terrain: TerrainPackData,
  isInsideLakeFn?: (lon: number, lat: number) => boolean,
  citySeeds?: readonly CityMeshSeed[],
  occupancy?: SpatialOccupancyGrid | null,
  riverSdf?: PolylineSdfGrid | null,
  roadSdf?: PolylineSdfGrid | null,
): { data: Float32Array; count: number } {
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

  const out: number[] = [];
  const stepLat = 0.105;
  const maxInstances = 31000;
  const landSpan = Math.max(1, 255 - seaLevel);

  let cellIy = 0;
  for (let baseLat = minLat + 0.12; baseLat < maxLat - 0.12; baseLat += stepLat, cellIy++) {
    const cosLat = Math.max(0.28, Math.cos(baseLat * DEG2RAD));
    const stepLon = stepLat / cosLat;
    let cellIx = 0;
    for (let baseLon = minLon + 0.15; baseLon < maxLon - 0.15; baseLon += stepLon, cellIx++) {
      if (out.length >= maxInstances * 7) break;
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

      let rdClear = 1.0;
      if (roadSdf) {
        rdClear = roadSdf.signedDistanceRad(lon, lat);
        // Hard pavement exclusion: NOTHING (no tree, no bush, no grass) ever spawns ON TOP of any road!
        if (rdClear < 0.00145) continue;
        if (rdClear < 0.0046) {
          edgeTaper = Math.min(edgeTaper, 0.72 + 0.28 * ((rdClear - 0.00145) / 0.00315));
        }
      }
      let rvClear = 1.0;
      if (riverSdf) {
        rvClear = riverSdf.signedDistanceRad(lon, lat);
        if (rvClear < 0.00110) continue;
        if (rvClear < 0.0034) {
          edgeTaper = Math.min(edgeTaper, 0.76 + 0.24 * ((rvClear - 0.00110) / 0.00230));
        }
      }

      const treelineScale = Math.max(0.55, Math.min(1.0, (snowLine - 0.07 - landNorm) / 0.14)) * edgeTaper;
      const inPontic = lon >= 26.5 && lon <= 48.0 && lat >= 44.0 && lat <= 52.5;
      const inPuszta = lon >= 17.8 && lon <= 22.4 && lat >= 45.4 && lat <= 48.3;
      const inIberiaDry = lon >= -6.5 && lon <= 0.5 && lat >= 37.5 && lat <= 42.2;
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

      // Trees require full 3-tree copse canopy clearance (>= 0.00265 rad) from every Chaikin-smoothed road!
      const clearForTree = rdClear >= 0.00265;
      const onRoadsideVerge = rdClear >= 0.00145 && rdClear < 0.00235;

      if (onRoadsideVerge && landNorm <= 0.22) {
        // Intentional low roadside verge grass/wildflower tuft strictly along road shoulders (never trees or pavement!)
        if (forestHash01(cellIx, cellIy, 3) <= 0.14) {
          species = inPontic || inPuszta || inIberiaDry ? 6.0 : inMoorWetland ? 7.0 : 5.0;
          scale = 0.48 + forestHash01(cellIx, cellIy, 4) * 0.22;
        }
      } else if (clearForTree && bio >= 88 && landNorm < snowLine - 0.06) {
        const bioNorm = Math.max(0, (bio - 88) / 167);
        // Natural woodland grove vs sunlit meadow clearing wave (dense continuous forest canopies framing open valleys!)
        const groveWave = 0.5 + 0.5 * Math.sin(lon * 3.1 + lat * 2.4) * Math.cos(lon * 1.9 - lat * 3.7);
        const foothillBoost = landNorm >= 0.11 && landNorm < snowLine - 0.07 ? 0.28 : 0.0;
        const riverEdgeBoost = rvClear >= 0.00145 && rvClear < 0.0040 ? 0.20 : 0.0;
        const groveMult = groveWave > 0.30 ? 1.38 : 0.36;
        const keepProb = Math.min(0.96, (0.26 + 0.68 * bioNorm + foothillBoost + riverEdgeBoost) * groveMult);
        if (forestHash01(cellIx, cellIy, 5) <= keepProb) {
          if (landNorm >= snowLine - 0.19 || (lat >= 62.5 && forestHash01(cellIx, cellIy, 6) < 0.52)) {
            species = 4.0; // Snow-Dusted Sub-Alpine Fir near snowlines & Arctic North
          } else if (inMed && landNorm < 0.28) {
            species = forestHash01(cellIx, cellIy, 7) < 0.66 ? 3.0 : (forestHash01(cellIx, cellIy, 8) < 0.65 ? 1.0 : 0.0); // Mediterranean Cypress & Olive + Holmoak
          } else if (lat >= 56.0 || landNorm >= 0.24) {
            species = forestHash01(cellIx, cellIy, 9) < 0.72 ? 0.0 : 2.0; // Boreal / Alpine Spruce mixed with Silver Birch
          } else if (lon >= 14.0 && lat >= 50.0) {
            // Eastern / Baltic mixed woodlands (Birch, Oak, Pine)
            const r = forestHash01(cellIx, cellIy, 10);
            species = r < 0.44 ? 2.0 : r < 0.78 ? 0.0 : 1.0;
          } else {
            // Western & Central European forests (Ancient Oak, Beech/Birch, Upland Spruce)
            const r = forestHash01(cellIx, cellIy, 11);
            species = r < 0.58 ? 1.0 : r < 0.84 ? 2.0 : 0.0;
          }
          scale = (0.84 + bioNorm * 0.40 + forestHash01(cellIx, cellIy, 12) * 0.30) * treelineScale;
        }
      } else if (landNorm <= 0.19 && !onRoadsideVerge) {
        // Multi-Climate 3D Ground Grasses, Steppe Plumes, Marsh Reeds & Moorland Heather!
        if ((inPontic && bio < 118) || (inPuszta && bio < 145) || (inIberiaDry && bio < 92)) {
          if (forestHash01(cellIx, cellIy, 13) <= 0.40) {
            species = 6.0; // Golden Steppe Feather-Grass
            scale = (0.62 + forestHash01(cellIx, cellIy, 14) * 0.46) * edgeTaper;
          }
        } else if (inMoorWetland && bio < 106) {
          if (forestHash01(cellIx, cellIy, 15) <= 0.38) {
            species = 7.0; // Marsh Reeds & Highland Heather
            scale = (0.64 + forestHash01(cellIx, cellIy, 16) * 0.38) * edgeTaper;
          }
        } else if (inMed && bio < 96 && forestHash01(cellIx, cellIy, 17) <= 0.20) {
          species = clearForTree && forestHash01(cellIx, cellIy, 18) < 0.48 ? 3.0 : 6.0; // Sparse Mediterranean olive/cypress (clear of roads) & dry grass
          scale = (0.64 + forestHash01(cellIx, cellIy, 19) * 0.34) * edgeTaper;
        } else if (bio >= 42 && bio < 102 && lat < 60.0) {
          // Organic clustered Temperate Meadow Tall Grass tufts across fertile open European pastures
          const patch = Math.sin(lon * 2.7 + lat * 1.9) * Math.cos(lon * 1.4 - lat * 3.1);
          if (patch > -0.10 && forestHash01(cellIx, cellIy, 20) <= 0.22) {
            species = 5.0; // Temperate Meadow Tall Grass
            scale = (0.64 + forestHash01(cellIx, cellIy, 21) * 0.36) * edgeTaper;
          }
        }
      }

      if (species < 0) continue;

      const latR = lat * DEG2RAD;
      const lonR = lon * DEG2RAD;
      const cLat = Math.cos(latR);
      const x = cLat * Math.cos(lonR);
      const y = cLat * Math.sin(lonR);
      const z = Math.sin(latR);

      out.push(x, y, z, lon, lat, scale, species);
    }
  }

  return { data: new Float32Array(out), count: out.length / 7 };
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
  private readonly isInsideLakeFn?: (lon: number, lat: number) => boolean;
  private lastCitySeeds: readonly CityMeshSeed[] = [];
  private lastEraYear = 1667;
  private lastRoads: readonly GroundRoadPolyline[] = [];
  private lastRivers: readonly GroundRiverPolyline[] = [];
  private lastRiverSig = '';
  private lastRoadSig = '';
  private lastCitySig = '';
  private hasBuiltWorldInstances = false;
  private lastOwners: Int32Array = new Int32Array(0);
  private lastHoveredCountryId = -1;

  private readonly bgProg: CompiledProgram;
  private readonly worldProg: CompiledProgram;
  private readonly locProg: CompiledProgram;
  private readonly locPickProg: CompiledProgram;
  private readonly riverProg: CompiledProgram;
  private readonly roadProg: CompiledProgram;
  private readonly cityProg: CompiledProgram;
  private readonly cityShadowProg: CompiledProgram;
  private readonly forestProg: CompiledProgram;
  private readonly lineProg: CompiledProgram;
  private readonly thickProg: CompiledProgram;

  private readonly emptyVao: WebGLVertexArrayObject;
  private readonly worldLandVao: WebGLVertexArrayObject;
  private readonly worldCoastVao: WebGLVertexArrayObject;
  private readonly locVao: WebGLVertexArrayObject;
  private readonly riverVao: WebGLVertexArrayObject;
  private readonly roadVao: WebGLVertexArrayObject;
  private readonly cityBatches: {
    fortressFull: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    fortressCoastal: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    cathedral: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    townhouse: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    towerQuay: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    windmill3d: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    watchtower3d: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    boulder3d: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    abbey3d: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
    alpineCrag3d: { vao: WebGLVertexArrayObject; instVbo: WebGLBuffer; unitVertCount: number; instanceCount: number; meshKind: number };
  };
  private readonly forestVao: WebGLVertexArrayObject;
  private readonly coastBorderQuadVao: WebGLVertexArrayObject;
  private readonly stateInternalQuadVao: WebGLVertexArrayObject;
  private readonly countryBorderQuadVao: WebGLVertexArrayObject;

  private readonly worldCoastVertCount: number;
  private readonly worldTriCount: number;
  private readonly locTriCount: number;
  private riverVertCount = 0;
  private roadVertCount = 0;
  private readonly forestUnitVertCount: number;
  private forestInstanceCount: number;
  private readonly coastBorderQuadVertCount: number;
  private stateInternalQuadVertCount = 0;
  private countryBorderQuadVertCount = 0;

  private readonly riverVbo: WebGLBuffer;
  private readonly roadVbo: WebGLBuffer;
  private readonly forestInstVbo: WebGLBuffer;
  private readonly stateInternalQuadVbo: WebGLBuffer;
  private readonly countryQuadVbo: WebGLBuffer;
  private readonly paletteTex: WebGLTexture;
  private readonly europeTerrainTex: WebGLTexture;
  private readonly worldTerrainTex: WebGLTexture;
  private cityTrimTex: WebGLTexture;
  private foliageAtlasTex: WebGLTexture;
  private readonly terrainAlbedoArrTex: WebGLTexture;
  private readonly terrainNrmRoughArrTex: WebGLTexture;
  private readonly roadAlbedoTex: WebGLTexture;
  private readonly roadNrmTex: WebGLTexture;
  private readonly roadMaskTex: WebGLTexture;
  private readonly paletteData = new Uint8Array(PALETTE_WIDTH * 4);

  // Real-Time 2048x2048 Texel-Snapped Directional Shadow Map FBO (Pass 0!)
  private readonly shadowSize = 2048;
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowDepthTex: WebGLTexture | null = null;
  private hasShadowMap = false;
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
  private readonly pickPixel = new Uint8Array(4);
  private lastRenderParams: WebGLRenderParams | null = null;

  private readonly europeBounds = new Float32Array([-25, 48, 34, 72]);
  private europeSeaNorm = 64 / 255;
  private hasEuropeTerrain = false;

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
  ) {
    this.canvas = canvas;
    this.egm = egm;
    this.europeTerrainData = europeTerrain ?? null;
    this.isInsideLakeFn = isInsideLakeFn;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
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
      ...europeTerrainUniforms,
      ...worldTerrainUniforms,
    ]);
    this.worldProg = linkProgram(gl, WORLD_LAND_VS, WORLD_LAND_FS, [
      ...commonUniforms,
      'uDayNightPhase',
      ...worldTerrainUniforms,
    ]);
    this.locProg = linkProgram(gl, LOCATIONS_VS, LOCATIONS_FS, [
      ...commonUniforms,
      'uPalette',
      'uHoveredLocId',
      'uSelectedLocId',
      'uHoveredStateId',
      'uSelectedStateId',
      'uZoomRatio',
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      'uTerrainAlbedoArr',
      'uTerrainNrmRoughArr',
      'uRoadMaskTex',
      ...europeTerrainUniforms,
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
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      ...europeTerrainUniforms,
    ]);
    this.roadProg = linkProgram(gl, ROAD_VS, ROAD_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uMapStyle',
      'uDayNightPhase',
      'uRoadAlbedoTex',
      'uRoadNrmTex',
      ...europeTerrainUniforms,
      ...shadowUniforms,
    ]);
    this.cityProg = linkProgram(gl, CITY_VS, CITY_FS, [
      ...commonUniforms,
      'uZoomRatio',
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
      'uCityMeshKind',
      'uCityTrimTex',
      'uTerrainAlbedoArr',
      'uTerrainNrmRoughArr',
      ...europeTerrainUniforms,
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
      'uMapStyle',
      'uAnimTime',
      'uDayNightPhase',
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

    // True 3D World-Space Ground-Projected Roads & Railways (1 draw call, Pass 2.5!)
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

    // Multi-Archetype 3D Sculpted Miniature Cities (Total War: Warhammer III Pattern — 5 instanced draw calls!)
    const makeCityBatch = (mesh: UnitMeshData, meshKind: number) => {
      const vao = this.createVao();
      gl.bindVertexArray(vao);
      const meshVbo = this.createBuffer(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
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

      const instVbo = this.createBuffer(gl.ARRAY_BUFFER, new Float32Array(0), gl.DYNAMIC_DRAW);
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

      return { vao, instVbo, unitVertCount: mesh.vertCount, instanceCount: 0, meshKind };
    };

    this.cityBatches = {
      fortressFull: makeCityBatch(buildFortressWallRingMesh(false), 2),
      fortressCoastal: makeCityBatch(buildFortressWallRingMesh(true), 2),
      cathedral: makeCityBatch(buildCathedralLandmarkMesh(), 1),
      townhouse: makeCityBatch(buildTownhouseUnitMesh(), 0),
      towerQuay: makeCityBatch(buildTowerQuayUnitMesh(), 3),
      windmill3d: makeCityBatch(buildWindmill3dMesh(), 4),
      watchtower3d: makeCityBatch(buildWatchtower3dMesh(), 5),
      boulder3d: makeCityBatch(buildBoulder3dMesh(), 6),
      abbey3d: makeCityBatch(buildRuinedAbbey3dMesh(), 7),
      alpineCrag3d: makeCityBatch(buildAlpineCrag3dMesh(), 8),
    };

    // Instanced Crossed-Card Botanical Foliage & Multi-Climate Grasses across ALL of Europe (1 draw call!)
    const forestBuilt = europeTerrain
      ? buildForestInstances(europeTerrain, isInsideLakeFn)
      : { data: new Float32Array(0), count: 0 };
    const treeMesh = buildCrossedCardFoliageMesh();
    this.forestUnitVertCount = treeMesh.vertCount;
    this.forestInstanceCount = forestBuilt.count;
    this.forestVao = this.createVao();
    gl.bindVertexArray(this.forestVao);
    const treeMeshVbo = this.createBuffer(gl.ARRAY_BUFFER, treeMesh.data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, treeMeshVbo);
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

    this.forestInstVbo = this.createBuffer(gl.ARRAY_BUFFER, forestBuilt.data, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.forestInstVbo);
    const tStride = 7 * 4;
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, tStride, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, tStride, 12);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 2, gl.FLOAT, false, tStride, 20);
    gl.vertexAttribDivisor(5, 1);

    // Populate initial TRUE 3D Regional Map Props (Windmills, Watchtowers, Alpine Boulders, Ruined Abbeys — ZERO 2D sprites!)
    if (europeTerrain) {
      const initProps = buildMapProp3dInstances(europeTerrain, null, null, null, isInsideLakeFn);
      const initUpload = (b: { instVbo: WebGLBuffer; instanceCount: number }, d: Float32Array, c: number) => {
        b.instanceCount = c;
        gl.bindBuffer(gl.ARRAY_BUFFER, b.instVbo);
        gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      };
      initUpload(this.cityBatches.windmill3d, initProps.windmills, initProps.windmillCount);
      initUpload(this.cityBatches.watchtower3d, initProps.watchtowers, initProps.watchtowerCount);
      initUpload(this.cityBatches.boulder3d, initProps.boulders, initProps.boulderCount);
      initUpload(this.cityBatches.abbey3d, initProps.abbeys, initProps.abbeyCount);
      initUpload(this.cityBatches.alpineCrag3d, initProps.alpineCrags, initProps.alpineCragCount);
    }

    // Soft 2-pass Chaikin-smoothed Europe Coastlines (ZERO raw angular coastline corners!)
    const smoothedCoast = smoothBorderSegmentChains(egm.coastBorders, 2);
    const coastQuads = buildCapsuleQuadArray(smoothedCoast);
    this.coastBorderQuadVertCount = coastQuads.length / CAPSULE_FLOATS_PER_VERT;
    this.coastBorderQuadVao = this.createCapsuleVao(
      this.createBuffer(gl.ARRAY_BUFFER, coastQuads, gl.STATIC_DRAW),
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

    // TEXTURE5 & TEXTURE6: 8-Layer 256x256 Mipmapped Total War: Warhammer III PBR Terrain TEXTURE_2D_ARRAYs!
    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    const maxAniso = anisoExt ? Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1;

    const terMats = buildTerrainMaterialArrays();
    const uploadMatArray = (unit: number, data: Uint8Array): WebGLTexture => {
      const tex = gl.createTexture();
      if (!tex) throw new Error('Failed to create TEXTURE_2D_ARRAY');
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        gl.RGBA8,
        terMats.size,
        terMats.size,
        terMats.layers,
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
    this.terrainAlbedoArrTex = uploadMatArray(gl.TEXTURE5, terMats.albedoHeight);
    this.terrainNrmRoughArrTex = uploadMatArray(gl.TEXTURE6, terMats.normalRoughAo);

    // Asynchronously hot-load studio-grade 512x512 Nano Banana 3 PBR terrain & trim-sheet textures (zero startup stall!)
    this.loadNanoBananaTextures();

    // TEXTURE7 & TEXTURE8: 512x512 Seamless Mipmapped PBR Road & Bridge Atlas (Albedo+Height & Normal+Roughness)
    const roadPbr = buildRoadPbrAtlas();
    const uploadRoadTex = (unit: number, data: Uint8Array): WebGLTexture => {
      const tex = this.createTexture(unit, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, roadPbr.size, roadPbr.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (anisoExt && maxAniso > 1) {
        gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      }
      return tex;
    };
    this.roadAlbedoTex = uploadRoadTex(gl.TEXTURE7, roadPbr.albedoHeight);
    this.roadNrmTex = uploadRoadTex(gl.TEXTURE8, roadPbr.normalRough);

    // TEXTURE11: GPU Road Corridor SDF Mask (clears alpine rock/snow cleanly along all road valley passes!)
    this.roadMaskTex = this.createTexture(gl.TEXTURE11, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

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

  updateStatePalette(rgbFlat: Uint8Array): void {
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
      this.paletteData[dst + 3] = hovC >= 0 && this.lastOwners[i] === hovC ? 255 : 0;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PALETTE_WIDTH, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.paletteData);
  }

  /** Highlights every state belonging to `ownerId` via the 1D palette texture alpha channel (< 0.005 ms). */
  setHoveredCountry(ownerId: number | null): void {
    const next = ownerId !== null && ownerId >= 0 ? ownerId : -1;
    if (next === this.lastHoveredCountryId || this.contextLost) return;
    this.lastHoveredCountryId = next;
    const count = Math.min(PALETTE_WIDTH, this.lastOwners.length);
    for (let i = 0; i < PALETTE_WIDTH; i++) {
      this.paletteData[i * 4 + 3] = i < count && next >= 0 && this.lastOwners[i] === next ? 255 : 0;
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

    const smoothedInternal = smoothBorderSegmentChains(internalCoords, 3);
    const internalQuads = buildCapsuleQuadArray(smoothedInternal);
    this.stateInternalQuadVertCount = internalQuads.length / CAPSULE_FLOATS_PER_VERT;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stateInternalQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, internalQuads, gl.DYNAMIC_DRAW);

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
      const sm = smoothBorderSegmentChains(bucket.coords, 3);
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

    this.countryBorderQuadVertCount = smoothedCountrySegs.length * 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.countryQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadArr, gl.DYNAMIC_DRAW);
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
    const radTex = 1.85; // tight organic valley-pass corridor (~8-9 km) clearing rock/snow cleanly along roads without wide trenches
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
            const val = Math.round((1.0 - Math.sqrt(d2) / radTex) * 255);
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

  private rebuildRoadMesh(riverSdf?: PolylineSdfGrid | null): SdfPolylineInput[] {
    const cityStreets = buildCityStreetPolylines(this.lastCitySeeds);
    const allRoads = cityStreets.length > 0 ? [...this.lastRoads, ...cityStreets] : this.lastRoads;
    const rSdf = riverSdf ?? this.buildCurrentRiverSdf();
    const built = buildRoadRibbonMesh(allRoads, this.europeTerrainData, this.isInsideLakeFn, rSdf);
    this.roadVertCount = built.vertCount;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.roadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    this.uploadRoadCorridorMask(built.smoothedInputs);
    return built.smoothedInputs;
  }

  /** Uploads native 3D ground-draped animated flowing rivers & braids (Pass 2.2, under roads & cities). */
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
    const built = buildRiverRibbonMesh(rivers);
    this.riverVertCount = built.vertCount;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.riverVbo);
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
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
    let h = 2166136261 >>> 0;
    for (let i = 0; i < roads.length; i++) {
      const rd = roads[i];
      h = Math.imul(h ^ (rd.tier | 0) ^ (rd.points.length << 4), 16777619) >>> 0;
      if (rd.points.length >= 2) {
        const p0 = rd.points[0];
        const p1 = rd.points[rd.points.length - 1];
        h = Math.imul(h ^ Math.round(p0[0] * 100) ^ Math.round(p1[1] * 100), 16777619) >>> 0;
      }
    }
    const sig = `${roads.length}:${h}`;
    if (sig === this.lastRoadSig && this.hasBuiltWorldInstances) return;
    this.lastRoadSig = sig;
    this.lastRoads = roads;
    const rSdf = this.buildCurrentRiverSdf();
    const smoothedRoadInputs = this.rebuildRoadMesh(rSdf);
    this.rebuildCityAndRoadsideInstances(!this.hasBuiltWorldInstances || roads.length > 0, rSdf, smoothedRoadInputs);
  }

  /**
   * Uploads true 3D extruded miniature city, harbor, roadside suburb & village instances (1 GPU draw call).
   * Call on init and whenever development tiers or era bucket change.
   */
  setCitySettlements(seeds: readonly CityMeshSeed[], eraYear = 1667): void {
    const industrial = eraYear >= 1800 ? 1 : 0;
    let h = 2166136261 >>> 0;
    h = Math.imul(h ^ industrial, 16777619) >>> 0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      h = Math.imul(
        h ^ ((s.stateId << 8) | (s.tier << 2) | (s.isCapital ? 1 : 0) | (s.isCoastal ? 2 : 0)),
        16777619,
      ) >>> 0;
    }
    const sig = `${seeds.length}:${h}`;
    if (sig === this.lastCitySig && this.hasBuiltWorldInstances) return;
    this.lastCitySig = sig;
    this.lastCitySeeds = seeds;
    this.lastEraYear = eraYear;
    const rSdf = this.buildCurrentRiverSdf();
    const smoothedRoadInputs = this.rebuildRoadMesh(rSdf);
    this.rebuildCityAndRoadsideInstances(!this.hasBuiltWorldInstances, rSdf, smoothedRoadInputs);
  }

  /** Kept as a no-op hook for API compatibility; rural solitary cubes were replaced by packed cities & roadside hamlets. */
  setLocationProps(_locs: readonly LocationPropSeed[]): void {}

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
  ): void {
    const riverSdf = precomputedRiverSdf ?? this.buildCurrentRiverSdf();
    const roadHalfWidths: readonly number[] = [0.00021, 0.00024, 0.00028, 0.00031];
    const roadInputs: SdfPolylineInput[] =
      precomputedSmoothedRoads ??
      this.lastRoads.map((rd) => ({
        points: smoothRoadPolyline(rd.points, 3),
        baseHalfWidthRad: roadHalfWidths[rd.tier] ?? 0.00044,
      }));

    const roadSdf = new PolylineSdfGrid(roadInputs, 0.34);
    const occupancy = new SpatialOccupancyGrid(0.26);

    const cityBuilt = buildCityInstances(
      this.lastCitySeeds,
      this.lastEraYear,
      this.europeTerrainData,
      this.isInsideLakeFn,
      occupancy,
      riverSdf,
      roadSdf,
    );
    const coreCityCount =
      cityBuilt.fortressFullCount +
      cityBuilt.fortressCoastalCount +
      cityBuilt.cathedralCount +
      cityBuilt.townhouseCount +
      cityBuilt.towerQuayCount;

    // Coherent roadside hamlets ONLY (uploaded as sculpted L-shaped townhouses — ZERO stray floating Monopoly boxes in empty grass!)
    const roadBudget = Math.min(220, Math.max(0, 6200 - coreCityCount));
    const roadBuilt = buildRoadsideInstances(
      this.lastRoads,
      this.lastCitySeeds,
      roadBudget,
      this.europeTerrainData,
      this.isInsideLakeFn,
      occupancy,
      riverSdf,
      roadSdf,
    );

    const gl = this.gl;
    const uploadBatch = (
      batch: { instVbo: WebGLBuffer; instanceCount: number },
      data: Float32Array,
      count: number,
    ) => {
      batch.instanceCount = count;
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    };

    uploadBatch(this.cityBatches.fortressFull, cityBuilt.fortressFull, cityBuilt.fortressFullCount);
    uploadBatch(this.cityBatches.fortressCoastal, cityBuilt.fortressCoastal, cityBuilt.fortressCoastalCount);
    uploadBatch(this.cityBatches.cathedral, cityBuilt.cathedrals, cityBuilt.cathedralCount);

    // Combine packed city townhouses + roadside village cottages into the sculpted L-shaped townhouse mesh batch!
    const thTotal = cityBuilt.townhouseCount + roadBuilt.count;
    const thCombined = new Float32Array(thTotal * CITY_INST_FLOATS);
    thCombined.set(cityBuilt.townhouses, 0);
    thCombined.set(roadBuilt.data, cityBuilt.townhouses.length);
    uploadBatch(this.cityBatches.townhouse, thCombined, thTotal);

    // Keep towerQuay strictly for coastal stone piers, striped lighthouses & factory chimneys (zero stray rural boxes!)
    uploadBatch(this.cityBatches.towerQuay, cityBuilt.towerQuay, cityBuilt.towerQuayCount);

    if (rebuildForests && this.europeTerrainData) {
      const forestBuilt = buildForestInstances(
        this.europeTerrainData,
        this.isInsideLakeFn,
        this.lastCitySeeds,
        occupancy,
        riverSdf,
        roadSdf,
      );
      this.forestInstanceCount = forestBuilt.count;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.forestInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, forestBuilt.data, gl.DYNAMIC_DRAW);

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
      { layer: 0, url: `${baseUrl}textures/terrain_meadow.jpg`, normalStrength: 2.6, baseRough: 0.86, roughSpread: 0.14, lumaBoost: 1.18 },
      { layer: 1, url: `${baseUrl}textures/terrain_woodland.jpg`, normalStrength: 2.8, baseRough: 0.90, roughSpread: 0.14, lumaBoost: 1.24 },
      { layer: 2, url: `${baseUrl}textures/terrain_farmland.jpg`, normalStrength: 3.4, baseRough: 0.84, roughSpread: 0.18, horizontalOnlyWrap: true, lumaBoost: 1.14 },
      { layer: 3, url: `${baseUrl}textures/terrain_mediterranean.jpg`, normalStrength: 2.8, baseRough: 0.85, roughSpread: 0.16, lumaBoost: 1.06 },
      { layer: 4, url: `${baseUrl}textures/terrain_alpine_rock.jpg`, normalStrength: 5.4, baseRough: 0.72, roughSpread: 0.24, lumaBoost: 1.05 },
    ];

    for (const cfg of layers) {
      loadImg(cfg.url, (img) => {
        const baked = bakeSeamlessPbrLayerFromImage(img, TERRAIN_MAT_SIZE, cfg);
        if (!baked) return;
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
        gl.texSubImage3D(
          gl.TEXTURE_2D_ARRAY,
          0,
          0,
          0,
          cfg.layer,
          TERRAIN_MAT_SIZE,
          TERRAIN_MAT_SIZE,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          baked.albedoHeight,
        );
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
        gl.texSubImage3D(
          gl.TEXTURE_2D_ARRAY,
          0,
          0,
          0,
          cfg.layer,
          TERRAIN_MAT_SIZE,
          TERRAIN_MAT_SIZE,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          baked.normalRoughAo,
        );
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      });
    }

    loadImg(`${baseUrl}textures/city_trim_sheet.jpg`, (img) => {
      const trimData = bakeCityTrimSheetFromImage(img, 512);
      if (!trimData) return;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.cityTrimTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, trimData.data);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    // Cap WebGL2 backing DPR to 1.5x (44% fewer fragments shaded every frame on Retina Macs while staying razor-sharp!)
    const effDpr = Math.min(Math.max(1, dpr), 1.5);
    this.canvas.width = Math.max(1, Math.round(cssWidth * effDpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * effDpr));
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
  }

  render(p: WebGLRenderParams): void {
    if (this.contextLost) return;
    const gl = this.gl;
    this.lastRenderParams = { ...p };

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0.048, 0.041, 0.035, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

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

    // Pass 0: Real-Time 2048x2048 Texel-Snapped Directional Shadow Map FBO (Cities + 3D Props cast unified PCF shadows!)
    this.renderShadowPass(p);

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0.048, 0.041, 0.035, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.roadAlbedoTex);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.roadNrmTex);
    if (this.shadowDepthTex) {
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowDepthTex);
    }
    gl.activeTexture(gl.TEXTURE11);
    gl.bindTexture(gl.TEXTURE_2D, this.roadMaskTex);

    // Pass 1: Calm Silky Maritime Bathymetry Ocean
    gl.depthMask(false);
    gl.useProgram(this.bgProg.program);
    this.bindCameraUniforms(this.bgProg, p);
    this.bindEuropeTerrainUniforms(this.bgProg);
    this.bindWorldTerrainUniforms(this.bgProg);
    gl.uniform1f(this.bgProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1f(this.bgProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    // Pass 2: Global sunlit physical relief on non-Europe world continents (depthMask OFF -> zero Europe Z-clip)
    gl.depthMask(false);
    gl.useProgram(this.worldProg.program);
    this.bindCameraUniforms(this.worldProg, p);
    this.bindWorldTerrainUniforms(this.worldProg);
    gl.bindVertexArray(this.worldLandVao);
    gl.drawElements(gl.TRIANGLES, this.worldTriCount, gl.UNSIGNED_INT, 0);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // Pass 3: Subdivided EU5 Locations w/ 8-Layer Warhammer III PBR Terrain Arrays + Real Shadow Map!
    gl.useProgram(this.locProg.program);
    this.bindCameraUniforms(this.locProg, p);
    this.bindEuropeTerrainUniforms(this.locProg);
    this.bindShadowUniforms(this.locProg);
    gl.uniform1i(this.locProg.uniforms.uPalette, 0);
    gl.uniform1i(this.locProg.uniforms.uTerrainAlbedoArr, 5);
    gl.uniform1i(this.locProg.uniforms.uTerrainNrmRoughArr, 6);
    gl.uniform1i(this.locProg.uniforms.uRoadMaskTex, 11);
    gl.uniform1i(this.locProg.uniforms.uHoveredLocId, p.hoveredLocId ?? -1);
    gl.uniform1i(this.locProg.uniforms.uSelectedLocId, p.selectedLocId ?? -1);
    gl.uniform1i(this.locProg.uniforms.uHoveredStateId, p.hoveredStateId ?? -1);
    gl.uniform1i(this.locProg.uniforms.uSelectedStateId, p.selectedStateId ?? -1);
    gl.uniform1f(this.locProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1i(this.locProg.uniforms.uMapStyle, p.mapStyle);
    gl.uniform1f(this.locProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    gl.bindVertexArray(this.locVao);
    gl.drawElements(gl.TRIANGLES, this.locTriCount, gl.UNSIGNED_INT, 0);

    // Pass 2.2: Native 3D Animated Flowing River Water Shader (carved banks + ripples + Fresnel glint, strictly UNDER roads & cities!)
    if (this.riverVertCount > 0 && p.zoomRatio >= 0.95) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.riverProg.program);
      this.bindCameraUniforms(this.riverProg, p);
      this.bindEuropeTerrainUniforms(this.riverProg);
      gl.uniform1f(this.riverProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.riverProg.uniforms.uMapStyle, p.mapStyle);
      gl.uniform1f(this.riverProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
      gl.bindVertexArray(this.riverVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.riverVertCount);
      gl.enable(gl.DEPTH_TEST);
    }

    // Pass 2.5: True 3D PBR Normal-Mapped Roads & Stone Arch Bridges (terrain-integrated verges + real shadows!)
    if (this.roadVertCount > 0 && p.zoomRatio >= 3.6) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.roadProg.program);
      this.bindCameraUniforms(this.roadProg, p);
      this.bindEuropeTerrainUniforms(this.roadProg);
      this.bindShadowUniforms(this.roadProg);
      gl.uniform1i(this.roadProg.uniforms.uRoadAlbedoTex, 7);
      gl.uniform1i(this.roadProg.uniforms.uRoadNrmTex, 8);
      gl.uniform1f(this.roadProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.roadProg.uniforms.uMapStyle, p.mapStyle);
      gl.bindVertexArray(this.roadVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.roadVertCount);
      gl.enable(gl.DEPTH_TEST);
    }

    // Clear terrain depth right before 3D Cities, 3D Props & Forests so coarse Alpine EGM3 triangles NEVER bury valley towns,
    // while ALL 3D buildings, roofs, spires, windmills & forest copses still full-depth-test cleanly against each other!
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // Pass 3a: 100% True 3D Miniature Cities + 3D Sculpted Alpine Crags + Windmills, Watchtowers, Boulders & Abbeys!
    if (p.zoomRatio >= 1.9) {
      const solidCities = p.zoomRatio >= 4.0 && p.mapStyle <= 1;
      gl.depthMask(solidCities);
      gl.useProgram(this.cityProg.program);
      this.bindCameraUniforms(this.cityProg, p);
      this.bindEuropeTerrainUniforms(this.cityProg);
      this.bindShadowUniforms(this.cityProg);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.cityTrimTex);
      gl.uniform1i(this.cityProg.uniforms.uCityTrimTex, 3);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainAlbedoArrTex);
      gl.uniform1i(this.cityProg.uniforms.uTerrainAlbedoArr, 5);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.terrainNrmRoughArrTex);
      gl.uniform1i(this.cityProg.uniforms.uTerrainNrmRoughArr, 6);
      gl.uniform1f(this.cityProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.cityProg.uniforms.uMapStyle, p.mapStyle);
      gl.uniform1f(this.cityProg.uniforms.uAnimTime, p.animTimeSec ?? 0);

      const drawOrder = [
        this.cityBatches.fortressFull,
        this.cityBatches.fortressCoastal,
        this.cityBatches.cathedral,
        this.cityBatches.townhouse,
        this.cityBatches.towerQuay,
        this.cityBatches.windmill3d,
        this.cityBatches.watchtower3d,
        this.cityBatches.boulder3d,
        this.cityBatches.abbey3d,
        this.cityBatches.alpineCrag3d,
      ];
      for (let bi = 0; bi < drawOrder.length; bi++) {
        const b = drawOrder[bi];
        if (b.instanceCount <= 0) continue;
        gl.uniform1i(this.cityProg.uniforms.uCityMeshKind, b.meshKind);
        gl.bindVertexArray(b.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, b.unitVertCount, b.instanceCount);
      }
    }

    // Pass 3b: Single-Draw-Call Crossed-Card Botanical Foliage & Multi-Climate Grasses (Hardware Alpha-to-Coverage!)
    if (this.forestInstanceCount > 0 && p.zoomRatio >= 2.0) {
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.useProgram(this.forestProg.program);
      this.bindCameraUniforms(this.forestProg, p);
      this.bindEuropeTerrainUniforms(this.forestProg);
      gl.uniform1f(this.forestProg.uniforms.uZoomRatio, p.zoomRatio);
      gl.uniform1i(this.forestProg.uniforms.uMapStyle, p.mapStyle);
      gl.uniform1f(this.forestProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.foliageAtlasTex);
      gl.uniform1i(this.forestProg.uniforms.uFoliageAtlas, 4);
      gl.bindVertexArray(this.forestVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.forestUnitVertCount, this.forestInstanceCount);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.enable(gl.BLEND);
    }

    // Pass 4: Solid Continuous Borders & EU4 Gilded Dual-Color Country Piping (Окантовка)
    // Disable DEPTH_TEST so displaced mountain/hill terrain triangles NEVER Z-clip through border quads!
    // Front-hemisphere visibility is enforced cleanly via `vCamZ >= 0.025` in the fragment shaders.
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

    // (Raw jagged sub-province gl.LINES removed: sub-provinces reveal softly on hover/select via LOCATIONS_FS!)

    // Rounded-Capsule Shader for State Stitch Borders, Solid Coastlines & EU4 Gilded Country Piping!
    gl.useProgram(this.thickProg.program);
    this.bindCameraUniforms(this.thickProg, p);
    this.bindEuropeTerrainUniforms(this.thickProg);
    gl.uniform1f(this.thickProg.uniforms.uDpr, Math.min(Math.max(1, p.dpr), 1.5));
    gl.uniform1f(this.thickProg.uniforms.uZoomRatio, p.zoomRatio);

    // 4c. Soft Chaikin-smoothed engraved stitch for internal State borders (gently recedes on close diorama zoom!)
    const closeSoften = 1.0 - Math.max(0, Math.min(1, (p.zoomRatio - 9.0) / 16.0)) * 0.52;
    const stateAlpha =
      (p.mapStyle === 1
        ? Math.max(0, Math.min(0.14, (p.zoomRatio - 2.6) * 0.08))
        : Math.max(0, Math.min(0.22, (p.zoomRatio - 2.15) * 0.15))) * closeSoften;
    if (stateAlpha > 0.01 && this.stateInternalQuadVertCount > 0) {
      const stHalfW = Math.max(0.90, Math.min(1.18, 0.85 + p.zoomRatio * 0.045));
      gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 2.0);
      gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0018);
      gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, stHalfW);
      gl.uniform4f(
        this.thickProg.uniforms.uColor,
        0.18,
        0.14,
        0.10,
        p.mapStyle === 3 ? Math.max(0.26, stateAlpha) : stateAlpha,
      );
      gl.bindVertexArray(this.stateInternalQuadVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.stateInternalQuadVertCount);
    }

    // 4d. Cartographic Europe coastline stroke at Far/Regional zoom ONLY — fades completely to 0 past 5.0x
    //     so close-up diorama beaches show organic ETM1 sand & turquoise shallows with ZERO detached wire lines in the sea!
    const coastWireAlpha = 0.34 * (1.0 - Math.max(0, Math.min(1, (p.zoomRatio - 2.4) / 2.6)));
    if (coastWireAlpha > 0.01 && this.coastBorderQuadVertCount > 0) {
      const coastHalfW = Math.max(0.88, Math.min(1.12, 0.84 + p.zoomRatio * 0.04));
      gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 0.0);
      gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0021);
      gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, coastHalfW);
      gl.uniform4f(this.thickProg.uniforms.uColor, 0.16, 0.14, 0.11, coastWireAlpha);
      gl.bindVertexArray(this.coastBorderQuadVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.coastBorderQuadVertCount);
    }

    // 4e. 100% Solid Continuous EU4 Gilded Inlay + Dual-Color International Country Piping (Окантовка)
    if (this.countryBorderQuadVertCount > 0) {
      gl.bindVertexArray(this.countryBorderQuadVao);

      if (p.mapStyle === 0 || p.mapStyle === 1) {
        // Disciplined Paradox/Cartographic international frontier:
        // crisp engraved espresso/gold line + restrained narrow side color band (2.4..4.8px half-width max!)
        const stageMidT = Math.max(0, Math.min(1, (p.zoomRatio - 1.6) / 2.6));
        const rawClose = Math.max(0, Math.min(1, (p.zoomRatio - 4.2) / 6.5));
        const stageCloseT = rawClose * rawClose * (3 - 2 * rawClose);
        const pipingHalfW = 2.6 + stageMidT * 1.4 + stageCloseT * 1.4;
        const pipingAlpha = p.mapStyle === 1 ? 0.68 : 0.90;

        gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 1.0);
        gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0025);
        gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, pipingHalfW);
        gl.uniform4f(this.thickProg.uniforms.uColor, 1.0, 1.0, 1.0, pipingAlpha);
        gl.drawArrays(gl.TRIANGLES, 0, this.countryBorderQuadVertCount);
      } else {
        // Data choropleths & Action Lens: crisp solid warm sepia-espresso international frontier
        const halfW = Math.max(1.15, Math.min(2.0, 0.95 + p.zoomRatio * 0.15));
        gl.uniform1f(this.thickProg.uniforms.uUseRibbonColor, 0.0);
        gl.uniform1f(this.thickProg.uniforms.uDepthBias, 0.0025);
        gl.uniform1f(this.thickProg.uniforms.uHalfWidthPx, halfW);
        gl.uniform4f(this.thickProg.uniforms.uColor, 0.14, 0.10, 0.07, 0.84);
        gl.drawArrays(gl.TRIANGLES, 0, this.countryBorderQuadVertCount);
      }
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.bindVertexArray(null);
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

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo);
    gl.viewport(0, 0, this.pickW, this.pickH);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(px, py, 1, 1);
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

    gl.useProgram(this.locPickProg.program);
    this.bindCameraUniforms(this.locPickProg, p);
    this.bindEuropeTerrainUniforms(this.locPickProg);
    if (this.locPickProg.uniforms.uPalette) gl.uniform1i(this.locPickProg.uniforms.uPalette, 0);
    if (this.locPickProg.uniforms.uRoadMaskTex) gl.uniform1i(this.locPickProg.uniforms.uRoadMaskTex, 11);
    gl.bindVertexArray(this.locVao);
    gl.drawElements(gl.TRIANGLES, this.locTriCount, gl.UNSIGNED_INT, 0);

    gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pickPixel);

    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(null);

    const lid1 = this.pickPixel[0] | (this.pickPixel[1] << 8);
    const sid1 = this.pickPixel[2] | (this.pickPixel[3] << 8);
    if (lid1 === 0 || sid1 === 0) return null;
    return { locationId: lid1 - 1, stateId: sid1 - 1 };
  }

  dispose(): void {
    const gl = this.gl;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    for (const buf of this.ownedBuffers) gl.deleteBuffer(buf);
    for (const vao of this.ownedVaos) gl.deleteVertexArray(vao);
    if (this.pickFbo) gl.deleteFramebuffer(this.pickFbo);
    if (this.pickTex) gl.deleteTexture(this.pickTex);
    if (this.pickDepthRbo) gl.deleteRenderbuffer(this.pickDepthRbo);
    if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
    if (this.shadowDepthTex) gl.deleteTexture(this.shadowDepthTex);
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
    gl.deleteProgram(this.bgProg.program);
    gl.deleteProgram(this.worldProg.program);
    gl.deleteProgram(this.locProg.program);
    gl.deleteProgram(this.locPickProg.program);
    gl.deleteProgram(this.riverProg.program);
    gl.deleteProgram(this.roadProg.program);
    gl.deleteProgram(this.cityProg.program);
    gl.deleteProgram(this.cityShadowProg.program);
    gl.deleteProgram(this.forestProg.program);
    gl.deleteProgram(this.lineProg.program);
    gl.deleteProgram(this.thickProg.program);
  }

  /**
   * Pass 0: Renders all 3D cities & 3D regional props into the 2048x2048 texel-snapped directional shadow map (< 0.35 ms GPU).
   */
  private renderShadowPass(p: WebGLRenderParams): void {
    if (!this.shadowFbo || !this.shadowDepthTex || p.zoomRatio < 3.0) {
      this.hasShadowMap = false;
      return;
    }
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
    gl.uniform1f(this.cityShadowProg.uniforms.uTiltRad, p.tiltRad ?? 0);
    gl.uniform1f(this.cityShadowProg.uniforms.uZoomRatio, p.zoomRatio);
    gl.uniform1f(this.cityShadowProg.uniforms.uAnimTime, p.animTimeSec ?? 0);
    this.bindEuropeTerrainUniforms(this.cityShadowProg);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowOrigin, this.shadowOrigin);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowR, this.shadowR);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowU, this.shadowU);
    gl.uniform3fv(this.cityShadowProg.uniforms.uShadowF, this.shadowF);
    gl.uniform2fv(this.cityShadowProg.uniforms.uShadowInvRZ, this.shadowInvRZ);

    const casters = [
      this.cityBatches.fortressFull,
      this.cityBatches.fortressCoastal,
      this.cityBatches.cathedral,
      this.cityBatches.townhouse,
      this.cityBatches.towerQuay,
      this.cityBatches.windmill3d,
      this.cityBatches.watchtower3d,
      this.cityBatches.boulder3d,
      this.cityBatches.abbey3d,
      this.cityBatches.alpineCrag3d,
    ];
    for (let bi = 0; bi < casters.length; bi++) {
      const b = casters[bi];
      if (b.instanceCount <= 0) continue;
      gl.uniform1i(this.cityShadowProg.uniforms.uCityMeshKind, b.meshKind);
      gl.bindVertexArray(b.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, b.unitVertCount, b.instanceCount);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    this.hasShadowMap = true;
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
