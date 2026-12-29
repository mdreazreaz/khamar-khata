import { useState, type FormEvent } from 'react';
import type { Partner } from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';

interface PartnerHeaderModalProps {
  partner: Partner;
  offline: boolean;
  resetMode?: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    phone: string;
    newPin?: string;
    oldPin?: string;
  }) => Promise<void>;
}

export function PartnerHeaderModal({
  partner,
  offline,
  resetMode = false,
  onClose,
  onSubmit,
}: PartnerHeaderModalProps) {
  const [name, setName] = useState(partner.name);
  const [phone, setPhone] = useState(partner.phone);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (offline) {
      setError('ইন্টারনেট নেই। অনলাইনে এলে আবার চেষ্টা করুন।');
      return;
    }
    const cleanName = name.trim();
    const cleanOld = oldPin.replace(/[^0-9]/g, '');
    const cleanNew = newPin.replace(/[^0-9]/g, '');
    if (resetMode) {
      if (!/^\d{4,6}$/.test(cleanNew)) {
        setError('নতুন পিন ৪ থেকে ৬ অঙ্কের, শুধু সংখ্যা দিন।');
        return;
      }
    } else {
      if (!cleanName) {
        setError('পার্টনারের নাম দিন।');
        return;
      }
      if (cleanName.length > 40) {
        setError('নাম সর্বোচ্চ ৪০ অক্ষরের হতে পারবে।');
        return;
      }
      if (cleanNew && !/^\d{4,6}$/.test(cleanNew)) {
        setError('নতুন পিন হবে ৪ থেকে ৬ অঙ্কের, শুধু সংখ্যা।');
        return;
      }
      if (cleanNew && !cleanOld) {
        setError('পিন বদলাতে পুরনো পিনটিও লিখুন।');
        return;
      }
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit(
        resetMode
          ? { name: partner.name, phone: partner.phone, newPin: cleanNew }
          : {
              name: cleanName,
              phone: phone.trim(),
              ...(cleanNew ? { newPin: cleanNew, oldPin: cleanOld } : {}),
            },
      );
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
      title={resetMode ? 'পিন রিসেট করুন' : 'পাতার হেডার এডিট করুন'}
      onClose={onClose}
      size="sm"
    >
      <form className="form" onSubmit={handleSubmit} noValidate>
        {resetMode ? (
          <>
            <div className="form-note">
              <Icon name="key" size={15} />
              <span>
                <strong>{partner.name}</strong>-এর জন্য নতুন পিন সেট করুন। এই পিন দিয়ে সে ঢুকতে পারবে।
              </span>
            </div>
            <label className="field">
              <span className="field-label">নতুন পিন (৪–৬ অঙ্ক)</span>
              <input
                type="password"
                className="input pin-input"
                inputMode="numeric"
                autoComplete="new-password"
                placeholder="••••"
                maxLength={6}
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/[^0-9]/g, ''))}
                disabled={saving}
                autoFocus
                required
              />
            </label>
          </>
        ) : (
          <>
            <label className="field">
              <span className="field-label">পার্টনারের নাম</span>
              <input
                type="text"
                className="input"
                maxLength={40}
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={saving}
                autoFocus
                required
              />
            </label>
            <label className="field">
              <span className="field-label">ফোন (ঐচ্ছিক)</span>
              <span className="input-with-prefix">
                <span className="prefix">
                  <Icon name="phone" size={15} />
                </span>
                <input
                  type="text"
                  className="input input-prefixed"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="01XXXXXXXXX"
                  maxLength={30}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/[^0-9+০-৯\-\s]/g, ''))}
                  disabled={saving}
                />
              </span>
            </label>

            <label className="field">
              <span className="field-label">পুরনো পিন (পিন বদলালে)</span>
              <input
                type="password"
                className="input pin-input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="••••"
                maxLength={6}
                value={oldPin}
                onChange={(event) => setOldPin(event.target.value.replace(/[^0-9]/g, ''))}
                disabled={saving}
              />
            </label>
            <label className="field">
              <span className="field-label">নতুন পিন (৪–৬ অঙ্ক, বদলাতে চাইলে)</span>
              <input
                type="password"
                className="input pin-input"
                inputMode="numeric"
                autoComplete="new-password"
                placeholder="••••"
                maxLength={6}
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/[^0-9]/g, ''))}
                disabled={saving}
              />
            </label>
          </>
        )}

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
            {saving ? 'সেভ হচ্ছে…' : 'সেভ করুন'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
