# Meridian 1667 — Project Data & Compute Log

> Live inventory of assets, offline pipelines, external hooks, compute capabilities, and session decisions.
> **Maintenance rule:** Update this file once before a chat export or handoff (as a summary of the whole chat and current on-disk state) — not after every answer.

- **Last updated:** 2027-01-02 (post-QA v8 wave)
- **Git `HEAD`:** `origin/main` / `main` at **`3d911c5`**; active working branch **`feat/next-wave`** (base `beed2cd` + Asia/Balance/Perf/Bundle wave committed locally, NOT yet pushed or merged into `main`)
- **Repo budget:** Keep `public/maps/` ≤ `18 MB` (raised from `12 MB` for Asia; currently **`16M`**; heavy DEM tiles stay outside git on CDN/R2).

---

## 1. On-Disk Asset Inventory

### `public/maps/` (`16M` total — budget `18 MB`)
| File | Size |
| :--- | ---: |
| `europe-terrain.bin` | `5.3M` (lossless `ETZ1` compressed 2048px Copernicus GLO-90) |
| `europe-globe-mesh.bin` | `3.6M` |
| `asia-globe-mesh.bin` | `1.9M` (`2,023,288` B, `countries-10m` simplified, `32,660` verts, `31,375` tris) |
| `asia-terrain.bin` | `1.2M` (`1,273,993` B, `ETZ1` `2048×1280`, aligned 1:1 with mesh) |
| `europe-world-sdf.png` | `1.1M` (offline-baked EDT SDF, lossless RGBA8 PNG) |
| `world-terrain.bin` | `692K` (lossless `WTZ1` compressed) |
| `europe-locations.json` | `367K` |
| `asia-world-sdf.png` | `344K` (`352,512` B, `1024×640` RGBA8) |
| `world-context-mesh.bin` | `295K` |
| `europe-graph.json` | `157K` (`286` European states) |
| `asia-graph.json` | `156K` (`159,258` B, `285` Asian states) |
| `europe-parcel-map.png` | `152K` (offline-baked parcel map, lossless RGBA8 PNG) |
| `asia-parcel-map.png` | `101K` (`103,757` B, `1024×640` RGBA8) |
| `europe-roads.json` | `84K` (reworked Europe road network) |
| `asia-locations.json` | `59K` (`60,327` B) |
| `asia-roads.json` | `44K` (`44,969` B, `340` corridors, tiers `1`/`2` only) |

### `public/textures/` (`4.9M` total)
- **`1024×1024` WebP albedo / trim / road (10 files — converted from JPEG `-52%`; unused `terrain_farmland.jpg` deleted):**
  - `terrain_moor.webp` (`334K`), `terrain_alpine_rock.webp` (`323K`), `terrain_mediterranean.webp` (`298K`), `terrain_woodland.webp` (`273K`), `terrain_meadow.webp` (`200K`), `terrain_cobble_plaza.webp` (`192K`), `terrain_coast_sand.webp` (`180K`), `road_cobble.webp` (`172K`), `city_trim_sheet.webp` (`162K`), `terrain_snow.webp` (`45K`).
- **`public/textures/nrao/` (`1.3M` total — 8× Depth-Anything-V2 NRAO WebP):**
  - `terrain_alpine_rock_nrao.webp` (`219K`), `terrain_mediterranean_nrao.webp` (`219K`), `terrain_woodland_nrao.webp` (`208K`), `terrain_moor_nrao.webp` (`194K`), `terrain_cobble_plaza_nrao.webp` (`159K`), `terrain_meadow_nrao.webp` (`148K`), `terrain_coast_sand_nrao.webp` (`132K`), `terrain_snow_nrao.webp` (`81K`).
- **`public/textures/env/` (`1.4M`):**
  - `europe.hdr` (`1.4M` prefiltered IBL HDRI).

### `public/assets/models/` (`1.2M` total — 11 hero Blender 4.2.5 `.glb` + 22 `LOD1/LOD2`)
- **LOD0 (11 files):** `mosque.glb` (`158K`), `guildhall.glb` (`139K`), `townhouse.glb` (`119K`), `temple_tower.glb` (`88K`), `baroque_villa.glb` (`78K`), `pagoda.glb` (`71K`), `campanile.glb` (`68K`), `factory.glb` (`62K`), `chalet.glb` (`46K`), `farmstead.glb` (`44K`), `hunting_shack.glb` (`29K`).
- **LOD1/LOD2 (`lod/`, 22 files):** Volume-ranked hard-surface indexed `uint16` `.glb`s (incl. `pagoda_lod{1,2}.glb` & `temple_tower_lod{1,2}.glb`).

### `public/assets/ui/` (`2.7M` total — packed WebP atlases + Retina UI assets + 46 event paintings)
- **Packed sprite atlases (`src/ui/icons/uiAtlas.ts`):** `atlas-cards.webp` (`1584×1452`, `126` sprites incl. all `54` goods standardized via Colab T4 cutout + brass-bevel compositing, **`368K`**) + `atlas-rail.webp` (`660×264`, `10` sprites: 9 rail icons + emblem, `64K`). Wired directly into `src/ui/icons/*.tsx` and `src/App.tsx`; superseded 117 standalone WebPs removed.
- **Retina & repaired chrome:** `meridian-emblem.webp` (`192×192`, `16K`), defringed `frame-baroque-iron.webp` & `frame-modern-bakelite.webp`, seamless tiling repairs on 4 era textures.
- **SDXL CIELAB-locked materials (`scripts/colab/10_meridian_ui_assets_pipeline.py`):** `tex-parchment.webp` (`512×512`, `6.7K`), `wax-seal-meridian.webp` (`256×256` RGBA, `20K`), and 6 Canaletto event banners (`events/evt_*.webp`, `860×212`).

### `public/wasm/` (`1.0M` total)
- `sim_core.wasm` (`1.0M` / `1,045,074` B — Colab fat-LTO + `wasm-opt -O4` build including `GOOD_COUNT=68`, `V9V2`, `V9I1`, `V9K1`, `V9X1`, `V9B1`, `V9T1`, `V9U1`, `V9G1`, and 2027-01-02 Eurasia balance overhaul).

### `dist/` (`33M` total, `VITE_BASE=/sovereign-atlas/`)
- `manualChunks` cleared the `1.3 MB` warning (`0` Vite warnings, `1.35s` build): `map-globe-*.js` `492.69 kB` (`147.92 kB` gz), `index-*.js` `326.37 kB` (`90.36 kB` gz), `data-catalogs-*.js` `287.05 kB`, `vendor-react-*.js` `223.06 kB`, `map-*.js` `203.82 kB`, `worker-*.js` `191.10 kB`, `index-*.css` `340.52 kB`.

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

### `src/tests/` (21 Vitest suites, 127 tests)
`bridgeDockMeshes`, `camera`, `cityBlocks`, `deploySubpath`, `eventArt`, `flags`, `gameplayLoop`, `graphicsQuality`, `mapInvariants`, `monuments`, `parcelSdf`, `proceduralWorldGraph`, `roadQuality`, `roads`, `semanticTone`, `uiHygiene`, `uiIconsAndTokens`, `uiPolishAudit`, `v3Parity`, `warGoals`, `wasmIntegration`.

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

