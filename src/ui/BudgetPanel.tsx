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
  toggleConsumptionTaxLocal,
  useStoreSlice,
} from '../store/gameStore.ts';

const CONSUMPTION_TAX_GOODS = [0, 1, 10, 11, 12]; // Grain, Wood, Clothes, Furniture, Luxury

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

  return (
    <div className="col-gap-md">
      {/* Fiscal Summary */}
      <div className="card">
        <div className="card-title">
          <span>Treasury & Weekly Ledger</span>
          <span className={`num ${country.weeklyBalance >= 0 ? 'pos' : 'neg'}`}>
            {fmtMoney(country.weeklyBalance, true)}/wk
          </span>
        </div>
        <div className="stat-grid-3">
          <div className="stat-box">
            <div className="stat-box-label">Income</div>
            <div className="stat-box-val pos">+{fmtMoney(country.weeklyIncome)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-box-label">Expense</div>
            <div className="stat-box-val neg">-{fmtMoney(country.weeklyExpense)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-box-label">Inflation</div>
            <div className="stat-box-val">{fmtPct(country.inflation, 1)}</div>
          </div>
        </div>
      </div>

      {/* Tax Tier & Wage Sliders */}
      <div className="card">
        <div className="card-title">
          <span>Taxation & Wages</span>
          <span className="num muted" style={{ fontSize: 11 }}>
            Tax {fmtPct(country.taxRate)}
          </span>
        </div>

        <div className="col-gap-sm">
          <div className="row-between" style={{ gap: 4 }}>
            {[0.12, 0.18, 0.24, 0.30, 0.36].map((tier, idx) => (
              <button
                key={tier}
                type="button"
                className={`btn btn-xs ${Math.abs(country.taxRate - tier) < 0.03 ? 'btn-active' : ''}`}
                style={{ flex: 1 }}
                onClick={() =>
                  sendCommand({
                    op: CommandOpcode.SetTaxRate,
                    countryId: playerCountryId,
                    rate: tier,
                  })
                }
              >
                T{idx + 1}
              </button>
            ))}
          </div>

          <div style={{ marginTop: 4 }}>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Administration Wages</span>
              <span className="num">
                {Math.round(prefs.adminScale * 100)}% · £{fmtMoney(country.weeklyExpense * 0.28 * prefs.adminScale)}/wk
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
              <span className="muted">Military Wages &amp; Supply</span>
              <span className="num">
                {Math.round(prefs.militaryScale * 100)}% · £{fmtMoney(country.weeklyExpense * 0.36 * prefs.militaryScale)}/wk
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
              {' · Troop quality, officer morale & readiness'}
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={prefs.militaryScale}
              className="atlas-slider"
              onChange={(e) =>
                setBudgetSlidersLocal(
                  prefs.adminScale,
                  Number(e.target.value),
                  prefs.infraScale,
                )
              }
            />
          </div>

          <div>
            <div className="row-between" style={{ fontSize: 10.5 }}>
              <span className="muted">Infrastructure Upkeep</span>
              <span className="num">{Math.round(prefs.infraScale * 100)}%</span>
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

      {/* Consumption Tax Toggles */}
      <div className="card">
        <div className="card-title">
          <span>Consumption Excises</span>
        </div>
        <div className="badge-row">
          {CONSUMPTION_TAX_GOODS.map((gid) => {
            const g = GOODS[gid];
            const active = !!prefs.consumptionTaxes[gid];
            return (
              <span key={gid} className="row-center" style={{ gap: 2 }}>
                <button
                  type="button"
                  className={`btn btn-xs ${active ? 'btn-active' : ''}`}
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
                  {g.name}
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  style={{ padding: '2px 5px', minWidth: 0 }}
                  title={`Inspect ${g.name} market & consuming strata`}
                  onClick={() => openGoodDetail(gid)}
                >
                  i
                </button>
              </span>
            );
          })}
        </div>
      </div>

      {/* Sovereign Debt & Credit Limit */}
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
            {fmtMoney(country.debt)} / {fmtMoney(country.creditLimit)}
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

      {/* Construction & Investment Pool */}
      <div className="card">
        <div className="card-title">
          <span>Construction & Capital Pool</span>
        </div>
        <div className="stat-grid">
          <div className="stat-box">
            <div className="stat-box-label">Private Pool</div>
            <div className="stat-box-val">{fmtMoney(country.investmentPool)}</div>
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
