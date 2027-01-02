import { memo, useEffect, useState } from 'react';
import { GOODS } from '../data/goods.ts';
import { TECH_ERAS } from '../data/politics.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  fmtSignedMoney,
  openEntityRef,
  openGoodDetail,
  sendCommand,
  setBudgetSlidersLocal,
  setLens,
  setMilitaryFactorsLocal,
  toggleConsumptionTaxLocal,
  useStoreSlice,
} from '../store/gameStore.ts';
import { GoodIcon, UiIcon } from './icons/index.tsx';
import { NestedTooltip } from './NestedTooltip.tsx';
import { EmptyActionState, ThresholdBar } from './primitives/index.ts';
import {
  badMetricTone,
  evaluateTreasuryStatus,
  toneTextClass,
} from './semanticTone.ts';

const CONSUMPTION_TAX_GOODS = [0, 1, 10, 11, 12]; // Grain, Timber, Clothes, Furniture, Luxury
const TAX_TIERS: readonly { rate: number; label: string; pct: string }[] = [
  { rate: 0.12, label: 'V. Low', pct: '12%' },
  { rate: 0.18, label: 'Low', pct: '18%' },
  { rate: 0.24, label: 'Med', pct: '24%' },
  { rate: 0.30, label: 'High', pct: '30%' },
  { rate: 0.36, label: 'V. High', pct: '36%' },
];

