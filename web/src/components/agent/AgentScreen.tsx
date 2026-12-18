import React, { useEffect, useRef, useState } from 'react';
import { Send, Bot, ShieldAlert, Check, X, KeyRound, Trash2, Sparkles } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { ChatMessage, PermissionTier } from '../../types/finance';
import { Button } from '../common/ui';

const TIER: Record<PermissionTier, { label: string; cls: string }> = {
  T0: { label: 'T0 · read only', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  T1: { label: 'T1 · suggestion', cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' },
  T2: { label: 'T2 · settings', cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
  T3: { label: 'T3 · savings move', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  T4: { label: 'T4 · protected action', cls: 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
};

export const AgentScreen: React.FC = () => {
  const { data, isAgentThinking, sendMessage, approveAction, cancelAction, clearChat, movedToSavingsToday, money } = useFinance();
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data.chat.length, isAgentThinking]);

  // After a few seconds, explain the wait (the free model server runs on CPU).
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!isAgentThinking) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, [isAgentThinking]);

  const suggestions = [
    'How am I doing this month?',
    'Where can I save the most?',
    'Make me a plan to save 20%',
    `Move ${money(Math.min(100, Math.max(10, Math.floor(data.profile.cash_on_hand / 10))))} to savings`,
    ...(data.bills[0] ? [`Pay ${data.bills[0].name}`] : []),
  ];

  const send = (text: string) => {
    if (!text.trim() || isAgentThinking) return;
    setInput('');
    sendMessage(text.trim());
  };

  const renderAction = (m: ChatMessage) => {
    const a = m.action;
    if (!a || a.status !== 'pending') return null;
    return (
      <div className="flex gap-2 mt-2">
        <Button size="sm" onClick={() => approveAction(m.id)}>
          {a.type === 'pay_bill' ? (
            <>
              <KeyRound className="w-3.5 h-3.5" /> Confirm with PIN
            </>
          ) : (
            <>
              <Check className="w-3.5 h-3.5" /> Approve
            </>
          )}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => cancelAction(m.id)}>
          <X className="w-3.5 h-3.5" /> Cancel
        </Button>
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-12rem)] pb-28">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-teal-800 dark:text-teal-400" /> Assistant
          </h2>
          <p className="text-[11px] text-slate-500">
            Moved to savings today: {money(movedToSavingsToday)} of {money(data.profile.daily_transfer_cap)}
          </p>
        </div>
        {data.chat.length > 0 && (
          <button
            onClick={() => confirm('Clear the conversation?') && clearChat()}
            className="text-xs text-slate-500 hover:text-rose-600 flex items-center gap-1"
            aria-label="Clear conversation"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      <div className="flex-1 space-y-3">
        {data.chat.length === 0 && (
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm space-y-2">
            <p className="font-semibold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-teal-700" /> Hi{data.profile.display_name ? ` ${data.profile.display_name}` : ''}!
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Ask about your budget, or tell me to move money to savings or record a bill payment. Every number I use comes from your own records. Moves need your approval and
              bill payments need your PIN. I never move real money.
            </p>
          </div>
        )}

        {data.chat.map((m) =>
          m.sender === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-md bg-teal-800 text-white text-sm whitespace-pre-wrap break-words">{m.text}</div>
            </div>
          ) : (
            <div key={m.id} className="flex justify-start">
              <div
                className={`max-w-[90%] px-3.5 py-2.5 rounded-2xl rounded-bl-md border text-sm ${
                  m.flagged
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                  {m.tier && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${TIER[m.tier].cls}`}>{TIER[m.tier].label}</span>}
                  {m.flagged && (
                    <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-0.5">
                      <ShieldAlert className="w-3 h-3" /> blocked
                    </span>
                  )}
                  {m.provider && <span className="text-[10px] text-slate-400">{m.provider}</span>}
                </div>
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
                {renderAction(m)}
              </div>
            </div>
          )
        )}

        {isAgentThinking && (
          <div className="flex justify-start">
            <div className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />
                ))}
              </span>
              {slow && <span className="text-[11px] text-slate-500">Thinking… answers can take up to a minute.</span>}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="fixed bottom-16 left-0 right-0 z-30">
        <div className="max-w-md mx-auto px-4 pb-2 pt-2 bg-gradient-to-t from-slate-50 via-slate-50 dark:from-slate-950 dark:via-slate-950">
          <div className="flex gap-1.5 overflow-x-auto pb-2 no-scrollbar">
            {suggestions.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                disabled={isAgentThinking}
                className="shrink-0 px-2.5 py-1 rounded-full text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-600"
              >
                {s}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your money…"
              maxLength={2000}
              aria-label="Message"
              className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/40"
            />
            <Button type="submit" disabled={isAgentThinking || !input.trim()} aria-label="Send">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};
