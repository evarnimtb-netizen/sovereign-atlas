---
name: "Sovereign Atlas — Historical-Editorial Design System"
description: "A refined, cartographic grand strategy UI system balancing editorial serif gravitas with scannable tabular telemetry over an unobstructed 3D orbital globe."
---

## Overview

**Sovereign Atlas** is a browser-based real-world 3D globe grand strategy game spanning 1667–1936, centered on emergent economics, trade networks, state building, ideological politics, skilled leaders, and zero-micro theater warfare.

The interface embodies a **Historical-Editorial Cartographic Atlas** aesthetic: deep Prussian slate surfaces, antique brass highlights, Venetian marine teal accents, and warm ivory ink. It rejects both stark white web-map clones and harsh neon sci-fi tropes in favor of tactile, high-density clarity. Every HUD bar, collapsible drawer, and nested tooltip is engineered to leave the central 3D orbital globe unobstructed at both `1440×900` and `1280×800` desktop viewports.

### Core Design Principles
- **Maximum Globe Viewport:** Persistent HUD chrome hugs the outer perimeter (slim top telemetry bar, compact alert triage strip, collapsible left icon rail + inspector drawer, slim right outliner, and bottom action lens dock).
- **Editorial vs. Telemetry Hierarchy:** Polity names, eras, and section headers use **Crimson Pro** serif; operational labels and prose use **Commissioner**; all numeric metrics (treasury, GDP, prices, capacities, live ms/wk, percentages) use **Source Code Pro** with `tabular-nums`.
- **Strict Semantic Discipline:** Surplus/growth, deficit/shortage/unrest, warning/stalled, and active/selected states each occupy distinct, non-overlapping color roles.

## Colors

The palette anchors on **Venetian Marine Teal** (`#1F4E5F`) as the primary structural accent, **Antique Brass** (`#9A7228`) as the sovereign secondary accent for eras, decrees, and selected states, and **Venetian Crimson** (`#8C3B47`) as the tertiary political/military accent. **Deep Prussian Slate** (`#0D141D`–`#2E3540`) provides layered dark surfaces that frame the orbital globe without halation, while a full light-mode counterpart is preserved for documentation and high-ambient inspection.

- **Primary (Marine Teal):** Structural navigation, active tabs, market access bars, and primary action controls.
- **Secondary (Antique Brass):** Sovereign authority, era badges, active polity crests, and decree highlights.
- **Tertiary (Venetian Crimson):** Political opposition, warfare theaters, and ideological tension.
- **Surplus (Cartographic Emerald):** Positive treasury delta, GDP growth, trade profit, and enacted law progress.
- **Warning (Ochre Amber):** Market bottlenecks, stalled debates, high APR, and moderate unrest.
- **Error (Vermilion):** Goods shortages, fiscal deficits, tax waste, and critical theater alerts.

