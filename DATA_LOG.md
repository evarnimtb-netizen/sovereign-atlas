# Meridian 1667 — Project Data & Compute Log

> Live inventory of assets, offline pipelines, external hooks, compute capabilities, and session decisions.
> **Maintenance rule:** Update this file once before a chat export or handoff (as a summary of the whole chat and current on-disk state) — not after every answer.

- **Last updated:** 2026-12-30 22:02 CET
- **Git `HEAD`:** `42a5b12` (`main`, 4 commits ahead of `origin/main` `885d978`; clean working tree prior to doc update)
- **Repo budget:** Keep `public/maps/` ≤ `12 MB` (currently **`11M`**; heavy DEM tiles stay outside git on CDN/R2).

---

## 1. On-Disk Asset Inventory

### `public/maps/` (`11M` total — budget `12 MB`)
| File | Size |
| :--- | ---: |
| `europe-terrain.bin` | `4.0M` (real Copernicus GLO-90 ETM1) |
| `europe-globe-mesh.bin` | `3.6M` |
| `world-terrain.bin` | `2.0M` |
| `europe-locations.json` | `367K` |
| `world-context-mesh.bin` | `295K` |
| `europe-world-sdf.png` | `275K` (offline-baked EDT SDF, lossless RGBA8 PNG) |
| `europe-graph.json` | `157K` |
| `europe-roads.json` | `85K` |
| `europe-parcel-map.png` | `44K` (offline-baked parcel map, lossless RGBA8 PNG) |

### `public/textures/` (`4.9M` total)
- **`1024×1024` WebP albedo / trim / road (10 files — converted from JPEG `-52%`; unused `terrain_farmland.jpg` deleted):**
  - `terrain_moor.webp` (`334K`), `terrain_alpine_rock.webp` (`323K`), `terrain_mediterranean.webp` (`298K`), `terrain_woodland.webp` (`273K`), `terrain_meadow.webp` (`200K`), `terrain_cobble_plaza.webp` (`192K`), `terrain_coast_sand.webp` (`180K`), `road_cobble.webp` (`172K`), `city_trim_sheet.webp` (`162K`), `terrain_snow.webp` (`45K`).
- **`public/textures/nrao/` (`1.3M` total — 8× Depth-Anything-V2 NRAO WebP):**
  - `terrain_alpine_rock_nrao.webp` (`219K`), `terrain_mediterranean_nrao.webp` (`219K`), `terrain_woodland_nrao.webp` (`208K`), `terrain_moor_nrao.webp` (`194K`), `terrain_cobble_plaza_nrao.webp` (`159K`), `terrain_meadow_nrao.webp` (`148K`), `terrain_coast_sand_nrao.webp` (`132K`), `terrain_snow_nrao.webp` (`81K`).
- **`public/textures/env/` (`1.4M`):**
  - `europe.hdr` (`1.4M` prefiltered IBL HDRI).

### `public/assets/models/` (`1.0M` total — 9 hero Blender 4.2.5 `.glb` + 18 `LOD1/LOD2`)
- **LOD0 (9 files):** `mosque.glb` (`158K`), `guildhall.glb` (`139K`), `townhouse.glb` (`119K`), `baroque_villa.glb` (`78K`), `campanile.glb` (`68K`), `factory.glb` (`62K`), `chalet.glb` (`46K`), `farmstead.glb` (`44K`), `hunting_shack.glb` (`29K`).
- **LOD1/LOD2 (`lod/`, 18 files):** Volume-ranked hard-surface indexed `uint16` `.glb`s (`8,820t → 2,226t → 1,358t`, `4.9K–35K` each).

### `public/assets/ui/` (`1.1M` total — 141 WebP files)
- All UI icons, portraits, banners, era frames, and `meridian-emblem.webp` converted to WebP (`-77.0%`: `3,689 KB → 849 KB` raw).

### `public/wasm/` (`704K` total)
- `sim_core.wasm` (`719,336 B` / `702K`, `gz 267,190 B`, `57` exports — built via headless `google-colab` MCP with `CARGO_PROFILE_RELEASE_LTO=fat`, `opt-level=3`, `codegen-units=1`, `panic=abort`, and Binaryen `wasm-opt -O4 --strip-debug --vacuum`).

### `dist/` (`23M` total, `VITE_BASE=/sovereign-atlas/`)
- `index-*.js` = `1,287.15 kB` (`382.35 kB` gz), `index-*.css` = `252.31 kB` (`46.17 kB` gz), `worker-*.js` = `129.00 kB`, plus 16 lazy-loaded panel/modal/shared chunks.