- **Available locally:** `node`, `tsx`, `cargo`/`rustc`, `wasm-opt` (`binaryen 134`), `ffmpeg`, `cwebp`/`dwebp`/`img2webp`/`webpmux`, `sips`, `uv`/`uvx`, `python3` (requires `DEVELOPER_DIR=/Library/Developer/CommandLineTools`), Brave Nightly CDP.
- **Missing locally (offload to Google Colab):** `rasterio`, `shapely`, `scipy`, `PIL`, `blender`, `toktx`, `basisu`, `gltf-transform`, `gdalinfo`.

- **Headless Colab MCP (`google-colab`):** Live and authenticated (`SUBSCRIPTION_TIER_PRO_PLUS`, `https://colaboratory.googleapis.com/mcp`). Active runtimes: **none** (`list_runtimes` = `{}`).
  - Workflow: `create_runtime` → HTTP `PUT /api/contents/...` / `GET /files/...` (`X-Colab-Runtime-Proxy-Token`) → `execute_code` (with `executionId`) → `delete_runtime`.
  - Best uses: `wasm-opt -O4` + fat-LTO WASM builds, multi-seed 270-year balance sweeps, Blender/GIS/GPU ML asset generation. Judge absolute `ms/wk` locally on Apple Silicon (shared Colab VM clocks are noisier).

### Remaining Colab Candidates
1. **Optional CDLOD streaming tiles** (`build-cdlod-tiles.py` → R2/CDN via `VITE_CDLOD_TILE_URL`) if higher than `1024×1024` terrain resolution is desired.
2. **Optional KTX2/Basis supercompression** (`encode-ktx2.sh`) for lower GPU VRAM (current textures are already `1024×1024` WebP, `4.9M` total).
3. **Multi-seed 270-year campaign balance sweeps** across `crates/sim-core`.

---

## 4. Current State & Open Verification (2027-01-02 QA v8)

- **Git status:** `main` / `origin/main` at **`3d911c5`**; `feat/next-wave` has the full post-`beed2cd` Asia/Balance/Perf/Bundle wave committed locally (NOT pushed or merged into `main`).
- **2027-01-02 Wave Summary:**
  - **Asia 10m map & assets:** `scripts/build-asia.ts` (`countries-10m`, Russia antimeridian fix, Caspian ellipse removed, lakes carved, wet hubs `37 → 0`, wet city seeds `27 → 0`), `scripts/bake-asia-parcel-sdf.ts` (`asia-{world-sdf,parcel-map}.png`), Colab Blender 4.2.5 `pagoda.glb` + `temple_tower.glb` (`+LOD1/2`, `meshKind 29/30`), Phnom Penh west-bank alignment, `Wadden Sea` fix.
  - **WebGL2 fixes & perf:** `ROAD_FS` `highp`, `TEXTURE_2D_ARRAY`, `setPrebakedParcelSdf` overwrite fix, `mergeEurasiaGraphs` load, `pickTerrainPack` wiring `asiaTerrainData` into roadside/city/mine probes (zero Sea of Japan wet cottages), `18,538` regional Asia forests (desert/Tibet/Karakum/Kyzylkum/Aral excluded, tropical frost gated), rounded `THICK_BORDER` endcaps, `forestMixedVbo` hybrid (`24×14` chunks + 1 draw/chunk + CPU `instanceCount` slicing), `vite.config.ts` `manualChunks` (`0` warnings).
  - **Colab Balance Wave (`crates/sim-core/src/{ai,budget,catalog,economy}.rs`, `sim_core.wasm` `1,045,074` B):** 2-seed × 270y Eurasia re-sweep: debt `1.00e28 → 2.40e7` (`22–32` bankruptcies), wars `0 → 177–185` post-1700 (`184–190` plays), EU GDP/cap `18.4 → 42.5` (top 8 GDP all EU), tech EU `4.5/6` / Asia `3.0/5`, unlocked `hemp_flax 1.26` / `steel 1.09` / `refined_fuel 0.98` / `silk 0.99` / `grain 1.18` / `fish 1.22` / `potatoes 1.29`, treasury `p50` `£29.6M → £1.1M–£1.3M`, `U70sw` `-95%` on seed `1667`.
  - **QA v8 (`1440×900 @ DPR=2`, Brave Nightly Metal):** `0` console/JS/WebGL/HTTP/warning/`NaN` errors, `glbLoadedCount=11`; Low-Tier PC fresh **`60.0 FPS`** overview / **`54.5 FPS`** `mid_10x`; Balanced **`60.0 FPS`** overview; High **`48.2`** overview / **`26.0`** `mid_10x` (`dc=133`, down from `277`) / **`52.9 / 52.8`** close-ups; `v8_mughal_mid` **`60 FPS`**.
  - **Checks:** `tsc --noEmit` `0` errors; Vitest **`21/21` (`127/127`)** (`roads.test.ts` `384ms` solo); `vite build` `1.35s` / `0` warnings; Colab `list_runtimes = {}`; `varn.rs` untouched (local loaded `0.295 ms/wk` vs `0.15`, `0.132 ms/wk` quiet at `beed2cd`).
  - **Open follow-ups:** `High / mid_10x` `26→40+` trim, `Lake Biwa` blue fill, tiny Suruga/Ise/Seto bay slivers, `Delhi ↔ Gwalior` faint internal border junction, `AS_pc` vs `EU_pc` compact-polity averaging, top empire `treas_max`, mild skew on `tools`/`engines`/`automobiles`.

---

## 5. Earlier State & Verification Snapshot (`beed2cd`)

- **Git status:** `main` / `origin/main` pushed at **`3d911c5`**; active branch **`feat/next-wave`** pushed at **`beed2cd`** (NOT yet merged into `main`).
- **Test & build status (`beed2cd`):** `npm run build:wasm` passed (`8.14s`, `sim_core.wasm` `1.0M` / `1,042,239` B); `npx tsc --noEmit` `0` errors; `npx vitest run` **`21/21` files (`127/127` tests, `2.10s`)**; `sim-core` release suite **`76/76` unit** (`75` parallel + `varn::tests::worldwide_220_country_stress_benchmark` solo `0.03s` / `0.1320 ms/wk`, `1` ignored profiler) + **`11/11` `emergence_and_perf`** (`6.14s`) + **`1/1` `varn_wave2`** (`0.01s`); `npm run build` (`vite build` `1.35s`, `0` errors, `dist/` `27M`).
- **MacBook Air M3 real `rAF` (full HUD France, `1440×900 @ DPR=2`, `consoleErrors: []`):**
  - **High:** overview `4.65×` `60.0 FPS` (`26` draws, down from `345`), mid Alps `13.22×` `58.8 FPS` (`p50/p95: 16.67 ms`, `104` draws), close flat `75.31×` `60.0 FPS`, close tilted `75.31×` `60.0 FPS`, speed5 `75.31×` `60.0 FPS`.
  - **Balanced:** **5/5 locked `60.0 FPS`** (`16.67 ms`, overview `4.65×` `26` draws, down from `300`).
  - **Low-Tier PC:** overview `4.65×` **`60.0 FPS`** (`17` draws, down from `291`, `terrainMatSize: 512`, `dpr: 0.85`).
- **`sim-core` clean release profiler (MacBook Air M3):**
  - `Europe-scale (520w, 291s, 28c)`: `0.3043 ms/wk` (`econ=139.5us`, `varn=85.0us`, `pol=30.2us`, `log=22.8us`).
  - `World-220c (104w, 1540s, 220c)`: **`1.4943–1.5198 ms/wk`** (down from `2.4959 ms/wk`, **`-40%`**; `log`: `1,063.8 → 86.7–88.7 us/wk`, **`12.3×` faster**).
