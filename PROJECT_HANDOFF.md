# Meridian 1667 — Complete Project Handoff

> Formerly **Sovereign Atlas (1667–1936)**. Rebranded to **Meridian 1667** on 2026-12-29 (`6c51015`).
> Snapshot taken at `HEAD = 6c51015` (with 4 in-flight uncommitted files noted in §7).

---

## 1. Quick Links & Status

- **Workspace:** `/Users/evarnimtb/Documents/Antigravity/Map Game`
- **Public GitHub Repo:** `https://github.com/evarnimtb-netizen/sovereign-atlas` *(made public so GitHub Actions deploys & desktop releases run free)*
- **Live GitHub Pages:** `https://evarnimtb-netizen.github.io/sovereign-atlas/`
  - Note: subpath stays `/sovereign-atlas/` until the GitHub repo itself is renamed (if renamed, update `VITE_BASE` in `.github/workflows/deploy.yml`).
- **Local Dev Server:** `npm run dev -- --port 5173 --strictPort` → `http://localhost:5173/`
- **Desktop Launcher:** Tauri v2 scaffolded in `src-tauri/` + 3-OS GitHub Actions release workflow (`.github/workflows/release-desktop.yml`, triggers on `v*` tags or manual `workflow_dispatch`). No `v0.1.0` tag pushed yet.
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
│   │   ├── webglGlobe.ts        # Main WebGL2 renderer (~8.9k lines): shaders, 3D cities, forests, borders, picking, shadow map
│   │   ├── renderer.ts          # GlobeRenderer controller, single-rAF loop, overlays, DPR, hover sync
│   │   ├── globeCamera.ts       # Orthographic/tilted-perspective camera + orbit spring-back
│   │   ├── foliageAtlas.ts      # 8-species botanical atlas + buildSplitFoliageMeshes()
│   │   ├── parcelSdfBuilder.ts  # 4-ch Euclidean SDF + wrap-safe irregular farmland ParcelMap
│   │   ├── bridgeDockMeshes.ts  # 3D river bridges, wooden wharves, mine cranes
│   │   ├── dioramaMeshes.ts     # 3D buildings, roofs, lighthouses, chimneys, windmills
│   │   ├── monumentMeshes.ts    # 3D landmark monuments
│   │   ├── cityBlockPlanner.ts  # Organic non-overlapping city block layouts
│   │   ├── cityRenderer.ts      # Labels, settlement tiers, city overlays
│   │   ├── riverRenderer.ts     # Rivers & inland lake polygons
│   │   ├── transportRenderer.ts # Roads, rails, trains, wagons
│   │   ├── armyRenderer.ts      # Regiments, fleets, battle FX, fluttering regime flags
│   │   ├── terrainMaterials.ts  # 8-layer PBR terrain texture arrays
│   │   ├── mapProps3d.ts        # Windmills, watchtowers, boulders, abbeys
│   │   ├── mapModes.ts          # Political, Terrain, Data choropleths, Lenses
│   │   ├── curvedLabels.ts      # Curved country & river labels
│   │   ├── pickBuffer.ts        # CPU/GPU pick helpers
│   │   └── realCityCoords.ts    # Real-world European city coordinates
│   ├── ui/                      # 36 React UI files (TopBar, Outliner, StateInspector, PoliticsPanel, WarRoomPanel,
│   │                            # DiplomacyPanel, EconomyPanel, MarketPanel, BudgetPanel, TechTreePanel, LedgerPanel,
│   │                            # JournalPanel, EventModal, LobbyScreen, MapHoverTooltip, NestedTooltip, etc.)
│   ├── styles/                  # atlas.css, game-chrome.css, hud-chrome.css, econ-panels.css,
│   │                            # politics-diplo.css, folios-modals.css
│   └── tests/                   # 12 Vitest suites (84 tests total)
├── scripts/
│   ├── build-map.ts             # Generates world/Europe meshes, ETM1/WTM1 terrain, graphs, locations
│   ├── build-roads.ts           # A* historical road network (passes, near-perpendicular bridges)
│   ├── historicalRegions.ts     # 286 historical states & natural barrier walls (1667 & 1836)
│   └── gazetteer.ts             # Real historical names & city placements
├── public/
│   ├── assets/ui/               # 125+ painted Nano Banana UI icons/banners, era frames, meridian-emblem.png
│   ├── maps/                    # Prebuilt EGM3, WCM3, ETM1, WTM1, europe-graph.json, locations, roads
│   ├── textures/                # Terrain PBR, city trim sheet, road atlas
│   ├── wasm/sim_core.wasm       # Precompiled release WASM (tracked in git for fast CI)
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

