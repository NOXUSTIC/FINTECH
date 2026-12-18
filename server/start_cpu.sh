#!/usr/bin/env bash
# CPU deployment: llama.cpp (private, 127.0.0.1:8001) + FastAPI (public, :$PORT).
# First start gets the model as GGUF:
#   - by default        → download the ready-made GGUF from the public repo SaadatTRINO/finance-llm-gguf (fast)
#                         GGUF_FILE picks the size: finance-llm-q8_0.gguf (default, 1.65 GB, best quality)
#                         or finance-llm-q4_k_m.gguf (0.99 GB, for small machines)
#   - GGUF_REPO=""      → download the full weights SaadatTRINO/fintech and convert them to 8-bit GGUF here
#                         (a few minutes, once). That repo is private: set HF_TOKEN to a token that can read it.
set -euo pipefail
: "${API_KEY:?Set API_KEY}"
MODEL_DIR="${MODEL_DIR:-$HOME/models}"
GGUF_REPO="${GGUF_REPO-SaadatTRINO/finance-llm-gguf}"
GGUF_FILE="${GGUF_FILE:-finance-llm-q8_0.gguf}"
GGUF="$MODEL_DIR/$GGUF_FILE"
mkdir -p "$MODEL_DIR"

if [ ! -s "$GGUF" ]; then
  if [ -n "$GGUF_REPO" ]; then
    echo "Downloading $GGUF_REPO/$GGUF_FILE"
    python - <<PY
from huggingface_hub import hf_hub_download
import shutil
p = hf_hub_download("${GGUF_REPO}", "${GGUF_FILE}", repo_type="${GGUF_REPO_TYPE:-model}")
shutil.copy(p, "${GGUF}")
PY
  else
    [ -f /opt/llama-src/convert_hf_to_gguf.py ] || { echo "GGUF_REPO is empty and this image has no converter (built with WITH_CONVERTER=0)"; exit 1; }
    echo "Downloading SaadatTRINO/fintech (private, needs HF_TOKEN) and converting to GGUF (one time)…"
    python - <<PY
from huggingface_hub import snapshot_download
snapshot_download("SaadatTRINO/fintech", repo_type="dataset", local_dir="${MODEL_DIR}/hf")
PY
    python /opt/llama-src/convert_hf_to_gguf.py "$MODEL_DIR/hf" --outtype q8_0 --outfile "$GGUF.tmp"
    mv "$GGUF.tmp" "$GGUF"
    rm -rf "$MODEL_DIR/hf"
  fi
fi

llama-server -m "$GGUF" --alias finance-llm --host 127.0.0.1 --port 8001 \
  -c "${CTX_SIZE:-4096}" -np "${PARALLEL:-1}" -t "${THREADS:--1}" --no-webui &
LLAMA_PID=$!
trap 'kill $LLAMA_PID 2>/dev/null' EXIT

echo "Waiting for llama.cpp…"
until curl -sf http://127.0.0.1:8001/health >/dev/null; do
  kill -0 "$LLAMA_PID" 2>/dev/null || { echo "llama-server exited"; exit 1; }
  sleep 2
done

cd /srv
exec uvicorn app:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers
