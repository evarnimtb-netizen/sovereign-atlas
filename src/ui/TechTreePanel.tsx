import { memo, useMemo, useState } from 'react';
import { BuildingId } from '../data/buildings.ts';
import { GoodId } from '../data/goods.ts';
import { TECH_ERAS } from '../data/politics.ts';
import { TECH_TREE, type TechBranch, type TechNodeDef } from '../data/techTree.ts';
import { selectTech, useStoreSlice } from '../store/gameStore.ts';
import {
  BuildingIcon,
  GoodIcon,
  TechDisciplineIcon,
  TechIcon,
  UiIcon,
  type UiIconName,
} from './icons/index.tsx';

const BRANCHES: readonly {
  id: TechBranch;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'production', label: 'Production', shortLabel: 'Production' },
  { id: 'logistics', label: 'Logistics & Commerce', shortLabel: 'Logistics & Commerce' },
  { id: 'statecraft', label: 'Statecraft & Society', shortLabel: 'Statecraft & Society' },
];

const ERA_COLUMNS: readonly { era: number; year: string; shortName: string }[] = [
  { era: 0, year: '1667', shortName: 'Absolutism' },
  { era: 1, year: '1715', shortName: 'Enlightenment' },
  { era: 2, year: '1765', shortName: 'Early Steam' },
  { era: 3, year: '1815', shortName: 'Rail & Steel' },
  { era: 4, year: '1860', shortName: 'Bessemer' },
  { era: 5, year: '1895', shortName: 'Electric' },
  { era: 6, year: '1920', shortName: 'Modern' },
];

type TechChipSpec =
  | { kind: 'building'; id: number; tag?: string }
  | { kind: 'good'; id: number; tag?: string }
  | { kind: 'ui'; name: UiIconName; tag?: string };

