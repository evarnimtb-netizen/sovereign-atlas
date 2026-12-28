import { memo, useMemo, useState } from 'react';
import { TECH_TREE, type TechBranch, type TechNodeDef } from '../data/techTree.ts';
import { TECH_ERAS } from '../data/politics.ts';
import { selectTech, useStoreSlice } from '../store/gameStore.ts';

const BRANCHES: readonly {
  id: TechBranch;
  label: string;
  shortLabel: string;
  color: string;
  tint: string;
}[] = [
  {
    id: 'production',
    label: 'Production',
    shortLabel: 'Production',
    color: 'var(--oxblood)',
    tint: 'rgba(140, 36, 29, 0.055)',
  },
  {
    id: 'logistics',
    label: 'Logistics & Commerce',
    shortLabel: 'Logistics & Commerce',
    color: 'var(--indigo)',
    tint: 'rgba(31, 76, 102, 0.055)',
  },
  {
    id: 'statecraft',
    label: 'Statecraft & Society',
    shortLabel: 'Statecraft & Society',
    color: 'var(--plum)',
    tint: 'rgba(91, 52, 92, 0.055)',
  },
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
const CARD_W = 112;
const CARD_PAD_X = (COL_W - CARD_W) / 2;
const LANE_H = BOARD_H / 3; // 200
const CARD_H = 76;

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
              ? laneTop + 14
              : laneTop + LANE_H - CARD_H - 14;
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
        // Vertical connector inside a 2-node cell (top card -> bottom card)
        const x1 = from.cx;
        const y1 = from.y + from.h;
        const x2 = to.cx;
        const y2 = to.y - 2;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (sameEra && crossBranch) {
        // Cross-branch same-era connector (e.g. 5 -> 16): exit right-bottom and curve cleanly down-left
        const x1 = from.x + from.w;
        const y1 = from.cy + 14;
        const x2 = to.x - 3;
        const y2 = to.cy - 10;
        const bulgeRight = from.x + from.w + 13;
        const midY = (y1 + y2) / 2;
        const bulgeLeft = to.x - 15;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${bulgeRight.toFixed(1)} ${(y1 + 26).toFixed(1)}, ${bulgeRight.toFixed(1)} ${midY.toFixed(1)}, ${((x1 + x2) / 2).toFixed(1)} ${midY.toFixed(1)} S ${bulgeLeft.toFixed(1)} ${(y2 - 26).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (crossBranch) {
        // Cross-branch forward connector (e.g. 3 -> 15, 8 -> 19)
        const x1 = from.x + from.w;
        const y1 = from.cy + 16;
        const x2 = to.x - 3;
        const y2 = to.cy - 14;
        const dx = Math.max(24, (x2 - x1) * 0.55);
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (to.node.era - from.node.era >= 2) {
        // Multi-era span inside same branch: bow slightly outward so it glides past mid-era cards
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
        // Standard adjacent-era smooth cubic Bezier
        const x1 = from.x + from.w;
        const y1 = from.cy;
        const x2 = to.x - 3;
        const y2 = to.cy;
        const dx = Math.max(16, (x2 - x1) * 0.52);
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
    <div
      className="tech-folio-root"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        gap: 8,
        overflow: 'hidden',
      }}
    >
      {/* Top Compact Research Status + Hovered/Selected Tech Inspector */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1.65fr',
          gap: 8,
          flexShrink: 0,
        }}
      >
        {/* Active Research Card */}
        <div
          className="card card-brass"
          style={{
            padding: '7px 10px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 4,
          }}
        >
          <div className="row-between">
            <div style={{ minWidth: 0 }}>
              <div className="section-label" style={{ margin: 0, fontSize: 9.5 }}>
                Active Research · {ERA_COLUMNS[era.level]?.shortName ?? `Era ${era.level}`}
              </div>
              <strong
                style={{
                  fontSize: 14,
                  fontFamily: 'var(--font-display)',
                  display: 'block',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeDef ? activeDef.name : 'No Active Research'}
              </strong>
            </div>
            <div className="row-center" style={{ gap: 4, flexShrink: 0 }}>
              <span className="badge num">{totalUnlocked}/30</span>
              <span className="badge badge-brass num">
                +{innovationRate.toFixed(2)}/mo
              </span>
            </div>
          </div>

          {activeDef ? (
            <div>
              <div className="row-between muted num" style={{ fontSize: 10, marginBottom: 3 }}>
                <span
                  style={{
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeDef.unlockSummary}
                </span>
                <span style={{ flexShrink: 0 }}>
                  {Math.round((activeStatus?.progress ?? 0) * 100)}% · {activeEta}
                </span>
              </div>
              <div className="meter" style={{ height: 6 }}>
                <div
                  className="meter-fill"
                  style={{
                    width: `${Math.max(3, Math.min(100, (activeStatus?.progress ?? 0) * 100))}%`,
                    background: '#9d7738',
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 10.5 }}>
              Click any highlighted technology below to begin researching.
            </div>
          )}
        </div>

        {/* Focused Technology Detail Inspector */}
        <div
          className="card"
          style={{
            padding: '7px 10px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 4,
            borderLeft: `3px solid ${inspectedBranch.color}`,
          }}
        >
          <div className="row-between" style={{ gap: 6 }}>
            <div className="row-center" style={{ gap: 6, minWidth: 0 }}>
              <strong
                style={{
                  fontSize: 14,
                  fontFamily: 'var(--font-display)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {inspectedDef.name}
              </strong>
              <span
                className="badge"
                style={{
                  borderColor: inspectedBranch.color,
                  color: inspectedBranch.color,
                  flexShrink: 0,
                }}
              >
                {inspectedBranch.shortLabel}
              </span>
              <span className="badge num" style={{ flexShrink: 0 }}>
                {ERA_COLUMNS[inspectedDef.era]?.shortName ?? `E${inspectedDef.era}`} · {inspectedDef.cost} pts · {inspectedEta}
              </span>
            </div>

            <div className="row-center" style={{ gap: 5, flexShrink: 0 }}>
              {inspectedUnlocked ? (
                <span className="badge badge-sage">✓ Researched</span>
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
                <span className="badge">🔒 Locked</span>
              )}
            </div>
          </div>

          <div
            className="row-between"
            style={{ gap: 8, fontSize: 10.5, alignItems: 'center', flexWrap: 'wrap' }}
          >
            <div className="row-center" style={{ gap: 4, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
              <span
                className="muted"
                style={{
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {inspectedDef.unlockSummary}
              </span>
              {inspectedDef.effects?.map((eff) => (
                <span key={eff} className="badge badge-sage" style={{ fontSize: 9.5 }}>
                  {eff}
                </span>
              ))}
            </div>
            <div className="row-center" style={{ gap: 4, flexShrink: 0 }}>
              <span className="dim" style={{ fontSize: 9.5, textTransform: 'uppercase' }}>
                Prereqs:
              </span>
              {inspectedPrereqs.length === 0 ? (
                <span className="badge" style={{ fontSize: 9.5 }}>
                  Foundational
                </span>
              ) : (
                inspectedPrereqs.map((pid) => {
                  const pDef = TECH_TREE[pid];
                  const met = isUnlocked(pid);
                  return (
                    <span
                      key={pid}
                      className={`badge ${met ? 'badge-sage' : 'badge-terracotta'}`}
                      style={{ fontSize: 9.5 }}
                    >
                      {met ? '✓' : '✗'} {pDef?.name}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Full-Screen Interactive SVG Tech Tree Board (Zero Scroll) */}
      <div
        className="tech-board-stage"
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          borderRadius: 'var(--radius-xs)',
          border: '1.5px solid var(--parchment-line)',
          background: 'var(--parchment-well)',
          boxShadow: 'inset 0 1px 4px rgba(42, 31, 22, 0.14)',
        }}
      >
        {/* Era Column Header Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `${((RAIL_W / BOARD_W) * 100).toFixed(3)}% repeat(7, 1fr)`,
            height: 26,
            flexShrink: 0,
            borderBottom: '1.5px solid var(--brass)',
            background: 'var(--parchment-mid)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: 'var(--ink-muted)',
              borderRight: '1px solid var(--parchment-line)',
            }}
          >
            Era
          </div>
          {ERA_COLUMNS.map((col) => {
            const isCurr = col.era === currentEraLevel;
            return (
              <div
                key={col.era}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 700,
                  color: isCurr ? 'var(--ink)' : 'var(--ink-muted)',
                  background: isCurr ? 'var(--sovereign-bg)' : undefined,
                  borderRight: col.era < 6 ? '1px solid rgba(74, 53, 36, 0.16)' : undefined,
                  borderBottom: isCurr ? '2px solid var(--brass-dark)' : undefined,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  padding: '0 3px',
                }}
              >
                <span>{col.shortName}</span>
                <span style={{ opacity: 0.5 }}>·</span>
                <span className="num" style={{ opacity: 0.8 }}>{col.year}</span>
              </div>
            );
          })}
        </div>

        {/* 3-Swimlane Interactive Graph Stage */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            minHeight: 0,
            width: '100%',
            overflow: 'hidden',
          }}
        >
          {/* Background Era Column Gridlines */}
          {ERA_COLUMNS.map((col) => (
            <div
              key={`bg-col-${col.era}`}
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${((RAIL_W + col.era * COL_W) / BOARD_W) * 100}%`,
                width: `${(COL_W / BOARD_W) * 100}%`,
                borderRight: col.era < 6 ? '1px dashed rgba(74, 53, 36, 0.13)' : undefined,
                background:
                  col.era === currentEraLevel
                    ? 'rgba(157, 119, 56, 0.065)'
                    : col.era % 2 === 1
                      ? 'rgba(74, 53, 36, 0.025)'
                      : 'transparent',
                pointerEvents: 'none',
              }}
            />
          ))}

          {/* 3 Horizontal Branch Swimlane Bands + Left Label Rails */}
          {BRANCHES.map((br, idx) => {
            const laneCount = TECH_TREE.filter((t) => t.branch === br.id && isUnlocked(t.id)).length;
            return (
              <div
                key={`lane-${br.id}`}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${(idx / 3) * 100}%`,
                  height: `${100 / 3}%`,
                  background: br.tint,
                  borderBottom: idx < 2 ? '1px solid rgba(74, 53, 36, 0.22)' : undefined,
                  pointerEvents: 'none',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${(RAIL_W / BOARD_W) * 100}%`,
                    borderRight: '1.5px solid var(--parchment-line)',
                    borderLeft: `4px solid ${br.color}`,
                    background: 'var(--parchment-bright)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    padding: '4px 5px',
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 12,
                      fontWeight: 700,
                      color: br.color,
                      lineHeight: 1.12,
                    }}
                  >
                    {br.label}
                  </span>
                  <span
                    className="badge num"
                    style={{
                      fontSize: 9.5,
                      padding: '1px 5px',
                      borderColor: br.color,
                      color: br.color,
                    }}
                  >
                    {laneCount}/10
                  </span>
                </div>
              </div>
            );
          })}

          {/* SVG Prerequisite Bezier Connectors Layer */}
          <svg
            viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              overflow: 'visible',
            }}
          >
            <defs>
              <marker
                id="tech-arrow-done"
                viewBox="0 0 8 8"
                refX="6"
                refY="4"
                markerWidth="5"
                markerHeight="5"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#1f5937" />
              </marker>
              <marker
                id="tech-arrow-avail"
                viewBox="0 0 8 8"
                refX="6"
                refY="4"
                markerWidth="5"
                markerHeight="5"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#9d7738" />
              </marker>
              <marker
                id="tech-arrow-lock"
                viewBox="0 0 8 8"
                refX="6"
                refY="4"
                markerWidth="5"
                markerHeight="5"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="rgba(74, 53, 36, 0.42)" />
              </marker>
              <marker
                id="tech-arrow-hi"
                viewBox="0 0 8 8"
                refX="6"
                refY="4"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#7a5419" />
              </marker>
            </defs>

            {layout.edges.map((edge) => {
              const fromUnlocked = isUnlocked(edge.from.node.id);
              const toUnlocked = isUnlocked(edge.to.node.id);
              const toActiveOrAvail =
                activeId === edge.to.node.id || isAvailable(edge.to.node.id);
              const isHighlighted =
                edge.from.node.id === focusId || edge.to.node.id === focusId;

              let stroke = 'rgba(74, 53, 36, 0.34)';
              let marker = 'url(#tech-arrow-lock)';
              if (fromUnlocked && toUnlocked) {
                stroke = '#1f5937';
                marker = 'url(#tech-arrow-done)';
              } else if (fromUnlocked && toActiveOrAvail) {
                stroke = '#9d7738';
                marker = 'url(#tech-arrow-avail)';
              }
              if (isHighlighted) {
                stroke = fromUnlocked && toUnlocked ? '#1f5937' : '#7a5419';
                marker = fromUnlocked && toUnlocked ? 'url(#tech-arrow-done)' : 'url(#tech-arrow-hi)';
              }

              return (
                <path
                  key={`${edge.from.node.id}-${edge.to.node.id}`}
                  d={edge.d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isHighlighted ? 2.6 : edge.crossBranch ? 1.8 : 1.7}
                  strokeDasharray={edge.crossBranch ? '6 4' : undefined}
                  opacity={isHighlighted ? 1 : fromUnlocked ? 0.9 : 0.72}
                  vectorEffect="non-scaling-stroke"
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

            const cls = unlocked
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
                className={`tech-node-card ${cls}`}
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
                  position: 'absolute',
                  left: `${(pos.x / BOARD_W) * 100}%`,
                  top: `${(pos.y / BOARD_H) * 100}%`,
                  width: `${(pos.w / BOARD_W) * 100}%`,
                  height: `${(pos.h / BOARD_H) * 100}%`,
                  padding: '4px 6px',
                  justifyContent: 'space-between',
                  borderLeft: `3px solid ${unlocked ? '#1f5937' : active ? '#9d7738' : br.color}`,
                  outline: isFocused
                    ? '2px solid #7a5419'
                    : isRelated
                      ? '1.5px dashed rgba(122, 84, 25, 0.7)'
                      : undefined,
                  outlineOffset: 1,
                  cursor: 'pointer',
                  overflow: 'hidden',
                  zIndex: isFocused ? 5 : active ? 4 : 2,
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 10,
                    lineHeight: 1.12,
                    color: 'var(--ink)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {node.name}
                </div>

                <div
                  style={{
                    fontSize: 8.5,
                    lineHeight: 1.15,
                    color: 'var(--ink-muted)',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {node.unlockSummary}
                </div>

                {active && (
                  <div className="meter" style={{ height: 4, width: '100%' }}>
                    <div
                      className="meter-fill"
                      style={{ width: `${Math.max(4, pct)}%`, background: 'var(--brass)' }}
                    />
                  </div>
                )}

                <div
                  className="row-between"
                  style={{ width: '100%', gap: 2, fontSize: 8.5, lineHeight: 1.1 }}
                >
                  <span className="num" style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>
                    {fmtEtaMonths(node.cost, innovationRate)}
                  </span>
                  {unlocked ? (
                    <span className="pos" style={{ fontSize: 8.5, fontWeight: 700 }}>
                      ✓ Done
                    </span>
                  ) : active ? (
                    <span className="warn-txt num" style={{ fontSize: 8.5, fontWeight: 700 }}>
                      {pct}%
                    </span>
                  ) : avail ? (
                    <span style={{ color: br.color, fontWeight: 700, fontSize: 8.5 }}>
                      Ready
                    </span>
                  ) : (
                    <span style={{ color: 'var(--ink-muted)', fontSize: 8.5 }}>
                      🔒 {node.cost}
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
