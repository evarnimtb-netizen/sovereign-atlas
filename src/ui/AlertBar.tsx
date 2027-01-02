import { memo, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { BUILDINGS, type BuildingDef } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  fmtSignedMoney,
  isFullScreenDrawer,
  openGoodDetail,
  openPendingEvent,
  setActiveAlertPopover,
  setActiveDrawer,
  setLens,
  useStoreSlice,
} from '../store/gameStore.ts';
import { NestedTooltip } from './NestedTooltip.tsx';
import { GoodIcon, UiIcon } from './icons/index.tsx';

type AlertSeverity = 'critical' | 'warning' | 'info';
type AlertIconKind =
  | 'shortage'
  | 'access'
  | 'waste'
  | 'debt'
  | 'politics'
  | 'war'
  | 'tech'
  | 'legitimacy'
  | 'envoys'
  | 'construction'
  | 'activists'
  | 'crisis';

const SHORT_PRODUCER_NAMES: Readonly<Record<number, string>> = {
  0: 'Farm',
  1: 'Timber',
  2: 'Coal Mine',
  3: 'Iron Mine',
  4: 'Fiber',
  5: 'Oil Well',
  6: 'Sawmill',
  7: 'Textiles',
  8: 'Furniture',
  9: 'Tools',
  10: 'Steel',
  11: 'Paper',
  12: 'Luxury',
  13: 'Arms',
  14: 'Power',
  15: 'Roads',
  16: 'Port',
  17: 'Warehouse',
  18: 'Rail',
  19: 'Market',
  20: 'Bank',
  21: 'Trade Co.',
  22: 'Canal',
  23: 'Admin',
  24: 'University',
  25: 'Barracks',
  26: 'Press',
};

function findProducerBuilding(goodId: number, techLevel: number): BuildingDef | null {
  const direct = BUILDINGS.find(
    (b) => b.pms[0].techReq <= techLevel && b.pms[0].outputs.some((o) => o.goodId === goodId),
  );
  if (direct) return direct;
  return (
    BUILDINGS.find((b) =>
      b.pms.some((pm) => pm.techReq <= techLevel && pm.outputs.some((o) => o.goodId === goodId)),
    ) ?? null
  );
}

interface AlertDetailLine {
  label: string;
  value: string;
  tone?: 'pos' | 'neg' | 'warn' | 'muted';
  goodId?: number;
  quickActionLabel?: string;
  quickActionIsTrade?: boolean;
  onQuickAction?: () => void;
  onClick?: () => void;
}

interface AlertFlagData {
  key: string;
  title: string;
  summary: string;
  impact: string;
  severity: AlertSeverity;
  icon: AlertIconKind;
  count?: number;
  details: AlertDetailLine[];
  actionLabel: string;
  onAction: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  isGrand?: boolean;
  isPulsing?: boolean;
}

const SEVERITY_PALETTE: Readonly<
  Record<
    AlertSeverity,
    { top: string; bot: string; trim: string; border: string; badgeCls: string; label: string }
  >
> = {
  critical: {
    top: '#a92522',
    bot: '#6b1212',
    trim: '#e4bd5d',
    border: '#3e0c0c',
    badgeCls: 'badge-terracotta',
    label: 'Critical',
  },
  warning: {
    top: '#c89228',
    bot: '#865b12',
    trim: '#f4d98c',
    border: '#473009',
    badgeCls: 'badge-ochre',
    label: 'Warning',
  },
  info: {
    top: '#266b5e',
    bot: '#16453d',
    trim: '#e2c276',
    border: '#0d2b26',
    badgeCls: 'badge-sage',
    label: 'Notice',
  },
};

