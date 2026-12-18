import React from 'react';
import { Moon, Sun, Settings, ShieldCheck } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';

export const TopBar: React.FC = () => {
  const { darkMode, setDarkMode, setActiveTab, activeTab, data, isCloud } = useFinance();
  const name = data.profile.display_name;

  const iconBtn = (active: boolean) =>
    `w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
      active ? 'bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
    }`;

  return (
    <header className="sticky top-0 z-30 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <button onClick={() => setActiveTab('home')} className="flex items-center gap-2 shrink-0 text-left">
          <div className="w-8 h-8 rounded-xl bg-teal-800 dark:bg-teal-700 flex items-center justify-center text-white font-bold text-base shadow-sm">P</div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">ProAct Finance</h1>
            <p className="text-[10px] text-teal-800 dark:text-teal-400 font-medium leading-none">
              {name ? `Hi, ${name}` : 'Your money, planned'}
              {!isCloud && ' · local mode'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button onClick={() => setActiveTab('security')} className={iconBtn(activeTab === 'security')} title="Security & audit log" aria-label="Security and audit log">
            <ShieldCheck className="w-4 h-4" />
          </button>
          <button onClick={() => setDarkMode(!darkMode)} className={iconBtn(false)} title={darkMode ? 'Light mode' : 'Dark mode'} aria-label="Toggle theme">
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
          <button onClick={() => setActiveTab('settings')} className={iconBtn(activeTab === 'settings')} title="Settings" aria-label="Settings">
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
