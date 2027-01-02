# Meridian 1667 — Complete Project Handoff

> Formerly **Sovereign Atlas (1667–1936)**. Rebranded to **Meridian 1667** on 2026-12-29 (`6c51015`).
> Snapshot taken at **2027-01-02** on **`feat/next-wave`** (base `beed2cd` + Asia/Balance/Perf/Bundle wave committed locally, NOT pushed or merged into `main` at **`3d911c5`**).

---

## 1. Quick Links & Status

- **Workspace:** `/Users/evarnimtb/Documents/Antigravity/Map Game`
- **Public GitHub Repo:** `https://github.com/evarnimtb-netizen/sovereign-atlas` *(made public so GitHub Actions deploys & desktop releases run free)*
- **Live GitHub Pages:** `https://evarnimtb-netizen.github.io/sovereign-atlas/`
  - Note: subpath stays `/sovereign-atlas/` until the GitHub repo itself is renamed (if renamed, update `VITE_BASE` in `.github/workflows/deploy.yml`).
- **Local Dev Server:** `npm run dev -- --port 5173 --strictPort` → `http://localhost:5173/`
- **Desktop Launcher:** Tauri v2 scaffolded in `src-tauri/` + 3-OS GitHub Actions release workflow (`.github/workflows/release-desktop.yml`, triggers on `v*` tags or manual `workflow_dispatch`). Tagged **`v0.1.0`** to publish desktop preview installers.
- **Eras / Start Dates:** `1667 · Mercantile Dawn` and `1836 · Age of Steam` (playthrough spans 1667–1936, **93 playable Eurasian polities**: 28 Europe + 65 Asia; **571 states**: 286 EU + 285 Asia; **46 monuments**).
- **Stack:** **Rust/WASM** simulation kernel (`crates/sim-core`) + **Web Worker** bridge + **raw WebGL2** 3D relief globe + **React 19 / TypeScript / Vite 6** UI + **Tauri v2** desktop shell.

---

## 2. Repository Structure & File Map

```text
Map Game/
├── crates/sim-core/src/         # Rust/WASM simulation kernel (~1.8 MB source)
│   ├── ai.rs                    # AI country decision-making (fiscal-scaled)
│   ├── budget.rs                # Treasury, taxes, tariffs, subsidies, gold reserve cap, credit
│   ├── catalog.rs               # Goods, buildings, laws, technologies catalog
│   ├── economy.rs               # Markets, prices, production methods, pop needs, construction
│   ├── engine.rs                # Core weekly tick, opcodes, save/load trailers
│   ├── leaders.rs               # IG/party leaders + 9 regional cultural name pools
│   ├── lib.rs                   # Crate root
│   ├── logistics.rs             # Market access, infrastructure, supply
│   ├── politics.rs              # 16 law domains, IGs, activists, parties, legitimacy
│   ├── state.rs                 # SimState SoA arrays
│   ├── trade.rs                 # Trade routes & margins
│   ├── varn.rs                  # Varn / estates / royal court dynamics
│   ├── warfare.rs               # Canonical troops, theaters, mobilization, occupation
│   └── wasm_api.rs              # Exported WASM ABI + JSON snapshots
├── src/
│   ├── App.tsx                  # Root shell, loading screen (Meridian emblem), hotkeys, modal/drawer stack
│   ├── data/                    # Static TS catalogs: buildings, flags, goods, monuments, scenarios (1667/1836), etc.
│   ├── sim/                     # wasmBridge.ts, worker.ts (no SharedArrayBuffer required)
│   ├── store/                   # gameStore.ts (reactive store slices)
│   ├── map/
│   │   ├── webglGlobe.ts        # Main WebGL2 renderer (~10.9k lines): PBR arrays, IBL, SSAO, GLB LODs, 3D cities/trees, shadow map
│   │   ├── renderer.ts          # GlobeRenderer controller, single-rAF loop, prebaked SDF/parcel PNG load, overlays, DPR, hover sync
│   │   ├── globeCamera.ts       # Orthographic/tilted-perspective camera + orbit spring-back
│   │   ├── cdlodTerrain.ts      # Optional CDLOD .rg16 tile streaming hook (VITE_CDLOD_TILE_URL)
│   │   ├── glbLoader.ts         # Indexed uint16 GLB parser & LOD0/1/2 loader (9 hero kits)
│   │   ├── graphicsQuality.ts   # High / Balanced / Low-Tier PC presets + hardware auto-detection (`classifyHardware`, `detectHardwareProfile`)
│   │   ├── iblEnv.ts            # Poly Haven HDRI / procedural IBL cubemap prefilter
│   │   ├── ktx2Loader.ts        # Optional Basis/KTX2 compressed texture loader
│   │   ├── foliageAtlas.ts      # 8-species botanical atlas + buildSplitFoliageMeshes()
│   │   ├── trees3d.ts           # Sculpted 3D branching trees (Pine / Oak / Cypress)
│   │   ├── parcelSdfBuilder.ts  # 4-ch Euclidean SDF + wrap-safe irregular farmland ParcelMap (runtime fallback)
│   │   ├── bridgeDockMeshes.ts  # 3D river bridges, wooden wharves, mine cranes
│   │   ├── dioramaMeshes.ts     # 3D buildings, roofs, lighthouses, chimneys, windmills
│   │   ├── monumentMeshes.ts    # 3D landmark monuments
│   │   ├── cityBlockPlanner.ts  # Organic non-overlapping city block layouts
│   │   ├── cityRenderer.ts      # Labels, settlement tiers, city overlays
│   │   ├── riverRenderer.ts     # Rivers (downhill relaxation) & inland lake polygons
│   │   ├── transportRenderer.ts # Roads, rails, trains, wagons
│   │   ├── armyRenderer.ts      # Regiments, fleets, battle FX, fluttering regime flags
│   │   ├── terrainMaterials.ts  # 8-layer PBR terrain texture arrays
│   │   ├── mapProps3d.ts        # Windmills, watchtowers, boulders, abbeys, alpine crags
│   │   ├── mapModes.ts          # Political, Terrain, Data choropleths, Lenses
│   │   ├── curvedLabels.ts      # Curved country & river labels
│   │   ├── pickBuffer.ts        # CPU/GPU pick helpers
│   │   └── realCityCoords.ts    # Real-world European city coordinates
│   ├── ui/                      # 32 React UI TSX files (lazy panels/modals behind Suspense)
│   ├── styles/                  # atlas.css, game-chrome.css, hud-chrome.css, econ-panels.css,
│   │                            # politics-diplo.css, folios-modals.css
│   └── tests/                   # 21 Vitest suites (127 tests total, incl. roadQuality, semanticTone, uiPolishAudit, warGoals, gameplayLoop, graphicsQuality & uiHygiene)
├── scripts/
│   ├── bake-parcel-sdf.ts       # Pure node:zlib offline baker -> europe-{world-sdf,parcel-map}.png
│   ├── build-cdlod-tiles.py     # Copernicus GLO-90 COG + river-carved .rg16 CDLOD tile builder
│   ├── build-map.ts             # Generates world/Europe meshes, ETM1/WTM1 terrain, graphs, locations
│   ├── build-roads.ts           # A* historical road network (passes, near-perpendicular bridges)
│   ├── build_glb_lods.py        # Hard-surface volume-ranked LOD1/LOD2 generator for hero .glb kits
│   ├── encode-ktx2.sh           # toktx UASTC + Zstd .ktx2 encoder
│   ├── historicalRegions.ts     # 286 historical states & natural barrier walls (1667 & 1836)
│   ├── gazetteer.ts             # Real historical names & city placements
│   └── colab/                   # Colab offload notebooks (01..09_*.ipynb) + build_opt_notebooks.py
├── public/
│   ├── assets/models/           # 11 hero Blender .glb kits (+pagoda, temple_tower) + 22 LOD1/LOD2 files (1.2M total)
│   ├── assets/ui/               # Packed WebP atlases (atlas-cards.webp 368K), 46 bespoke event paintings, flags, emblem (2.7M total)
│   ├── maps/                    # Prebuilt EGM3, WCM3, ETZ1 2048px (5.3M), WTZ1 (692K), 10m Asia pack (asia-{globe-mesh,graph,locations,roads,terrain,world-sdf,parcel-map}), EU SDF/parcel PNGs (16M total)
│   ├── textures/                # 10× 1024px WebP albedo/trim/road + 8× NRAO WebP + env/europe.hdr (4.9M total)
│   ├── wasm/sim_core.wasm       # Precompiled Colab fat-LTO + wasm-opt -O4 WASM (1.0M / 1,045,074 B)
│   ├── favicon.png              # 64x64 transparent Meridian 1667 icon
│   └── icon-192.png             # 192x192 web/touch icon
├── src-tauri/                   # Tauri v2 standalone desktop crate (not a root Cargo workspace)
│   ├── Cargo.toml / Cargo.lock  # tauri 2, serde, serde_json
│   ├── tauri.conf.json          # productName: "Meridian 1667", id: io.github.evarnimtb.meridian1667
│   ├── capabilities/default.json
│   ├── src/{main.rs, lib.rs}
│   └── icons/                   # app-icon.png (1024 transparent), icon.icns, icon.ico, PNG/Appx set
├── docs/specs/01_terrain_cdlod_shadows_props.md
└── .github/workflows/
    ├── deploy.yml               # GitHub Pages deploy on push to main (VITE_BASE=/sovereign-atlas/)
    └── release-desktop.yml      # Tauri v2 builds on v* tags or manual dispatch (macOS arm64+x64, Win, Linux)
```