- **Deferred map load & weak-PC banner (`verify_deferred_map.mjs`):** `0` map/terrain/mesh/road/river fetches and `0` `map-*.js` loads before Play (`canvasCount: 1`), warning banner visible on simulated 2-core PC, one-click switch to `'low'` works, post-Play loads cleanly (`canvasCount: 2`, `0` console errors).

- **Regional visual spot-checks (`shots_regions/`, Brave Nightly Metal, `0` console errors):**
  - **Lincolnshire** (`-0.33, 53.03`): Verified crisp Wash coastline, Thames/Severn/Trent rivers, Zeeland/Scheldt estuaries, and 3D towns/ports.
  - **Venice lagoon** (`12.32, 45.51`): Verified crisp Adriatic coast, Istria, Dalmatian islands, Po/Adige rivers, Alps, and Venetian port/capital.
  - **Western Thrace / Lake Ohrid** (`20.7–25.3, 41.0–41.2`): Verified clean Ohrid/Skadar lakes, Constantinople/Bosphorus, Danube, Aegean coasts, and zero broken roads; noted one minor angular EGM3 coastal facet in the Halkidiki/Thermaic Gulf bay.
- **Desktop release:** `src-tauri` (`meridian-launcher v0.1.0`) passed `cargo check`; `v0.1.0` tag triggers `.github/workflows/release-desktop.yml`.

### Pending Checks & Minor Polish
- Optional: encode `.webp` PBR textures to `.ktx2` via `scripts/encode-ktx2.sh` (fixed to glob `*.webp`) using `toktx`/Colab, then test `ASTC_4x4`/`BC7` on real Safari/Chrome/Tauri (headless Brave lacks compressed-texture extensions).
- Minor pre-existing map-gen geometry notes: thin dark curved shoreline/border/road artifact in one Swiss Alpine lake (`shots_pass6/03_closeup_flat.png`; `europe-roads.json` itself has zero corridors inside `Como`/`Maggiore`), and one angular coastal facet in the Halkidiki bay.

---

## 5. Chronological Log

### 2027-01-01 – 2027-01-02
- **`beed2cd` (`origin/feat/next-wave`, `80 files, +6787 / -1130`) — Eurasia 93-Polity Expansion (`V9G1`), Independent Road/Rail Networks, Complete Road Rework & UI/Fiscal Polish:**
  - **Asia Expansion Completed & Integrated:** `BitSet256` uncapping (`0..256` countries, `0..2048` states, `V9U1` trailer), 65 new Asian polities (**93 total**, **285 Asian states** / **571 total**, **46 monuments**), `max_routes` 28→128, `PALETTE_WIDTH` 512→2048, `src/data/asiaPolities.ts`, `src/map/eurasiaMerge.ts` (`asiaStateOffset` on `mergeCorridors`), `scripts/build-asia.ts`, and `public/maps/asia-*` (`2.1M` total across 5 files; `public/maps/` `14M` under raised `18 MB` cap).
  - **Climate-Driven Endowments (`V9G1`):** `state_climate: Vec<u8>` (`0..=4`) read from `SINI` v2 byte `+7` and persisted in `V9G1` after `V9U1`; `seed_regional_good_endowments` preserves Europe (`0`) and unlocks native Asian **tea, spices, sugarcane, rubber, exotic wood, opium, cotton, coffee**, boreal furs, and Mediterranean olives/fruits (`economy::tests::climate_zones_unlock_asian_crops_without_changing_temperate_europe`).
  - **Dual-Pack Elevation Probe:** `src/map/renderer.ts` `cityRenderer.setElevationProbe` checks both `europeTerrain` and `asiaTerrain`.
  - **Road vs Railway Separation:** `TransportLayerKind` (`'road' | 'rail'`), `isRailTier`/`isRoadTier`, `RAIL_PARALLEL_OFFSET_MULT = 1.95` (`src/map/roadConfig.ts`); separate `'D:'`/`'R:'` dedup namespaces + 1-pass smoothed parallel lateral offset (`src/map/roadMeshBuilder.ts`); rail excluded from road T-junction plazas and `roadProps3d.ts` wagons/mileposts/poplars; updated `RoadDepot` (wheeled) vs `RailDepot` (rail-only) descriptions (`src/data/buildings.ts`); additive `eff_road` + `eff_rail` verified (`logistics::tests::railway_complements_roads_without_replacing_them`).
  - **Road Rework & Asia Road Network:** Reworked `roadConfig.ts`, `roadMeshBuilder.ts`, `roadProps3d.ts`, rebaked `europe-{roads.json, world-sdf.png, parcel-map.png}`; rebuilt `asia-roads.json` (`1.9K → 43K`, v2, `337` corridors: Kruskal MST + 15 historic trunks + up to 42 regional loops, tiers `1`/`2` only). Added 2 regression tests in `src/tests/roadQuality.test.ts`.
  - **UI/UX, Law & Fiscal/FX Polish:** `budget.rs` shared constants, `trade.rs` bilateral barter FX fix, `fmtSignedMoney`, `NestedTooltip` / Gold Reserve Cap fixes, 15+ UI files cleaned up, `balanced_tariffs` Cobden–Chevalier → Zollverein, sub-10px font bumps, `src/tests/uiPolishAudit.test.ts` (6 tests).
  - **Verification:** `npm run build:wasm` (`8.14s`, `sim_core.wasm` `1,042,239` B), `76/76` Rust unit (`varn` stress solo `0.03s` / `0.1320 ms/wk`) + `11/11` `emergence_and_perf` (`6.14s`) + `1/1` `varn_wave2` (`0.01s`), `tsc --noEmit` `0`, `21/21` Vitest (`127/127`, `2.10s`), `npm run build` (`vite build` `1.35s`, `0` errors).
- **`3d911c5` (`origin/main`, `10 files, +607 / -89`) — Semantic Color System & Trade Labels:** `src/ui/semanticTone.ts`, rotated trade-route labels along lines, TopBar treasury delta badge, dropdown auto-close.
- **`a7b5163` (`53 files, +5255 / -886`) — Calm HUD, 68 Goods & Split Tariffs:** Calm HUD overhaul, instant downsize, `OP_CANCEL_CONSTRUCTION = 62`, `GOOD_COUNT = 68`, split import/export tariffs (`V9T1`), ornate plaques.
- **`460622e` — Wave 1 (`feat/next-wave`):** Comeback Momentum (`V9B1`), `warfare.rs` pop-index fix, ephemeral Battle Skirmish Log / `Recent Skirmishes` UI.