```yaml
colors:
  primary-10: "#001F29"
  primary-20: "#003545"
  primary-30: "#1D4C5D"
  primary-40: "#376476"
  primary-50: "#517D8F"
  primary-70: "#85B2C5"
  primary-80: "#A0CDE1"
  primary-90: "#BCE9FE"
  secondary-20: "#422C00"
  secondary-30: "#5F4100"
  secondary-40: "#7C580D"
  secondary-50: "#987026"
  secondary-70: "#D2A455"
  secondary-80: "#EFBF6D"
  secondary-90: "#FFDEAB"
  tertiary-20: "#5C1624"
  tertiary-30: "#792D39"
  tertiary-50: "#B55C67"
  tertiary-80: "#FFB2B9"
  surplus-20: "#00391F"
  surplus-30: "#00522F"
  surplus-50: "#37855A"
  surplus-80: "#88D7A5"
  warning-20: "#492900"
  warning-30: "#693C00"
  warning-50: "#AC6701"
  warning-80: "#FFB86E"
  error-20: "#690003"
  error-30: "#910809"
  error-50: "#D74034"
  error-80: "#FFB4AA"
  light:
    primary: "#003747"
    on-primary: "#FFFFFF"
    primary-container: "#1F4E5F"
    on-primary-container: "#92BED2"
    secondary: "#7C580D"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFCD79"
    on-secondary-container: "#795509"
    tertiary: "#5E1825"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#7C2E3B"
    on-tertiary-container: "#FF9BA6"
    error: "#B4271F"
    on-error: "#FFFFFF"
    error-container: "#FFDAD5"
    on-error-container: "#910809"
    background: "#F8F9FF"
    on-background: "#151C26"
    surface: "#F8F9FF"
    surface-dim: "#D4DAE8"
    surface-bright: "#F8F9FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#EFF4FF"
    surface-container: "#E7EEFC"
    surface-container-high: "#E2E8F6"
    surface-container-highest: "#DCE3F1"
    on-surface: "#151C26"
    surface-variant: "#DDE3E8"
    on-surface-variant: "#41484B"
    outline: "#71787C"
    outline-variant: "#C1C7CC"
    inverse-surface: "#2A313B"
    inverse-on-surface: "#EAF1FF"
    inverse-primary: "#A0CDE1"
    surplus: "#006D40"
    on-surplus: "#FFFFFF"
    surplus-container: "#95F7B9"
    on-surplus-container: "#002110"
    warning: "#8A5100"
    on-warning: "#FFFFFF"
    warning-container: "#FFDCBD"
    on-warning-container: "#2C1600"
  dark:
    primary: "#A0CDE1"
    on-primary: "#003545"
    primary-container: "#1F4E5F"
    on-primary-container: "#92BED2"
    secondary: "#EFBF6D"
    on-secondary: "#422C00"
    secondary-container: "#6E4C00"
    on-secondary-container: "#EFBE6D"
    tertiary: "#FFB2B9"
    on-tertiary: "#5C1624"
    tertiary-container: "#7C2E3B"
    on-tertiary-container: "#FF9BA6"
    error: "#FFB4AA"
    on-error: "#690003"
    error-container: "#910809"
    on-error-container: "#FFDAD5"
    background: "#0D141D"
    on-background: "#DCE3F1"
    surface: "#0D141D"
    surface-dim: "#0D141D"
    surface-bright: "#333A44"
    surface-container-lowest: "#080F18"
    surface-container-low: "#151C26"
    surface-container: "#19202A"
    surface-container-high: "#232A35"
    surface-container-highest: "#2E3540"
    on-surface: "#DCE3F1"
    surface-variant: "#41484B"
    on-surface-variant: "#C1C7CC"
    outline: "#8B9296"
    outline-variant: "#41484B"
    inverse-surface: "#DCE3F1"
    inverse-on-surface: "#2A313B"
    inverse-primary: "#376476"
    surplus: "#79DA9F"
    on-surplus: "#00391F"
    surplus-container: "#00522F"
    on-surplus-container: "#95F7B9"
    warning: "#FFB86E"
    on-warning: "#492900"
    warning-container: "#693C00"
    on-warning-container: "#FFDCBD"
```

## Typography

A three-family editorial and telemetry hierarchy:
- **`headline` (`Crimson Pro`)**: Historical serif for polity titles, state names, law titles, and section headers.
- **`body` (`Commissioner`)**: Humanist sans-serif with open counters for high legibility at compact HUD sizes (`11px`–`14px`).
- **`mono` (`Source Code Pro`)**: Tabular monospace for treasury balances, GDP, prices, capacities, APRs, and live simulation speed (`0.35 ms/wk · 60 FPS`). Always pair numeric readouts with `tabular-nums`.

```yaml
typography:
  headline-lg:
    fontFamily: "Crimson Pro"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Crimson Pro"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  headline-sm:
    fontFamily: "Crimson Pro"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  title-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.15px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 15px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-lg:
    fontFamily: "Source Code Pro"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.2px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0px
```