function AlertGlyph({ kind }: { kind: AlertIconKind }) {
  switch (kind) {
    case 'shortage': // Trade crate + price spike arrow
      return (
        <g fill="#fcf6e8">
          <rect x="4" y="9" width="10" height="8" rx="1" fill="none" stroke="#fcf6e8" strokeWidth="1.5" />
          <path d="M4 13h10M9 9v8" stroke="#fcf6e8" strokeWidth="1.1" />
          <path d="M13.5 8.5L16.5 3.5L19 7H16.8V10H15.2V7z" fill="#f7de90" />
        </g>
      );
    case 'access': // Compass / broken road link
      return (
        <g fill="none" stroke="#fcf6e8" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="10" cy="10" r="6.5" />
          <polygon points="10,5.2 11.7,10 10,14.8 8.3,10" fill="#f7de90" stroke="none" />
        </g>
      );
    case 'waste': // Cracked coin / leaking treasury
      return (
        <g fill="none" stroke="#fcf6e8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="10" cy="10" r="6.5" />
          <path d="M11 4.2L8.6 9.6L11.4 10.6L9 15.8" stroke="#f7de90" strokeWidth="1.6" />
        </g>
      );
    case 'debt': // Sovereign vault / debt alert
      return (
        <g fill="#fcf6e8">
          <circle cx="10" cy="10" r="6.8" fill="none" stroke="#fcf6e8" strokeWidth="1.5" />
          <rect x="9.1" y="5.6" width="1.8" height="5.4" rx="0.8" />
          <circle cx="10" cy="13.4" r="1.1" />
        </g>
      );
    case 'politics': // Law scroll & gavel
      return (
        <g fill="#fcf6e8">
          <path d="M5 4.5h8.5a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 14.5V6a1.5 1.5 0 0 1 1-1.5z" fill="none" stroke="#fcf6e8" strokeWidth="1.4" />
          <path d="M6.8 8h5.4M6.8 10.8h5.4M6.8 13.5h3.2" stroke="#f7de90" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      );
    case 'legitimacy': // Tilted crown
      return (
        <path
          d="M4.5 14.5h11v1.8h-11v-1.8zm0-1.5L3.2 7.5l3.8 2.6L10 5.4l3 4.7 3.8-2.6L15.5 13h-11z"
          fill="#fcf6e8"
        />
      );
    case 'tech': // Gear & spark
      return (
        <g fill="#fcf6e8">
          <circle cx="10" cy="10" r="3.4" fill="none" stroke="#fcf6e8" strokeWidth="2.1" />
          <path d="M9.1 3.5h1.8v2.2H9.1zM9.1 14.3h1.8v2.2H9.1zM3.5 9.1h2.2v1.8H3.5zM14.3 9.1h2.2v1.8h-2.2z" />
        </g>
      );
    case 'envoys': // Wax-sealed diplomatic dispatch
      return (
        <g fill="none" stroke="#fcf6e8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="5.5" width="13" height="9" rx="1.2" />
          <path d="M4 6.2L10 10.8L16 6.2" />
          <circle cx="10" cy="11.2" r="1.5" fill="#f7de90" stroke="none" />
        </g>
      );
    case 'construction': // Builder hammer & mason square
      return (
        <g fill="#fcf6e8">
          <path d="M4.5 15.5L11.5 8.5" stroke="#fcf6e8" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M9.5 5.5L14.5 10.5L16.5 8.5L11.5 3.5z" fill="#f7de90" />
        </g>
      );
    case 'activists': // Raised protest banner & flame
      return (
        <g fill="#fcf6e8">
          <path d="M5.5 4v12.5" stroke="#fcf6e8" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M6.3 4.6h9.2l-2 3.2 2 3.2H6.3z" fill="#f7de90" />
        </g>
      );
    case 'crisis': // Grand Sovereign Crisis sigil: cracked seal + lightning fracture
      return (
        <g>
          <polygon
            points="10,2.2 17.2,10 10,17.8 2.8,10"
            fill="rgba(42,10,10,0.45)"
            stroke="#f7de90"
            strokeWidth="1.35"
          />
          <path
            d="M10.8 4.4L7.2 10.6h2.8l-.8 5 3.6-6.2h-2.8z"
            fill="#ffe27a"
            stroke="#fcf6e8"
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
        </g>
      );
    case 'war': // Crossed sabers
    default:
      return (
        <path
          d="M4.6 5.8L5.8 4.6 10.8 9.6l4.6-4.6 1.2 1.2-4.6 4.6 2.7 2.7-1.2 1.2-2.7-2.7-2.7 2.7-1.2-1.2 2.7-2.7-5-5zm-.4 8.2l2.1-2.1 1.2 1.2-2.1 2.1-1.2-1.2z"
          fill="#fcf6e8"
        />
      );
  }
}

