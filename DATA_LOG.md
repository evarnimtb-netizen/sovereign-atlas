# Meridian 1667 — Project Data & Compute Log

> Live inventory of assets, offline pipelines, external hooks, compute capabilities, and session decisions.
> **Maintenance rule:** Update this file once before a chat export or handoff (as a summary of the whole chat and current on-disk state) — not after every answer.

- **Last updated:** 2026-12-31 02:51 CET
- **Git `HEAD`:** Pending commit on `main` (building on `4b870e1` / tag `v0.1.0`)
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

### `public/assets/ui/` (`1.2M` total — packed WebP atlases + Retina UI assets)
- **Packed sprite atlases (`src/ui/icons/uiAtlas.ts`):** `atlas-cards.webp` (`1584×1188`, `108` sprites: goods/buildings/laws/pops/IGs/activists, `320K`) + `atlas-rail.webp` (`660×264`, `10` sprites: 9 rail icons + emblem, `64K`). Wired directly into `src/ui/icons/*.tsx` and `src/App.tsx`; superseded 117 standalone WebPs removed (`1.8M → 1.2M`, `-117` HTTP requests).
- **Retina & repaired chrome:** `meridian-emblem.webp` (`192×192`, `16K`), defringed `frame-baroque-iron.webp` & `frame-modern-bakelite.webp`, seamless tiling repairs on 4 era textures.
- **SDXL CIELAB-locked materials (`scripts/colab/10_meridian_ui_assets_pipeline.py`):** `tex-parchment.webp` (`512×512`, `6.7K`), `wax-seal-meridian.webp` (`256×256` RGBA, `20K`), and 6 Canaletto event banners (`events/evt_*.webp`, `860×212`).

### `public/wasm/` (`710K` total)
- `sim_core.wasm` (`727,502 B`, `710 KB`, `57` exports — built locally with `opt-level=3`, `lto=true`, `codegen-units=1`, `strip="symbols"`, and Homebrew Binaryen `wasm-opt 134 -O4 --enable-bulk-memory-opt --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --strip-debug`).

### `dist/` (`21M` total, `VITE_BASE=/sovereign-atlas/`)
- `index-*.js` = `678.72 kB` (`190.22 kB` gz), `map-*.js` = `638.71 kB` (`201.45 kB` gz, loaded only on Play / Pick on 3D Globe), `index-*.css` = `253.55 kB` (`46.35 kB` gz), `worker-*.js` = `129.00 kB`, plus 16 lazy-loaded panel/modal/shared chunks.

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

### `src/tests/` (14 Vitest suites, 95 tests)
`bridgeDockMeshes`, `camera`, `cityBlocks`, `deploySubpath`, `graphicsQuality`, `mapInvariants`, `monuments`, `parcelSdf`, `proceduralWorldGraph`, `roads`, `uiHygiene`, `uiIconsAndTokens`, `v3Parity`, `wasmIntegration`.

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

## 4. Current State & Open Verification

- **Git status:** Ready to commit & push to `origin/main` (deferred map loading + hardware banner + WebGL2 Passes 4–6 + `forestOverviewVbo` + `sim-core` optimizations + `wasm-opt 134 -O4` `sim_core.wasm`).
- **Test & build status:** `npx tsc --noEmit` `0` errors; `npm test` `14/14` files (`95/95` tests); `sim-core` release suite `51/51` passed (`varn 220-country stress: 0.1335 ms/wk`); `VITE_BASE=/sovereign-atlas/ npx vite build` clean (`21M`).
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

### 2026-12-31
- **Crisis Starvation Fix + `EventModal` Polish + Handoff Refresh (uncommitted on `f4313a1`):**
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