---

## 3. Complete Chronological History (All 44 Commits + Uncommitted)

### Phase 1 — Initial Engine & 3D Diorama Foundation
- `6deed1c` — Initial release: Sovereign Atlas (1667–1936) Rust/WASM + WebGL2 + React.
- `868a2d0` — Overhauled 3D map, lighting, bastion cities, cathedrals, woodland groves.
- `96c0033` — Council-reviewed UI/UX across folios + 3D map graphics overhaul.
- `76f38b5` — Houdini-style procedural spatial solver, SDF masks, non-overlapping city layouts.
- `c6839ab` — 8-species crossed-card botanical foliage atlas & multi-climate grasses.
- `8f456b6` — Chaikin road SDF foliage clearance + exact 3D river-crossing bridges (zero 2D stickers).
- `4c02a3c` — GPU mountain picking, softened borders, regional 3D map props.
- `9341160` — Fixed close button bottom clipping across Ledger, Outliner, drawers.
- `b7cbc0c` — WH3-style PBR terrain arrays, 2048px directional shadow map, PBR roads, 100% 3D props, compact cities, real-world city coords.
- `177d553` — Uniform roads, zero 2D sprites, tile-scaled ports, smooth borders.
- `aaa69ec` — Applied voice transcript requirements (city scaling, 3D-only enforcement).

### Phase 2 — Rivers, Terrain, Lakes, Borders & Stability
- `84b0ab2` — Smooth Chaikin river curves, ocean-matched water shader, seamless estuaries.
- `d2d6006` — Painterly 3D diorama overhaul: warm ochre roads, town clearings, farmland, foliage.
- `9010626` — Nano Banana 3 PBR textures, triplanar 3D alpine crags, slender roads, cartographic contours.
- `891233a` — Smooth ocean water: Gaussian bathymetry, C1 depth ramp, removed contour/grid lines.
- `72fd9d6` — Fixed bridges, rock anti-tiling, mesh-ground blending, packed 3D cities, removed peacetime garrison clutter.
- `00657f7` — Made high mountain ranges impassable non-province terrain; removed hex crag lumps.
- `99f9339` — Sharpened country border ribbons; cleared mountain rock/snow along road corridors.
- `14b31d7` — Carved Alpine lakes (`Geneva`, `Constance`, `Neuchâtel`, `Garda`, `Como`): smooth 3-pass shorelines, sloping basins, freshwater sapphire tint.
- `44a2685` — Fixed major bug where map/trees regenerated on time ticks; replaced sequential RNG with stateless spatial cell hashing.
- `cf25456` — Used `BASE_URL` for terrain/trim textures & UI CSS assets on GitHub Pages.

### Phase 3 — Historical States, Zero-Mana Gameplay & UI Overhaul
- `f0e822c` — **286 historical states**, **26 monuments**, zero-mana systems, automatic diplomacy delegation, IG leaders with ideologies, top-3 non-repeating government coalition selector.
- `dba4ef9` — **The Great UI Refinement:** unified icon system, 36 Nano Banana good medallions, WCAG contrast, visual grammar, bulk tariff fix.
- `8d5ad66` — **125+ painted Nano Banana UI assets**, bigger readable UI, good subsidies, political activists (bolster/suppress), party gating by electoral law, esoteric laws, 16 mountain passes, organic forest edges, 4-season cycle visible on TimeTelegraph, boxless map labels.
- `35dfd55` — Fixed 1667 Noble Sejm / Serene Doge realms rendering as communist council republics; fixed IG medallion & Bolster/Suppress icon framing.
- `b1add7f` — **Wave F (AAA Game Chrome):** carved walnut/brass chrome (`game-chrome.css`), zero dotted underlines, fixed Night `<select>` chevrons, split left sidebar internally into `[ Province ] | [ Country ]` (never two sidebars at once), removed "Grand City" spam for 5-tier settlements (`Khutor`/`Hamlet`/`Village`/`Market Town`/`Walled City`/`Imperial Capital`) + 12 panoramic banners, camera orbit spring-back, independent `254px` frosted translucent Outliner.
- `d50adf8` — **Full-Spectrum Gameplay, UI, Code & 3D Map UX Overhaul:**
  - Wired all previously placebo UI controls in Rust/WASM (`OP_SET_STATE_DECREE = 48`, `OP_SET_FREE_PORT = 49`, `OP_SET_INSTITUTION_LEVEL = 50`, `OP_SET_THEATER_META = 51`, `V9D1` save trailer) + 5 previously unwired laws (`laws[9,10,12,13,14]`).
  - Unified `warfare::country_army_troops` (fixed 8× discrepancy between Country view and War Room).
  - 9 regional cultural leader name pools (`leaders.rs`); era-gated pre-1789 activists/events; causal breakdowns (`enactmentBreakdown`, `peaceBreakdown`, `controlBreakdown`, `unrestDrivers`, `battleModifiers`, etc.).
  - Fixed `NestedTooltip` z-index (`85 > 65`), unified `Esc` priority stack, 0–60s alerts, 2-step confirm guards, state cession filtering, debounced military sliders, scrubbed debug jargon (`Tag Switch`/`RGO`/`APR`/`bp/yr`/`MAPI`).
  - Map fixes: Constantinople/Anatolia 50m relief feather, Alpine lake rim slope (`0.878 → 0.000`), Guadalquivir/Guadiana estuary spikes removed, A* road impassable threshold (`0.41`, `0` peak traversals, `78.9°` mean bridge angle), 2-pass forest shadow/canopy split (killed snow checkerboard halos), wrap-safe parcel SDF `(R=mask, G=cos2θ, B=sin2θ, A=seed)`, macro Country Name fade fix, `5×5` GPU pick fallback, live hover sync during camera pan.

### Phase 4 — Economy Rescale, Victoria 3 Visuals, Performance & Launcher
- `39c32f6` — **Victoria 3 `20×` Fiscal Rescale & Gold Reserve Soft Cap:** `FISCAL_SCALE: 0.025 → 0.50`, `CASH_PER_CONST_PT = 20.0`, scaled all fixed-`£` thresholds `20×`, GDP-proportional starting treasuries (1667 France: `£42.0k`, `+£7,021/wk` gross / `+£5,088/wk` net, Cap `£311.8k`, Credit Limit `£2.11M`), `20%` annual-GDP gold reserve soft cap (`-75%` surplus efficiency overflow). Also fixed `WarRoomPanel` refuse buttons, pre-1789 `EventModal` SVGs, and `.topbar-hint` padding.
- `67016b4` — **Forest Composition & Multi-Geology Mountains:** trees shrunk ~`38%` (`rScale 0.00088`, `hScale 0.00138`), domain-warped FBM clumping + multi-tree copse companions, open field interiors via `parcelData`, regional European forest-cover weighting, 4 regional mountain rock palettes (*Alpine Dolomite*, *Med Karst*, *Nordic Basalt*, *Carpathian Schist*) + folded strata + steep-cliff winter snow shedding.
- `c039fb2` — **Public Repo + Close-Up Props/Water + Cartographic Far Map + Warfare Upgrade:**
  - Switched GitHub repo to `PUBLIC`.
  - Victoria 3 multi-wave ocean (`BG_FS`) & turbulent rivers (`RIVER_FS`) with turquoise bays, caustics, foam, glints, rapids, pebble banks.
  - Bright limestone facades, verdigris copper-teal mansards/domes, taller red-and-white hooped lighthouses, twin piers, brick chimneys.
  - Far-zoom (`zoomRatio < 4.6`) antique parchment sea (bathymetry rings, `10°` graticule, 16-ray compass rhumb lines) + watercolor paper land + transparent government-law territory patterns packed into 1D `paletteData` alpha channel.
  - Warfare upgrade: Active Reserve Mobilization (`OP_SET_MOBILIZATION = 52`, `×1.65` troops over 6w at `+45%` upkeep, `V9W1` save trailer), sharpened `Hold`/`Advance`/`Raid` orders, progressive border-first province occupation (`state_occupied_by`, diagonal crimson-charcoal stripes).