function HangingPennant({
  alert,
  isOpen,
  onToggle,
}: {
  alert: AlertFlagData;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const uid = useId().replace(/:/g, '');
  const pal = SEVERITY_PALETTE[alert.severity];
  const clipPath = 'M4,5 H34 V43 L19,34 L4,43 Z';

  return (
    <NestedTooltip
      content={{
        title: alert.title,
        value: pal.label,
        description: `${alert.summary} Click flag for details.`,
        rows: alert.details.slice(0, 4).map((d) => ({
          label: d.label,
          value: d.value,
          tone: d.tone ?? 'neutral',
        })),
      }}
    >
      <button
        type="button"
        className={`alert-pennant-btn ${alert.isGrand ? 'is-grand-crisis' : ''} ${alert.isPulsing ? 'is-pulse' : ''} ${isOpen ? 'is-open' : ''}`}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-label={`${alert.title}: ${alert.summary}`}
      >
        <svg viewBox="0 0 38 48" width={alert.isGrand ? 52 : 44} height={alert.isGrand ? 66 : 56} aria-hidden="true">
          <defs>
            <clipPath id={`ap-${uid}`}>
              <path d={clipPath} />
            </clipPath>
            <linearGradient id={`abg-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={pal.top} />
              <stop offset="100%" stopColor={pal.bot} />
            </linearGradient>
            <linearGradient id={`adr-${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#000000" stopOpacity="0.28" />
              <stop offset="22%" stopColor="#ffffff" stopOpacity="0.12" />
              <stop offset="50%" stopColor="#000000" stopOpacity="0.10" />
              <stop offset="78%" stopColor="#ffffff" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.30" />
            </linearGradient>
          </defs>

          {/* Top Brass Rod & Finials */}
          <rect x="2" y="1.6" width="34" height="3.2" rx="1.4" fill="#c79e51" stroke="#3c2612" strokeWidth="0.7" />
          <circle cx="2.2" cy="3.2" r="1.7" fill="#ebd084" stroke="#3c2612" strokeWidth="0.55" />
          <circle cx="35.8" cy="3.2" r="1.7" fill="#ebd084" stroke="#3c2612" strokeWidth="0.55" />

          {/* Swallowtail Heraldic Pennant Cloth */}
          <g clipPath={`url(#ap-${uid})`}>
            <rect x="4" y="5" width="30" height="39" fill={`url(#abg-${uid})`} />
            <rect x="4" y="5" width="30" height="39" fill={`url(#adr-${uid})`} />
            {/* Inner Gold Filigree Rule */}
            <path
              d="M6.4,7.2 H31.6 V39.2 L19,31.6 L6.4,39.2 Z"
              fill="none"
              stroke={pal.trim}
              strokeWidth="0.85"
              opacity="0.78"
            />
            {/* Centered Prominent Emblem */}
            <g transform="translate(8, 8.2) scale(1.1)">
              <AlertGlyph kind={alert.icon} />
            </g>
          </g>

          {/* Outer Double Border & Fringe */}
          <path d={clipPath} fill="none" stroke={pal.border} strokeWidth="1.5" strokeLinejoin="miter" />
          <path d={clipPath} fill="none" stroke={pal.trim} strokeWidth="0.8" strokeLinejoin="miter" />
        </svg>

        {alert.count !== undefined && alert.count > 1 && (
          <span className={`num alert-pennant-badge sev-${alert.severity}`}>
            {alert.count}
          </span>
        )}
      </button>
    </NestedTooltip>
  );
}

export const AlertBar = memo(function AlertBar() {
  const activeDrawer = useStoreSlice((s) => s.activeDrawer);
  if (isFullScreenDrawer(activeDrawer)) return null;
  return <AlertBarInner activeDrawer={activeDrawer} />;
});

const AlertBarInner = memo(function AlertBarInner({
  activeDrawer,
}: {
  activeDrawer: string | null;
}) {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const market = useStoreSlice((s) => s.marketView);
  const politics = useStoreSlice((s) => s.politicsView);
  const techView = useStoreSlice((s) => s.techTreeView);
  const journal = useStoreSlice((s) => s.journalView);
  const diplomacyPlays = useStoreSlice((s) => s.diplomacyView?.plays ?? []);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const warCount = useStoreSlice((s) => s.warRoomView?.activeWars.length ?? 0);
  const activeLens = useStoreSlice((s) => s.activeLens);

  const openKey = useStoreSlice((s) => s.activeAlertPopover);
  const [dismissed, setDismissed] = useState<Readonly<Record<string, boolean>>>({});
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setActiveAlertPopover(null);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setActiveAlertPopover(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown);
    };
  }, [openKey]);

  if (!country) return null;

  const alerts: AlertFlagData[] = [];

  // 1. Active Wars (Crimson Critical)
  if (warCount > 0) {
    alerts.push({
      key: 'war',
      title: `${warCount} Active War${warCount > 1 ? 's' : ''}`,
      summary: 'Your armies are engaged on strategic theaters across Eurasia.',
      impact: 'Monitor frontline supply health, river crossings, and war support.',
      severity: 'critical',
      icon: 'war',
      count: warCount,
      details: [
        { label: 'Active Campaigns', value: `${warCount}`, tone: 'neg' },
        { label: 'Military Power', value: fmtCompact(country.militaryPower), tone: 'muted' },
      ],
      actionLabel: 'Open War Room',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('war');
      },
    });
  }

  // 2. Grouped Market Shortages (Single Pennant with Count Badge, strictly tech-era filtered!)
  if (market) {
    const shortGoods: Array<{ goodId: number; name: string; pct: number; balance: number }> = [];
    for (const row of market.goods) {
      const def = GOODS[row.goodId];
      if (def && (def.unlockTech ?? 0) > country.techLevel) continue;
      if (row.basePrice > 0) {
        const delta = (row.price - row.basePrice) / row.basePrice;
        if (delta > 0.25) {
          shortGoods.push({
            goodId: row.goodId,
            name: def?.name ?? `Good ${row.goodId}`,
            pct: delta,
            balance: row.balance,
          });
        }
      }
    }
    shortGoods.sort((a, b) => b.pct - a.pct);
    if (shortGoods.length > 0) {
      const worst = shortGoods[0];
      const isCritical = worst.pct >= 0.50;
      alerts.push({
        key: 'shortage',
        title: shortGoods.length > 1 ? `Market Shortages (${shortGoods.length})` : `${worst.name} Shortage`,
        summary: `${worst.name} is +${Math.round(worst.pct * 100)}% above baseline price.`,
        impact: 'High commodity prices raise household living costs and industrial input bills.',
        severity: isCritical ? 'critical' : 'warning',
        icon: 'shortage',
        count: shortGoods.length,
        details: shortGoods.slice(0, 6).map((g) => {
          const producer = findProducerBuilding(g.goodId, country.techLevel);
          const buildShort = producer
            ? SHORT_PRODUCER_NAMES[producer.id] ?? producer.name
            : null;
          return {
            label: g.name,
            value: `+${Math.round(g.pct * 100)}%`,
            tone: g.pct >= 0.45 ? 'neg' : 'warn',
            goodId: g.goodId,
            quickActionLabel: buildShort ? `Build ${buildShort}` : 'Import',
            quickActionIsTrade: !producer,
            onQuickAction: () => {
              setActiveAlertPopover(null);
              if (producer) {
                setLens('build', producer.id);
              } else {
                setActiveDrawer('trade', true);
              }
            },
            onClick: () => {
              setActiveAlertPopover(null);
              openGoodDetail(g.goodId);
            },
          };
        }),
        actionLabel: 'Open Trade Market',
        onAction: () => {
          setActiveAlertPopover(null);
          setActiveDrawer('trade', true);
        },
      });
    }
  }

  // 3. Sovereign Debt / High Interest (Critical if near credit cap, else Warning)
  if (country.debt > 0 && (country.interestRate >= 0.05 || (country.creditLimit > 0 && country.debt / country.creditLimit >= 0.6))) {
    const ratio = country.creditLimit > 0 ? country.debt / country.creditLimit : 0;
    alerts.push({
      key: 'debt',
      title: ratio >= 0.75 ? 'Sovereign Credit Crisis' : 'Rising Sovereign Debt',
      summary: `Treasury owes £${fmtMoney(country.debt)} at ${(country.interestRate * 100).toFixed(1)}% Interest/yr.`,
      impact: 'Interest payments drain weekly revenue; default cripples credit and army supply.',
      severity: ratio >= 0.75 ? 'critical' : 'warning',
      icon: 'debt',
      details: [
        { label: 'Debt Principal', value: `£${fmtMoney(country.debt)}`, tone: 'neg' },
        { label: 'Credit Limit', value: `£${fmtMoney(country.creditLimit)}`, tone: 'muted' },
        { label: 'Interest Rate', value: `${(country.interestRate * 100).toFixed(2)}%/yr`, tone: 'warn' },
      ],
      actionLabel: 'Open Treasury',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('market');
      },
    });
  }

  // 4. Low Market Access (Gold Warning)
  if (country.avgMarketAccess < 0.78) {
    alerts.push({
      key: 'access',
      title: 'Low Market Access',
      summary: `Average provincial market access is ${Math.round(country.avgMarketAccess * 100)}%.`,
      impact: 'Isolated provinces suffer local shortages and cannot ship goods to the national market.',
      severity: country.avgMarketAccess < 0.55 ? 'critical' : 'warning',
      icon: 'access',
      details: [
        { label: 'Avg Market Access', value: fmtPct(country.avgMarketAccess), tone: 'warn' },
        { label: 'Remedy', value: 'Build Roads, Ports, or Rail', tone: 'pos' },
      ],
      actionLabel: 'Road Build Lens',
      onAction: () => {
        setActiveAlertPopover(null);
        setLens('build', 15);
      },
    });
  }

  // 5. Tax Waste (Gold Warning)
  const wastePct = country.taxBreakdown?.taxWastePct ?? 0;
  if (wastePct > 0.08) {
    alerts.push({
      key: 'waste',
      title: 'Administrative Tax Waste',
      summary: `${(wastePct * 100).toFixed(1)}% of provincial tax revenue is lost to insufficient administration.`,
      impact: 'Build Administration Centers to collect full taxes.',
      severity: wastePct > 0.35 ? 'critical' : 'warning',
      icon: 'waste',
      details: [
        { label: 'Tax Waste', value: `${(wastePct * 100).toFixed(1)}%`, tone: 'neg' },
        {
          label: 'Tax Efficiency',
          value: fmtPct(country.taxBreakdown?.adminEfficiency ?? Math.max(0, 1 - wastePct)),
          tone: wastePct > 0.2 ? 'neg' : 'warn',
        },
      ],
      actionLabel: 'Open Economy',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('market');
      },
    });
  }

  // 6. Low Government Legitimacy (Gold Warning)
  const legPct = politics
    ? Math.round(politics.legitimacy <= 1.001 ? politics.legitimacy * 100 : politics.legitimacy)
    : 100;
  if (politics && legPct < 45) {
    alerts.push({
      key: 'legitimacy',
      title: 'Low Government Legitimacy',
      summary: `Coalition legitimacy has fallen to ${legPct}%.`,
      impact: 'Reforms stall and opposition radicalism rises.',
      severity: 'warning',
      icon: 'legitimacy',
      details: [
        { label: 'Legitimacy', value: `${legPct}%`, tone: 'neg' },
        { label: 'Remedy', value: 'Invite strong IG into coalition', tone: 'pos' },
      ],
      actionLabel: 'Open Politics',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('politics');
      },
    });
  }

  // 7. High-Radicalism Activist Movements (>= 45%)
  const radicalMovements = (politics?.activists ?? []).filter((m) => m.radicalism >= 0.45);
  if (radicalMovements.length > 0) {
    const worstRad = radicalMovements.reduce((a, b) => (b.radicalism > a.radicalism ? b : a));
    alerts.push({
      key: 'activists',
      title:
        radicalMovements.length > 1
          ? `Radical Movements (${radicalMovements.length})`
          : `Radical Agitation: ${worstRad.name}`,
      summary: `${worstRad.name} has reached ${Math.round(worstRad.radicalism * 100)}% radicalism.`,
      impact: 'Unaddressed radical movements fuel unrest. Enact their demand or suppress them in Politics.',
      severity: worstRad.radicalism >= 0.65 ? 'critical' : 'warning',
      icon: 'activists',
      count: radicalMovements.length > 1 ? radicalMovements.length : undefined,
      details: radicalMovements.slice(0, 4).map((m) => ({
        label: m.name,
        value: `${Math.round(m.radicalism * 100)}% rad`,
        tone: m.radicalism >= 0.65 ? 'neg' : 'warn',
      })),
      actionLabel: 'Open Politics',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('politics', true);
      },
    });
  }

  // 7b. Deferred / Pending Historical Events (Yellow/Amber Warning Flag — click to reopen!)
  if (politics && politics.pendingEvents.length > 0) {
    const firstEv = politics.pendingEvents[0];
    const pendingCount = politics.pendingEvents.length;
    const evLabel = (ev: (typeof politics.pendingEvents)[number]) =>
      ev.kind >= 10
        ? ev.titleKey
        : ev.kind === 0
          ? 'Estates Law Debate'
          : ev.kind === 1
            ? 'Provincial Tax Remonstrance'
            : ev.kind === 2
              ? 'Manufactory Work Stoppage'
              : 'Petition of the Maritime Exchanges';
    alerts.push({
      key: 'pending_events',
      title: pendingCount === 1 ? 'Pending Event Decision' : `${pendingCount} Pending Event Decisions`,
      summary: `${evLabel(firstEv)} is awaiting your ruling before Week ${firstEv.expiresWeek}.`,
      impact: 'Click Open Event to review choices and enact a decision before it expires.',
      severity: 'warning',
      icon: 'politics',
      count: pendingCount > 1 ? pendingCount : undefined,
      details: politics.pendingEvents.map((ev) => ({
        label: evLabel(ev),
        value: `Expires Week ${ev.expiresWeek}`,
        tone: 'warn' as const,
        onClick: () => openPendingEvent(ev.eventId),
      })),
      actionLabel: 'Open Event',
      onAction: () => openPendingEvent(firstEv.eventId),
    });
  }

  // 7c. One Grand, Dedicated Top-Left Crisis Pennant (Brewing Stage II/III Chains + Active Diplomatic Plays / Congresses)
  const brewingCrises = journal?.brewingCrises ?? [];
  const activePlays = diplomacyPlays.filter((p) => p.active);
  const totalCrises = brewingCrises.length + activePlays.length;
  if (totalCrises > 0) {
    const worstChain =
      brewingCrises.length > 0
        ? brewingCrises.reduce((a, b) =>
            b.tension > a.tension || (b.tension === a.tension && b.weeksLeft < a.weeksLeft) ? b : a,
          )
        : null;
    const hottestPlay =
      activePlays.length > 0
        ? activePlays.reduce((a, b) => (b.escalation > a.escalation ? b : a))
        : null;
    const isCritical = Boolean(
      (worstChain && (worstChain.tension >= 70 || worstChain.weeksLeft <= 4 || worstChain.stage >= 3)) ||
        (hottestPlay &&
          (hottestPlay.stage >= 2 ||
            hottestPlay.initiator === playerCountryId ||
            hottestPlay.target === playerCountryId)),
    );
    const details: AlertDetailLine[] = [];
    for (const bc of brewingCrises) {
      details.push({
        label: `Chain ${bc.stage === 3 ? 'III' : 'II'} · ${bc.title}`,
        value: `${bc.weeksLeft}w · ${bc.tension}%`,
        tone: bc.tension >= 70 || bc.stage >= 3 ? 'neg' : 'warn',
        onClick: () => {
          setActiveAlertPopover(null);
          setActiveDrawer('journal', true);
        },
      });
    }
    for (const pl of activePlays) {
      details.push({
        label: `${pl.stage >= 1 ? 'Crisis Congress' : 'Diplomatic Play'} #${pl.id}`,
        value: `${pl.weeksLeft}w · ${Math.round(pl.escalation)}%`,
        tone: pl.stage >= 2 ? 'neg' : 'warn',
        onClick: () => {
          setActiveAlertPopover(null);
          setActiveDrawer('diplomacy', true);
        },
      });
    }
    const headline =
      totalCrises === 1 && worstChain
        ? `Stage ${worstChain.stage === 3 ? 'III' : 'II'} Crisis: ${worstChain.variantLabel}`
        : totalCrises === 1 && hottestPlay
          ? hottestPlay.stage >= 1
            ? 'Crisis Congress in Session'
            : 'Active Diplomatic Play'
          : `${totalCrises} Active Crises & Congresses`;
    const summaryText = worstChain
      ? `${worstChain.title} (${worstChain.reasonLabel}) hits in ${worstChain.weeksLeft} wks · ${worstChain.tension}% tension${activePlays.length > 0 ? ` · +${activePlays.length} congress${activePlays.length > 1 ? 'es' : ''}` : ''}.`
      : `${activePlays.length} international play${activePlays.length > 1 ? 's' : ''} escalating (peak ${Math.round(hottestPlay?.escalation ?? 0)}%, ${hottestPlay?.weeksLeft ?? 0} wks left).`;

    alerts.unshift({
      key: 'grand_crisis',
      title: headline,
      summary: summaryText,
      impact: worstChain
        ? worstChain.pressureHint
        : 'Mediate, back a side, or demand concessions in Diplomacy → Plays.',
      severity: isCritical ? 'critical' : 'warning',
      icon: 'crisis',
      count: totalCrises > 1 ? totalCrises : undefined,
      isGrand: true,
      isPulsing: isCritical,
      details,
      actionLabel: worstChain ? 'Open Journal' : 'Open Congresses',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer(worstChain ? 'journal' : 'diplomacy', true);
      },
      secondaryActionLabel: worstChain && activePlays.length > 0 ? 'Open Congresses' : undefined,
      onSecondaryAction:
        worstChain && activePlays.length > 0
          ? () => {
              setActiveAlertPopover(null);
              setActiveDrawer('diplomacy', true);
            }
          : undefined,
    });
  }

  // 8. Active Law Enactment (Teal/Emerald Info)
  if (politics && politics.activeEnactment) {
    alerts.push({
      key: 'politics',
      title: 'Law Enactment in Progress',
      summary: `Active reform at ${Math.round((politics.activeEnactment?.progress ?? 0) * 100)}% progress.`,
      impact: 'Track coalition support and enactment stages in the Politics screen.',
      severity: 'info',
      icon: 'politics',
      details: [
        {
          label: 'Enactment Progress',
          value: `${Math.round(politics.activeEnactment.progress * 100)}%`,
          tone: 'pos' as const,
        },
        {
          label: 'Pass Chance',
          value: `${Math.round(politics.activeEnactment.chance * 100)}%`,
          tone: 'muted' as const,
        },
      ],
      actionLabel: 'Open Politics',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('politics');
      },
    });
  }

  // 9. No Active Research Selected (Teal/Emerald Opportunity)
  if (techView && techView.activeTechId < 0) {
    alerts.push({
      key: 'tech',
      title: 'No Active Research',
      summary: 'Your scholars are idle — select a technology to direct monthly innovation.',
      impact: 'Research unlocks new Production Methods, railways, steelworks, and civic institutions.',
      severity: 'info',
      icon: 'tech',
      details: [
        { label: 'Monthly Innovation', value: `+${country.innovation.toFixed(2)}/mo`, tone: 'pos' },
      ],
      actionLabel: 'Open Tech Tree',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('tech');
      },
    });
  }

  // 10. Gold Reserves Full (Victoria 3 Soft Cap Warning)
  const reserveCap = Math.max(5_000, country.goldReserveCap ?? country.creditLimit * 0.45);
  if (country.treasury >= reserveCap * 0.98 && country.weeklyBalance > 0) {
    alerts.push({
      key: 'reserves_full',
      title: 'Gold Reserves Full',
      summary: `Treasury (£${fmtMoney(country.treasury)}) hit the £${fmtMoney(reserveCap)} reserve cap — 75% of extra surplus is lost.`,
      impact: 'Lower taxes to boost living standards, subsidize scarce goods, or fund new construction.',
      severity: 'warning',
      icon: 'waste',
      details: [
        { label: 'Treasury / Cap', value: `£${fmtMoney(country.treasury)} / £${fmtMoney(reserveCap)}`, tone: 'warn' },
        { label: 'Weekly Surplus', value: fmtSignedMoney(country.weeklyBalance, '£', '/wk'), tone: 'pos' },
        { label: 'Overflow Penalty', value: '−75% surplus kept', tone: 'warn' },
      ],
      actionLabel: 'Open Economy',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('market', true);
      },
    });
  }

  // 11. Idle Construction Queue with Positive Surplus (0–60s Player Guidance)
  const surplusThreshold = Math.max(300, country.weeklyIncome * 0.05);
  if (
    (country.constructionQueue?.length ?? 0) === 0 &&
    country.weeklyBalance > surplusThreshold &&
    country.treasury > Math.max(2_000, reserveCap * 0.08)
  ) {
    alerts.push({
      key: 'construction',
      title: 'Construction Capacity Idle',
      summary: `Treasury surplus (${fmtSignedMoney(country.weeklyBalance, '£', '/wk')}) can fund new buildings.`,
      impact: 'Queue farms, workshops, roads, or universities to expand GDP and fix local shortages.',
      severity: 'info',
      icon: 'construction',
      details: [
        { label: 'Construction Points', value: `${fmtCompact(country.constructionPoints)} pts`, tone: 'pos' },
        { label: 'Weekly Surplus', value: fmtSignedMoney(country.weeklyBalance, '£', '/wk'), tone: 'pos' },
      ],
      actionLabel: 'Build on Map',
      onAction: () => {
        setActiveAlertPopover(null);
        setLens('build', 0);
      },
    });
  }

  // 11. All Diplomatic Envoys Idle (0–60s Player Guidance)
  const unlockedEnvoys = (country.envoys ?? []).filter((e) => e.unlocked);
  const activeEnvoysCount = unlockedEnvoys.filter((e) => e.taskMode > 0).length;
  if (unlockedEnvoys.length > 0 && activeEnvoysCount === 0) {
    alerts.push({
      key: 'envoys',
      title: `All ${unlockedEnvoys.length} Envoys Idle`,
      summary: 'Your diplomatic corps has no active assignments.',
      impact: 'Assign envoys to improve ties with neighbors, allies, or wealthy trade partners.',
      severity: 'info',
      icon: 'envoys',
      count: unlockedEnvoys.length,
      details: [
        { label: 'Idle Envoys', value: `${unlockedEnvoys.length} available`, tone: 'warn' },
      ],
      actionLabel: 'Open Diplomacy',
      onAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('diplomacy', true);
      },
    });
  }

  // 12. Grouped Opportunity Pennant (Surplus Exports & Reform Window — non-naggy 1-click wins!)
  const oppLines: AlertDetailLine[] = [];
  if (market && !(country.isCommandEconomy && country.laws[3] === 0)) {
    const cheapGoods: Array<{ goodId: number; name: string; pct: number }> = [];
    for (const row of market.goods) {
      const def = GOODS[row.goodId];
      if (def && (def.unlockTech ?? 0) > country.techLevel) continue;
      if (row.basePrice > 0) {
        const delta = (row.price - row.basePrice) / row.basePrice;
        if (delta <= -0.22 && row.balance > 0) {
          cheapGoods.push({
            goodId: row.goodId,
            name: def?.name ?? `Good ${row.goodId}`,
            pct: delta,
          });
        }
      }
    }
    cheapGoods.sort((a, b) => a.pct - b.pct);
    for (const g of cheapGoods.slice(0, 2)) {
      oppLines.push({
        label: `${g.name} Surplus`,
        value: `${Math.round(g.pct * 100)}%`,
        tone: 'pos',
        goodId: g.goodId,
        quickActionLabel: 'Export',
        quickActionIsTrade: true,
        onQuickAction: () => {
          setActiveAlertPopover(null);
          setLens('trade');
        },
        onClick: () => {
          setActiveAlertPopover(null);
          openGoodDetail(g.goodId);
        },
      });
    }
  }
  if (politics && !politics.activeEnactment && country.legitimacy >= 52) {
    oppLines.push({
      label: 'Reform Window Open',
      value: `Legit ${Math.round(country.legitimacy)}%`,
      tone: 'pos',
      quickActionLabel: 'Laws',
      onQuickAction: () => {
        setActiveAlertPopover(null);
        setActiveDrawer('politics', true);
      },
    });
  }
  if (oppLines.length > 0) {
    alerts.push({
      key: 'opportunities',
      title: oppLines.length > 1 ? `Opportunities (${oppLines.length})` : oppLines[0].label,
      summary: 'High-leverage openings ready to turn surplus and stability into momentum.',
      impact: 'Act on cheap surpluses via Trade Lens or advance a constitutional law while support is calm.',
      severity: 'info',
      icon: 'tech',
      count: oppLines.length,
      details: oppLines,
      actionLabel: oppLines[0].quickActionIsTrade ? 'Open Trade Lens' : 'Open Politics',
      onAction: () => {
        setActiveAlertPopover(null);
        if (oppLines[0].quickActionIsTrade) setLens('trade');
        else setActiveDrawer('politics', true);
      },
    });
  }

  const visibleAlerts = alerts.filter((a) => !dismissed[a.key]);
  if (visibleAlerts.length === 0) return null;

  const activeAlert = visibleAlerts.find((a) => a.key === openKey) ?? null;
  const activePal = activeAlert ? SEVERITY_PALETTE[activeAlert.severity] : null;
  const leftOffset =
    activeDrawer === 'diplomacy'
      ? 566
      : activeDrawer === 'war' || activeDrawer === 'journal'
        ? 538
        : activeDrawer !== null
          ? 518
          : activeLens === 'build' || activeLens === 'trade'
            ? 430
            : 92;

  return (
    <div
      ref={rootRef}
      role="status"
      aria-label="Realm Alerts"
      className="alert-bar-root"
      style={{ '--ab-left': `${leftOffset}px` } as CSSProperties}
    >
      {/* Hanging Pennant Flags Row */}
      <div className="alert-pennant-row">
        {visibleAlerts.map((a) => (
          <HangingPennant
            key={a.key}
            alert={a}
            isOpen={openKey === a.key}
            onToggle={() => setActiveAlertPopover(openKey === a.key ? null : a.key)}
          />
        ))}
      </div>

      {/* Anchored Detail Popover Card (Click any hanging pennant to open) */}
      {activeAlert && activePal && (
        <div className="card card-brass alert-popover">
          <div className={`row-between alert-popover-head sev-${activeAlert.severity}`}>
            <div className="row-center alert-popover-head-left">
              <svg width={22} height={22} viewBox="0 0 20 20" aria-hidden="true" className="alert-popover-glyph">
                <AlertGlyph kind={activeAlert.icon} />
              </svg>
              <strong className="alert-popover-title">
                {activeAlert.title}
              </strong>
            </div>
            <button
              type="button"
              className="alert-popover-close"
              onClick={() => setActiveAlertPopover(null)}
              aria-label="Close alert details"
            >
              <UiIcon name="close" size={12} />
            </button>
          </div>

          <div className="alert-popover-body">
            <div className="alert-popover-summary">
              {activeAlert.summary}
            </div>

            {activeAlert.details.length > 0 && (
              <div className="alert-popover-details">
                {activeAlert.details.map((d, idx) => (
                  <div key={`${d.label}-${idx}`} className="alert-detail-row">
                    {d.onClick ? (
                      <button
                        type="button"
                        className="alert-detail-lead is-clickable"
                        onClick={d.onClick}
                      >
                        {d.goodId !== undefined && <GoodIcon goodId={d.goodId} size={32} />}
                        <span className="nt-term alert-detail-lead-text">{d.label}</span>
                      </button>
                    ) : (
                      <span className="alert-detail-lead">
                        {d.goodId !== undefined && <GoodIcon goodId={d.goodId} size={32} />}
                        <span className="muted alert-detail-lead-text">{d.label}</span>
                      </span>
                    )}
                    <span className="alert-detail-right">
                      <span
                        className={`num ${
                          d.tone === 'neg'
                            ? 'neg'
                            : d.tone === 'pos'
                              ? 'pos'
                              : d.tone === 'warn'
                                ? 'warn-txt'
                                : 'muted'
                        }`}
                      >
                        {d.value}
                      </span>
                      {d.onQuickAction && d.quickActionLabel && (
                        <button
                          type="button"
                          className={`alert-build-chip ${d.quickActionIsTrade ? 'is-trade' : ''}`}
                          onClick={d.onQuickAction}
                          title={
                            d.quickActionIsTrade
                              ? `Open Trade Market to import ${d.label}`
                              : `Open Build Lens for ${d.quickActionLabel.replace(/^Build /, '')}`
                          }
                        >
                          <UiIcon name={d.quickActionIsTrade ? 'trade' : 'build'} size={15} />
                          <span>{d.quickActionLabel}</span>
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="muted alert-popover-impact">
              {activeAlert.impact}
            </div>

            <div className="row-between alert-popover-actions">
              <div className="alert-popover-actions-left">
                <button
                  type="button"
                  className="btn btn-primary alert-popover-primary"
                  onClick={activeAlert.onAction}
                >
                  {activeAlert.actionLabel}
                </button>
                {activeAlert.secondaryActionLabel && activeAlert.onSecondaryAction && (
                  <button
                    type="button"
                    className="btn"
                    onClick={activeAlert.onSecondaryAction}
                  >
                    {activeAlert.secondaryActionLabel}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDismissed((prev) => ({ ...prev, [activeAlert.key]: true }));
                  setActiveAlertPopover(null);
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