export const BudgetPanel = memo(function BudgetPanel({
  compact = false,
}: {
  compact?: boolean;
}) {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const prefs = useStoreSlice((s) => s.prefs);

  // Local draft slider values prevent 60/sec WASM + SFX spam while dragging;
  // real WASM command commits once on pointer-up / key-up / blur.
  const [draftAdmin, setDraftAdmin] = useState(prefs.adminScale);
  const [draftQuality, setDraftQuality] = useState(prefs.milQuality);
  const [draftSupply, setDraftSupply] = useState(prefs.milSupply);
  const [draftManpower, setDraftManpower] = useState(prefs.milManpower);
  const [draftInfra, setDraftInfra] = useState(prefs.infraScale);

  useEffect(() => {
    setDraftAdmin(prefs.adminScale);
  }, [prefs.adminScale]);
  useEffect(() => {
    setDraftQuality(prefs.milQuality);
  }, [prefs.milQuality]);
  useEffect(() => {
    setDraftSupply(prefs.milSupply);
  }, [prefs.milSupply]);
  useEffect(() => {
    setDraftManpower(prefs.milManpower);
  }, [prefs.milManpower]);
  useEffect(() => {
    setDraftInfra(prefs.infraScale);
  }, [prefs.infraScale]);

  if (!country) {
    return (
      <EmptyActionState
        icon="treasury"
        title="Loading Treasury Ledger"
        hint="Waiting for live weekly revenue, tax, and expenditure figures from the simulation."
      />
    );
  }

  const commitAdminInfra = (adminVal = draftAdmin, infraVal = draftInfra) => {
    if (
      Math.abs(adminVal - prefs.adminScale) > 0.001 ||
      Math.abs(infraVal - prefs.infraScale) > 0.001
    ) {
      setBudgetSlidersLocal(adminVal, prefs.militaryScale, infraVal);
    }
  };

  const commitMilitary = (
    mpVal = draftManpower,
    qVal = draftQuality,
    supVal = draftSupply,
  ) => {
    if (
      Math.abs(mpVal - prefs.milManpower) > 0.001 ||
      Math.abs(qVal - prefs.milQuality) > 0.001 ||
      Math.abs(supVal - prefs.milSupply) > 0.001
    ) {
      setMilitaryFactorsLocal(mpVal, qVal, supVal);
    }
  };

  const treasuryStatus = evaluateTreasuryStatus(country);
  const infToneCls = toneTextClass(badMetricTone(country.inflation, 0.03, 0.06, 0.015));
  const debtRatio = country.creditLimit > 0 ? Math.min(1, country.debt / country.creditLimit) : 0;
  const reserveCap = country.goldReserveCap ?? Math.max(5_000, country.creditLimit * 0.45);
  const reservePct = reserveCap > 0 ? Math.min(100, Math.max(0, (country.treasury / reserveCap) * 100)) : 0;
  const isReserveOverflow = country.treasury > reserveCap;
  const currentEra = TECH_ERAS[Math.min(TECH_ERAS.length - 1, Math.max(0, country.techLevel))];
  const nextEra = TECH_ERAS[Math.min(TECH_ERAS.length - 1, country.techLevel + 1)];
  const techPct =
    nextEra.level > currentEra.level
      ? Math.max(0, Math.min(100, country.techProgress * 100))
      : 100;

  const nonInterestExp = Math.max(
    0,
    country.weeklyExpense - (country.taxBreakdown?.interestCost ?? (country.debt * country.interestRate) / 52),
  );
  const milPayWeight = 0.22 * draftQuality;
  const milSupWeight = 0.18 * draftSupply;
  const milLevWeight = 0.14 * draftManpower;
  const wSum = 0.28 * draftAdmin + milPayWeight + milSupWeight + milLevWeight + 0.18 * draftInfra;
  const adminWeekly = nonInterestExp * ((0.28 * draftAdmin) / Math.max(0.01, wSum));
  const milPayWeekly = nonInterestExp * (milPayWeight / Math.max(0.01, wSum));
  const milSupWeekly = nonInterestExp * (milSupWeight / Math.max(0.01, wSum));
  const milLevWeekly = nonInterestExp * (milLevWeight / Math.max(0.01, wSum));
  const infraWeekly = nonInterestExp * ((0.18 * draftInfra) / Math.max(0.01, wSum));

  return (
    <div className="col-gap-md">
      {/* Fiscal Summary (omitted in compact EconomyPanel where Column 2 holds the master Treasury & Ledger) */}
      {!compact && (
        <div className="card">
          <div className="card-title">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-brass">
                <UiIcon name="treasury" size={22} />
              </span>
              <span>Treasury &amp; Weekly Ledger</span>
            </span>
            <span className={`num ${toneTextClass(treasuryStatus.tone)}`}>
              {fmtSignedMoney(treasuryStatus.effectiveNet, '£', '/wk')}
            </span>
          </div>
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-pos">
                  <UiIcon name="arrow-up" size={15} />
                </span>
                <span>Income</span>
              </div>
              <div className="stat-box-val pos">+£{fmtMoney(country.weeklyIncome)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-neg">
                  <UiIcon name="arrow-down" size={15} />
                </span>
                <span>Expense</span>
              </div>
              <div className="stat-box-val neg">−£{fmtMoney(country.weeklyExpense)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-warn">
                  <UiIcon name="gdp" size={15} />
                </span>
                <span>Inflation</span>
              </div>
              <div className={`stat-box-val ${infToneCls}`}>{fmtPct(country.inflation, 1)}</div>
            </div>
          </div>
          <NestedTooltip
            className="nt-block"
            content={{
              title: 'Gold Reserve Soft Cap',
              value: `£${fmtMoney(country.treasury)} / £${fmtMoney(reserveCap)}`,
              category: 'economy',
              description:
                'Sovereign bullion reserves are capped at 20% of annual fiscal GDP. Above this cap, weekly surplus enters the treasury at only 25% efficiency (−75% hoarding loss) — lower taxes, subsidize goods, or expand construction!',
              rows: [
                {
                  label: 'Reserve Fill',
                  value: `${Math.round(reservePct)}%`,
                  tone: isReserveOverflow ? 'warn' : 'pos',
                },
                {
                  label: 'Status',
                  value: isReserveOverflow ? 'Overflow (−75% surplus efficiency)' : 'Within Reserve Limit',
                  tone: isReserveOverflow ? 'warn' : 'pos',
                },
              ],
            }}
          >
            <div className="econ-debt-bar">
              <div className="row-between econ-debt-head">
                <span className="muted u-row u-gap-1">
                  <UiIcon name="treasury" size={14} tone={isReserveOverflow ? 'warn' : 'brass'} />
                  <span>Gold Reserve Cap</span>
                  {isReserveOverflow && (
                    <span className="badge badge-ochre">Overflow (−75% surplus efficiency)</span>
                  )}
                </span>
                <span className={`num ${isReserveOverflow ? 'warn-txt' : ''}`}>
                  £{fmtMoney(country.treasury)} / £{fmtMoney(reserveCap)}
                </span>
              </div>
              <ThresholdBar
                value={reservePct}
                tone={isReserveOverflow ? 'warn' : 'brass'}
                height={6}
                ariaLabel="Gold reserves relative to soft cap"
              />
            </div>
          </NestedTooltip>
        </div>
      )}

      {/* Tax Tier & Wage Sliders */}
      <div className="card">
        <div className="card-title">
          <span className="econ-card-heading">
            <span className="econ-icon-badge econ-badge-brass">
              <UiIcon name="tax" size={22} />
            </span>
            <span>Taxation &amp; Wages</span>
          </span>
          <span className="num muted econ-meta-num">
            Direct Tax {fmtPct(country.taxRate)}
          </span>
        </div>

        <div className="col-gap-sm">
          <div className="row-between budget-tax-row">
            {TAX_TIERS.map((tier) => (
              <button
                key={tier.rate}
                type="button"
                className={`btn btn-xs budget-tax-tier-btn ${Math.abs(country.taxRate - tier.rate) < 0.03 ? 'btn-active' : ''}`}
                onClick={() =>
                  sendCommand({
                    op: CommandOpcode.SetTaxRate,
                    countryId: playerCountryId,
                    rate: tier.rate,
                  })
                }
              >
                <span className="budget-tax-tier-label">{tier.label}</span>
                <span className="num budget-tax-tier-pct">{tier.pct}</span>
              </button>
            ))}
          </div>

          <div className="budget-slider-first">
            <div className="row-between budget-slider-head">
              <span className="budget-slider-title">
                <span className="econ-icon-badge budget-slider-icon econ-badge-brass">
                  <UiIcon name="decree" size={24} />
                </span>
                <span>Administration Wages</span>
              </span>
              <span className="num">
                {Math.round(draftAdmin * 100)}% · £{fmtMoney(adminWeekly)}/wk
              </span>
            </div>
            <div className="muted budget-slider-sub">
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'pop', professionId: 3 })}>
                Bureaucrats
              </button>
              {' & '}
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'pop', professionId: 8 })}>
                Clerks
              </button>
              {' · '}
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'ig', igId: 3 })}>
                Intelligentsia
              </button>
              {' · Tax collection & state control'}
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={draftAdmin}
              className="atlas-slider"
              aria-label="Administration Wages"
              onChange={(e) => setDraftAdmin(Number(e.target.value))}
              onPointerUp={() => commitAdminInfra()}
              onKeyUp={() => commitAdminInfra()}
              onBlur={() => commitAdminInfra()}
            />
          </div>

          <div>
            <div className="row-between budget-slider-head">
              <span className="budget-slider-title">
                <span className="econ-icon-badge budget-slider-icon econ-badge-neg">
                  <UiIcon name="war" size={24} />
                </span>
                <span>Soldier &amp; Officer Pay</span>
              </span>
              <span className="num">
                {Math.round(draftQuality * 100)}% · £{fmtMoney(milPayWeekly)}/wk
              </span>
            </div>
            <div className="muted budget-slider-sub">
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'pop', professionId: 6 })}>
                Military
              </button>
              {' · '}
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'ig', igId: 6 })}>
                Armed Forces
              </button>
              {' · Discipline, officer loyalty & combat quality (synced with War Room)'}
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={draftQuality}
              className="atlas-slider"
              aria-label="Soldier and Officer Pay"
              onChange={(e) => setDraftQuality(Number(e.target.value))}
              onPointerUp={() => commitMilitary()}
              onKeyUp={() => commitMilitary()}
              onBlur={() => commitMilitary()}
            />
          </div>

          <div>
            <div className="row-between budget-slider-head">
              <span className="budget-slider-title">
                <span className="econ-icon-badge budget-slider-icon econ-badge-warn">
                  <UiIcon name="supply" size={24} />
                </span>
                <span>Army Supply &amp; Munitions</span>
              </span>
              <span className="num">
                {Math.round(draftSupply * 100)}% · £{fmtMoney(milSupWeekly)}/wk
              </span>
            </div>
            <div className="muted budget-slider-sub">
              <button type="button" className="atlas-inline-link" onClick={() => openGoodDetail(13)}>
                Small Arms
              </button>
              {', '}
              <button type="button" className="atlas-inline-link" onClick={() => openGoodDetail(0)}>
                Grain
              </button>
              {' & Logistics · Feeds & equips troops (synced with War Room)'}
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={draftSupply}
              className="atlas-slider"
              aria-label="Army Supply and Munitions"
              onChange={(e) => setDraftSupply(Number(e.target.value))}
              onPointerUp={() => commitMilitary()}
              onKeyUp={() => commitMilitary()}
              onBlur={() => commitMilitary()}
            />
          </div>

          <div>
            <div className="row-between budget-slider-head">
              <span className="budget-slider-title">
                <span className="econ-icon-badge budget-slider-icon econ-badge-info">
                  <UiIcon name="manpower" size={24} />
                </span>
                <span>Levies &amp; Manpower Depth</span>
              </span>
              <span className="num">
                {Math.round(draftManpower * 100)}% · £{fmtMoney(milLevWeekly)}/wk
              </span>
            </div>
            <div className="muted budget-slider-sub">
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'pop', professionId: 0 })}>
                Peasants
              </button>
              {' & Barracks · Raw army headcount (synced with War Room)'}
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={draftManpower}
              className="atlas-slider"
              aria-label="Levies and Manpower Depth"
              onChange={(e) => setDraftManpower(Number(e.target.value))}
              onPointerUp={() => commitMilitary()}
              onKeyUp={() => commitMilitary()}
              onBlur={() => commitMilitary()}
            />
          </div>

          <div>
            <div className="row-between budget-slider-head">
              <span className="budget-slider-title">
                <span className="econ-icon-badge budget-slider-icon econ-badge-pos">
                  <UiIcon name="access" size={24} />
                </span>
                <span>Infrastructure Upkeep</span>
              </span>
              <span className="num">
                {Math.round(draftInfra * 100)}% · £{fmtMoney(infraWeekly)}/wk
              </span>
            </div>
            <div className="muted budget-slider-sub">
              Roads, ports, canals &amp; railways · Local market access
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={draftInfra}
              className="atlas-slider"
              aria-label="Infrastructure Upkeep"
              onChange={(e) => setDraftInfra(Number(e.target.value))}
              onPointerUp={() => commitAdminInfra()}
              onKeyUp={() => commitAdminInfra()}
              onBlur={() => commitAdminInfra()}
            />
          </div>
        </div>
      </div>

      {/* Consumption Tax Toggles — 28px Nano Banana GoodIcon + Est. Yield */}
      <div className="card">
        <div className="card-title">
          <span className="econ-card-heading">
            <span className="econ-icon-badge econ-badge-brass">
              <UiIcon name="trade" size={22} />
            </span>
            <span>Consumption Excises</span>
          </span>
          <span className="muted budget-excise-hint">15% excise · right-click to inspect</span>
        </div>
        <div className="badge-row budget-excise-grid">
          {CONSUMPTION_TAX_GOODS.map((gid) => {
            const g = GOODS[gid];
            const active = !!prefs.consumptionTaxes[gid];
            const estYield = Math.max(
              60,
              Math.round(country.weeklyIncome * (gid === 0 ? 0.14 : gid === 12 ? 0.11 : 0.08)),
            );
            return (
              <button
                key={gid}
                type="button"
                className={`btn btn-xs budget-excise-btn ${active ? 'btn-active' : ''}`}
                title={`${active ? 'Repeal' : 'Levy'} 15% consumption excise on ${g.name} (est. +£${fmtMoney(estYield)}/wk · Right-click to inspect ${g.name})`}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openGoodDetail(gid);
                }}
                onClick={() => {
                  const next = !active;
                  toggleConsumptionTaxLocal(gid);
                  sendCommand({
                    op: 32 as CommandOpcode,
                    countryId: playerCountryId,
                    goodId: gid,
                    rate: next ? 0.15 : 0,
                  } as unknown as Parameters<typeof sendCommand>[0]);
                }}
              >
                <GoodIcon goodId={gid} size={28} />
                {active && <UiIcon name="check" size={14} />}
                <span>{g.name}</span>
                <span className={`num budget-excise-yield ${active ? '' : 'pos'}`}>
                  +£{fmtMoney(estYield)}/w
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sovereign Debt & Credit Limit (omitted in compact EconomyPanel where Column 2 holds Debt & Bankruptcy) */}
      {!compact && (
        <div className="card">
          <div className="card-title">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-warn">
                <UiIcon name="debt" size={22} />
              </span>
              <span>Sovereign Credit</span>
            </span>
            <span className="num muted econ-meta-num">
              {fmtPct(country.interestRate, 2)} Interest/yr
            </span>
          </div>
          <div className="row-between budget-credit-head">
            <span className="muted">Principal / Limit</span>
            <span className="num">
              £{fmtMoney(country.debt)} / £{fmtMoney(country.creditLimit)}
            </span>
          </div>
          <ThresholdBar
            value={Math.max(debtRatio * 100, country.debt > 0 ? 3 : 0)}
            tone={debtRatio > 0.7 ? 'neg' : debtRatio > 0.4 ? 'warn' : 'pos'}
            height={7}
            ariaLabel="Sovereign credit utilization"
          />
        </div>
      )}

      {/* Construction & Investment Pool — positive primary CTA for fiscal growth */}
      <div className="card">
        <div className="card-title">
          <span className="econ-card-heading">
            <span className="econ-icon-badge econ-badge-brass">
              <UiIcon name="construction" size={22} />
            </span>
            <span>Construction &amp; Capital Pool</span>
          </span>
          <button
            type="button"
            className="btn btn-xs btn-primary u-row u-gap-1"
            onClick={() => setLens('build', 0)}
            title="Open Build Lens on the map to expand provincial industry"
          >
            <UiIcon name="build" size={15} />
            <span>Build on Map</span>
          </button>
        </div>
        <div className="stat-grid">
          <div className="stat-box">
            <div className="stat-box-label econ-kpi-head">
              <span className="econ-icon-badge-sm econ-badge-brass">
                <UiIcon name="treasury" size={19} />
              </span>
              <span>Private Pool</span>
            </div>
            <div className="stat-box-val">£{fmtMoney(country.investmentPool)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-box-label econ-kpi-head">
              <span className="econ-icon-badge-sm econ-badge-info">
                <UiIcon name="construction" size={19} />
              </span>
              <span>Capacity</span>
            </div>
            <div className="stat-box-val">{fmtCompact(country.constructionPoints)} pts</div>
          </div>
        </div>
      </div>

      {/* Tech Era & Innovation */}
      {!compact && (
        <div className="card card-brass">
          <div className="card-title">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-brass">
                <UiIcon name="literacy" size={22} />
              </span>
              <span>Technology Era {currentEra.level}</span>
            </span>
            <span className="num muted econ-meta-xs">
              +{country.innovation.toFixed(1)}/wk
            </span>
          </div>
          <div className="row-between budget-era-head">
            <span className="muted">
              {nextEra.level > currentEra.level ? `Next: Era ${nextEra.level}` : 'Max Era Reached'}
            </span>
            <span className="num">{Math.round(techPct)}%</span>
          </div>
          <ThresholdBar value={techPct} tone="info" height={6} ariaLabel="Technology era progress" />
        </div>
      )}
    </div>
  );
});
