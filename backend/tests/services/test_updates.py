import json
from collections.abc import AsyncIterator
from datetime import date, datetime
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.main import app, database
from app.cli.grant_admin import run as grant_admin
from app.rag.chunking import split_law_into_articles
from app.rag.indexer import DocumentMeta, index_document
from app.rag.publications import PublicationClient, PublishedAct
from app.repositories import consultations as consultations_repo
from app.repositories import documents as repo
from app.schemas.documents import EditionUpload
from app.services.updates import (
    EditionRejected,
    apply_edition,
    check_document,
    document_state,
    prepare_edition,
)
from tests.fakes import FakeEmbedder, FakeLLMClient

FIXTURE = Path(__file__).parents[1] / "rag" / "fixtures" / "zozpp_excerpt.txt"
TITLE = "Закон РФ «О защите прав потребителей»"
LAW_NAME = 'Закона Российской Федерации "О защите прав потребителей"'
HEADER_25 = "Статья 25. Право потребителя на обмен товара надлежащего качества\n"


def _portal(items: list[dict[str, str]]) -> httpx.MockTransport:
    return httpx.MockTransport(
        lambda request: httpx.Response(200, json={"items": items, "pagesTotalCount": 1})
    )


ITEMS = [
    {
        "eoNumber": "0001202607260025",
        "complexName": f'Федеральный закон № 266-ФЗ "О внесении изменения в статью 6 {LAW_NAME}',
        "publishDateShort": "2026-07-26T00:00:00",
    }
]


async def _seed(session_factory: async_sessionmaker[AsyncSession]) -> str:
    source = FIXTURE.read_text(encoding="utf-8")
    await index_document(
        session_factory,
        FakeEmbedder(),
        DocumentMeta(key="zozpp", title=TITLE, edition_date=date(2025, 12, 28)),
        split_law_into_articles(source, TITLE),
        batch_size=16,
    )
    return source


@pytest.mark.anyio
async def test_update_cycle(session_factory: async_sessionmaker[AsyncSession]) -> None:
    source = await _seed(session_factory)
    async with session_factory() as db, httpx.AsyncClient(transport=_portal(ITEMS)) as client:
        portal = PublicationClient(client, "http://portal.test")
        assert await check_document(db, portal, "zozpp") == 1
        assert await check_document(db, portal, "zozpp") == 0
        row = await repo.document(db, "zozpp")
        assert row is not None and row["checked_at"] is not None and row["check_error"] is None
        [amendment] = (await document_state(db, row)).amendments
        assert (amendment.articles, amendment.status, amendment.kind) == (["6"], "new", "law")

        truncated = source[: source.index("Статья 19.")]
        with pytest.raises(EditionRejected):
            await prepare_edition(
                db,
                "zozpp",
                EditionUpload(text=truncated, edition_date=date(2026, 8, 1)),
                FakeLLMClient(""),
            )

        edited = source.replace(HEADER_25, HEADER_25 + "Новый абзац о сроке обмена.\n")
        edited += "\nСтатья 26. Тестовая статья\nТекст новой статьи.\n"
        llm = FakeLLMClient("Добавлен абзац о сроке обмена.")
        state = await prepare_edition(
            db, "zozpp", EditionUpload(text=edited, edition_date=date(2026, 8, 1)), llm
        )
        assert state.pending_edition is not None
        changes = {(c.article, c.kind): c for c in state.pending_edition.changes}
        assert set(changes) == {("25", "changed"), ("26", "added")}
        assert changes[("25", "changed")].summary == "Добавлен абзац о сроке обмена."
        assert "Новый абзац" in (changes[("25", "changed")].new_text or "")
        assert len(llm.prompts) == 1 and "Иванов" not in llm.prompts[0]

        key = await apply_edition(db, session_factory, FakeEmbedder(), state.pending_edition.id, 16)
        assert key == "zozpp"
        row = await repo.document(db, "zozpp")
        assert row is not None
        state = await document_state(db, row)
        assert state.edition_date == date(2026, 8, 1)
        assert state.pending_edition is None
        assert state.amendments[0].status == "applied"
        articles = {r["article"] for r in await repo.chunks(db, row["id"])}
        assert {"18", "25", "26"} <= articles
        with pytest.raises(LookupError):
            await apply_edition(db, session_factory, FakeEmbedder(), uuid4(), 16)