### 2026-12-31
- **Live Browser Smoke Check & Targeted CSS Fixes (built-in browser on `vite preview` `http://localhost:4173/sovereign-atlas/`):**
  - Verified Lobby (`1440×900`, Venice 1667, `0` console/network errors), campaign start + 3D map canvas, `atlas-cards.webp` active across Build/Trade/Market (`Whale Oil`, `Exotic Wood`, etc.), `Opportunities (2)` pennant (`Spices Surplus -25%`, `Dyes & Pigments Surplus -24%`), 4-group Build Menu (`Infrastructure`/`Agriculture`/`Raw Resources`/`Refined Resources`), `+1w` × 5 + `5×` speed stepping triggering 2 bottom-center `Realm Milestones` toasts (`Overtook Bavaria in GDP`, `Overtook Holland in Prestige`) + auto-paused event modal, and `JournalPanel` **Campaign Milestones & Comebacks (2)**.
  - Fixed `.market-card-overflow` missing `flex-shrink: 0` (`src/styles/econ-panels.css`) — confirmed on follow-up reload at `1440×900` that the National Market table scrolls cleanly inside its card down to `Whale Oil` with zero overlap against `Trade Routes`.
  - Widened `.chronicle-toast-stack` (`440px → 500px`, title `14.5px → 13.5px`, `src/styles/hud-chrome.css`) to stop truncating `"Overtook Holland in Prestige"`.
  - Noted minor `< 900px` narrow-viewport items for later: vertically stacked `MarketPanel` overflow at `~780px`, `TopBar`/`AlertBar` collision at `826px`, and `GRAND ADMIR...` ellipsis on Lobby Royal Council card.
  - Re-verified `npx tsc --noEmit` (`0` errors), `npx vitest run` (`17/17`, `104/104`), `VITE_BASE=/sovereign-atlas/ npx vite build` (`1.32s`).
- **Addictive Gameplay Loop v1 (`Victoria 3 × CK3 × Anno 1800`, zero Rust hot-loop changes):**
  - `src/audio/sfx.ts`: procedural Web Audio stingers (`playBuildComplete`, `playLawPassed`, `playTechUnlocked`, `playMilestoneFanfare`, `playCrisisAlert`, mute-aware).
  - `src/store/gameLoopTracker.ts`: pure `GameplayLoopTracker` detecting finished constructions, enacted laws, tech level-ups, shortage relief, brewing crisis escalations & **Comeback Momentum** on defusal, **Rival Overtake** GDP/Prestige climbs, and January **Year in Review** cards (with SFX/per-good cooldowns & clean resets).
  - `src/map/renderer.ts` + `src/map/index.ts`: pre-allocated 24-slot zero-alloc `vfxRing` on `overlayCanvas` (`emitMapVfx` / `drawMapVfx`, zero idle cost).
  - `src/store/gameStore.ts`, `src/App.tsx`, `src/ui/ChronicleToastStack.tsx`, `src/styles/hud-chrome.css`: live dispatch cards (max 2, hover-pause timer, click-to-fly/open-drawer), `campaignMilestones` history (max 40), passive `requestLedger` every `8` weeks.
  - `src/ui/AlertBar.tsx`: grouped **`opportunities`** pennant (up to 2 cheap surpluses skipped in Autarky + `Reform Window Open` when `!activeEnactment && legitimacy >= 52`).
  - `src/ui/JournalPanel.tsx`: **Campaign Milestones & Comebacks** history section (latest 12).
  - `src/tests/gameplayLoop.test.ts`: 4 unit tests covering builds/cooldown, rival overtakes, crisis comeback + laws, shortage relief + annual scorecard + reset.
  - **Verification:** `npx tsc --noEmit` `0` errors, `17/17` Vitest (`104/104`), `vite build` `1.31s`.
- **Icon Standardization Pass (`atlas-cards.webp`):**
  - Regenerated `good_whale_oil` & `good_exotic_wood`; ran Colab T4 (`rembg` `isnet-general-use`) cutout + canonical rounded-square brass-bevel compositing across all 18 new goods (`108..125`).
  - Installed `public/assets/ui/atlas-cards.webp` (**`449 KB → 368 KB`**, `-81 KB`, `0` outliers across all `54` goods). Colab runtime `r-156d7bff-f568-4907-bbac-98aaf46f705c` deleted cleanly.
- **Universal Systemic Colonization System (`colonization.rs` + `V9K1` + `ColoniesPanel.tsx`, uncommitted on `c613559`):**
  - Added 100% unbiased, zero-country-ID-hardcoded Overseas Colonization & Charter Engine (`crates/sim-core/src/colonization.rs`) giving **every nation** (majors, coastal minors, and landlocked minors alike) identical rules, scaled organically by real ports, trade pacts, `laws[13]` (`Overseas Policy`), `country_institutions[4]` (`Colonial Admin`), treasury, and tech.
  - Added 10 Overseas Charter Frontiers mapping all colonial-scarce goods (`Sugar`, `Tobacco`, `Coffee`, `Tea`, `Spices`, `Silk`, `Dyes`, `Rubber`, `Exotic Wood`, `Whale Oil`, plus `Silver`/`Copper`/`Oil`/`Furs`/`Wool`), 4 progressive tiers (`Survey → Trading Post → Chartered Colony → Crown Dominion`), 3 governance policies (`Extraction`, `Settler Growth`, `Protectorate`), climate/distance/resistance mitigation (`Tech 7/15/17/22/25/29`), real war convoy blockades, soft overextension upkeep scaling, physical `mkt_supply` injection inside `economy::tick_economy_week`, and Diplomatic Play disputes (`OP_COLONY_DISPUTE = 58`).
  - Added commands `OP_COLONY_FOUND (55)` .. `OP_COLONY_DISPUTE (58)`, optional backward-compatible **`V9K1`** save/load trailer after `V9I1`, quarterly AI v2 colonial evaluation (`run_colonial_domain` + `AI_ACT_COLONY = 19`), `sim_get_colonization_json`, `ColoniesPanel.tsx` (`F10`, theme-aware across `day`/`dusk`/`night` + all era skins), and `GoodsModal` cross-link (`Open Overseas Colonies →`). Aligned folio tabs (`F5–F10`) and fixed `^F([1-9]|10)$` keyboard routing in `App.tsx`.
  - **Benchmarks (MacBook Air M3, `--release`):** Optimized upkeep accumulation to single-pass `O(colonies)` and cached war blockades/frontier shares; `Europe-scale (520w)` **`0.3971 ms/wk`** (`ai = 41.2 us`), `World-220c (104w)` **`2.0962 ms/wk`** (`ai = 363.2 us`), 270-year **`1667→1936`** **`6,267.2 ms`** (`0.4464 ms/wk`, `ratio = 1.34×`, **PASS**).
  - **Verification:** Rust **`65/65` unit tests** (`3` new colonization tests incl. minor/landlocked parity, goods injection, dispute play, `Tech 7`, overextension, `V9K1` round-trip) + **`11/11` `emergence_and_perf`** + **`1/1` `varn_wave2`**; `public/wasm/sim_core.wasm` (**`969K`**, fat-LTO + `wasm-opt -O4`); `npx tsc --noEmit` **`0` errors**; Vitest **`16/16` (`100/100`)**; `vite build` **`1.31s`** (`ColoniesPanel` `11.25 kB` / `3.61 kB` gz); Brave Nightly Metal verified (`errors: []`): France (major, `day` parchment, `Chartered Companies`, 2 AI rivals competing in North Atlantic), `Whale Oil` medallion & shortcut (`02_whale_oil_modal.png`), and Kingdom of Portugal (minor at `1280×800`, `night` slate, `4` frontiers immediately affordable, rail `bottom: 687 / 800`).
