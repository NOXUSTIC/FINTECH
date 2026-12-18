import React, { useMemo, useState } from 'react';
import { Lock, AlertCircle, AlertTriangle, PieChart } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { FREQ } from '../../services/facts';
import { availableMonths, computeInsights, monthLabel, shortDate } from '../../services/engine';
import { Card, EmptyState, SectionTitle, Select } from '../common/ui';

export const InsightsScreen: React.FC = () => {
  const { data, money, setActiveTab } = useFinance();
  const months = useMemo(() => availableMonths(data.transactions), [data.transactions]);
  const [month, setMonth] = useState(months[0]);
  const ins = useMemo(() => computeInsights(data, month), [data, month]);
  const f = ins.facts;
  const subs = data.bills.filter((b) => b.category === 'Subscriptions');

  // Donut geometry (percent of circumference per slice).
  let acc = 0;
  const slices = ins.categories.map((c) => {
    const pct = ins.total > 0 ? c.amount / ins.total : 0;
    const s = { ...c, pct: Math.round(pct * 100), dash: `${pct * 100} ${100 - pct * 100}`, offset: -acc * 100 };
    acc += pct;
    return s;
  });

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <Select value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto font-bold" aria-label="Month">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
        {ins.reviewCount > 0 && (
          <button
            onClick={() => setActiveTab('activity')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> {ins.reviewCount} to review
          </button>
        )}
      </div>

      {ins.total === 0 ? (
        <Card>
          <EmptyState icon={<PieChart className="w-5 h-5" />} title="No spending recorded for this month">
            Add expenses or import your history to see where your money goes.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[10px] text-slate-500">Health score</p>
              <p className="text-xl font-extrabold font-mono">{ins.healthScore}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500">Saving</p>
              <p className={`text-xl font-extrabold font-mono ${ins.savingsPct < 0 ? 'text-rose-600' : ''}`}>{ins.savingsPct}%</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500">Spent</p>
              <p className="text-xl font-extrabold font-mono">{money(ins.total)}</p>
            </div>
          </Card>

          <Card>
            <SectionTitle right={<span className="text-xs font-mono font-bold">{money(ins.total)}</span>}>Spending by category</SectionTitle>
            <div className="flex items-center gap-5">
              <div className="relative w-32 h-32 shrink-0">
                <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90" role="img" aria-label="Spending by category">
                  {slices.map((s) => (
                    <circle key={s.category} cx="18" cy="18" r="15.915" fill="transparent" stroke={s.color} strokeWidth="3.8" strokeDasharray={s.dash} strokeDashoffset={s.offset} />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[10px] text-slate-500">incl. bills</span>
                  <span className="text-xs font-bold font-mono">{money(ins.total)}</span>
                </div>
              </div>
              <ul className="space-y-1 flex-1 min-w-0">
                {slices.map((s) => (
                  <li key={s.category} className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="truncate">{s.category}</span>
                      {s.isNeed && <Lock className="w-2.5 h-2.5 text-teal-700 shrink-0" aria-label="need" />}
                    </span>
                    <span className="font-mono font-semibold shrink-0">{money(s.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </>
      )}

      {ins.income > 0 && (
        <Card className="space-y-3">
          <SectionTitle>50 / 30 / 20 check</SectionTitle>
          {[
            { label: 'Needs', pct: ins.needsPct, guide: 50, note: 'housing, utilities, groceries, transport, health' },
            { label: 'Wants', pct: ins.wantsPct, guide: 30, note: 'everything else' },
            { label: 'Saved', pct: ins.savingsPct, guide: 20, note: 'income left over', higherIsBetter: true },
          ].map((r) => {
            const ok = r.higherIsBetter ? r.pct >= r.guide : r.pct <= r.guide;
            return (
              <div key={r.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span>
                    <span className="font-semibold">{r.label}</span> <span className="text-slate-500">· {r.note}</span>
                  </span>
                  <span className={`font-mono font-bold ${ok ? 'text-teal-800 dark:text-teal-400' : 'text-amber-600'}`}>
                    {r.pct}% <span className="text-slate-400 font-normal">/ {r.guide}%</span>
                  </span>
                </div>
                <div className="relative h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full ${ok ? 'bg-teal-700' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, Math.max(0, r.pct))}%` }} />
                  <div className="absolute top-0 bottom-0 w-0.5 bg-slate-500" style={{ left: `${r.guide}%` }} />
                </div>
              </div>
            );
          })}
          {!f.meets_20pct_goal && f.top_flexible_category !== 'n/a' && (
            <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
              To reach 20% you need {f.savings_gap_to_20pct} more a month. Your biggest flexible category is {f.top_flexible_category} at {f.top_flexible_amount}; cutting it by 20% frees{' '}
              {f.top_flexible_cut_20pct}.
            </p>
          )}
        </Card>
      )}

      {ins.income > 0 && ins.billsMonthly > 0 && (
        <Card className="space-y-2">
          <SectionTitle right={<span className="text-xs font-bold font-mono">{ins.billsRatioPercent}%</span>}>Bills vs income</SectionTitle>
          <p className="text-[11px] text-slate-500">
            {money(ins.billsMonthly)} a month in bills out of {money(ins.income)} income.
          </p>
          <div className="relative w-full h-5 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden">
            <div className="absolute top-0 bottom-0 w-0.5 bg-amber-500 z-10" style={{ left: '35%' }} />
            <div className={`h-full ${ins.billsRatioPercent > 35 ? 'bg-amber-500' : 'bg-teal-700'}`} style={{ width: `${Math.min(100, ins.billsRatioPercent)}%` }} />
          </div>
          <p className="text-[10px] text-amber-600 dark:text-amber-400">Line = 35% guide (a reference, not a rule)</p>
        </Card>
      )}

      <Card className="space-y-2">
        <SectionTitle right={<span className="text-[11px] text-slate-500">{subs.length} active</span>}>Subscriptions</SectionTitle>
        {subs.length === 0 ? (
          <p className="text-xs text-slate-500">No subscriptions. Add them as bills with the Subscriptions category.</p>
        ) : (
          <>
            {subs.map((s) => {
              const hike = s.previous_amount != null && s.amount > s.previous_amount;
              return (
                <div
                  key={s.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between ${
                    hike ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold flex items-center gap-1.5">
                      {s.name}
                      {hike && (
                        <span className="text-[10px] font-semibold bg-amber-100 dark:bg-amber-900 text-amber-900 dark:text-amber-200 px-1.5 rounded-md flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" /> +{money(s.amount - (s.previous_amount || 0), 2)}
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {s.frequency} · next {shortDate(s.next_due)}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold">{money(s.amount, 2)}</span>
                </div>
              );
            })}
            <p className="text-[11px] text-slate-500">
              Total {money(subs.reduce((t, s) => t + s.amount * (FREQ[s.frequency] || 1), 0))} a month · {f.subscriptions_per_year} a year.
            </p>
          </>
        )}
      </Card>
    </div>
  );
};