@pytest.mark.anyio
async def test_portal_error_is_recorded(session_factory: async_sessionmaker[AsyncSession]) -> None:
    await _seed(session_factory)
    failing = httpx.MockTransport(lambda request: httpx.Response(502))
    async with session_factory() as db, httpx.AsyncClient(transport=failing) as client:
        with pytest.raises(ConnectionError):
            await check_document(db, PublicationClient(client, "http://portal.test"), "zozpp")
        row = await repo.document(db, "zozpp")
        assert row is not None and row["check_error"]
        with pytest.raises(LookupError):
            await check_document(db, PublicationClient(client, "http://portal.test"), "unknown")


@pytest.mark.anyio
async def test_history_marks_answers_affected_by_later_acts(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(session_factory)
    async with session_factory() as db:
        row = await repo.document(db, "zozpp")
        assert row is not None
        act = PublishedAct(
            "0001202607260025", "Федеральный закон № 266-ФЗ", "law", date(2026, 7, 26), ["6"]
        )
        await repo.save_amendments(db, row["id"], [act])
        owner = (
            await db.execute(
                text("INSERT INTO accounts(username,password_hash) VALUES (:n,'h') RETURNING id"),
                {"n": uuid4().hex},
            )
        ).scalar_one()
        answer = json.dumps({"text": "т [1]", "refusal": False, "sources": []})
        for created, articles in (
            (datetime(2026, 1, 10), ["6", "18"]),
            (datetime(2026, 9, 1), ["6"]),
        ):
            await db.execute(
                text(
                    "INSERT INTO consultations(account_id,question,answer,cited_articles,"
                    "created_at) VALUES (:owner,'Вопрос о возврате товара',"
                    "CAST(:answer AS jsonb),:articles,:created)"
                ),
                {"owner": owner, "answer": answer, "articles": articles, "created": created},
            )
        await db.commit()

        newer, older = await consultations_repo.history(db, owner)
        assert newer.law_changes == []
        assert [(c.article, c.kind, c.published_at) for c in older.law_changes] == [
            ("6", "law", date(2026, 7, 26))
        ]
        [amendment] = await repo.amendments(db, row["id"])
        await repo.set_amendment_status(db, amendment["id"], "dismissed")
        await db.commit()
        assert all(not c.law_changes for c in await consultations_repo.history(db, owner))
        await db.execute(text("DELETE FROM accounts WHERE id=:id"), {"id": owner})
        await db.commit()


@pytest.mark.anyio
async def test_admin_document_routes(
    session_factory: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    await _seed(session_factory)

    async def test_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as db:
            yield db

    async def find_changes(_: PublicationClient, law: object, since: date) -> list[PublishedAct]:
        return [
            PublishedAct(
                "0001202610280001", "Постановление КС", "court", date(2026, 10, 28), ["13"]
            )
        ]

    monkeypatch.setattr(PublicationClient, "find_changes", find_changes)
    app.dependency_overrides[database] = test_db
    user = {"username": uuid4().hex, "password": uuid4().hex}
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://localhost"
        ) as api:
            await api.post("/api/auth/register", json=user)
            assert (await api.get("/api/admin/documents")).status_code == 403
            await grant_admin(session_factory, user["username"], revoke=False)
            [document] = (await api.get("/api/admin/documents")).json()
            assert (document["key"], document["watched"], document["amendments"]) == (
                "zozpp",
                True,
                [],
            )
            checked = (await api.post("/api/admin/documents/zozpp/check")).json()
            [amendment] = checked["amendments"]
            assert amendment["articles"] == ["13"] and amendment["status"] == "new"
            path = f"/api/admin/amendments/{amendment['id']}"
            assert (await api.patch(path, json={"status": "dismissed"})).status_code == 204
            assert (await api.patch(path, json={"status": "applied"})).status_code == 422
            assert (await api.post("/api/admin/documents/nope/check")).status_code == 404
            short = {"text": "Статья 1. Коротко", "edition_date": "2026-08-01"}
            assert (
                await api.post("/api/admin/documents/zozpp/editions", json=short)
            ).status_code == 422
            assert (await api.post(f"/api/admin/editions/{uuid4()}/reject")).status_code == 404
    finally:
        app.dependency_overrides.pop(database)
        async with session_factory() as db:
            await db.execute(
                text("DELETE FROM accounts WHERE username=:n"), {"n": user["username"]}
            )
            await db.commit()