- **Doctrine-Driven AI Overhaul v2 (`ai.rs` + `AiMemory` / `V9I1` + `MinisterDelegationModal`, uncommitted on `c613559`):**
  - Replaced naive `ai.rs` with zero-allocation, staggered, 3-tier LOD (`Great Power/Player`, `Regional`, `Minor`), zero-country-ID-hardcoding **Doctrine-Driven Utility AI v2** across all 7 domains (`Economy/Construction`, `Trade/Tariffs`, `Taxes/Budget`, `Military`, `Diplomacy`, `Research`, `Politics/Laws`).
  - Added compact 20-byte `AiMemory` persisted via optional backward-compatible **`V9I1`** trailer after `V9V2` (`crates/sim-core/src/{state,engine}.rs`): 8 emergent strategic archetypes (`Maritime Trader`, `Industrial Power`, `Agrarian Estate`, `Financial Hub`, `Militarist Power`, `Reformist Modernizer`, `Colonial Charter`, `Crisis Stabilizer`), 10 strategic goals, bottleneck good tracker, rival focus, deficit streak, and war preparedness score.
  - Added CSR pre-indexed bilateral agreements, O(ns) commerce friction & supply estimators, hoisted trade-margin scan (eliminating O(N²) calls), multi-tier upstream chain pressure solver across all 54 goods, profit-checked & starvation-guarded PM upgrades/step-downs, dynamic per-good tariffs/subsidies, PID fiscal & institution management (respecting Petite Bourgeoisie State Guard protest & Secret Police R&D cost), auto-mobilization & live theater posture switching, envoy orchestration & opportunistic diplomatic plays (strictly respecting `AUTO_GUARD_NO_WAR` / `AUTO_GUARD_NO_DEBT`), synthetic-relief-aware `pick_smart_tech` (`budget.rs`), 16-category law scoring with active 3-reading IG negotiation (`negotiate_law_ig`), veto resolution, and role-matched cabinet hiring.
  - Added 18 structured `AI_ACT_*` log codes (`src/data/aiLog.ts`), `doctrine` JSON in `sim_get_automation_json`, `requestAutomation` / `automationView` worker wiring, and the **Cabinet Doctrine & Recent Decisions** readout in `MinisterDelegationModal.tsx` (and live refresh in `LedgerPanel.tsx`).
  - **Benchmarks (MacBook Air M3, `--release`):** Optimized AI v2 from initial `33,747 us` (`World-220c`) down **`97×`** to **`348.9 us`** (`total = 2.0824 ms/wk`); `Europe-scale` **`ai = 36.3 us`** (`total = 0.4051 ms/wk`); full 270-year **`1667→1936`** Europe benchmark **`6,042.3 ms`** (`0.4304 ms/wk`, `1934-1935/1667-1668 ratio = 1.33×`, `total_gdp = 35.3M`, `max_tech = 6`).
  - **Verification:** Rust **`62/62` unit tests + `11/11` `emergence_and_perf` + `1/1` `varn_wave2`** (`5` new AI intelligence/diversity/guardrail tests + `V9I1` round-trip); fat-LTO + `wasm-opt -O4` `public/wasm/sim_core.wasm` (**`944K`**); `npx tsc --noEmit` clean; Vitest **`16/16` (`100/100`)**; `vite build` **`1.25s`**; live Brave Nightly Metal verified (`01_minister_modal_ai_v2.png`, 1667 France: `Financial Hub` / `Agrarian Estate`, `Focus: Resolve Supply Bottleneck`, `Top Bottleneck: Fiber`, `errors: []`).
- **Multi-Tier Production Chains (`GOOD_COUNT: 44 → 52`, uncommitted on `c613559`):**
  - Added **8 multi-tiered intermediate goods (`44..51`)** turning flat recipes into a 6-layer industrial supply tree (`crates/sim-core/src/catalog.rs`, `src/data/{goods,buildings}.ts`, `src/ui/icons/{goodsIcons.tsx,uiAtlas.ts}`):
    - **Layer +1 (Era 1–2 / 5):** `Coke (44)` *(baked Coal + Stone)*, `Pig Iron (45)` *(Iron + Coke + Stone + Tools)*, `Tires & Rubberware (47)` *(Rubber + Chemicals)*
    - **Layer +2 (Era 3–5):** `Machined Parts (46)` *(Pig Iron + Steel + Copper + Tools)*, `Specialty Alloys (48)` *(Steel + Copper/Aluminum + Chemicals)*, `Plastics & Bakelite (49)` *(Oil + Chemicals/Fuel)*
    - **Layer +3 (Era 5):** `Electrical Components (50)` *(Copper + Glass + Plastics + Alloys + Aluminum)*, `Engines & Turbines (51)` *(Pig Iron + Steel + Alloys + Copper + Rubber)*
  - Deepened building PMs (synced 1:1 between Rust `catalog.rs` and TS `src/data/buildings.ts`): `Steel Foundry` PM1/2 now runs `Iron + Coke + Coal + Tools + Stone → Pig Iron + Steel + Alloys`; `Tool & Machine Works` runs `Pig Iron + Steel + Iron + Copper (+ Alloys + Rubber + Aluminum) → Tools + Machined Parts + Steam Engines + Engines & Turbines`; `Arsenal & Motor Works` (renamed from `Arsenal & Munitions`) assembles `Automobiles` & `Aircraft` from `Steam Engines + Engines & Turbines + Iron + Tools + Rubber + Tires + Steel + Machined Parts + Alloys + Glass + Plastics + Electrical Components + Aluminum`; downstream `Power Plant`, `Road Depot`, `Port`, `Rail Depot`, `Bank`, `Admin`, `University`, `Barracks`, and `Press & Hospital` PM2 consume the new tiers.
  - Generated **8 Victorian-Baroque oil medallions** (`image-generator` subagents) and packed them into Row 10 open slots (`x=1058..1454, y=1190`) + Row 11 (`x=2..398, y=1322`) of [atlas-cards.webp](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/public/assets/ui/atlas-cards.webp) (`1584 × 1320 → 1584 × 1452`, **`344K → 362K` / `371,070 B`**) using a rounded-rect SDF bezel mask (zero inner-corner bleed, visually verified in `atlas_rows_10_11_v2.png`) + 8 unique inline SVG fallbacks (`goodsIcons.tsx`).
  - Verification: Rust `--release` **`7/7` passed** (`catalog::tests`, `economy::tests`, `full_save_and_load_roundtrip`), `npm run build:wasm` + `wasm-opt -O4` **`855K`**, `tsc --noEmit` clean, Vitest **`16/16` (`100/100` tests)**, `vite build` `1.24s` (`index-*.js` `716.69 kB` / `199.18 kB` gz, `map-*.js` `646.65 kB` / `204.43 kB` gz), `tsx` 2-year 1667 audit (`52/52` finite bounded prices, `0` orphans, `0` new self-inputs, all new/modified PMs >1.1× base-price margin). Save note: `GOOD_COUNT` changed `36 → 52`, so pre-expansion saves require a fresh campaign.
