import React, { useState } from 'react';
import { CATEGORIES, Category, Transaction } from '../../types/finance';
import { guessCategory, todayISO } from '../../services/engine';
import { Button, Field, Input, Select, num } from '../common/ui';

export type TxDraft = Pick<Transaction, 'date' | 'merchant' | 'amount' | 'category' | 'source'>;

export const TransactionForm: React.FC<{
  initial?: Partial<Transaction>;
  submitLabel?: string;
  onSubmit: (t: TxDraft) => void | Promise<void>;
  onCancel?: () => void;
}> = ({ initial, submitLabel = 'Save', onSubmit, onCancel }) => {
  const [merchant, setMerchant] = useState(initial?.merchant || '');
  const [amount, setAmount] = useState(initial?.amount != null ? String(initial.amount) : '');
  const [date, setDate] = useState(initial?.date || todayISO());
  const [category, setCategory] = useState<Category>(initial?.category || 'Groceries');
  const [touchedCategory, setTouchedCategory] = useState(!!initial?.category);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchant.trim()) return setError('What was it for?');
    if (!(num(amount) > 0)) return setError('Enter an amount above zero.');
    if (date > todayISO()) return setError('The date cannot be in the future.');
    setBusy(true);
    await onSubmit({
      merchant: merchant.trim().slice(0, 120),
      amount: Math.round(num(amount) * 100) / 100,
      date,
      category,
      source: initial?.source || 'Manual',
    });
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount">
          <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <Field label="Date">
          <Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Where / what">
        <Input
          value={merchant}
          onChange={(e) => {
            setMerchant(e.target.value);
            if (!touchedCategory) {
              const g = guessCategory(e.target.value);
              if (g.confident) setCategory(g.category);
            }
          }}
          placeholder="e.g. Supermarket, Metro, Coffee"
        />
      </Field>
      <Field label="Category">
        <Select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as Category);
            setTouchedCategory(true);
          }}
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </Field>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {onCancel && (
          <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
};
