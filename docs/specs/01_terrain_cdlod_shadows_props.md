# Sovereign Atlas — Spec 01: Tiled 16-bit CDLOD Terrain, Directional Shadow Map & 3D Instanced Props

> Generated via Gemini Web Ultra (https://gemini.google.com/app/647e9554fe15c222)

## 1. Tiled 16-bit CDLOD Terrain on a World Map

### 1.1 Projection Trade-off: Equirectangular vs. Cube-Sphere

For a 1667–1936 grand strategy game, the playable theatre is bounded roughly between 72∘N and 58∘S (excluding polar ice caps).

| Criterion | Equirectangular (2:1 Cylinder, Clamped Latitudes) | Cube-Sphere (6 Quadtrees) |
| --- | --- | --- |
| **Seam / Topology Complexity** | 1 vertical seam at (trivially handled via `GL_REPEAT` on U). | 12 cube-edge seams requiring neighbor LOD cross-face stitching. |
| **Pixel Distortion** | horizontal stretch; at (Scandinavia), horizontal texel density. Acceptable if clamped at . | Uniform () everywhere, including poles. |
| **2D Map / Political Overlay Fit** | Native 1:1 mapping for flat province ID textures, strategic zoom-out, and SVG/vector borders. | Requires spherical UV projection or 6-face province ID atlases. |
| **Verdict** | **Recommended.** Standard for EU5 / Victoria 3 / Imperator. Wrap X seamlessly in the camera & tile fetcher; clamp Y to . | Only justified if orbital camera rotation or polar naval routes are core mechanics. |

### 1.2 Quadtree Tile Pyramid & LRU Cache

Start with a single base grid mesh (a 33×33 vertex patch = 32×32 quads = 2,048 triangles) instanced for every visible quadtree node.

- **World Root:** 2 root quadtrees side-by-side (Western Hemisphere [−180∘,0∘], Eastern Hemisphere [0∘,+180∘]) to form a 2:1 equirectangular plane.
- **LOD Depth:** 6 levels (`LOD 0` = coarsest, `LOD 5` = finest).

  - `LOD 0`: 2×1 tiles (world view).
  - `LOD 5`: 64×32=2,048 tiles. At 256×256 height samples per tile, total virtual resolution is 16,384×8,192 (≈2.4 km/texel at the equator, ≈1.2 km/texel in Europe).
- **GPU Tile Atlas (Texture2DArray):**

  - Allocate a fixed `TEXTURE_2D_ARRAY` of **256 layers** at 258×258 (256 interior + 1px border gutter on all 4 sides to prevent bilinear filtering seams between adjacent tiles).
  - **VRAM Budget (256-slot LRU cache):**

    - Elevation (`RG8`, 16-bit): 2582×2 B×256≈34.1 MB
    - Normal + AO (`RG8` octahedral or `RGBA8` BC5/DXT5): 2582×4 B×256≈68.2 MB (or 17 MB with `EXT_texture_compression_bptc` / `WEBGL_compressed_texture_s3tc`)
    - Biome Splatmap (`RGBA8`, 4 weights): 2582×4 B×256≈68.2 MB
    - **Total:** ≈170 MB uncompressed, or ≈68 MB with BC3/BC5.
- **Streaming & LRU Eviction:**

  - Rust/WASM runs frustum culling + screen-space error (SSE) traversal every frame, outputting a flat array of active `NodeInstance` structs.
  - If a required `(lod, x, y)` tile is missing from the GPU array, render its nearest loaded ancestor (adjusting UV scale/offset) and enqueue an async `fetch()` + `texSubImage3D()` upload (capped at 2 tile uploads per frame to prevent frame-time spikes).

### 1.3 16-bit Elevation Encoding & CDLOD Vertex Morphing

WebGL2 does not guarantee linear filtering (`GL_LINEAR`) on `R16F` or `R16UI` without extensions (`OES_texture_float_linear` is widely supported, but `RG8` is universally filterable with zero extensions).

- **Encoding (`RG8`):** Map elevation h∈[−1000 m,8848 m] to unsigned 16-bit integer u=⌊h+10009848×65535⌋. Store `R = (u >> 8) / 255.0`, `G = (u & 0xFF) / 255.0`.
- **Note on Filtering:** Hardware bilinear filtering on `RG8` corrupts the low byte (`G`) across high-byte (`R`) rollovers. Either use `R16F` (check `OES_texture_float_linear`—supported on >98% of WebGL2 GPUs) or perform manual 4-tap bilinear decode in the vertex shader. **`R16F` with `OES_texture_float_linear` is the preferred path** (same 2 bytes/texel, native hardware filtering).

#### CDLOD Morphing Formula (Zero T-Junctions, Zero Popping)

For each quadtree node at level L, define a morph range [dstart(L),dend(L)], where dend(L) is the maximum camera distance at which level L is selected, and dstart(L)=0.7⋅dend(L).

The morph factor α∈[0,1] is:

α=clamp(dcam−dstart(L)dend(L)−dstart(L),0.0,1.0)

As α→1, odd-indexed vertices in the 33×33 grid slide onto their even-indexed neighbors, seamlessly degenerating the mesh to match the parent LOD's vertex layout before the swap occurs.

OpenGL Shading Language

```
#version 300 es
precision highp float;

// Base 33x33 grid vertex in [0..32]
layout(location = 0) in vec2 a_gridPos;

// Per-instance attributes (divisor = 1)
layout(location = 1) in vec4 a_nodeRect;   // xy = world min, zw = world size
layout(location = 2) in vec4 a_morphConst; // x = morphStart, y = invMorphRange, z = tileLayer, w = lodLevel

uniform sampler2DArray u_heightAtlas;
uniform mat4 u_viewProj;
uniform vec3 u_cameraPos;
uniform float u_heightScale;

out vec2 v_tileUV;
out float v_tileLayer;
out vec3 v_worldPos;

const float GRID_DIM = 32.0; // 32 quads per patch
const float ATLAS_SIZE = 258.0;

// Snaps odd vertices toward even parent grid positions
vec2 morphVertex(vec2 gridPos, float morphFactor) {
    vec2 fracPart = fract(gridPos * 0.5) * 2.0; // 0.0 for even, 1.0 for odd
    return gridPos - fracPart * morphFactor;
}

float sampleHeight(vec2 uv, float layer) {
    // Remap [0, 1] into [1/258, 257/258] to respect 1px gutter
    vec2 atlasUV = (uv * 256.0 + 1.0) / ATLAS_SIZE;
    return texture(u_heightAtlas, vec3(atlasUV, layer)).r * u_heightScale;
}

void main() {
    vec2 normPos = a_gridPos / GRID_DIM;
    vec2 worldXZ = a_nodeRect.xy + normPos * a_nodeRect.zw;

    // Sample unmorphed height for accurate 3D distance check
    float hRaw = sampleHeight(normPos, a_morphConst.z);
    float dist = distance(u_cameraPos, vec3(worldXZ.x, hRaw, worldXZ.y));

    float morph = clamp((dist - a_morphConst.x) * a_morphConst.y, 0.0, 1.0);
    vec2 morphedGrid = morphVertex(a_gridPos, morph);
    vec2 morphedNorm = morphedGrid / GRID_DIM;

    vec2 finalXZ = a_nodeRect.xy + morphedNorm * a_nodeRect.zw;
    float finalH = sampleHeight(morphedNorm, a_morphConst.z);

    v_tileUV = morphedNorm;
    v_tileLayer = a_morphConst.z;
    v_worldPos = vec3(finalXZ.x, finalH, finalXZ.y);
    gl_Position = u_viewProj * vec4(v_worldPos, 1.0);
}
```

### 1.4 Physical River-Gorge Carving & Offline DEM Pipeline

Carving rivers into the heightfield offline avoids Z-fighting and creates realistic shadowed valleys.

**Offline Pipeline (Python + `rasterio` + `scipy` + `shapely`):**

1. **Source Data:**

  - Elevation: ETOPO 2022 (15 arc-second global) blended with SRTM 90m for Europe/Mediterranean.
  - Rivers/Lakes: Natural Earth 10m Rivers (`ne_10m_rivers_lake_centerlines.shp`), filtered by Strahler stream order / `scalerank`.
  - Biomes: Koppen-Geiger climate classification + ESA WorldCover (forest, steppe, desert, alpine, farmland).
1. **River Carving Pass (at max LOD resolution, 16384×8192):**

  - Rasterize river polylines into a signed distance field (SDF) d(x,y) in pixels using `scipy.ndimage.distance_transform_edt`.
  - Apply a smoothstep bank profile with river width W (scaled by `scalerank`) and gorge depth D:

hcarved=horig−D⋅(1.0−smoothstep(0.0,W,d(x,y)))
  - Enforce monotonic downstream elevation (preventing rivers from flowing uphill over DEM noise) via a priority-flood pass along the river pixels.
1. **Normal & Splatmap Generation:**

  - Compute Sobel gradients (∂h∂x,∂h∂z) on the *carved* 16-bit heightfield to generate the normal map.
  - Pack 4 biome weights into `RGBA8` splatmap (e.g., `R`: Grass/Farmland, `G`: Rock/Alpine [boosted by slope 1−Ny], `B`: Arid/Desert, `A`: Snow/Tundra).
1. **Mip Pyramid & Tile Slicing:**

  - Downsample from `LOD 5` down to `LOD 0` using a 2×2 box filter (for height/splat) and re-normalized vector average (for normals).
  - Slice each level into 258×258 tiles (including 1px neighbor overlap) and export as raw binary `.r16f` (compressed with Brotli/Gzip) + WebP/KTX2 for normals and splatmaps.

## 2. Real-Time Directional Shadow Map (2048x2048 FBO)

### 2.1 Frustum-Fitted Orthographic Matrix & Texel-Snapping

A grand strategy diorama camera is tilted (≈40∘–65∘) and pans constantly. Without texel-snapping, shadow edges shimmer violently as the camera moves.

**Algorithm (TypeScript / Rust):**

1. Compute the 8 world-space corners of the active camera frustum, clamping the far plane to `SHADOW_MAX_DIST` (e.g., 150 world units—beyond this, strategic zoom fades out 3D shadows into baked terrain AO).
1. Compute the frustum bounding sphere: center C and radius R (using a bounding sphere makes the orthographic projection size invariant to camera yaw/pitch, eliminating rotation shimmer).
1. Build the light view matrix Vlight=lookAt(C−Ldir⋅R,C,Uup).
1. **Texel Snapping:**

  - World units per shadow texel: s=2R2048.0.
  - Transform C into light space: CL=Vlight⋅C.
  - Snap x,y to the texel grid:

CL,x′=⌊CL,x/s⌋⋅s,CL,y′=⌊CL,y/s⌋⋅s
  - Build the orthographic matrix Plight centered on (CL,x′,CL,y′) with bounds [−R,+R] in X/Y and [−2R,+2R] in Z (extended Z captures tall mountain peaks behind the camera frustum).

### 2.2 FBO Setup & Hardware PCF Sampling

Use a `DEPTH_COMPONENT24` texture with hardware comparison mode enabled (`TEXTURE_COMPARE_MODE = COMPARE_REF_TO_TEXTURE`, `TEXTURE_COMPARE_FUNC = LEQUAL`, `MAG/MIN_FILTER = LINEAR`). This gives free 2x2 bilinear PCF per `texture()` call on integrated GPUs.

OpenGL Shading Language

```
// Fragment Shader: 9-tap Poisson/Grid PCF with Slope-Scaled Bias
uniform sampler2DShadow u_shadowMap; // Hardware PCF sampler
uniform vec3 u_lightDir;

const vec2 TEXEL_SIZE = vec2(1.0 / 2048.0);

float calcShadow(vec4 lightSpacePos, vec3 normal) {
    vec3 proj = lightSpacePos.xyz / lightSpacePos.w;
    proj = proj * 0.5 + 0.5;

    // Fade out at shadow frustum edges
    if (proj.z > 1.0) return 1.0;

    // Slope-scaled depth bias: prevents acne on steep mountains without peter-panning spires
    float NdotL = max(dot(normal, u_lightDir), 0.0);
    float bias = max(0.0025 * (1.0 - NdotL), 0.0004);
    float z = proj.z - bias;

    // 3x3 grid of hardware 2x2 PCF taps (effectively 4x4 filtered)
    float shadow = 0.0;
    for (int x = -1; x <= 1; ++x) {
        for (int y = -1; y <= 1; ++y) {
            shadow += texture(u_shadowMap, vec3(proj.xy + vec2(x, y) * TEXEL_SIZE, z));
        }
    }
    return shadow / 9.0;
}
```

### 2.3 Unified Shadow Budget (< 0.8 ms on Integrated GPU)

To keep the shadow pass under **0.8 ms** on an Intel Iris Xe / Apple M1 / Vega 8:

- **Terrain Shadow Pass:** Render the CDLOD quadtree using a **forced +1 LOD bias** (quarter triangle count, ≈30k tris total) with a depth-only shader (no fragment outputs, `colorMask(false, false, false, false)`). Cost: ≈0.25 ms.
- **3D Props & Fortresses:** Render the same instanced prop draw calls (6–8 draw calls) with `gl.cullFace(gl.FRONT)` during the shadow pass to eliminate self-shadowing acne on thin fortress walls and spires. Cost: ≈0.35 ms.
- **3D Trees:** Render only `LOD 0` canopy clusters within 60% of `SHADOW_MAX_DIST`; use alpha-tested cutout only if foliage is sparse, otherwise solid low-poly canopy shells (zero `discard` in the shadow pass preserves Early-Z). Cost: ≈0.15 ms.
- **Total Shadow Pass:** ≈0.75 ms.

## 3. 3D Instanced Procedural Props Pipeline

### 3.1 Single Shared PBR Trim Sheet

All 6 prop archetypes (windmill, stone watchtower, faceted granite boulder cluster, timber watermill, gothic abbey ruin, Mediterranean villa) share **one 2048x2048 PBR trim sheet** (3 textures total):

- `Albedo + Alpha` (`RGBA8` / BC3): 4 MB
- `Normal` (`RG8` / BC5): 2 MB
- `ORM` (`RGBA8` / BC1: `R` = AO, `G` = Roughness, `B` = Metallic): 2 MB

This allows all static and animated props to share **1 shader program** and **1 material bind**, requiring only **6 instanced draw calls** (1 per mesh archetype) for the entire visible world.

### 3.2 Vertex Attribute Packing & Vertex-Shader Animation

Avoid skeletal skinning. Encode animation masks directly into vertex attributes so windmills and watermills animate in the vertex shader at zero CPU cost.

**Static Mesh Vertex Buffer (24 bytes/vertex):**

| Attribute | Format | Bytes | Purpose |
| --- | --- | --- | --- |
| `a_pos` | `3x float16` (or `float32`) | 12 | Local mesh position |
| `a_normal` | `INT_2_10_10_10_REV` | 4 | Packed unit normal |
| `a_uv` | `2x uint16` (normalized) | 4 | Trim sheet UV |
| `a_animData` | `4x uint8` (normalized) | 4 | `x` = anim type (0=static, 1=windmill sail, 2=waterwheel), `yzw` = local pivot offset |

**Per-Instance Buffer (24 bytes/instance, `divisor = 1`):**

| Attribute | Format | Bytes | Purpose |
| --- | --- | --- | --- |
| `i_posScale` | `vec4` (`float32`) | 16 | `xyz` = world pos (height sampled from DEM), `w` = uniform scale |
| `i_rotTint` | `4x uint16` (normalized) | 8 | `x` = yaw angle , `y` = phase offset, `z` = biome tint index, `w` = LOD fade |

OpenGL Shading Language

```
// Vertex Shader: Windmill Sail & Watermill Wheel Rotation
vec3 applyPropAnimation(vec3 pos, vec4 animData, float phase) {
    if (animData.x < 0.1) return pos; // Static geometry

    vec3 pivot = (animData.yzw * 2.0 - 1.0) * 4.0; // Unpack local pivot
    vec3 p = pos - pivot;
    float angle = u_time * 1.5 + phase * 6.28318;
    float c = cos(angle), s = sin(angle);

    if (animData.x < 0.6) {
        // Type 1: Windmill sails (rotate around local Z)
        p.xy = mat2(c, -s, s, c) * p.xy;
    } else {
        // Type 2: Watermill wheel (rotate around local X)
        p.yz = mat2(c, -s, s, c) * p.yz;
    }
    return p + pivot;
}
```

### 3.3 Draw-Call Budget & LOD Fade Rules

- **Triangle Budget per Archetype:** 120–350 tris (`LOD 0`), 40–90 tris (`LOD 1`).
- **Total Draw Calls:** 6 (`LOD 0`) + 6 (`LOD 1`) = **12 draw calls max** for up to 50,000 visible props.
- **Culling & Fade:**

  - Rust/WASM performs frustum culling on spatial chunks (aligned with `LOD 3` terrain tiles) and writes visible instances into a single dynamic `Float32Array` uploaded via `bufferSubData` once per frame.
  - **Dithered LOD Fade:** Between `80%` and `100%` of `PROP_MAX_DIST`, pass `v_fade` to the fragment shader and discard using a 4x4 Bayer matrix (`if (v_fade < bayer4x4(gl_FragCoord.xy)) discard;`). This eliminates hard pop-in without requiring alpha blending or depth sorting.

## 4. Engine Verdict: WebGL2 vs. WebGPU / Rust `wgpu`

### 4.1 Concrete WebGL2 Breakpoints

WebGL2 can hit 60 fps on integrated GPUs for the architecture above (~30–40 draw calls total: 1 terrain instanced draw, 12 prop draws, 12 shadow draws, water, borders, UI). However, WebGL2 hits hard architectural walls as a AAA grand strategy game scales:

1. **CPU-Side Frustum Culling & Instance Upload Bottleneck:**

  - WebGL2 lacks compute shaders and `glMultiDrawElementsIndirect`. Every frame, Rust/WASM must cull 50,000+ props/trees/armies on the CPU and upload megabytes of instance buffers over the JS/WebGL2 boundary (`bufferSubData`). Above ~100k instances, CPU-to-GPU upload and driver validation stall the main thread (>4 ms/frame).
1. **No Bindless Textures / Strict 16-Texture-Unit Limit:**

  - WebGL2 guarantees only 16 fragment texture units. Combining terrain height, normal, splatmap, 8–12 PBR terrain biome albedo/normal/roughness arrays, province ID map, political/fog-of-war textures, shadow map, and water foam exhausts the limit, forcing expensive shader permutations or extra passes.
1. **Single-Threaded Command Submission:**

  - All WebGL2 calls must execute on the browser's main thread, competing directly with UI (DOM/Canvas), diplomacy/economy tick simulation, and pathfinding.
1. **No Hardware Tessellation or Async Compute:**

  - Cannot offload river spline generation, dynamic snow/frontline masks, or hi-Z occlusion culling to the GPU.

### 4.2 Incremental Migration Roadmap (WebGL2 → WebGPU / Rust `wgpu`)

Do not rewrite the engine from scratch. Keep WebGL2 as the shipping baseline while abstracting the renderer behind a thin RHI (Render Hardware Interface) trait in Rust.

1. **Phase 1 (Current — WebGL2 Shipping):**

  - Move all spatial math, quadtree CDLOD selection, frustum culling, and instance buffer packing into **Rust/WASM**. TypeScript becomes a thin shell that only issues the ~40 WebGL2 draw calls from WASM linear memory (`Float32Array` views).
1. **Phase 2 (RHI Abstraction):**

  - Define a minimal command buffer in Rust (`RenderPass`, `BindGroup`, `DrawInstanced`). Keep shaders in WGSL (or GLSL 450) and cross-compile via **`naga`** to GLSL ES 3.00 (for WebGL2) and WGSL (for WebGPU).
1. **Phase 3 (WebGPU Backend Activation):**

  - Compile the Rust renderer with **`wgpu`** targeting WebGPU in the browser (and Vulkan/DX12/Metal natively for a Steam/Desktop build—zero extra engine code).
  - **Immediate Wins:** Move prop/tree/army frustum culling and LOD selection into a **WebGPU Compute Shader** feeding `drawIndexedIndirect`, cutting main-thread rendering overhead from ~4 ms to <0.5 ms and unlocking 250k+ dense 3D trees and animated armies at 60 fps.
