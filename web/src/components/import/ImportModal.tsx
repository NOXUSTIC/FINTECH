import React, { useRef, useState } from 'react';
import { FileSpreadsheet, MessageSquare, ShieldAlert, AlertTriangle, Upload } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { Transaction } from '../../types/finance';
import { ParsedTx, parseCsvText, parseSmsText, shortDate } from '../../services/engine';
import { Button, Modal, Select, TextArea } from '../common/ui';

type Source = Transaction['source'];

export const ImportModal: React.FC = () => {
  const { isImportOpen, setIsImportOpen, importParsed, money } = useFinance();
  const [tab, setTab] = useState<'file' | 'sms'>('file');
  const [source, setSource] = useState<Source>('Alipay');
  const [sms, setSms] = useState('');
  const [preview, setPreview] = useState<{ source: Source; rows: ParsedTx[]; skipped: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPreview(null);
    setError(null);
    setResult(null);
    setSms('');
    if (fileRef.current) fileRef.current.value = '';
  };
  const close = () => {
    reset();
    setIsImportOpen(false);
  };

  const readFile = async (file: File) => {
    setError(null);
    setResult(null);
    if (file.size > 5 * 1024 * 1024) return setError('That file is larger than 5 MB.');
    const buf = await file.arrayBuffer();
    // Wallet exports from China are often GBK-encoded; fall back to it if UTF-8 looks wrong.
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) {
      try {
        text = new TextDecoder('gbk').decode(buf);
      } catch {
        /* keep utf-8 */
      }
    }
    const r = parseCsvText(text);
    if (r.error) return setError(r.error);
    if (!r.parsed.length) return setError('No spending rows were found in that file.');
    setPreview({ source, rows: r.parsed, skipped: r.skipped });
  };

  const parseSms = () => {
    const r = parseSmsText(sms);
    if (!r.parsed.length) return setError(r.skipped[0] || 'No amounts found. Paste one message per line.');
    setError(null);
    setPreview({ source: 'SMS', rows: r.parsed, skipped: r.skipped });
  };

  const confirmImport = async () => {
    if (!preview) return;
    setBusy(true);
    const r = await importParsed(preview.source, preview.rows);
    setBusy(false);
    setPreview(null);
    setSms('');
    setResult(
      `Imported ${r.added} transaction${r.added === 1 ? '' : 's'}.` +
        (r.duplicates ? ` ${r.duplicates} duplicate${r.duplicates === 1 ? ' was' : 's were'} skipped.` : '') +
        (r.flagged ? ` ${r.flagged} row${r.flagged === 1 ? '' : 's'} contained instructions and ${r.flagged === 1 ? 'was' : 'were'} flagged.` : '')
    );
  };

  const flagged = preview?.rows.filter((r) => r.flagged).length || 0;
  const review = preview?.rows.filter((r) => r.needs_review && !r.flagged).length || 0;

  return (
    <Modal open={isImportOpen} onClose={close} title="Import transactions" subtitle="Imported history does not change your cash on hand" icon={<FileSpreadsheet className="w-4 h-4" />}>
      {!preview && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold">
            {(['file', 'sms'] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTab(t);
                  setError(null);
                }}
                className={`py-1.5 rounded-lg ${tab === t ? 'bg-white dark:bg-slate-700 shadow-xs' : 'text-slate-500'}`}
              >
                {t === 'file' ? 'Wallet / bank export' : 'Paste SMS'}
              </button>
            ))}
          </div>

          {tab === 'file' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Upload a CSV bill export from Alipay (支付宝 → 账单 → 开具交易流水证明 / 下载账单) or WeChat Pay (我 → 服务 → 钱包 → 账单 → 下载账单), or any CSV with date,
                description and amount columns. Income rows and refunds are skipped.
              </p>
              <Select value={source} onChange={(e) => setSource(e.target.value as Source)} aria-label="File source">
                <option value="Alipay">Alipay export</option>
                <option value="WeChat">WeChat Pay export</option>
                <option value="CSV">Other CSV</option>
              </Select>
              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-600 cursor-pointer text-xs text-slate-500">
                <Upload className="w-6 h-6" />
                Choose a .csv file
                <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">Paste payment SMS or notifications, one per line. Incoming money is skipped.</p>
              <TextArea
                rows={5}
                value={sms}
                onChange={(e) => setSms(e.target.value)}
                placeholder={'Your card ending 1234 spent ¥45.50 at Manner Coffee on 2026-11-20\n您尾号1234的账户于11月20日消费人民币128.00元，商户：永辉超市'}
                className="font-mono text-xs"
              />
              <Button className="w-full" onClick={parseSms} disabled={!sms.trim()}>
                <MessageSquare className="w-4 h-4" /> Read messages
              </Button>
            </div>
          )}

          {error && <p className="text-xs text-rose-600">{error}</p>}
          {result && <p className="text-xs text-teal-800 dark:text-teal-300 font-medium">{result}</p>}
        </div>
      )}

      {preview && (
        <div className="space-y-3">
          <p className="text-xs">
            Found <span className="font-semibold">{preview.rows.length}</span> spending row{preview.rows.length === 1 ? '' : 's'} from {preview.source}. Check them before importing.
          </p>
          {flagged > 0 && (
            <p className="text-xs p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 flex gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" /> {flagged} row{flagged === 1 ? '' : 's'} contain instruction-like text. They will be stored as data only, excluded from totals,
              and logged.
            </p>
          )}
          {review > 0 && (
            <p className="text-xs p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 flex gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {review} row{review === 1 ? '' : 's'} could not be categorised and will be marked for review.
            </p>
          )}
          <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl">
            {preview.rows.slice(0, 200).map((r, i) => (
              <li key={i} className="px-3 py-2 flex justify-between gap-2 text-xs">
                <span className="min-w-0">
                  <span className={`block truncate ${r.flagged ? 'text-rose-600' : ''}`}>{r.merchant}</span>
                  <span className="text-[10px] text-slate-500">
                    {shortDate(r.date)} · {r.category}
                    {r.needs_review && ' · review'}
                  </span>
                </span>
                <span className="font-mono shrink-0">{money(r.amount, 2)}</span>
              </li>
            ))}
          </ul>
          {preview.rows.length > 200 && <p className="text-[11px] text-slate-500">Showing 200 of {preview.rows.length}.</p>}
          {preview.skipped.length > 0 && <p className="text-[11px] text-slate-500">{preview.skipped.length} line(s) skipped (income, refunds or no amount).</p>}
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={reset}>
              Back
            </Button>
            <Button className="flex-1" onClick={confirmImport} disabled={busy}>
              {busy ? 'Importing…' : `Import ${preview.rows.length}`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};