- **Mid/Late-Game Resources Expansion (`GOOD_COUNT: 36 → 44`, uncommitted on `c613559`):**
  - Added **8 era-gated mid/late-game trade goods (`36..43`)** filling Era 3–6 industrial, civic, luxury, and military chains (`crates/sim-core/src/catalog.rs`, `src/data/{goods,buildings,popReference}.ts`):
    - **Era 3:** `Chemicals & Acid (36)`, `Fertilizer (37)`
    - **Era 4:** `Refined Fuel (38)` *(Heating basket)*, `Telegraph & Telephones (39)` *(Civic basket)*
    - **Era 5:** `Aluminum (40)`, `Automobiles (41)` *(Luxury basket)*
    - **Era 6:** `Radio & Electronics (42)` *(Civic basket)*, `Aircraft (43)` *(Military)*
  - Wired all 8 into existing building PM1/PM2 inputs & outputs (`Grain Farm`, `Fiber Estate`, `Oil Well`, `Textile Mill`, `Tool Workshop`, `Steel Foundry`, `Paper Mill`, `Precision Guild`, `Arms Foundry`, `Power Plant`, `Road Depot`, `Port`, `Trading House`, `Admin Center`, `University`, `Barracks`, `Press & Hospital`), Pop Need Baskets (auto era-masked via `country_good_mask`), and 8 unique inline SVG fallbacks (`src/ui/icons/goodsIcons.tsx`).
  - Generated **8 matching museum-grade brass-rimmed oil medallions** (`image-generator` subagents) and packed them into row 10 of [atlas-cards.webp](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/public/assets/ui/atlas-cards.webp) (`1584 × 1188 → 1584 × 1320`, **`319K → 344K`**, `+25 KB`) + updated `src/ui/icons/uiAtlas.ts`.
  - Verification: Rust `--release` **`7/7` passed** (`catalog::tests`, `economy::tests`, `full_save_and_load_roundtrip`), fat-LTO + `wasm-opt -O4` `sim_core.wasm` (**`856K`**), `tsc --noEmit` clean, Vitest **`16/16` (`100/100` tests)** incl. all 44 goods in `atlas-cards.webp` + live WASM era gating (`src/tests/wasmIntegration.test.ts`), `vite build` `1.22s`, Brave Metal 1836 Trade folio visually verified (`01_trade_goods44.png`, exact sprite alignment, `errors: []`). Note: changing `GOOD_COUNT` changes save buffer lengths (`mkt_price`, `state_good_endow`), so older pre-44-good saves should not be loaded.
- **Settled M3 Benchmark (`c613559`) + Lossless `ETZ1`/`WTZ1` Terrain Compression (uncommitted on `c613559`):**
  - `bench_deep.mjs` (MacBook Air M3, `1440×900 @ DPR=2`, real `rAF`, full HUD France, `0` errors): **High** locked **`60.0 FPS`** (`16.67 ms`) across all 5 scenarios (`overview`, `mid_alps`, `closeup_flat`, `closeup_tilted`, `speed5`); **Balanced** hit **`59.4 FPS`** overview (`26` draws) and **`60.0 FPS`** across the other 4 (spotted minor `175` vs `105` draw-call quirk on `balanced_mid_alps_pan`). Confirmed earlier `26–27 FPS` reading was purely cold `1s` post-load settle.
  - Added lossless planar Sub-filtered zlib codec (`ETZ1` / `WTZ1`) via native `DecompressionStream('deflate')`: [compress-terrain.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/scripts/compress-terrain.ts), `parseTerrainPackAsync()` in [pickBuffer.ts](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/src/map/pickBuffer.ts), wired into `renderer.ts`, `bake-parcel-sdf.ts`, `build-roads.ts`, `mapInvariants.test.ts`, and `roads.test.ts`. Kept synchronous `parseTerrainPack()` for backwards compatibility.
  - **Bit-exact round-trip verified:** `europe-terrain.bin` **`16.78 → 5.61 MB` (`-66.6%`)**, `world-terrain.bin` **`2.10 → 0.71 MB` (`-66.2%`)**, `public/maps/` **`24M → 12M`**, `dist/` **`36M → 24M`** (`-4.64 MB` wire transfer vs gzipped RGBA). `tsc` clean, Vitest `16/16` (`100/100`), `vite build` `1.25s`, live Brave Metal `01_overview.png` visually pixel-identical (`overview_raf: 52.2 FPS`, `errors: []`).
- **Crisis Starvation Fix + `EventModal` Polish + Handoff Refresh (committed in `c613559`):**
  - `crates/sim-core/src/politics.rs`: Moved due Stage II/III `pending_chains` dispatch ahead of the `if !en.active` block in `tick_enactments_month()` so brewing crises fire on time even while the player is actively enacting a constitutional law (still respects one active event modal at a time). Added regression assertion in `multi_stage_crisis_queue_branches_and_escalates`. Rebuilt fat-LTO + `wasm-opt -O4` `public/wasm/sim_core.wasm` (**`856K`**).
  - `src/ui/EventModal.tsx` + `src/styles/{game-chrome,folios-modals}.css`: Fixed effect-chip arrows to track actual numeric sign (`↓ Provincial Unrest -1%` green, `↓ Treasury -£1,000` amber, `↑ Provincial Unrest +1%` red, `✓` for `→` targets), added `£1,000` comma grouping, centered equal-height choice plaque content (`158px × 3`, `gapPx: 9`, eliminating the blank gap on shorter choices), and tightened vignette/padding (`148px` img) so all 3 plaques + every chip fit above the fold at `1440×900` with zero scroll.
  - Verification: Rust `--release` tests **`6/6` passed**, `tsc --noEmit` clean, Vitest **`16/16` suites (`100/100` tests)**, `vite build` clean (`1.35s`, `dist` = **`36M`**, `public/maps` = **`24M`** post-2048 terrain), Brave Metal `03_live_event_fixed.png` visually inspected (`errors: []`; `overview_raf: 26.4–27.0 FPS` uncached initial settle flagged for steady-state M3 re-benchmark). Refreshed `PROJECT_HANDOFF.md`.
- **Stage II Branching Crisis Variants (`120..=137`) + Stage III Climaxes (`140..=145`) + 3-Slot Crisis Queue (`V9S1`):**
  - `crates/sim-core/src/{state,events,politics,engine,wasm_api}.rs`: Upgraded single `pending_chain_*` slot to fixed 3-slot `pending_chains: [PendingCrisisChain; 3]` persisted via optional backwards-compatible `V9S1` trailer after `V9W1`. Expanded `CRISIS_CHAIN_TEMPLATES` from 6 → **18 Stage II variants** (3 distinct branches × 6 families, selected dynamically by Stage I choice + live debt/inflation/unrest/legitimacy/war via `select_stage2_variant()`), added **6 Stage III climax resolutions** (`140..=145` via `select_stage3_climax()`), and added monthly `tick_crisis_chain_tension()` (`tension >= 75` accelerates countdown by `-1 wk/mo`). Exposed `"brewingCrises"` in `sim_get_journal_json`.
  - `src/{types/sim.ts,data/eventArt.ts,tests/eventArt.test.ts,App.tsx}` + `src/ui/{AlertBar,JournalPanel,Outliner,EventModal}.tsx` + `src/styles/folios-modals.css`: Distinct per-variant oil-painting mappings (`120..=137`, `140..=145`), `Chain II` / `Chain III · Climax` serial tags, crimson/amber `Brewing Crisis` alert pennant, `Brewing Crisis Chains` cards in `JournalPanel` with tension bars & plain-English `Why` / `How to Cool` hints, `Crisis Chains` section in `Outliner`, and `.meter-fill.is-danger` / `.is-sage` styles.
  - Verification: Rust `--release` tests **`6/6` passed** (`events::tests`, `politics::tests` including branching + multi-slot + Stage III escalation, `engine::tests::full_save_and_load_roundtrip` including `V9S1`), `tsc --noEmit` clean, Vitest **`16/16` suites (`100/100` tests)**, fat-LTO + `wasm-opt -O4` `public/wasm/sim_core.wasm` (**`856K`**), `VITE_BASE=/sovereign-atlas/ npx vite build` (`1.36s`), and headless Brave Metal (`1440×900`, `errors: []`): `Goals`/`Journal` folio verified (`textLen: 1701`, `hasStatecraft: true`, `hasSituations: true`), `overview_raf: 54.5 FPS / 18.33 ms`, and live random catalog event captured (`A Brilliant Jurist Gains the Court's Ear`, `Chronicle № 006`). (Note: Stage II/III popup itself was verified in Rust unit tests rather than triggered live in the 15s Brave run; two minor `EventModal` polish notes flagged: `↑` arrow next to `Provincial Unrest -1%` and vertical spacing inside shorter choice plaques.)