## 3. Complete Chronological History (All 33 Commits)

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

---

## 4. Measured Performance (Before vs After `d795228`)

Measured in headless Brave Nightly (`--use-gl=angle --use-angle=metal --force-device-scale-factor=2`, `1440×900` window) during active CDP mouse dragging:

| Zoom | Before | After | Speedup |
|---|---:|---:|---:|
| Overview (all Europe) | `150.0 ms` (`6.7 FPS`) | `31.6 ms` (`31.7 FPS`) | `4.7×` |
| Mid zoom | `123.3 ms` (`8.1 FPS`) | **`16.7 ms` (`60.0 FPS` locked)** | `7.4×` |
| Close-up | `75.0 ms` (`13.3 FPS`) | **`16.7 ms` (`60.0 FPS` locked)** | `4.5×` |
| Ultra close-up | `68.5 ms` (`14.6 FPS`) | **`16.7 ms` (`60.0 FPS` locked)** | `4.1×` |

- Note: `gl.finish()` is a no-op under ANGLE/Metal; for per-pass GPU timings use `EXT_disjoint_timer_query_webgl2` or A/B skip tests measuring real `rAF` deltas during `Input.dispatchMouseEvent` dragging.
- `SAMPLE_ALPHA_TO_COVERAGE` requires `antialias: true` in WebGL2 (keep it on).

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
5. **Backwards-Compatible Save Trailer Stack:** `EXT1` → `V9D1` (decrees, free ports, 5 institutions, cultural leader pools, theater meta) → `V9W1` (mobilization, `mob_progress`, `state_occupied_by`).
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

# Typecheck + Vitest (12 files, 84 tests) + GitHub Pages build
npx tsc --noEmit && npm test && VITE_BASE=/sovereign-atlas/ npx vite build

# Rust/WASM sim tests (single-threaded for benchmark stability)
npm run test:rust -- -- --test-threads=1

# Full WASM rebuild (updates public/wasm/sim_core.wasm)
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

## 7. Uncommitted In-Flight Work (Snapshot at Time of Writing)

