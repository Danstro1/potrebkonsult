"""Сводная статистика для дашборда администратора."""

import math
from collections.abc import Sequence
from datetime import date, timedelta

from sqlalchemy import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import analytics as repo
from app.schemas.analytics import AdminStats, DayCount, FeedbackComment, LabelCount, ScoreBucket

# Пользователи сервиса — в России; сутки на графике считаются по московскому времени.
STATS_TIMEZONE = "Europe/Moscow"
BUCKETS_PER_UNIT = 20  # корзины гистограммы сходства шириной 0.05
TOP_ARTICLES = 10
RECENT_COMMENTS = 10


def _rate(part: int, whole: int) -> float | None:
    return round(part / whole, 4) if whole else None


def _ms(value: float | None) -> int | None:
    return None if value is None else round(value)


def _labels(rows: Sequence[RowMapping]) -> list[LabelCount]:
    return [LabelCount(label=row["label"], count=row["count"]) for row in rows]


def fill_buckets(counts: dict[int, int], threshold: float) -> list[ScoreBucket]:
    """Строит непрерывную гистограмму от первой до последней непустой корзины.

    Корзина с порогом включается всегда, чтобы на графике было видно, где проходит граница
    отказа, даже если рядом с ней запросов не было.

    Args:
        counts: Число консультаций по номеру корзины floor(score * BUCKETS_PER_UNIT).
        threshold: Текущий порог релевантности.

    Returns:
        Корзины по возрастанию без пропусков; пустой список, если данных нет.
    """
    if not counts:
        return []
    # round убирает погрешность float: 0.7 * 20 может дать 13.999…
    threshold_bucket = math.floor(round(threshold * BUCKETS_PER_UNIT, 6))
    first = min(*counts, threshold_bucket)
    last = max(*counts, threshold_bucket)
    return [
        ScoreBucket(
            start=round(bucket / BUCKETS_PER_UNIT, 2),
            end=round((bucket + 1) / BUCKETS_PER_UNIT, 2),
            count=counts.get(bucket, 0),
        )
        for bucket in range(first, last + 1)
    ]


async def collect_stats(db: AsyncSession, days: int, threshold: float, today: date) -> AdminStats:
    """Собирает статистику за последние days суток, включая сегодняшние.

    Args:
        db: Сессия БД.
        days: Длина периода в сутках.
        threshold: Текущий порог релевантности (показывается на гистограмме).
        today: Текущая дата по STATS_TIMEZONE.

    Returns:
        Агрегаты для дашборда.
    """
    start = today - timedelta(days=days - 1)
    tz = STATS_TIMEZONE
    totals = await repo.totals(db, start, tz)
    users = await repo.users(db, start, tz)
    buckets = await repo.score_buckets(db, start, tz, BUCKETS_PER_UNIT)
    days_rows = await repo.daily(db, start, today, tz)
    return AdminStats(
        days=days,
        consultations=totals["consultations"],
        refusals=totals["refusals"],
        refusal_rate=_rate(totals["refusals"], totals["consultations"]),
        active_users=totals["active_users"],
        total_users=users["total"],
        new_users=users["new"],
        rated=totals["rated"],
        helpful=totals["helpful"],
        helpful_rate=_rate(totals["helpful"], totals["rated"]),
        with_metrics=totals["with_metrics"],
        latency_p50_ms=_ms(totals["p50"]),
        latency_p95_ms=_ms(totals["p95"]),
        daily=[DayCount.model_validate(dict(row)) for row in days_rows],
        refusal_reasons=_labels(await repo.refusal_reasons(db, start, tz)),
        top_articles=_labels(await repo.top_articles(db, start, tz, TOP_ARTICLES)),
        models=_labels(await repo.models(db, start, tz)),
        score_histogram=fill_buckets({row["bucket"]: row["count"] for row in buckets}, threshold),
        threshold=threshold,
        feedback_reasons=_labels(await repo.feedback_reasons(db, start, tz)),
        recent_comments=[
            FeedbackComment.model_validate(dict(row))
            for row in await repo.recent_comments(db, start, tz, RECENT_COMMENTS)
        ],
    )
