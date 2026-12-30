# Meridian 1667 — Project Data & Compute Log

> Live inventory of assets, offline pipelines, external hooks, compute capabilities, and session decisions.
> **Maintenance rule:** Update this file once before a chat export or handoff (as a summary of the whole chat and current on-disk state) — not after every answer.

- **Last updated:** 2026-12-30 00:16 CET
- **Git `HEAD`:** `885d978` (`main` — uncommitted working-tree changes listed in §4)
- **Repo budget:** Keep `public/maps/` ≤ `12 MB` (heavy DEM tiles stay outside git on CDN/R2).

---

## 1. On-Disk Asset Inventory

### `public/maps/` (`10M` total — budget `12 MB`)
| File | Size |
| :--- | ---: |
| `europe-terrain.bin` | `4.0M` |
| `europe-globe-mesh.bin` | `3.6M` |
| `world-terrain.bin` | `2.0M` |
| `europe-locations.json` | `367K` |
| `world-context-mesh.bin` | `295K` |
| `europe-graph.json` | `157K` |
| `europe-roads.json` | `85K` |

### `public/textures/` (`3.3M` total — 11 files)
- **`1024×1024` (6 files):**
  - `city_trim_sheet.jpg` (`369K`)
  - `terrain_alpine_rock.jpg` (`534K`)
  - `terrain_coast_sand.jpg` (`363K`)
  - `terrain_cobble_plaza.jpg` (`477K`)
  - `terrain_meadow.jpg` (`392K`)
  - `terrain_moor.jpg` (`545K`)
- **`512×512` (5 files — upgrade candidates):**
  - `terrain_mediterranean.jpg` (`168K`)
  - `terrain_woodland.jpg` (`168K`)
  - `terrain_farmland.jpg` (`144K`)
  - `road_cobble.jpg` (`141K`)
  - `terrain_snow.jpg` (`75K`)

### `public/wasm/`
- `sim_core.wasm` (`757K`, precompiled release WASM)

### `scripts/` (`424K` total)
- `build-map.ts` (`220K`) — map meshes, ETM1/WTM1 terrain, graphs, locations
- `build-roads.ts` (`81K`) — A* historical road network
- `historicalRegions.ts` (`66K`) — 286 historical states & mountain barrier walls
- `gazetteer.ts` (`25K`) — historical names & city placements
- `build-cdlod-tiles.py` (`8.7K`, executable) — Copernicus GLO-90 COG + river-carved `.rg16` CDLOD tile builder
- `encode-ktx2.sh` (`1.3K`, executable) — `toktx` UASTC + Zstd `.ktx2` texture encoder
- `types.d.ts` (`1.2K`)

### `src/tests/` (13 Vitest suites)
`bridgeDockMeshes`, `camera`, `cityBlocks`, `deploySubpath`, `mapInvariants`, `monuments`, `parcelSdf`, `proceduralWorldGraph`, `roads`, `uiHygiene`, `uiIconsAndTokens`, `v3Parity`, `wasmIntegration`.

---

## 2. Optional External Asset Hooks (`import.meta.env`)

All three fail silently when unset (zero 404/console spam) and live outside git:

| Env Var | Consumer | Purpose | Status |
| :--- | :--- | :--- | :--- |
| `VITE_CDLOD_TILE_URL` | [cdlodTerrain.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/cdlodTerrain.ts), [webglGlobe.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/webglGlobe.ts) | Stream `258×258` `RG8` `.rg16` Copernicus GLO-90 tiles | Hook ready; real tiles not yet generated |
| `VITE_IBL_HDRI_URL` | [iblEnv.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/iblEnv.ts), [webglGlobe.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/webglGlobe.ts) | Upgrade procedural IBL cubemap with Poly Haven `.hdr` (also checks `${BASE_URL}textures/env/europe.hdr`) | Hook ready; `.hdr` not yet baked/hosted |
| `VITE_MODEL_BASE_URL` | [glbLoader.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/glbLoader.ts), [webglGlobe.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/webglGlobe.ts) | Override procedural buildings (`townhouse`, `guildhall`, `baroque_villa`, `campanile`, `mosque`, `chalet`, `factory`) with `.glb` kits | Hook ready; `.glb` kits not yet authored |

`ktx2Loader.ts` is also wired for `.ktx2` / Basis Universal compressed textures when encoded assets are supplied.

---

## 3. Compute & Toolchain Matrix (Local Mac vs. Google Colab)

