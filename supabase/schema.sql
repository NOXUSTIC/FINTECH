-- ProAct Finance — Supabase schema.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Every table is protected by row-level security: a signed-in user can only ever see
-- and change their own rows. The audit log is append-only and hash-chain verified.
-- Uses only built-in functions (gen_random_uuid, sha256): Postgres 13+, no extensions.

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  display_name       text not null default '',
  currency           text not null default '¥' check (char_length(currency) between 1 and 4),
  monthly_income     numeric(14,2) not null default 0 check (monthly_income >= 0),
  pay_day            smallint not null default 1 check (pay_day between 1 and 31),
  cash_on_hand       numeric(14,2) not null default 0,
  savings_pot        numeric(14,2) not null default 0 check (savings_pot >= 0),
  savings_goal       numeric(14,2) not null default 0 check (savings_goal >= 0),
  daily_baseline     numeric(14,2) not null default 0 check (daily_baseline >= 0),
  spending_style     text not null default 'Balanced' check (spending_style in ('Frugal Saver','Balanced','Luxury Lover')),
  daily_transfer_cap numeric(14,2) not null default 500 check (daily_transfer_cap >= 0),
  pin_hash           text,
  onboarded          boolean not null default false,
  created_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------- bills
create table if not exists public.bills (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 80),
  amount          numeric(14,2) not null check (amount >= 0),
  previous_amount numeric(14,2),
  frequency       text not null check (frequency in ('Weekly','Monthly','Quarterly','Yearly')),
  category        text not null,
  next_due        date not null,
  is_protected    boolean not null default false,
  created_at      timestamptz not null default now()
);
create index if not exists bills_user_idx on public.bills (user_id);

-- ---------------------------------------------------------------- transactions
create table if not exists public.transactions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  date         date not null,
  merchant     text not null check (char_length(merchant) <= 120),
  amount       numeric(14,2) not null check (amount >= 0),
  category     text not null,
  source       text not null check (source in ('Manual','Alipay','WeChat','SMS','CSV','Purchase check')),
  raw_text     text check (char_length(raw_text) <= 600),
  needs_review boolean not null default false,
  flagged      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists transactions_user_date_idx on public.transactions (user_id, date desc);

-- ---------------------------------------------------------------- transfers (tracked money moves; no real money moves)
create table if not exists public.transfers (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  kind       text not null check (kind in ('to_savings','from_savings','bill_payment')),
  amount     numeric(14,2) not null check (amount > 0),
  note       text
);
create index if not exists transfers_user_idx on public.transfers (user_id, created_at desc);

-- ---------------------------------------------------------------- chat history
create table if not exists public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  sender     text not null check (sender in ('user','agent')),
  text       text not null check (char_length(text) <= 4000),
  tier       text check (tier in ('T0','T1','T2','T3','T4')),
  provider   text,
  flagged    boolean not null default false,
  action     jsonb
);
create index if not exists chat_user_idx on public.chat_messages (user_id, created_at);

-- ---------------------------------------------------------------- audit log (append-only SHA-256 hash chain)
create table if not exists public.audit_log (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users (id) on delete cascade,
  seq       integer not null,
  ts        text not null,
  action    text not null,
  tier      text not null check (tier in ('T0','T1','T2','T3','T4')),
  rule      text not null,
  result    text not null check (result in ('approved','blocked','overridden','draft')),
  details   text,
  prev_hash text not null,
  hash      text not null,
  unique (user_id, seq)
);

-- Rejects any entry that does not extend the user's chain correctly:
-- prev_hash must equal the previous entry's hash and
-- hash must equal sha256(prev_hash || ts || action || tier || result).
create or replace function public.audit_log_verify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  last_hash text;
  last_seq  integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  select hash, seq into last_hash, last_seq from public.audit_log
    where user_id = new.user_id order by seq desc limit 1;
  if last_hash is null then
    last_hash := '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
    last_seq := 0;
  end if;
  if new.prev_hash <> last_hash then
    raise exception 'audit chain conflict: prev_hash does not match the latest entry';
  end if;
  if new.hash <> encode(sha256(convert_to(new.prev_hash || new.ts || new.action || new.tier || new.result, 'UTF8')), 'hex') then
    raise exception 'audit hash mismatch';
  end if;
  new.seq := last_seq + 1;
  return new;
end $$;

drop trigger if exists audit_log_verify on public.audit_log;
create trigger audit_log_verify before insert on public.audit_log
  for each row execute function public.audit_log_verify();

-- ---------------------------------------------------------------- row-level security
alter table public.profiles      enable row level security;
alter table public.bills         enable row level security;
alter table public.transactions  enable row level security;
alter table public.transfers     enable row level security;
alter table public.chat_messages enable row level security;
alter table public.audit_log     enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own bills" on public.bills;
create policy "own bills" on public.bills for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own transactions" on public.transactions;
create policy "own transactions" on public.transactions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Transfers are a ledger: insert and read only.
drop policy if exists "read own transfers" on public.transfers;
create policy "read own transfers" on public.transfers for select using (user_id = auth.uid());
drop policy if exists "add own transfers" on public.transfers;
create policy "add own transfers" on public.transfers for insert with check (user_id = auth.uid());

drop policy if exists "own chat" on public.chat_messages;
create policy "own chat" on public.chat_messages for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Audit log: insert and read only. No update or delete policy exists, so neither is possible.
drop policy if exists "read own audit" on public.audit_log;
create policy "read own audit" on public.audit_log for select using (user_id = auth.uid());
drop policy if exists "add own audit" on public.audit_log;
create policy "add own audit" on public.audit_log for insert with check (user_id = auth.uid());

-- ---------------------------------------------------------------- self-service account deletion
-- Deletes the caller's auth user; all rows above cascade.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
