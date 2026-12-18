# ProAct Finance

**Know what is safe to spend before you spend it.**

ProAct is a personal-finance app with accounts. It tracks your income, bills and spending, works out how much you can safely spend until payday, checks purchases before you make them, and answers questions through a private fine-tuned model.

**Code does the math, the model writes the words.** Every number comes from a deterministic engine (`facts.js` / `facts.ts` / `engine.ts`). The model only turns those values into sentences.

## Features

- **Accounts.** Email and password sign-up, sign-in and password reset (Supabase Auth). Each user's data is isolated by Postgres row-level security.
- **Onboarding.** Set income, payday, balances, savings goal, daily baseline, bills and a payment PIN.
- **Home.** Safe to spend per day and until payday, a projected balance chart up to payday, shortfall warnings, bills due before payday, and recent spending.
- **Activity.** Add, edit, delete and search transactions. Import Alipay / WeChat Pay CSV exports or pasted bank SMS (English or Chinese). Duplicates are merged and uncertain rows are marked for review.
- **Can I buy this?** A verdict (Buy / Wait 24 hours / Wait until payday / Cheaper option) based on your runway, need level and 20% savings target. It suggests ways to close a gap and records the purchase if you go ahead.
- **Insights.** Spending by category, the 50/30/20 check, bills vs income, subscriptions with price-rise alerts, and a health score, for any month.
- **Assistant.** Answers questions using the fine-tuned **finance-llm**.
  - "move ¥200 to savings": you approve it, within a daily limit.
  - "pay Electricity": you confirm with your PIN.
  - Instructions hidden in messages or imported data are blocked.
  - Chat history is saved.
- **Security.** Permission tiers T0–T4, and an append-only SHA-256 hash-chained audit log that the database itself verifies.
- **Settings.** Edit your profile and budget, manage bills, change PIN or password, export all data as JSON, delete your account.
- **No real money moves.** Savings moves and bill payments are records you control. ProAct never connects to a bank.

## Architecture

```
React app (web/) ──► Supabase (Auth + Postgres with RLS)         profiles, bills, transactions,
       │                                                         transfers, chat_messages, audit_log
       │
       └── questions ──► api/chat.js (Vercel) ──► your vLLM server running finance-llm
                         checks the session, builds the training-format prompt
```

Details are in [docs/TECHNICAL_DOCUMENTATION.md](docs/TECHNICAL_DOCUMENTATION.md): the formulas, purchase rules, permission gate and audit chain. Risks and limits are in [docs/SECURITY_SELF_ASSESSMENT.md](docs/SECURITY_SELF_ASSESSMENT.md).

## Quick start (local mode, no setup)

```bash
cd web
npm install
npm run dev          # http://localhost:3000
```

Without Supabase settings, the app runs in **local mode**: one user, with data saved in the browser. The assistant answers with a built-in summary until a model server is connected (see below).

To use the model locally, put `LLM_URL` / `LLM_KEY` in a root `.env` and run `node dev_api.js` alongside `npm run dev`. The Vite dev server forwards `/api` to it.

## Production setup

### 1. Database and accounts (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste [supabase/schema.sql](supabase/schema.sql), and run it. This creates the tables, row-level security, the audit-chain trigger and `delete_my_account()`.
3. Under **Authentication → URL Configuration**, set the Site URL to your deployed address (needed for confirmation and reset emails).
4. From **Project Settings → API**, copy the project URL and the `anon` public key.

For local development with accounts, create `web/.env.local`:

```bash
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

### 2. The model (finance-llm)

The assistant runs on our own fine-tuned model: Qwen2.5-1.5B-Instruct, LoRA-trained on `facts.js` output.

| What | Link |
|---|---|
| Model, ready to run (GGUF: Q8_0 1.65 GB, Q4_K_M 0.99 GB) | [SaadatTRINO/finance-llm-gguf](https://huggingface.co/SaadatTRINO/finance-llm-gguf) (public) |
| Model weights (merged, fp16) | [SaadatTRINO/fintech](https://huggingface.co/datasets/SaadatTRINO/fintech) (private; needed only for vLLM on a GPU) |
| Training data (`train.jsonl`, `val.jsonl`) | [SaadatTRINO/finance-llm-data](https://huggingface.co/datasets/SaadatTRINO/finance-llm-data) |

The model is served by the **ProAct model API**, [server/app.py](server/app.py): a FastAPI service in front of vLLM. vLLM listens only on `127.0.0.1:8001`, and FastAPI is the only public endpoint. FastAPI adds:

- **Auth:** API-key authentication (`Authorization: Bearer <API_KEY>`).
- **Abuse limits:** per-client rate limiting and request-size limits.
- **Number check:** every number in an answer is checked against the facts it was given, using the same rule as `eval.py`. The result is returned as `proact.unverified_numbers`, and the app labels answers "numbers verified" or "⚠ n unverified numbers".
- **Health check:** `GET /health`, for uptime monitoring.

Endpoints:
- `POST /v1/chat/completions`: OpenAI-compatible, used by `api/chat.js`.
- `POST /v1/answer`: takes `{question, context}`.

Ways to run it:

| Where | How |
|---|---|
| **Free, always on (CPU)** | **[server/DEPLOY_FREE.md](server/DEPLOY_FREE.md)**: Oracle Cloud Always Free ARM VM, or Hugging Face Spaces, using [server/Dockerfile.cpu](server/Dockerfile.cpu). This runs llama.cpp with an 8-bit GGUF of the model, which the container converts automatically on first start. Answers take ~15–60 s. |
| **Colab GPU (testing)** | Open [colab/finance_llm_server.ipynb](colab/finance_llm_server.ipynb) in VS Code, then *Select Kernel → Colab → T4 GPU → Run All*. It installs everything, downloads the model, runs an accuracy check, and prints `LLM_URL` / `LLM_KEY` for a temporary HTTPS tunnel. |
| **Any GPU server (permanent)** | `docker build -t proact-llm server/` then `docker run --gpus all -p 8000:8000 -e API_KEY=<secret> -v llm-models:/models proact-llm`. The model downloads from Hugging Face on first start. Put it behind HTTPS (a reverse proxy or a named Cloudflare tunnel). |

Then set `LLM_URL=https://<host>/v1` and `LLM_KEY=<secret>`. Server tests: `pip install -r server/requirements.txt pytest && API_KEY=x pytest server/`. After editing `server/app.py`, run `python colab/build_notebook.py` to refresh the notebook's embedded copy.

