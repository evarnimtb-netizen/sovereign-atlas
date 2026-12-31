# Meridian 1667 — Complete Project Handoff

> Formerly **Sovereign Atlas (1667–1936)**. Rebranded to **Meridian 1667** on 2026-12-29 (`6c51015`).
> Snapshot taken at **2026-12-31 19:56 CET** on `main` (HEAD `f4313a1` + uncommitted Stage II branching crisis variants `120..=137`, Stage III climaxes `140..=145`, `V9S1` 3-slot queue, law-debate crisis-starvation fix, and `EventModal` polish).

---

## 1. Quick Links & Status

- **Workspace:** `/Users/evarnimtb/Documents/Antigravity/Map Game`
- **Public GitHub Repo:** `https://github.com/evarnimtb-netizen/sovereign-atlas` *(made public so GitHub Actions deploys & desktop releases run free)*
- **Live GitHub Pages:** `https://evarnimtb-netizen.github.io/sovereign-atlas/`
  - Note: subpath stays `/sovereign-atlas/` until the GitHub repo itself is renamed (if renamed, update `VITE_BASE` in `.github/workflows/deploy.yml`).
- **Local Dev Server:** `npm run dev -- --port 5173 --strictPort` → `http://localhost:5173/`
- **Desktop Launcher:** Tauri v2 scaffolded in `src-tauri/` + 3-OS GitHub Actions release workflow (`.github/workflows/release-desktop.yml`, triggers on `v*` tags or manual `workflow_dispatch`). Tagged **`v0.1.0`** to publish desktop preview installers.
- **Eras / Start Dates:** `1667 · Mercantile Dawn` and `1836 · Age of Steam` (playthrough spans 1667–1936, 28 playable European polities).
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
│   └── tests/                   # 16 Vitest suites (100 tests total, incl. eventArt, flags, graphicsQuality & uiHygiene)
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
│   ├── assets/models/           # 9 hero Blender .glb kits + 18 LOD1/LOD2 files (1.0M total)
│   ├── assets/ui/               # Packed WebP atlases, 46 bespoke event paintings, flags, emblem (2.6M total)
│   ├── maps/                    # Prebuilt EGM3, WCM3, 2048 ETM1 (16M), WTM1, SDF/parcel PNGs, JSONs (24M total)
│   ├── textures/                # 10× 1024px WebP albedo/trim/road + 8× NRAO WebP + env/europe.hdr (4.9M total)
│   ├── wasm/sim_core.wasm       # Precompiled fat-LTO + wasm-opt -O4 WASM (856K)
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
- `f4313a1` — *(current `origin/main`)* Pass C folio symmetry, plain-English UX sweep, and initial 6 Stage II crisis chains (`120..=125`).
- *(uncommitted)* — **Stage II Branching Crisis Variants (`120..=137`) + Stage III Climaxes (`140..=145`) + `V9S1` Queue + Bug/UI Fixes:**
  - `crates/sim-core/src/{state,events,politics,engine,wasm_api}.rs`: 3-slot `pending_chains` queue persisted via backwards-compatible `V9S1` trailer after `V9W1`; 18 Stage II variants (6 families × 3 branches) + 6 Stage III climaxes; monthly `tick_crisis_chain_tension()` (`tension >= 75` accelerates countdown `-1 wk/mo`); `"brewingCrises"` in `sim_get_journal_json`.
  - Fixed real gameplay starvation bug in `politics.rs::tick_enactments_month`: due Stage II/III crisis chains previously sat inside `if !en.active`, so they froze indefinitely whenever the player was enacting a law. Moved dispatch ahead of the loop (fires whenever no event modal is open) and covered it in `multi_stage_crisis_queue_branches_and_escalates`.
  - `src/{types/sim.ts,data/eventArt.ts,tests/eventArt.test.ts,App.tsx}` + `src/ui/{AlertBar,JournalPanel,Outliner,EventModal}.tsx` + `src/styles/{folios-modals,game-chrome}.css`: Per-variant oil paintings, `Chain II` / `Chain III · Climax` badges, `Brewing Crisis` pennant, `JournalPanel` cards with tension meters & remedy links, `Outliner` section, `Goals` rail badge count.
  - `EventModal` polish verified in headless Brave (`03_live_event_fixed.png`): numeric-sign chip arrows (`↓ Provincial Unrest -1%` green, `↓ Treasury -£1,000` amber, `↑ Provincial Unrest +1%` red), `£1,000` comma grouping, equal-height plaques (`158px × 3`) with centered content (`gapPx: 9`, zero middle blank hole), and tighter vignette/padding (`148px` img) so all 3 plaques + every chip fit above the fold at `1440×900`.

