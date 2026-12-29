import { useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Partner } from '../../shared/types';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { cx, initialOf } from '../lib/format';

interface NewBookModalProps {
  partners: Partner[];
  offline: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    partnerIds: number[];
    newPartnerNames: string[];
    newPartnerPins: string[];
  }) => Promise<void>;
}

export function NewBookModal({ partners, offline, onClose, onSubmit }: NewBookModalProps) {
  const [name, setName] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(
    () => new Set(partners.filter((partner) => !partner.isDealer).map((partner) => partner.id)),
  );
  const [newNames, setNewNames] = useState<string[]>([]);
  const [newPins, setNewPins] = useState<Map<string, string>>(new Map());
  const [newNameInput, setNewNameInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectablePartners = partners.filter((partner) => !partner.isDealer);
  const totalPartners = selectedIds.size + newNames.length;

  const togglePartner = (partnerId: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(partnerId)) next.delete(partnerId);
      else next.add(partnerId);
      return next;
    });
    setError(null);
  };

  const addNewPartner = () => {
    const cleanName = newNameInput.trim().replace(/\s+/g, ' ');
    if (!cleanName) {
      setError('নতুন পার্টনারের নাম লিখুন।');
      return;
    }
    if (cleanName.length > 40) {
      setError('নাম সর্বোচ্চ ৪০ অক্ষরের হতে পারবে।');
      return;
    }
    const lower = cleanName.toLocaleLowerCase();
    if (partners.some((partner) => partner.name.trim().toLocaleLowerCase() === lower)) {
      setError('এই নামে পার্টনার আগে থেকেই আছে। উপরের তালিকা থেকে তাকে বেছে নিন।');
      return;
    }
    if (newNames.some((existing) => existing.trim().toLocaleLowerCase() === lower)) {
      setError('এই নামটি ইতিমধ্যে যোগ করা হয়েছে।');
      return;
    }
    if (!/^\d{4,6}$/.test(newPinInput)) {
      setError('পিন হবে ৪ থেকে ৬ অঙ্কের, শুধু সংখ্যা।');
      return;
    }
    setNewNames((current) => [...current, cleanName]);
    setNewPins((current) => {
      const next = new Map(current);
      next.set(cleanName, newPinInput);
      return next;
    });
    setNewNameInput('');
    setNewPinInput('');
    setError(null);
  };

  const handleNewPartnerKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addNewPartner();
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (offline) {
      setError('ইন্টারনেট নেই। অনলাইনে এলে আবার চেষ্টা করুন।');
      return;
    }
    const cleanBookName = name.trim().replace(/\s+/g, ' ');
    if (!cleanBookName) {
      setError('খাতার একটি নাম দিন।');
      return;
    }
    if (cleanBookName.length > 60) {
      setError('খাতার নাম সর্বোচ্চ ৬০ অক্ষরের হতে পারবে।');
      return;
    }
    if (totalPartners === 0) {
      setError('অন্তত একজন পার্টনার থাকতে হবে।');
      return;
    }
    for (const newName of newNames) {
      const pin = newPins.get(newName) ?? '';
      if (!/^\d{4,6}$/.test(pin)) {
        setError(`${newName}-এর জন্য ৪ থেকে ৬ অঙ্কের পিন দিন।`);
        return;
      }
    }

    setError(null);
    setSaving(true);
    try {
      const partnerIds = partners
        .filter((partner) => selectedIds.has(partner.id))
        .map((partner) => partner.id);
      await onSubmit({
        name: cleanBookName,
        partnerIds,
        newPartnerNames: newNames,
        newPartnerPins: newNames.map((newName) => newPins.get(newName) ?? ''),
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'খাতা তৈরি করা যায়নি। আবার চেষ্টা করুন।',
      );
      setSaving(false);
    }
  };

  return (
    <Modal title="নতুন খাতা খুলুন" onClose={onClose} size="lg">
      <form className="form" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field-label">খাতার নাম</span>
          <input
            type="text"
            className="input"
            placeholder="যেমন: শীতকালীন চেইন ২০২৬"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={saving}
            autoFocus
            required
          />
        </label>

        <div className="field">
          <span className="field-label">এই খাতার পার্টনার</span>
          <div className="partner-pick-grid">
            {selectablePartners.map((partner) => {
              const selected = selectedIds.has(partner.id);
              return (
                <button
                  key={partner.id}
                  type="button"
                  className={cx('partner-pick', selected && 'selected')}
                  onClick={() => togglePartner(partner.id)}
                  aria-pressed={selected}
                  disabled={saving}
                >
                  <span className={cx('avatar', selected ? 'avatar-green' : 'avatar-sand')}>
                    {initialOf(partner.name)}
                  </span>
                  <span className="partner-pick-name">{partner.name}</span>
                  <span className="partner-pick-check" aria-hidden="true">
                    {selected ? <Icon name="check" size={14} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="new-partner-box">
          <span className="field-label">নতুন পার্টনার যোগ করুন</span>
          <div className="inline-add">
            <input
              type="text"
              className="input"
              placeholder="নতুন পার্টনারের নাম"
              maxLength={40}
              value={newNameInput}
              onChange={(event) => setNewNameInput(event.target.value)}
              onKeyDown={handleNewPartnerKeyDown}
              disabled={saving}
            />
            <input
              type="password"
              inputMode="numeric"
              className="input pin-input"
              placeholder="পিন (৪–৬ অঙ্ক)"
              autoComplete="off"
              maxLength={6}
              value={newPinInput}
              onChange={(event) => setNewPinInput(event.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={handleNewPartnerKeyDown}
              disabled={saving}
            />
            <button type="button" className="btn btn-secondary" onClick={addNewPartner} disabled={saving}>
              <Icon name="plus" size={16} />
              যোগ করুন
            </button>
          </div>
          {newNames.length > 0 ? (
            <div className="new-name-chips">
              {newNames.map((newName) => (
                <span key={newName} className="chip chip-new">
                  <Icon name="user" size={13} />
                  {newName}
                  <button
                    type="button"
                    onClick={() => {
                      setNewNames((current) => current.filter((item) => item !== newName));
                      setNewPins((current) => {
                        const next = new Map(current);
                        next.delete(newName);
                        return next;
                      });
                    }}
                    aria-label={`${newName} বাদ দিন`}
                    disabled={saving}
                  >
                    <Icon name="close" size={13} />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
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
            <span>ইন্টারনেট নেই — এখন খাতা তৈরি করা যাবে না।</span>
          </div>
        ) : null}

        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            বাতিল
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || offline}>
            {saving ? 'খাতা তৈরি হচ্ছে…' : 'খাতা তৈরি করুন'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
