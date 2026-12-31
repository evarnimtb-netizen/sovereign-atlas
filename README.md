<div align="center">

<img src="public/assets/ui/meridian-emblem.webp" alt="Meridian 1667 Emblem" width="136" />

# Meridian 1667

**A browser-native grand strategy game spanning 1667 to 1936.**  
Built on a client-side **Rust/WASM** simulation kernel and a living **WebGL2** 3D relief globe.

[![Play in Browser](https://img.shields.io/badge/Play%20Live-GitHub%20Pages-c89d54?style=for-the-badge&logo=googlechrome&logoColor=1f1a14)](https://evarnimtb-netizen.github.io/sovereign-atlas/)
[![Desktop v0.1.1](https://img.shields.io/badge/Desktop-v0.1.1-5b6e78?style=for-the-badge&logo=github&logoColor=white)](https://github.com/evarnimtb-netizen/sovereign-atlas/releases/tag/v0.1.1)
[![Rust + WASM](https://img.shields.io/badge/Sim-Rust%20%2F%20WASM-8b4f3a?style=for-the-badge&logo=rust&logoColor=white)](#-architecture)
[![WebGL2](https://img.shields.io/badge/Globe-WebGL2-2f6f7e?style=for-the-badge&logo=webgl&logoColor=white)](#-inside-the-simulation)

*No install required · Runs 100% locally in your browser · Best on desktop at 1280×720+*

</div>

---

## The Age (1667–1936)

Meridian 1667 begins in a Europe balanced between nimble maritime republics—**Venice, Genoa, Holland, and the Hanseatic free cities**—and ambitious territorial monarchies consolidating royal courts, taxes, and standing armies.

Over **270 years**, that world is remade from the ground up. Wooden guilds and lock canals give way to coke blast furnaces, joint-stock banks, and trunk railways; parchment charters yield to mass suffrage, trade unions, steelworks, and electric power grids.

> **No national spirits. No magic country bonuses.**  
> Every polity's wealth, literacy, and power come strictly from what physically exists inside its borders: its farms, mines, factories, ports, banks, infrastructure, laws, literacy, starting technology, and cabinet leaders.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="public/assets/ui/events/evt_maritime_trade.webp" alt="1667 Mercantile Dawn" width="100%" /><br/>
      <sub><b>1667 · Mercantile Dawn</b> — Maritime credit & chartered republics</sub>
    </td>
    <td width="50%" align="center">
      <img src="public/assets/ui/events/evt_royal_court.webp" alt="Baroque Courts" width="100%" /><br/>
      <sub><b>Baroque Courts</b> — Cadastral surveys, chanceries & absolutism</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="public/assets/ui/events/evt_industrial_boom.webp" alt="1836 Age of Steam" width="100%" /><br/>
      <sub><b>1836 · Age of Steam</b> — Deep coal shafts, steel & trunk railways</sub>
    </td>
    <td width="50%" align="center">
      <img src="public/assets/ui/events/evt_academy_science.webp" alt="Science & Modernity" width="100%" /><br/>
      <sub><b>Modernity (to 1936)</b> — Polytechnics, electricity & mass politics</sub>
    </td>
  </tr>
</table>

---

## How the World Advances

History in Meridian 1667 is driven by **30 technologies** across **7 tiers (Eras 0–6)** and three intertwined branches. Advancing along one branch reshapes demand, prices, infrastructure, politics, and warfare across the other two.

| Phase | Production | Logistics & Commerce | Statecraft & Society |
|---|---|---|---|
| **Early Modern** *(Era 0–1)* | Guild Standardization, Four-Field Crop Rotation, Coke Blast Furnaces | Double-Entry Bookkeeping, Turnpike Trusts, Lock Canals, Chartered Bourses | Cadastral Surveys, Printing & Political Press, Statistical Bureaus |
| **Steam & Capital** *(Era 2–3)* | Atmospheric Steam, Power Looms, Puddling Mills, Early Oil | Joint-Stock Banking, Steam Navigation Docks, Trunk Railways | Public Primary Schooling, Constitutional Charters, Meritocratic Civil Service |
| **Heavy Industry** *(Era 4–5)* | Bessemer Steelworks, Industrial Chemistry, Polyphase Electrification | Telegraph Clearing, Central Reserve Banking, Electric Express Rail | Trade Union Recognition, Polytechnic Universities, Mass Franchise & Parties |
| **Modern Horizon** *(Era 6)* | Automated Assembly, Oil & Hydro Grids, Modern Artillery | Oil Tankers, Modern Ports, Motor Highways | Social Insurance State |

As your society modernizes, **the physical materials of Europe change on screen**—rural roads upgrade into rail corridors, ports grow into steam docks, and goods unlock dynamically across a live **36-commodity** market.

### An Interface & Heraldry That Ages With You

Meridian 1667's interface shifts dynamically based on your **year, technology, laws, and political power** (also selectable manually):

| Theme | Aesthetic | Triggered By | Flag Form |
|---|---|---|---|
| **Baroque Wood** | Carved walnut & crimson wax seals | 1667–1764 · Early modern realms | Hanging castle banner |
| **Merchant Republic** | Gilded marble & maritime brass | Maritime / mercantile republics pre-1895 | Hanging castle banner |
| **Victorian Empire** | Mahogany, brass & steel ledger | 1765–1894 or industrial tech tier | Hanging castle banner |
| **Vanguard Steel** | Riveted iron & Constructivist crimson | Council / revolutionary state-directed rule | Horizontal vanguard banner |
| **Modern Bakelite** | Brushed chrome & Art Deco cream | 1895–1936 or electrified tech tier | Horizontal metal-bezel flag |

---

## Two Starting Bookmarks

| Bookmark | Setting | What Defines the Map |
|---|---|---|
| **1667 — Mercantile Dawn** | Chartered Republics & Baroque Crowns | Venice, Genoa, Holland, and Hanseatic cities lead on maritime trade and literacy while major monarchies consolidate taxes and bureaucracy. |
| **1836 — Age of Steam** | Coal, Railways & Constitutional Reform | Deep coal shafts, clearing banks, power looms, and early trunk railways pull Western Europe ahead as empires face mass politics. |

---

## Inside the Simulation

- **Scale:** **28** playable European polities (`19` territorial realms + `9` sovereign historic city-states & republics), **286** states, **1,750** map locations, and **28** sculpted historical 3D monuments (Versailles, Notre-Dame, Hagia Sophia, etc.) with real simulation buffs.
- **Living 3D Relief Globe (WebGL2):** Dual-zoom elevation relief, animated coastal surf foam, flowing river shaders, drifting clouds & Alpine mist, procedural regional architecture with trim sheets & cast shadows, 3D woodland groves, terrain-draped roads & railways, peacetime regiments & fleets, and live wartime battle FX.
- **Economic & Market Kernel (Rust/WASM):** **36** era-gated trade goods, **6** pop need baskets, **27** building types with upgradable production methods, domestic & foreign asset ownership (`Aristocracy`, `Capitalists`, `Merchants`, `State`, `Foreign`), consumption taxes, tariffs, trade routes, credit & bankruptcy.
- **Politics, Varn Engine & Diplomacy:** **16** constitutional law domains mapped 1:1 to Varn's ideological axes, **8** Interest Groups, **12** pop professions, Living Chamber, Flashpoints, Active Wings, EU4/EU5-style diplomacy with transparent acceptance breakdowns, diplomatic plays, and 3-factor warfare (`Manpower Size`, `Troop Quality`, `Supply & Logistics`).
- **Deep Readability & Delegation:** Universal entity dossier links (click any stratum, IG, building, law, realm, or commodity with nested breadcrumbs), pinnable tooltips, and optional **AI Minister Delegation** across Economy, Trade, Budget, Military, Diplomacy, Research, or Politics with debt & war guardrails.

---

## Play or Download

### Browser (Instant Play)
**[Launch Meridian 1667 on GitHub Pages →](https://evarnimtb-netizen.github.io/sovereign-atlas/)**

### Desktop Launcher (`v0.1.1`)
Native **Tauri v2** builds are published on [GitHub Releases](https://github.com/evarnimtb-netizen/sovereign-atlas/releases/tag/v0.1.1):

| Platform | Installers |
|---|---|
| **Windows (x64)** | `.msi` · `-setup.exe` |
| **macOS (Apple Silicon)** | `_aarch64.dmg` |
| **macOS (Intel)** | `_x64.dmg` |
| **Linux (x64)** | `.AppImage` · `.deb` · `.rpm` |

---

<details>
<summary><b>Controls & Hotkeys</b></summary>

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

</details>

<details>
<summary><b>Architecture</b></summary>

- **Simulation Kernel (`crates/sim-core/`):** Rust compiled to `wasm32-unknown-unknown` and executed in a dedicated Web Worker (`src/sim/`).
- **3D Renderer (`src/map/`):** Custom WebGL2 globe, shaders, procedural towns/monuments, terrain-draped roads & railways, and hardware auto-detection (`High` / `Balanced` / `Low-Tier PC`).
- **UI & Chrome (`src/ui/`, `src/styles/`):** React 19 + TypeScript with packed WebP sprite atlases and dynamic era-adapting skins.
- **Desktop Packaging (`src-tauri/`):** Tauri v2 wrapper built automatically on version tags via GitHub Actions.
- **Static Serving (`server.mjs`):** Zero-dependency Node server for production/container deployments (`PORT=8080`).

</details>

## Local Development

```bash
npm install
npm run dev
```

Rebuild the Rust/WASM simulation kernel, type-check, and create a production build (requires `rustup target add wasm32-unknown-unknown`):

```bash
npm run build
npm test          # Vitest frontend & asset suites
npm run test:rust # Rust simulation unit tests (release)
npm run start     # Serve dist/ locally via server.mjs
npm run tauri:dev # Run desktop launcher in dev mode
```