- **Pass C — Folio symmetry, plain-English UX sweep, 6 multi-stage crisis chains & `vanguard-steel` verification:**
  - `crates/sim-core/src/{state,events,politics}.rs`: Added 6 Stage II **Crisis Chain** aftermath events (`kind = 120..=125`: *Exchange Panic & Bailout*, *General Strike & Charter*, *Cult of Personality*, *International Exposition*, *Midnight Mobilization Scare*, *Emergency Granary & Sanitary Act*), `chain_followup_for()`, and zero-save-break in-memory chain scheduler (`pending_chain_kind`, `pending_chain_ig`, `pending_chain_due_week`). Verified `events::tests` (`2/2`, 100 catalog + 6 chain events × 3 choices) & `politics::tests` (`2/2`).
  - `src/data/eventArt.ts`, `src/tests/eventArt.test.ts`, `src/ui/EventModal.tsx`: Mapped `120..=125` to bespoke oil paintings and `Chain II № 001..006` serial badges.
  - Plain-English & symmetry polish across `StateInspector.tsx` (`Standard of Living`, `Short on workers → Raise wages`, `No Decree` unclipped dropdown), `LedgerPanel.tsx` (consistent `LIVING STD.` across table, comparison toggle, rank card, and Macro Series), `MacroBuilder.tsx` (`Profit Build Lens`), `EntityInspectorModal.tsx` (`Open Politics & Laws →`), and `game-chrome.css` (single-line equal-size `Bolster`/`Suppress` buttons: all `120×28px`, zero clipping).
  - Rebuilt fat-LTO + `wasm-opt -O4` `public/wasm/sim_core.wasm` (`830 KB`). Verified `npx tsc --noEmit`, Vitest **`16/16` suites (`100/100` tests)**, `VITE_BASE=/sovereign-atlas/ npx vite build` (`1.30s`), and headless Brave Metal captures of all 7 folios, `StateInspector`, and live `vanguard-steel` horizontal flag plaque (`68×44`, `errors: []`).
- **02:51 — Packed UI sprite atlas wiring + `.topbar-hint` & `.event-dropcap` polish:** Wired `src/ui/icons/{goods,building,law,politics}Icons.tsx` and `src/App.tsx` onto `uiAtlasStyle()` (`atlas-cards.webp` + `atlas-rail.webp`); removed 117 superseded standalone WebPs (`public/assets/ui/`: `1.8M → 1.2M`, `-117` HTTP requests); updated `uiIconsAndTokens.test.tsx` & `deploySubpath.test.ts`; fixed `.topbar-hint` duplicate `max-width: 260px` clipping behind the Outliner; tightened `.event-dropcap` padding/margin in daylight `EventModal`. Verified live in headless Brave Metal (`0` console errors, `0` 404s).
- **02:46 — `4b870e1` + `v0.1.0` re-tag:** Shipped Colab L4 Retina UI asset pipeline (`10_meridian_ui_assets_pipeline.py`, Real-ESRGAN `x4plus` upscaling, frame green-spill defringe, 4 seamless era texture repairs, SDXL CIELAB-locked `tex-parchment.webp`, `wax-seal-meridian.webp`, 6 Canaletto `events/evt_*.webp` banners wired into `EventModal.tsx`), fixed fatal nested-single-quote YAML bug in `.github/workflows/release-desktop.yml`, and removed redundant `state_prof_wage_sum` buffer in `economy.rs` Pass 6 (`sim_core.wasm`: `728,006 → 727,502 B`, `Europe-scale: 0.3020 ms/wk`). GitHub Pages deploy succeeded; 3-OS Tauri `v0.1.0` matrix jobs running/queued.
- **01:28 — Regional spot-checks + `encode-ktx2.sh` `.webp` fix + `v0.1.0` release tag:** Verified `src-tauri` (`cargo check` clean in 2.74s), captured and inspected **Lincolnshire**, **Venice lagoon**, and **Western Thrace / Lake Ohrid** (`0` console errors; confirmed `europe-roads.json` has zero corridors inside `Como`/`Maggiore`), fixed `scripts/encode-ktx2.sh` to glob `*.webp`, and tagged `v0.1.0` to trigger 3-OS Tauri desktop builds.
- **01:21 — WebGL2 Passes 4–6 + `forestOverviewVbo` + lazy `map-*.js` split + `sim-core` overhaul + `wasm-opt 134 -O4`:**
  - `src/map/trees3d.ts` + `src/map/webglGlobe.ts`: Indexed `uint16` `tree3d` `LOD0`/`LOD1` meshes, dead non-grass card early-out & grass-only tail past `16.5×` (`-87.5%` verts at `52×`), tightened city GLB LOD cutoffs (`LOD2 < 14.5× High / 16.0× Balanced`, `LOD1 < 40.0× High / always Balanced`), shadow-pass micro-prop/urban culling, Voronoi gate `18× → 28×`, Fisher-Yates shuffled species buckets with CPU instance-count truncation, rank-interleaved `forestOverviewVbo` (overview draws **`345 → 26` High, `300 → 26` Balanced, `291 → 17` Low**, `High 8.56×` **`182 → 59`**), and widened mid-zoom ramp (`0.46 @ 4.0× → 1.0 @ 12.0×`).
  - `src/App.tsx`: Dynamic `import('./map/index.ts')` split WebGL2 engine into lazy `map-*.js` (`index-*.js`: `1,306.51 → 672.66 kB`, **`-51.4%` gz**).
  - `crates/sim-core/src/{logistics,economy,varn}.rs`: `1.5%` cohort-stagger gradual decrease deadband (`World-220c log`: **`1,063.8 → 86.7 us/wk`**, `12.3×` faster; total tick **`2.4959 → 1.4943 ms/wk`**, `-40%`); `economy.rs` `CountryTickParams`, `inv_price_ratio`, 25-good tech-cached CPI dot product, inline Pass 5 (`-41% to -46%`), compile-time `PM_WAGE_BILL_PER_LVL` & `SERVICE_VA_PER_EFF`, zero-div full-staffing fast path (`Europe econ`: **`153.8 → 139.5 us/wk`**, `-9.3%`); `varn.rs` `VarnScratch` + stack cohort cache + zero-save ephemeral `dev_cache` (`worldwide_220_country_stress_benchmark`: **`0.2069 → 0.1335 ms/wk` [PASS]**, `-35.5%`).
  - Installed `binaryen` (`wasm-opt 134`) via Homebrew; rebuilt `public/wasm/sim_core.wasm` (**`719 KB → 711 KB`**).