---

## 4. Measured Performance & Footprint

### Historical MacBook Air M3 Baseline (`2aab7a7` — pre-2048 terrain)
> **Important:** Do **not** trust `window.__SA_PERF__.avgFrameMs` alone — it measures synchronous JS submission (`~1–2 ms`) and hides async Metal GPU stalls. Always measure real `rAF` deltas with `drawCalls > 0`.

| Scenario | Preset | `dpr` | Trees / Draws | Real `rAF` FPS (`avg / p50 / p95 / max`) |
|---|---|---:|---:|---|
| `overview_pan_full_hud` | **High** (`2aab7a7`) | `1.0` | `52,000` / `26` | **`60.0 FPS`** (`16.67 ms`) |
| `mid_france_alps_pan` | **High** (`2aab7a7`) | `1.0` | `21,930` / `86` | `51.6 FPS` (`19.38 ms`) |
| `closeup_land_flat_pan` | **High** (`2aab7a7`) | `1.0` | `4,139` / `75` | **`60.0 FPS`** (`16.67 ms`) |
| `closeup_land_tilted_pan` | **High** (`2aab7a7`) | `1.25` | `4,139` / `75` | `49.9 FPS` (`20.04 ms`) |
| `speed5_land_pan` | **High** (`2aab7a7`) | `1.25` | `4,139` / `75` | `48.2 FPS` (`20.74 ms`) |
| `low_overview/mid/close` | **Low-Tier PC** (`2aab7a7`) | `0.85` | `52k/10k/999` | **`60.0 FPS`** (`16.67 ms`) |

- **Current spot-check (`2026-12-31`, `verify_stage2.mjs`, Brave Metal `1440×900`, `1s` post-load):** `overview_raf: 26.4–27.0 FPS` (`37–38 ms`, initial uncached settle; earlier run hit `54.5 FPS`). Needs a clean steady-state re-benchmark across High / Balanced / Low post-`6052553` 2048 terrain!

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

### On-Disk Footprint (Measured `2026-12-31`)
- `public/maps`: **`24M`** (`europe-terrain.bin` `16M` 2048px, `europe-globe-mesh.bin` `3.6M`, `world-terrain.bin` `2.0M`, `europe-world-sdf.png` `1.1M`, `europe-parcel-map.png` `152K`)
- `public/textures`: **`4.9M`** (10× WebP + 8× NRAO WebP + `1.4M` `europe.hdr`)
- `public/assets/ui`: **`2.6M`** (packed atlases, emblem, frames, 46 bespoke event paintings)
- `public/assets/models`: **`1.0M`** (9 hero `.glb` + 18 `LOD1/LOD2` `.glb`)
- `public/wasm`: **`856K`** (`sim_core.wasm`, fat-LTO + `wasm-opt -O4`)
- `dist/`: **`36M`** (`index-*.js` = `700.35 kB` / `195.63 kB` gz, `map-*.js` = `645.48 kB` / `204.09 kB` gz, `index-*.css` = `287.35 kB` / `52.55 kB` gz, `worker-*.js` = `130.18 kB`)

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
5. **Backwards-Compatible Save Trailer Stack:** `EXT1` → `V9D1` (decrees, free ports, 5 institutions, cultural leader pools, theater meta) → `V9W1` (mobilization, `mob_progress`, `state_occupied_by`) → `V9S1` (3-slot `pending_chains` crisis queue).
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

# Typecheck + Vitest (14 files, 95 tests) + GitHub Pages build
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

## 7. Git & Unpushed State

