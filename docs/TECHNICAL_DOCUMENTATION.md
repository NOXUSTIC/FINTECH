# Technical Documentation

## 1. Architecture

```
 Browser (React app, web/)                         Supabase (Postgres + Auth)
 ┌────────────────────────────────────────┐        ┌─────────────────────────────────┐
 │ AuthScreen ── auth.ts ─────────────────┼───────►│ auth.users (email + password)   │
 │                                        │        │                                 │
 │ FinanceContext (state, tiers, audit)   │        │ profiles, bills, transactions,  │
 │   │                                    │        │ transfers, chat_messages,       │
 │   ├─ store.ts ─ SupabaseStore ─────────┼───────►│ audit_log  (row-level security, │
 │   │            └ LocalStore (no Supabase)       │ hash-chain trigger)             │
 │   │                                    │        └─────────────────────────────────┘
 │   ├─ engine.ts  runway, insights,      │
 │   │             purchase verdicts,     │        Vercel function api/chat.js
 │   │             import parsing, intent │        ┌─────────────────────────────────┐
 │   ├─ facts.ts   (port of facts.js)     │  JWT   │ verify session with Supabase    │
 │   └─ remote.ts ─ /api/chat ────────────┼───────►│ build training-format prompt    │──► ProAct model API (server/app.py, FastAPI)
 └────────────────────────────────────────┘        │ rate limit, timeout             │      API key · rate limit · number check
                                                   └─────────────────────────────────┘      └─► vLLM 127.0.0.1:8001: finance-llm
                                                                                                 (Qwen2.5-1.5B fine-tune, GPU)
```

- **Model API.** [server/app.py](../server/app.py) is the only public face of the model, and vLLM is never exposed. For every prompt that carries `<finance_data>`, the API lists any number in the answer that does not appear in the facts (`proact.unverified_numbers`, using the same rule as `eval.py`). The app shows this on each answer. It is deployed with [server/Dockerfile](../server/Dockerfile) on a GPU host, or with [colab/finance_llm_server.ipynb](../colab/finance_llm_server.ipynb) on a Colab GPU for testing.

- **Data.** All user data lives in Supabase tables, keyed by `user_id`, with row-level security. The schema is in [supabase/schema.sql](../supabase/schema.sql). The column names match the TypeScript types in [types/finance.ts](../web/src/types/finance.ts) exactly.
- **Local mode.** Without `VITE_SUPABASE_URL`, the app runs single-user and keeps its data in localStorage (`LocalStore`). That mode is meant for development and offline use.
- **Numbers.** Every figure the UI or the model shows is computed by [engine.ts](../web/src/services/engine.ts) and [facts.ts](../web/src/services/facts.ts). `facts.ts` is a port of [facts.js](../facts.js), the engine the training data was generated with.

## 2. Safe-to-spend

```
safe_to_spend = cash_on_hand − (bills due on or before next payday) − days_to_payday × daily_baseline
safe_per_day  = safe_to_spend / days_to_payday
```

- **Next payday:** the first date after today that falls on `pay_day`. Days are clamped to the month's length, so 31 means 30 Nov or 28 Feb.
- **Bills:** each bill stores `next_due` and a frequency (Weekly, Monthly, Quarterly or Yearly).
  - A weekly bill can fall due several times before payday, and each occurrence counts.
  - Overdue bills count from today.
- **Paying a bill** (T4) moves its `next_due` forward by one period and deducts the amount from cash.
- **Projected balance:** a day-by-day series. It starts at cash, subtracts bills on their due dates and the baseline each day, and adds income on payday. The first day the balance goes below zero is reported as the shortfall date.
- **Which transactions change cash:** only entries the user types in (Manual, Purchase check). Imported history does not, because the user sets their real balance on Home.

## 3. Monthly facts and insights

- **Facts input:** `budgetInputForMonth` builds the `facts.js` input for a calendar month:
  - income
  - `day` (today's date for the current month, otherwise the month's length)
  - non-flagged transactions in that month
  - all bills
  - the savings pot and savings goal from the profile
  - last month's non-flagged transactions (`prev_expenses`)
