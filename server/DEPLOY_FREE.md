# Free, always-on hosting for finance-llm

Your PC can be off: the model runs on a free cloud machine and ProAct (Vercel + Supabase, both free tiers) talks to it.

```
Browser ─► Vercel (app + /api/chat) ─► https://<your-host>/v1 ─► FastAPI (server/app.py) ─► llama.cpp ─► finance-llm (8-bit GGUF)
                │
                └► Supabase (accounts, data)
```

It runs on CPU. Free hosts have no GPU, so answers take around 15–60 seconds, depending on the machine. Everything else in the app is instant, because it does not use the model.

| | Oracle Cloud Always Free (recommended) | Hugging Face Spaces (**needs PRO, paid**) |
|---|---|---|
| Machine | 4 ARM cores, 24 GB RAM, always on | 2 vCPU, 16 GB RAM |
| Sleeps? | No | After ~48 h without traffic; the next request wakes it in a few minutes |
| Needs | Credit card for identity check (not charged) | Hugging Face account |
| Speed | Faster | Slower |

---

## Option A: Oracle Cloud Always Free (browser only, no Linux needed)

**On your PC (once):** run `python server/make_oracle_init.py`. It creates `server/oracle-cloud-init.yaml`, which holds the server files and your API key. The API key is also saved in `.env` as `LLM_KEY`. Both files are git-ignored; do not share them.

1. **Sign up** at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). Pick a **home region** near your users; it cannot be changed later. The card is for identity verification only, and Always Free resources are not charged.
2. **Create the VM:** *☰ → Compute → Instances → Create instance*.
   - **Image:** *Change image* → **Canonical Ubuntu 24.04**. Use the plain image, not "Minimal" and not "aarch64 GPU".
   - **Shape:** *Change shape* → **Ampere** → **VM.Standard.A1.Flex**, set to **4 OCPUs, 24 GB memory**. It is labelled "Always Free-eligible".
   - **Networking:** keep the defaults (new VCN, public subnet) and make sure **Assign a public IPv4 address** is on.
   - **SSH keys:** choose **Generate a key pair for me** and *Save private key*. You won't need it, but keep it.
   - **Show advanced options → Management → Initialization script → Paste cloud-init script:** paste the entire content of `server/oracle-cloud-init.yaml`.
   - Click **Create**. If you see **"Out of capacity"**, switch the *Availability domain* (under Placement) or try again later. Free ARM capacity runs out at times.
3. **Open ports 80 and 443** (needed for HTTPS):
   - On the instance page, click the **Subnet** link → **Security Lists** → **Default Security List** → **Add Ingress Rules**.
   - Add one rule with **Source CIDR** `0.0.0.0/0`, **IP Protocol** TCP and **Destination Port Range** `80,443`, then *Add Ingress Rules*.
4. **Wait ~10–15 minutes.** The VM installs Docker, builds the API, downloads your model from `SaadatTRINO/finance-llm-gguf`, and gets a free HTTPS certificate.
5. **Your API address** is built from the instance's **Public IP address** (shown on the instance page): replace the dots with dashes.
   - Example: `129.146.12.34` gives `https://129-146-12-34.sslip.io`.
   - Opening `https://<that-address>/health` should show `{"status":"ok", …}`.

It restarts by itself after reboots.

To check progress, just open `https://<that-address>/health`:
- The page doesn't load yet → still installing.
- It shows `"backend":"down"` → the model is still downloading or starting.
- It shows `"status":"ok"` → ready.

For detailed logs, SSH in with the key you saved: `ssh -i <key> ubuntu@<ip>`, then `sudo tail -f /var/log/proact-setup.log`. Windows 11 has `ssh` built in.

