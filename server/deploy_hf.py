"""Deploys the finance-llm API to a free Hugging Face Space, end to end.

Needs a Hugging Face login with a WRITE token (`hf auth login`). Then:
    python server/deploy_hf.py [--space finance-llm-api] [--gguf finance-llm-gguf/finance-llm-q8_0.gguf]

Steps: upload the 8-bit GGUF to <user>/finance-llm-gguf → create a public Docker Space (free CPU) →
set the API_KEY secret and GGUF_REPO variable → upload server/hf_space/ → wait until it runs →
test /health and one authenticated question → write LLM_URL / LLM_KEY / LLM_MODEL to the repo's
.env (git-ignored). The API key is never printed.
"""
import argparse
import json
import pathlib
import re
import secrets
import subprocess
import sys
import time
import urllib.request

from huggingface_hub import HfApi

ROOT = pathlib.Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser()
ap.add_argument("--space", default="finance-llm-api")
ap.add_argument("--gguf", default=str(ROOT / "finance-llm-gguf" / "finance-llm-q8_0.gguf"))
ap.add_argument("--wait", type=int, default=2400, help="seconds to wait for the Space to start")
args = ap.parse_args()

api = HfApi()
me = api.whoami()
user = me["name"]
role = (me.get("auth") or {}).get("accessToken", {}).get("role")
if role and role not in ("write", "fineGrained"):
    sys.exit(f"Your token is '{role}'. Create a WRITE token and run `hf auth login` again.")
print(f"Signed in as {user}")

# 1. GGUF model repo
gguf_repo = f"{user}/finance-llm-gguf"
gguf = pathlib.Path(args.gguf)
api.create_repo(gguf_repo, repo_type="model", exist_ok=True)
remote = {f.rfilename: f.size for f in api.model_info(gguf_repo, files_metadata=True).siblings}
if remote.get(gguf.name) == gguf.stat().st_size:
    print(f"GGUF already on {gguf_repo}")
else:
    print(f"Uploading {gguf.name} ({gguf.stat().st_size / 1e9:.2f} GB) to {gguf_repo}…")
    api.upload_file(path_or_fileobj=str(gguf), path_in_repo=gguf.name, repo_id=gguf_repo, repo_type="model",
                    commit_message="8-bit GGUF of SaadatTRINO/fintech (llama.cpp b12138)")
    if "README.md" not in remote:  # never overwrite the full model card on the Hub
      api.upload_file(path_or_fileobj=(
        "---\nbase_model: Qwen/Qwen2.5-1.5B-Instruct\nlibrary_name: gguf\ntags: [gguf, finance, llama.cpp]\n---\n\n"
        "# finance-llm (GGUF, 8-bit)\n\n8-bit llama.cpp conversion of a Qwen2.5-1.5B-Instruct fine-tune trained on "
        "[SaadatTRINO/finance-llm-data](https://huggingface.co/datasets/SaadatTRINO/finance-llm-data): "
        "it copies pre-computed budget figures into plain-language answers.\n"
    ).encode(), path_in_repo="README.md", repo_id=gguf_repo, repo_type="model")

# 2. Space files
subprocess.run([sys.executable, str(ROOT / "server" / "make_hf_space.py")], check=True)
space = f"{user}/{args.space}"
api.create_repo(space, repo_type="space", space_sdk="docker", private=False, exist_ok=True)

env_path = ROOT / ".env"
env_text = env_path.read_text(encoding="utf-8") if env_path.exists() else ""
m = re.search(r'^LLM_KEY="?([^"\n]+)"?', env_text, re.M)
key = m.group(1) if m and "hf.space" in env_text else secrets.token_urlsafe(32)
api.add_space_secret(space, "API_KEY", key)
api.add_space_variable(space, "GGUF_REPO", gguf_repo)
print(f"Uploading server files to Space {space}…")
api.upload_folder(folder_path=str(ROOT / "server" / "hf_space"), repo_id=space, repo_type="space",
                  commit_message="Deploy ProAct finance-llm API")

host = api.space_info(space).host or f"https://{space.replace('/', '-').replace('_', '-').lower()}.hf.space"
url = host.rstrip("/")

# 3. Save connection settings for ProAct (repo .env is git-ignored)
lines = [l for l in env_text.splitlines() if not re.match(r"^(LLM_URL|LLM_KEY|LLM_MODEL)=", l)]
lines += [f'LLM_URL="{url}/v1"', f'LLM_KEY="{key}"', 'LLM_MODEL="finance-llm"']
env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"Wrote LLM_URL / LLM_KEY / LLM_MODEL to {env_path}")

# 4. Wait for the Space to run
print("Waiting for the Space to build and start (first time ~10-20 min)…")
t0, last = time.time(), None
while time.time() - t0 < args.wait:
    stage = api.get_space_runtime(space).stage
    if stage != last:
        print(f"  [{int(time.time() - t0)}s] {stage}", flush=True)
        last = stage
    if stage == "RUNNING":
        try:
            with urllib.request.urlopen(url + "/health", timeout=20) as r:
                h = json.loads(r.read())
            if h.get("backend") == "ok":
                break
        except Exception:
            pass
    if stage in ("BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR"):
        sys.exit(f"Space failed: {stage}. See https://huggingface.co/spaces/{space}?logs=container")
    time.sleep(15)
else:
    sys.exit(f"Timed out waiting. Check https://huggingface.co/spaces/{space}")
print("Health:", h)

# 5. One real question through the API
ctx = {"facts": {"income": "¥6,000", "spent_so_far": "¥1,850", "bills_per_month": "¥2,100", "left_to_save": "¥2,050",
                 "savings_rate_pct": 34, "meets_20pct_goal": True, "health_score": 92, "has_bills": True,
                 "bills_pct_of_income": 35, "bills_within_35pct_guide": True, "top_flexible_category": "Dining",
                 "top_flexible_amount": "¥640", "top_flexible_cut_20pct": "¥128"}, "bills": [], "expenses_this_month": []}
req = urllib.request.Request(url + "/v1/answer", method="POST",
                             data=json.dumps({"question": "How am I doing this month?", "context": ctx}).encode(),
                             headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
t = time.time()
with urllib.request.urlopen(req, timeout=300) as r:
    out = json.loads(r.read())
print(f"\nTest answer ({time.time() - t:.0f}s, unverified numbers: {out['unverified_numbers']}):\n{out['text']}")
print(f"\nDone. Space: https://huggingface.co/spaces/{space}\nAPI: {url}/v1  (key saved in .env)")