- **Facts output:** `computeFacts` returns the 50/30/20 split, savings gap, 3-step plan, top flexible category, subscription cost and health score.
- **Facts v4 additions** (appended after the v3 keys, which are unchanged):
  - spending room: `spendable_rest_of_month` (what can still be spent while keeping the 20% target), `safe_daily_spend`, `daily_spend_so_far`, `days_left_in_month`
  - 50/30/20 in money: `needs_target_50pct`, `wants_target_30pct`, `needs_over_by`, `wants_over_by`
  - last month: `has_last_month`, `last_month_variable`, `projected_variable`, `variable_vs_last_month_pct`, `biggest_increase_category`, `biggest_increase_amount` (everyday spending only, bills excluded)
  - savings goal: `has_savings_goal`, `savings_pot`, `savings_goal`, `goal_remaining`, `goal_progress_pct`, `months_to_goal`, `emergency_fund_months_covered`
  - `subscriptions_count`
- **Exact-figure answers:** the deployed model was trained on v3 facts only. Chat questions about spending room, "can I afford <amount>", last month, the savings goal or 50/30/20 are detected by `factTopic` and answered by `factAnswer` in [engine.ts](../web/src/services/engine.ts), labelled "ProAct engine · exact figures". `gen_data.py` now produces training examples for these topics; after a retrain they can go back to the model.
- **Insights:** `computeInsights` adds category totals and needs vs wants. Needs are Housing, Utilities, Groceries, Transport and Health; all other categories are wants.

## 4. Purchase check

| Need level | Verdict |
| :--- | :--- |
| Essential | `Buy`, or `Cheaper option` if it does not fit. Never blocked. |
| Needed soon | `Buy` if price ≤ safe-to-spend, else `Wait until payday`. |
| Want | `Wait until payday` if it does not fit. Otherwise `Wait 24 hours` if it uses more than the style threshold of safe-to-spend (Strict 30%, Balanced 50%, Relaxed 75%) or pushes the month below the 20% savings target. Otherwise `Buy`. |

When the item does not fit, the result lists ways to close the gap: pause unprotected subscriptions, wait for payday, move money back from savings, or look for something second-hand. "I bought it" records the purchase as a transaction.

## 5. Assistant and permission gate

`classifyChat` handles every message before the model sees it:

| Intent | Result |
| :--- | :--- |
| Instruction-like text | Blocked (T4), logged |
| Transfer to someone else | Blocked (T4), logged |
| "move ¥X to savings" / "take ¥X out of savings" | T3 proposal → user taps Approve → daily cap check → balances updated, transfer recorded |
| "pay <bill>" | T4 proposal → 6-digit PIN → bill advanced, cash reduced, transfer recorded |
| Anything else | Question → `/api/chat` |

For questions, the client sends `{ facts, bills, expenses_this_month }`: the same object `gen_data.py` trained on. `api/chat.js` then:

1. Wraps it in the exact training prompt: the instructions from `gen_data.py`, then `<finance_data>…</finance_data>`, then `Question: …`.
2. Sends that as a single user turn to `LLM_URL`, with temperature 0.

If the model server is unreachable, the app answers with a deterministic summary built from the same facts. That answer is labelled "Built-in summary (model offline)".

## 6. Audit log

- **Hashing:** each entry stores `hash = SHA-256(prev_hash ‖ ts ‖ action ‖ tier ‖ result)`. The first entry links to a fixed genesis hash.
- **Client:** appends are serialized. On a chain conflict (another tab or device wrote first), the client reloads the chain and retries once.
- **Database:** the `audit_log_verify` trigger recomputes the hash and checks the link before accepting a row, and it assigns `seq` itself.
- **Read-only:** RLS allows only select and insert on this table.

## 7. Configuration

| Variable | Where | Purpose |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Build-time (Vercel env) | Enables accounts. Without them the app runs in local mode. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Vercel env (server) | `/api/chat` only answers signed-in users. The `VITE_` names also work. |
| `LLM_URL`, `LLM_KEY`, `LLM_MODEL`, `LLM_TIMEOUT_MS` | Vercel env (server) | Your vLLM server for finance-llm. |