- **Available locally:** `node`, `tsx`, `cargo`/`rustc`, `ffmpeg`, `cwebp`/`dwebp`/`img2webp`/`webpmux`, `sips`, `uv`/`uvx`, `python3` (requires `DEVELOPER_DIR=/Library/Developer/CommandLineTools`), Brave Nightly CDP.
- **Missing locally (offload to Google Colab):** `rasterio`, `shapely`, `scipy`, `PIL`, `blender`, `toktx`, `basisu`, `gltf-transform`, `gdalinfo`.

### Prioritized Google Colab Backlog
1. **Notebook #1 — Real DEM + Hydrology:** Copernicus GLO-90 COGs → `pysheds`/`richdem` D8 flow accumulation & river carving → [build-cdlod-tiles.py](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/scripts/build-cdlod-tiles.py) `.rg16` tiles + `manifest.json` → R2/CDN (`VITE_CDLOD_TILE_URL`).
2. **Notebook #2 — PBR Maps + KTX2 Pack:** GPU depth/normal/AO estimation (DSINE / Marigold / Depth Anything) + upgrade the 5 remaining `512×512` textures (`terrain_mediterranean`, `terrain_woodland`, `terrain_farmland`, `road_cobble`, `terrain_snow`) to `1024–2048px` → [encode-ktx2.sh](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/scripts/encode-ktx2.sh) UASTC + Zstd `.ktx2`.
3. **Notebook #3 — Headless Blender + HDRI Prefilter:** Author/decimate/UV-bake regional `.glb` building kits & LOD 3D trees (`blender --background --python` + `gltf-transform`) + importance-sampled GGX prefiltered Poly Haven `.hdr` cubemap.
4. **Additional Colab uses:** Offline `2048×1536` JFA SDF + road-aligned parcel-map baking; native `crates/sim-core` Monte Carlo economy/warfare/AI balance sweeps; historical dataset/gazetteer validation; headless Playwright/Chromium multi-region visual regression suite.

---

## 4. Current Uncommitted Changes & Open Verification

### Modified / New Files in Working Tree (since `885d978`)
- Modified: `PROJECT_HANDOFF.md`, `public/textures/{city_trim_sheet,terrain_alpine_rock,terrain_meadow}.jpg`, `src/map/{cityBlockPlanner,dioramaMeshes,renderer,riverRenderer,terrainMaterials,webglGlobe}.ts`.
- Untracked: `DATA_LOG.md`, `public/textures/{terrain_coast_sand,terrain_cobble_plaza,terrain_moor}.jpg`, `scripts/{build-cdlod-tiles.py,encode-ktx2.sh}`, `src/map/{cdlodTerrain,glbLoader,iblEnv,ktx2Loader,trees3d}.ts`, `src/tests/v3Parity.test.ts`.

### Pending Checks & Minor Polish
- Eva reviewing live visuals for **Lincolnshire** (`-0.5, 52.8`), **Western Thrace** (`22.8, 41.6`), and **Bavaria/Alps**.
- Check Lake Ohrid/Prespa inland lake rendering directly when panning to Macedonia/Western Thrace.
- Lower retaining-plinth height / `vertK` on hillside `farmstead` (mesh `23`) & `huntingShack` (mesh `24`).
- Upgrade remaining 5 `512×512` textures (`terrain_mediterranean`, `terrain_woodland`, `terrain_farmland`, `road_cobble`, `terrain_snow`).

---

## 5. Chronological Log

### 2026-12-30
- **00:16 — Created `DATA_LOG.md`:** Verified exact on-disk sizes/dimensions via `ls`, `du`, and `sips`. Corrected texture upgrade count: **6** textures are `1024×1024`, **5** remain `512×512` (includes `terrain_farmland.jpg`, previously missed in summary). Confirmed `VITE_CDLOD_TILE_URL`, `VITE_IBL_HDRI_URL`, and `VITE_MODEL_BASE_URL` hooks in `src/map/webglGlobe.ts`.
- **00:09 — Colab use-case plan:** Mapped Google Colab compute to existing repo hooks and missing local tools (`build-cdlod-tiles.py`, `encode-ktx2.sh`, `pysheds` hydrology, GPU normal/depth baking, headless Blender `.glb` kits, HDRI prefiltering, native `sim-core` sweeps, Playwright visual regression).
- **Earlier session (2026-12-29):** Implemented 4 Victoria 3 parity pillars (1024px PBR + KTX2 runtime, WebGL2 IBL cubemap + half-res SSAO, real 3D trees + `.glb` loader + regional/rural building kits `19..24`, CDLOD terrain + Copernicus script) plus screenshot-feedback fixes (anti-tiling, strip farmland, rural scatter, wider/bridged roads, downhill river relaxation + `Struma` fix). Verified `tsc` 0 errors, `npm test` 13/13 (90/90), `vite build` clean, Brave CDP `shots_v6/` 0 console errors.