### `scripts/`
- `bake-parcel-sdf.ts` (`5.1K`) — pure `node:zlib` offline baker for `europe-{world-sdf,parcel-map}.png`
- `build-cdlod-tiles.py` (`8.7K`, executable) — Copernicus GLO-90 COG + river-carved `.rg16` CDLOD tile builder
- `build-map.ts` (`220K`) — map meshes, ETM1/WTM1 terrain, graphs, locations
- `build-roads.ts` (`81K`) — A* historical road network
- `build_glb_lods.py` (`13K`) — hard-surface volume-ranked LOD1/LOD2 generator for hero `.glb` kits
- `encode-ktx2.sh` (`1.3K`, executable) — `toktx` UASTC + Zstd `.ktx2` texture encoder
- `historicalRegions.ts` (`66K`) — 286 historical states & mountain barrier walls
- `gazetteer.ts` (`25K`) — historical names & city placements
- `types.d.ts` (`1.2K`)
- `colab/` — `01..09_*.ipynb` + `build_opt_notebooks.py`

### `src/tests/` (13 Vitest suites)
`bridgeDockMeshes`, `camera`, `cityBlocks`, `deploySubpath`, `mapInvariants`, `monuments`, `parcelSdf`, `proceduralWorldGraph`, `roads`, `uiHygiene`, `uiIconsAndTokens`, `v3Parity`, `wasmIntegration`.

---

## 2. Optional External Asset Hooks (`import.meta.env`)

All three fail silently when unset (zero 404/console spam) and live outside git:

| Env Var | Consumer | Purpose | Status |
| :--- | :--- | :--- | :--- |
| `VITE_CDLOD_TILE_URL` | [cdlodTerrain.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/cdlodTerrain.ts), [webglGlobe.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/webglGlobe.ts) | Stream `258×258` `RG8` `.rg16` Copernicus GLO-90 tiles | Hook ready; base `europe-terrain.bin` already upgraded to GLO-90 |
| `VITE_IBL_HDRI_URL` | [iblEnv.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/iblEnv.ts), [webglGlobe.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/webglGlobe.ts) | Override local `public/textures/env/europe.hdr` (`1.4M`) | Active locally (`iblSource: 'hdri'`) |
| `VITE_MODEL_BASE_URL` | [glbLoader.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/glbLoader.ts), [webglGlobe.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/webglGlobe.ts) | Override local `public/assets/models/*.glb` kits | Active locally (`glbLoadedCount: 9` + 18 LOD1/2) |

`ktx2Loader.ts` is also wired for `.ktx2` / Basis Universal compressed textures when encoded assets are supplied.

---

## 3. Compute & Toolchain Matrix (Local Mac vs. Google Colab)

- **Available locally:** `node`, `tsx`, `cargo`/`rustc`, `ffmpeg`, `cwebp`/`dwebp`/`img2webp`/`webpmux`, `sips`, `uv`/`uvx`, `python3` (requires `DEVELOPER_DIR=/Library/Developer/CommandLineTools`), Brave Nightly CDP.
- **Missing locally (offload to Google Colab):** `rasterio`, `shapely`, `scipy`, `PIL`, `blender`, `toktx`, `basisu`, `gltf-transform`, `gdalinfo`.

- **Headless Colab MCP (`google-colab`):** Live and authenticated (`SUBSCRIPTION_TIER_PRO_PLUS`, `https://colaboratory.googleapis.com/mcp`). Active runtimes: **none** (`list_runtimes` = `{}`).
  - Workflow: `create_runtime` → HTTP `PUT /api/contents/...` / `GET /files/...` (`X-Colab-Runtime-Proxy-Token`) → `execute_code` (with `executionId`) → `delete_runtime`.
  - Best uses: `wasm-opt -O4` + fat-LTO WASM builds, multi-seed 270-year balance sweeps, Blender/GIS/GPU ML asset generation. Judge absolute `ms/wk` locally on Apple Silicon (shared Colab VM clocks are noisier).

### Remaining Colab Candidates
1. **Optional CDLOD streaming tiles** (`build-cdlod-tiles.py` → R2/CDN via `VITE_CDLOD_TILE_URL`) if higher than `1024×1024` terrain resolution is desired.
2. **Optional KTX2/Basis supercompression** (`encode-ktx2.sh`) for lower GPU VRAM (current textures are already `1024×1024` WebP, `4.9M` total).
3. **Multi-seed 270-year campaign balance sweeps** across `crates/sim-core`.

---

## 4. Current State & Open Verification

