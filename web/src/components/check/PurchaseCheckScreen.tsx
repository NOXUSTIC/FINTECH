import React, { useState } from 'react';
import { CheckSquare, ShieldCheck, Clock, AlertTriangle, ShoppingBag, RotateCcw, Info, Lightbulb } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { NeedLevel } from '../../types/finance';
import { Button, Card, Field, Input, num } from '../common/ui';

const NEED_OPTIONS: { id: NeedLevel; label: string; hint: string }[] = [
  { id: 'essential', label: 'Essential', hint: 'Food, medicine, safety, must-have for work or school' },
  { id: 'needed_soon', label: 'Needed soon', hint: 'You will need it in the next weeks' },
  { id: 'want', label: 'Want', hint: 'Nice to have' },
];

const chipStyle: Record<string, string> = {
  Buy: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800',
  'Wait 24 hours': 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-800',
  'Wait until payday': 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200 border-rose-300 dark:border-rose-800',
  'Cheaper option': 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200 border-sky-300 dark:border-sky-800',
};

export const PurchaseCheckScreen: React.FC = () => {
  const { runway, money, currentCheck, isCheckingPurchase, runPurchaseCheck, recordPurchase, overrideVerdict, clearCheck } = useFinance();
  const [item, setItem] = useState('');
  const [price, setPrice] = useState('');
  const [need, setNeed] = useState<NeedLevel>('want');
  const [showFacts, setShowFacts] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!item.trim()) return;
    runPurchaseCheck(item.trim(), num(price), need);
  };

  const c = currentCheck;
  const isWait = c && (c.verdictChip === 'Wait 24 hours' || c.verdictChip === 'Wait until payday');

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h2 className="text-base font-bold flex items-center gap-2">
          <CheckSquare className="w-5 h-5 text-teal-800 dark:text-teal-400" /> Can I buy this?
        </h2>
        <p className="text-xs text-slate-500">
          Checked against your {money(runway.safeToSpend)} safe-to-spend until payday and your 20% savings target.
        </p>
      </div>

      {!c && (
        <Card>
          <form onSubmit={submit} className="space-y-3">
            <Field label="What do you want to buy?">
              <Input value={item} onChange={(e) => setItem(e.target.value)} placeholder="e.g. winter jacket" required />
            </Field>
            <Field label="Price" hint="Leave empty to try a live price lookup (only available when running with serve_local.py).">
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
            <Field label="How much do you need it?">
              <div className="space-y-1.5">
                {NEED_OPTIONS.map((o) => (
                  <button
                    type="button"
                    key={o.id}
                    onClick={() => setNeed(o.id)}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs ${
                      need === o.id ? 'bg-teal-800 text-white border-teal-800' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span className="font-semibold">{o.label}</span>
                    <span className={`block text-[11px] ${need === o.id ? 'text-teal-100' : 'text-slate-500'}`}>{o.hint}</span>
                  </button>
                ))}
              </div>
            </Field>
            <Button type="submit" className="w-full" disabled={isCheckingPurchase || !item.trim()}>
              {isCheckingPurchase ? 'Checking…' : 'Check'}
            </Button>
          </form>
        </Card>
      )}

      {c && (
        <>
          <Card className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold truncate">{c.item}</h3>
                <p className="text-xs text-slate-500">
                  {money(c.price, 2)}
                  {c.store && ` · ${c.store}`} · {NEED_OPTIONS.find((o) => o.id === c.needLevel)?.label}
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${chipStyle[c.verdictChip]}`}>
                {c.overridden ? 'Overridden' : c.verdictChip}
              </span>
            </div>

            <p className="text-sm leading-relaxed">{c.explanation}</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> {c.timing}
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span className="text-slate-500">Safe to spend now</span>
                <p className="font-mono font-bold">{money(runway.safeToSpend)}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span className="text-slate-500">After buying</span>
                <p className={`font-mono font-bold ${runway.safeToSpend - c.price < 0 ? 'text-rose-600' : ''}`}>{money(runway.safeToSpend - c.price)}</p>
              </div>
            </div>
          </Card>

          {c.fundingPlan.length > 0 && (
            <Card className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">Options</h4>
              {c.fundingPlan.map((f) => (
                <div
                  key={f.tier}
                  className={`p-3 rounded-xl border text-xs ${f.isRecommended ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30' : 'border-slate-200 dark:border-slate-700'}`}
                >
                  <div className="flex justify-between font-semibold">
                    <span>{f.label}</span>
                    {f.isRecommended && <span className="text-teal-800 dark:text-teal-300">Recommended</span>}
                  </div>
                  <p className="text-slate-500 mt-0.5">{f.note}</p>
                </div>
              ))}
            </Card>
          )}

          {c.remediation.length > 0 && (
            <Card className="space-y-2 !bg-amber-50 dark:!bg-amber-950/30 !border-amber-200 dark:!border-amber-800">
              <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5" /> Ways to close the gap of {money(c.shortfallGap)}
              </h4>
              <ul className="text-xs text-amber-900 dark:text-amber-100 space-y-1 list-disc pl-4">
                {c.remediation.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </Card>
          )}

          <button onClick={() => setShowFacts(!showFacts)} className="text-xs text-slate-500 flex items-center gap-1">
            <Info className="w-3.5 h-3.5" /> {showFacts ? 'Hide' : 'Show'} budget details
          </button>
          {showFacts && <pre className="text-[11px] whitespace-pre-wrap bg-slate-100 dark:bg-slate-800 p-3 rounded-xl">{c.factsText}</pre>}

          <div className="space-y-2">
            {isWait && !c.overridden && (
              <Button variant="secondary" className="w-full" onClick={overrideVerdict}>
                <AlertTriangle className="w-4 h-4" /> I understand, buy anyway (logged)
              </Button>
            )}
            {(!isWait || c.overridden) && (
              <Button className="w-full" onClick={recordPurchase}>
                <ShoppingBag className="w-4 h-4" /> I bought it — add to spending
              </Button>
            )}
            <Button variant="ghost" className="w-full" onClick={clearCheck}>
              <RotateCcw className="w-4 h-4" /> Check something else
            </Button>
          </div>

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px" /> Calculated by ProAct's budget engine from your own numbers. Essentials are never blocked.
          </p>
        </>
      )}
    </div>
  );
};
