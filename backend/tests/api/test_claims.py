from collections.abc import AsyncIterator
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.main import DOCX_TYPE, app, database
from app.llm.ollama import OllamaClient
from app.rag.retriever import ScoredChunk, VectorRetriever
from tests.fakes import FakeLLMClient

FORM = {
    "full_name": "Петров Пётр",
    "contact": "petrov@example.com",
    "seller_name": "ООО «Ромашка»",
    "seller_address": "г. Москва, ул. Продавцов, д. 5",
    "product": "Чайник",
    "purchase_date": "2026-11-01",
    "problem": "Чайник протекает с первого дня использования, вода на столе.",
    "demand": "replace",
}


@pytest.mark.anyio
async def test_claim_draft_and_docx(
    session_factory: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    async def test_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as db:
            yield db

    async def retrieve(_: VectorRetriever, question: str) -> list[ScoredChunk]:
        return [ScoredChunk(uuid4(), "Закон", "18", None, 1, "Выдержка", 0.9)]

    llm = FakeLLMClient("Чайник с недостатком подлежит замене [1].")
    monkeypatch.setattr(VectorRetriever, "retrieve", retrieve)
    monkeypatch.setattr(OllamaClient, "complete", llm.complete)
    app.dependency_overrides[database] = test_db
    user = {"username": uuid4().hex, "password": uuid4().hex}
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://localhost"
        ) as api:
            assert (await api.post("/api/claims/draft", json=FORM)).status_code == 401
            assert (await api.post("/api/auth/register", json=user)).status_code == 201
            invalid = await api.post("/api/claims/draft", json={**FORM, "problem": "мало"})
            assert invalid.status_code == 422
            draft = await api.post("/api/claims/draft", json=FORM)
            assert draft.status_code == 200
            body = draft.json()
            assert body["justification_generated"] is True
            assert "Петров Пётр" in body["text"] and "Петров" not in llm.prompts[0]

            docx = await api.post("/api/claims/docx", json={"text": body["text"]})
            assert docx.status_code == 200
            assert docx.headers["content-type"] == DOCX_TYPE
            assert docx.headers["content-disposition"].startswith(
                'attachment; filename="pretenziya_'
            )
            assert docx.content[:2] == b"PK"
            assert (await api.post("/api/claims/docx", json={"text": "  "})).status_code == 422
    finally:
        app.dependency_overrides.pop(database)
        async with session_factory() as db:
            await db.execute(
                text("DELETE FROM accounts WHERE username=:name"), {"name": user["username"]}
            )
            await db.commit()
