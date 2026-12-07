"""Отслеживание изменений документов и смена редакции.

Модель не правит текст закона: она только кратко описывает различия между двумя
редакциями, которые администратор загрузил и видит целиком.
"""

import logging
from collections.abc import Sequence
from datetime import date
from typing import Any
from uuid import UUID

import httpx
from pydantic import ValidationError
from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.llm import LLMClient
from app.rag.chunking import split_law_into_articles
from app.rag.editions import articles_text, diff_articles, sanity_problems
from app.rag.embedder import Embedder
from app.rag.indexer import DocumentMeta, index_document
from app.rag.models import Chunk
from app.rag.publications import WATCHED_LAWS, PublicationClient, PublishedAct
from app.repositories import documents as repo
from app.schemas.documents import Amendment, ArticleChange, DocumentState, Edition, EditionUpload

logger = logging.getLogger(__name__)

MAX_SUMMARIES = 15  # дольше ~15 вызовов модели загрузка редакции заставит ждать слишком долго
_EXCERPT_LIMIT = 4000
PORTAL_ERROR = "Портал официального опубликования недоступен или ответил ошибкой"


class EditionRejected(ValueError):
    """Файл новой редакции не прошёл проверку разумности."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


def _amendment(row: RowMapping) -> Amendment:
    return Amendment.model_validate(
        {**row, "url": f"http://publication.pravo.gov.ru/document/{row['eo_number']}"}
    )


async def document_state(db: AsyncSession, row: RowMapping) -> DocumentState:
    """Собирает состояние документа для админки."""
    pending = await repo.pending_edition(db, row["id"])
    return DocumentState(
        key=row["key"],
        title=row["title"],
        edition_date=row["edition_date"],
        chunks_count=row["chunks_count"],
        watched=row["key"] in WATCHED_LAWS,
        checked_at=row["checked_at"],
        check_error=row["check_error"],
        amendments=[_amendment(a) for a in await repo.amendments(db, row["id"])],
        pending_edition=(
            Edition(
                id=pending["id"],
                edition_date=pending["edition_date"],
                created_at=pending["created_at"],
                status=pending["status"],
                changes=[ArticleChange.model_validate(c) for c in pending["diff"]],
            )
            if pending
            else None
        ),
    )


async def check_document(db: AsyncSession, publications: PublicationClient, key: str) -> int:
    """Ищет на портале акты, изданные после даты действующей редакции.

    Args:
        db: Сессия БД.
        publications: Клиент портала опубликования.
        key: Ключ документа.

    Returns:
        Число новых найденных актов.

    Raises:
        LookupError: Документа нет или поиск изменений для него не настроен.
        ConnectionError: Портал недоступен; ошибка записана в документ.
    """
    row = await repo.document(db, key)
    law = WATCHED_LAWS.get(key)
    if row is None or law is None:
        raise LookupError(key)
    try:
        acts: list[PublishedAct] = await publications.find_changes(law, row["edition_date"])
    except (httpx.HTTPError, ValidationError) as exc:
        await repo.mark_checked(db, row["id"], PORTAL_ERROR)
        await db.commit()
        logger.warning("document_check_failed", extra={"document_key": key})
        raise ConnectionError(PORTAL_ERROR) from exc
    added = await repo.save_amendments(db, row["id"], acts)
    await repo.mark_checked(db, row["id"], None)
    await db.commit()
    logger.info("document_checked", extra={"document_key": key, "found": len(acts), "new": added})
    return added


async def check_all(
    session_factory: async_sessionmaker[AsyncSession], publications: PublicationClient
) -> None:
    """Проверяет все отслеживаемые документы; сбой одного не мешает остальным."""
    async with session_factory() as db:
        keys = [row["key"] for row in await repo.documents(db) if row["key"] in WATCHED_LAWS]
        for key in keys:
            try:
                await check_document(db, publications, key)
            except ConnectionError:
                continue


def _summary_prompt(article: str, old: str, new: str) -> str:
    return (
        f"Сравни две редакции статьи {article} закона и одним-двумя предложениями простым "
        "языком опиши, что изменилось. Называй только различия, которые видны в текстах, "
        "ничего не додумывай.\n"
        f"Прежняя редакция:\n{old[:_EXCERPT_LIMIT]}\nНовая редакция:\n{new[:_EXCERPT_LIMIT]}"
    )


async def describe_changes(
    old: dict[str, str], new: dict[str, str], llm: LLMClient
) -> list[ArticleChange]:
    """Описывает различия редакций; для изменённых статей просит у модели краткое резюме.

    Args:
        old: Статьи действующей редакции.
        new: Статьи новой редакции.
        llm: Языковая модель.

    Returns:
        Изменения в порядке: добавленные, изменённые, удалённые.
    """
    diff = diff_articles(old, new)
    changes = [ArticleChange(article=a, kind="added", new_text=new[a]) for a in diff.added]
    for index, article in enumerate(diff.changed):
        summary = None
        if index < MAX_SUMMARIES:
            try:
                summary = await llm.complete(_summary_prompt(article, old[article], new[article]))
            except httpx.HTTPError:
                logger.warning("edition_summary_failed", extra={"article": article})
        changes.append(
            ArticleChange(
                article=article,
                kind="changed",
                summary=summary,
                old_text=old[article],
                new_text=new[article],
            )
        )
    changes += [ArticleChange(article=a, kind="removed", old_text=old[a]) for a in diff.removed]
    return changes


def _articles(rows: Sequence[RowMapping], title: str) -> dict[str, str]:
    return articles_text(
        [Chunk(document_title=title, article=r["article"], content=r["content"]) for r in rows]
    )


async def prepare_edition(
    db: AsyncSession, key: str, upload: EditionUpload, llm: LLMClient
) -> DocumentState:
    """Разбирает загруженную редакцию, сравнивает с действующей и сохраняет на проверку.

    Raises:
        LookupError: Документ не найден.
        EditionRejected: Файл не прошёл проверку разумности.
    """
    row = await repo.document(db, key)
    if row is None:
        raise LookupError(key)
    old = _articles(await repo.chunks(db, row["id"]), row["title"])
    new = articles_text(split_law_into_articles(upload.text, row["title"]))
    problems = sanity_problems(old, new)
    if problems:
        raise EditionRejected(problems)
    changes = await describe_changes(old, new, llm)
    diff: list[dict[str, Any]] = [change.model_dump() for change in changes]
    await repo.create_edition(db, row["id"], upload.edition_date, upload.text, diff)
    await db.commit()
    logger.info("edition_prepared", extra={"document_key": key, "changes": len(changes)})
    return await document_state(db, row)


async def apply_edition(
    db: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
    embedder: Embedder,
    edition_id: UUID,
    batch_size: int,
) -> str:
    """Переиндексирует документ по ожидающей редакции.

    Если индексация упала, редакция остаётся ожидающей, а поиск — на прежней редакции.

    Returns:
        Ключ документа.

    Raises:
        LookupError: Редакция не найдена или решение по ней уже принято.
        EmbeddingError: Не удалось получить эмбеддинги.
    """
    row = await repo.edition(db, edition_id)
    if row is None:
        raise LookupError(edition_id)
    edition_date: date = row["edition_date"]
    chunks = split_law_into_articles(row["content"], row["title"])
    await index_document(
        session_factory,
        embedder,
        DocumentMeta(key=row["key"], title=row["title"], edition_date=edition_date),
        chunks,
        batch_size,
    )
    await repo.decide_edition(db, edition_id, "applied")
    await repo.mark_amendments_applied(db, row["document_id"], edition_date)
    await db.commit()
    logger.info("edition_applied", extra={"document_key": row["key"], "chunks": len(chunks)})
    key: str = row["key"]
    return key