- `d795228` — **Radical 5×–7× WebGL2 Performance Overhaul:**
  - **Root cause #1:** Exponential duplicate `requestAnimationFrame` loops (`requestRender()` inside `frame()` spawned parallel loops → ~20× redundant WebGL2 renders/frame). Fixed with `inFrame` + `pendingFollowup` guard.
  - **Root cause #2:** `68,000` forests × `78` verts × `2` passes (`10.6M` verts/frame). Replaced with `buildSplitFoliageMeshes()` (`6`-vert shadow skirt VAO skipped `< 4.5×`, `42`-vert canopy VAO), balanced cap `52,000`, `12×8` spatial chunk frustum culling + contiguous span merging, early-out in `FOREST_VS` before terrain/palette fetch, fixed `uMapStyle` precision (`highp int`).
  - **Root cause #3:** `THICK_BORDER_VS` (`933k` border verts) now does front-hemisphere + screen-space frustum early-out before `displacePt()`.
  - **Root cause #4:** `LOCATIONS_FS` moved 7 mountain rock noises + 4 palettes inside `if (rockSampleW > 0.01)`; fast 1-tap PBR `< 5.5×`, 2-tap `< 10×`, 3-cell Voronoi strictly on rock/snow/moor `>= 10×`; self-shadow `6 → 4` taps.
  - **Root cause #5:** Ocean `BG_FS` 9→5 tap Gaussian shelf, 10→2 `vNoise3` calls; `RIVER_FS` 12→4 noise evals & coastal warp gated.
  - **Root cause #6:** Shadow map `2048×2048 → 1024×1024` with 2-tap diagonal hardware `2×2` PCF; `preserveDrawingBuffer: false` (readPixels only uses `pickFbo`); DPR cap `1.5 → 1.25`.
- `f4c0bdf` — **Tauri v2 Desktop Launcher Scaffold:** `src-tauri/`, `package.json` scripts (`build:desktop`, `tauri`, `tauri:dev`, `tauri:build`), `.github/workflows/release-desktop.yml`. Verified `cargo check --manifest-path src-tauri/Cargo.toml` passes cleanly (`0` errors).
- `6c51015` — **Meridian 1667 Rebrand & Icons:** Painted oiled-walnut/brass-armillary/compass-star icon stripped to anti-aliased transparent `1024×1024` PNG → regenerated all Tauri `.icns`/`.ico`/`.png`/Appx icons + `public/favicon.png`, `public/icon-192.png`, `public/assets/ui/meridian-emblem.png` (wired into `index.html`, `App.tsx`, `LobbyScreen.tsx`).

### Phase 5 — Victoria 3 Parity, Colab Offload, Deep Optimization & Visual Polish (`2026-12-29` – `2026-12-30`)
- `5b4c6fe` — Fixed border/shadow `reliefAmp` offset, dark espresso ink tooltip contrast in Night/Dark skins, 2-pass smoothed province mesh, continuous `fwidth` country lines, close-up relief & auto-DPR scaling.
- `08f4d87` — Covered mountains seamlessly with political map wash & gov-law lines at far zoom.
- `885d978` — *(current `origin/main`)* Added 1667 copperplate ocean folklore engravings, removed hollow compass rings, polished Victoria 3 close-up water/farmland/town plazas.
- `2e2e1f4` — **Real Copernicus GLO-90 + Hero GLB LODs + WebP UI + Lazy Panels + `wasm-opt -O4`:**
  - Real Copernicus GLO-90 `public/maps/europe-terrain.bin` (`4.0M`, lake shore-rim tapers, road pass carving).
  - Upgraded terrain/road/trim textures to `1024×1024`, added 8× `Depth-Anything-V2` NRAO WebP maps + `public/textures/env/europe.hdr` (`1.4M`) prefiltered IBL cubemap + half-res SSAO.
  - Added 9 hero Blender 4.2.5 `.glb` kits + 18 indexed `uint16` hard-surface `LOD1/LOD2` meshes (`scripts/build_glb_lods.py`; `8,820t → 2,226t → 1,358t`).
  - Replaced `64 MB` startup CPU terrain bake with `4×4×8` placeholder + batched `Promise.all()` `TEXTURE_2D_ARRAY` upload (`2` mipgens total).
  - Converted all `141` `public/assets/ui/` images to WebP (`-77.0%`: `3,689 KB → 849 KB`; `1.1M` on disk).
  - Lazy-loaded 8 drawers/panels in `App.tsx`; raised Bavarian winter snowline thresholds; added `scripts/colab/01..09_*.ipynb`.
- `d5b5ad2` — **Logistics Deadband + Era-Masked Econ + Offline SDF/Parcel PNGs:**
  - `logistics.rs`: `O(theaters + states)` blockade scan reusing `war_pair` diagonal bit `2`; relative edge-cost deadband `max(0.02, 2% * old_w)`.
  - `economy.rs`: skipped `v3_price()` on era-masked goods in national clearing & local blending.
  - Added `scripts/bake-parcel-sdf.ts` (pure `node:zlib`) → `public/maps/europe-world-sdf.png` (`275K`) & `europe-parcel-map.png` (`44K`), skipping `~86 ms` synchronous CPU EDT/Voronoi on map boot (runtime fallback kept).
- `e0a5643` — **Deep `sim-core` + WebGL2 + Asset Optimization Pass (Headless `google-colab` MCP):**
  - `politics.rs`: `compute_legitimacy_total_fast()` reusing cached `sc.law_fx`, `laws_slice`, `sc.ig_leader_pidg` (`1,760` linear `state.leaders` scans/wk eliminated → `pol` **`-79.9%`**, `956.4 → 192.2 us` on World-220c).
  - `budget.rs`: accumulated `decree_expense` in the `O(ns)` state loop instead of `O(nc × ns)` (`bud` **`-72.3%`**, `196.2 → 54.4 us` on World-220c).
  - `logistics.rs`: cached per-state `[road, rail, canal, port]` (`state_infra_fx`), exact Ramalingam–Reps `spt_parent` subtree invalidation, FNV-1a `rail_sig` skip, `prev_d_cap → prev_prox` `.exp()` cache, and 4-cohort deterministic staggering (`nc > 40`) for pure `decrease_only` road/port construction (`log` **`-44.5%`**, `1,958.2 → 1,086.3 us` on World-220c).
  - `economy.rs`: short-circuited Pass 5 local price blending when `access >= 0.9999`.
  - Rebuilt `public/wasm/sim_core.wasm` via headless `google-colab` MCP (`VARIANT_CPU`/`SHAPE_STANDARD`) with `CARGO_PROFILE_RELEASE_LTO=fat`, `opt-level=3`, `codegen-units=1`, `panic=abort`, and Binaryen `wasm-opt -O4 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --strip-debug --vacuum` (`779,492 B → 719,336 B`, `gz 267,190 B`, `57` exports).
  - Converted 10 active `1024×1024` `public/textures/*.jpg` to WebP (`cwebp -q 82`: `4.23 MB → 2.03 MB`, `-52%`) and deleted unused `terrain_farmland.jpg` (`public/textures/`: `7.2M → 4.9M`).
  - Replaced per-frame `forestChunks` `visSpans` allocations with reusable `forestVisSpans`; gated tilt-shift DoF in `POST_FX_FS` strictly to tilted views (`dofAmt = dofMask * tiltT * closeZoomT * fxEnable`).
  - Lazy-loaded 6 more UI modals/inspectors (`StateInspector`, `EntityInspectorModal`, `EventModal`, `GoodsModal`, `GameMenuModal`, `MinisterDelegationModal`) behind `<Suspense fallback={null}>` (`index-*.js`: `1.42 MB → 1.29 MB`, `382 kB` gz; `dist/`: `26M → 23M`).