### 2026-12-30
- **23:35 — Deferred map loading + hardware auto-detection banner (uncommitted):** Added `classifyHardware()` + memoized `detectHardwareProfile()` in `graphicsQuality.ts`; deferred `GlobeController` creation & `init()` until `BEGIN CAMPAIGN →` / `Load Saved Campaign` / `Pick on 3D Globe`; added `.lobby-hw-banner` recommendation/confirmation UI in `LobbyScreen.tsx`; added `graphicsQuality.test.ts` (5 tests). Verified via `tsc`, `vite build`, `npm test` (`14/14`, `95/95`), and `verify_deferred_map.mjs` (`0` map fetches before Play, `0` console errors).
- **`2aab7a7` — M3 Pass 3 + Low-Tier PC Mode:** Created `src/map/graphicsQuality.ts` (`high`/`balanced`/`low`, `sa_graphics_quality_v1`, `GameMenuModal` Quick Settings row); added `uForestDensity` thinning; chunk-culled `riverVbo`; removed redundant mid-pass `gl.clear(gl.DEPTH_BUFFER_BIT)`; raised daylight Political bloom gate `4.2× → 6.0×`; direct swapchain render + `512px` terrain arrays in Low-Tier PC (`60.0 FPS` across overview/mid/close-up).
- **`6b9f221` — M3 Pass 2:** Fixed forest crossfade mismatch (`14.0..16.5`); chunk-culled `roadVbo`; tiered `cities_3d` `minZoom`; raised PBR/farmland/SSAO gates; ALU-only `ROAD_FS` hash; fixed dead Retina adaptive DPR scaler + EMA tracker; slimmed Canvas2D (`save`/`clip`/`restore`).
- **`9794482` — M3 Pass 1:** Eliminated GPU `readPixels` hover stalls; species-bucketed `ForestChunk`; removed redundant `tree3d_shadow`; chunk-culled `CityBatch`; cached `2×` glyph sprites; removed `backdrop-filter: blur` & SVG `<feTurbulence>`; capped `maxAniso` to `2`; `MSAA 2×` on Retina.
- **`d1cce21` — Updated `PROJECT_HANDOFF.md` and `DATA_LOG.md` to `42a5b12`.**
- **`42a5b12` — Close-up visual fixes (`webglGlobe.ts`):** Smoothed hard `bio > 0.56` meadow→woodland PBR snap (`smoothstep(0.36, 0.72, bio)`), added elevation-aware snow/granite base blending + snow-cap dusting on crags (`8`) and boulders (`6`), added `alpineRiverFade` in `RIVER_FS`, warped/feathered farmland `eCell` borders, tightened Political `regionalToStreet` fade (`3.0..5.2`), and faded `vHoverCountry` (`3.8..6.2`). Verified in `shots_v16` (`0` console errors).
- **`e0a5643` — Deep optimization pass:** `politics.rs` (`compute_legitimacy_total_fast`, `pol` `-79.9%` on World-220c), `budget.rs` (`O(ns)` `decree_expense`, `bud` `-72.3%`), `logistics.rs` (`state_infra_fx`, Ramalingam–Reps `spt_parent` repair, `rail_sig` skip, `prev_d_cap` cache, 4-cohort stagger for `nc > 40` pure decreases, `log` `-44.5%`), `economy.rs` (`access >= 0.9999` short-circuit). World-220c total **`4.3139 → 2.5501 ms/wk` (`-40.9%`)**; Europe 270y **`4,898.3 → 4,324.7 ms`**. Rebuilt `sim_core.wasm` via headless `google-colab` MCP (`fat` LTO + `panic=abort` + `wasm-opt -O4`: `719,336 B`, `gz 267,190 B`). Converted 10 active `public/textures/*.jpg` to WebP & deleted unused `terrain_farmland.jpg` (`7.2M → 4.9M`); reused `forestVisSpans`; gated flat-view DoF; lazy-loaded 6 more UI modals (`index-*.js` `1.42 → 1.29 MB`, `dist/` `26M → 23M`).
- **`d5b5ad2` — Logistics deadband + era-masked econ + offline SDF/parcel PNGs:** `O(T+S)` blockade scan, 2% relative edge deadband, era-masked `v3_price()` skip, pure `node:zlib` `scripts/bake-parcel-sdf.ts` (`europe-world-sdf.png` `275K`, `europe-parcel-map.png` `44K`, skipping `~86 ms` CPU boot bake).
- **`2e2e1f4` — Real GLO-90 ETM1, 1024px PBR+NRAO, HDRI IBL, GLB LOD0/1/2, WebP UI (`-77%`), lazy panels, `wasm-opt -O4`:** Landed full Colab asset batch, `build_glb_lods.py` (18 LOD1/2 files), `4×4×8` startup array placeholder + batched upload (`2` mipgens), `141` WebP UI files (`1.1M`), 8 lazy drawers, raised Bavarian winter snowline, and authenticated `google-colab` MCP.

- **Build Menu 4-Group Classification, Complexity-Tiered Costs & Command Economy / FX Trade Bridge (`uncommitted` on `c613559`):**
  - **4 Build Menu Groups (`BuildGroup` in `catalog.rs` + `src/data/buildings.ts`, `BuildLensSidebar.tsx`, `MacroBuilder.tsx`):** All `27` buildings classified cleanly into **`Infrastructure` (13)**, **`Agriculture` (2)**, **`Raw Resources` (4)**, and **`Refined Resources` (8)** — keeping existing `pillar` intact for state inspection.
  - **Complexity-Tiered Costs & Physical Material Bills (`T1..T5`):** Synced 1:1 across Rust/TS: Agriculture (`55–65 pts`), Raw Resources (`70–175 pts`), Infrastructure (`65–270 pts`), Refined Resources (`95–295 pts`, steep ladder from `Sawmill 95` → `Arsenal & Motor Works 295`). Added static `BUILDING_CONSTRUCTION_MATERIALS` (`Wood`, `Stone`, `Iron`, `Tools`, `Steel`, `Paper`, `Glass`) wired into weekly construction demand & Build Menu material chips.
  - **Post-Monetary Command Economy (`is_command_economy(laws[2] == 4)`) + FX Trade Bridge (`V9X1` trailer):**
    - Domestic production (`economy.rs`) ignores `£` bankruptcy shutdowns & capitalist dividend hoarding, throttling solely on physical input coverage + labor, and routing surplus into worker material rations.
    - Direct material construction (`100%` State Plan lane, `£0` domestic cash/pool required) scales speed by `country_plan_mat_cov` (`0.25..1.0`).
    - Budget (`budget.rs`) seeds `country_fx_reserve` from positive treasury and suppresses domestic debt/inflation spirals.
    - International Trade (`trade.rs`) clears via **`country_fx_reserve`** (`exports earn FX`, non-barter `imports spend FX`); bilateral Trade Pacts, Customs Unions, and Command↔Command trade clear via **barter**. Under `Isolationism (laws[3] == 0)` → **Autarky / Juche Mode** (zero foreign trade, pure domestic planning).
    - Persisted via optional backward-compatible **`V9X1`** binary trailer after `V9K1` in `engine.rs`.
    - AI (`ai.rs`) builds directly on material capacity under Command Economy and protects low `FX` reserves from new cash imports.
    - UI (`TopBar.tsx`, `ConstructionQueueWidget.tsx`, `BuildLensSidebar.tsx`, `EconomyPanel.tsx`, `MarketPanel.tsx`, `hud-chrome.css`): switches cleanly between monetary `£` and `State Plan / FX ₠ / Autarky Juche` readouts.
  - **Verification:** Rust **`66/66`** unit tests (`+1` `build_groups_cost_monotonicity_and_command_economy_fx`) + **`11/11`** `emergence_and_perf` + **`1/1`** `varn_wave2`; `Europe-scale` **`0.4677 ms/wk`**, `World-220c` **`2.1443 ms/wk`**; `sim_core.wasm` **`976K`** (`-O4`); `npx tsc --noEmit` **`0` errors**; Vitest **`16/16` (`100/100`)**; Vite production build **`1.35s`**.
