"""Assembles server/hf_space/: the exact files to upload to a Hugging Face Space (Docker, free CPU).
    python server/make_hf_space.py
Then upload everything inside server/hf_space/ to the Space and add the secret API_KEY.
"""
import pathlib
import shutil

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "hf_space"
OUT.mkdir(exist_ok=True)

for name in ("app.py", "start_cpu.sh", "requirements.txt"):
    shutil.copy(HERE / name, OUT / name)
    # Spaces run Linux: force LF line endings (a CRLF start_cpu.sh would fail to run).
    p = OUT / name
    p.write_bytes(p.read_bytes().replace(b"\r\n", b"\n"))

# Spaces expect the file to be called "Dockerfile" and the app on port 7860.
docker = (HERE / "Dockerfile.cpu").read_text(encoding="utf-8")
docker = docker.replace("PORT=8000", "PORT=7860").replace("EXPOSE 8000", "EXPOSE 7860")
(OUT / "Dockerfile").write_bytes(docker.replace("\r\n", "\n").encode("utf-8"))

(OUT / "README.md").write_text(
    "---\n"
    "title: finance-llm API\n"
    "emoji: 💹\n"
    "colorFrom: green\n"
    "colorTo: blue\n"
    "sdk: docker\n"
    "app_port: 7860\n"
    "pinned: false\n"
    "---\n\n"
    "ProAct's finance-llm API (FastAPI + llama.cpp). Requires the secret `API_KEY`.\n"
    "Health check: `/health`. Chat: `POST /v1/chat/completions` with `Authorization: Bearer <API_KEY>`.\n",
    encoding="utf-8",
    newline="\n",
)
print("wrote", OUT, sorted(p.name for p in OUT.iterdir()))