Then set the [Vercel variables](#connect-proact) below. `LLM_URL` is `https://<that-address>/v1`, and `LLM_KEY` is the value in `.env`.

## Option A2: Azure for Students (no card; ~$100 credit per year)

Sign up at **https://azure.microsoft.com/free/students/** with your university email. The same `server/oracle-cloud-init.yaml` works here.

1. **Create the VM:** [portal.azure.com](https://portal.azure.com) → **Create a resource → Virtual machine**.
   - **Subscription:** *Azure for Students*. **Region:** one near your users (some regions are restricted for student accounts; pick another if one is refused).
   - **Image:** **Ubuntu Server 24.04 LTS**, x64 (or Arm64 if you choose an Arm size).
   - **Size:** a burstable size with **at least 4 GB RAM**, e.g. **B2s** (2 vCPU, 4 GB) or the cheaper Arm **B2pls v2** (2 vCPU, 4 GB). Check the monthly estimate the portal shows: the credit has to cover it.
   - **Authentication:** SSH public key, *Generate new key pair*, then download and keep it.
   - **Inbound ports:** allow **SSH (22), HTTP (80), HTTPS (443)**.
   - **Advanced tab → Custom data:** paste the entire content of `server/oracle-cloud-init.yaml`.
   - **Review + create → Create.**
2. Wait about 15 minutes. Your API address comes from the VM's **Public IP address** with the dots replaced by dashes: `https://<ip-with-dashes>.sslip.io` (check `/health`).
3. To save credit, **don't stop the VM from inside Ubuntu**. Use *Stop* in the portal when you don't need it. A stopped (deallocated) VM costs almost nothing, but the AI won't answer while it's stopped.

## Option B: Hugging Face Spaces (requires a PRO subscription)

> **Not free (checked 21 Nov 2026).** Hugging Face now rejects Docker Spaces on `cpu-basic` without PRO ("hosting Gradio and Docker Spaces on free cpu-basic requires a PRO subscription"). With PRO, `python server/deploy_hf.py` does every step below automatically.

Everything happens in the browser. No Linux or SSH needed.

1. **Prepare the upload folder** (once, on Windows): `python server/make_hf_space.py`. This creates `server/hf_space/` containing `Dockerfile`, `README.md`, `app.py`, `start_cpu.sh` and `requirements.txt`, already set up for Spaces (port 7860, Linux line endings).
2. **Upload the converted model** (recommended, once). Free Spaces have no persistent disk, so without this the model is re-converted on every restart. In PowerShell:
   ```powershell
   pip install -U huggingface_hub
   hf auth login                      # paste a WRITE token from huggingface.co/settings/tokens; never share it
   hf upload SaadatTRINO/finance-llm-gguf F:\FINTECH\finance-llm-gguf\finance-llm-q8_0.gguf finance-llm-q8_0.gguf
   ```
   (On older versions, use `huggingface-cli login` and `huggingface-cli upload` instead.) The upload creates the model repo `SaadatTRINO/finance-llm-gguf`.
3. **Create the Space** at [huggingface.co/new-space](https://huggingface.co/new-space). SDK: **Docker → Blank**. Hardware: **CPU basic · free**. Visibility: **Public**. ProAct must be able to reach it, and your `API_KEY` protects the model. The code is the same as in this repo, and your data never lives in the Space.
4. **Settings → Variables and secrets:**
   - **New secret** `API_KEY`: a long random value, e.g. from PowerShell: `-join ((48..57)+(97..122) | Get-Random -Count 40 | % {[char]$_})`. Keep it for `LLM_KEY`.
   - Optional: **New variable** `GGUF_FILE` = `finance-llm-q4_k_m.gguf` for the smaller 4-bit model (0.99 GB). The default is `finance-llm-q8_0.gguf`.
   - `start_cpu.sh` downloads from the public `SaadatTRINO/finance-llm-gguf` by default, so `GGUF_REPO` is only needed for a different repo. Set it to an empty value to convert the private full weights instead, which also needs an `HF_TOKEN` secret.
5. **Files → Add file → Upload files:** drag in **everything inside** `server/hf_space/` and commit. The Space builds (~10 min), then starts. *Logs* shows the progress, and the status turns **Running**.
6. Your API address is `https://saadattrino-<space-name>.hf.space` (shown under *⋮ → Embed this Space → Direct URL*). Opening `…/health` should show `{"status":"ok",…}`.

Why public: a private Space needs a Hugging Face token on every request, and ProAct does not send one.

## Connect ProAct

In **Vercel → Project → Settings → Environment Variables** (Production), set:

| Variable | Value |
|---|---|
| `LLM_URL` | `https://<your-host>/v1` |
| `LLM_KEY` | the API key from above |
| `LLM_MODEL` | `finance-llm` |

Then redeploy. `vercel.json` already gives `/api/chat` the 60-second limit of Vercel's free plan.

Check it from anywhere:
```bash
curl https://<your-host>/health
curl https://<your-host>/v1/answer -H "Authorization: Bearer <API_KEY>" -H "content-type: application/json" \
  -d '{"question":"How am I doing?","context":{"facts":{"income":"¥6,000","savings_rate_pct":20}}}'
```

## Notes

- **API key.** The server refuses to start without `API_KEY`. Requests without the key get 401, and only ProAct's server (Vercel) knows it.
- **Memory.** The 8-bit model needs about 2 GB of RAM (the 4-bit `finance-llm-q4_k_m.gguf` about 1.3 GB). Oracle's 24 GB is plenty, and Spaces' 16 GB is fine.
- **Updates.** After you retrain, upload the new weights to `SaadatTRINO/fintech` and new GGUF files to `SaadatTRINO/finance-llm-gguf`. Then delete the cached model so it is fetched and converted again (`docker volume rm llm-models` on Oracle; restart the Space on Hugging Face).
