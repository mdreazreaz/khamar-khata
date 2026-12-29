import { useState, type FormEvent } from 'react';
import type { Partner } from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { cx, initialOf } from '../lib/format';

interface LoginModalProps {
  partners: Partner[];
  onLogin: (partnerId: number, pin: string) => Promise<void>;
  onViewer: () => void;
  error?: string | null;
  busy?: boolean;
}

export function LoginModal({ partners, onLogin, onViewer, error, busy }: LoginModalProps) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const selected = partners.find((partner) => partner.id === selectedId) ?? null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) {
      setLocalError('আগে নিজের নাম বেছে নিন।');
      return;
    }
    if (!/^\d{4,6}$/.test(pin)) {
      setLocalError('পিন হবে ৪ থেকে ৬ অঙ্কের।');
      return;
    }
    setLocalError(null);
    await onLogin(selected.id, pin);
  };

  return (
    <Modal title="কে লিখছেন?" onClose={onViewer}>
      <form onSubmit={submit}>
        <div className="login-list">
          {partners
            .filter((partner) => !partner.isDealer)
            .map((partner) => (
            <button
              key={partner.id}
              type="button"
              className={cx('identity-option', selectedId === partner.id && 'selected')}
              onClick={() => {
                setSelectedId(partner.id);
                setLocalError(null);
              }}
            >
              <span className="identity-avatar">{initialOf(partner.name)}</span>
              <span className="identity-name">{partner.name}</span>
              {selectedId === partner.id && <Icon name="check" size={18} />}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field-label">পিন (৪–৬ অঙ্ক)</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••"
          />
        </label>
        {(localError || error) && (
          <div className="form-error" role="alert">
            <Icon name="info" size={16} />
            <span>{localError ?? error}</span>
          </div>
        )}
        <div className="modal-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'ঢোকা হচ্ছে…' : 'ঢুকুন'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onViewer}>
            শুধু দেখতে চাই
          </button>
        </div>
      </form>
    </Modal>
  );
}
