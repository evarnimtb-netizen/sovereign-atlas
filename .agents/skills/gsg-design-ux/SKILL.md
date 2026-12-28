---
name: gsg-design-ux
description: Practical design and UX rules for grand strategy games (Paradox Vic3/EU4/EU5/CK3/HoI4, Anno, Total War, Civ). Use when designing or reviewing HUD, panels, map rendering, tooltips, onboarding, towns/roads/diorama art, or any "does a new player understand this" question in Sovereign Atlas. Includes a mandatory Devil's Advocate section and an Idiot-User audit checklist.
---

# GSG Design & UX (Sovereign Atlas)

Use this as a short rulebook, not an essay. Apply the **Devil's Advocate** section before you commit to any rule, and finish every UI change with the **Idiot-User Audit**.

## 1. Core principles

### 1.1 Hierarchy: one glance, three layers
1. **Glance (0.5 s):** what is happening to me (money, stability, war, crisis). Max ~6 numbers, one line, explicit units (`£/wk`, `%`, `/wk`).
2. **Look (3 s):** why. Click/pin reveals the causal breakdown (inputs -> output), never a wall of text.
3. **Study (30 s+):** full tables, filters, drill-down (Country -> State -> Building). Only in folios/ledgers.
- Size, contrast, position and colour carry rank. If everything is gold, nothing is important (Tufte: maximise data-ink, delete decoration that carries no meaning).
- One accent colour per meaning: green = gain/surplus, red = loss/shortage/danger, gold = selection/value, blue = neutral info. Never reuse a colour for two meanings.

### 1.2 Vocabulary & units
- Every number has a unit and a sign. Every icon has a text label somewhere (tooltip or caption) at least once; icon-only is allowed only for universally known glyphs (close, gear, play).
- Same word = same thing everywhere (Economy vs Trade vs Market: pick one meaning each and keep the boundary visible in the UI).
- No developer jargon in player text (`Causal Economy`, `Side Panel`, tier IDs, raw enum names).

### 1.3 Direct manipulation & forgiveness
- The cause of a problem should be one click from the problem (shortage pennant -> good detail -> build lens).
- Every costly action shows its price *before* the click and can be undone, queued, or is clearly marked permanent.
- Automation is opt-in per domain with guardrails (`no auto-borrow`, `no auto-war`) and an audit log of what the AI did for you.

### 1.4 Information scaling (the "infinite list" rule)
- Never show an unbounded flat list. Use: active-items-only cards + searchable picker + category tabs + top-N with "show all".
- Design for 10x more content than you ship (28 -> 250 countries, 36 -> 100 goods).

### 1.5 Feedback & flow
- Every command gives <= 100 ms visible feedback (state change, sound, toast). Pause on events by default (user-togglable).
- Tooltips: hover is optional (default off or delayed with a visible progress ring); pinning is explicit (middle/right click). Tooltips are layered: summary first, nested glossary on demand.
- Real-time + pause needs "what changed while I looked away": alert pennants, journal, event log, not modal spam.

## 2. What the genre's best games actually do

| Game | Steal this | Avoid this |
|---|---|---|
| **Victoria 3** | Causal breakdown tooltips for every number; pop-needs baskets; building ownership shown on the building; production methods on the building card | Tooltip-in-tooltip depth with no pin; opaque "why is this negative" |
| **EU4/EU5** | Map modes as the primary analysis tool; outliner of "things that need me"; hover = province, click = detail; flag + title identity per realm | Mapmode wall of 20 buttons; tiny provinces unclickable at far zoom |
| **CK3** | Pinned nested tooltips; portrait/personality as the unit of play; event windows with 2-4 meaningful choices and visible mechanical result pills | Event spam; hidden modifiers behind flavour text |
| **HoI4** | Strict separation of planning vs execution layers; supply as a visible overlay | Micro-management walls; unit-count obsession |
| **Anno** | Production-chain legibility via icons and flow; satisfying miniature towns; ground-integrated roads | Dense icon grids without grouping |
| **Total War** | Strategic map readability (clear faction colour, borders), calm campaign UI over a living diorama | Modal pop-ups that block the map |
| **Civ** | Strong, instantly readable tile/state language; advisor-style "what to do next" | Hidden stacking/formula math |

## 3. Map, towns, roads (micro-diorama craft)

- **Ground integration:** roads, towns and fields must look *part of the terrain mesh* (same palette, same sun, normal-mapped, opaque). Floating 2D decals and ruler-straight lines read as fake.
- **Hierarchy on the map by zoom:** far = realms + borders + capitals only; mid = + city-states, major rivers, regional hubs; close = towns, roads, farms, vineyards, animation. Names appear in the order country > capital > city > village; never villages at country-pick zoom.
- **Village -> city gradient (Von Thunen):** city -> suburbs -> village -> fields/vineyards -> wilderness -> next village. Roads widen near cities and taper to trails in wilderness.
- **Roads follow cost, not geometry:** least-cost routes around peaks/lakes; curated network (MST + few trunk loops), not every neighbour pair (spiderweb = clutter).
- **Borders:** continuous at far zoom (no dotted gaps), ornate only when close; inward soft colour bleed beats thick outlines for readability.
- **Water/ocean:** detail near coast, plain abyss in deep ocean ("nobody cares about mid-ocean noise").
- **Animation budget:** ambient life (windmills, wagons, flags, boats) throttled when idle and skipped while the camera moves fast. 55-60 fps idle at close zoom is a hard budget.

## 4. Panels & flows