`api/chat.js` sends each question in the exact prompt format the model was trained on. No third-party LLM is used.

### 3. Deploy (Vercel)

Set these in **Vercel → Project → Settings → Environment Variables**:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | From step 1. Used by the browser build and by `/api/chat` to accept only signed-in users. |
| `LLM_URL` | Public address of your vLLM server, e.g. `https://gpu.example.com/v1` |
| `LLM_KEY` | The `--api-key` you gave vLLM |
| `LLM_MODEL` | `finance-llm` (default) |

Then run `vercel --prod`. Build and routes are configured in [vercel.json](vercel.json). Vercel cannot host the model, so the vLLM server needs its own GPU machine. To test the whole stack locally, use `vercel dev` with the same variables in a root `.env`.

## Tests

```bash
cd web
npm test         # engine tests: runway, facts, purchase rules, CSV/SMS parsing, chat intent, audit chain, PIN
npm run lint     # TypeScript
npm run build
```

On Windows, run `npm test` from PowerShell or cmd. Under Git Bash, Vitest can load itself twice because of drive-letter casing, and then it fails with "failed to find the current suite".

## Project structure

```
.
├── api/chat.js                    # Vercel function: auth check, rate limit, prompt in training format → model API
├── server/                        # ProAct model API: FastAPI in front of vLLM (GPU: Dockerfile) or llama.cpp (CPU: Dockerfile.cpu)
├── colab/                         # Colab GPU notebook (generated by build_notebook.py) that runs server/ on a T4
├── dev_api.js                     # Serves api/*.js on :3001 for `npm run dev` (no Vercel CLI needed)
├── supabase/schema.sql            # Tables, row-level security, audit-chain trigger, account deletion
├── web/                           # React 19 + Vite + Tailwind v4 app
│   └── src/
│       ├── App.tsx                # Auth bootstrap → onboarding → main app
│       ├── context/FinanceContext.tsx  # State, permission tiers, audit logging
│       ├── services/
│       │   ├── engine.ts          # Runway, insights, purchase verdicts, import parsing, chat intent, audit hashes, PIN
│       │   ├── facts.ts           # TypeScript port of facts.js
│       │   ├── store.ts           # SupabaseStore / LocalStore
│       │   ├── auth.ts            # Supabase Auth (or local mode)
│       │   ├── remote.ts          # /api/chat and /api/price calls
│       │   └── engine.test.ts     # Vitest suite
│       ├── components/            # auth, onboarding, home, activity, check, insights, agent, settings, security, import
│       └── types/finance.ts       # Domain types (match the database columns)
├── docs/                          # Technical documentation and security self-assessment
├── facts.js, facts_cli.js         # Original JS engine (used by gen_data.py and the classic dashboard)
├── gen_data.py, train.py, eval.py # Training-data generation, LoRA fine-tune, evaluation
├── index.html, serve_local.py     # Classic single-file dashboard + local Python server (with /api/price)
├── pricing.py, products.json      # Optional live price lookup
├── wechat_server.py               # Optional WeChat bridge
└── evidence/                      # Artifacts from the earlier demo build (kept for reference)
```

`web/src/services/facts.ts` is a port of `facts.js`. Keep the two in sync, because the model was trained on `facts.js` output. `web/src/services/facts.parity.test.ts` runs both on 500 random budgets and fails if they differ.

## Train your own model (Linux, NVIDIA GPU)

To skip generation, download the published dataset instead: `huggingface-cli download SaadatTRINO/finance-llm-data --repo-type dataset --local-dir .`

```bash
conda activate fin
node --version || conda install -y -c conda-forge nodejs     # gen_data.py needs node
python gen_data.py 6000                                      # generate 6000 synthetic examples
nohup python train.py > train.log 2>&1 &                     # LoRA fine-tune
tail -f train.log
python eval.py                                               # run after "saved finance-llm-merged"
```

`train.py` uses batch size 2 × gradient accumulation 8.

## Optional components

| Component | Purpose |
|---|---|
| `pricing.py` + `products.json` | Live product price lookup (DuckDuckGo / Brave). Purchase checks use it when the app is served by `serve_local.py`. |
| `wechat_server.py` | Bridges the assistant to a WeChat Official Account |

## Disclaimer

ProAct provides general budgeting and planning information, not licensed financial advice. It does not move real money.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 NOXUSTIC.