/** Semantic visual unlock chips for all 30 techs so every card reads cleanly without prose. */
const TECH_VISUAL_CHIPS: Readonly<Record<number, readonly TechChipSpec[]>> = {
  // Production (0..9)
  0: [{ kind: 'building', id: BuildingId.ToolWorkshop, tag: '+5%' }, { kind: 'good', id: GoodId.Tools }],
  1: [{ kind: 'building', id: BuildingId.GrainFarm }, { kind: 'building', id: BuildingId.FiberEstate }, { kind: 'building', id: BuildingId.TimberCamp }],
  2: [{ kind: 'building', id: BuildingId.CoalMine }, { kind: 'good', id: GoodId.Coal }, { kind: 'good', id: GoodId.Iron }],
  3: [{ kind: 'building', id: BuildingId.IronMine }, { kind: 'building', id: BuildingId.Sawmill }, { kind: 'good', id: GoodId.Engines }],
  4: [{ kind: 'building', id: BuildingId.TextileMill }, { kind: 'building', id: BuildingId.FurnitureWorkshop }],
  5: [{ kind: 'building', id: BuildingId.ToolWorkshop }, { kind: 'building', id: BuildingId.ArmsFoundry }, { kind: 'building', id: BuildingId.OilWell }],
  6: [{ kind: 'building', id: BuildingId.SteelFoundry }, { kind: 'good', id: GoodId.Steel }, { kind: 'good', id: GoodId.Grain }],
  7: [{ kind: 'building', id: BuildingId.PaperMill }, { kind: 'building', id: BuildingId.OilWell }, { kind: 'good', id: GoodId.Paper }],
  8: [{ kind: 'building', id: BuildingId.PowerPlant }, { kind: 'good', id: GoodId.Electricity }, { kind: 'building', id: BuildingId.SteelFoundry }],
  9: [{ kind: 'building', id: BuildingId.PrecisionGuild }, { kind: 'building', id: BuildingId.ArmsFoundry }, { kind: 'good', id: GoodId.Electricity }],
  // Logistics & Commerce (10..19)
  10: [{ kind: 'ui', name: 'trade', tag: '+' }, { kind: 'ui', name: 'treasury' }],
  11: [{ kind: 'building', id: BuildingId.RoadDepot }, { kind: 'building', id: BuildingId.Warehouse }],
  12: [{ kind: 'building', id: BuildingId.CanalLock }, { kind: 'ui', name: 'access', tag: '+' }],
  13: [{ kind: 'building', id: BuildingId.UrbanMarket }, { kind: 'building', id: BuildingId.TradeCompany }],
  14: [{ kind: 'building', id: BuildingId.BankExchange }, { kind: 'ui', name: 'debt', tag: '−' }],
  15: [{ kind: 'building', id: BuildingId.PortDock }, { kind: 'ui', name: 'trade', tag: '+' }],
  16: [{ kind: 'building', id: BuildingId.RailDepot, tag: '+36' }, { kind: 'ui', name: 'access' }],
  17: [{ kind: 'building', id: BuildingId.BankExchange }, { kind: 'building', id: BuildingId.Warehouse }],
  18: [{ kind: 'building', id: BuildingId.RailDepot }, { kind: 'building', id: BuildingId.TradeCompany }],
  19: [{ kind: 'building', id: BuildingId.PortDock }, { kind: 'building', id: BuildingId.RoadDepot }, { kind: 'good', id: GoodId.Oil }],
  // Statecraft & Society (20..29)
  20: [{ kind: 'ui', name: 'tax', tag: '+' }, { kind: 'ui', name: 'control' }],
  21: [{ kind: 'ui', name: 'literacy', tag: '+' }, { kind: 'good', id: GoodId.Paper }],
  22: [{ kind: 'building', id: BuildingId.AdminCenter }, { kind: 'ui', name: 'control', tag: '+' }],
  23: [{ kind: 'building', id: BuildingId.University }, { kind: 'building', id: BuildingId.PressHospital }],
  24: [{ kind: 'ui', name: 'legitimacy', tag: '+' }, { kind: 'ui', name: 'envoys', tag: '+1' }],
  25: [{ kind: 'ui', name: 'control', tag: '+' }, { kind: 'ui', name: 'cabinet', tag: '+' }],
  26: [{ kind: 'ui', name: 'radicals', tag: '−' }, { kind: 'ui', name: 'loyalists', tag: '+' }],
  27: [{ kind: 'building', id: BuildingId.University }, { kind: 'building', id: BuildingId.AdminCenter }],
  28: [{ kind: 'building', id: BuildingId.PressHospital }, { kind: 'ui', name: 'legitimacy', tag: '+' }],
  29: [{ kind: 'ui', name: 'sol', tag: '+' }, { kind: 'ui', name: 'radicals', tag: '−' }],
};

function renderTechChip(chip: TechChipSpec, key: string, iconSize = 20, detail = false) {
  return (
    <span key={key} className={`tech-unlock-pip ${detail ? 'is-detail' : ''}`}>
      {chip.kind === 'building' ? (
        <BuildingIcon buildingId={chip.id} size={iconSize} />
      ) : chip.kind === 'good' ? (
        <GoodIcon goodId={chip.id} size={iconSize} />
      ) : (
        <UiIcon name={chip.name} size={Math.max(14, iconSize - 2)} />
      )}
      {chip.tag ? <span className="num">{chip.tag}</span> : null}
    </span>
  );
}

function fmtEtaMonths(remainingCost: number, monthlyRate: number): string {
  if (remainingCost <= 0) return 'Done';
  const rate = Math.max(0.25, monthlyRate);
  const months = Math.max(1, Math.ceil(remainingCost / rate));
  if (months < 12) return `~${months} mo`;
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  return rem > 0 ? `~${yrs}y ${rem}m` : `~${yrs}y`;
}

/**
 * Explicit top-to-bottom slot ordering inside 2-node (branch, era) cells
 * chosen to keep prerequisite wires planar and virtually crossing-free.
 */
