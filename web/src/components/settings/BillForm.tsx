import React, { useState } from 'react';
import { Bill, CATEGORIES, Category, FREQUENCIES, Frequency } from '../../types/finance';
import { NewBill } from '../../services/store';
import { addMonths, todayISO } from '../../services/engine';
import { Button, Field, Input, Select, num } from '../common/ui';

export const BILL_PRESETS: { name: string; category: Category; frequency: Frequency }[] = [
  { name: 'Rent', category: 'Housing', frequency: 'Monthly' },
  { name: 'Electricity', category: 'Utilities', frequency: 'Monthly' },
  { name: 'Water', category: 'Utilities', frequency: 'Monthly' },
  { name: 'Internet', category: 'Utilities', frequency: 'Monthly' },
  { name: 'Phone', category: 'Utilities', frequency: 'Monthly' },
  { name: 'Health insurance', category: 'Health', frequency: 'Monthly' },
  { name: 'Transit pass', category: 'Transport', frequency: 'Monthly' },
  { name: 'Streaming', category: 'Subscriptions', frequency: 'Monthly' },
  { name: 'Gym', category: 'Subscriptions', frequency: 'Monthly' },
];

export const BillForm: React.FC<{
  initial?: Partial<Bill>;
  submitLabel?: string;
  onSubmit: (b: NewBill) => void | Promise<void>;
  onCancel?: () => void;
}> = ({ initial, submitLabel = 'Save bill', onSubmit, onCancel }) => {
  const [name, setName] = useState(initial?.name || '');
  const [amount, setAmount] = useState(initial?.amount != null ? String(initial.amount) : '');
  const [frequency, setFrequency] = useState<Frequency>(initial?.frequency || 'Monthly');
  const [category, setCategory] = useState<Category>(initial?.category || 'Utilities');
  const [nextDue, setNextDue] = useState(initial?.next_due || addMonths(todayISO(), 0));
  const [isProtected, setIsProtected] = useState(initial?.is_protected ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Give the bill a name.');
    if (!(num(amount) > 0)) return setError('Enter an amount above zero.');
    if (!nextDue) return setError('Pick the next due date.');
    setBusy(true);
    await onSubmit({
      name: name.trim().slice(0, 80),
      amount: Math.round(num(amount) * 100) / 100,
      previous_amount: initial?.previous_amount ?? null,
      frequency,
      category,
      next_due: nextDue,
      is_protected: isProtected,
    });
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent" />
        </Field>
        <Field label="Amount">
          <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="How often">
          <Select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            {FREQUENCIES.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
        </Field>
        <Field label="Category">
          <Select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Next due date">
        <Input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
        <input type="checkbox" checked={isProtected} onChange={(e) => setIsProtected(e.target.checked)} className="accent-teal-800" />
        Protected — never suggest cutting this
      </label>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      <div className="flex gap-2">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} className="flex-1">
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={busy} className="flex-1">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
};
