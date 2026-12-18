/**
 * Persistence layer. Two interchangeable backends behind one interface:
 *  - SupabaseStore: multi-user Postgres with row-level security (production)
 *  - LocalStore:    browser localStorage, single user (when Supabase is not configured)
 * Column names equal the TypeScript field names (see supabase/schema.sql).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AuditLogEntry,
  Bill,
  ChatMessage,
  Profile,
  Transaction,
  Transfer,
  UserData,
} from '../types/finance';

export type NewBill = Omit<Bill, 'id' | 'user_id'>;
export type NewTransaction = Omit<Transaction, 'id' | 'user_id'>;
export type NewTransfer = Omit<Transfer, 'id' | 'user_id' | 'created_at'>;
export type NewAudit = Omit<AuditLogEntry, 'id'>;
export type NewChat = Omit<ChatMessage, 'id' | 'user_id' | 'created_at'>;

export interface Store {
  load(): Promise<UserData>;
  updateProfile(patch: Partial<Profile>): Promise<Profile>;
  insertBill(b: NewBill): Promise<Bill>;
  updateBill(id: string, patch: Partial<Bill>): Promise<Bill>;
  deleteBill(id: string): Promise<void>;
  insertTransactions(list: NewTransaction[]): Promise<Transaction[]>;
  updateTransaction(id: string, patch: Partial<Transaction>): Promise<Transaction>;
  deleteTransaction(id: string): Promise<void>;
  insertTransfer(t: NewTransfer): Promise<Transfer>;
  appendAudit(e: NewAudit): Promise<AuditLogEntry>;
  insertChat(m: NewChat): Promise<ChatMessage>;
  updateChat(id: string, patch: Partial<ChatMessage>): Promise<ChatMessage>;
  clearChat(): Promise<void>;
  deleteAllData(): Promise<void>;
}

export function defaultProfile(userId: string, name = ''): Profile {
  return {
    user_id: userId,
    display_name: name,
    currency: '¥',
    monthly_income: 0,
    pay_day: 1,
    cash_on_hand: 0,
    savings_pot: 0,
    savings_goal: 0,
    daily_baseline: 0,
    spending_style: 'Balanced',
    daily_transfer_cap: 500,
    pin_hash: null,
    onboarded: false,
  };
}

const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);

const byDateDesc = (a: Transaction, b: Transaction) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

/* ================================================================== LocalStore */

export class LocalStore implements Store {
  private key: string;
  constructor(private userId: string) {
    this.key = `proact:data:${userId}`;
  }

  private read(): UserData {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) return JSON.parse(raw) as UserData;
    } catch {
      /* fall through to a fresh profile */
    }
    return { profile: defaultProfile(this.userId), bills: [], transactions: [], transfers: [], audit: [], chat: [] };
  }
  private write(d: UserData) {
    localStorage.setItem(this.key, JSON.stringify(d));
  }
  private mutate<T>(fn: (d: UserData) => T): T {
    const d = this.read();
    const r = fn(d);
    this.write(d);
    return r;
  }

  async load() {
    const d = this.read();
    d.transactions.sort(byDateDesc);
    return d;
  }
  async updateProfile(patch: Partial<Profile>) {
    return this.mutate((d) => (d.profile = { ...d.profile, ...patch, user_id: this.userId }));
  }
  async insertBill(b: NewBill) {
    return this.mutate((d) => {
      const bill = { ...b, id: uuid(), user_id: this.userId };
      d.bills.push(bill);
      return bill;
    });
  }
  async updateBill(id: string, patch: Partial<Bill>) {
    return this.mutate((d) => {
      const i = d.bills.findIndex((b) => b.id === id);
      if (i < 0) throw new Error('Bill not found');
      d.bills[i] = { ...d.bills[i], ...patch, id, user_id: this.userId };
      return d.bills[i];
    });
  }
  async deleteBill(id: string) {
    this.mutate((d) => (d.bills = d.bills.filter((b) => b.id !== id)));
  }
  async insertTransactions(list: NewTransaction[]) {
    return this.mutate((d) => {
      const rows = list.map((t) => ({ ...t, id: uuid(), user_id: this.userId }));
      d.transactions.push(...rows);
      return rows;
    });
  }
  async updateTransaction(id: string, patch: Partial<Transaction>) {
    return this.mutate((d) => {
      const i = d.transactions.findIndex((t) => t.id === id);
      if (i < 0) throw new Error('Transaction not found');
      d.transactions[i] = { ...d.transactions[i], ...patch, id, user_id: this.userId };
      return d.transactions[i];
    });
  }
  async deleteTransaction(id: string) {
    this.mutate((d) => (d.transactions = d.transactions.filter((t) => t.id !== id)));
  }
  async insertTransfer(t: NewTransfer) {
    return this.mutate((d) => {
      const row = { ...t, id: uuid(), user_id: this.userId, created_at: new Date().toISOString() };
      d.transfers.push(row);
      return row;
    });
  }
  async appendAudit(e: NewAudit) {
    return this.mutate((d) => {
      const last = d.audit[d.audit.length - 1];
      if ((last ? last.hash : e.prev_hash) !== e.prev_hash) throw new Error('Audit chain conflict');
      const row = { ...e, id: uuid() };
      d.audit.push(row);
      return row;
    });
  }
  async insertChat(m: NewChat) {
    return this.mutate((d) => {
      const row = { ...m, id: uuid(), user_id: this.userId, created_at: new Date().toISOString() };
      d.chat.push(row);
      return row;
    });
  }
  async updateChat(id: string, patch: Partial<ChatMessage>) {
    return this.mutate((d) => {
      const i = d.chat.findIndex((c) => c.id === id);
      if (i < 0) throw new Error('Message not found');
      d.chat[i] = { ...d.chat[i], ...patch, id };
      return d.chat[i];
    });
  }
  async clearChat() {
    this.mutate((d) => (d.chat = []));
  }
  async deleteAllData() {
    localStorage.removeItem(this.key);
  }
}

