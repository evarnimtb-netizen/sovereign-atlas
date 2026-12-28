import { memo } from 'react';
import { GOODS } from '../data/goods.ts';
import { TECH_ERAS } from '../data/politics.ts';
import { CommandOpcode } from '../types/commands.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  openEntityRef,
  openGoodDetail,
  sendCommand,
  setBudgetSlidersLocal,
  setMilitaryFactorsLocal,
  toggleConsumptionTaxLocal,
  useStoreSlice,
} from '../store/gameStore.ts';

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

  if (!country) {
    return <div className="empty-state">Waiting for treasury data…</div>;
  }

  const debtRatio = country.creditLimit > 0 ? Math.min(1, country.debt / country.creditLimit) : 0;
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
  const milPayWeight = 0.22 * prefs.milQuality;
  const milSupWeight = 0.18 * prefs.milSupply;
  const milLevWeight = 0.14 * prefs.milManpower;
  const wSum = 0.28 * prefs.adminScale + milPayWeight + milSupWeight + milLevWeight + 0.18 * prefs.infraScale;
  const adminWeekly = nonInterestExp * ((0.28 * prefs.adminScale) / Math.max(0.01, wSum));
  const milPayWeekly = nonInterestExp * (milPayWeight / Math.max(0.01, wSum));
  const milSupWeekly = nonInterestExp * (milSupWeight / Math.max(0.01, wSum));
  const milLevWeekly = nonInterestExp * (milLevWeight / Math.max(0.01, wSum));
  const infraWeekly = nonInterestExp * ((0.18 * prefs.infraScale) / Math.max(0.01, wSum));

  return (
    <div className="col-gap-md">
      {/* Fiscal Summary (omitted in compact EconomyPanel where Column 2 holds the master Treasury & Ledger) */}
      {!compact && (
        <div className="card">
          <div className="card-title">
            <span>Treasury &amp; Weekly Ledger</span>
            <span className={`num ${country.weeklyBalance >= 0 ? 'pos' : 'neg'}`}>
              {fmtMoney(country.weeklyBalance, true)}/wk
            </span>
          </div>
          <div className="stat-grid-3">
            <div className="stat-box">
              <div className="stat-box-label">Income</div>
              <div className="stat-box-val pos">+£{fmtMoney(country.weeklyIncome)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Expense</div>
              <div className="stat-box-val neg">-£{fmtMoney(country.weeklyExpense)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Inflation</div>
              <div className="stat-box-val">{fmtPct(country.inflation, 1)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Tax Tier & Wage Sliders */}
      <div className="card">
        <div className="card-title">
          <span>Taxation &amp; Wages</span>
          <span className="num muted" style={{ fontSize: 11 }}>
            Direct Tax {fmtPct(country.taxRate)}
          </span>
        </div>

        <div className="col-gap-sm">
          <div className="row-between" style={{ gap: 4 }}>
            {TAX_TIERS.map((tier) => (
              <button
                key={tier.rate}
                type="button"
                className={`btn btn-xs ${Math.abs(country.taxRate - tier.rate) < 0.03 ? 'btn-active' : ''}`}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  lineHeight: 1.12,
                  padding: '4px 2px',
                  height: 'auto',
                }}
                onClick={() =>
                  sendCommand({
                    op: CommandOpcode.SetTaxRate,
                    countryId: playerCountryId,
                    rate: tier.rate,
                  })
                }
              >
                <span style={{ fontWeight: 700, fontSize: 9.5 }}>{tier.label}</span>
                <span className="num" style={{ fontSize: 8.5, opacity: 0.85 }}>{tier.pct}</span>
              </button>
            ))}
          </div>

          <div style={{ marginTop: 4 }}>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Administration Wages</span>
              <span className="num">
                {Math.round(prefs.adminScale * 100)}% · £{fmtMoney(adminWeekly)}/wk
              </span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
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
              {' · Bureaucracy capacity & tax collection'}
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={prefs.adminScale}
              className="atlas-slider"
              onChange={(e) =>
                setBudgetSlidersLocal(
                  Number(e.target.value),
                  prefs.militaryScale,
                  prefs.infraScale,
                )
              }
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Soldier &amp; Officer Pay</span>
              <span className="num">
                {Math.round(prefs.milQuality * 100)}% · £{fmtMoney(milPayWeekly)}/wk
              </span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'pop', professionId: 6 })}>
                Military
              </button>
              {' · '}
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'ig', igId: 6 })}>
                Armed Forces
              </button>
              {' · Discipline, officer loyalty & combat quality (independent of supply)'}
            </div>
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.05}
              value={prefs.milQuality}
              className="atlas-slider"
              onChange={(e) => {
                const q = Number(e.target.value);
                setMilitaryFactorsLocal(prefs.milManpower, q, prefs.milSupply);
              }}
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Army Supply &amp; Munitions</span>
              <span className="num">
                {Math.round(prefs.milSupply * 100)}% · £{fmtMoney(milSupWeekly)}/wk
              </span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              <button type="button" className="atlas-inline-link" onClick={() => openGoodDetail(13)}>
                Small Arms
              </button>
              {', '}
              <button type="button" className="atlas-inline-link" onClick={() => openGoodDetail(0)}>
                Grain
              </button>
              {' & Logistics · Feeds & equips troops regardless of troop quality'}
            </div>
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.05}
              value={prefs.milSupply}
              className="atlas-slider"
              onChange={(e) => {
                const sup = Number(e.target.value);
                setMilitaryFactorsLocal(prefs.milManpower, prefs.milQuality, sup);
              }}
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Levies &amp; Manpower Depth</span>
              <span className="num">
                {Math.round(prefs.milManpower * 100)}% · £{fmtMoney(milLevWeekly)}/wk
              </span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              <button type="button" className="atlas-inline-link" onClick={() => openEntityRef({ kind: 'pop', professionId: 0 })}>
                Peasants
              </button>
              {' & Barracks · Raw army headcount (mass levies vs small elite force)'}
            </div>
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.05}
              value={prefs.milManpower}
              className="atlas-slider"
              onChange={(e) => {
                const mp = Number(e.target.value);
                setMilitaryFactorsLocal(mp, prefs.milQuality, prefs.milSupply);
              }}
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Infrastructure Upkeep</span>
              <span className="num">
                {Math.round(prefs.infraScale * 100)}% · £{fmtMoney(infraWeekly)}/wk
              </span>
            </div>
            <div className="muted" style={{ fontSize: 9.5, marginBottom: 2 }}>
              Roads, ports, canals &amp; railways · Local market access
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={prefs.infraScale}
              className="atlas-slider"
              onChange={(e) =>
                setBudgetSlidersLocal(
                  prefs.adminScale,
                  prefs.militaryScale,
                  Number(e.target.value),
                )
              }
            />
          </div>
        </div>
      </div>

      {/* Consumption Tax Toggles — Clean Toggle Pills with Est. Yield (right-click opens good detail) */}
      <div className="card">
        <div className="card-title">
          <span>Consumption Excises</span>
          <span className="muted" style={{ fontSize: 9.5 }}>15% excise · right-click to inspect</span>
        </div>
        <div className="badge-row" style={{ gap: 5 }}>
          {CONSUMPTION_TAX_GOODS.map((gid) => {
            const g = GOODS[gid];
            const active = !!prefs.consumptionTaxes[gid];
            const estYield = Math.max(
              3,
              Math.round((country.weeklyIncome * (gid === 0 ? 0.14 : gid === 12 ? 0.11 : 0.08))),
            );
            return (
              <button
                key={gid}
                type="button"
                className={`btn btn-xs ${active ? 'btn-active' : ''}`}
                style={{ gap: 5, padding: '4px 8px', height: 'auto' }}
                title={`${active ? 'Repeal' : 'Levy'} 15% consumption excise on ${g.name} (est. +£${estYield}/wk · Right-click to inspect ${g.name})`}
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
                <span>{active ? '✓' : '+'} {g.name}</span>
                <span className={`num ${active ? '' : 'pos'}`} style={{ fontSize: 9, opacity: 0.9 }}>
                  +£{estYield}/w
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
            <span>Sovereign Credit</span>
            <span className="num muted" style={{ fontSize: 11 }}>
              APR {fmtPct(country.interestRate, 2)}
            </span>
          </div>
          <div className="row-between" style={{ fontSize: 10.5, marginBottom: 4 }}>
            <span className="muted">Principal / Limit</span>
            <span className="num">
              £{fmtMoney(country.debt)} / £{fmtMoney(country.creditLimit)}
            </span>
          </div>
          <div className="meter" style={{ height: 7 }}>
            <div
              className="meter-fill"
              style={{
                width: `${Math.max(debtRatio * 100, country.debt > 0 ? 3 : 0)}%`,
                background: debtRatio > 0.7 ? '#8c241d' : debtRatio > 0.4 ? '#9f6b1e' : '#1f5937',
              }}
            />
          </div>
        </div>
      )}

      {/* Construction & Investment Pool */}
      <div className="card">
        <div className="card-title">
          <span>Construction &amp; Capital Pool</span>
        </div>
        <div className="stat-grid">
          <div className="stat-box">
            <div className="stat-box-label">Private Pool</div>
            <div className="stat-box-val">£{fmtMoney(country.investmentPool)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-box-label">Capacity</div>
            <div className="stat-box-val">{fmtCompact(country.constructionPoints)} pts</div>
          </div>
        </div>
      </div>

      {/* Tech Era & Innovation (omitted in Economy folio where Tech Tree has its own F7 folio) */}
      {!compact && (
        <div className="card card-brass">
          <div className="card-title">
            <span>Technology Era {currentEra.level}</span>
            <span className="num muted" style={{ fontSize: 10 }}>
              +{country.innovation.toFixed(1)}/wk
            </span>
          </div>
          <div className="row-between" style={{ fontSize: 10.5, marginBottom: 3 }}>
            <span className="muted">
              {nextEra.level > currentEra.level ? `Next: Era ${nextEra.level}` : 'Max Era Reached'}
            </span>
            <span className="num">{Math.round(techPct)}%</span>
          </div>
          <div className="meter" style={{ height: 6 }}>
            <div className="meter-fill" style={{ width: `${techPct}%`, background: '#3f8f96' }} />
          </div>
        </div>
      )}
    </div>
  );
});
