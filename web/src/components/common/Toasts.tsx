import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';

export const Toasts: React.FC = () => {
  const { toasts } = useFinance();
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-20 left-0 right-0 z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`max-w-sm w-full px-3 py-2 rounded-xl shadow-lg text-xs font-medium flex items-start gap-2 ${
            t.kind === 'error' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
          }`}
        >
          {t.kind === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span className="break-words">{t.text}</span>
        </div>
      ))}
    </div>
  );
};