- `42a5b12` — **Close-Up Visual Artifact Fixes (`webglGlobe.ts`):**
  - Replaced hard `bio > 0.56` meadow→woodland PBR ternary snap with smooth height-lerp cross-blend across `smoothstep(0.36, 0.72, bio)` (eliminated sharp diagonal seam in `03_closeup_flat.png` & `02_mid_zoom.png`).
  - Added elevation-aware snow/granite base blending and snow-cap dusting on both `uCityMeshKind == 8` (crags) and `6` (boulders) (`rockElevSnow = smoothstep(0.24, 0.40, vTerrainMeta.x)`).
  - Added `alpineRiverFade` in `RIVER_FS` (zero extra texture fetches) so rivers crossing high snowy ridges dissolve cleanly.
  - Warped/feathered farmland `eCell` estate edges, tightened Political `regionalToStreet` fade to `smoothstep(3.0, 5.2, uZoomRatio)`, and faded `vHoverCountry` between `3.8x` and `6.2x`.
- `d1cce21` — Updated `PROJECT_HANDOFF.md` and `DATA_LOG.md` to `42a5b12`.
- `9794482` — **MacBook Air M3 Optimization Pass 1:** Eliminated GPU `readPixels` hover stalls (CPU `picker.pickLonLat()` on hover, exact GPU pick on clicks), species-bucketed `ForestChunk` (`spOff`/`spCnt` for `tree3d`), removed redundant `tree3d_shadow`, added `8×6` chunk culling on `CityBatch`, cached `2×`-oversampled outlined glyph sprites, replaced `backdrop-filter: blur` & SVG `<feTurbulence>` with crisp translucent fills/CSS gradients, capped `maxAniso` to `2`, set `MSAA` `2×` on Retina (`DPR >= 1.5`), gated `SSAO`/`bloom`.
- `6b9f221` — **MacBook Air M3 Optimization Pass 2:** Fixed forest crossfade mismatch (`cardTo3dFade` synced to `smoothstep(14.0, 16.5, uZoomRatio)`), added `8×6` spatial chunk culling to `roadVbo`, tiered `cities_3d` `minZoom` by `meshKind`, raised `LOCATIONS_FS` PBR & farmland gates, ALU-only `ROAD_FS` `hash21`, raised `SSAO` gate `5.8× → 9.0×`, raised shadow pan cooldown `48 → 90 ms`, fixed dead Retina adaptive DPR scaler (`baseDpr = Math.min(qDprCap, dpr)` + EMA tracker), removed per-label/lake/glyph `ctx.save()/ctx.restore()` churn, raised 2D city overlay `minZoom` `2.8× → 4.2×`.
- `2aab7a7` — **MacBook Air M3 Optimization Pass 3 + Low-Tier PC Mode:** Added `src/map/graphicsQuality.ts` (`high` / `balanced` / `low` presets, persisted via `sa_graphics_quality_v1`, wired into `GameMenuModal.tsx` Quick Settings); added `uForestDensity` uniform thinning (`50% @ 4.0× → 100% @ 7.5×`, capped per preset); added `8×6` spatial chunk culling to `riverVbo`; removed redundant mid-pass `gl.clear(gl.DEPTH_BUFFER_BIT)`; raised daylight Political `bloom` gate `4.2× → 6.0×`; direct swapchain render + `512px` terrain arrays (`~22 MB` vs `~89 MB` VRAM) in `Low-Tier PC`.
- *(uncommitted)* — **Deferred Map Loading & Hardware Auto-Detection Banner:**
  - `src/map/graphicsQuality.ts`: Added pure `classifyHardware(facts)` + memoized `detectHardwareProfile()` (single `1×1` WebGL2 probe immediately freed with `WEBGL_lose_context`) detecting missing WebGL2, software renderers, low GL limits (`MAX_TEXTURE_SIZE < 4096`, `MAX_RENDERBUFFER_SIZE < 4096`, `< 16` texture units, `< 256` vertex uniforms), legacy/entry-level iGPUs (keeps Apple M1–M4 & Safari `"Apple GPU"` on `high`), low `deviceMemory` (`<= 2 GB` or `<= 4 GB` + `<= 4` cores), and `<= 2` CPU cores; modest laptop GPUs recommend `balanced` quietly.
  - `src/store/gameStore.ts`, `src/App.tsx`, `src/map/index.ts`: Added `mapLoadRequested`, `mapReady`, `hardwareProfile`, `requestMapLoad()`, `setMapReady()`, and exposed `setGraphicsQuality`/`getGraphicsQuality` on `GlobeController`. `GlobeController` no longer mounts on boot — it initializes only after clicking `BEGIN CAMPAIGN →`, `Load Saved Campaign`, or `Pick on 3D Globe`, replaying all store state cleanly on mount/ready. `LoadingOverlay` shows `"Building 3D European Atlas & Terrain…"` while `mapLoadRequested && !mapReady`.
  - `src/ui/LobbyScreen.tsx`, `src/styles/folios-modals.css`: Added themed `.lobby-hw-banner` (`is-warn` amber warning with **Turn on Low-Tier PC** / **Keep Current**, or `is-applied` green confirmation with **Use Balanced** / **Got It**); deepened `.lobby-backdrop`.
  - `src/tests/graphicsQuality.test.ts`: Added 5 unit tests for `classifyHardware`.

### Phase 6 — Diegetic HUD, 100 Events, Dynamic Flags, 2048 Terrain & Multi-Stage Crises (`2026-12-31`)
- `65092e4` – `79e9cb9` — Packed WebP sprite atlases (`-117` duplicate icons), Cloud Run `server.mjs` (`v0.1.1`), GitHub `README.md` redesign (`5007dba`).
- `6052553` — Diegetic HUD overhaul (top-bar Construction panel, ornate top-left flag, transparent Outliner, equal-size event plaques), 100 era-gated catalog events + 40+ bespoke paintings, dynamic regime-reactive historical flags, and 2048 terrain upgrade (`europe-terrain.bin` `4M → 16M`).
- `f4313a1` — Pass C folio symmetry, plain-English UX sweep, and initial 6 Stage II crisis chains (`120..=125`).
- `c613559` — *(prior `origin/main`)* **Stage II Branching Crisis Variants (`120..=137`) + Stage III Climaxes (`140..=145`) + `V9S1` Queue + Bug/UI Fixes:**
  - `crates/sim-core/src/{state,events,politics,engine,wasm_api}.rs`: 3-slot `pending_chains` queue persisted via backwards-compatible `V9S1` trailer after `V9W1`; 18 Stage II variants (6 families × 3 branches) + 6 Stage III climaxes; monthly `tick_crisis_chain_tension()` (`tension >= 75` accelerates countdown `-1 wk/mo`); `"brewingCrises"` in `sim_get_journal_json`.
  - Fixed real gameplay starvation bug in `politics.rs::tick_enactments_month`: due Stage II/III crisis chains previously sat inside `if !en.active`, so they froze indefinitely whenever the player was enacting a law. Moved dispatch ahead of the loop (fires whenever no event modal is open) and covered it in `multi_stage_crisis_queue_branches_and_escalates`.
  - `src/{types/sim.ts,data/eventArt.ts,tests/eventArt.test.ts,App.tsx}` + `src/ui/{AlertBar,JournalPanel,Outliner,EventModal}.tsx` + `src/styles/{folios-modals,game-chrome}.css`: Per-variant oil paintings, `Chain II` / `Chain III · Climax` badges, `Brewing Crisis` pennant, `JournalPanel` cards with tension meters & remedy links, `Outliner` section, `Goals` rail badge count.
  - `EventModal` polish verified in headless Brave (`03_live_event_fixed.png`): numeric-sign chip arrows (`↓ Provincial Unrest -1%` green, `↓ Treasury -£1,000` amber, `↑ Provincial Unrest +1%` red), `£1,000` comma grouping, equal-height plaques (`158px × 3`) with centered content (`gapPx: 9`, zero middle blank hole), and tighter vignette/padding (`148px` img) so all 3 plaques + every chip fit above the fold at `1440×900`.