const CELL_NODE_ORDER: Readonly<Record<string, readonly number[]>> = {
  'production:0': [0, 1],
  'production:1': [2],
  'production:2': [3, 4],
  'production:3': [5],
  'production:4': [6, 7],
  'production:5': [8],
  'production:6': [9],
  'logistics:0': [10, 11],
  'logistics:1': [13, 12],
  'logistics:2': [14],
  'logistics:3': [15, 16],
  'logistics:4': [17],
  'logistics:5': [18],
  'logistics:6': [19],
  'statecraft:0': [20, 21],
  'statecraft:1': [22],
  'statecraft:2': [24, 23],
  'statecraft:3': [25],
  'statecraft:4': [26, 27],
  'statecraft:5': [28],
  'statecraft:6': [29],
};

// Normalized 1000 x 600 coordinate space shared pixel-for-pixel by SVG paths and HTML cards
const BOARD_W = 1000;
const BOARD_H = 600;
const RAIL_W = 82;
const COL_W = (BOARD_W - RAIL_W) / 7; // 131.14
const CARD_W = 122;
const CARD_PAD_X = (COL_W - CARD_W) / 2;
const LANE_H = BOARD_H / 3; // 200
const CARD_H = 94;

interface NodePos {
  node: TechNodeDef;
  branchIdx: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  slotCount: number;
  slotIdx: number;
}

interface TechEdge {
  from: NodePos;
  to: NodePos;
  crossBranch: boolean;
  sameEra: boolean;
  d: string;
}

