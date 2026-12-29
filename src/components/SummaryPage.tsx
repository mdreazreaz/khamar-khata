import type { BookState } from '../../shared/types';
import { Icon } from './Icon';
import { cx, formatMoney, formatSignedMoney, initialOf } from '../lib/format';

interface SummaryPageProps {
  state: BookState;
  onGoToPartner: (partnerId: number) => void;
}

export function SummaryPage({ state, onGoToPartner }: SummaryPageProps) {
  const profit = state.totals.profitPaise;
  const resultClass = profit > 0 ? 'profit' : profit < 0 ? 'loss' : 'even';
  const resultLabel = profit > 0 ? 'লাভ হয়েছে' : profit < 0 ? 'ক্ষতি হয়েছে' : 'সমান আছে';

  return (
    <div className="page-content">
      <div className="page-title-row">
        <div className="page-title-block">
          <div className="page-kind">
            <Icon name="chart" size={14} />
            <span>শেষ হিসাব</span>
          </div>
          <div className="title-line">
            <h1 className="page-title">লাভ-লসের হিসাব</h1>
          </div>
        </div>
      </div>

      <div className="summary-section">
        <h2 className="section-label">পার্টনারভিত্তিক মোট খরচ</h2>
        <div className="summary-partner-list">
          {state.partners.map((partner) => (
            <button
              key={partner.id}
              type="button"
              className="summary-partner-row"
              onClick={() => onGoToPartner(partner.id)}
              title={`${partner.name}-এর পাতা খুলুন`}
            >
              <span className="summary-partner-name">
                <span className="avatar avatar-sand">{initialOf(partner.name)}</span>
                <span>
                  <strong>{partner.name}</strong>
                  <small>{partner.entries.length}টি খরচ</small>
                </span>
              </span>
              <span className="summary-partner-amount">
                {formatMoney(partner.totalPaise)}
                <Icon name="chevronRight" size={15} />
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="summary-lines">
        <div className="summary-line">
          <span>সব পার্টনারের মোট খরচ</span>
          <strong>{formatMoney(state.totals.totalExpensePaise)}</strong>
        </div>
        <div className="summary-line">
          <span>মোট বিক্রি টাকা</span>
          <strong>{formatMoney(state.totals.totalSalesPaise)}</strong>
        </div>
      </div>

      <div className={cx('result-card', resultClass)}>
        <div className="result-copy">
          <span className="result-formula">মোট বিক্রি − মোট খরচ</span>
          <h2>{resultLabel}</h2>
        </div>
        <strong className="result-amount">
          {profit === 0 ? formatMoney(0) : formatSignedMoney(profit)}
        </strong>
      </div>

    </div>
  );
}
