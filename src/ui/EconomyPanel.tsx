import { memo, useState } from 'react';
import { CommandOpcode } from '../types/commands.ts';
import { BudgetPanel } from './BudgetPanel.tsx';
import { MacroBuilder } from './MacroBuilder.tsx';
import { AtlasButton } from './AtlasButton.tsx';
import { NestedTooltip } from './NestedTooltip.tsx';
import { fmtMoney, fmtPct, pushToast, sendCommand, useStoreSlice } from '../store/gameStore.ts';

/**
 * Economy folio = FISCAL ONLY (Victoria 3 style): taxes, consumption excises, wages, credit,
 * bankruptcy. Trade, markets and tariffs live in the dedicated Trade folio.
 */
export const EconomyPanel = memo(function EconomyPanel() {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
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

  const incomeLines: Array<{ label: string; value: number }> = [
    { label: 'Taxes', value: taxes },
    { label: 'Customs tariffs', value: tariffs },
    ...(other > 0.5 ? [{ label: 'Minting & dividends', value: other }] : []),
  ];
  const expenseLines: Array<{ label: string; value: number }> = [
    { label: 'Administration, military & upkeep', value: spendOther },
    { label: 'Debt interest', value: interestWk },
  ];
  const maxLine = Math.max(1, ...incomeLines.map((l) => l.value), ...expenseLines.map((l) => l.value));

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
            <span>Weekly Ledger</span>
            <span className={`num ${country.weeklyBalance >= 0 ? 'pos' : 'neg'}`}>
              {country.weeklyBalance >= 0 ? '+' : ''}
              {fmtMoney(country.weeklyBalance)} £/wk
            </span>
          </div>

          <div className="fiscal-lines">
            <div className="section-label">Income</div>
            {incomeLines.map((l) => (
              <div key={l.label} className="fiscal-line">
                <span>{l.label}</span>
                <span className="fiscal-line-bar">
                  <span className="fiscal-line-fill pos-fill" style={{ width: `${(l.value / maxLine) * 100}%` }} />
                </span>
                <span className="num pos">+{fmtMoney(l.value)}</span>
              </div>
            ))}
            <div className="section-label" style={{ marginTop: 6 }}>
              Expenses
            </div>
            {expenseLines.map((l) => (
              <div key={l.label} className="fiscal-line">
                <span>{l.label}</span>
                <span className="fiscal-line-bar">
                  <span className="fiscal-line-fill neg-fill" style={{ width: `${(l.value / maxLine) * 100}%` }} />
                </span>
                <span className="num neg">−{fmtMoney(l.value)}</span>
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
      </div>
    </div>
  );
});
