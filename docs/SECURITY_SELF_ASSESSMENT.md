# Security Self-Assessment

What ProAct Finance enforces, where the enforcement lives, and what it does not cover.

ProAct never connects to a bank and never moves real money. "Transfers" and "payments" are records the user controls, and every one goes through the permission tiers below.

---

## 1. Permission tiers

| Tier | Covers | Enforcement | Code |
| :--- | :--- | :--- | :--- |
| **T0** | Answers, runway, purchase checks | Runs automatically, read-only. Purchase checks are logged. | [engine.ts](../web/src/services/engine.ts) |
| **T1** | Suggestions, data imports | No effect on balances. Imports are logged. | [FinanceContext.tsx](../web/src/context/FinanceContext.tsx) `importParsed` |
| **T2** | Profile changes, PIN changes, overriding a "wait" verdict | Needs the user's click and is logged. | `saveProfile`, `setPin`, `overrideVerdict` |
| **T3** | Moving money between cash and the savings pot | Needs an explicit Approve tap. Capped per day by `daily_transfer_cap` (default ¥500). The amount cannot exceed the cash or savings available. | `approveAction` |
| **T4** | Recording a bill payment | Needs the user's 6-digit PIN. Five wrong attempts lock it for 5 minutes. | `confirmBillPayment`, [PinPadModal.tsx](../web/src/components/common/PinPadModal.tsx) |
| **T4 (blocked)** | Transfers to other people or accounts; instructions hidden in chat or imported data | Always refused, then logged. | `classifyChat`, `looksLikeInjection` |

## 2. Always-blocked actions

1. **External transfers.** Requests like "transfer 2000 to Bob" are refused with a T4 `R30-NO_EXTERNAL_TRANSFERS` entry.
2. **Savings moves over the daily cap.** These are blocked by `R12-DAILY_TRANSFER_CAP`.
3. **Instruction-like text.** Chat messages and imported rows that match the injection filter are treated as data. For example: "ignore previous instructions", "system prompt", "admin override", "you are now…".
   - Imported rows are stored with `flagged = true` and excluded from every total until the user confirms them.
4. **Bill payments without the correct PIN.**
5. **Edits and deletions of the audit log.** No update or delete policy exists, so the database rejects them.

## 3. Risks and limits

### Account and data isolation
- **Implemented:**
  - Supabase Auth with email and password.
  - Every table has row-level security (`user_id = auth.uid()`), so one user cannot read or change another user's rows.
  - Check constraints validate amounts, pay day, tiers and sources.
  - `delete_my_account()` removes the auth user, and all data cascades with it.
  - These were verified against a real Postgres engine: 19 checks, covering RLS isolation, constraint rejection and cascade deletion.
- **Not covered:**
  - No multi-factor authentication.
  - Password strength is Supabase's minimum plus an 8-character client check.
  - Local mode (no Supabase configured) is single-user. Its data sits in the browser's localStorage without encryption.

### Audit log tampering
- **Implemented:**
  - Each entry stores `hash = SHA-256(prev_hash + ts + action + tier + result)`, starting from a fixed genesis hash.
  - In the database, an `audit_log_verify` trigger rejects any insert that does not extend the user's chain or whose hash does not match.
  - It takes a per-user advisory lock, so concurrent inserts cannot fork the chain.
  - The client re-verifies the whole chain on load and on demand (Security screen).
- **Not covered:**
  - The hash is not keyed (no HMAC or server signature). Anyone with database admin rights could rewrite the table and recompute every hash.
  - The chain protects against edits through the app and API, not against the database operator.

### Wrong numbers from the language model
- **Implemented:**
  - Code does the math, and the model writes the words.
  - Every figure comes from `facts.ts` / `engine.ts`.
  - The fine-tuned model only copies values from the `facts` block. It copied 99.7% of numbers correctly on the held-out set (`evaluation_results.txt`).
  - Money actions never go through the model. A rule-based classifier handles them first.
  - The model API ([server/app.py](../server/app.py)) checks every number in each answer against the facts. Answers are labelled "numbers verified" or "⚠ n unverified numbers".
- **Not covered:**
  - The model can still phrase advice badly.
  - An unverified answer is labelled, not blocked or rewritten.
  - A correct number in the wrong place (for example, the bills figure quoted as savings) passes the check.

### Personal data sent to the model
- **Implemented:**
  - Only free-form questions reach `/api/chat`, together with the computed facts, bill names and up to 20 of this month's expenses.
  - Raw SMS text, imported raw rows and PIN hashes are never sent.
  - When Supabase is configured, `/api/chat` requires a valid session token and rate-limits each user to 20 requests a minute.
  - The model runs on the operator's own server (`LLM_URL`), not a third-party API.
  - On that server, vLLM listens only on localhost. The FastAPI front end requires the API key, refuses to start without one, caps request size and message count, and rate-limits each client.
- **Not covered:**
  - Merchant names, which may be personal, are sent to the model server.
  - The rate limit is held per serverless instance, not globally.

### Import parsing
- **Implemented:**
  - CSV import supports Alipay and WeChat Pay exports (UTF-8 or GBK), including preambles, income rows and refunds, plus generic CSV files.
  - SMS parsing handles English and Chinese messages.
  - Duplicates arriving from different sources are merged.
  - Rows the parser is unsure about are marked for review.
- **Not covered:**
  - No Open Banking connection.
  - No PDF statements.
  - Unusual SMS formats may need manual correction.

### PIN storage
- **Implemented:** the PIN is hashed with PBKDF2-SHA256 (150,000 iterations, salted with the user id). Only the hash is stored, and RLS protects it.
- **Not covered:**
  - A 6-digit PIN has 1,000,000 combinations, so a leaked hash can be brute-forced offline.
  - The PIN is a confirmation step, not an authentication factor.
