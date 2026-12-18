import React, { useState } from 'react';
import { User, Receipt, Lock, Database, LogOut, Plus, Trash2, Download, Upload, KeyRound, AlertTriangle } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { Bill, SpendingStyle } from '../../types/finance';
import { auth } from '../../services/auth';
import { hashPin, shortDate } from '../../services/engine';
import { Button, Card, Field, Input, Modal, PinPad, SectionTitle, Select, num } from '../common/ui';
import { BillForm } from './BillForm';

const CURRENCIES = ['¥', '$', '€', '£', '৳', '₹'];

const ProfileSection: React.FC = () => {
  const { data, saveProfile } = useFinance();
  const p = data.profile;
  const [f, setF] = useState({
    display_name: p.display_name,
    currency: p.currency,
    monthly_income: String(p.monthly_income),
    pay_day: String(p.pay_day),
    daily_baseline: String(p.daily_baseline),
    savings_goal: String(p.savings_goal),
    daily_transfer_cap: String(p.daily_transfer_cap),
    spending_style: p.spending_style,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const day = Number(f.pay_day);
    if (!(day >= 1 && day <= 31)) return setError('Payday must be between 1 and 31.');
    if (num(f.monthly_income) < 0) return setError('Income cannot be negative.');
    setError(null);
    await saveProfile(
      {
        display_name: f.display_name.trim(),
        currency: f.currency,
        monthly_income: num(f.monthly_income),
        pay_day: day,
        daily_baseline: Math.max(0, num(f.daily_baseline)),
        savings_goal: Math.max(0, num(f.savings_goal)),
        daily_transfer_cap: Math.max(0, num(f.daily_transfer_cap)),
        spending_style: f.spending_style as SpendingStyle,
      },
      'Profile settings changed'
    );
  };

  return (
    <Card>
      <SectionTitle>
        <span className="flex items-center gap-1.5">
          <User className="w-3.5 h-3.5" /> Profile & budget
        </span>
      </SectionTitle>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <Field label="Name">
              <Input value={f.display_name} onChange={set('display_name')} />
            </Field>
          </div>
          <Field label="Currency">
            <Select value={f.currency} onChange={set('currency')}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Monthly income">
            <Input type="number" inputMode="decimal" min="0" value={f.monthly_income} onChange={set('monthly_income')} />
          </Field>
          <Field label="Payday (day of month)">
            <Input type="number" min="1" max="31" value={f.pay_day} onChange={set('pay_day')} />
          </Field>
          <Field label="Daily food & transit">
            <Input type="number" inputMode="decimal" min="0" value={f.daily_baseline} onChange={set('daily_baseline')} />
          </Field>
          <Field label="Savings goal">
            <Input type="number" inputMode="decimal" min="0" value={f.savings_goal} onChange={set('savings_goal')} />
          </Field>
          <Field label="Daily savings-move limit" hint="T3 cap per day">
            <Input type="number" inputMode="decimal" min="0" value={f.daily_transfer_cap} onChange={set('daily_transfer_cap')} />
          </Field>
          <Field label="Advice style">
            <Select value={f.spending_style} onChange={set('spending_style')}>
              <option value="Frugal Saver">Strict</option>
              <option value="Balanced">Balanced</option>
              <option value="Luxury Lover">Relaxed</option>
            </Select>
          </Field>
        </div>
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <Button type="submit" className="w-full">
          Save profile
        </Button>
      </form>
    </Card>
  );
};

const BillsSection: React.FC = () => {
  const { data, money, addBill, updateBill, deleteBill } = useFinance();
  const [editing, setEditing] = useState<Bill | 'new' | null>(null);
  const bills = [...data.bills].sort((a, b) => a.next_due.localeCompare(b.next_due));

  return (
    <Card>
      <SectionTitle
        right={
          <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
            <Plus className="w-3.5 h-3.5" /> Add
          </Button>
        }
      >
        <span className="flex items-center gap-1.5">
          <Receipt className="w-3.5 h-3.5" /> Bills & subscriptions
        </span>
      </SectionTitle>
      {bills.length === 0 ? (
        <p className="text-xs text-slate-500">No bills yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {bills.map((b) => (
            <li key={b.id}>
              <button onClick={() => setEditing(b)} className="w-full py-2.5 flex justify-between items-center text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-1">
                <div>
                  <p className="text-sm font-medium flex items-center gap-1">
                    {b.name}
                    {b.is_protected && <Lock className="w-3 h-3 text-teal-700" />}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {b.frequency} · {b.category} · next {shortDate(b.next_due)}
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold">{money(b.amount, 2)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add bill' : 'Edit bill'}>
        {editing !== null && (
          <div className="space-y-2">
            <BillForm
              initial={editing === 'new' ? undefined : editing}
              onCancel={() => setEditing(null)}
              onSubmit={async (b) => {
                if (editing === 'new') await addBill(b);
                else await updateBill(editing.id, b);
                setEditing(null);
              }}
            />
            {editing !== 'new' && (
              <Button
                variant="ghost"
                className="w-full text-rose-600"
                onClick={async () => {
                  if (confirm(`Remove ${editing.name}?`)) {
                    await deleteBill(editing.id);
                    setEditing(null);
                  }
                }}
              >
                <Trash2 className="w-4 h-4" /> Remove bill
              </Button>
            )}
          </div>
        )}
      </Modal>
    </Card>
  );
};

const SecuritySection: React.FC = () => {
  const { data, user, setPin, isCloud, notify } = useFinance();
  const hasPin = !!data.profile.pin_hash;
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<'old' | 'new' | 'confirm'>('new');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState('');

  const start = () => {
    setStage(hasPin ? 'old' : 'new');
    setA('');
    setB('');
    setError(null);
    setOpen(true);
  };

  const onOld = async (v: string) => {
    if ((await hashPin(v, user.id)) === data.profile.pin_hash) {
      setStage('new');
      setA('');
      setError(null);
    } else {
      setError('That is not your current PIN.');
      setA('');
    }
  };

  return (
    <Card>
      <SectionTitle>
        <span className="flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5" /> Security
        </span>
      </SectionTitle>
      <div className="space-y-2">
        <Button variant="secondary" className="w-full" onClick={start}>
          <KeyRound className="w-4 h-4" /> {hasPin ? 'Change payment PIN' : 'Set payment PIN'}
        </Button>
        {isCloud && (
          <Button variant="secondary" className="w-full" onClick={() => setPwOpen(true)}>
            <Lock className="w-4 h-4" /> Change password
          </Button>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={stage === 'old' ? 'Enter current PIN' : stage === 'new' ? 'Choose a new PIN' : 'Repeat new PIN'}>
        {error && <p className="text-xs text-rose-600 text-center">{error}</p>}
        {stage === 'old' && <PinPad value={a} onChange={setA} onComplete={onOld} />}
        {stage === 'new' && (
          <PinPad
            value={a}
            onChange={setA}
            onComplete={() => {
              setStage('confirm');
              setError(null);
            }}
          />
        )}
        {stage === 'confirm' && (
          <PinPad
            value={b}
            onChange={setB}
            onComplete={async (v) => {
              if (v !== a) {
                setError('The PINs do not match. Start again.');
                setStage('new');
                setA('');
                setB('');
                return;
              }
              await setPin(v);
              setOpen(false);
            }}
          />
        )}
      </Modal>

      <Modal open={pwOpen} onClose={() => setPwOpen(false)} title="Change password">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw.length < 8) return notify('Use at least 8 characters.', 'error');
            try {
              await auth.updatePassword(pw);
              notify('Password changed');
              setPw('');
              setPwOpen(false);
            } catch (err) {
              notify((err as Error).message, 'error');
            }
          }}
        >
          <Field label="New password">
            <Input type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full">
            Save
          </Button>
        </form>
      </Modal>
    </Card>
  );
};

const AccountSection: React.FC = () => {
  const { user, isCloud, exportData, signOut, deleteAccount, setIsImportOpen } = useFinance();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState('');

  return (
    <Card>
      <SectionTitle>
        <span className="flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5" /> Data & account
        </span>
      </SectionTitle>
      <p className="text-xs text-slate-500 mb-3">
        {isCloud ? (
          <>
            Signed in as <span className="font-semibold text-slate-700 dark:text-slate-300">{user.email}</span>. Your data is stored in your private account.
          </>
        ) : (
          'Local mode: your data is stored only in this browser. Configure Supabase to enable accounts and sync.'
        )}
      </p>
      <div className="space-y-2">
        <Button variant="secondary" className="w-full" onClick={() => setIsImportOpen(true)}>
          <Upload className="w-4 h-4" /> Import transactions
        </Button>
        <Button variant="secondary" className="w-full" onClick={exportData}>
          <Download className="w-4 h-4" /> Export all my data (JSON)
        </Button>
        {isCloud && (
          <Button variant="secondary" className="w-full" onClick={signOut}>
            <LogOut className="w-4 h-4" /> Sign out
          </Button>
        )}
        <Button variant="ghost" className="w-full text-rose-600" onClick={() => setConfirmDelete(true)}>
          <Trash2 className="w-4 h-4" /> {isCloud ? 'Delete account' : 'Erase local data'}
        </Button>
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={isCloud ? 'Delete account' : 'Erase local data'} icon={<AlertTriangle className="w-4 h-4" />}>
        <div className="space-y-3 text-sm">
          <p>This permanently deletes your profile, bills, transactions, chat and audit log. It cannot be undone. Export your data first if you want a copy.</p>
          <Field label='Type "DELETE" to confirm'>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} />
          </Field>
          <Button variant="danger" className="w-full" disabled={typed !== 'DELETE'} onClick={deleteAccount}>
            Delete everything
          </Button>
        </div>
      </Modal>
    </Card>
  );
};

export const SettingsScreen: React.FC = () => (
  <div className="space-y-4 pb-6">
    <h2 className="text-base font-bold">Settings</h2>
    <ProfileSection />
    <BillsSection />
    <SecuritySection />
    <AccountSection />
  </div>
);
