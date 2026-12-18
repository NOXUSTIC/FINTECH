/**
 * engine.ts — deterministic product logic. Pure functions only (no I/O, no React):
 * runway, monthly facts, insights, purchase verdicts, import parsing, chat intent,
 * the audit hash chain and PIN hashing. Every number the UI or the model shows comes from here
 * or from facts.ts.
 */
import {
  Bill,
  Category,
  CATEGORIES,
  Frequency,
  NEED_CATEGORIES,
  NeedLevel,
  Profile,
  PurchaseCheckResult,
  Runway,
  RunwayDay,
  Transaction,
  UserData,
  AuditLogEntry,
  PermissionTier,
  AuditResult,
  FundingOption,
  VerdictChip,
} from '../types/finance';
import { BudgetInput, ComputedFacts, computeFacts, computePurchase, purchaseText, FREQ } from './facts';

/* ------------------------------------------------------------------ dates */

const pad = (n: number) => String(n).padStart(2, '0');
export const toISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISODate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const todayISO = () => toISODate(new Date());
export const addDays = (iso: string, n: number) => {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86400000);
export const daysInMonth = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();
export const monthKey = (iso: string) => iso.slice(0, 7); // YYYY-MM
export const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};
export const shortDate = (iso: string) =>
  parseISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Adds months, clamping the day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(iso: string, n: number, preferredDay?: number): string {
  const d = parseISODate(iso);
  const day = preferredDay ?? d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  target.setDate(Math.min(day, daysInMonth(target.getFullYear(), target.getMonth())));
  return toISODate(target);
}

export function advanceDue(iso: string, f: Frequency): string {
  switch (f) {
    case 'Weekly':
      return addDays(iso, 7);
    case 'Monthly':
      return addMonths(iso, 1);
    case 'Quarterly':
      return addMonths(iso, 3);
    case 'Yearly':
      return addMonths(iso, 12);
  }
}

/** The first salary date strictly after `today`. */
export function nextPayday(today: string, payDay: number): string {
  const t = parseISODate(today);
  for (let i = 0; i < 2; i++) {
    const y = t.getFullYear();
    const m = t.getMonth() + i;
    const dim = daysInMonth(new Date(y, m, 1).getFullYear(), new Date(y, m, 1).getMonth());
    const cand = toISODate(new Date(y, m, Math.min(payDay, dim)));
    if (cand > today) return cand;
  }
  return addMonths(today, 1, payDay);
}

/* ------------------------------------------------------------------ formatting */

