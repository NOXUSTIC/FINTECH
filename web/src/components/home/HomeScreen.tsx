import React, { useState } from 'react';
import { ShieldAlert, CheckCircle2, CheckSquare, FileSpreadsheet, Bot, Plus, CalendarClock, Pencil } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { shortDate } from '../../services/engine';
import { Button, Card, Field, Input, Modal, num } from '../common/ui';
import { TransactionForm } from '../activity/TransactionForm';

export const HomeScreen: React.FC = () => {
  const { data, runway, facts, money, setActiveTab, setIsImportOpen, saveProfile, addTransaction } = useFinance();
  const p = data.profile;
  const [editBalance, setEditBalance] = useState(false);
  const [adding, setAdding] = useState(false);
  const [cashInput, setCashInput] = useState('');
  const [savingsInput, setSavingsInput] = useState('');

  // Scale by the days before payday so the salary spike does not flatten the rest of the chart.
  const maxBal = Math.max(1, ...runway.days.filter((d) => !d.isPayday).map((d) => Math.abs(d.balance)));
  const goalPct = p.savings_goal > 0 ? Math.min(100, Math.round((p.savings_pot / p.savings_goal) * 100)) : 0;
  const recent = data.transactions.slice(0, 4);
  const upcoming = runway.committedList.slice(0, 4);

  return (
    <div className="space-y-4 pb-6">
      {runway.isShortfall && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100 space-y-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <h3 className="text-sm font-bold">Shortfall before payday</h3>
          </div>
          <p className="text-xs leading-relaxed">
            You are <span className="font-bold">{money(Math.abs(runway.safeToSpend))}</span> short of covering your bills and daily baseline until {shortDate(runway.nextPayday)}.
            {runway.shortfallDate && <> Your balance is projected to go negative around {shortDate(runway.shortfallDate)}.</>}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="danger" onClick={() => setActiveTab('agent')}>
              Ask the assistant
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setActiveTab('insights')}>
              See where it goes
            </Button>
          </div>
        </div>
      )}

      <Card className="p-5 space-y-4">
        <div>
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Safe to spend per day</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-4xl font-extrabold tracking-tight font-mono">{money(runway.safeToday, runway.safeToday % 1 ? 1 : 0)}</span>
            <span className="text-xs text-slate-500 font-medium">
              / day · {runway.daysToPayday} day{runway.daysToPayday === 1 ? '' : 's'} to payday
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {money(runway.committedBills)} in bills and {money(runway.reservedBaseline)} for daily needs ({money(p.daily_baseline)}/day) are already set aside.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-2">
            <span className="font-medium">Projected balance</span>
            <span className="font-mono text-[11px]">Payday {shortDate(runway.nextPayday)}</span>
          </div>
          <div className="flex items-end gap-[3px] h-20 overflow-x-auto">
            {runway.days.map((d, i) => (
              <div
                key={d.date}
                className="flex-1 min-w-[6px] h-full flex flex-col justify-end group relative"
                title={`${d.label}: ${money(d.balance)}${d.bills.length ? ` · ${d.bills.map((b) => `${b.name} ${money(b.amount)}`).join(', ')}` : ''}`}
              >
                <div
                  style={{ height: `${d.isPayday ? 100 : Math.min(100, Math.max(6, (Math.abs(d.balance) / maxBal) * 90))}%` }}
                  className={`w-full rounded-sm ${
                    d.isDeficit ? 'bg-rose-500' : d.isPayday ? 'bg-emerald-600' : d.bills.length ? 'bg-amber-500' : i === 0 ? 'bg-teal-700 dark:bg-teal-500' : 'bg-teal-600/60'
                  }`}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-slate-500 mt-1 font-mono">
            <span>Today</span>
            <span>{shortDate(runway.nextPayday)}</span>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-600 dark:text-slate-400 pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-teal-700 inline-block" /> Balance</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-amber-500 inline-block" /> Bill due</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-rose-500 inline-block" /> Below zero</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" /> Payday</span>
          </div>
        </div>
      </Card>

      <Card className="flex items-center justify-between">
        <div>
          <span className="text-xs text-slate-500">Safe until payday</span>
          <p className={`text-lg font-bold font-mono ${runway.isShortfall ? 'text-rose-600' : 'text-teal-800 dark:text-teal-400'}`}>{money(runway.safeToSpend)}</p>
          <p className="text-xs text-slate-500">Health score {facts.health_score}/100</p>
        </div>
        <div
          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
            runway.isShortfall ? 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300' : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {runway.isShortfall ? <ShieldAlert className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          {runway.isShortfall ? 'Shortfall' : 'Bills covered'}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => {
            setCashInput(String(p.cash_on_hand));
            setSavingsInput(String(p.savings_pot));
            setEditBalance(true);
          }}
          className="text-left p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600"
        >
          <span className="text-[11px] text-slate-500 flex items-center justify-between">
            Cash on hand <Pencil className="w-3 h-3" />
          </span>
          <p className="text-lg font-bold font-mono mt-0.5">{money(p.cash_on_hand)}</p>
          <span className="text-[10px] text-slate-400">Tap to update</span>
        </button>
        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <span className="text-[11px] text-slate-500">Savings pot</span>
          <p className="text-lg font-bold font-mono mt-0.5">{money(p.savings_pot)}</p>
          {p.savings_goal > 0 ? (
            <div className="mt-1">
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-teal-700" style={{ width: `${goalPct}%` }} />
              </div>
              <span className="text-[10px] text-teal-700 dark:text-teal-400">
                {goalPct}% of {money(p.savings_goal)}
              </span>
            </div>
          ) : (
            <span className="text-[10px] text-slate-400">No goal set</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'Add expense', icon: Plus, onClick: () => setAdding(true), primary: true },
          { label: 'Can I buy this?', icon: CheckSquare, onClick: () => setActiveTab('check') },
          { label: 'Import', icon: FileSpreadsheet, onClick: () => setIsImportOpen(true) },
          { label: 'Ask', icon: Bot, onClick: () => setActiveTab('agent') },
        ].map((a) => (
          <button
            key={a.label}
            onClick={a.onClick}
            className={`p-2.5 rounded-2xl flex flex-col items-center justify-center text-center gap-1 shadow-xs active:scale-[.98] ${
              a.primary
                ? 'bg-teal-800 dark:bg-teal-700 text-white hover:bg-teal-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <a.icon className={`w-5 h-5 ${a.primary ? '' : 'text-teal-800 dark:text-teal-400'}`} />
            <span className="text-[11px] font-semibold leading-tight">{a.label}</span>
          </button>
        ))}
      </div>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5" /> Due before payday
          </h3>
          <button onClick={() => setActiveTab('settings')} className="text-[11px] text-teal-800 dark:text-teal-400 font-semibold">
            Manage bills
          </button>
        </div>
        {upcoming.length === 0 ? (
          <p className="text-xs text-slate-500">No bills due before {shortDate(runway.nextPayday)}.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcoming.map((b, i) => (
              <li key={b.id + i} className="py-2 flex justify-between text-xs">
                <span>
                  {b.name} <span className={b.overdue ? 'text-rose-600 font-semibold' : 'text-slate-500'}>· {b.overdue ? `overdue since ${shortDate(b.due)}` : shortDate(b.due)}</span>
                </span>
                <span className="font-mono font-semibold">{money(b.amount, 2)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">Recent spending</h3>
          <button onClick={() => setActiveTab('activity')} className="text-[11px] text-teal-800 dark:text-teal-400 font-semibold">
            See all
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="text-xs text-slate-500">Nothing yet. Add an expense or import your wallet history.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {recent.map((t) => (
              <li key={t.id} className="py-2 flex justify-between text-xs">
                <span className="truncate pr-2">
                  {t.merchant} <span className="text-slate-500">· {shortDate(t.date)}</span>
                </span>
                <span className={`font-mono font-semibold shrink-0 ${t.flagged ? 'line-through text-slate-400' : ''}`}>{money(t.amount, 2)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={editBalance} onClose={() => setEditBalance(false)} title="Update balances">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            await saveProfile({ cash_on_hand: num(cashInput), savings_pot: Math.max(0, num(savingsInput)) }, 'Balances updated manually');
            setEditBalance(false);
          }}
        >
          <Field label="Cash on hand" hint="What you can spend right now across wallet and spending accounts.">
            <Input type="number" inputMode="decimal" step="0.01" value={cashInput} onChange={(e) => setCashInput(e.target.value)} autoFocus />
          </Field>
          <Field label="Savings pot">
            <Input type="number" inputMode="decimal" min="0" step="0.01" value={savingsInput} onChange={(e) => setSavingsInput(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full">
            Save
          </Button>
        </form>
      </Modal>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add expense" icon={<Plus className="w-4 h-4" />}>
        <TransactionForm
          onSubmit={async (t) => {
            await addTransaction(t);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      </Modal>
    </div>
  );
};
