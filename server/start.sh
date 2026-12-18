#!/usr/bin/env bash
# Starts vLLM privately on 127.0.0.1:8001 and the FastAPI service publicly on :8000.
# Downloads the model from Hugging Face on first start (SaadatTRINO/fintech, a dataset repo).
set -euo pipefail
: "${API_KEY:?Set API_KEY}"
MODEL_DIR="${MODEL_DIR:-/models/finance-llm}"
DTYPE="${DTYPE:-half}"            # half works on every GPU (T4 has no bfloat16)
MAX_LEN="${MAX_MODEL_LEN:-4096}"

if [ ! -f "$MODEL_DIR/config.json" ]; then
  echo "Downloading model to $MODEL_DIR"
  python3 -c "from huggingface_hub import snapshot_download as d; d('SaadatTRINO/fintech', repo_type='dataset', local_dir='$MODEL_DIR')"
fi

python3 -m vllm.entrypoints.openai.api_server --model "$MODEL_DIR" --served-model-name finance-llm \
  --host 127.0.0.1 --port 8001 --dtype "$DTYPE" --max-model-len "$MAX_LEN" --gpu-memory-utilization 0.85 &
VLLM_PID=$!
trap 'kill $VLLM_PID 2>/dev/null' EXIT

echo "Waiting for vLLM…"
until curl -sf http://127.0.0.1:8001/health >/dev/null; do
  kill -0 "$VLLM_PID" 2>/dev/null || { echo "vLLM exited"; exit 1; }
  sleep 3
done

cd "$(dirname "$0")"
exec uvicorn app:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers
