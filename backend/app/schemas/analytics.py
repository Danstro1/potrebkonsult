"""Контракт дашборда администратора: только агрегаты, без текстов вопросов."""

from datetime import date, datetime

from pydantic import BaseModel


class DayCount(BaseModel):
    day: date
    consultations: int
    refusals: int


class LabelCount(BaseModel):
    label: str
    count: int


class ScoreBucket(BaseModel):
    start: float
    end: float
    count: int


class FeedbackComment(BaseModel):
    comment: str
    reason: str | None
    created_at: datetime


class AdminStats(BaseModel):
    days: int
    consultations: int
    refusals: int
    refusal_rate: float | None
    active_users: int
    total_users: int
    new_users: int
    rated: int
    helpful: int
    helpful_rate: float | None
    # Консультации с заполненными метриками: созданные до миграции 003 их не имеют.
    with_metrics: int
    latency_p50_ms: int | None
    latency_p95_ms: int | None
    daily: list[DayCount]
    refusal_reasons: list[LabelCount]
    top_articles: list[LabelCount]
    models: list[LabelCount]
    score_histogram: list[ScoreBucket]
    threshold: float
    feedback_reasons: list[LabelCount]
    recent_comments: list[FeedbackComment]