- A folio (full-screen panel) owns one job; use a side drawer for *context* actions (diplomacy, inspector) so the map stays visible.
- Default to the first tab that has content; never open an empty tab. Empty states say what to do.
- Group controls by *decision*, not by data table: Taxes | Wages | Debt | Bankruptcy; Tariffs | Routes | Treaties.
- Destructive/irreversible actions (Declare Bankruptcy, Declare War) live behind a confirm with the consequence listed.
- Search + filter + sort + group + column picker for any table with >12 rows; saved-view/CSV are optional extras, never prerequisites.

## 5. Devil's Advocate (mandatory pass)

Before applying any rule above, argue the opposite:

1. **"One-line TopBar"** fails when the realm has 12 real stats. Counter: it is fine only if overflow is *progressive* (top 6 + pinned drill-down), not truncated.
2. **"No jargon"** fails for the audience who *wants* Vic3-style depth (production methods, consumption baskets). Counter: keep the jargon, but define it once via pinnable glossary and show it in context (do not hide it).
3. **"Clean map"** fails when the player must *read* the economy from the map. Counter: put density in **map modes/lenses**, keep the default view calm; never delete information, relocate it.
4. **"Auto-pause on events"** fails for speed-runners and multiplayer-minded players. Counter: it is a setting; the default serves the new player.
5. **"No unbounded lists"** fails when the player truly needs to scan all 250 countries. Counter: provide a flat view *behind* search/sort/group; it exists but is never the landing view.
6. **"More realistic = better"** fails when realism is invisible. A realistic road network nobody can see is worse than a stylised one they can. Prove the effect is *perceptible* before building it.
7. **"Ornate skin"** fails at 12 px. Ornament must degrade to a plain, high-contrast shape when small or busy.
8. **"Automate the boring parts"** fails if the player loses the *story*. Counter: every automated decision lands in a readable log (`AI Minister Log`).

If a rule survives the counter-argument with a concrete mitigation, keep it; otherwise document the exception.

## 6. Idiot-User Audit Checklist (run on every screen)

Pretend the user is smart but distracted, never read a manual, and clicks the first shiny thing.

1. [ ] Can I tell what this screen is for in 3 seconds without reading a paragraph?
2. [ ] Is there exactly one obvious primary action? Is it visually the strongest element?
3. [ ] Does every icon/number have a label or a unit somewhere visible?
4. [ ] If a number is bad (red), can I click it and see *why* and *what to do*?
5. [ ] Can I close/undo/back out in one obvious step? Does `Esc` do the expected thing?
6. [ ] Is anything clipped (`...`), overlapping, misaligned, or off-center at 1280x800 and 1440x900?
7. [ ] Are button heights, paddings, radii and fonts from the shared tokens (no one-off inline styles)?
8. [ ] Is a list unbounded? If yes, is there search/category/top-N?
9. [ ] Does the empty state tell me what to do? Does a fresh game have no dead tabs?
10. [ ] Are there anachronisms or dev strings (goods before their era, "Side Panel", enum names)?
11. [ ] Does the cursor/hover feedback match what a click will do? Any ghost tooltips that stick?
12. [ ] Does the map remain usable (drag, zoom, click-pick) with this panel open?
13. [ ] Is a costly/irreversible action previewed with its cost and confirmed?
14. [ ] Does it still work with 10x the data (250 countries, 100 goods)?
15. [ ] 60 fps while dragging/zooming? Idle animation throttled?
16. [ ] Do all 5 era skins keep contrast >= 4.5:1 for text and >= 3:1 for icons?

If any box is unchecked, fix it or write down the deliberate exception.


## 3D Map & Potato-GPU Optimization Standards (Mandatory)
- **Horizontal Architectural Trim Sheets (`WRAP_S = REPEAT`, `WRAP_T = CLAMP_TO_EDGE` + hardware mipmaps):** Always use horizontal trim sheets for miniature buildings, fortifications, docks, and props so UV islands map cleanly to dedicated vertical architectural bands (stone plinth, ground arches, mullioned window stories, cornice, roof tiles) with zero close-up shimmer and 1 texture fetch per fragment.
- **Multi-Archetype Low-Poly Instancing (Total War: Warhammer III Pattern):** Never stretch one cube primitive for every structure. Use 3–5 distinct sculpted low-poly archetypes (fortified bastion/curtain wall rings with corner turrets, cruciform cathedral/domed landmarks, L-wing courtyard townhouses, coastal harbor piers/foundries) in separate instanced VBOs (~4 draw calls total, <0.5 ms GPU).
- **Unified Stylized Lighting & ACES Filmic Tone Mapping:** Share one warm golden key sun + cool azure sky fill + ACES Filmic tone curve across terrain, water, rivers, roads, cities, and forests. Add 6-tap heightmap horizon self-shadowing on mountain ranges and tilted diorama aerial perspective haze so valleys and peaks read with sculptural tabletop depth.
- **Ground Integration & Value Compression:** Compress flat-terrain albedo contrast so roofs, walls, rivers, and borders pop; root every city on a feathered cobblestone/courtyard skirt and every forest grove on a dark mossy shadow base.
- **Zero Translucent Overlays on 3D Geometry:** Never draw semi-transparent 2D canvas streets/plazas over 3D cities or flat 2D blue stickers over carved ocean-shader lakes; use opaque terrain-draped WebGL geometry.
- **Smooth Continuity:** Chaikin-smooth road polylines and province border chains (pinning triple junctions) and subdivide finely enough that hillside terrain never pokes through road ribbons.