### Phase 7 — Deep Economy, AI v2, Colonization, Command Economy, Standardized Icons & Gameplay Loop v1 (`2026-12-31`)
- **Lossless `ETZ1`/`WTZ1` Terrain Compression:** `public/maps/` cut `24M → 12M` (`europe-terrain.bin` `5.3M`, `world-terrain.bin` `692K`) via native `DecompressionStream('deflate')` (`scripts/compress-terrain.ts`, `parseTerrainPackAsync()`).
- **54-Good Multi-Tier Economy + Colonial Scarcity + Synthetics (`GOOD_COUNT = 54`):** Era 3–6 goods (`36..43`), multi-tier intermediates (`44..51`), plus colonial `exotic_wood (52)` & `whale_oil (53)` and synthetic alternatives unlocked via tech.
- **104 Curved Water Labels:** `64` seas/straits + `40` lakes (`src/map/waterLabels.ts`, `0` land hits).
- **Law & IG Coherence Rework:** Fixed `IG 2 ↔ 4` swap, added `LAW_ECONOMIC[7]` (`Agrarian Ban on Industry`), `law_building_output_mult()`, `law_research_speed_mult()`, `law_banking_credit_and_apr()`, `esoteric_ig_law_stance()`, and `State Guard` repeal protest (`164`).
- **State Will & 3-Reading Law Passage (`V9V2`):** Veto vote/referendum, 3-reading enactment, per-IG negotiation (`OP_RESOLVE_LAW_VOTE = 53`, `OP_NEGOTIATE_LAW_IG = 54`).
- **Doctrine-Driven AI Overhaul v2 (`V9I1`):** Zero-alloc, staggered 3-tier LOD utility AI across all 7 domains, 20-byte `AiMemory`, 8 emergent archetypes, 18 `AI_ACT_*` log codes (`src/data/aiLog.ts`), and Cabinet Doctrine readout in `MinisterDelegationModal`.
- **Universal Systemic Colonization (`V9K1`):** `crates/sim-core/src/colonization.rs`, 10 charter frontiers, 4 tiers, 3 policies, blockade/overextension mechanics, `OP_COLONY_FOUND = 55..OP_COLONY_DISPUTE = 58`, `ColoniesPanel.tsx` (`F10`), and zero country-ID hardcoding.
- **4-Group Build Menu, Complexity Costs & Command Economy / FX Trade Bridge (`V9X1`):** `Infrastructure` (`13`), `Agriculture` (`2`), `Raw Resources` (`4`), `Refined Resources` (`8`), `T1..T5` physical material bills (`BUILDING_CONSTRUCTION_MATERIALS`), Command Economy (`laws[2] == 4`) with FX Reserve (`₠`) trade bridge, bilateral barter, and Autarky / Juche mode (`laws[2] == 4 && laws[3] == 0`).
- **Icon Standardization Pass:** Regenerated `good_whale_oil` & `good_exotic_wood`, ran Colab T4 (`rembg` `isnet-general-use`) cutout + canonical brass-bevel compositing across all 18 new goods (`108..125`), reducing `public/assets/ui/atlas-cards.webp` **`449 KB → 368 KB` (`-81 KB`, `0` outliers across `54` goods)**. Colab runtime deleted cleanly.
- **Addictive Gameplay Loop v1 (`Victoria 3 × CK3 × Anno 1800`):** Zero Rust hot-loop edits. Added procedural Web Audio stingers (`src/audio/sfx.ts`), pure `GameplayLoopTracker` (`src/store/gameLoopTracker.ts` — builds, laws, tech, shortage relief, brewing crisis/comeback momentum, rival overtakes, January Year-in-Review), 24-slot zero-alloc `vfxRing` on `overlayCanvas` (`src/map/renderer.ts`, zero idle cost), `ChronicleToastStack.tsx` (max 2 live, hover-pause timer), grouped `opportunities` pennant in `AlertBar.tsx` (surpluses skipped in Autarky + `Reform Window Open` on `legitimacy >= 52`), **Campaign Milestones & Comebacks** history in `JournalPanel.tsx`, and `src/tests/gameplayLoop.test.ts` (4 tests).
- **Live Browser Smoke Check & CSS Fixes:** Verified `http://localhost:4173/sovereign-atlas/` (`0` console/WebGL/network errors, `atlas-cards.webp` sprites clean across Build/Trade/Market, Opportunities pennant `2`, 4-group Build Menu, live Milestone toasts & Journal history, event auto-pause). Fixed `.market-card-overflow` missing `flex-shrink: 0` (National Market table no longer overflows Trade Routes at `1440×900`) and widened `.chronicle-toast-stack` (`440px → 500px`, title `14.5px → 13.5px`) to stop truncating `"Overtook Holland in Prestige"`.

---

## 4. Measured Performance & Footprint

### Settled MacBook Air M3 Benchmark (`c613559`, `bench_deep.mjs`, `1440×900 @ DPR=2`)
> **Important:** Do **not** trust `window.__SA_PERF__.avgFrameMs` alone — it measures synchronous JS submission (`~1–2 ms`) and hides async Metal GPU stalls. Always measure real `rAF` deltas with `drawCalls > 0`.

| Scenario | Preset | `dpr` | Trees / Draws | Real `rAF` FPS (`avg / p50 / p95 / max`) |
|---|---|---:|---:|---|
| `overview_pan_full_hud` | **High** (`c613559`) | `1.0` | `52,000` / `71` | **`60.0 FPS`** (`16.67 / 16.66 / 16.67 / 16.67 ms`) |
| `mid_france_alps_pan` | **High** (`c613559`) | `1.25` | `6,932` / `105` | **`60.0 FPS`** (`16.67 / 16.67 / 16.67 / 16.67 ms`) |
| `closeup_land_flat_pan` | **High** (`c613559`) | `1.25` | `756` / `62` | **`60.0 FPS`** (`16.67 / 16.67 / 16.67 / 16.67 ms`) |
| `closeup_land_tilted_pan` | **High** (`c613559`) | `1.25` | `756` / `61` | **`60.0 FPS`** (`16.67 / 16.67 / 16.67 / 16.67 ms`) |
| `speed5_land_pan` | **High** (`c613559`) | `1.25` | `756` / `59` | **`60.0 FPS`** (`16.67 / 16.67 / 16.67 / 16.67 ms`) |
| `overview_pan_full_hud` | **Balanced** (`c613559`) | `1.0` | `52,000` / `26` | **`59.4 FPS`** (`16.84 / 16.66 / 16.67 / 33.33 ms`) |
| `mid/close/tilted/speed5` | **Balanced** (`c613559`) | `1.0` | `6.6k / 756` | **`60.0 FPS`** (`16.67 ms` across all 4) |

- Note: `verify_stage2.mjs` cold-sampled `1s` post-load hit `52.2 FPS` (`19.15 ms`) after `ETZ1`/`WTZ1` compression (`errors: []`).

- **Deferred Map Load Check (`verify_deferred_map.mjs`, simulated 2-core weak PC):**
  - Before Play: `canvasCount: 1`, `hasPerf: false`, **`0`** terrain/mesh/road/river fetches, amber weak-PC banner visible (`lobby-hw-banner is-warn`).
  - Clicking **Turn on Low-Tier PC**: saved `sa_graphics_quality_v1='low'`, switched banner to `is-applied`.
  - After **BEGIN CAMPAIGN →**: `canvasCount: 2`, `5` map pack requests, `quality: 'low'`, `terrainMatSize: 512`, `dpr: 0.85`, `drawCalls: 16`, `0` console errors.

