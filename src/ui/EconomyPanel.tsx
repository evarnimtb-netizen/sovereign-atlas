import { memo, useState } from 'react';
import { CommandOpcode } from '../types/commands.ts';
import { BudgetPanel } from './BudgetPanel.tsx';
import { MacroBuilder } from './MacroBuilder.tsx';
import { AtlasButton } from './AtlasButton.tsx';
import { NestedTooltip } from './NestedTooltip.tsx';
import { fmtCompact, fmtMoney, fmtPct, locateStateOnGlobe, pushToast, sendCommand, useStoreSlice } from '../store/gameStore.ts';

/**
 * Economy folio = FISCAL ONLY (Victoria 3 style): taxes, consumption excises, wages, credit,
 * bankruptcy. Trade, markets and tariffs live in the dedicated Trade folio.
 */
export const EconomyPanel = memo(function EconomyPanel() {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const prefs = useStoreSlice((s) => s.prefs);
  const graph = useStoreSlice((s) => s.graph);
  const mapBuffers = useStoreSlice((s) => s.mapBuffers);
  const [tab, setTab] = useState<'fiscal' | 'batch'>('fiscal');
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);

  if (!country) {
    return <div className="empty-state">Waiting for treasury data…</div>;
  }

  const tb = country.taxBreakdown;
  const debtRatio = country.creditLimit > 0 ? country.debt / country.creditLimit : 0;
  const interestWk = tb?.interestCost ?? (country.debt * country.interestRate) / 52;
  const taxes = tb?.effectiveTax ?? country.weeklyIncome;
  const tariffs = tb?.tariffIncome ?? 0;
  const other = Math.max(0, country.weeklyIncome - taxes - tariffs);
  const spendOther = Math.max(0, country.weeklyExpense - interestWk);
  const wAdmin = 0.28 * prefs.adminScale;
  const wMilPay = 0.22 * prefs.milQuality + 0.14 * prefs.milManpower;
  const wMilSup = 0.18 * prefs.milSupply;
  const wInfra = 0.18 * prefs.infraScale;
  const wSum = Math.max(0.01, wAdmin + wMilPay + wMilSup + wInfra);
  const adminExp = spendOther * (wAdmin / wSum);
  const milPayExp = spendOther * (wMilPay / wSum);
  const milSupExp = spendOther * (wMilSup / wSum);
  const infraExp = spendOther * (wInfra / wSum);

  const incomeLines: Array<{ label: string; value: number }> = [
    { label: 'Direct & Excise Taxes', value: taxes },
    { label: 'Customs Tariffs', value: tariffs },
    ...(other > 0.5 ? [{ label: 'Minting & Dividends', value: other }] : []),
  ];
  const expenseLines: Array<{ label: string; value: number }> = [
    { label: 'Administration & Civic', value: adminExp },
    { label: 'Soldier Pay & Levies', value: milPayExp },
    { label: 'Army Supply & Munitions', value: milSupExp },
    { label: 'Infrastructure Upkeep', value: infraExp },
    { label: 'Debt Interest', value: interestWk },
  ];
  const maxLine = Math.max(1, ...incomeLines.map((l) => l.value), ...expenseLines.map((l) => l.value));

  const topProvinces = (() => {
    if (!graph || !mapBuffers) return [];
    const devArr = mapBuffers.stateDevelopment;
    const list: Array<{ id: number; name: string; dev: number; terrain: string; coastal: boolean }> = [];
    for (let i = 0; i < graph.states.length; i++) {
      if (mapBuffers.stateOwners[i] !== playerCountryId) continue;
      const st = graph.states[i];
      const dev = devArr?.[i] ?? (st.isCityState ? 28 : 12);
      list.push({
        id: i,
        name: st.name,
        dev,
        terrain: st.terrain ? st.terrain.charAt(0).toUpperCase() + st.terrain.slice(1) : 'Plains',
        coastal: !!st.coastal,
      });
    }
    return list.sort((a, b) => b.dev - a.dev).slice(0, 6);
  })();

  return (
    <div className="folio-grid-2" style={{ '--folio-cols': '1.1fr 1fr' } as React.CSSProperties}>
      <div className="folio-col">
        <div className="subtabs">
          <button
            type="button"
            className={`subtab-btn ${tab === 'fiscal' ? 'active' : ''}`}
            onClick={() => setTab('fiscal')}
          >
            Fiscal Policy
          </button>
          <button
            type="button"
            className={`subtab-btn ${tab === 'batch' ? 'active' : ''}`}
            onClick={() => setTab('batch')}
          >
            Batch Production
          </button>
        </div>
        {tab === 'fiscal' ? <BudgetPanel compact /> : <MacroBuilder />}
      </div>

      <div className="folio-col">
        <div className="card card-brass">
          <div className="card-title">
            <span>Treasury &amp; Weekly Ledger</span>
            <span className={`num ${country.weeklyBalance >= 0 ? 'pos' : 'neg'}`}>
              {country.weeklyBalance >= 0 ? '+' : ''}
              £{fmtMoney(country.weeklyBalance)}/wk
            </span>
          </div>

          <div className="stat-grid-3" style={{ marginBottom: 8 }}>
            <div className="stat-box">
              <div className="stat-box-label">Bullion Reserve</div>
              <div className="stat-box-val">£{fmtMoney(country.treasury)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Tax Efficiency</div>
              <div className={`stat-box-val ${(tb?.taxWastePct ?? 0) > 0.05 ? 'warn-txt' : 'pos'}`}>
                {fmtPct(tb?.adminEfficiency ?? 1)}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Inflation</div>
              <div className="stat-box-val">{fmtPct(country.inflation, 1)}</div>
            </div>
          </div>

          <div className="fiscal-lines">
            <div className="section-label">Income (+£{fmtMoney(country.weeklyIncome)}/wk)</div>
            {incomeLines.map((l) => (
              <div key={l.label} className="fiscal-line">
                <span>{l.label}</span>
                <span className="fiscal-line-bar">
                  <span className="fiscal-line-fill pos-fill" style={{ width: `${(l.value / maxLine) * 100}%` }} />
                </span>
                <span className="num pos">+£{fmtMoney(l.value)}</span>
              </div>
            ))}
            <div className="section-label" style={{ marginTop: 6 }}>
              Expenses (−£{fmtMoney(country.weeklyExpense)}/wk)
            </div>
            {expenseLines.map((l) => (
              <div key={l.label} className="fiscal-line">
                <span>{l.label}</span>
                <span className="fiscal-line-bar">
                  <span className="fiscal-line-fill neg-fill" style={{ width: `${(l.value / maxLine) * 100}%` }} />
                </span>
                <span className="num neg">−£{fmtMoney(l.value)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <span>Debt &amp; Bankruptcy</span>
            <span className="num muted" style={{ fontSize: 11 }}>
              {fmtPct(country.interestRate, 1)} APR
            </span>
          </div>
          <div className="row-between" style={{ fontSize: 11, marginBottom: 4 }}>
            <span className="muted">Principal / credit limit</span>
            <span className="num">
              £{fmtMoney(country.debt)} / £{fmtMoney(country.creditLimit)}
            </span>
          </div>
          <div className="meter" style={{ height: 7, marginBottom: 8 }}>
            <div
              className="meter-fill"
              style={{
                width: `${Math.min(100, Math.max(country.debt > 0 ? 3 : 0, debtRatio * 100))}%`,
                background: debtRatio > 0.7 ? '#8c241d' : debtRatio > 0.4 ? '#9f6b1e' : '#1f5937',
              }}
            />
          </div>
          <NestedTooltip
            content={{
              title: 'Declare Bankruptcy',
              category: 'economy',
              description:
                'Repudiate all sovereign debt. Creditors write it off, but your prestige, credit rating and domestic stability suffer for years.',
              effects: [
                { label: 'Debt cleared', tone: 'pos' },
                { label: 'Prestige loss', tone: 'neg' },
                { label: 'Credit & unrest penalty', tone: 'neg' },
              ],
            }}
          >
            <span style={{ display: 'inline-block', width: '100%' }}>
              {confirmBankrupt ? (
                <span className="row-center" style={{ gap: 6 }}>
                  <AtlasButton
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      sendCommand({
                        op: 34 as CommandOpcode,
                        countryId: playerCountryId,
                      } as unknown as Parameters<typeof sendCommand>[0]);
                      pushToast('Declared sovereign bankruptcy — debt repudiated', 'warn');
                      setConfirmBankrupt(false);
                    }}
                  >
                    Confirm Bankruptcy
                  </AtlasButton>
                  <AtlasButton variant="ghost" size="sm" onClick={() => setConfirmBankrupt(false)}>
                    Cancel
                  </AtlasButton>
                </span>
              ) : (
                <AtlasButton
                  variant="danger"
                  size="sm"
                  disabled={country.debt <= 0}
                  onClick={() => setConfirmBankrupt(true)}
                >
                  Declare Bankruptcy
                </AtlasButton>
              )}
            </span>
          </NestedTooltip>
        </div>

        {/* Top Fiscal Provinces — removes empty right-column void & gives immediate drill-down */}
        {topProvinces.length > 0 && (
          <div className="card">
            <div className="card-title">
              <span>Top Tax-Base Provinces</span>
              <span className="muted num" style={{ fontSize: 10 }}>
                GDP £{fmtCompact(country.gdp)}
              </span>
            </div>
            <table className="atlas-table" style={{ fontSize: 10.5 }}>
              <thead>
                <tr>
                  <th>Province</th>
                  <th>Geography</th>
                  <th style={{ textAlign: 'right' }}>Development</th>
                </tr>
              </thead>
              <tbody>
                {topProvinces.map((p) => (
                  <tr
                    key={p.id}
                    className="atlas-row-clickable"
                    onClick={() => locateStateOnGlobe(p.id)}
                    title={`Inspect ${p.name} on globe`}
                  >
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td className="muted">
                      {p.terrain}{p.coastal ? ' · Port' : ''}
                    </td>
                    <td className="num pos" style={{ textAlign: 'right' }}>
                      £{p.dev.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
});
