"""Агрегирующие запросы для дашборда; тексты вопросов и ответов не читаются.

Начало периода — полночь даты :start в часовом поясе :tz. Учитываются только аккаунты
с ролью user: проверочные вопросы администратора исказили бы метрики. Фильтр смотрит
на текущую роль, поэтому у разжалованного админа старые консультации вернутся в статистику.
"""

from datetime import date
from typing import Any

from sqlalchemy import RowMapping, text
from sqlalchemy.ext.asyncio import AsyncSession


async def _one(db: AsyncSession, sql: str, params: dict[str, Any]) -> RowMapping:
    return (await db.execute(text(sql), params)).mappings().one()


async def _all(db: AsyncSession, sql: str, params: dict[str, Any]) -> list[RowMapping]:
    return list((await db.execute(text(sql), params)).mappings())


async def totals(db: AsyncSession, start: date, tz: str) -> RowMapping:
    """Счётчики консультаций, оценок и перцентили задержки за период."""
    return await _one(
        db,
        """
        SELECT count(*) AS consultations,
               count(*) FILTER (WHERE (answer->>'refusal')::boolean) AS refusals,
               count(DISTINCT account_id) AS active_users,
               count(helpful) AS rated,
               count(*) FILTER (WHERE helpful) AS helpful,
               count(latency_ms) AS with_metrics,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms) AS p50,
               percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95
        FROM consultations
        WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        """,
        {"start": start, "tz": tz},
    )


async def users(db: AsyncSession, start: date, tz: str) -> RowMapping:
    """Всего пользователей и зарегистрированных за период."""
    return await _one(
        db,
        """
        SELECT count(*) AS total,
               count(*) FILTER (
                   WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
               ) AS new
        FROM accounts
        WHERE role = 'user'
        """,
        {"start": start, "tz": tz},
    )


async def daily(db: AsyncSession, start: date, end: date, tz: str) -> list[RowMapping]:
    """Консультации и отказы по дням, включая дни без консультаций."""
    return await _all(
        db,
        """
        SELECT d::date AS day,
               count(c.id) AS consultations,
               count(c.id) FILTER (WHERE (c.answer->>'refusal')::boolean) AS refusals
        FROM generate_series(CAST(:start AS date), CAST(:end AS date), interval '1 day') AS d
        LEFT JOIN consultations c ON (c.created_at AT TIME ZONE :tz)::date = d::date
          AND c.account_id IN (SELECT id FROM accounts WHERE role = 'user')
        GROUP BY d ORDER BY d
        """,
        {"start": start, "end": end, "tz": tz},
    )


async def refusal_reasons(db: AsyncSession, start: date, tz: str) -> list[RowMapping]:
    """Отказы по причинам; отказы до миграции 003 попадают в unknown."""
    return await _all(
        db,
        """
        SELECT coalesce(refusal_reason, 'unknown') AS label, count(*) AS count
        FROM consultations
        WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND (answer->>'refusal')::boolean
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        GROUP BY 1 ORDER BY 2 DESC, 1
        """,
        {"start": start, "tz": tz},
    )


async def top_articles(db: AsyncSession, start: date, tz: str, limit: int) -> list[RowMapping]:
    """Чаще всего цитируемые статьи."""
    return await _all(
        db,
        """
        SELECT article AS label, count(*) AS count
        FROM consultations, unnest(cited_articles) AS article
        WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT :limit
        """,
        {"start": start, "tz": tz, "limit": limit},
    )


async def models(db: AsyncSession, start: date, tz: str) -> list[RowMapping]:
    """Число консультаций по моделям."""
    return await _all(
        db,
        """
        SELECT model_name AS label, count(*) AS count
        FROM consultations
        WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND model_name IS NOT NULL
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        GROUP BY 1 ORDER BY 2 DESC, 1
        """,
        {"start": start, "tz": tz},
    )


async def score_buckets(db: AsyncSession, start: date, tz: str, per_unit: int) -> list[RowMapping]:
    """Распределение лучшего сходства: номер корзины floor(score * per_unit) и число.

    real приводится к numeric: иначе 0.45 во float4 (0.4499…) попадает в корзину ниже.
    """
    return await _all(
        db,
        """
        SELECT floor(CAST(top_score AS numeric) * :per_unit)::int AS bucket, count(*) AS count
        FROM consultations
        WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND top_score IS NOT NULL
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        GROUP BY 1 ORDER BY 1
        """,
        {"start": start, "tz": tz, "per_unit": per_unit},
    )


async def feedback_reasons(db: AsyncSession, start: date, tz: str) -> list[RowMapping]:
    """Причины оценки «Не помогло»."""
    return await _all(
        db,
        """
        SELECT feedback_reason AS label, count(*) AS count
        FROM consultations
        WHERE created_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND helpful IS FALSE AND feedback_reason IS NOT NULL
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        GROUP BY 1 ORDER BY 2 DESC, 1
        """,
        {"start": start, "tz": tz},
    )


async def recent_comments(db: AsyncSession, start: date, tz: str, limit: int) -> list[RowMapping]:
    """Последние комментарии к оценкам — без текста вопроса и ответа."""
    return await _all(
        db,
        """
        SELECT feedback_comment AS comment, feedback_reason AS reason, feedback_at AS created_at
        FROM consultations
        WHERE feedback_comment IS NOT NULL
          AND feedback_at >= (CAST(:start AS timestamp) AT TIME ZONE :tz)
          AND account_id IN (SELECT id FROM accounts WHERE role = 'user')
        ORDER BY feedback_at DESC LIMIT :limit
        """,
        {"start": start, "tz": tz, "limit": limit},
    )