function buildGraphLayout(): { positions: Map<number, NodePos>; edges: TechEdge[] } {
  const positions = new Map<number, NodePos>();

  BRANCHES.forEach((br, branchIdx) => {
    const laneTop = branchIdx * LANE_H;
    for (let era = 0; era < 7; era++) {
      const key = `${br.id}:${era}`;
      const ids = CELL_NODE_ORDER[key] ?? [];
      const x = RAIL_W + era * COL_W + CARD_PAD_X;
      ids.forEach((id, slotIdx) => {
        const node = TECH_TREE[id];
        if (!node) return;
        const y =
          ids.length === 1
            ? laneTop + (LANE_H - CARD_H) / 2
            : slotIdx === 0
              ? laneTop + 3
              : laneTop + LANE_H - CARD_H - 3;
        positions.set(id, {
          node,
          branchIdx,
          x,
          y,
          w: CARD_W,
          h: CARD_H,
          cx: x + CARD_W / 2,
          cy: y + CARD_H / 2,
          slotCount: ids.length,
          slotIdx,
        });
      });
    }
  });

  const edges: TechEdge[] = [];
  for (const node of TECH_TREE) {
    const to = positions.get(node.id);
    if (!to) continue;
    for (const pId of node.prereqs) {
      if (pId < 0) continue;
      const from = positions.get(pId);
      if (!from) continue;

      const crossBranch = from.branchIdx !== to.branchIdx;
      const sameEra = from.node.era === to.node.era;
      let d: string;

      if (sameEra && !crossBranch) {
        const x1 = from.cx;
        const y1 = from.y + from.h;
        const x2 = to.cx;
        const y2 = to.y - 2;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (sameEra && crossBranch) {
        const x1 = from.x + from.w;
        const y1 = from.cy + 14;
        const x2 = to.x - 3;
        const y2 = to.cy - 10;
        const bulgeRight = from.x + from.w + 11;
        const midY = (y1 + y2) / 2;
        const bulgeLeft = to.x - 13;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${bulgeRight.toFixed(1)} ${(y1 + 26).toFixed(1)}, ${bulgeRight.toFixed(1)} ${midY.toFixed(1)}, ${((x1 + x2) / 2).toFixed(1)} ${midY.toFixed(1)} S ${bulgeLeft.toFixed(1)} ${(y2 - 26).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (crossBranch) {
        const x1 = from.x + from.w;
        const y1 = from.cy + 16;
        const x2 = to.x - 3;
        const y2 = to.cy - 14;
        const dx = Math.max(22, (x2 - x1) * 0.55);
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (to.node.era - from.node.era >= 2) {
        const x1 = from.x + from.w;
        const y1 = from.cy;
        const x2 = to.x - 3;
        const y2 = to.cy;
        const laneCenter = from.branchIdx * LANE_H + LANE_H / 2;
        const avgY = (y1 + y2) / 2;
        const bow = avgY < laneCenter ? -24 : 24;
        const c1x = x1 + (x2 - x1) * 0.34;
        const c2x = x1 + (x2 - x1) * 0.66;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${(y1 + bow).toFixed(1)}, ${c2x.toFixed(1)} ${(y2 + bow).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else {
        const x1 = from.x + from.w;
        const y1 = from.cy;
        const x2 = to.x - 3;
        const y2 = to.cy;
        const dx = Math.max(14, (x2 - x1) * 0.52);
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      }

      edges.push({ from, to, crossBranch, sameEra, d });
    }
  }

  return { positions, edges };
}

export const TechTreePanel = memo(function TechTreePanel() {
  const techView = useStoreSlice((s) => s.techTreeView);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const [selectedId, setSelectedId] = useState<number>(0);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  const layout = useMemo(() => buildGraphLayout(), []);

  const statusById = useMemo(
    () => new Map((techView?.nodes ?? []).map((n) => [n.techId, n])),
    [techView],
  );
  const unlockedMask = techView?.unlockedMask ?? 0;
  const activeId = techView?.activeTechId ?? -1;

  const isUnlocked = (id: number) =>
    statusById.get(id)?.unlocked ?? ((unlockedMask >>> id) & 1) === 1;

  const isAvailable = (id: number) => {
    const st = statusById.get(id);
    if (st) return st.available;
    if (isUnlocked(id)) return false;
    const def = TECH_TREE[id];
    return def.prereqs.every((p) => p < 0 || isUnlocked(p));
  };

  const activeDef = activeId >= 0 ? TECH_TREE[activeId] : null;
  const activeStatus = activeId >= 0 ? statusById.get(activeId) : null;
  const focusId = hoveredId ?? (activeId >= 0 && selectedId === 0 && !hoveredId ? activeId : selectedId);
  const inspectedDef = TECH_TREE[focusId] ?? TECH_TREE[0];
  const inspectedBranch = BRANCHES[inspectedDef.branchId] ?? BRANCHES[0];
  const inspectedUnlocked = isUnlocked(inspectedDef.id);
  const inspectedActive = activeId === inspectedDef.id;
  const inspectedAvail = isAvailable(inspectedDef.id);
  const inspectedPrereqs = inspectedDef.prereqs.filter((p) => p >= 0);

  const currentEraLevel = Math.min(
    TECH_ERAS.length - 1,
    techView?.techLevel ?? country?.techLevel ?? 0,
  );
  const era = TECH_ERAS[currentEraLevel];
  const totalUnlocked = TECH_TREE.reduce((acc, t) => acc + (isUnlocked(t.id) ? 1 : 0), 0);
  const innovationRate = techView?.innovationWeekly ?? country?.innovation ?? 1;
  const activeEta = activeDef
    ? fmtEtaMonths(Math.max(0, activeDef.cost - (techView?.currentPoints ?? 0)), innovationRate)
    : null;
  const inspectedEta = fmtEtaMonths(
    inspectedActive
      ? Math.max(0, inspectedDef.cost - (techView?.currentPoints ?? 0))
      : inspectedDef.cost,
    innovationRate,
  );

  return (
    <div className="tech-folio-root">
      {/* Top Compact Research Status + Hovered/Selected Tech Inspector */}
      <div className="tech-top-grid">
        {/* Active Research Card */}
        <div className="card card-brass tech-status-card">
          <div className="row-between u-gap-2">
            <div className="u-min-w-0">
              <div className="section-label tech-status-kicker">
                <UiIcon name="literacy" size={14} />
                <span>Active Research · {ERA_COLUMNS[era.level]?.shortName ?? `Era ${era.level}`}</span>
              </div>
              <strong className="tech-status-title">
                <span className="tech-hero-badge is-sm">
                  {activeDef ? <TechIcon techId={activeDef.id} size={34} /> : <UiIcon name="info" size={26} />}
                </span>
                <span className="u-trunc">{activeDef ? activeDef.name : 'No Active Research'}</span>
              </strong>
            </div>
            <div className="row-center u-gap-1 u-shrink-0">
              <span className="badge num">{totalUnlocked} / 30 Techs</span>
              <span className="badge badge-brass num">
                +{innovationRate.toFixed(2)}/mo
              </span>
            </div>
          </div>

          {activeDef ? (
            <div>
              <div className="row-between num tech-status-sub">
                <span className="u-trunc">{activeDef.unlockSummary}</span>
                <span className="u-shrink-0">
                  {Math.round((activeStatus?.progress ?? 0) * 100)}% · {activeEta}
                </span>
              </div>
              <div className="meter tech-meter-md">
                <div
                  className="meter-fill tech-meter-fill-brass"
                  style={{
                    width: `${Math.max(3, Math.min(100, (activeStatus?.progress ?? 0) * 100))}%`,
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="muted u-fs-sm">
              Click any highlighted technology below to begin researching.
            </div>
          )}
        </div>

        {/* Focused Technology Detail Inspector */}
        <div className={`card tech-detail-card branch-${inspectedBranch.id}`}>
          <div className="row-between u-gap-2">
            <div className="row-center u-gap-2 u-min-w-0">
              <span className="tech-hero-badge">
                <TechIcon techId={inspectedDef.id} size={44} />
              </span>
              <strong className="tech-status-title u-trunc">{inspectedDef.name}</strong>
              <span className={`badge tech-branch-pill branch-${inspectedBranch.id}`}>
                <TechDisciplineIcon branch={inspectedBranch.id} size={18} />
                <span>{inspectedBranch.shortLabel}</span>
              </span>
              <span className="badge num u-shrink-0">
                {ERA_COLUMNS[inspectedDef.era]?.shortName ?? `E${inspectedDef.era}`} · {inspectedDef.cost} pts · {inspectedEta}
              </span>
            </div>

            <div className="row-center u-gap-1 u-shrink-0">
              {inspectedUnlocked ? (
                <span className="badge badge-sage u-row u-gap-1">
                  <UiIcon name="check" size={11} />
                  <span>Researched</span>
                </span>
              ) : inspectedActive ? (
                <span className="badge badge-brass num">
                  Researching {Math.round((statusById.get(inspectedDef.id)?.progress ?? 0) * 100)}%
                </span>
              ) : inspectedAvail ? (
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => selectTech(inspectedDef.id)}
                >
                  Research Now →
                </button>
              ) : (
                <span className="badge u-row u-gap-1">
                  <UiIcon name="lock" size={11} />
                  <span>Locked</span>
                </span>
              )}
            </div>
          </div>

          <div className="row-between tech-detail-meta">
            <div className="row-center tech-detail-effects">
              {(TECH_VISUAL_CHIPS[inspectedDef.id] ?? []).map((chip, idx) =>
                renderTechChip(chip, `det-${inspectedDef.id}-${idx}`, 28, true),
              )}
              <span className="muted u-trunc">{inspectedDef.unlockSummary}</span>
              {inspectedDef.effects?.map((eff) => (
                <span key={eff} className="badge badge-sage u-fs-xs">
                  {eff}
                </span>
              ))}
            </div>
            <div className="row-center u-gap-1 u-shrink-0">
              <span className="tech-prereq-label">Prereqs:</span>
              {inspectedPrereqs.length === 0 ? (
                <span className="badge u-fs-xs">Foundational</span>
              ) : (
                inspectedPrereqs.map((pid) => {
                  const pDef = TECH_TREE[pid];
                  const met = isUnlocked(pid);
                  return (
                    <span
                      key={pid}
                      className={`badge u-fs-xs u-row u-gap-1 ${met ? 'badge-sage' : 'badge-terracotta'}`}
                    >
                      <UiIcon name={met ? 'check' : 'cross'} size={10} />
                      <span>{pDef?.name}</span>
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Full-Screen Interactive SVG Tech Tree Board (Zero Scroll) */}
      <div className="tech-board-stage">
        {/* Era Column Header Strip */}
        <div className="tech-era-strip">
          <div className="tech-era-corner">
            <UiIcon name="literacy" size={11} />
            <span>Era</span>
          </div>
          {ERA_COLUMNS.map((col) => {
            const isCurr = col.era === currentEraLevel;
            return (
              <div
                key={col.era}
                className={`tech-era-col ${isCurr ? 'is-current' : ''}`}
              >
                <span>{col.shortName}</span>
                <span className="tech-era-sep">·</span>
                <span className="num tech-era-year">{col.year}</span>
              </div>
            );
          })}
        </div>

        {/* 3-Swimlane Interactive Graph Stage */}
        <div className="tech-stage-canvas">
          {/* Background Era Column Gridlines */}
          {ERA_COLUMNS.map((col) => (
            <div
              key={`bg-col-${col.era}`}
              aria-hidden="true"
              className={`tech-col-bg ${col.era === 6 ? 'is-last' : ''} ${
                col.era === currentEraLevel ? 'is-current' : col.era % 2 === 1 ? 'is-alt' : ''
              }`}
              style={{
                left: `${((RAIL_W + col.era * COL_W) / BOARD_W) * 100}%`,
                width: `${(COL_W / BOARD_W) * 100}%`,
              }}
            />
          ))}

          {/* 3 Horizontal Branch Swimlane Bands + Left Label Rails */}
          {BRANCHES.map((br, idx) => {
            const laneCount = TECH_TREE.filter((t) => t.branch === br.id && isUnlocked(t.id)).length;
            return (
              <div
                key={`lane-${br.id}`}
                className={`tech-lane-band branch-${br.id} ${idx === 2 ? 'is-last' : ''}`}
              >
                <div className={`tech-lane-rail branch-${br.id}`}>
                  <span className="tech-lane-icon-box">
                    <TechDisciplineIcon branch={br.id} size={26} />
                  </span>
                  <span className="tech-lane-title">{br.label}</span>
                  <span className="badge num tech-lane-count">{laneCount}/10</span>
                </div>
              </div>
            );
          })}

          {/* SVG Prerequisite Bezier Connectors Layer */}
          <svg
            viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="tech-edges-svg"
          >
            <defs>
              <marker id="tech-arrow-done" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--tech-edge-done)" />
              </marker>
              <marker id="tech-arrow-avail" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--tech-edge-avail)" />
              </marker>
              <marker id="tech-arrow-lock" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--tech-edge-lock)" />
              </marker>
              <marker id="tech-arrow-hi" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--tech-edge-hi)" />
              </marker>
            </defs>

            {layout.edges.map((edge) => {
              const fromUnlocked = isUnlocked(edge.from.node.id);
              const toUnlocked = isUnlocked(edge.to.node.id);
              const toActiveOrAvail =
                activeId === edge.to.node.id || isAvailable(edge.to.node.id);
              const isHighlighted =
                edge.from.node.id === focusId || edge.to.node.id === focusId;

              let edgeCls = 'edge-lock';
              let marker = 'url(#tech-arrow-lock)';
              if (fromUnlocked && toUnlocked) {
                edgeCls = 'edge-done';
                marker = 'url(#tech-arrow-done)';
              } else if (fromUnlocked && toActiveOrAvail) {
                edgeCls = 'edge-avail';
                marker = 'url(#tech-arrow-avail)';
              }
              if (isHighlighted) {
                edgeCls = fromUnlocked && toUnlocked ? 'edge-hi-done' : 'edge-hi';
                marker = fromUnlocked && toUnlocked ? 'url(#tech-arrow-done)' : 'url(#tech-arrow-hi)';
              }

              return (
                <path
                  key={`${edge.from.node.id}-${edge.to.node.id}`}
                  d={edge.d}
                  className={`tech-edge-path ${edgeCls}`}
                  strokeWidth={isHighlighted ? 2.6 : edge.crossBranch ? 1.9 : 1.8}
                  strokeDasharray={edge.crossBranch ? '6 4' : undefined}
                  markerEnd={marker}
                />
              );
            })}
          </svg>

          {/* 30 Interactive Technology Node Cards */}
          {TECH_TREE.map((node) => {
            const pos = layout.positions.get(node.id);
            if (!pos) return null;
            const br = BRANCHES[node.branchId] ?? BRANCHES[0];
            const unlocked = isUnlocked(node.id);
            const active = activeId === node.id;
            const avail = isAvailable(node.id);
            const st = statusById.get(node.id);
            const pct = Math.round((st?.progress ?? 0) * 100);
            const isFocused = focusId === node.id;
            const isRelated =
              inspectedDef.prereqs.includes(node.id) || node.prereqs.includes(inspectedDef.id);
            const chips = TECH_VISUAL_CHIPS[node.id] ?? [];

            const stateCls = unlocked
              ? 'unlocked'
              : active
                ? 'active'
                : avail
                  ? 'available'
                  : 'locked';

            return (
              <button
                key={node.id}
                type="button"
                className={`tech-node-card branch-${br.id} ${stateCls} ${
                  isFocused ? 'is-focused' : isRelated ? 'is-related' : ''
                }`}
                onMouseEnter={() => setHoveredId(node.id)}
                onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                onClick={() => {
                  setSelectedId(node.id);
                  if (avail && !unlocked && !active) {
                    selectTech(node.id);
                  }
                }}
                title={`${node.name} (Era ${node.era}, Cost ${node.cost}) — ${node.unlockSummary}`}
                style={{
                  left: `${(pos.x / BOARD_W) * 100}%`,
                  top: `${(pos.y / BOARD_H) * 100}%`,
                  width: `${(pos.w / BOARD_W) * 100}%`,
                  height: `${(pos.h / BOARD_H) * 100}%`,
                }}
              >
                <div className="tech-node-head">
                  <span className="tech-node-icon">
                    <TechIcon techId={node.id} size={32} />
                  </span>
                  <div className="tech-node-title">{node.name}</div>
                </div>

                {chips.length > 0 && (
                  <div className="tech-node-unlocks">
                    {chips.slice(0, 3).map((chip, idx) => renderTechChip(chip, `${node.id}-${idx}`, 22, false))}
                  </div>
                )}

                {active && (
                  <div className="meter tech-meter-sm">
                    <div
                      className="meter-fill tech-meter-fill-brass"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                )}

                <div className="row-between tech-node-foot">
                  <span className="num tech-node-eta">
                    {fmtEtaMonths(node.cost, innovationRate)}
                  </span>
                  {unlocked ? (
                    <span className="pos tech-node-status">
                      <UiIcon name="check" size={10} />
                      <span>Done</span>
                    </span>
                  ) : active ? (
                    <span className="warn-txt num tech-node-status">{pct}%</span>
                  ) : avail ? (
                    <span className={`tech-node-status is-ready-${br.id}`}>Ready</span>
                  ) : (
                    <span className="tech-node-status is-locked num">
                      <UiIcon name="lock" size={9} />
                      <span>{node.cost}</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
