"""Параметризованные запросы к документам, найденным изменениям и новым редакциям."""

import json
from collections.abc import Sequence
from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import RowMapping, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.rag.publications import PublishedAct


async def documents(db: AsyncSession) -> list[RowMapping]:
    """Все документы базы знаний."""
    rows = await db.execute(
        text(
            "SELECT id,key,title,edition_date,chunks_count,checked_at,check_error "
            "FROM documents ORDER BY title"
        )
    )
    return list(rows.mappings())


async def document(db: AsyncSession, key: str) -> RowMapping | None:
    """Документ по ключу."""
    rows = await db.execute(
        text(
            "SELECT id,key,title,edition_date,chunks_count,checked_at,check_error "
            "FROM documents WHERE key=:key"
        ),
        {"key": key},
    )
    return rows.mappings().first()


async def chunks(db: AsyncSession, document_id: UUID) -> list[RowMapping]:
    """Фрагменты действующей редакции; части статьи идут по порядку."""
    rows = await db.execute(
        text("SELECT article,content FROM chunks WHERE document_id=:id ORDER BY part"),
        {"id": document_id},
    )
    return list(rows.mappings())


async def amendments(db: AsyncSession, document_id: UUID) -> list[RowMapping]:
    """Найденные изменяющие акты, новые сверху."""
    rows = await db.execute(
        text(
            "SELECT id,eo_number,title,kind,published_at,articles,status "
            "FROM document_amendments WHERE document_id=:id ORDER BY published_at DESC"
        ),
        {"id": document_id},
    )
    return list(rows.mappings())


async def save_amendments(db: AsyncSession, document_id: UUID, acts: Sequence[PublishedAct]) -> int:
    """Сохраняет новые акты; уже известные пропускаются.

    Returns:
        Сколько актов добавлено.
    """
    added = 0
    for act in acts:
        result = await db.execute(
            text(
                "INSERT INTO document_amendments"
                "(document_id,eo_number,title,kind,published_at,articles) "
                "VALUES (:document,:eo,:title,:kind,:published,:articles) "
                "ON CONFLICT (document_id,eo_number) DO NOTHING RETURNING id"
            ),
            {
                "document": document_id,
                "eo": act.eo_number,
                "title": act.title,
                "kind": act.kind,
                "published": act.published_at,
                "articles": act.articles,
            },
        )
        added += result.scalar_one_or_none() is not None
    return added


async def mark_checked(db: AsyncSession, document_id: UUID, error: str | None) -> None:
    """Записывает время и результат последней проверки."""
    await db.execute(
        text("UPDATE documents SET checked_at=now(),check_error=:error WHERE id=:id"),
        {"id": document_id, "error": error},
    )


async def set_amendment_status(db: AsyncSession, amendment_id: UUID, status: str) -> bool:
    """Меняет статус найденного акта.

    Returns:
        False, если акт не найден.
    """
    result = await db.execute(
        text("UPDATE document_amendments SET status=:status WHERE id=:id RETURNING id"),
        {"id": amendment_id, "status": status},
    )
    return result.scalar_one_or_none() is not None


async def mark_amendments_applied(db: AsyncSession, document_id: UUID, until: date) -> None:
    """Отмечает акты, опубликованные не позже даты новой редакции, как учтённые."""
    await db.execute(
        text(
            "UPDATE document_amendments SET status='applied' "
            "WHERE document_id=:id AND status='new' AND published_at<=:until"
        ),
        {"id": document_id, "until": until},
    )


async def pending_edition(db: AsyncSession, document_id: UUID) -> RowMapping | None:
    """Редакция, ожидающая решения администратора."""
    rows = await db.execute(
        text(
            "SELECT id,document_id,edition_date,created_at,status,diff FROM document_editions "
            "WHERE document_id=:id AND status='pending' ORDER BY created_at DESC LIMIT 1"
        ),
        {"id": document_id},
    )
    return rows.mappings().first()


async def create_edition(
    db: AsyncSession,
    document_id: UUID,
    edition_date: date,
    content: str,
    diff: list[dict[str, Any]],
) -> UUID:
    """Сохраняет загруженную редакцию; прежняя ожидающая редакция отклоняется."""
    await db.execute(
        text(
            "UPDATE document_editions SET status='rejected',decided_at=now() "
            "WHERE document_id=:id AND status='pending'"
        ),
        {"id": document_id},
    )
    result = await db.execute(
        text(
            "INSERT INTO document_editions(document_id,edition_date,content,diff) "
            "VALUES (:id,:date,:content,CAST(:diff AS jsonb)) RETURNING id"
        ),
        {"id": document_id, "date": edition_date, "content": content, "diff": json.dumps(diff)},
    )
    edition_id: UUID = result.scalar_one()
    return edition_id


async def edition(db: AsyncSession, edition_id: UUID) -> RowMapping | None:
    """Ожидающая редакция вместе с реквизитами документа."""
    rows = await db.execute(
        text(
            "SELECT e.id,e.document_id,e.edition_date,e.content,d.key,d.title "
            "FROM document_editions e JOIN documents d ON d.id=e.document_id "
            "WHERE e.id=:id AND e.status='pending'"
        ),
        {"id": edition_id},
    )
    return rows.mappings().first()


async def decide_edition(db: AsyncSession, edition_id: UUID, status: str) -> bool:
    """Фиксирует решение по ожидающей редакции.

    Returns:
        False, если редакция не найдена или решение уже принято.
    """
    result = await db.execute(
        text(
            "UPDATE document_editions SET status=:status,decided_at=now() "
            "WHERE id=:id AND status='pending' RETURNING id"
        ),
        {"id": edition_id, "status": status},
    )
    return result.scalar_one_or_none() is not None
