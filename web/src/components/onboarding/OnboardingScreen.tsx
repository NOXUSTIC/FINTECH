import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, Trash2, Lock, Compass } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { SpendingStyle } from '../../types/finance';
import { NewBill } from '../../services/store';
import { fmt, nextPayday, shortDate, todayISO } from '../../services/engine';
import { Button, Card, Field, Input, PinPad, Select, num } from '../common/ui';
import { BillForm, BILL_PRESETS } from '../settings/BillForm';

const CURRENCIES = ['¥', '$', '€', '£', '৳', '₹'];
const STEPS = ['Income', 'Balances', 'Bills', 'PIN'];

export const OnboardingScreen: React.FC = () => {
  const { data, completeOnboarding, signOut, isCloud, user } = useFinance();
  const p = data.profile;
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState(p.display_name);
  const [currency, setCurrency] = useState(p.currency || '¥');
  const [income, setIncome] = useState(p.monthly_income ? String(p.monthly_income) : '');
  const [payDay, setPayDay] = useState(String(p.pay_day || 1));
  const [cash, setCash] = useState(p.cash_on_hand ? String(p.cash_on_hand) : '');
  const [savings, setSavings] = useState(p.savings_pot ? String(p.savings_pot) : '');
  const [goal, setGoal] = useState(p.savings_goal ? String(p.savings_goal) : '');
  const [baseline, setBaseline] = useState(p.daily_baseline ? String(p.daily_baseline) : '');
  const [style, setStyle] = useState<SpendingStyle>(p.spending_style);
  const [bills, setBills] = useState<NewBill[]>([]);
  const [billDraft, setBillDraft] = useState<Partial<NewBill> | null>(null);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');

  const validate = (): string | null => {
    if (step === 0) {
      if (!(num(income) > 0)) return 'Enter your monthly take-home income.';
      const d = Number(payDay);
      if (!(d >= 1 && d <= 31)) return 'Payday must be a day between 1 and 31.';
    }
    if (step === 1 && num(cash) < 0) return 'Cash on hand cannot be negative.';
    return null;
  };

  const next = () => {
    const v = validate();
    setError(v);
    if (!v) setStep(step + 1);
  };

  const finish = async (withPin: boolean) => {
    if (withPin && (pin.length !== 6 || pin !== pin2)) return setError('Enter the same 6 digits twice.');
    setBusy(true);
    await completeOnboarding(
      {
        display_name: name.trim(),
        currency,
        monthly_income: num(income),
        pay_day: Number(payDay),
        cash_on_hand: num(cash),
        savings_pot: num(savings),
        savings_goal: num(goal),
        daily_baseline: num(baseline),
        spending_style: style,
      },
      bills,
      withPin ? pin : null
    );
    setBusy(false);
  };

  const payday = nextPayday(todayISO(), Number(payDay) || 1);

  return (
    <div className="flex-1 p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-full bg-teal-100 dark:bg-teal-950 flex items-center justify-center text-teal-800 dark:text-teal-300">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold">Set up ProAct</h2>
            <p className="text-[11px] text-slate-500">
              Step {step + 1} of {STEPS.length} · {STEPS[step]}
            </p>
          </div>
        </div>
        {isCloud && (
          <button onClick={signOut} className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
            Sign out ({user.email})
          </button>
        )}
      </div>

      <div className="flex gap-1.5">
        {STEPS.map((s, i) => (
          <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-teal-800 dark:bg-teal-400' : 'bg-slate-200 dark:bg-slate-700'}`} />
        ))}
      </div>

      {step === 0 && (
        <Card className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">Your income and payday set how long your money has to last.</p>
          <Field label="Your first name (optional)">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Currency">
              <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <div className="col-span-2">
              <Field label="Monthly take-home income">
                <Input type="number" inputMode="decimal" min="0" value={income} onChange={(e) => setIncome(e.target.value)} />
              </Field>
            </div>
          </div>
          <Field label="Payday (day of the month)" hint={`Next payday: ${shortDate(payday)}`}>
            <Input type="number" min="1" max="31" value={payDay} onChange={(e) => setPayDay(e.target.value)} />
          </Field>
        </Card>
      )}

      {step === 1 && (
        <Card className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">What you have right now. You can update these any time.</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cash on hand" hint="Wallet + spending account">
              <Input type="number" inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} />
            </Field>
            <Field label="Savings pot">
              <Input type="number" inputMode="decimal" min="0" value={savings} onChange={(e) => setSavings(e.target.value)} />
            </Field>
            <Field label="Savings goal">
              <Input type="number" inputMode="decimal" min="0" value={goal} onChange={(e) => setGoal(e.target.value)} />
            </Field>
            <Field label="Daily food & transit" hint="Reserved every day">
              <Input type="number" inputMode="decimal" min="0" value={baseline} onChange={(e) => setBaseline(e.target.value)} />
            </Field>
          </div>
          <Field label="How strict should purchase advice be?">
            <div className="grid grid-cols-3 gap-1.5">
              {(['Frugal Saver', 'Balanced', 'Luxury Lover'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStyle(s)}
                  className={`py-2 px-1 text-xs font-semibold rounded-xl border ${
                    style === s ? 'bg-teal-800 text-white border-teal-800' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {s === 'Frugal Saver' ? 'Strict' : s === 'Balanced' ? 'Balanced' : 'Relaxed'}
                </button>
              ))}
            </div>
          </Field>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">Add the bills you pay regularly. ProAct sets money aside for every bill due before payday.</p>
          {bills.map((b, i) => (
            <div key={i} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
              <div>
                <p className="font-semibold">{b.name}</p>
                <p className="text-slate-500">
                  {b.frequency} · next {shortDate(b.next_due)} · {b.category}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold">{fmt(currency, b.amount, 2)}</span>
                <button onClick={() => setBills(bills.filter((_, j) => j !== i))} aria-label={`Remove ${b.name}`} className="text-slate-400 hover:text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
          {billDraft ? (
            <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
              <BillForm
                initial={billDraft}
                submitLabel="Add"
                onCancel={() => setBillDraft(null)}
                onSubmit={(b) => {
                  setBills([...bills, b]);
                  setBillDraft(null);
                }}
              />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {BILL_PRESETS.filter((pr) => !bills.some((b) => b.name === pr.name)).map((pr) => (
                  <button
                    key={pr.name}
                    onClick={() => setBillDraft(pr)}
                    className="px-2.5 py-1 rounded-full text-xs bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950 border border-slate-200 dark:border-slate-700"
                  >
                    + {pr.name}
                  </button>
                ))}
              </div>
              <Button variant="secondary" size="sm" onClick={() => setBillDraft({})}>
                <Plus className="w-4 h-4" /> Custom bill
              </Button>
            </>
          )}
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-800 dark:text-teal-400" />
            <p className="text-sm font-semibold">Payment PIN</p>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            You confirm bill payments with this 6-digit PIN. Only a salted hash is stored.
          </p>
          <p className="text-xs font-semibold text-center pt-2">{pin.length < 6 ? 'Choose a PIN' : 'Enter it again'}</p>
          {pin.length < 6 ? <PinPad value={pin} onChange={setPin} /> : <PinPad value={pin2} onChange={setPin2} onComplete={() => setError(null)} />}
          {pin.length === 6 && pin2.length === 6 && pin !== pin2 && <p className="text-xs text-rose-600 text-center">The PINs do not match.</p>}
        </Card>
      )}

      {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

      <div className="flex gap-2">
        {step > 0 && (
          <Button variant="secondary" onClick={() => (step === 3 && pin.length === 6 ? (setPin(''), setPin2('')) : setStep(step - 1))}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
        )}
        {step < 3 ? (
          <Button className="flex-1" onClick={next}>
            {step === 2 && bills.length === 0 ? 'Skip for now' : 'Continue'} <ArrowRight className="w-4 h-4" />
          </Button>
        ) : (
          <>
            <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => finish(false)}>
              Skip PIN
            </Button>
            <Button className="flex-1" disabled={busy || pin.length !== 6 || pin !== pin2} onClick={() => finish(true)}>
              {busy ? 'Saving…' : 'Finish'}
            </Button>
          </>
        )}
      </div>
    </div>
  );
};
