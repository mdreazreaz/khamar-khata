import type { ExpenseEntry, PartnerPage as PartnerPageData } from '../../shared/types';
import { Icon } from './Icon';
import { cx, formatDateDisplay, formatMoney } from '../lib/format';

interface PartnerPageProps {
  page: PartnerPageData;
  online: boolean;
  canEdit: boolean;
  canResetPin?: boolean;
  onAdd: () => void;
  onEdit: (entry: ExpenseEntry) => void;
  onDelete: (entry: ExpenseEntry) => void;
  onEditHeader: () => void;
}

export function PartnerPage({
  page,
  online,
  canEdit,
  canResetPin = false,
  onAdd,
  onEdit,
  onDelete,
  onEditHeader,
}: PartnerPageProps) {
  const entries = page.entries;

  return (
    <div className="page-content">
      <div className="page-title-row">
        <div className="page-title-block">
          <div className="page-kind">
            <Icon name="user" size={14} />
            <span>{page.isDealer ? 'ডিলারের খরচ' : 'পার্টনার হিসাব'}</span>
          </div>
          <div className="title-line">
            <h1 className="page-title">{page.name}</h1>
            {canEdit && !page.isDealer ? (
              <button
                type="button"
                className="icon-btn title-edit"
                onClick={onEditHeader}
                aria-label="পাতার হেডার এডিট করুন"
                title="নাম ও ফোন এডিট করুন"
              >
                <Icon name="edit" size={15} />
              </button>
            ) : null}
            {canResetPin ? (
              <button
                type="button"
                className="icon-btn title-edit"
                onClick={onEditHeader}
                aria-label="পিন রিসেট করুন"
                title="পিন রিসেট করুন"
              >
                <Icon name="key" size={15} />
              </button>
            ) : null}
            {!canEdit ? (
              <span className="pill pill-readonly">
                <Icon name="eye" size={13} />
                শুধু দেখা
              </span>
            ) : null}
          </div>
        </div>
        {canEdit ? (
          <button
            type="button"
            className="btn btn-primary btn-add"
            onClick={onAdd}
            disabled={!online}
            title={online ? 'নতুন খরচ যোগ করুন' : 'ইন্টারনেট নেই'}
          >
            <Icon name="plus" size={17} />
            নতুন খরচ
          </button>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <div className="empty-state">
          <span className="empty-art">
            <Icon name="book" size={34} />
          </span>
          <h3>এখনো কোনো খরচ যোগ হয়নি</h3>
          {canEdit ? (
            <button type="button" className="btn btn-secondary" onClick={onAdd} disabled={!online}>
              <Icon name="plus" size={16} />
              প্রথম খরচ যোগ করুন
            </button>
          ) : null}
        </div>
      ) : (
        <div className="ledger" role="table" aria-label={`${page.name}-এর খরচের তালিকা`}>
          <div
            className={cx('ledger-head', page.isDealer ? 'dealer-grid' : 'partner-grid')}
            role="row"
          >
            <span role="columnheader">ক্রম</span>
            <span role="columnheader">তারিখ</span>
            <span role="columnheader">কী কাজে খরচ</span>
            {page.isDealer ? <span role="columnheader">পিজ/বস্তা</span> : null}
            <span role="columnheader" className="ta-right">
              টাকা
            </span>
            <span role="columnheader" aria-label="কাজ" />
          </div>
          {entries.map((entry, index) => (
            <div
              className={cx('ledger-row', page.isDealer ? 'dealer-grid' : 'partner-grid')}
              role="row"
              key={entry.id}
            >
              <span className="cell-sl" role="cell">
                {index + 1}
              </span>
              <span className="cell-date" role="cell" title={entry.entryDate}>
                {formatDateDisplay(entry.entryDate)}
              </span>
              <span className="cell-desc" role="cell" title={entry.description}>
                {entry.description}
              </span>
              {page.isDealer ? (
                <span className="cell-qty" role="cell" title={entry.quantity}>
                  {entry.quantity || '—'}
                </span>
              ) : null}
              <span className="cell-amount" role="cell">
                {formatMoney(entry.amountPaise)}
              </span>
              <span className="cell-actions" role="cell">
                {canEdit ? (
                  <>
                    <button
                      type="button"
                      className={cx('icon-btn soft')}
                      onClick={() => onEdit(entry)}
                      disabled={!online}
                      aria-label="এন্ট্রি এডিট করুন"
                      title="এডিট করুন"
                    >
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn soft danger"
                      onClick={() => onDelete(entry)}
                      disabled={!online}
                      aria-label="এন্ট্রি মুছে ফেলুন"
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

      <div className="total-bar">
        <div>
          <span className="total-label">মোট খরচ</span>
          <span className="total-sub">
            {entries.length}টি এন্ট্রি · মোট {page.name}-এর
          </span>
        </div>
        <strong className="total-amount">{formatMoney(page.totalPaise)}</strong>
      </div>
    </div>
  );
}