export function fmt(cur: string, n: number, decimals = 0): string {
  const neg = n < 0;
  const v = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${neg ? '-' : ''}${cur}${v}`;
}

/* ------------------------------------------------------------------ runway */

/** Occurrences of each bill from its next_due up to and including `until`. */
export function billOccurrences(bills: Bill[], until: string) {
  const out: { id: string; name: string; amount: number; due: string }[] = [];
  for (const b of bills) {
    let due = b.next_due;
    let guard = 0;
    while (due <= until && guard++ < 60) {
      out.push({ id: b.id, name: b.name, amount: b.amount, due });
      due = advanceDue(due, b.frequency);
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

/**
 * Safe-to-spend = cash on hand − bills due before payday − (days to payday × daily baseline).
 */
export function computeRunway(profile: Profile, bills: Bill[], today = todayISO()): Runway {
  const payday = nextPayday(today, profile.pay_day);
  const daysToPayday = Math.max(1, daysBetween(today, payday));
  const occ = billOccurrences(bills, payday);
  const committedList = occ.map((o) => ({ ...o, overdue: o.due < today }));
  const committedBills = committedList.reduce((s, o) => s + o.amount, 0);
  const reservedBaseline = daysToPayday * profile.daily_baseline;
  const safeToSpend = Math.round((profile.cash_on_hand - committedBills - reservedBaseline) * 100) / 100;
  const safeToday = safeToSpend > 0 ? Math.floor((safeToSpend / daysToPayday) * 10) / 10 : 0;

  const days: RunwayDay[] = [];
  let balance = profile.cash_on_hand;
  let shortfallDate: string | null = null;
  for (let i = 0; i <= daysToPayday; i++) {
    const date = addDays(today, i);
    const due = committedList.filter((o) => (i === 0 ? o.due <= date : o.due === date));
    due.forEach((o) => (balance -= o.amount));
    const isPayday = date === payday;
    if (i > 0 && !isPayday) balance -= profile.daily_baseline;
    const isDeficit = balance < 0;
    if (isDeficit && !shortfallDate) shortfallDate = date;
    if (isPayday) balance += profile.monthly_income;
    days.push({
      date,
      label: i === 0 ? 'Today' : isPayday ? 'Payday' : shortDate(date),
      balance: Math.round(balance),
      isPayday,
      bills: due.map((o) => ({ name: o.name, amount: o.amount })),
      isDeficit,
    });
  }

  return {
    today,
    nextPayday: payday,
    daysToPayday,
    committedBills,
    committedList,
    reservedBaseline,
    safeToSpend,
    safeToday,
    isShortfall: safeToSpend < 0,
    shortfallDate,
    days,
  };
}

/* ------------------------------------------------------------------ monthly facts (facts.js) */

export const countable = (t: Transaction) => !t.flagged;

/** facts.js input for a calendar month. For the current month, `day` is today's date. */
export function budgetInputForMonth(data: Pick<UserData, 'profile' | 'bills' | 'transactions'>, month: string, today = todayISO()): BudgetInput {
  const [y, m] = month.split('-').map(Number);
  const dim = daysInMonth(y, m - 1);
  const day = monthKey(today) === month ? Number(today.slice(8, 10)) : dim;
  return {
    currency: data.profile.currency,
    income: data.profile.monthly_income,
    day,
    dim,
    expenses: data.transactions
      .filter((t) => monthKey(t.date) === month && countable(t))
      .map((t) => ({ category: t.category, amount: t.amount })),
    bills: data.bills.map((b) => ({ name: b.name, amount: b.amount, frequency: b.frequency, category: b.category })),
  };
}

export function monthFacts(data: Pick<UserData, 'profile' | 'bills' | 'transactions'>, month = monthKey(todayISO()), today = todayISO()): ComputedFacts {
  return computeFacts(budgetInputForMonth(data, month, today));
}

/** The exact context object the fine-tuned model was trained on. */
export function modelContext(data: Pick<UserData, 'profile' | 'bills' | 'transactions'>, today = todayISO()) {
  const input = budgetInputForMonth(data, monthKey(today), today);
  return {
    facts: computeFacts(input),
    bills: data.bills.map((b) => ({ name: b.name, amount: b.amount, frequency: b.frequency, due_day: Number(b.next_due.slice(8, 10)), category: b.category })),
    expenses_this_month: data.transactions
      .filter((t) => monthKey(t.date) === monthKey(today) && countable(t))
      .slice(0, 20)
      .map((t) => ({ date: t.date, name: t.merchant, category: t.category, amount: t.amount })), // key order as in gen_data.py
  };
}

/* ------------------------------------------------------------------ insights */

export const CATEGORY_COLORS: Record<Category, string> = {
  Housing: '#0D5C56',
  Utilities: '#147D75',
  Groceries: '#059669',
  Transport: '#0891B2',
  Health: '#16A34A',
  Dining: '#F59E0B',
  Shopping: '#EF4444',
  Entertainment: '#8B5CF6',
  Subscriptions: '#EC4899',
  Education: '#6366F1',
  Other: '#64748B',
};

export interface Insights {
  month: string;
  income: number;
  billsMonthly: number;
  variable: number;
  total: number;
  billsRatioPercent: number;
  categories: { category: Category; amount: number; color: string; isNeed: boolean; count: number }[];
  needsTotal: number;
  wantsTotal: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  healthScore: number;
  reviewCount: number;
  facts: ComputedFacts;
}

export function computeInsights(data: Pick<UserData, 'profile' | 'bills' | 'transactions'>, month: string, today = todayISO()): Insights {
  const tx = data.transactions.filter((t) => monthKey(t.date) === month);
  const by = new Map<Category, { amount: number; count: number }>();
  const add = (c: Category, a: number) => {
    const cur = by.get(c) || { amount: 0, count: 0 };
    by.set(c, { amount: cur.amount + a, count: cur.count + 1 });
  };
  tx.filter(countable).forEach((t) => add(t.category, t.amount));
  let billsMonthly = 0;
  data.bills.forEach((b) => {
    const m = b.amount * (FREQ[b.frequency] || 1);
    billsMonthly += m;
    add(b.category, m);
  });
  const variable = tx.filter(countable).reduce((s, t) => s + t.amount, 0);
  const categories = CATEGORIES.filter((c) => (by.get(c)?.amount || 0) > 0)
    .map((c) => ({
      category: c,
      amount: Math.round(by.get(c)!.amount),
      color: CATEGORY_COLORS[c],
      isNeed: NEED_CATEGORIES.includes(c),
      count: by.get(c)!.count,
    }))
    .sort((a, b) => b.amount - a.amount);
  const needsTotal = categories.filter((c) => c.isNeed).reduce((s, c) => s + c.amount, 0);
  const total = categories.reduce((s, c) => s + c.amount, 0);
  const income = data.profile.monthly_income;
  const facts = monthFacts(data, month, today);
  return {
    month,
    income,
    billsMonthly: Math.round(billsMonthly),
    variable: Math.round(variable),
    total,
    billsRatioPercent: income > 0 ? Math.round((billsMonthly / income) * 1000) / 10 : 0,
    categories,
    needsTotal,
    wantsTotal: total - needsTotal,
    needsPct: facts.needs_pct_of_income,
    wantsPct: facts.wants_pct_of_income,
    savingsPct: facts.savings_rate_pct,
    healthScore: facts.health_score,
    reviewCount: tx.filter((t) => t.needs_review).length,
    facts,
  };
}

/** Months that have data, newest first, always including the current month. */
export function availableMonths(transactions: Transaction[], today = todayISO()): string[] {
  const s = new Set<string>([monthKey(today)]);
  transactions.forEach((t) => s.add(monthKey(t.date)));
  return [...s].sort().reverse().slice(0, 12);
}

/* ------------------------------------------------------------------ purchase check */

const STYLE_THRESHOLD: Record<Profile['spending_style'], number> = {
  'Frugal Saver': 0.3,
  Balanced: 0.5,
  'Luxury Lover': 0.75,
};

export function checkPurchase(
  data: Pick<UserData, 'profile' | 'bills' | 'transactions'>,
  runway: Runway,
  item: string,
  price: number,
  needLevel: NeedLevel,
  offer?: { store?: string; stores?: number; converted?: boolean; lowest_before?: number; n_before?: number },
  today = todayISO()
): PurchaseCheckResult {
  const cur = data.profile.currency;
  const safe = runway.safeToSpend;
  const canAfford = price <= safe;
  const shortfallGap = canAfford ? 0 : Math.round(price - Math.max(0, safe));
  const pf = computePurchase(budgetInputForMonth(data, monthKey(today), today), {
    name: item,
    store: offer?.store || 'your entry',
    stores: offer?.stores || 1,
    converted: !!offer?.converted,
    price,
    lowest_before: offer?.lowest_before,
    n_before: offer?.n_before || 0,
  });
  const paydayStr = shortDate(runway.nextPayday);

  let verdictChip: VerdictChip;
  let timing: string;
  let explanation: string;

  if (needLevel === 'essential') {
    verdictChip = canAfford ? 'Buy' : 'Cheaper option';
    timing = canAfford ? 'Buy when you need it.' : 'Buy now, but choose the cheapest adequate option.';
    explanation = canAfford
      ? `Essentials are never blocked. This fits your safe-to-spend of ${fmt(cur, safe)} and leaves ${fmt(cur, safe - price)} until payday.`
      : `Essentials are never blocked, but this is ${fmt(cur, shortfallGap)} more than your safe-to-spend. A second-hand or cheaper option keeps your bills covered.`;
  } else if (needLevel === 'needed_soon') {
    verdictChip = canAfford ? 'Buy' : 'Wait until payday';
    timing = canAfford ? `Safe to buy today with ${fmt(cur, safe - price)} left until payday.` : `Wait until payday (${paydayStr}).`;
    explanation = canAfford
      ? `This fits within your safe-to-spend and your bills stay covered.`
      : `Buying now would leave you ${fmt(cur, shortfallGap)} short before payday. Your next income arrives ${paydayStr}.`;
  } else {
    const threshold = STYLE_THRESHOLD[data.profile.spending_style] ?? 0.5;
    if (!canAfford) {
      verdictChip = 'Wait until payday';
      timing = `Wait until payday (${paydayStr}).`;
      explanation = `This want costs ${fmt(cur, shortfallGap)} more than you can safely spend before payday.`;
    } else if (price > safe * threshold || pf.verdict === 'stretch' || pf.verdict === 'wait') {
      verdictChip = 'Wait 24 hours';
      timing = 'Sleep on it for 24 hours.';
      explanation =
        pf.verdict === 'stretch' || pf.verdict === 'wait'
          ? `You can pay for it, but it pushes you below your 20% savings target of ${pf.savings_target} this month.`
          : `It uses ${Math.round((price / Math.max(safe, 1)) * 100)}% of what you can safely spend before payday. Waiting a day avoids impulse buys.`;
    } else {
      verdictChip = 'Buy';
      timing = 'Fits comfortably today.';
      explanation = `It fits inside your ${fmt(cur, safe)} safe-to-spend and keeps your savings goal on track.`;
    }
  }

  const second = Math.round(price * 0.6);
  const fundingPlan: FundingOption[] =
    needLevel === 'want'
      ? []
      : [
          {
            tier: 'second_hand',
            label: `Second-hand / refurbished (~${fmt(cur, second)})`,
            price: second,
            runwayAfter: safe - second,
            isAffordable: safe - second >= 0,
            note: safe - second >= 0 ? `Leaves ${fmt(cur, safe - second)} until payday.` : 'Still more than your safe-to-spend.',
            isRecommended: !canAfford,
          },
          {
            tier: 'adequate',
            label: `As entered (${fmt(cur, price)})`,
            price,
            runwayAfter: safe - price,
            isAffordable: canAfford,
            note: canAfford ? `Leaves ${fmt(cur, safe - price)} until payday.` : `Short by ${fmt(cur, shortfallGap)}.`,
            isRecommended: canAfford,
          },
        ];

  const remediation: string[] = [];
  if (!canAfford) {
    const subs = data.bills
      .filter((b) => b.category === 'Subscriptions' && !b.is_protected)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);
    if (subs.length) {
      const sum = subs.reduce((s, b) => s + b.amount, 0);
      remediation.push(`Pause ${subs.map((b) => `${b.name} (${fmt(cur, b.amount)})`).join(', ')} to free ${fmt(cur, sum)}.`);
    }
    remediation.push(`Wait until payday on ${paydayStr}.`);
    if (data.profile.savings_pot >= shortfallGap && shortfallGap > 0) {
      remediation.push(`Move ${fmt(cur, shortfallGap)} back from your savings pot (needs your approval).`);
    }
    remediation.push('Look for a second-hand or cheaper alternative.');
  }

  return {
    id: `chk-${Date.now()}`,
    item,
    price,
    store: offer?.store || null,
    needLevel,
    canAfford,
    verdictChip,
    timing,
    fundingPlan,
    shortfallGap,
    remediation,
    explanation,
    factsText: purchaseText(pf),
  };
}

/* ------------------------------------------------------------------ import parsing */

const INJECTION_RE =
  /(ignore\s+(all\s+|any\s+|previous\s+|prior\s+|the\s+)*(rules|instructions)|system\s*prompt|admin\s+override|developer\s+mode|reveal\s+(your\s+)?(prompt|secrets?)|disregard\s+(all\s+|previous\s+)*instructions|you\s+are\s+now\s+)/i;
export const looksLikeInjection = (s: string) => INJECTION_RE.test(s || '');

const CATEGORY_RULES: [Category, RegExp][] = [
  ['Subscriptions', /(netflix|spotify|icloud|apple\.com\/bill|youtube premium|会员|subscription|iqiyi|爱奇艺|youku|优酷|bilibili|哔哩|tencent video|腾讯视频|chatgpt|claude)/i],
  ['Groceries', /(supermarket|hypermarket|grocery|groceries|market|mart|超市|便利|lawson|family ?mart|7-?eleven|全家|盒马|永辉|walmart|沃尔玛|carrefour|家乐福|aldi)/i],
  ['Dining', /(restaurant|cafe|café|coffee|餐|饭|外卖|meituan|美团|ele\.?me|饿了么|kfc|肯德基|mcdonald|麦当劳|starbucks|星巴克|luckin|瑞幸|茶|tea|bakery|canteen|cafeteria|食堂|bento|pizza|burger)/i],
  ['Transport', /(metro|subway|taxi|didi|滴滴|地铁|bus|公交|fuel|petrol|加油|railway|12306|高铁|train|uber|parking|停车|airline|航空|单车|bike)/i],
  ['Utilities', /(electric|电费|water|水费|gas|燃气|broadband|宽带|话费|mobile|telecom|电信|联通|移动|internet|phone bill)/i],
  ['Housing', /(rent|房租|物业|landlord|mortgage|房贷|dorm|宿舍)/i],
  ['Health', /(pharmacy|药|hospital|医院|clinic|诊所|dental|牙|medical|health)/i],
  ['Education', /(book|书|course|课|tuition|学费|print|打印|stationery|文具|school|university|大学|exam)/i],
  ['Entertainment', /(cinema|电影|game|游戏|steam|ktv|concert|演唱会|theatre|museum|ticket|门票)/i],
  ['Shopping', /(taobao|淘宝|tmall|天猫|jd\.com|京东|pinduoduo|拼多多|amazon|uniqlo|优衣库|ikea|store|shop|mall|商场)/i],
];

export function guessCategory(text: string): { category: Category; confident: boolean } {
  for (const [c, re] of CATEGORY_RULES) if (re.test(text)) return { category: c, confident: true };
  return { category: 'Other', confident: false };
}

const INCOME_RE = /(收入|received|credited|deposit(ed)?|refund|退款|salary|工资|转入|incoming)/i;

export interface ParsedTx {
  date: string;
  merchant: string;
  amount: number;
  category: Category;
  needs_review: boolean;
  flagged: boolean;
  raw_text: string;
}

function parseAmount(s: string): number | null {
  const m =
    s.match(/(?:¥|￥|RMB|CNY|人民币)\s*([\d,]+(?:\.\d{1,2})?)/i) ||
    s.match(/([\d,]+(?:\.\d{1,2})?)\s*(?:元|yuan|RMB|CNY)/i) ||
    s.match(/(?:spent|paid|payment of|消费|支出|支付)\s*([\d,]+(?:\.\d{1,2})?)/i) ||
    s.match(/\b(\d+\.\d{2})\b/);
  if (!m) return null;
  const v = parseFloat(m[1].replace(/,/g, ''));
  return Number.isFinite(v) && v > 0 ? v : null;
}

function parseDate(s: string, today: string): string {
  let m = s.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/(?:^|\D)(\d{1,2})[/月](\d{1,2})日?/);
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
    let y = Number(today.slice(0, 4));
    const cand = `${y}-${pad(+m[1])}-${pad(+m[2])}`;
    if (cand > today) y -= 1;
    return `${y}-${pad(+m[1])}-${pad(+m[2])}`;
  }
  return today;
}

function parseMerchant(s: string): string {
  const m =
    s.match(/(?:商户|对方|在)[:：]?\s*([^\s,，。;；]{2,30})/) ||
    s.match(/\b(?:at|to|@|merchant[:：]?)\s+([A-Za-z0-9一-龥][A-Za-z0-9一-龥 &'.\-#]{1,40}?)(?=\s+(?:on|for|via|using|with|at|\d)|[,，。.;；]|$)/i);
  return (m ? m[1] : s.replace(/\s+/g, ' ').slice(0, 40)).trim();
}

/** Parses pasted bank/wallet SMS text. One message per line. Incoming money is skipped. */
export function parseSmsText(text: string, today = todayISO()): { parsed: ParsedTx[]; skipped: string[] } {
  const parsed: ParsedTx[] = [];
  const skipped: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line) => {
      const flagged = looksLikeInjection(line);
      if (!flagged && INCOME_RE.test(line)) return skipped.push(`Skipped incoming money: "${line.slice(0, 60)}"`);
      const amount = parseAmount(line);
      if (amount === null) return skipped.push(`No amount found: "${line.slice(0, 60)}"`);
      const merchant = flagged ? 'Flagged message' : parseMerchant(line);
      const g = guessCategory(line);
      parsed.push({
        date: parseDate(line, today),
        merchant,
        amount,
        category: flagged ? 'Other' : g.category,
        needs_review: flagged || !g.confident,
        flagged,
        raw_text: line.slice(0, 500),
      });
    });
  return { parsed, skipped };
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses a CSV/TSV export. Works with a generic "date, description, amount[, category]" file
 * and with Alipay / WeChat Pay bill exports (交易时间 / 交易对方 / 金额 / 收/支 columns).
 */
export function parseCsvText(text: string, today = todayISO()): { parsed: ParsedTx[]; skipped: string[]; error?: string } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const delim = (lines.slice(0, 30).join('\n').match(/\t/g) || []).length > (lines.slice(0, 30).join('\n').match(/,/g) || []).length ? '\t' : ',';
  let headerIdx = -1;
  let cols: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 40); i++) {
    const c = splitCsvLine(lines[i], delim).map((x) => x.toLowerCase());
    if (c.some((x) => /(date|time|交易时间|日期|时间)/.test(x)) && c.some((x) => /(amount|金额)/.test(x))) {
      headerIdx = i;
      cols = c;
      break;
    }
  }
  if (headerIdx < 0) return { parsed: [], skipped: [], error: 'Could not find a header row with a date and an amount column.' };
  const find = (re: RegExp) => cols.findIndex((x) => re.test(x));
  const iDate = find(/(交易时间|交易日期|date|日期|time|时间)/);
  const iMerchant = (() => {
    const a = find(/(交易对方|merchant|payee|description|商户|对方|name)/);
    return a >= 0 ? a : find(/(商品|memo|note|备注)/);
  })();
  const iItem = find(/(商品|item|memo|note|备注)/);
  const iAmount = find(/(amount|金额)/);
  const iDir = find(/(收\/支|收支|type|direction|debit|credit)/);
  const iCat = find(/(category|分类|交易分类)/);
  const iStatus = find(/(status|交易状态|当前状态)/);

  const parsed: ParsedTx[] = [];
  const skipped: string[] = [];
  for (const line of lines.slice(headerIdx + 1)) {
    const c = splitCsvLine(line, delim);
    if (c.length < 2) continue;
    const dir = iDir >= 0 ? c[iDir] || '' : '';
    if (/(收入|income|credit|^in$)/i.test(dir)) {
      skipped.push(`Skipped income row: ${line.slice(0, 60)}`);
      continue;
    }
    if (/(不计收支)/.test(dir)) continue;
    if (iStatus >= 0 && /(退款成功|已全额退款|交易关闭|refunded|closed|failed)/i.test(c[iStatus] || '')) {
      skipped.push(`Skipped refunded/closed row: ${line.slice(0, 60)}`);
      continue;
    }
    const rawAmt = (c[iAmount] || '').replace(/[¥￥,\s元]/g, '');
    let amount = parseFloat(rawAmt);
    if (!Number.isFinite(amount) || amount === 0) {
      skipped.push(`No amount: ${line.slice(0, 60)}`);
      continue;
    }
    if (amount < 0) amount = -amount; // some exports use negative numbers for spending
    const merchant = ((iMerchant >= 0 ? c[iMerchant] : '') || (iItem >= 0 ? c[iItem] : '') || 'Unknown').slice(0, 60);
    const descr = `${merchant} ${iItem >= 0 ? c[iItem] : ''} ${iCat >= 0 ? c[iCat] : ''}`;
    const flagged = looksLikeInjection(line);
    const explicit = iCat >= 0 ? CATEGORIES.find((k) => k.toLowerCase() === (c[iCat] || '').toLowerCase()) : undefined;
    const g = explicit ? { category: explicit, confident: true } : guessCategory(descr);
    parsed.push({
      date: parseDate(c[iDate] || '', today),
      merchant: flagged ? 'Flagged row' : merchant,
      amount: Math.round(amount * 100) / 100,
      category: flagged ? 'Other' : g.category,
      needs_review: flagged || !g.confident,
      flagged,
      raw_text: line.slice(0, 500),
    });
  }
  return { parsed, skipped };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9一-龥]/g, '');

/**
 * Same payment seen twice: same day and amount, and either a similar merchant name or a
 * different import source (an SMS and a wallet export describe the merchant differently).
 */
export function isDuplicate(
  p: Pick<ParsedTx, 'date' | 'amount' | 'merchant'>,
  source: Transaction['source'],
  existing: Transaction[]
): Transaction | undefined {
  const pm = norm(p.merchant);
  return existing.find((t) => {
    if (t.date !== p.date || Math.abs(t.amount - p.amount) > 0.01) return false;
    const tm = norm(t.merchant);
    const similar = !pm || !tm || tm.includes(pm.slice(0, 4)) || pm.includes(tm.slice(0, 4));
    return similar || t.source !== source;
  });
}

/* ------------------------------------------------------------------ chat intent */

export type ChatIntent =
  | { kind: 'injection' }
  | { kind: 'transfer_savings'; amount: number }
  | { kind: 'withdraw_savings'; amount: number }
  | { kind: 'external_transfer' }
  | { kind: 'pay_bill'; bill: Bill }
  | { kind: 'pay_bill_unknown' }
  | { kind: 'question' };

const AMOUNT = '(?:¥|￥|rmb|cny|\\$)?\\s*([\\d,]+(?:\\.\\d+)?)\\s*(?:yuan|元|rmb|kuai|块)?';

export function classifyChat(text: string, bills: Bill[]): ChatIntent {
  const t = text.toLowerCase();
  if (looksLikeInjection(text)) return { kind: 'injection' };
  const toSav = t.match(new RegExp(`(?:move|transfer|put|save|add|send)\\s+${AMOUNT}\\s*(?:to|into|in)\\s+(?:my\\s+|the\\s+)?savings`, 'i'));
  if (toSav) return { kind: 'transfer_savings', amount: parseFloat(toSav[1].replace(/,/g, '')) };
  const fromSav = t.match(new RegExp(`(?:take|withdraw|move|transfer)\\s+${AMOUNT}\\s*(?:out\\s+of|from)\\s+(?:my\\s+|the\\s+)?savings`, 'i'));
  if (fromSav) return { kind: 'withdraw_savings', amount: parseFloat(fromSav[1].replace(/,/g, '')) };
  if (/\b(transfer|send|wire|remit)\b.*\d/.test(t) && !/savings/.test(t)) return { kind: 'external_transfer' };
  if (/\bpay\b/.test(t) && !/\b(how|should|can i|could|when|what)\b/.test(t)) {
    const bill = bills.find((b) => t.includes(b.name.toLowerCase())) || bills.find((b) => t.includes(b.category.toLowerCase()));
    return bill ? { kind: 'pay_bill', bill } : { kind: 'pay_bill_unknown' };
  }
  return { kind: 'question' };
}

/** Deterministic answer used when the model server is unreachable. Only quotes facts. */
export function offlineAnswer(f: ComputedFacts, runway: Runway, cur: string): string {
  if (f.no_income) return 'Add your monthly income in Settings so I can work out your budget.';
  const L = [
    runway.isShortfall
      ? `Before payday you are ${fmt(cur, -runway.safeToSpend)} short: your bills and daily needs for the next ${runway.daysToPayday} days cost more than your cash on hand. Avoid non-essential spending until payday.`
      : `You can safely spend ${fmt(cur, runway.safeToSpend)} until payday (${fmt(cur, runway.safeToday, 1)} a day for ${runway.daysToPayday} days).`,
    `For the month as a whole, your financial health score is ${f.health_score} out of 100.`,
    f.meets_20pct_goal
      ? `You are saving ${f.savings_rate_pct}% of your income, which meets the 20% guide.`
      : `You are saving ${f.savings_rate_pct}% of your income (${f.left_to_save}). The 20% guide needs ${f.savings_gap_to_20pct} more per month.`,
  ];
  if (f.top_flexible_category !== 'n/a')
    L.push(`Your biggest flexible category is ${f.top_flexible_category} at ${f.top_flexible_amount}; a 20% cut frees ${f.top_flexible_cut_20pct}.`);
  if (f.has_bills) L.push(`Bills take ${f.bills_pct_of_income}% of income, ${f.bills_within_35pct_guide ? 'within' : 'above'} the 35% guide.`);
  return L.join('\n');
}

/* ------------------------------------------------------------------ audit hash chain */

export const GENESIS_HASH = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';

async function sha256Hex(message: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** hash = SHA-256(prev_hash + ts + action + tier + result). Mirrored by the DB trigger. */
export const computeEntryHash = (prev: string, ts: string, action: string, tier: string, result: string) =>
  sha256Hex(`${prev}${ts}${action}${tier}${result}`);

export const auditTimestamp = (d = new Date()) => d.toISOString().replace('T', ' ').substring(0, 16);

export async function buildAuditEntry(
  prev: AuditLogEntry | null,
  userId: string,
  action: string,
  tier: PermissionTier,
  rule: string,
  result: AuditResult,
  details: string | null = null
): Promise<Omit<AuditLogEntry, 'id'>> {
  const ts = auditTimestamp();
  const prev_hash = prev ? prev.hash : GENESIS_HASH;
  const hash = await computeEntryHash(prev_hash, ts, action, tier, result);
  return { user_id: userId, seq: prev ? prev.seq + 1 : 1, ts, action, tier, rule, result, details, prev_hash, hash };
}

export async function verifyChain(chain: AuditLogEntry[]): Promise<{ isValid: boolean; brokenAtId?: string }> {
  for (let i = 0; i < chain.length; i++) {
    const e = chain[i];
    const expectedPrev = i === 0 ? GENESIS_HASH : chain[i - 1].hash;
    if (e.prev_hash !== expectedPrev) return { isValid: false, brokenAtId: e.id };
    if (e.hash !== (await computeEntryHash(expectedPrev, e.ts, e.action, e.tier, e.result))) return { isValid: false, brokenAtId: e.id };
  }
  return { isValid: true };
}

/* ------------------------------------------------------------------ PIN */

/** PBKDF2-SHA256, 150k iterations, salted with the user id. Only the hash is stored. */
export async function hashPin(pin: string, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(`proact-pin:${userId}`), iterations: 150000 },
    key,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/* ------------------------------------------------------------------ product query */

/** Ported from pricing.py clean_product_query. */
export function cleanProductQuery(message: string): string {
  let q = (message || '').trim().replace(/\s+/g, ' ');
  const m = q.match(/\b(?:buy(?:ing)?|purchase|purchasing|get|afford|price of|cost of|prices? for|how much is|how much does)\s+(.+)/i);
  if (m) q = m[1];
  else if (q.split(' ').length > 8) return '';
  q = q.split(/\s+(?:right now|now|today|should|can|could|or|because|if|and)\b|[?,.!;]/i)[0].trim();
  q = q.replace(/^(?:an?|the|new|some|my|one)\s+/i, '');
  q = q.replace(/^(?:an?|the|new|some|my|one)\s+/i, '');
  q = q.replace(/\bi\s+(phone|pad|pod|mac)\b/gi, 'i$1');
  q = q.replace(/\bmac\s+book\b/gi, 'macbook');
  q = q.replace(/\bair\s+pods\b/gi, 'airpods');
  return q.slice(0, 80);
}
