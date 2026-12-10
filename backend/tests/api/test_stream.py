import json
from collections.abc import AsyncIterator
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.main import app, database, sessions
from app.llm.ollama import OllamaClient
from app.rag.retriever import ScoredChunk, VectorRetriever
from tests.fakes import FakeLLMClient

QUESTION = {"question": "Можно ли вернуть сломанный телефон?"}


def _events(body: str) -> list[tuple[str, dict[str, object]]]:
    events = []
    for block in body.strip().split("\n\n"):
        fields = dict(line.split(": ", 1) for line in block.split("\n"))
        events.append((fields["event"], json.loads(fields["data"])))
    return events


@pytest.mark.anyio
@pytest.mark.parametrize(
    "score,reply,tokens,reason",
    [
        (0.9, "Можно вернуть [1].", ["Можно ", "вернуть ", "[1]."], None),
        (0.2, "Не будет вызвано [1]", [], "no_context"),
        (0.9, "Ссылка мимо [7]", ["Ссылка ", "мимо ", "[7]"], "bad_citation"),
        (0.9, "Согласно 根据 [1]", ["Согласно ", "Согласно "], "wrong_language"),
    ],
)
async def test_stream_events(
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    score: float,
    reply: str,
    tokens: list[str],
    reason: str | None,
) -> None:
    async def test_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as db:
            yield db

    async def retrieve(_: VectorRetriever, question: str) -> list[ScoredChunk]:
        return [ScoredChunk(uuid4(), "Закон", "18", None, 1, "Выдержка", score)]

    llm = FakeLLMClient(reply)
    monkeypatch.setattr(VectorRetriever, "retrieve", retrieve)
    monkeypatch.setattr(OllamaClient, "stream", lambda _, prompt: llm.stream(prompt))
    app.dependency_overrides[database] = test_db
    app.dependency_overrides[sessions] = lambda: session_factory
    user = {"username": uuid4().hex, "password": uuid4().hex}
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://localhost"
        ) as api:
            assert (await api.post("/api/consultations/stream", json=QUESTION)).status_code == 401
            await api.post("/api/auth/register", json=user)
            response = await api.post("/api/consultations/stream", json=QUESTION)
            assert response.headers["content-type"].startswith("text/event-stream")
            events = _events(response.text)
            assert [data["text"] for name, data in events if name == "token"] == tokens
            name, done = events[-1]
            assert name == "done"
            answer = done["answer"]
            assert isinstance(answer, dict) and answer["refusal_reason"] == reason
            [saved] = (await api.get("/api/consultations")).json()
            assert saved["id"] == done["id"]
    finally:
        app.dependency_overrides.clear()
        async with session_factory() as db:
            await db.execute(
                text("DELETE FROM accounts WHERE username=:n"), {"n": user["username"]}
            )
            await db.commit()


@pytest.mark.anyio
async def test_stream_reports_model_failure_without_saving(
    session_factory: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    async def test_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as db:
            yield db

    async def retrieve(_: VectorRetriever, question: str) -> list[ScoredChunk]:
        return [ScoredChunk(uuid4(), "Закон", "18", None, 1, "Выдержка", 0.9)]

    async def broken(_: OllamaClient, prompt: str) -> AsyncIterator[str]:
        yield "Начало "
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(VectorRetriever, "retrieve", retrieve)
    monkeypatch.setattr(OllamaClient, "stream", broken)
    app.dependency_overrides[database] = test_db
    app.dependency_overrides[sessions] = lambda: session_factory
    user = {"username": uuid4().hex, "password": uuid4().hex}
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://localhost"
        ) as api:
            await api.post("/api/auth/register", json=user)
            events = _events((await api.post("/api/consultations/stream", json=QUESTION)).text)
            assert [name for name, _ in events] == ["token", "error"]
            assert (await api.get("/api/consultations")).json() == []
    finally:
        app.dependency_overrides.clear()
        async with session_factory() as db:
            await db.execute(
                text("DELETE FROM accounts WHERE username=:n"), {"n": user["username"]}
            )
            await db.commit()


@pytest.mark.anyio
async def test_stream_restarts_answer_that_drifted_to_another_language(
    session_factory: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    async def test_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as db:
            yield db

    async def retrieve(_: VectorRetriever, question: str) -> list[ScoredChunk]:
        return [ScoredChunk(uuid4(), "Закон", "25", None, 1, "Выдержка", 0.9)]

    llm = FakeLLMClient("Согласно ст. 25 以下为翻译内容 и дальше", "Обменять можно [1].")
    monkeypatch.setattr(VectorRetriever, "retrieve", retrieve)
    monkeypatch.setattr(OllamaClient, "stream", lambda _, prompt: llm.stream(prompt))
    app.dependency_overrides[database] = test_db
    app.dependency_overrides[sessions] = lambda: session_factory
    user = {"username": uuid4().hex, "password": uuid4().hex}
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://localhost"
        ) as api:
            await api.post("/api/auth/register", json=user)
            events = _events((await api.post("/api/consultations/stream", json=QUESTION)).text)
            names = [name for name, _ in events]
            assert names[: names.index("reset")] == ["token", "token", "token"]
            assert names[-1] == "done"
            done = events[-1][1]
            answer = done["answer"]
            assert isinstance(answer, dict) and answer["text"] == "Обменять можно [1]."
            # Первый поток закрыт на иероглифе, а не дочитан до конца.
            assert llm.closed_streams == 2
            assert "перешла на другой язык" in llm.prompts[1]
    finally:
        app.dependency_overrides.clear()
        async with session_factory() as db:
            await db.execute(
                text("DELETE FROM accounts WHERE username=:n"), {"n": user["username"]}
            )
            await db.commit()
