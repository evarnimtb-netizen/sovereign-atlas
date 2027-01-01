import { memo } from 'react';
import { GOODS } from '../../data/goods.ts';
import { GoodIcon, UiIcon } from '../icons/index.tsx';

export interface FlowGoodItem {
  goodId: number;
  amount?: number;
}

export interface FlowStripProps {
  inputs?: readonly FlowGoodItem[];
  outputs?: readonly FlowGoodItem[];
  /** Optional weekly net cash/profit pill (e.g. "+£18/wk" or "-£4/wk"). */
  cashWeekly?: number | null;
  iconSize?: number;
  onClickGood?: (goodId: number) => void;
  className?: string;
}

function fmtFlowAmt(amount: number): string {
  return amount >= 10 ? String(Math.round(amount)) : amount.toFixed(1).replace(/\.0$/, '');
}

/**
 * Compact visual `Input GoodIcon(s) -> Output GoodIcon(s)` + optional weekly cash strip.
 * Lets players understand building production methods & trade routes at a glance without prose.
 */
export const FlowStrip = memo(function FlowStrip({
  inputs = [],
  outputs = [],
  cashWeekly = null,
  iconSize = 28,
  onClickGood,
  className,
}: FlowStripProps) {
  const renderItem = (item: FlowGoodItem, keyPrefix: string) => {
    const name = GOODS[item.goodId]?.name ?? `Good ${item.goodId}`;
    const amt = item.amount !== undefined ? fmtFlowAmt(item.amount) : null;
    const content = (
      <>
        <GoodIcon goodId={item.goodId} size={iconSize} />
        {amt !== null ? <span className="num">{amt}</span> : null}
      </>
    );
    if (onClickGood) {
      return (
        <button
          key={`${keyPrefix}-${item.goodId}`}
          type="button"
          className="flow-strip-item flow-strip-btn"
          onClick={() => onClickGood(item.goodId)}
          title={amt !== null ? `${name} (${amt})` : name}
        >
          {content}
        </button>
      );
    }
    return (
      <span
        key={`${keyPrefix}-${item.goodId}`}
        className="flow-strip-item"
        title={amt !== null ? `${name} (${amt})` : name}
      >
        {content}
      </span>
    );
  };

  return (
    <div className={['flow-strip', className ?? ''].filter(Boolean).join(' ')}>
      {inputs.length > 0 && (
        <span className="flow-strip-group">
          {inputs.map((item) => renderItem(item, 'in'))}
        </span>
      )}
      {inputs.length > 0 && outputs.length > 0 && (
        <span className="flow-strip-arrow" aria-hidden="true">
          <UiIcon name="chevron-right" size={16} />
        </span>
      )}
      {outputs.length > 0 && (
        <span className="flow-strip-group">
          {outputs.map((item) => renderItem(item, 'out'))}
        </span>
      )}
      {cashWeekly !== null && Number.isFinite(cashWeekly) && (
        <span
          className={`flow-strip-cash num ${
            cashWeekly > 0.05 ? 'is-pos' : cashWeekly < -0.05 ? 'is-neg' : ''
          }`}
        >
          {Math.abs(cashWeekly) < 0.05
            ? '£0/w'
            : `${cashWeekly < 0 ? '−' : '+'}£${Math.abs(cashWeekly) >= 100 ? Math.round(Math.abs(cashWeekly)) : Math.abs(cashWeekly).toFixed(1)}/w`}
        </span>
      )}
    </div>
  );
});
