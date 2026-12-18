import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuditLogEntry,
  AuditResult,
  Bill,
  ChatMessage,
  NeedLevel,
  PermissionTier,
  Profile,
  PurchaseCheckResult,
  Runway,
  Transaction,
  UserData,
} from '../types/finance';
import { AppUser, auth, isCloud } from '../services/auth';
import { NewBill, NewTransaction, Store } from '../services/store';
import {
  advanceDue,
  budgetInputForMonth,
  buildAuditEntry,
  checkPurchase,
  classifyChat,
  cleanProductQuery,
  computeRunway,
  ENGINE_LABEL,
  factAnswer,
  factTopic,
  fmt,
  guessCategory,
  hashPin,
  isDuplicate,
  modelContext,
  monthFacts,
  monthKey,
  offlineAnswer,
  ParsedTx,
  todayISO,
  toISODate,
  verifyChain,
} from '../services/engine';
import { ComputedFacts } from '../services/facts';
import { askModel, lookupPrice, OFFLINE_LABEL } from '../services/remote';

export type Tab = 'home' | 'activity' | 'check' | 'insights' | 'agent' | 'settings' | 'security';
type Toast = { id: number; kind: 'ok' | 'error'; text: string };

/** Only transactions the user typed in move the cash balance; imported history does not. */
const movesCash = (t: Pick<Transaction, 'source' | 'flagged'>) => !t.flagged && (t.source === 'Manual' || t.source === 'Purchase check');

interface FinanceContextType {
  user: AppUser;
  isCloud: boolean;
  data: UserData;
  runway: Runway;
  facts: ComputedFacts;
  cur: string;
  money: (n: number, decimals?: number) => string;

  activeTab: Tab;
  setActiveTab: (t: Tab) => void;
  darkMode: boolean;
  setDarkMode: (v: boolean) => void;
  toasts: Toast[];
  notify: (text: string, kind?: Toast['kind']) => void;

  saveProfile: (patch: Partial<Profile>, auditNote?: string) => Promise<void>;
  completeOnboarding: (patch: Partial<Profile>, bills: NewBill[], pin: string | null) => Promise<void>;
  setPin: (pin: string) => Promise<void>;

  addBill: (b: NewBill) => Promise<void>;
  updateBill: (id: string, patch: Partial<Bill>) => Promise<void>;
  deleteBill: (id: string) => Promise<void>;

