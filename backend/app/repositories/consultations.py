"""Параметризованные запросы к учётным записям и личной истории."""

from typing import NamedTuple
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.consultations import Answer, Consultation, Role, Vote


class Account(NamedTuple):
    """Учётная запись владельца сессии."""

    id: UUID
    username: str
    role: Role


class Metrics(NamedTuple):
    """Служебные метрики консультации для дашборда."""

    latency_ms: int
    model_name: str
    top_score: float | None
    cited_articles: list[str]


async def register(db: AsyncSession, name: str, password_hash: str) -> UUID | None:
    """Атомарно резервирует имя пользователя."""
    result = await db.execute(
        text(
            "INSERT INTO accounts(username,password_hash) VALUES (:name,:hash) "
            "ON CONFLICT(username) DO NOTHING RETURNING id"
        ),
        {"name": name, "hash": password_hash},
    )
    return result.scalar_one_or_none()


async def credentials(db: AsyncSession, name: str) -> tuple[Account, str] | None:
    """Читает учётную запись и хеш пароля для проверки."""
    row = (
        await db.execute(
            text("SELECT id,username,role,password_hash FROM accounts WHERE username=:name"),
            {"name": name},
        )
    ).first()
    return (Account(row.id, row.username, row.role), row.password_hash) if row else None


async def open_session(db: AsyncSession, owner: UUID, digest: str) -> None:
    """Сохраняет новую сессию."""
    await db.execute(
        text("INSERT INTO sessions(account_id,digest) VALUES (:owner,:digest)"),
        {"owner": owner, "digest": digest},
    )
    await db.commit()


async def session_owner(db: AsyncSession, digest: str) -> Account | None:
    """Находит пользователя действующей сессии."""
    row = (
        await db.execute(
            text(
                "SELECT a.id,a.username,a.role FROM sessions s "
                "JOIN accounts a ON a.id=s.account_id "
                "WHERE s.digest=:digest AND s.expires_at>now()"
            ),
            {"digest": digest},
        )
    ).first()
    # Освобождаем подключение до долгого запроса к локальной модели.
    await db.commit()
    return Account(row.id, row.username, row.role) if row else None


async def set_role(db: AsyncSession, name: str, role: Role) -> bool:
    """Назначает роль пользователю по имени.

    Returns:
        False, если пользователь не найден.
    """
    result = await db.execute(
        text("UPDATE accounts SET role=:role WHERE username=:name RETURNING id"),
        {"name": name, "role": role},
    )
    await db.commit()
    return result.scalar_one_or_none() is not None


async def close_session(db: AsyncSession, digest: str) -> None:
    """Отзывает сессию на сервере."""
    await db.execute(text("DELETE FROM sessions WHERE digest=:digest"), {"digest": digest})
    await db.commit()


async def save(
    db: AsyncSession, owner: UUID, question: str, answer: Answer, metrics: Metrics
) -> Consultation:
    """Сохраняет ответ вместе со снимком источников и метриками."""
    result = await db.execute(
        text(
            "INSERT INTO consultations(account_id,question,answer,refusal_reason,latency_ms,"
            "model_name,top_score,cited_articles) VALUES (:owner,:question,"
            "CAST(:answer AS jsonb),:reason,:latency,:model,:score,:articles) "
            "RETURNING id,created_at"
        ),
        {
            "owner": owner,
            "question": question,
            "answer": answer.model_dump_json(),
            "reason": answer.refusal_reason,
            "latency": metrics.latency_ms,
            "model": metrics.model_name,
            "score": metrics.top_score,
            "articles": metrics.cited_articles,
        },
    )
    row = result.one()
    item = Consultation(
        id=row.id, question=question, answer=answer, helpful=None, created_at=row.created_at
    )
    await db.commit()
    return item


async def history(db: AsyncSession, owner: UUID) -> list[Consultation]:
    """Возвращает последние сто консультаций пользователя с пометками об изменениях закона."""
    rows = await db.execute(
        text(
            """
            SELECT c.id,c.question,c.answer,c.helpful,c.feedback_reason,c.feedback_comment,
                   c.created_at,
                   coalesce((
                       SELECT jsonb_agg(jsonb_build_object(
                                  'article', a.article, 'act_title', m.title,
                                  'kind', m.kind, 'published_at', m.published_at)
                              ORDER BY m.published_at, a.article)
                       FROM document_amendments m, unnest(m.articles) AS a(article)
                       WHERE m.status <> 'dismissed'
                         AND m.published_at > (c.created_at AT TIME ZONE 'Europe/Moscow')::date
                         AND a.article = ANY(c.cited_articles)
                   ), '[]'::jsonb) AS law_changes
            FROM consultations c WHERE c.account_id=:owner
            ORDER BY c.created_at DESC LIMIT 100
            """
        ),
        {"owner": owner},
    )
    return [Consultation.model_validate(row) for row in rows.mappings()]


async def vote(db: AsyncSession, owner: UUID, key: UUID, vote: Vote) -> bool:
    """Обновляет оценку, причину и комментарий только у владельца консультации."""
    result = await db.execute(
        text(
            "UPDATE consultations SET helpful=:helpful,feedback_reason=:reason,"
            "feedback_comment=:comment,feedback_at=now() "
            "WHERE id=:id AND account_id=:owner RETURNING id"
        ),
        {
            "id": key,
            "owner": owner,
            "helpful": vote.helpful,
            "reason": vote.reason,
            "comment": vote.comment,
        },
    )
    await db.commit()
    return result.scalar_one_or_none() is not None


async def remove(db: AsyncSession, owner: UUID, key: UUID) -> bool:
    """Удаляет запись личной истории."""
    result = await db.execute(
        text("DELETE FROM consultations WHERE id=:id AND account_id=:owner RETURNING id"),
        {"id": key, "owner": owner},
    )
    await db.commit()
    return result.scalar_one_or_none() is not None