- **Git status:** Clean at `42a5b12` (`4` commits ahead of `origin/main` `885d978`: `2e2e1f4`, `d5b5ad2`, `e0a5643`, `42a5b12`) prior to this doc update.
- **Test & build status:** `npx tsc --noEmit` `0` errors; `npm test` `13/13` files (`90/90` tests); `VITE_BASE=/sovereign-atlas/ npx vite build` clean (`23M`); Rust `logistics::tests` `2/2`, `deterministic_runs_are_bit_identical` passed, `europe_270_year_benchmark_1667_to_1936` passed (`4,324.7 ms`).
- **Visual/frame-time check (`shots_v16`):** `0` console errors; overview `12.57 ms` (`36` draws, `60 FPS`), mid zoom `2.70 ms`, close-up `1.19–1.62 ms`. All 9 GLBs, `europe.hdr` IBL, and 8 neural NRAO layers loaded.

### Pending Checks & Minor Polish
- Push `main` to `origin` to publish `2e2e1f4..42a5b12` on GitHub Pages.
- Visually spot-check **Lincolnshire** (`-0.5, 52.8`), **Western Thrace / Lake Ohrid** (`22.8, 41.6`), and actual **Venice lagoon** coast (note `capture_closeup.mjs`'s `09_venice_coast.png` lands on the Alps south of Bavaria).
- Optional: lower retaining-plinth height / `vertK` on hillside `farmstead` (mesh `23`) & `huntingShack` (mesh `24`).
- Optional: investigate `economy.rs` Pass 1/2/6 (`~158 us` on Europe, `~886 us` on World-220c) if pushing `sim-core` further, and check `varn::tests::worldwide_220_country_stress_benchmark` (`~0.159 ms/wk` vs `0.15` budget under dev-server load).

---

## 5. Chronological Log

### 2026-12-30
- **22:02 — Updated `DATA_LOG.md` & `PROJECT_HANDOFF.md` for `HEAD = 42a5b12`:** Recorded exact on-disk asset sizes, Colab MCP rebuild, `sim-core` and WebGL2 benchmarks, and open follow-ups.
- **`42a5b12` — Close-up visual fixes (`webglGlobe.ts`):** Smoothed hard `bio > 0.56` meadow→woodland PBR snap (`smoothstep(0.36, 0.72, bio)`), added elevation-aware snow/granite base blending + snow-cap dusting on crags (`8`) and boulders (`6`), added `alpineRiverFade` in `RIVER_FS`, warped/feathered farmland `eCell` borders, tightened Political `regionalToStreet` fade (`3.0..5.2`), and faded `vHoverCountry` (`3.8..6.2`). Verified in `shots_v16` (`0` console errors).
- **`e0a5643` — Deep optimization pass:** `politics.rs` (`compute_legitimacy_total_fast`, `pol` `-79.9%` on World-220c), `budget.rs` (`O(ns)` `decree_expense`, `bud` `-72.3%`), `logistics.rs` (`state_infra_fx`, Ramalingam–Reps `spt_parent` repair, `rail_sig` skip, `prev_d_cap` cache, 4-cohort stagger for `nc > 40` pure decreases, `log` `-44.5%`), `economy.rs` (`access >= 0.9999` short-circuit). World-220c total **`4.3139 → 2.5501 ms/wk` (`-40.9%`)**; Europe 270y **`4,898.3 → 4,324.7 ms`**. Rebuilt `sim_core.wasm` via headless `google-colab` MCP (`fat` LTO + `panic=abort` + `wasm-opt -O4`: `719,336 B`, `gz 267,190 B`). Converted 10 active `public/textures/*.jpg` to WebP & deleted unused `terrain_farmland.jpg` (`7.2M → 4.9M`); reused `forestVisSpans`; gated flat-view DoF; lazy-loaded 6 more UI modals (`index-*.js` `1.42 → 1.29 MB`, `dist/` `26M → 23M`).
- **`d5b5ad2` — Logistics deadband + era-masked econ + offline SDF/parcel PNGs:** `O(T+S)` blockade scan, 2% relative edge deadband, era-masked `v3_price()` skip, pure `node:zlib` `scripts/bake-parcel-sdf.ts` (`europe-world-sdf.png` `275K`, `europe-parcel-map.png` `44K`, skipping `~86 ms` CPU boot bake).
- **`2e2e1f4` — Real GLO-90 ETM1, 1024px PBR+NRAO, HDRI IBL, GLB LOD0/1/2, WebP UI (`-77%`), lazy panels, `wasm-opt -O4`:** Landed full Colab asset batch, `build_glb_lods.py` (18 LOD1/2 files), `4×4×8` startup array placeholder + batched upload (`2` mipgens), `141` WebP UI files (`1.1M`), 8 lazy drawers, raised Bavarian winter snowline, and authenticated `google-colab` MCP.