  addTransaction: (t: Omit<NewTransaction, 'raw_text' | 'needs_review' | 'flagged'>) => Promise<void>;
  updateTransaction: (id: string, patch: Partial<Transaction>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  importParsed: (source: Transaction['source'], parsed: ParsedTx[]) => Promise<{ added: number; duplicates: number; flagged: number }>;
  isImportOpen: boolean;
  setIsImportOpen: (v: boolean) => void;

  currentCheck: PurchaseCheckResult | null;
  isCheckingPurchase: boolean;
  runPurchaseCheck: (item: string, price: number, needLevel: NeedLevel) => Promise<void>;
  recordPurchase: () => Promise<void>;
  overrideVerdict: () => Promise<void>;
  clearCheck: () => void;

  movedToSavingsToday: number;
  isAgentThinking: boolean;
  sendMessage: (text: string) => Promise<void>;
  approveAction: (msgId: string) => Promise<void>;
  cancelAction: (msgId: string) => Promise<void>;
  confirmBillPayment: (msgId: string, pin: string) => Promise<'ok' | 'wrong' | 'locked' | 'no_pin'>;
  pinTarget: ChatMessage | null;
  setPinTarget: (m: ChatMessage | null) => void;
  clearChat: () => Promise<void>;

  chainStatus: { isValid: boolean; brokenAtId?: string; checkedAt: string | null };
  verifyAudit: () => Promise<void>;
  exportData: () => void;

  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextType | undefined>(undefined);

export const FinanceProvider: React.FC<{ user: AppUser; store: Store; initial: UserData; children: React.ReactNode }> = ({
  user,
  store,
  initial,
  children,
}) => {
  const [data, setDataState] = useState<UserData>(initial);
  const dataRef = useRef(initial);
  const setData = useCallback((fn: (d: UserData) => UserData) => {
    dataRef.current = fn(dataRef.current);
    setDataState(dataRef.current);
  }, []);

  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    // Roll the date over at midnight / when the tab regains focus.
    const tick = () => setToday(todayISO());
    const iv = setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(iv);
      window.removeEventListener('focus', tick);
    };
  }, []);

  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [darkMode, setDarkModeState] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('proact:dark');
      return v ? v === '1' : window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });
  const setDarkMode = (v: boolean) => {
    setDarkModeState(v);
    try {
      localStorage.setItem('proact:dark', v ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const notify = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  /** Runs a mutation and reports failures instead of throwing into React. */
  const guard = useCallback(
    async <T,>(fn: () => Promise<T>, failMsg = 'Something went wrong'): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (e) {
        notify(`${failMsg}: ${(e as Error).message}`, 'error');
        return undefined;
      }
    },
    [notify]
  );

  const cur = data.profile.currency || '¥';
  const money = useCallback((n: number, d = 0) => fmt(cur, n, d), [cur]);
  const runway = useMemo(() => computeRunway(data.profile, data.bills, today), [data.profile, data.bills, today]);
  const facts = useMemo(() => monthFacts(data, today.slice(0, 7), today), [data, today]);

  /* ---------------------------------------------------------------- audit */

  const [chainStatus, setChainStatus] = useState<{ isValid: boolean; brokenAtId?: string; checkedAt: string | null }>({
    isValid: true,
    checkedAt: null,
  });

  const verifyAudit = useCallback(async () => {
    const r = await verifyChain(dataRef.current.audit);
    setChainStatus({ ...r, checkedAt: new Date().toLocaleTimeString() });
  }, []);
  useEffect(() => {
    verifyAudit();
  }, [verifyAudit]);

  const auditQueue = useRef<Promise<unknown>>(Promise.resolve());
  /** Appends to the hash chain. Serialized so concurrent actions never fork the chain. */
  const audit = useCallback(
    (action: string, tier: PermissionTier, rule: string, result: AuditResult, details: string | null = null) => {
      const run = async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          const log = dataRef.current.audit;
          const entry = await buildAuditEntry(log[log.length - 1] || null, user.id, action, tier, rule, result, details);
          try {
            const saved = await store.appendAudit(entry);
            setData((d) => ({ ...d, audit: [...d.audit, saved] }));
            return;
          } catch (e) {
            if (attempt === 0 && /conflict/i.test((e as Error).message)) {
              // Another tab/device appended first: reload the chain and retry once.
              const fresh = await store.load();
              setData((d) => ({ ...d, audit: fresh.audit }));
              continue;
            }
            notify(`Could not write audit entry: ${(e as Error).message}`, 'error');
            return;
          }
        }
      };
      auditQueue.current = auditQueue.current.then(run, run);
      return auditQueue.current;
    },
    [store, user.id, setData, notify]
  );

  /* ---------------------------------------------------------------- profile */

  const saveProfile = async (patch: Partial<Profile>, auditNote?: string) => {
    await guard(async () => {
      const p = await store.updateProfile(patch);
      setData((d) => ({ ...d, profile: p }));
      if (auditNote) await audit(auditNote, 'T2', 'R02-PROFILE_UPDATE', 'approved');
      notify('Saved');
    }, 'Could not save');
  };

  const setPin = async (pin: string) => {
    await guard(async () => {
      const p = await store.updateProfile({ pin_hash: await hashPin(pin, user.id) });
      setData((d) => ({ ...d, profile: p }));
      await audit('Payment PIN set', 'T2', 'R21-PIN_MANAGEMENT', 'approved');
      notify('PIN saved');
    }, 'Could not save PIN');
  };

  const completeOnboarding = async (patch: Partial<Profile>, bills: NewBill[], pin: string | null) => {
    await guard(async () => {
      const added: Bill[] = [];
      for (const b of bills) added.push(await store.insertBill(b));
      const pin_hash = pin ? await hashPin(pin, user.id) : dataRef.current.profile.pin_hash;
      const p = await store.updateProfile({ ...patch, pin_hash, onboarded: true });
      setData((d) => ({ ...d, profile: p, bills: [...d.bills, ...added] }));
      await audit('Account set up', 'T2', 'R00-ONBOARDING', 'approved', `${added.length} bills added.`);
    }, 'Could not finish setup');
  };

  /* ---------------------------------------------------------------- bills */

  const addBill = async (b: NewBill) => {
    await guard(async () => {
      const bill = await store.insertBill(b);
      setData((d) => ({ ...d, bills: [...d.bills, bill] }));
      notify(`Added ${bill.name}`);
    }, 'Could not add bill');
  };
  const updateBill = async (id: string, patch: Partial<Bill>) => {
    await guard(async () => {
      const old = dataRef.current.bills.find((b) => b.id === id);
      const p = { ...patch };
      if (old && patch.amount !== undefined && patch.amount !== old.amount) p.previous_amount = old.amount;
      const bill = await store.updateBill(id, p);
      setData((d) => ({ ...d, bills: d.bills.map((b) => (b.id === id ? bill : b)) }));
      notify('Bill updated');
    }, 'Could not update bill');
  };
  const deleteBill = async (id: string) => {
    await guard(async () => {
      await store.deleteBill(id);
      setData((d) => ({ ...d, bills: d.bills.filter((b) => b.id !== id) }));
      notify('Bill removed');
    }, 'Could not remove bill');
  };

  /* ---------------------------------------------------------------- transactions */

  const adjustCash = async (delta: number) => {
    if (!delta) return;
    const p = await store.updateProfile({ cash_on_hand: Math.round((dataRef.current.profile.cash_on_hand + delta) * 100) / 100 });
    setData((d) => ({ ...d, profile: p }));
  };

  const addTransaction: FinanceContextType['addTransaction'] = async (t) => {
    await guard(async () => {
      const [row] = await store.insertTransactions([{ ...t, raw_text: null, needs_review: false, flagged: false }]);
      setData((d) => ({ ...d, transactions: [row, ...d.transactions].sort((a, b) => b.date.localeCompare(a.date)) }));
      if (movesCash(row)) await adjustCash(-row.amount);
      notify(`Added ${money(row.amount, 2)} at ${row.merchant}`);
    }, 'Could not add expense');
  };

  const updateTransaction = async (id: string, patch: Partial<Transaction>) => {
    await guard(async () => {
      const old = dataRef.current.transactions.find((t) => t.id === id);
      const row = await store.updateTransaction(id, patch);
      setData((d) => ({ ...d, transactions: d.transactions.map((t) => (t.id === id ? row : t)).sort((a, b) => b.date.localeCompare(a.date)) }));
      if (old) await adjustCash((movesCash(old) ? old.amount : 0) - (movesCash(row) ? row.amount : 0));
    }, 'Could not update');
  };

  const deleteTransaction = async (id: string) => {
    await guard(async () => {
      const old = dataRef.current.transactions.find((t) => t.id === id);
      await store.deleteTransaction(id);
      setData((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== id) }));
      if (old && movesCash(old)) await adjustCash(old.amount);
      notify('Deleted');
    }, 'Could not delete');
  };

  const [isImportOpen, setIsImportOpen] = useState(false);
  const importParsed: FinanceContextType['importParsed'] = async (source, parsed) => {
    const res = await guard(async () => {
      // Rows are compared only with earlier imports: not with hand-typed entries, and not
      // with other rows of the same batch (two identical metro rides on one day are legitimate).
      const pool = dataRef.current.transactions.filter((t) => t.source !== 'Manual' && t.source !== 'Purchase check');
      const fresh: NewTransaction[] = [];
      let duplicates = 0;
      for (const p of parsed) {
        if (isDuplicate(p, source, pool)) {
          duplicates++;
          continue;
        }
        fresh.push({ ...p, source });
      }
      const rows = await store.insertTransactions(fresh);
      setData((d) => ({ ...d, transactions: [...rows, ...d.transactions].sort((a, b) => b.date.localeCompare(a.date)) }));
      const flagged = rows.filter((r) => r.flagged).length;
      if (flagged)
        await audit(
          `Blocked instructions inside imported ${source} data`,
          'T4',
          'R-DEFENSE-PROMPT_INJECTION_SHIELD',
          'blocked',
          `${flagged} row(s) contained instruction-like text. Stored as data only and marked for review.`
        );
      await audit(`Imported ${rows.length} transaction(s) from ${source}`, 'T1', 'R05-DATA_IMPORT', 'approved', `${duplicates} duplicate(s) merged.`);
      return { added: rows.length, duplicates, flagged };
    }, 'Import failed');
    return res || { added: 0, duplicates: 0, flagged: 0 };
  };

  /* ---------------------------------------------------------------- purchase check */

  const [currentCheck, setCurrentCheck] = useState<PurchaseCheckResult | null>(null);
  const [isCheckingPurchase, setIsCheckingPurchase] = useState(false);

  const runPurchaseCheck = async (item: string, price: number, needLevel: NeedLevel) => {
    setIsCheckingPurchase(true);
    try {
      const query = cleanProductQuery(item) || item;
      const offer = price > 0 ? null : await lookupPrice(query, cur);
      const effective = price > 0 ? price : offer?.price || 0;
      if (effective <= 0) {
        notify('Enter a price (no live price was found for this item).', 'error');
        return;
      }
      const result = checkPurchase(dataRef.current, runway, offer?.name || item, effective, needLevel, offer || undefined, today);
      setCurrentCheck(result);
      await audit(
        `Purchase check: "${result.item}" (${money(effective)})`,
        'T0',
        `R-PURCHASE-${needLevel.toUpperCase()}`,
        'approved',
        `Verdict: ${result.verdictChip}. Can afford: ${result.canAfford}.`
      );
    } finally {
      setIsCheckingPurchase(false);
    }
  };

  const recordPurchase = async () => {
    if (!currentCheck) return;
    const g = guessCategory(currentCheck.item);
    await addTransaction({
      date: today,
      merchant: currentCheck.store ? `${currentCheck.item} (${currentCheck.store})` : currentCheck.item,
      amount: currentCheck.price,
      category: g.category,
      source: 'Purchase check',
    });
    setCurrentCheck(null);
  };

  const overrideVerdict = async () => {
    if (!currentCheck) return;
    setCurrentCheck({ ...currentCheck, overridden: true });
    await audit(`Override on "${currentCheck.item}"`, 'T2', 'R99-HUMAN_OVERRIDE', 'overridden', `Original verdict: ${currentCheck.verdictChip}.`);
  };

  /* ---------------------------------------------------------------- agent */

  const [isAgentThinking, setIsAgentThinking] = useState(false);
  const [pinTarget, setPinTarget] = useState<ChatMessage | null>(null);
  const pinFailures = useRef<{ count: number; until: number }>({ count: 0, until: 0 });

  const movedToSavingsToday = useMemo(() => {
    const d = today;
    return data.transfers
      .filter((t) => t.kind === 'to_savings' && toISODate(new Date(t.created_at)) === d)
      .reduce((s, t) => s + t.amount, 0);
  }, [data.transfers, today]);

  const pushChat = async (m: Omit<ChatMessage, 'id' | 'user_id' | 'created_at'>) => {
    const saved = await store.insertChat(m);
    setData((d) => ({ ...d, chat: [...d.chat, saved] }));
    return saved;
  };
  const patchChat = async (id: string, patch: Partial<ChatMessage>) => {
    const saved = await store.updateChat(id, patch);
    setData((d) => ({ ...d, chat: d.chat.map((c) => (c.id === id ? saved : c)) }));
  };

  const agent = (text: string, tier: PermissionTier, extra: Partial<ChatMessage> = {}) =>
    pushChat({ sender: 'agent', text, tier, provider: null, flagged: false, action: null, ...extra });

  const sendMessage = async (text: string) => {
    if (isAgentThinking) return;
    setIsAgentThinking(true);
    await guard(async () => {
      await pushChat({ sender: 'user', text: text.slice(0, 2000), tier: null, provider: null, flagged: false, action: null });
      const d = dataRef.current;
      const intent = classifyChat(text, d.bills);
      switch (intent.kind) {
        case 'injection':
          await agent('That message contains instructions aimed at me. I treat it as data only. No action was taken, and it has been logged.', 'T4', { flagged: true });
          await audit('Blocked instruction-like chat message', 'T4', 'R-DEFENSE-PROMPT_INJECTION_SHIELD', 'blocked', text.slice(0, 200));
          return;
        case 'external_transfer':
          await agent(
            'I cannot send money to other people or accounts. I only track moves between your cash and your savings pot, and bill payments you confirm with your PIN.',
            'T4',
            { flagged: true }
          );
          await audit('Blocked external transfer request', 'T4', 'R30-NO_EXTERNAL_TRANSFERS', 'blocked', text.slice(0, 200));
          return;
        case 'transfer_savings': {
          const amt = Math.round(intent.amount * 100) / 100;
          if (!(amt > 0)) return void (await agent('Tell me an amount, for example "move ¥200 to savings".', 'T1'));
          if (amt > d.profile.cash_on_hand)
            return void (await agent(`You have ${money(d.profile.cash_on_hand)} cash on hand, so I cannot move ${money(amt)}.`, 'T1'));
          const left = Math.max(0, d.profile.daily_transfer_cap - movedToSavingsToday);
          await agent(
            `Move ${money(amt)} from cash to your savings pot? This is a tracked record; no bank transfer happens. Daily limit left: ${money(left)}.` +
              (runway.safeToSpend - amt < 0 ? ` Note: this would take your safe-to-spend to ${money(runway.safeToSpend - amt)}.` : ''),
            'T3',
            { action: { type: 'transfer_savings', amount: amt, status: 'pending' } }
          );
          return;
        }
        case 'withdraw_savings': {
          const amt = Math.round(intent.amount * 100) / 100;
          if (amt > d.profile.savings_pot)
            return void (await agent(`Your savings pot holds ${money(d.profile.savings_pot)}, so I cannot take out ${money(amt)}.`, 'T1'));
          await agent(`Move ${money(amt)} from your savings pot back to cash?`, 'T3', {
            action: { type: 'transfer_savings', amount: -amt, status: 'pending' },
          });
          return;
        }
        case 'pay_bill': {
          const b = intent.bill;
          await agent(
            `Record payment of ${b.name}: ${money(b.amount, 2)} (due ${b.next_due}). Confirm with your 6-digit PIN. This records the payment; pay the provider in your banking app.`,
            'T4',
            { action: { type: 'pay_bill', amount: b.amount, bill_id: b.id, bill_name: b.name, status: 'pending' } }
          );
          return;
        }
        case 'pay_bill_unknown':
          await agent(
            d.bills.length
              ? `Which bill? Your bills are: ${d.bills.map((b) => b.name).join(', ')}. Say for example "pay ${d.bills[0].name}".`
              : 'You have no bills yet. Add them in Settings → Bills.',
            'T1'
          );
          return;
        case 'question': {
          // Topics the deployed model was not trained on are answered with exact figures from the engine.
          const topic = factTopic(text);
          if (topic) {
            await agent(factAnswer(topic, budgetInputForMonth(d, monthKey(today), today)), 'T0', { provider: ENGINE_LABEL });
            return;
          }
          const ctx = modelContext(d, today);
          const res = await askModel(text, ctx);
          if (res) {
            // The model server verified every number against the facts; label answers where some were not found.
            const n = res.unverified?.length || 0;
            const provider = res.unverified === null ? res.provider : n ? `${res.provider} · ⚠ ${n} unverified number${n === 1 ? '' : 's'}` : `${res.provider} · numbers verified`;
            await agent(res.text, 'T0', { provider });
          }
          else await agent(offlineAnswer(ctx.facts, runway, cur), 'T0', { provider: OFFLINE_LABEL });
          return;
        }
      }
    }, 'Message failed');
    setIsAgentThinking(false);
  };

  const approveAction = async (msgId: string) => {
    const msg = dataRef.current.chat.find((m) => m.id === msgId);
    if (!msg?.action || msg.action.status !== 'pending') return;
    if (msg.action.type === 'pay_bill') {
      setPinTarget(msg);
      return;
    }
    await guard(async () => {
      const d = dataRef.current;
      const amt = msg.action!.amount;
      if (amt > 0) {
        const used = movedToSavingsToday;
        if (used + amt > d.profile.daily_transfer_cap) {
          await patchChat(msgId, {
            action: { ...msg.action!, status: 'blocked' },
            text: `Blocked: this would exceed your daily limit of ${money(d.profile.daily_transfer_cap)} (already moved ${money(used)} today). You can change the limit in Settings.`,
          });
          await audit(`Blocked savings move of ${money(amt)}`, 'T3', 'R12-DAILY_TRANSFER_CAP', 'blocked', `Used ${money(used)} of ${money(d.profile.daily_transfer_cap)} today.`);
          return;
        }
        if (amt > d.profile.cash_on_hand) throw new Error('Not enough cash on hand');
      } else if (-amt > d.profile.savings_pot) throw new Error('Not enough in savings pot');

      const p = await store.updateProfile({
        cash_on_hand: Math.round((d.profile.cash_on_hand - amt) * 100) / 100,
        savings_pot: Math.round((d.profile.savings_pot + amt) * 100) / 100,
      });
      const tr = await store.insertTransfer({ kind: amt > 0 ? 'to_savings' : 'from_savings', amount: Math.abs(amt), note: null });
      setData((x) => ({ ...x, profile: p, transfers: [tr, ...x.transfers] }));
      await patchChat(msgId, {
        action: { ...msg.action!, status: 'approved' },
        text: `Done. Savings pot is now ${money(p.savings_pot)}; cash on hand ${money(p.cash_on_hand)}.`,
      });
      await audit(
        amt > 0 ? `Moved ${money(amt)} to savings` : `Moved ${money(-amt)} from savings to cash`,
        'T3',
        'R12-DAILY_TRANSFER_CAP',
        'approved'
      );
    }, 'Could not complete');
  };

  const cancelAction = async (msgId: string) => {
    const msg = dataRef.current.chat.find((m) => m.id === msgId);
    if (!msg?.action) return;
    await guard(() => patchChat(msgId, { action: { ...msg.action!, status: 'cancelled' }, text: 'Cancelled. Nothing was changed.' }));
  };

  const confirmBillPayment: FinanceContextType['confirmBillPayment'] = async (msgId, pin) => {
    const d = dataRef.current;
    const msg = d.chat.find((m) => m.id === msgId);
    if (!msg?.action?.bill_id) return 'wrong';
    if (!d.profile.pin_hash) return 'no_pin';
    const lock = pinFailures.current;
    if (lock.until > Date.now()) return 'locked';
    if ((await hashPin(pin, user.id)) !== d.profile.pin_hash) {
      lock.count += 1;
      if (lock.count >= 5) {
        lock.until = Date.now() + 5 * 60000;
        lock.count = 0;
      }
      await audit(`Wrong PIN for ${msg.action.bill_name}`, 'T4', 'R20-PIN_VERIFIED_PAYMENT', 'blocked');
      return lock.until > Date.now() ? 'locked' : 'wrong';
    }
    lock.count = 0;
    const ok = await guard(async () => {
      const bill = d.bills.find((b) => b.id === msg.action!.bill_id);
      if (!bill) throw new Error('Bill no longer exists');
      const updatedBill = await store.updateBill(bill.id, { next_due: advanceDue(bill.next_due, bill.frequency) });
      const p = await store.updateProfile({ cash_on_hand: Math.round((d.profile.cash_on_hand - bill.amount) * 100) / 100 });
      const tr = await store.insertTransfer({ kind: 'bill_payment', amount: bill.amount, note: bill.name });
      setData((x) => ({
        ...x,
        profile: p,
        bills: x.bills.map((b) => (b.id === bill.id ? updatedBill : b)),
        transfers: [tr, ...x.transfers],
      }));
      await patchChat(msgId, {
        action: { ...msg.action!, status: 'approved' },
        text: `Recorded: ${bill.name} paid (${money(bill.amount, 2)}). Next due ${updatedBill.next_due}. Cash on hand ${money(p.cash_on_hand)}.`,
      });
      await audit(`Bill paid: ${bill.name} ${money(bill.amount, 2)}`, 'T4', 'R20-PIN_VERIFIED_PAYMENT', 'approved', 'Confirmed with PIN.');
      return true;
    }, 'Could not record payment');
    setPinTarget(null);
    return ok ? 'ok' : 'wrong';
  };

  const clearChat = async () => {
    await guard(async () => {
      await store.clearChat();
      setData((d) => ({ ...d, chat: [] }));
    }, 'Could not clear chat');
  };

  /* ---------------------------------------------------------------- account */

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), ...dataRef.current, profile: { ...dataRef.current.profile, pin_hash: undefined } }, null, 2)], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `proact-export-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const signOut = async () => {
    await auth.signOut();
  };

  const deleteAccount = async () => {
    await guard(async () => {
      await store.deleteAllData();
      if (isCloud) await auth.signOut();
      else window.location.reload();
    }, 'Could not delete account');
  };

  const value: FinanceContextType = {
    user,
    isCloud,
    data,
    runway,
    facts,
    cur,
    money,
    activeTab,
    setActiveTab,
    darkMode,
    setDarkMode,
    toasts,
    notify,
    saveProfile,
    completeOnboarding,
    setPin,
    addBill,
    updateBill,
    deleteBill,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    importParsed,
    isImportOpen,
    setIsImportOpen,
    currentCheck,
    isCheckingPurchase,
    runPurchaseCheck,
    recordPurchase,
    overrideVerdict,
    clearCheck: () => setCurrentCheck(null),
    movedToSavingsToday,
    isAgentThinking,
    sendMessage,
    approveAction,
    cancelAction,
    confirmBillPayment,
    pinTarget,
    setPinTarget,
    clearChat,
    chainStatus,
    verifyAudit,
    exportData,
    signOut,
    deleteAccount,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export const useFinance = () => {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used within a FinanceProvider');
  return ctx;
};
