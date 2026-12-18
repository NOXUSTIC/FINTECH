/**
 * Domain types. Field names are snake_case so they map 1:1 onto the Postgres columns
 * in supabase/schema.sql (no translation layer between the app and the database).
 */

export type Frequency = 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';
export const FREQUENCIES: Frequency[] = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'];

/** Categories understood by the facts engine. The first five are "needs" (50/30/20). */
export const CATEGORIES = [
  'Housing',
  'Utilities',
  'Groceries',
  'Transport',
  'Health',
  'Dining',
  'Shopping',
  'Entertainment',
  'Subscriptions',
  'Education',
  'Other',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const NEED_CATEGORIES: Category[] = ['Housing', 'Utilities', 'Groceries', 'Transport', 'Health'];

export type SpendingStyle = 'Frugal Saver' | 'Balanced' | 'Luxury Lover';
export type NeedLevel = 'essential' | 'needed_soon' | 'want';
export type PermissionTier = 'T0' | 'T1' | 'T2' | 'T3' | 'T4';
export type AuditResult = 'approved' | 'blocked' | 'overridden' | 'draft';
export type TxSource = 'Manual' | 'Alipay' | 'WeChat' | 'SMS' | 'CSV' | 'Purchase check';

export interface Profile {
  user_id: string;
  display_name: string;
  currency: string;
  monthly_income: number;
  pay_day: number; // day of month the salary arrives (1-31)
  cash_on_hand: number;
  savings_pot: number;
  savings_goal: number;
  daily_baseline: number; // reserved per day for food & transit
  spending_style: SpendingStyle;
  daily_transfer_cap: number; // T3 cap on savings moves per day
  pin_hash: string | null; // salted SHA-256 of the 6-digit PIN, never the PIN itself
  onboarded: boolean;
}

export interface Bill {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  previous_amount: number | null; // set when the amount changes, used for price-hike alerts
  frequency: Frequency;
  category: Category;
  next_due: string; // YYYY-MM-DD
  is_protected: boolean;
}

export interface Transaction {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  merchant: string;
  amount: number; // positive = money out
  category: Category;
  source: TxSource;
  raw_text: string | null;
  needs_review: boolean;
  flagged: boolean; // looked like a prompt-injection attempt; kept as data only
}

export interface Transfer {
  id: string;
  user_id: string;
  created_at: string; // ISO
  kind: 'to_savings' | 'from_savings' | 'bill_payment';
  amount: number;
  note: string | null;
}

export interface AuditLogEntry {
  id: string;
  user_id: string;
  seq: number;
  ts: string; // 'YYYY-MM-DD HH:MM' (UTC) — part of the hashed message
  action: string;
  tier: PermissionTier;
  rule: string;
  result: AuditResult;
  details: string | null;
  prev_hash: string;
  hash: string;
}

export interface AgentActionPayload {
  type: 'transfer_savings' | 'pay_bill';
  amount: number;
  bill_id?: string;
  bill_name?: string;
  status: 'pending' | 'approved' | 'cancelled' | 'blocked';
}

export interface ChatMessage {
  id: string;
  user_id: string;
  created_at: string;
  sender: 'user' | 'agent';
  text: string;
  tier: PermissionTier | null;
  provider: string | null;
  flagged: boolean;
  action: AgentActionPayload | null;
}

export interface UserData {
  profile: Profile;
  bills: Bill[];
  transactions: Transaction[];
  transfers: Transfer[];
  audit: AuditLogEntry[];
  chat: ChatMessage[];
}

/* ---------- derived (computed, never stored) ---------- */

export interface RunwayDay {
  date: string;
  label: string;
  balance: number;
  isPayday: boolean;
  bills: { name: string; amount: number }[];
  isDeficit: boolean;
}

export interface Runway {
  today: string;
  nextPayday: string;
  daysToPayday: number;
  committedBills: number;
  committedList: { id: string; name: string; amount: number; due: string; overdue: boolean }[];
  reservedBaseline: number;
  safeToSpend: number;
  safeToday: number;
  isShortfall: boolean;
  shortfallDate: string | null;
  days: RunwayDay[];
}

export interface FundingOption {
  tier: 'second_hand' | 'adequate';
  label: string;
  price: number;
  runwayAfter: number;
  isAffordable: boolean;
  note: string;
  isRecommended?: boolean;
}

export type VerdictChip = 'Buy' | 'Wait 24 hours' | 'Wait until payday' | 'Cheaper option';

export interface PurchaseCheckResult {
  id: string;
  item: string;
  price: number;
  store: string | null;
  needLevel: NeedLevel;
  canAfford: boolean;
  verdictChip: VerdictChip;
  timing: string;
  fundingPlan: FundingOption[];
  shortfallGap: number;
  remediation: string[];
  explanation: string;
  factsText: string;
  overridden?: boolean;
}
