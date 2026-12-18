"""Tests for the FastAPI service with the vLLM backend mocked.  Run: API_KEY=x pytest server/"""
import json
import os

os.environ.setdefault("API_KEY", "test-key")

import httpx
import pytest
from fastapi.testclient import TestClient

import app as server

FACTS = {"income": "¥6,000", "left_to_save": "¥1,200", "savings_rate_pct": 20, "health_score": 88}
CTX = {"facts": FACTS, "bills": [], "expenses_this_month": []}
seen = {}


def backend(answer: str, status: int = 200):
    def handler(request: httpx.Request):
        if request.url.path.endswith("/health"):
            return httpx.Response(200)
        seen["body"] = json.loads(request.content)
        return httpx.Response(status, json={"choices": [{"message": {"content": answer}}]})

    server._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture
def api():
    server._hits.clear()
    with TestClient(server.app) as c:
        yield c


H = {"Authorization": "Bearer test-key"}


def test_rejects_missing_or_wrong_key(api):
    backend("hi")
    body = {"messages": [{"role": "user", "content": "hi"}]}
    assert api.post("/v1/chat/completions", json=body).status_code == 401
    assert api.post("/v1/chat/completions", json=body, headers={"Authorization": "Bearer nope"}).status_code == 401


def test_chat_completions_passthrough_and_number_check(api):
    backend("You have ¥1,200 left to save, 20% of ¥6,000. Score 88. Also 777.")
    prompt = server.build_prompt("how am i doing", CTX)
    r = api.post("/v1/chat/completions", json={"model": "x", "messages": [{"role": "user", "content": prompt}]}, headers=H)
    assert r.status_code == 200
    j = r.json()
    assert j["choices"][0]["message"]["content"].startswith("You have")
    assert j["proact"]["unverified_numbers"] == ["777"]
    assert seen["body"]["model"] == "finance-llm"  # client cannot pick another model
    assert seen["body"]["temperature"] == 0


def test_numbers_from_bills_and_expenses_count_as_verified(api):
    ctx = {"facts": FACTS, "bills": [{"name": "Parking", "amount": 800, "frequency": "Weekly", "due_day": 8, "category": "Transport"}],
           "expenses_this_month": [{"date": "2026-11-02", "name": "Cafe", "category": "Dining", "amount": 45.5}]}
    backend("Parking is ₹800 weekly, due on day 8. Cafe cost 45.5. Rent is 9,999.")
    r = api.post("/v1/answer", json={"question": "bills?", "context": ctx}, headers=H)
    assert r.json()["unverified_numbers"] == ["9,999"]


def test_no_number_check_without_finance_data(api):
    backend("Hello 42")
    r = api.post("/v1/chat/completions", json={"messages": [{"role": "user", "content": "hi"}]}, headers=H)
    assert r.json()["proact"]["unverified_numbers"] is None


def test_answer_builds_training_prompt(api):
    backend("You are saving 20% (¥1,200).")
    r = api.post("/v1/answer", json={"question": "am i saving enough", "context": CTX}, headers=H)
    assert r.status_code == 200
    assert r.json()["unverified_numbers"] == []
    p = seen["body"]["messages"][0]["content"]
    assert p.startswith(server.INSTR) and p.endswith("Question: am i saving enough")
    assert '"income":"¥6,000"' in p  # compact JSON, unicode kept (as gen_data.py)


def test_answer_requires_facts(api):
    backend("x")
    assert api.post("/v1/answer", json={"question": "q", "context": {}}, headers=H).status_code == 422


def test_validation_limits(api):
    backend("x")
    too_many = {"messages": [{"role": "user", "content": "a"}] * 13}
    assert api.post("/v1/chat/completions", json=too_many, headers=H).status_code == 422
    bad_role = {"messages": [{"role": "tool", "content": "a"}]}
    assert api.post("/v1/chat/completions", json=bad_role, headers=H).status_code == 422
    assert api.post("/v1/chat/completions", json={"messages": [{"role": "user", "content": "a"}], "max_tokens": 5000}, headers=H).status_code == 422


def test_rate_limit(api, monkeypatch):
    backend("x")
    monkeypatch.setattr(server, "RATE_PER_MIN", 3)
    body = {"messages": [{"role": "user", "content": "a"}]}
    codes = [api.post("/v1/chat/completions", json=body, headers=H).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_backend_down(api):
    def boom(request):
        raise httpx.ConnectError("down")

    server._client = httpx.AsyncClient(transport=httpx.MockTransport(boom))
    r = api.post("/v1/chat/completions", json={"messages": [{"role": "user", "content": "a"}]}, headers=H)
    assert r.status_code == 503
    assert api.get("/health").json() == {"status": "degraded", "model": "finance-llm", "backend": "down"}


def test_prompt_matches_training_data_format():
    """The server's prompt must be byte-identical to gen_data.py's (instruction + compact JSON + Question)."""
    import ast, pathlib

    src = pathlib.Path(__file__).resolve().parents[1].joinpath("gen_data.py").read_text(encoding="utf-8")
    tree = ast.parse(src)
    instr = next(ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "INSTR")
    assert instr == server.INSTR
