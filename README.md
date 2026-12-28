# Sovereign Atlas (1667–1936)

A browser-native **Grand Strategy Game** built with **Rust/WASM**, **WebGL2**, and **React** — featuring a living 3D relief globe of Europe across two historical start dates (**1667 Age of Absolutism** and **1836 Age of Steam**).

## Play Live (Play-Tester Build)

**[Play Sovereign Atlas in your browser →](https://evarnimtb-netizen.github.io/sovereign-atlas/)**

*(Runs completely client-side in WebGL2 + WebAssembly — no installation required. Best experienced on desktop Chrome, Edge, Firefox, or Safari at 1280×720+.)*

## Key Features
- **3D Living Relief Globe (WebGL2):** Dual-zoom elevation relief, animated coastal surf foam, flowing WebGL2 river shaders, drifting clouds & Alpine mist, procedural regional architecture with Trim Sheets & cast shadows, 3D woodland groves, terrain-draped roads & railways, peacetime regiments & fleets, and live wartime battle FX.
- **Deep Economic & Market Simulation (Rust/WASM):** 36 era-gated trade goods, 6 Pop Need Baskets, building-level Production Methods, domestic & foreign asset ownership (`Aristocracy`, `Capitalists`, `Merchants`, `State`, `Foreign`), per-good consumption taxes, tariffs, trade routes, credit & bankruptcy.
- **16-Law Political & Varn Engine:** 16 constitutional law domains, Interest Groups, Living Chamber, Flashpoints, Active Wings, and dynamic era-adapting UI skins & heraldic flags.
- **EU4/EU5-Style Diplomacy & Strategic War Room:** Quick-switch realm ribbon, opinion gauge, collapsible diplomatic action categories with transparent acceptance breakdowns, diplomatic plays, and 3-factor military doctrine (`Manpower Size`, `Troop Quality`, `Supply & Logistics`).
- **Universal Entity Reference System:** Click any social stratum (`Aristocrats`, `Capitalists`, etc.), Interest Group, building, law, realm, or commodity to open its live dossier with nested breadcrumbs.
- **Optional AI Minister Delegation:** Automate any combination of Economy, Trade, Budget, Military, Diplomacy, Research, or Politics with Debt & War guardrails.

## Controls & Hotkeys
| Input | Action |
|---|---|
| **Left-drag** | Pan globe |
| **Right-drag** | Orbit / tilt 3D diorama camera |
| **Scroll wheel** | Zoom from space to street level (`68×`) |
| **Space** | Pause / Resume simulation |
| **1 – 5** | Simulation speed |
| **F1 – F4** | Map Side Panels: Province, War Room, Journal, Diplomacy |
| **F5 – F9** | Full-Screen Folios: Economy, Trade, Politics, Tech, Ledger |
| **Q – P** | Map Modes (Political, Terrain, Market, Control, GDP, SoL, Ideology, Resources, Diplomatic, Warfare) |
| **Right-click / Middle-click** | Pin detailed nested tooltip breakdown |
| **Shift + D** | Toggle FPS & simulation telemetry overlay |

## Local Development

```bash
npm install
npm run dev
```

Rebuild the Rust/WASM simulation kernel (requires `rustup target add wasm32-unknown-unknown`):

```bash
npm run build
npm test
```
