import React, { useMemo, useState } from 'react';
import { Plus, Search, ShieldAlert, AlertTriangle, ListOrdered, FileSpreadsheet, Trash2 } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { Transaction } from '../../types/finance';
import { availableMonths, monthKey, monthLabel, parseISODate } from '../../services/engine';
import { Button, Card, EmptyState, Input, Modal, Select } from '../common/ui';
import { TransactionForm } from './TransactionForm';

export const ActivityScreen: React.FC = () => {
  const { data, money, addTransaction, updateTransaction, deleteTransaction, setIsImportOpen } = useFinance();
  const months = useMemo(() => availableMonths(data.transactions), [data.transactions]);
  const [month, setMonth] = useState(months[0]);
  const [query, setQuery] = useState('');
  const [reviewOnly, setReviewOnly] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);

  const rows = data.transactions.filter(
    (t) =>
      monthKey(t.date) === month &&
      (!reviewOnly || t.needs_review) &&
      (!query || `${t.merchant} ${t.category}`.toLowerCase().includes(query.toLowerCase()))
  );
  const total = rows.filter((t) => !t.flagged).reduce((s, t) => s + t.amount, 0);
  const reviewCount = data.transactions.filter((t) => monthKey(t.date) === month && t.needs_review).length;

  const groups = rows.reduce<Record<string, Transaction[]>>((g, t) => {
    (g[t.date] ||= []).push(t);
    return g;
  }, {});

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <Select value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto font-bold">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setIsImportOpen(true)}>
            <FileSpreadsheet className="w-4 h-4" /> Import
          </Button>
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus className="w-4 h-4" /> Add
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="pl-9" aria-label="Search transactions" />
        </div>
        {reviewCount > 0 && (
          <button
            onClick={() => setReviewOnly(!reviewOnly)}
            className={`px-2.5 py-2 rounded-xl text-xs font-semibold border ${
              reviewOnly ? 'bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            {reviewCount} to review
          </button>
        )}
      </div>

      <Card className="!p-3 flex justify-between text-xs">
        <span className="text-slate-500">
          {rows.length} transaction{rows.length === 1 ? '' : 's'}
        </span>
        <span className="font-mono font-bold">{money(total, 2)}</span>
      </Card>

      {rows.length === 0 ? (
        <EmptyState icon={<ListOrdered className="w-5 h-5" />} title="No transactions">
          Add expenses as you go, or import an Alipay / WeChat Pay export or bank SMS.
        </EmptyState>
      ) : (
        Object.entries(groups).map(([date, list]) => (
          <div key={date}>
            <p className="text-[11px] font-semibold text-slate-500 px-1 mb-1">
              {parseISODate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
            </p>
            <Card className="!p-0 divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((t) => (
                <button key={t.id} onClick={() => setEditing(t)} className="w-full text-left px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate flex items-center gap-1.5">
                      {t.flagged && <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                      {!t.flagged && t.needs_review && <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                      {t.merchant}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {t.category} · {t.source}
                      {t.flagged && ' · excluded from totals'}
                    </p>
                  </div>
                  <span className={`font-mono text-sm font-semibold shrink-0 ${t.flagged ? 'line-through text-slate-400' : ''}`}>{money(t.amount, 2)}</span>
                </button>
              ))}
            </Card>
          </div>
        ))
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add expense" icon={<Plus className="w-4 h-4" />}>
        <TransactionForm
          onCancel={() => setAdding(false)}
          onSubmit={async (t) => {
            await addTransaction(t);
            setAdding(false);
          }}
        />
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit transaction" subtitle={editing ? `Source: ${editing.source}` : undefined}>
        {editing && (
          <div className="space-y-3">
            {editing.flagged && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 space-y-2">
                <p className="font-semibold flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" /> This row contained instruction-like text
                </p>
                <p>It was stored as data only and is excluded from your totals. If it is a real purchase, fix the details and confirm it.</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await updateTransaction(editing.id, { flagged: false, needs_review: false });
                    setEditing(null);
                  }}
                >
                  It is a real purchase
                </Button>
              </div>
            )}
            {editing.raw_text && <p className="text-[11px] text-slate-500 font-mono break-words bg-slate-50 dark:bg-slate-800 p-2 rounded-lg">Original: {editing.raw_text}</p>}
            <TransactionForm
              initial={editing}
              submitLabel={editing.needs_review && !editing.flagged ? 'Confirm' : 'Save'}
              onSubmit={async (t) => {
                await updateTransaction(editing.id, { ...t, needs_review: editing.flagged ? editing.needs_review : false });
                setEditing(null);
              }}
            />
            <Button
              variant="ghost"
              className="w-full text-rose-600"
              onClick={async () => {
                if (confirm('Delete this transaction?')) {
                  await deleteTransaction(editing.id);
                  setEditing(null);
                }
              }}
            >
              <Trash2 className="w-4 h-4" /> Delete
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
};
