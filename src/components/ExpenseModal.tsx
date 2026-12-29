import { useState, type FormEvent } from 'react';
import type { ExpenseEntry } from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { formatMoneyForInput, parsePositiveHundredths } from '../lib/format';

interface ExpenseModalProps {
  mode: 'create' | 'edit';
  showQuantity?: boolean;
  initial?: ExpenseEntry;
  defaultDate: string;
  offline: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    entryDate: string;
    description: string;
    amountPaise: number;
    quantity?: string;
    expectedUpdatedAt?: string;
  }) => Promise<void>;
}

function cleanNumberInput(value: string): string {
  return value.replace(/[^0-9.,০-৯]/g, '').slice(0, 18);
}

export function ExpenseModal({
  mode,
  showQuantity = false,
  initial,
  defaultDate,
  offline,
  onClose,
  onSubmit,
}: ExpenseModalProps) {
  const [entryDate, setEntryDate] = useState(initial?.entryDate ?? defaultDate);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [quantity, setQuantity] = useState(initial?.quantity ?? '');
  const [amount, setAmount] = useState(
    initial ? formatMoneyForInput(initial.amountPaise) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (offline) {
      setError('ইন্টারনেট নেই। অনলাইনে এলে আবার চেষ্টা করুন।');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
      setError('তারিখ সঠিকভাবে বেছে নিন।');
      return;
    }
    const cleanDescription = description.trim();
    if (!cleanDescription) {
      setError('কী কাজে খরচ হয়েছে তা লিখুন।');
      return;
    }
    const amountPaise = parsePositiveHundredths(amount);
    if (amountPaise === null) {
      setError('টাকার পরিমাণ সঠিকভাবে লিখুন (যেমন ১২৫.৫০; দশমিকের পরে সর্বোচ্চ ২ ঘর)।');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSubmit({
        entryDate,
        description: cleanDescription,
        amountPaise,
        quantity: showQuantity ? quantity.trim() : initial?.quantity ?? '',
        expectedUpdatedAt: initial?.updatedAt,
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'সেভ করা যায়নি। আবার চেষ্টা করুন।',
      );
      setSaving(false);
    }
  };

  return (
    <Modal
      title={mode === 'create' ? 'নতুন খরচ যোগ করুন' : 'খরচ এডিট করুন'}
      onClose={onClose}
      size="md"
    >
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="field-row">
          <label className="field">
            <span className="field-label">তারিখ</span>
            <input
              type="date"
              className="input"
              value={entryDate}
              onChange={(event) => setEntryDate(event.target.value)}
              disabled={saving}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">টাকার পরিমাণ</span>
            <span className="input-with-prefix">
              <span className="prefix">৳</span>
              <input
                type="text"
                className="input input-prefixed"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={amount}
                onChange={(event) => setAmount(cleanNumberInput(event.target.value))}
                disabled={saving}
                autoFocus={mode === 'create'}
                required
              />
            </span>
          </label>
        </div>

        <label className="field">
          <span className="field-label">কী কাজে খরচ হয়েছে</span>
          <input
            type="text"
            className="input"
            placeholder="যেমন: ওষুধ কেনা, খাবার, বিদ্যুৎ বিল"
            maxLength={120}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            disabled={saving}
            required
          />
        </label>

        {showQuantity ? (
          <label className="field">
            <span className="field-label">পিজ বা বস্তা (ঐচ্ছিক)</span>
            <input
              type="text"
              className="input"
              placeholder="যেমন: ৫ পিজ"
              maxLength={40}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              disabled={saving}
            />
          </label>
        ) : null}
        {error ? (
          <div className="form-error" role="alert">
            <Icon name="info" size={16} />
            <span>{error}</span>
          </div>
        ) : null}
        {offline ? (
          <div className="form-note warn">
            <Icon name="wifiOff" size={15} />
            <span>ইন্টারনেট নেই — এখন সেভ করা যাবে না।</span>
          </div>
        ) : null}

        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            বাতিল
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || offline}>
            {saving ? 'সেভ হচ্ছে…' : mode === 'create' ? 'খরচ যোগ করুন' : 'সেভ করুন'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
