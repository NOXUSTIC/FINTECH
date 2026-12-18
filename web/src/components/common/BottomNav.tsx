import React from 'react';
import { Gauge, ListOrdered, CheckSquare, PieChart, Bot } from 'lucide-react';
import { useFinance, Tab } from '../../context/FinanceContext';

const items: { id: Tab; label: string; icon: typeof Gauge }[] = [
  { id: 'home', label: 'Home', icon: Gauge },
  { id: 'activity', label: 'Activity', icon: ListOrdered },
  { id: 'check', label: 'Check', icon: CheckSquare },
  { id: 'insights', label: 'Insights', icon: PieChart },
  { id: 'agent', label: 'Assistant', icon: Bot },
];

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab } = useFinance();
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800">
      <div className="max-w-md mx-auto grid grid-cols-5 h-16 px-1">
        {items.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-h-[44px] py-1 relative ${
                active ? 'text-teal-800 dark:text-teal-400 font-semibold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className={`w-5 h-5 transition-transform ${active ? 'scale-110' : ''}`} />
              <span className="text-[11px] tracking-tight mt-1 whitespace-nowrap">{label}</span>
              {active && <span className="absolute bottom-1 w-1 h-1 bg-teal-800 dark:bg-teal-400 rounded-full" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
