import { useState, type FormEvent } from 'react';
import type { SaleEntry } from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import {
  calculateSaleTotal,
  formatHundredthsForInput,
  formatMoney,
  formatMoneyForInput,
  parsePieces,
  parsePositiveHundredths,
} from '../lib/format';

interface SaleModalProps {
  mode: 'create' | 'edit';
  initial?: SaleEntry;
  defaultDate: string;
  offline: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    entryDate: string;
    party: string;
    pieces: number;
    weightHundredths: number;
    pricePaise: number;
    expectedUpdatedAt?: string;
  }) => Promise<void>;
}

function cleanNumberInput(value: string): string {
  return value.replace(/[^0-9.,০-৯]/g, '').slice(0, 18);
}

function cleanIntegerInput(value: string): string {
  return value.replace(/[^0-9০-৯]/g, '').slice(0, 9);
}

export function SaleModal({
  mode,
  initial,
  defaultDate,
  offline,
  onClose,
  onSubmit,
}: SaleModalProps) {
  const [entryDate, setEntryDate] = useState(initial?.entryDate ?? defaultDate);
  const [party, setParty] = useState(initial?.party ?? '');
  const [pieces, setPieces] = useState(initial ? String(initial.pieces) : '');
  const [weight, setWeight] = useState(
    initial ? formatHundredthsForInput(initial.weightHundredths) : '',
  );
  const [price, setPrice] = useState(
    initial ? formatMoneyForInput(initial.pricePaise) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const weightValue = parsePositiveHundredths(weight);
  const priceValue = parsePositiveHundredths(price);
  const previewTotal =
    weightValue !== null && priceValue !== null
      ? calculateSaleTotal(weightValue, priceValue)
      : null;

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
    const cleanParty = party.trim();
    if (!cleanParty) {
      setError('কে বিক্রি করেছে বা কিনেছে তার নাম লিখুন।');
      return;
    }
    const piecesValue = parsePieces(pieces);
    if (piecesValue === null) {
      setError('পিসের সংখ্যা সঠিকভাবে লিখুন (শূন্যের বেশি পূর্ণসংখ্যা)।');
      return;
    }
    if (weightValue === null) {
      setError('ওজন কেজিতে সঠিকভাবে লিখুন (যেমন ১২.৫০; দশমিকের পরে সর্বোচ্চ ২ ঘর)।');
      return;
    }
    if (priceValue === null) {
      setError('প্রতি কেজির দাম সঠিকভাবে লিখুন (যেমন ২০০.০০; দশমিকের পরে সর্বোচ্চ ২ ঘর)।');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSubmit({
        entryDate,
        party: cleanParty,
        pieces: piecesValue,
        weightHundredths: weightValue,
        pricePaise: priceValue,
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
      title={mode === 'create' ? 'নতুন বিক্রি যোগ করুন' : 'বিক্রি এডিট করুন'}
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
            <span className="field-label">কে বিক্রি করেছে / কিনেছে</span>
            <input
              type="text"
              className="input"
              placeholder="নাম লিখুন"
              maxLength={60}
              value={party}
              onChange={(event) => setParty(event.target.value)}
              disabled={saving}
              autoFocus={mode === 'create'}
              required
            />
          </label>
        </div>

        <div className="field-row field-row-3">
          <label className="field">
            <span className="field-label">পিস</span>
            <input
              type="text"
              className="input"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={pieces}
              onChange={(event) => setPieces(cleanIntegerInput(event.target.value))}
              disabled={saving}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">ওজন (কেজি)</span>
            <input
              type="text"
              className="input"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={weight}
              onChange={(event) => setWeight(cleanNumberInput(event.target.value))}
              disabled={saving}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">প্রতি কেজির দাম</span>
            <span className="input-with-prefix">
              <span className="prefix">৳</span>
              <input
                type="text"
                className="input input-prefixed"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={price}
                onChange={(event) => setPrice(cleanNumberInput(event.target.value))}
                disabled={saving}
                required
              />
            </span>
          </label>
        </div>

        <div className="total-preview">
          <div>
            <span className="total-preview-label">মোট টাকা</span>
            <span className="total-preview-formula">ওজন × প্রতি কেজির দাম</span>
          </div>
          <strong>{previewTotal !== null ? formatMoney(previewTotal) : '৳0.00'}</strong>
        </div>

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
            {saving ? 'সেভ হচ্ছে…' : mode === 'create' ? 'বিক্রি যোগ করুন' : 'সেভ করুন'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