### `sim-core` Benchmarks (Release)
| Benchmark | Before `e0a5643` (`d5b5ad2`) | After `e0a5643` | Change |
|---|---:|---:|---:|
| **World-220c total** (`104w, 1540s, 220c`) | `4.3139 ms/wk` | **`2.5501 ms/wk`** | **`-40.9%` (1.69×)** |
| World-220c `log` | `1,958.2 us` | **`1,086.3 us`** | **`-44.5%` (1.80×)** |
| World-220c `pol` | `956.4 us` | **`192.2 us`** | **`-79.9%` (4.98×)** |
| World-220c `bud` | `196.2 us` | **`54.4 us`** | **`-72.3%` (3.61×)** |
| World-220c `econ` | `879.0 us` | `885.9 us` | flat |
| **Europe 270y** (`1667→1936, 14,040w`) | `4,898.3 ms` (`0.3489 ms/wk`) | **`4,324.7 ms` (`0.3080 ms/wk`)** | **`-11.7%`** (`ratio=0.63x`) |
| **Europe-scale total** (`520w, 291s, 28c`) | `0.3355 ms/wk` | **`0.3224 ms/wk`** | **`-3.9%`** |

### Phase 8 — Calm HUD, 68 Goods, Split Tariffs, Asia Expansion & Road/Rail Separation (`2027-01-01` – `2027-01-02`)
- `460622e` — **Wave 1 (`feat/next-wave`):** Comeback Momentum buff (`V9B1` trailer), `warfare.rs` pop-index fix, ephemeral Battle Skirmish Log / `Recent Skirmishes` UI.
- `a7b5163` — **Calm HUD, 68 Goods & Split Tariffs (`53 files, +5255 / -886`):** Calm HUD overhaul (laconic construction queue, instant downsize), `OP_CANCEL_CONSTRUCTION = 62`, `GOOD_COUNT = 68` (expanded agricultural goods), split import/export tariffs (`V9T1` trailer), ornate plaques.
- `3d911c5` — *(current `origin/main`)* **Semantic Color System & Trade Labels (`10 files, +607 / -89`):** `src/ui/semanticTone.ts`, rotated trade-route labels along lines, TopBar treasury delta badge, dropdown auto-close.
- `beed2cd` — *(current `HEAD` on `origin/feat/next-wave`, `80 files, +6787 / -1130`)* **Eurasia 93-Polity Expansion (`V9G1`), Independent Road/Rail Networks, Road Rework & UI/Fiscal Polish:**
  - **Asia Expansion Completed & Integrated:** `BitSet256` uncapping (`0..256` countries, `0..2048` states, `V9U1` trailer), **65 new Asian polities** (**93 total**, **285 Asian states** / **571 total**, **46 monuments**), `max_routes` 28→128, `PALETTE_WIDTH` 512→2048, `src/data/asiaPolities.ts`, `src/map/eurasiaMerge.ts` (`asiaStateOffset` on `mergeCorridors`), `scripts/build-asia.ts`, and `public/maps/asia-{globe-mesh.bin (798K), graph.json (156K), locations.json (59K), roads.json (43K, v2, 337 corridors), terrain.bin (1.0M)}`.
  - **Climate-Driven Regional Endowments (`V9G1` trailer, zero country-ID hardcoding):** `state_climate: Vec<u8>` (`0=temperate`, `1=arid/med`, `2=subtropical/monsoon`, `3=tropical/equatorial`, `4=boreal`) read from `SINI` v2 byte `+7` and serialized in `V9G1` after `V9U1`; `seed_regional_good_endowments` keeps Europe (`0`) unchanged while unlocking native Asian **tea, spices, sugarcane, rubber, exotic wood, opium, cotton, coffee**, boreal furs, and Mediterranean olives/fruits.
  - **Dual-Pack Elevation Probe Fix:** `renderer.ts` `cityRenderer.setElevationProbe` now checks both `europeTerrain` and `asiaTerrain` (previously Europe-only).
  - **Independent Road vs Railway Separation:** Added `TransportLayerKind` (`'road' | 'rail'`), `isRailTier`/`isRoadTier`, `RAIL_PARALLEL_OFFSET_MULT = 1.95` in `src/map/roadConfig.ts`; separated `'D:'` road and `'R:'` rail dedup namespaces & added 1-pass smoothed parallel lateral offset in `src/map/roadMeshBuilder.ts` (rail never replaces roads, excluded from road T-junction plazas & wagons/mileposts/poplars); clarified `RoadDepot` (wheeled) vs `RailDepot` (locomotives/rail freight) in `src/data/buildings.ts`; confirmed additive `eff_road` + `eff_rail` stacking in `crates/sim-core/src/logistics.rs` (`railway_complements_roads_without_replacing_them`).
  - **Complete Road Rework:** `roadConfig.ts`, `roadMeshBuilder.ts`, `roadProps3d.ts`, `roadQuality.test.ts`, rebaked `europe-{roads.json, world-sdf.png, parcel-map.png}`; `asia-roads.json` rebuilt via Kruskal MST + 15 historic trunks + up to 42 regional loops (337 corridors, road tiers `1`/`2` only, zero `tier === 3`).
  - **UI/UX, Historical Law & Fiscal/FX Polish:** `budget.rs` shared constants, `trade.rs` bilateral barter FX fix, `fmtSignedMoney`, `NestedTooltip` / Gold Reserve Cap fixes, 15+ UI files cleaned up, `balanced_tariffs` Cobden–Chevalier → Zollverein, sub-10px readable font bumps, `src/tests/uiPolishAudit.test.ts` (6 tests), and 2 new tests in `src/tests/roadQuality.test.ts`.

### On-Disk Footprint (Measured `2027-01-02`, `beed2cd`)
- `public/maps`: **`14M`** (budget raised to `18 MB` for Asia — `europe-terrain.bin` **`5.3M` `ETZ1`**, `europe-globe-mesh.bin` `3.6M`, `asia-terrain.bin` `1.0M`, `asia-globe-mesh.bin` `798K`, `world-terrain.bin` **`692K` `WTZ1`**, `europe-world-sdf.png` `1.1M`, `asia-graph.json` `156K`, `europe-graph.json` `157K`, `europe-parcel-map.png` `152K`, `europe-roads.json` `84K`, `asia-locations.json` `59K`, `asia-roads.json` `43K`)
- `public/textures`: **`4.9M`** (10× WebP + 8× NRAO WebP + `1.4M` `europe.hdr`)
- `public/assets/ui`: **`2.7M`** (packed atlases incl. standardized `atlas-cards.webp` `368K`, emblem, frames, 46 bespoke event paintings)
- `public/assets/models`: **`1.0M`** (9 hero `.glb` + 18 `LOD1/LOD2` `.glb`)
- `public/wasm`: **`1.0M`** (`1,042,239` B `sim_core.wasm`, fat-LTO + `wasm-opt -O4`, incl. `V9T1`, `V9U1`, `V9G1`)
- `dist/`: **`27M`** (`index-7fzFNcFf.js` `1,302.22 kB` / `370.04 kB` gz, `map-GXIjX35M.js` `223.60 kB` / `77.70 kB` gz, `index-DlG4b_wp.css` `339.52 kB` / `61.86 kB` gz, `worker-CT1YNXAm.js` `191.10 kB`)

- Note: `gl.finish()` is a no-op under ANGLE/Metal; for per-pass GPU timings use `EXT_disjoint_timer_query_webgl2` or A/B skip tests measuring real `rAF` deltas.
- `SAMPLE_ALPHA_TO_COVERAGE` requires `antialias: true` in WebGL2 (keep it on when `qMeta.msaa === true`).
- Terrain array VRAM: `~89 MB` (`1024×1024×8×2` RGBA8 + mips) in `High`/`Balanced`, `~22 MB` (`512×512×8×2`) in `Low-Tier PC`.
- Hardware detection caveat: Safari & Firefox mask `UNMASKED_RENDERER_WEBGL` and omit `navigator.deviceMemory`, so older Macs / low-RAM laptops on those browsers won't trigger GPU-name or RAM rules (missing WebGL2, software renderers, low GL limits, and `<= 2` cores still trigger).

---

## 5. Key Technical Invariants & Gotchas

1. **Unified terrain `reliefAmp`:** EVERY vertex shader (`WORLD_LAND_VS`, `LOCATIONS_VS`, `RIVER_VS`, `ROAD_VS`, `CITY_VS`, `CITY_SHADOW_VS`, `FOREST_VS`, `LINES_VS`, `THICK_BORDER_VS`) MUST use `0.0036 + tiltT * 0.0040`. (Previously `CITY_SHADOW_VS` and `THICK_BORDER_VS` had `0.0055 + tiltT * 0.0060`, causing borders & shadows to drift sideways relative to terrain under tilt — fixed in uncommitted diff §7.)
2. **Single `rAF` loop:** `GlobeRenderer` guards `requestRender()` with `this.inFrame` + `this.pendingFollowup`. Never re-enter `requestAnimationFrame(this.frame)` inside `frame()`.
3. **1D Palette Alpha Packing (`paletteData[i * 4 + 3]`):**
   - Bit `7` (`128`) = hovered country
   - Bit `6` (`64`) = war-occupied state
   - Bits `0..5` (`0..63`) = `govLaw + 1` (`1..9` cartographic territory patterns in `LOCATIONS_FS`)
   - Decoded via `flat out int vStateMeta` (zero interpolation bleed, zero extra texture bindings).
4. **Fiscal Constants (`crates/sim-core/src/economy.rs`):** `FISCAL_SCALE = 0.50`, `CASH_PER_CONST_PT = 20.0`.
5. **Backwards-Compatible Save Trailer Stack:** `EXT1` → `V5T1` → `V8T1` → `V9E1` → `V9P1` → `V9M1` → `V9C1` → `V9A1` → `V9D1` → `V9W1` → `V9S1` → `V9V1` → `V9V2` → `V9I1` → `V9K1` → `V9X1` → `V9B1` (Comeback Momentum) → `V9T1` (split import/export tariffs) → `V9U1` (`BitSet256` uncapped countries/states) → **`V9G1`** (`state_climate` zones `0..=4`, `SINI` v2 byte `+7`). Next free command opcode: **`63+`** (`OP_CANCEL_CONSTRUCTION = 62`).
6. **Subpath Asset Rule:** Every runtime URL in `src/` must use `${import.meta.env.BASE_URL}...` (and `%BASE_URL%` in `index.html`). Tested by `src/tests/deploySubpath.test.ts`.
7. **Rust Stress Test Flag:** Run Cargo tests with `-- --test-threads=1` so `worldwide_220_country_stress_benchmark` (`<= 0.15 ms/wk`) does not flake under CPU contention.
8. **No `SharedArrayBuffer` / `Atomics` / service workers:** Tauri v2's `tauri://localhost` protocol works out of the box with zero COOP/COEP hacks.
9. **Border Alignment:** Keep runtime `smoothBorderSegmentChains` passes minimal (`1`), and bake curve smoothing inside `scripts/build-map.ts` (`smoothOrganicCartographicArcs`) so province fills, pick buffer, and border lines all match 1:1.
10. **Hover Tooltip Contrast:** `.map-hover-tooltip` / `.map-hover-lobby` uses hardcoded light `#f6efe0` parchment, so text MUST use explicit dark espresso ink (`#1f140d` / `#4a3423` / `#7c4610`) rather than `--ink` (which flips cream in Night mode).

---

## 6. Build, Test & Verification Commands

```bash
# Dev server
npm run dev -- --port 5173 --strictPort

# Typecheck + Vitest (21 files, 127 tests) + GitHub Pages build
npx tsc --noEmit && npm test && VITE_BASE=/sovereign-atlas/ npx vite build

# Rust/WASM sim tests & subsystem profiler (disable sccache inside sandbox)
DEVELOPER_DIR=/Library/Developer/CommandLineTools cargo --config 'build.rustc-wrapper=""' test --manifest-path crates/sim-core/Cargo.toml --release --lib logistics::tests
DEVELOPER_DIR=/Library/Developer/CommandLineTools cargo --config 'build.rustc-wrapper=""' test --manifest-path crates/sim-core/Cargo.toml --release --lib deterministic_runs_are_bit_identical
DEVELOPER_DIR=/Library/Developer/CommandLineTools cargo --config 'build.rustc-wrapper=""' test --manifest-path crates/sim-core/Cargo.toml --release --lib perf_profile_subsystems_europe_and_world -- --ignored --nocapture

# Offline SDF + ParcelMap rebake (updates public/maps/europe-{world-sdf,parcel-map}.png)
npx tsx scripts/bake-parcel-sdf.ts

# WASM rebuild (prefer headless google-colab MCP with CARGO_PROFILE_RELEASE_LTO=fat + panic=abort + wasm-opt -O4)
npm run build:wasm

# Map regeneration (~10-20s, budget <= 12 MB total in public/maps/)
npm run build:map

# Desktop Tauri v2 check / dev / release bundle
RUSTC_WRAPPER= DEVELOPER_DIR=/Library/Developer/CommandLineTools cargo check --manifest-path src-tauri/Cargo.toml
npm run tauri:dev
npm run tauri:build

# Trigger public 3-OS GitHub Release (macOS arm64+x64 .dmg, Win .exe/.msi, Linux .AppImage/.deb)
git tag v0.1.0 && git push origin v0.1.0
```

- **Headless Visual / WebGL2 Check (no Playwright in `node_modules`):** Use Node 26 built-in `WebSocket` CDP against `/Applications/Brave Browser Nightly.app/Contents/MacOS/Brave Browser Nightly` (`--headless=new --use-gl=angle --use-angle=metal --enable-webgl --ignore-gpu-blocklist --remote-debugging-port=...`). Always confirm `window.__SA_PERF__.drawCalls > 0` before trusting FPS!

---

## 7. Git & Active Branch State

- **Remote `main`:** Pushed to `origin/main` at **`3d911c5`** (includes `a7b5163` calm HUD/68 goods/split tariffs and `3d911c5` semantic color system/trade labels). Pushing to `origin/main` triggers `.github/workflows/deploy.yml` (`/sovereign-atlas/`).
- **Active working branch:** **`feat/next-wave`** (base `beed2cd`, new wave committed locally — NOT yet pushed or merged into `main`).
- **What landed in this wave (QA v8 verified, `0` console/JS/WebGL/HTTP/warning/`NaN` errors, `glbLoadedCount=11`):**
  - **Asia 10m coastlines, monuments & SDF/parcel maps:** `scripts/build-asia.ts` upgraded to simplified `countries-10m.json` (`stateCount=285`), fixed Russia antimeridian drop bug, removed synthetic Caspian ellipse, carved lakes out of vector & terrain, added `Hong Kong`/`Macao`/`Siachen`/`Baikonur`/Sinai/North Caucasus, wet Asia hubs `37 → 0`, wet city seeds `27 → 0`; `scripts/bake-asia-parcel-sdf.ts` baked `asia-{world-sdf,parcel-map}.png`; Colab Blender 4.2.5 built `pagoda.glb` + `temple_tower.glb` (+ LOD1/2, `meshKind=29/30`); Phnom Penh west-bank alignment (`realCityCoords.ts`, `cityRenderer.ts`), `Wadden Sea` overlap fixed (`waterLabels.ts`).
  - **WebGL2 fixes & Eurasia 3D forests (`webglGlobe.ts`, `renderer.ts`, `gameStore.ts`, `vite.config.ts`):** fixed `ROAD_FS` `highp`, `TEXTURE_2D_ARRAY` binds, `asiaTerrainTex` overwrite bug in `setPrebakedParcelSdf()`, `mergeEurasiaGraphs` load in `gameStore.ts`, `realmTitle.ts`/`flags.ts` titles, `< 900px` TopBar/Lobby scroll, `pickTerrainPack()` wiring `asiaTerrainData` into `buildRoadsideInstances`/`buildCityInstances`/`isDryTerrainLand` (zero Sea of Japan wet cottages), `18,538` grounded regional Asia forests (desert/Tibet/Karakum/Kyzylkum/Aral excluded, tropical frost gated), rounded `THICK_BORDER_VS/FS` corner endcaps, `forestMixedVbo` hybrid (`24×14` chunks + 1 draw/chunk + CPU `instanceCount` slicing), and `manualChunks` clearing the `1.3 MB` warning (`index` `326 kB`, max chunk `map-globe` `492 kB`).
  - **Sim balance wave + Colab fat-LTO WASM (`crates/sim-core/src/{ai,budget,catalog,economy}.rs`, `sim_core.wasm` `1,045,074` B):** 2-seed × 270y Colab re-sweep verified: debt `1.00e28 → 2.40e7` (`22–32` bankruptcies), post-1700 wars `0 → 177–185` (`184–190` plays), EU GDP/cap `18.4 → 42.5` (top 8 GDP all EU), tech EU `4.5/6` / Asia `3.0/5`, key goods unlocked (`hemp_flax 1.26`, `steel 1.09`, `refined_fuel 0.98`, `silk 0.99`, `grain 1.18`, `fish 1.22`, `potatoes 1.29`), treasury `p50` `£29.6M → £1.1M–£1.3M` (`-96%`), `U70sw` `-95%` on seed `1667`.
