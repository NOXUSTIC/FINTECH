import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, Download, Link2, Lock } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { PermissionTier } from '../../types/finance';
import { Button, Card, SectionTitle } from '../common/ui';

const TIERS: { tier: PermissionTier; title: string; desc: string }[] = [
  { tier: 'T0', title: 'Read only', desc: 'Answers, runway and purchase checks. Runs automatically.' },
  { tier: 'T1', title: 'Suggestions & imports', desc: 'Suggestions and data you import. Nothing changes money.' },
  { tier: 'T2', title: 'Settings & overrides', desc: 'Profile changes, PIN changes and overriding a verdict. Logged.' },
  { tier: 'T3', title: 'Savings moves', desc: 'Moving money between cash and savings. Needs your tap and respects your daily limit.' },
  { tier: 'T4', title: 'Payments & blocked actions', desc: 'Bill payments need your PIN. Transfers to other people and instructions hidden in data are always blocked.' },
];

const resultCls: Record<string, string> = {
  approved: 'text-emerald-700 dark:text-emerald-400',
  blocked: 'text-rose-600',
  overridden: 'text-amber-600',
  draft: 'text-slate-500',
};

export const SecurityScreen: React.FC = () => {
  const { data, chainStatus, verifyAudit, isCloud } = useFinance();
  const [showAll, setShowAll] = useState(false);
  const log = [...data.audit].reverse();
  const visible = showAll ? log : log.slice(0, 15);

  const exportAudit = () => {
    const blob = new Blob([JSON.stringify(data.audit, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `proact-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="space-y-4 pb-6">
      <h2 className="text-base font-bold">Security</h2>

      <Card
        className={
          chainStatus.isValid
            ? '!bg-emerald-50 dark:!bg-emerald-950/30 !border-emerald-200 dark:!border-emerald-800'
            : '!bg-rose-50 dark:!bg-rose-950/30 !border-rose-200 dark:!border-rose-800'
        }
      >
        <div className="flex items-start gap-3">
          {chainStatus.isValid ? <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" /> : <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0" />}
          <div className="space-y-1">
            <p className="text-sm font-bold">{chainStatus.isValid ? 'Audit log intact' : 'Audit log integrity problem'}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {chainStatus.isValid
                ? `All ${data.audit.length} entries are linked by SHA-256 hashes and verified.`
                : `Entry ${chainStatus.brokenAtId} does not match the chain. The log may have been altered.`}
              {isCloud && ' The database only accepts entries that extend the chain correctly and never allows edits or deletions.'}
            </p>
            {chainStatus.checkedAt && <p className="text-[10px] text-slate-500">Checked {chainStatus.checkedAt}</p>}
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <Button size="sm" variant="secondary" onClick={verifyAudit}>
            <RefreshCw className="w-3.5 h-3.5" /> Verify again
          </Button>
          <Button size="sm" variant="secondary" onClick={exportAudit} disabled={!data.audit.length}>
            <Download className="w-3.5 h-3.5" /> Export log
          </Button>
        </div>
      </Card>

      <Card>
        <SectionTitle>
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Permission tiers
          </span>
        </SectionTitle>
        <ul className="space-y-2">
          {TIERS.map((t) => (
            <li key={t.tier} className="flex gap-2 text-xs">
              <span className="font-mono font-bold w-6 shrink-0">{t.tier}</span>
              <span>
                <span className="font-semibold">{t.title}.</span> <span className="text-slate-600 dark:text-slate-400">{t.desc}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-slate-500 mt-3">ProAct never connects to your bank and never moves real money. Payments and transfers are records you control.</p>
      </Card>

      <Card>
        <SectionTitle right={<span className="text-[11px] text-slate-500">{data.audit.length} entries</span>}>
          <span className="flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5" /> Audit log
          </span>
        </SectionTitle>
        {log.length === 0 ? (
          <p className="text-xs text-slate-500">No entries yet.</p>
        ) : (
          <ul className="space-y-2">
            {visible.map((e) => (
              <li key={e.id} className={`p-2.5 rounded-xl text-xs border ${e.id === chainStatus.brokenAtId ? 'border-rose-400' : 'border-slate-100 dark:border-slate-800'}`}>
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{e.action}</span>
                  <span className={`font-semibold shrink-0 ${resultCls[e.result]}`}>{e.result}</span>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  #{e.seq} · {e.ts} UTC · {e.tier} · {e.rule}
                </p>
                {e.details && <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{e.details}</p>}
                <p className="text-[9px] font-mono text-slate-400 mt-1 truncate" title={e.hash}>
                  {e.hash}
                </p>
              </li>
            ))}
          </ul>
        )}
        {log.length > 15 && (
          <Button size="sm" variant="ghost" className="w-full mt-2" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show all ${log.length}`}
          </Button>
        )}
      </Card>
    </div>
  );
};