- **Branch:** `main` at **`f4313a1`** (`origin/main` synced).
- **Uncommitted changes:** Stage II branching crisis variants (`120..=137`), Stage III climaxes (`140..=145`), `V9S1` 3-slot queue + law-debate starvation fix, `AlertBar`/`JournalPanel`/`Outliner`/`EventModal` UI + CSS polish, rebuilt `public/wasm/sim_core.wasm` (`856K`), `DATA_LOG.md`, and `PROJECT_HANDOFF.md`.
- **Colab runtimes:** None active.
- **Background servers:** None running.

---

## 8. Open Items & Roadmap Backlog

### Immediate Next Steps (Recommended Order)
1. **Commit & push Stage II/III batch** once verified (`f4313a1` → new commit).
2. **Steady-state FPS & payload audit post-2048 terrain (`6052553`):** `dist/` grew `21M → 36M` (`europe-terrain.bin` `4M → 16M`) and uncached overview `rAF` dipped to `26–54 FPS` in `verify_stage2.mjs`. Re-benchmark settled High / Balanced / Low on M3, compress or stream `europe-terrain.bin` (quantized uint16/gzip or tier `Low` down), and confirm `60 FPS` steady-state.
3. **Live Stage II/III UI end-to-end check:** Deterministically trigger one Stage I catalyst → Stage II variant → `Brewing Crisis Chains` card in `JournalPanel` + `AlertBar` pennant + `Outliner` row + `Chain II` event modal screenshot in Brave (not yet seen rendered in-browser).
4. **Mid/late-game depth & player agency:**
   - Deeper warfare: regiments visibly marching along roads/frontlines, naval blockades / amphibious invasions, battle skirmish log, multi-province peace deal builder.
   - Economy/diplo polish: diplomatic plays / crisis congresses leveraging the new Stage II/III chain state, frontier/colonizable provinces.
   - Balance sweep: multi-seed 270-year run (1667–1936) via `google-colab` MCP (`VARIANT_CPU`) to tune crisis frequencies, inflation, and late-game pacing.

### Graphics, Assets & Platform Follow-Ups
- Real-browser `ASTC_4x4`/`BC7` `.ktx2` terrain texture pipeline (`scripts/colab/02_meridian_pbr_ktx2_textures.ipynb`, `scripts/encode-ktx2.sh`, `src/map/ktx2Loader.ts`).
- Minor map-gen geometry notes: Swiss Alpine lake curved shoreline artifact and Halkidiki bay facet.
- Optional `economy.rs` deeper pass (`Pass 1 + Pass 6` remain the largest share of `World-220c`).
- Desktop launcher follow-ups: verify `v0.1.1` / next tag Tauri builds, WKWebView/WebKitGTK FPS, optional repo rename `sovereign-atlas` → `meridian-1667`, code-signing.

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
We are working solo (Savings Mode) on Meridian 1667 on `main`.
Key state: 3 graphics presets (High / Balanced / Low-Tier PC), WebGL2 map deferred until Play / Pick on 3D Globe with lazy `map-*.js` (`index-*.js` 672.66 kB / 188.78 kB gz, `dist` 21M), lobby weak-PC warning banner + `classifyHardware()`, WebGL2 Passes 4–6 + indexed `uint16` `tree3d` LODs + `forestOverviewVbo` (overview `4.65×` draw calls: `26` High/Balanced, `17` Low), LTO + `wasm-opt 134 -O4` `sim_core.wasm` (711 KB), `51/51` `sim-core` release tests (`Europe-scale` `0.304 ms/wk`, `World-220c` `1.49 ms/wk`, `varn 220c` `0.1335 ms/wk`), `14/14` Vitest suites (`95/95` tests).
MacBook Air M3 real rAF (full HUD France): High overview `60.0 FPS`, mid Alps `58.8 FPS`, close flat `60.0`, close tilted `60.0`, speed5 `60.0`; Balanced 5/5 `60.0 FPS`; Low-Tier PC `60.0 FPS` across scenarios. Always measure real rAF deltas (not `__SA_PERF__.avgFrameMs` alone).
Google Colab MCP (`google-colab`, Pro+) is live — always delete runtimes when finished.
Start with: [describe next task — e.g. commit & push, benchmark Balanced mode, push tilted/mid High to 60 FPS, or ASTC/BC7 .ktx2 test on real browser].
```
