# finance-llm API for any NVIDIA GPU host (RunPod, Lambda, a cloud VM, …).
#   docker build -t proact-llm server/
#   docker run --gpus all -p 8000:8000 -e API_KEY=$(openssl rand -hex 24) -v llm-models:/models proact-llm
FROM vllm/vllm-openai:v0.8.5

WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py start.sh ./
RUN chmod +x start.sh

ENV MODEL_DIR=/models/finance-llm PORT=8000
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=600s CMD curl -sf http://localhost:8000/health || exit 1
ENTRYPOINT ["/srv/start.sh"]