Check `git status` and `git diff` first in any new chat! These 4 files currently have active edits from the previous turn (fixing Eva's 2026-12-29 21:12 & 21:16 requests):

- `src/styles/hud-chrome.css` — Explicit dark espresso ink (`#1f140d` / `#4a3423` / `#7c4610`) on `.map-hover-lobby` so Night/Dark skins never render white-on-white.
- `src/map/webglGlobe.ts` — Fixed mismatched `reliefAmp` (`0.0055 → 0.0036`) in `CITY_SHADOW_VS` and `THICK_BORDER_VS`; lowered runtime `smoothBorderSegmentChains` passes (`3/2 → 1`); gated `uHoveredLocId` / `uSelectedLocId` to `uZoomRatio >= 10.0`; active edits to government-law territory patterns (`govPat` around lines 1850–1905) to replace noisy dotted/short shapes with clean, continuous tiling lines spanning the whole country.
- `scripts/build-map.ts` — Finer subdivision (`0.10°`, max 6) + `2` pinned Chaikin passes in `smoothOrganicCartographicArcs`.
- `public/maps/europe-globe-mesh.bin` — Rebuilt (`3.14 MB → 5.53 MB`; `europe-terrain.bin`, `europe-graph.json`, `europe-locations.json`, `world-*.bin` also refreshed locally — verify total `public/maps/` size stays under `12 MB` budget and `npm test` passes!).

---

## 8. Open Requests, Known Issues & Roadmap Backlog

### Immediate (Verify & Finish First)
1. **Verify & commit the 4 uncommitted files** from §7 (screenshot Lobby hover tooltip in Day & Night, close-up `Lyonnais` border alignment, and far-zoom continuous tiling government-law line patterns).
2. **Government-Law Territory Patterns (`LOCATIONS_FS`):** Eva specifically asked (`2026-12-29 21:16`): *"The repeating pattern on countries looks like a noise, Make it tiling and continious! Maybe lines that go through the entire country."* — Use clean anti-aliased (`fwidth`) continuous lines/stripes/crosshatch scaled lower in frequency so patterns read as intentional cartographic engraving, never high-frequency stipple/noise.
3. **Classic Recognizable Country Silhouettes:** Smooth province shapes while preserving recognizable historical country outlines (avoiding weird distorted shapes without turning 1667 into 2027 borders). Audit `scripts/historicalRegions.ts` visually from far zoom if specific realms still look off.

### Desktop Launcher & Brand Follow-Ups
- Push tag `v0.1.0` when ready to publish downloadable installers on GitHub Releases.
- Optionally rename the GitHub repo `sovereign-atlas` → `meridian-1667` (and update `VITE_BASE` in `.github/workflows/deploy.yml`).
- Unsigned macOS/Windows builds show Gatekeeper / SmartScreen warnings until code-signed.

### Future Feature Backlog (Not Yet Built)
- Further close-up Victoria 3 urban props: drifting chimney smoke particles, 3D stone/iron truss river bridges, railway crossties, seaside gulls/ships.
- Deeper warfare: naval blockades / amphibious invasions, regiments visibly marching along roads/frontlines, battle skirmish log, multi-province peace deal builder.
- Empty / colonizable frontier provinces system (Africa/frontier colonization limit modifiers).
- Evaluate WKWebView (macOS) & WebKitGTK (Linux) WebGL2 FPS once the first Tauri `.dmg`/`.AppImage` build is produced.

---

## 9. Working Preferences & Design Constraints

- **Savings Mode:** Active — work **solo (single agent)** unless Eva explicitly turns multi-agent swarm back on.
- **Compute Offload (Google Colab):** Eva confirmed (2026-12-29) that **Google Colab** is available for heavy computational and external-tool tasks not installed locally (e.g., Copernicus GLO-90 DEM GeoTIFF processing with `rasterio`/`shapely`, `toktx`/KTX2 encoding, headless Blender `.glb` asset baking, ML/image processing pipelines).
- **Live Data Log:** Update [DATA_LOG.md](file:///Users/evarnimtb/Documents/Antigravity/Map%20Game/DATA_LOG.md) before a chat export or handoff (summary of the whole chat and current on-disk state), not after every answer.
- **Priority:** Actual live gameplay feel & rendered pixels > bloated test suites. Keep tests lean guardrails.
- **Outliner Behavior:** Stays open independently alongside the single left sidebar (`StateInspector` splits `[ Province ] | [ Country ]` internally; never spawn two sidebars at once).
- **Communication Style:** Concise, direct technical facts and trade-offs; zero unearned praise or filler; clickable `file://` links for referenced files; **no embedded images in chat replies** unless Eva asks; never switch models without consent.
- **Quality Bar:** Zero mana stockpiles, 100% 3D map geometry (no 2D building/prop sprites), `60 FPS` target, `0` console/WebGL/404 errors, `>= 4.5:1` text contrast across all 5 Era Skins × Day/Dusk/Night.

---

## 10. Starter Prompt for a New Chat

Copy-paste this into a fresh chat to resume with minimal context overhead:

```text
Read PROJECT_HANDOFF.md and run `git status` and `git diff --stat`.
We are working solo (Savings Mode) on Meridian 1667.
Start by inspecting and verifying the current uncommitted changes (hover tooltip contrast, reliefAmp border/shadow alignment, 2-pass smoothed province mesh, and continuous tiling government-law line patterns in LOCATIONS_FS), then run `npx tsc --noEmit && npm test && VITE_BASE=/sovereign-atlas/ npx vite build` and verify visually in headless Brave CDP.
```
