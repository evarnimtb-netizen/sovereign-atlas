import { memo, useState } from 'react';
import { CommandOpcode } from '../types/commands.ts';
import { BudgetPanel } from './BudgetPanel.tsx';
import { MacroBuilder } from './MacroBuilder.tsx';
import { AtlasButton } from './AtlasButton.tsx';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import { EmptyActionState, ThresholdBar } from './primitives/index.ts';
import { NestedTooltip } from './NestedTooltip.tsx';
import {
  badMetricTone,
  evaluateTreasuryStatus,
  toneTextClass,
} from './semanticTone.ts';
import {
  fmtCompact,
  fmtMoney,
  fmtPct,
  fmtSignedMoney,
  locateStateOnGlobe,
  pushToast,
  sendCommand,
  useStoreSlice,
} from '../store/gameStore.ts';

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
    return (
      <EmptyActionState
        icon="treasury"
        title="Loading National Treasury"
        hint="Waiting for live weekly tax, tariff, and budget ledger figures."
      />
    );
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

  const incomeLines: Array<{ label: string; value: number; icon: UiIconName; badgeCls: string }> = [
    { label: 'Direct & Excise Taxes', value: taxes, icon: 'tax', badgeCls: 'econ-badge-pos' },
    { label: 'Customs Tariffs', value: tariffs, icon: 'trade', badgeCls: 'econ-badge-pos' },
    ...(other > 0.5 ? [{ label: 'Excises & Other', value: other, icon: 'gdp' as UiIconName, badgeCls: 'econ-badge-brass' }] : []),
  ];
  const expenseLines: Array<{ label: string; value: number; icon: UiIconName; badgeCls: string }> = [
    { label: 'Administration & Civic', value: adminExp, icon: 'decree', badgeCls: 'econ-badge-brass' },
    { label: 'Soldier Pay & Levies', value: milPayExp, icon: 'war', badgeCls: 'econ-badge-neg' },
    { label: 'Army Supply & Munitions', value: milSupExp, icon: 'supply', badgeCls: 'econ-badge-warn' },
    { label: 'Infrastructure Upkeep', value: infraExp, icon: 'access', badgeCls: 'econ-badge-info' },
    { label: 'Debt Interest', value: interestWk, icon: 'debt', badgeCls: 'econ-badge-neg' },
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

  const debtPct = Math.min(100, Math.max(country.debt > 0 ? 3 : 0, debtRatio * 100));
  const debtTone = debtRatio > 0.7 ? 'neg' : debtRatio > 0.4 ? 'warn' : 'pos';
  const reserveCap = country.goldReserveCap ?? Math.max(5_000, country.creditLimit * 0.45);
  const reservePct = reserveCap > 0 ? Math.min(100, Math.max(0, (country.treasury / reserveCap) * 100)) : 0;
  const isReserveOverflow = country.treasury > reserveCap;
  const isCmdEcon = country.isCommandEconomy ?? country.laws[2] === 4;
  const isAutarky = country.isAutarky ?? (isCmdEcon && country.laws[3] === 0);
  const fxRes = country.fxReserve ?? 0;
  const fxNet = country.fxWeeklyNet ?? 0;
  const matCovPct = Math.round((country.planMaterialCoverage ?? 1) * 100);
  const treasuryStatus = evaluateTreasuryStatus(country);
  const infToneCls = toneTextClass(badMetricTone(country.inflation, 0.03, 0.06, 0.015));
  const taxWasteToneCls = toneTextClass(badMetricTone(tb?.taxWastePct ?? 0, 0.05, 0.18, 0.02));

  return (
    <div className="folio-grid-2 econ-folio-grid">
      <div className="folio-col">
        <div className="subtabs">
          <button
            type="button"
            className={`subtab-btn econ-tab-btn ${tab === 'fiscal' ? 'active' : ''}`}
            onClick={() => setTab('fiscal')}
          >
            <UiIcon name="treasury" size={19} />
            <span>Fiscal Policy</span>
          </button>
          <button
            type="button"
            className={`subtab-btn econ-tab-btn ${tab === 'batch' ? 'active' : ''}`}
            onClick={() => setTab('batch')}
          >
            <UiIcon name="build" size={19} />
            <span>Batch Production</span>
          </button>
        </div>
        {tab === 'fiscal' ? <BudgetPanel compact /> : <MacroBuilder />}
      </div>

      <div className="folio-col">
        {isCmdEcon && (
          <div className="card cmd-econ-banner">
            <div className="card-title">
              <span className="econ-card-heading">
                <span className="econ-icon-badge econ-badge-pos">
                  <UiIcon name={isAutarky ? 'lock' : 'construction'} size={20} />
                </span>
                <span>{isAutarky ? 'Autarky Plan' : 'Command Economy'}</span>
              </span>
              <span className="badge badge-sage">{isAutarky ? 'Closed Trade' : 'FX Bridge'}</span>
            </div>
            <div className="stat-grid-3 econ-stat-grid">
              <div className="stat-box">
                <div className="stat-box-label">Material Coverage</div>
                <div className={`stat-box-val ${matCovPct >= 80 ? 'pos' : 'warn-txt'}`}>{matCovPct}%</div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">FX Reserve (₠)</div>
                <div className="stat-box-val">{isAutarky ? 'Frozen' : `₠${fmtMoney(fxRes)}`}</div>
              </div>
              <div className="stat-box">
                <div className="stat-box-label">FX Weekly Net</div>
                <div className={`stat-box-val ${fxNet >= 0 ? 'pos' : 'neg'}`}>
                  {isAutarky ? '0' : fmtSignedMoney(fxNet, '₠')}
                </div>
              </div>
            </div>
          </div>
        )}
        <div className="card card-brass">
          <div className="card-title">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-brass">
                <UiIcon name="treasury" size={22} />
              </span>
              <span>Treasury &amp; Weekly Ledger</span>
            </span>
            <span
              className={`num ${toneTextClass(treasuryStatus.tone)}`}
              title={
                treasuryStatus.constructionSpend > 0.5
                  ? `Fixed balance (no construction): ${fmtSignedMoney(treasuryStatus.structuralNet, '£', '/wk')} · Construction: −£${fmtMoney(Math.abs(treasuryStatus.constructionSpend))}/wk`
                  : undefined
              }
            >
              {fmtSignedMoney(treasuryStatus.effectiveNet, '£', '/wk')}
            </span>
          </div>

          <div className="stat-grid-3 econ-stat-grid">
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-brass">
                  <UiIcon name="treasury" size={19} />
                </span>
                <span>Bullion Reserve</span>
              </div>
              <div className={`stat-box-val ${isReserveOverflow ? 'warn-txt' : country.debt > 1 ? 'neg' : ''}`}>£{fmtMoney(country.treasury)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-pos">
                  <UiIcon name="tax" size={19} />
                </span>
                <span>Tax Efficiency</span>
              </div>
              <div className={`stat-box-val ${taxWasteToneCls || 'pos'}`}>
                {fmtPct(tb?.adminEfficiency ?? 1)}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label econ-kpi-head">
                <span className="econ-icon-badge-sm econ-badge-warn">
                  <UiIcon name="gdp" size={19} />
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

          <div className="fiscal-lines">
            <div className="section-label u-row u-gap-1">
              <UiIcon name="arrow-up" size={15} tone="pos" />
              <span>Income (+£{fmtMoney(country.weeklyIncome)}/wk)</span>
            </div>
            {incomeLines.map((l) => (
              <div key={l.label} className="fiscal-line">
                <span className="econ-line-label">
                  <span className={`econ-icon-badge-sm ${l.badgeCls}`}>
                    <UiIcon name={l.icon} size={19} />
                  </span>
                  <span className="u-trunc">{l.label}</span>
                </span>
                <span className="fiscal-line-bar">
                  <span className="fiscal-line-fill pos-fill" style={{ width: `${(l.value / maxLine) * 100}%` }} />
                </span>
                <span className="num pos">+£{fmtMoney(l.value)}</span>
              </div>
            ))}
            <div className="section-label econ-section-mt u-row u-gap-1">
              <UiIcon name="arrow-down" size={15} tone="neg" />
              <span>Expenses (−£{fmtMoney(country.weeklyExpense)}/wk)</span>
            </div>
            {expenseLines.map((l) => {
              const isZero = Math.abs(l.value) < 0.5;
              return (
                <div key={l.label} className="fiscal-line">
                  <span className="econ-line-label">
                    <span className={`econ-icon-badge-sm ${l.badgeCls}`}>
                      <UiIcon name={l.icon} size={19} />
                    </span>
                    <span className="u-trunc">{l.label}</span>
                  </span>
                  <span className="fiscal-line-bar">
                    <span className="fiscal-line-fill neg-fill" style={{ width: `${(l.value / maxLine) * 100}%` }} />
                  </span>
                  <span className={`num ${isZero ? 'muted' : 'neg'}`}>
                    {isZero ? '£0' : `−£${fmtMoney(l.value)}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <span className="econ-card-heading">
              <span className="econ-icon-badge econ-badge-warn">
                <UiIcon name="debt" size={22} />
              </span>
              <span>Debt &amp; Bankruptcy</span>
            </span>
            <span className="num muted econ-meta-num">
              {fmtPct(country.interestRate, 1)} Interest/yr
            </span>
          </div>
          <div className="row-between econ-debt-head">
            <span className="muted">Principal / credit limit</span>
            <span className="num">
              £{fmtMoney(country.debt)} / £{fmtMoney(country.creditLimit)}
            </span>
          </div>
          <ThresholdBar
            value={debtPct}
            tone={debtTone}
            height={7}
            ariaLabel="Sovereign debt relative to credit limit"
            className="econ-debt-bar"
          />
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
            <span className="econ-full-span">
              {confirmBankrupt ? (
                <span className="row-center u-gap-2">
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
                  className="econ-bankruptcy-btn"
                  disabled={country.debt <= 0}
                  onClick={() => setConfirmBankrupt(true)}
                >
                  <UiIcon name="warn" size={16} />
                  <span>Declare Bankruptcy</span>
                </AtlasButton>
              )}
            </span>
          </NestedTooltip>
        </div>

        {/* Top Fiscal Provinces — removes empty right-column void & gives immediate drill-down */}
        {topProvinces.length > 0 && (
          <div className="card">
            <div className="card-title">
              <span className="econ-card-heading">
                <span className="econ-icon-badge econ-badge-brass">
                  <UiIcon name="gdp" size={22} />
                </span>
                <span>Top Tax-Base Provinces</span>
              </span>
              <span className="muted num econ-meta-xs">
                GDP £{fmtCompact(country.gdp)}
              </span>
            </div>
            <table className="atlas-table econ-table">
              <thead>
                <tr>
                  <th>Province</th>
                  <th>Geography</th>
                  <th className="econ-td-right">Development</th>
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
                    <td>
                      <span className="econ-td-name">
                        <UiIcon name="locate" size={15} tone="muted" />
                        <span>{p.name}</span>
                      </span>
                    </td>
                    <td className="muted">
                      {p.terrain}{p.coastal ? ' · Port' : ''}
                    </td>
                    <td className="num pos econ-td-right">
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