/* ================================================================== SupabaseStore */

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export class SupabaseStore implements Store {
  constructor(private sb: SupabaseClient, private userId: string, private email = '') {}

  async load(): Promise<UserData> {
    const uid = this.userId;
    let profile = check(await this.sb.from('profiles').select('*').eq('user_id', uid).maybeSingle()) as Profile | null;
    if (!profile) {
      profile = check(
        await this.sb
          .from('profiles')
          .insert(defaultProfile(uid, this.email.split('@')[0]))
          .select()
          .single()
      ) as Profile;
    }
    const since = new Date();
    since.setMonth(since.getMonth() - 13);
    const [bills, transactions, transfers, audit, chat] = await Promise.all([
      this.sb.from('bills').select('*').eq('user_id', uid).order('next_due'),
      this.sb
        .from('transactions')
        .select('*')
        .eq('user_id', uid)
        .gte('date', since.toISOString().slice(0, 10))
        .order('date', { ascending: false })
        .limit(5000),
      this.sb.from('transfers').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(500),
      this.sb.from('audit_log').select('*').eq('user_id', uid).order('seq'),
      this.sb.from('chat_messages').select('*').eq('user_id', uid).order('created_at').limit(200),
    ]);
    return {
      profile: normalizeProfile(profile),
      bills: (check(bills) as Bill[]).map(normalizeNumbers),
      transactions: (check(transactions) as Transaction[]).map(normalizeNumbers),
      transfers: (check(transfers) as Transfer[]).map(normalizeNumbers),
      audit: check(audit) as AuditLogEntry[],
      chat: check(chat) as ChatMessage[],
    };
  }

  async updateProfile(patch: Partial<Profile>) {
    const { user_id: _ignored, ...rest } = patch;
    return normalizeProfile(check(await this.sb.from('profiles').update(rest).eq('user_id', this.userId).select().single()) as Profile);
  }
  async insertBill(b: NewBill) {
    return normalizeNumbers(check(await this.sb.from('bills').insert({ ...b, user_id: this.userId }).select().single()) as Bill);
  }
  async updateBill(id: string, patch: Partial<Bill>) {
    const { id: _i, user_id: _u, ...rest } = patch;
    return normalizeNumbers(check(await this.sb.from('bills').update(rest).eq('id', id).select().single()) as Bill);
  }
  async deleteBill(id: string) {
    check(await this.sb.from('bills').delete().eq('id', id));
  }
  async insertTransactions(list: NewTransaction[]) {
    if (!list.length) return [];
    const rows = list.map((t) => ({ ...t, user_id: this.userId }));
    return (check(await this.sb.from('transactions').insert(rows).select()) as Transaction[]).map(normalizeNumbers);
  }
  async updateTransaction(id: string, patch: Partial<Transaction>) {
    const { id: _i, user_id: _u, ...rest } = patch;
    return normalizeNumbers(check(await this.sb.from('transactions').update(rest).eq('id', id).select().single()) as Transaction);
  }
  async deleteTransaction(id: string) {
    check(await this.sb.from('transactions').delete().eq('id', id));
  }
  async insertTransfer(t: NewTransfer) {
    return normalizeNumbers(check(await this.sb.from('transfers').insert({ ...t, user_id: this.userId }).select().single()) as Transfer);
  }
  async appendAudit(e: NewAudit) {
    return check(await this.sb.from('audit_log').insert(e).select().single()) as AuditLogEntry;
  }
  async insertChat(m: NewChat) {
    return check(await this.sb.from('chat_messages').insert({ ...m, user_id: this.userId }).select().single()) as ChatMessage;
  }
  async updateChat(id: string, patch: Partial<ChatMessage>) {
    const { id: _i, user_id: _u, ...rest } = patch;
    return check(await this.sb.from('chat_messages').update(rest).eq('id', id).select().single()) as ChatMessage;
  }
  async clearChat() {
    check(await this.sb.from('chat_messages').delete().eq('user_id', this.userId));
  }
  async deleteAllData() {
    // Deletes the auth user; every table cascades on user_id (see schema.sql: delete_my_account).
    check(await this.sb.rpc('delete_my_account'));
  }
}

// Postgres numeric columns arrive as strings through PostgREST; convert them back to numbers.
const NUMERIC_KEYS = ['amount', 'previous_amount', 'monthly_income', 'cash_on_hand', 'savings_pot', 'savings_goal', 'daily_baseline', 'daily_transfer_cap'];
function normalizeNumbers<T>(row: T): T {
  const r = { ...(row as Record<string, unknown>) };
  for (const k of NUMERIC_KEYS) if (typeof r[k] === 'string') r[k] = Number(r[k]);
  return r as T;
}
const normalizeProfile = (p: Profile) => normalizeNumbers(p);
