import type { SaleEntry } from '../../shared/types';
import { Icon } from './Icon';
import {
  formatDateDisplay,
  formatMoney,
  formatPieces,
  formatWeight,
} from '../lib/format';

interface SalesPageProps {
  sales: SaleEntry[];
  totals: {
    totalPieces: number;
    totalWeightHundredths: number;
    totalSalesPaise: number;
  };
  online: boolean;
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (sale: SaleEntry) => void;
  onDelete: (sale: SaleEntry) => void;
}

export function SalesPage({ sales, totals, online, canEdit, onAdd, onEdit, onDelete }: SalesPageProps) {
  return (
    <div className="page-content">
      <div className="page-title-row">
        <div className="page-title-block">
          <div className="page-kind">
            <Icon name="sales" size={14} />
            <span>বিক্রয়ের হিসাব</span>
          </div>
          <div className="title-line">
            <h1 className="page-title">মুরগি বিক্রি</h1>
            <span className="pill pill-shared">
              <Icon name="users" size={13} />
              সব পার্টনার এডিট করতে পারবেন
            </span>
          </div>
        </div>
        {canEdit ? (
          <button
            type="button"
            className="btn btn-primary btn-add"
            onClick={onAdd}
            disabled={!online}
            title={online ? 'নতুন বিক্রয় যোগ করুন' : 'ইন্টারনেট নেই'}
          >
            <Icon name="plus" size={17} />
            নতুন বিক্রয়
          </button>
        ) : null}
      </div>

      {sales.length === 0 ? (
        <div className="empty-state">
          <span className="empty-art">
            <Icon name="sales" size={34} />
          </span>
          <h3>এখনো কোনো বিক্রি যোগ হয়নি</h3>
          {canEdit ? (
            <button type="button" className="btn btn-secondary" onClick={onAdd} disabled={!online}>
              <Icon name="plus" size={16} />
              প্রথম বিক্রি যোগ করুন
            </button>
          ) : null}
        </div>
      ) : (
        <div className="sales-table" role="table" aria-label="বিক্রির তালিকা">
          <div className="sales-head" role="row">
            <span role="columnheader">ক্রম</span>
            <span role="columnheader">তারিখ</span>
            <span role="columnheader">ক্রেতা / বিক্রেতা</span>
            <span role="columnheader" className="ta-right">
              পিস
            </span>
            <span role="columnheader" className="ta-right">
              ওজন (কেজি)
            </span>
            <span role="columnheader" className="ta-right">
              দর (৳/কেজি)
            </span>
            <span role="columnheader" className="ta-right">
              মোট টাকা
            </span>
            <span role="columnheader" aria-label="কাজ" />
          </div>
          {sales.map((sale, index) => (
            <div className="sale-row" role="row" key={sale.id}>
              <span className="c-sl" role="cell">
                {index + 1}
              </span>
              <span className="c-date" role="cell">
                {formatDateDisplay(sale.entryDate)}
              </span>
              <span className="c-party" role="cell" title={sale.party}>
                {sale.party}
              </span>
              <span className="c-meta">
                <span className="c-pieces" role="cell" data-label="পিস">
                  {formatPieces(sale.pieces)}
                </span>
                <span className="c-weight" role="cell" data-label="ওজন">
                  {formatWeight(sale.weightHundredths)} কেজি
                </span>
                <span className="c-rate" role="cell" data-label="দর">
                  {formatMoney(sale.pricePaise)}/কেজি
                </span>
              </span>
              <span className="c-total" role="cell">
                {formatMoney(sale.totalPaise)}
              </span>
              <span className="c-actions" role="cell">
                {canEdit ? (
                  <>
                    <button
                      type="button"
                      className="icon-btn soft"
                      onClick={() => onEdit(sale)}
                      disabled={!online}
                      aria-label="বিক্রি এডিট করুন"
                      title="এডিট করুন"
                    >
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn soft danger"
                      onClick={() => onDelete(sale)}
                      disabled={!online}
                      aria-label="বিক্রি মুছে ফেলুন"
                      title="মুছে ফেলুন"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="totals-grid">
        <div className="stat-card">
          <span className="stat-label">মোট পিস</span>
          <strong className="stat-value">{formatPieces(totals.totalPieces)}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">মোট কেজি</span>
          <strong className="stat-value">{formatWeight(totals.totalWeightHundredths)}</strong>
        </div>
        <div className="stat-card stat-card-money">
          <span className="stat-label">মোট টাকা</span>
          <strong className="stat-value">{formatMoney(totals.totalSalesPaise)}</strong>
        </div>
      </div>
    </div>
  );
}