- **Verification snapshot:** `tsc --noEmit` `0` errors; Vitest **`21/21` (`127/127`)** *(note: `roads.test.ts` passed in `384ms` solo)*; `VITE_BASE=/sovereign-atlas/ npx vite build` **`1.35s` / `0` warnings**; `public/maps/` **`16M`** (`<= 18 MB`), `public/assets/models/` **`1.2M`**, `public/wasm/` **`1.0M`**, `dist/` **`33M`**; Colab release lib `74/74` + `emergence_and_perf` `10/10` (excl. shared-VM timing) + `varn_wave2` `1/1`. *(Local `varn` release check under background Brave/WindowServer load measured `0.295 ms/wk` vs `0.15` limit; `varn.rs` untouched.)*
- **Live QA v8 FPS (`1440×900 @ DPR=2`, Brave Nightly Metal):** Low-Tier PC fresh **`60.0`** overview / **`54.5`** `mid_10x`; Balanced **`60.0`** overview; High **`48.2`** overview / **`26.0`** `mid_10x` (`dc=133`, down from `277`) / **`52.9 / 52.8`** close-ups; `v8_mughal_mid` **`60 FPS`**.
- **Colab runtimes:** None active (`list_runtimes` = `{}`).
- **Background servers:** None running.

---

## 8. Open Items & Roadmap Backlog

### Open Follow-Ups (Post-QA v8)
1. **Merge `feat/next-wave` → `main` (`3d911c5`)** when Eva approves (triggers GitHub Pages deploy).
2. **`High / mid_10x` FPS trim (`26.0 → 40+`):** tune mid-zoom forest cap slightly lower (currently `32k` trees, `dc=133` after adding Asia forests).
3. **Minor Asia visuals:** `Lake Biwa` olive-beige fill → blue water, minor Suruga/Ise/Seto bay terrain slivers, faded `Delhi ↔ Gwalior` internal border junction.
4. **Balance tail:** `AS_pc` (`67–70`) vs `EU_pc` (`42–43`) compact-polity averaging, top empire `treas_max` (`£199M–£244M`), mild skew on `tools` (`0.39`), `engines` (`1.66`), `automobiles` (`1.69`).
5. **Earlier visual/feature items still open:** deeper road vs rail freight simulation, Command Economy / Autarky live pass, Stage II/III crisis UI end-to-end trigger, Multi-Province Peace Deal Builder.

### Mid/Late-Game Warfare, Diplomacy & Balance Backlog
- **Warfare overhaul:**
  - Multi-province peace deal builder (select multiple contested states, war score budget, reparations/open market/cessions).
  - Visible marching regiments along roads and frontlines on the 3D map.
  - Naval blockades & amphibious invasions.
- **Diplomacy & crisis congresses:** Diplomatic plays & great-power crisis congresses leveraging the Stage II/III crisis chain state.
- **270-year Colab balance sweep (`VARIANT_CPU`, `1667–1936`):** Tune crisis frequencies, inflation, late-game pacing, and the new real-world agricultural district caps (`grain +18.6%`, `fiber +31.8%`).

### Minor Polish & Tech Debt
- Optional taller `.lens-bld-groups-scroll` inside `BuildLensSidebar`.
- Investigate `balanced_mid_alps_pan` draw-call quirk (`175` vs `105`).
- Add exit-cleanup guard (`try/catch` / short delay) for temp Brave `userDataDir` scripts (`ENOTEMPTY`).

### Graphics, Assets & Platform Follow-Ups
- **Blender MCP** 3D model pass once Blender MCP is enabled.
- Real-browser `ASTC_4x4`/`BC7` `.ktx2` terrain texture pipeline (`scripts/colab/02_meridian_pbr_ktx2_textures.ipynb`, `scripts/encode-ktx2.sh`, `src/map/ktx2Loader.ts`).
- Minor map-gen geometry notes: Swiss Alpine lake curved shoreline artifact and Halkidiki bay facet.
- Desktop launcher follow-ups: verify next-tag 3-OS Tauri builds, WKWebView/WebKitGTK FPS, optional repo rename `sovereign-atlas` → `meridian-1667`, code-signing.

---

## 9. Working Preferences & Design Constraints

- **Savings Mode:** Active — work **solo (single agent)** unless Eva explicitly turns multi-agent swarm back on.
- **Compute Offload (`google-colab` MCP):** Live and authenticated (`SUBSCRIPTION_TIER_PRO_PLUS`, `https://colaboratory.googleapis.com/mcp`). Prefer headless MCP (`create_runtime` → HTTP `PUT`/`GET` with `X-Colab-Runtime-Proxy-Token` → `execute_code` → `delete_runtime`) over browser UI automation. Verified for `wasm-opt -O4` + fat-LTO WASM builds and multi-seed sweeps; judge absolute `ms/wk` locally on Apple Silicon (shared Colab VM clocks are noisier). Always delete runtimes and verify `list_runtimes` is `{}` when finished.
- **Direct Tools First:** When a simpler direct tool, API, CLI, or MCP server exists instead of driving a browser UI or fragile workaround, search for it first and ask Eva about connecting/using it.
- **Live Data Log:** Update [DATA_LOG.md](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/DATA_LOG.md) before a chat export or handoff (summary of the whole chat and current on-disk state), not after every answer.
- **Priority:** Actual live gameplay feel & rendered pixels > bloated test suites. Keep tests lean guardrails.
- **Outliner Behavior:** Stays open independently alongside the single left sidebar (`StateInspector` splits `[ Province ] | [ Country ]` internally; never spawn two sidebars at once).
- **Communication Style:** Concise, direct technical facts and trade-offs; zero unearned praise or filler; clickable `file://` links for referenced files; **no embedded images in chat replies** unless Eva asks; never switch models without consent.
- **Quality Bar:** Zero mana stockpiles, 100% 3D map geometry (no 2D building/prop sprites), `60 FPS` target, `0` console/WebGL/404 errors, `>= 4.5:1` text contrast across all 5 Era Skins × Day/Dusk/Night.

---

## 10. Starter Prompt for a New Chat

Copy-paste this into a fresh chat to resume with minimal context overhead:

```text
Read PROJECT_HANDOFF.md and DATA_LOG.md, then run `git status` and `git log -n 6 --oneline`.
We are working solo (Savings Mode) on Meridian 1667 on branch `feat/next-wave` at `beed2cd` (pushed to `origin/feat/next-wave`; `origin/main` is at `3d911c5`, not yet merged).
Key state: Eurasia 93 polities (28 EU + 65 Asia), 571 states (286 EU + 285 Asia), 46 monuments, `BitSet256` (`V9U1`), `state_climate` endowments (`SINI` v2 byte `+7` + `V9G1`), `GOOD_COUNT = 68`, independent road (`0,1,2,4`) vs rail (`3`) separation with `RAIL_PARALLEL_OFFSET_MULT = 1.95`, `asia-roads.json` v2 (`43K`, 337 corridors, tiers 1/2 only), dual-pack city elevation probe, semantic color system, calm HUD, split tariffs (`V9T1`), save trailer stack `EXT1→...→V9B1→V9T1→V9U1→V9G1`, next free opcode `63+` (`OP_CANCEL_CONSTRUCTION = 62`).
Verified at `beed2cd`: `npm run build:wasm` (`1.0M` / `1,042,239` B), `76/76` Rust unit (`varn` stress solo `0.03s` / `0.132 ms/wk`) + `11/11` `emergence_and_perf` + `1/1` `varn_wave2`, `tsc --noEmit` `0` errors, `21/21` Vitest (`127/127`), `vite build` `1.35s`, `public/maps/` `14M` (budget `18 MB`), `dist/` `27M`.
Google Colab MCP (`google-colab`, Pro+) is live — always delete runtimes when finished.
Start with: ask which Turbo Mode wave from PROJECT_HANDOFF.md Section 8 to launch first (and note any uncommitted updates to PROJECT_HANDOFF.md / DATA_LOG.md).
```
