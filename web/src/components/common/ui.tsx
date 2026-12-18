import React, { useEffect } from 'react';
import { X, Delete } from 'lucide-react';

export const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs ${className}`}>{children}</div>
);

export const SectionTitle: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex items-center justify-between mb-3">
    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">{children}</h3>
    {right}
  </div>
);

const inputCls =
  'w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/40 disabled:opacity-60';

export const Field: React.FC<{ label: string; hint?: React.ReactNode; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block">
    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">{label}</span>
    {children}
    {hint && <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 block">{hint}</span>}
  </label>
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className = '', ...p }, ref) => (
  <input ref={ref} {...p} className={`${inputCls} ${p.type === 'number' ? 'font-mono' : ''} ${className}`} />
));
Input.displayName = 'Input';

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = '', children, ...p }) => (
  <select {...p} className={`${inputCls} ${className}`}>
    {children}
  </select>
);

export const TextArea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className = '', ...p }) => (
  <textarea {...p} className={`${inputCls} ${className}`} />
);

type BtnVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
const btn: Record<BtnVariant, string> = {
  primary: 'bg-teal-800 hover:bg-teal-900 dark:bg-teal-700 dark:hover:bg-teal-600 text-white shadow-xs',
  secondary:
    'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700',
  danger: 'bg-rose-600 hover:bg-rose-700 text-white',
  ghost: 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
};
export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  ...p
}) => (
  <button
    {...p}
    className={`${btn[variant]} ${size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'} rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed active:scale-[.98] ${className}`}
  />
);

export const Modal: React.FC<{ open: boolean; onClose: () => void; title: string; subtitle?: string; icon?: React.ReactNode; children: React.ReactNode }> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5"
      >
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {icon && <div className="w-8 h-8 rounded-full bg-teal-100 dark:bg-teal-950 flex items-center justify-center text-teal-800 dark:text-teal-300">{icon}</div>}
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
              {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Spinner: React.FC<{ label?: string }> = ({ label }) => (
  <div className="p-8 text-center space-y-3">
    <div className="w-8 h-8 border-2 border-teal-800 border-t-transparent rounded-full animate-spin mx-auto" />
    {label && <p className="text-xs text-slate-500">{label}</p>}
  </div>
);

export const EmptyState: React.FC<{ icon: React.ReactNode; title: string; children?: React.ReactNode }> = ({ icon, title, children }) => (
  <div className="py-8 text-center space-y-2">
    <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-500">{icon}</div>
    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</p>
    {children && <div className="text-xs text-slate-500 max-w-xs mx-auto">{children}</div>}
  </div>
);

/** 6-digit PIN keypad. Calls onComplete once 6 digits are entered. */
export const PinPad: React.FC<{ value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean }> = ({
  value,
  onChange,
  onComplete,
  disabled,
}) => {
  const press = (d: string) => {
    if (disabled || value.length >= 6) return;
    const v = value + d;
    onChange(v);
    if (v.length === 6) onComplete?.(v);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') onChange(value.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div>
      <div className="flex justify-center items-center gap-3 my-4" aria-label={`${value.length} of 6 digits entered`}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`w-3.5 h-3.5 rounded-full transition-all ${value.length > i ? 'bg-teal-800 dark:bg-teal-400 scale-110' : 'bg-slate-200 dark:bg-slate-700'}`} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2.5 max-w-xs mx-auto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => press(d)}
            disabled={disabled}
            className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-lg font-semibold text-slate-800 dark:text-slate-100 font-mono"
          >
            {d}
          </button>
        ))}
        <button type="button" onClick={() => onChange('')} disabled={disabled} className="h-12 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          Clear
        </button>
        <button
          type="button"
          onClick={() => press('0')}
          disabled={disabled}
          className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-lg font-semibold text-slate-800 dark:text-slate-100 font-mono"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => onChange(value.slice(0, -1))}
          disabled={disabled}
          aria-label="Delete digit"
          className="h-12 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

/** Parses a money input; empty or invalid → 0. */
export const num = (v: string) => {
  const n = parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