## Layout & Spacing

The HUD uses a **Perimeter-Anchored Fluid Grid** built on a strict **4px base unit** (`4px`, `8px`, `12px`, `16px`, `24px`, `32px`). All bars and drawers are sized to fit cleanly within both `1440×900` and `1280×800` viewports with zero overlap or clipping:
- **Top Telemetry Bar:** `48px` height, full width, housing Polity Crest, Treasury/Credit/Capacities, Macro KPIs, and Simulation Speed/Date controls.
- **Alert Triage Strip:** Centered directly below the TopBar (`8px` gap), compact pill cluster (`32px` height).
- **Left Icon Rail + Collapsible Inspector/View Drawer:** `48px` vertical rail on the left edge; drawers range from `340px` (State Inspector) to `720px` (Market & Trade / Politics & Governance) so the right-hand globe and outliner remain visible.
- **Right Outliner:** `240px`–`260px` collapsible column pinned to the right edge (`top: 60px`, `bottom: 68px`).
- **Bottom Action Lens & Map Mode Dock:** Centered floating dock (`48px` height, `12px` from bottom edge) pairing the 5 Action Lenses with the 7 Map Modes and Globe/Europe camera toggles.

```yaml
spacing:
  gutter-2xs: 2px
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  gutter-2xl: 32px
  panel-pad: 12px
  hud-margin: 12px
```

## Elevation & Depth

Hierarchy is established through **tonal surface layering** paired with subtle `1px` `outline-variant` hairlines rather than heavy drop shadows:
1. **Viewport Canvas (`surface` / `#0D141D`):** The deep orbital space and stylized 3D globe sit at the base layer (`z-0`).
2. **Primary HUD Chrome (`surface-container-low` / `#151C26`):** TopBar, Icon Rail, Outliner, and Bottom Lens Dock (`z-20`).
3. **Interactive Drawers & Cards (`surface-container` / `#19202A`):** State Inspector, Market Ledger, Politics Panel, and nested building cards (`z-30`).
4. **Elevated Interactive Controls (`surface-container-high` / `#232A35`):** Active tabs, KPI pills, and hovered ledger rows.
5. **Nested Tooltips & Popovers (`surface-container-highest` / `#2E3540`):** Floating CK3/Victoria 3-style causal breakdown tooltips (`z-50`), distinguished by a `1px` `secondary` or `outline` border and a crisp ambient shadow.

## Shapes

Crisp cartographic precision: small, disciplined corner radii keep dense telemetry tables and nested tooltips sharp without feeling boxy or overly bubbly.

```yaml
rounded:
  xs: 2px
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, mechanical, and restrained—evoking precision brass instruments and ledger tabs. Interactive state changes resolve in `100ms`, while drawers and nested tooltips decelerate smoothly into place.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  tooltip-reveal:
    duration: 150ms
    delay: 40ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  drawer-slide:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Authoritative, archival, and concise—written like a 17th-to-20th-century cabinet chancellery dispatch paired with a modern economic telemetry instrument.
- **Capitalisation:** Title Case for polity names, state names, law categories, and primary tab labels (`Republic of Venice`, `State Inspector`, `Law Enactment`); Sentence case for causal explanations and bottleneck hints (`Low Access → Expand Port / Rail`).
- **Numeric Precision:** Always format currency with `£` or `ducats` (`+1,420/wk`), percentages with one decimal where relevant (`+14.2%`, `2.4% APR`), and dates in `DD MMM YYYY` (`12 Mar 1667`).
- **Causal Clarity:** Tooltips use underlined interactive keywords to link secondary concepts (`Effective Tax Rate` → `Tax Waste`), never hiding formulas behind prose walls.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Tooltip** → `@components/tooltip.html` — `tooltip-standard`, `tooltip-dismissible`
