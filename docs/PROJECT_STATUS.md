# Project status: 21 Nov 2026

Where ProAct Finance stands, and what is left to do.

## Done

**Product** (`web/`)
- The demo ("Alex", a fixed date, mock data) became a real multi-user app: sign-up and login, onboarding, Home (runway until payday), Activity (add, edit and delete transactions; Alipay / WeChat CSV and SMS import), Can I buy this?, Insights, Assistant, Settings and Security (audit log).
- Accounts and data run on **Supabase**. [supabase/schema.sql](../supabase/schema.sql) sets up row-level security, an append-only audit log verified by the database, and account deletion.
- Without Supabase settings, the app runs in local mode, with data kept in the browser.
- Money actions are tracked records only:
  - Savings moves need approval and respect a daily limit.
  - Bill payments need a 6-digit PIN.
  - Transfers to other people are always blocked.

**Your model** (finance-llm)
- DeepSeek is removed. The app uses only your model ([GGUF, public](https://huggingface.co/SaadatTRINO/finance-llm-gguf), [full weights, private](https://huggingface.co/datasets/SaadatTRINO/fintech), [data](https://huggingface.co/datasets/SaadatTRINO/finance-llm-data)), in its exact training prompt format.
- **Model API** ([server/app.py](../server/app.py), FastAPI): API key, rate limiting, and a check that every number in an answer comes from the user's data. The app shows "numbers verified" or a warning.
- **Hosting options:**
  - **Free, always on:** [server/DEPLOY_FREE.md](../server/DEPLOY_FREE.md). Oracle Cloud Always Free (or Hugging Face Spaces) + llama.cpp, using [server/Dockerfile.cpu](../server/Dockerfile.cpu).
  - **GPU server:** [server/Dockerfile](../server/Dockerfile) with vLLM.
  - **Colab GPU, for testing:** [colab/finance_llm_server.ipynb](../colab/finance_llm_server.ipynb).

**Verified**
- 21 app tests and 10 server tests pass. The typecheck and production build are clean.
- The database schema passed 19 checks on a real Postgres engine (PGlite).
- Your model, converted to 8-bit and run with llama.cpp behind FastAPI, gave answers identical to the reference answers in your validation data, with every number verified. On the developer laptop that took ~80 s per answer; a free server should be faster.

**Not tested:** building the Docker images (Docker was not running), and a live Supabase / Vercel / Oracle deployment.

## Next steps

1. **Commit and push** the code (it is not committed yet).
2. **Supabase:** create a free project, then run `supabase/schema.sql` in the SQL Editor. Copy the Project URL and the anon key.
3. **Vercel:** import the GitHub repo and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Deploy, then set Supabase → Authentication → Site URL to the Vercel link.
4. **Oracle:** follow [server/DEPLOY_FREE.md](../server/DEPLOY_FREE.md), Option A. Then in Vercel set `LLM_URL=https://<your-host>/v1`, `LLM_KEY` and `LLM_MODEL=finance-llm`, and redeploy.

After step 3, everything works except AI answers, which show "model offline". After step 4, AI works even when your PC is off.

## Running locally

```bash
cd web && npm install && npm run dev      # app at http://localhost:3000
node dev_api.js                           # (repo root) serves /api for the dev server; reads LLM_URL / LLM_KEY from .env
```

On Windows, run `npm test` from PowerShell. Under Git Bash, Vitest fails to start because of drive-letter casing.
