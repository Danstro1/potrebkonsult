"""Контракты администрирования базы знаний."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, StringConstraints

AmendmentStatus = Literal["new", "applied", "dismissed"]


class Amendment(BaseModel):
    id: UUID
    eo_number: str
    title: str
    kind: Literal["law", "court", "other"]
    published_at: date
    articles: list[str]
    status: AmendmentStatus
    url: str


class ArticleChange(BaseModel):
    article: str
    kind: Literal["added", "removed", "changed"]
    # Краткое описание от модели; None — не запрашивалось или модель недоступна.
    summary: str | None = None
    old_text: str | None = None
    new_text: str | None = None


class Edition(BaseModel):
    id: UUID
    edition_date: date
    created_at: datetime
    status: Literal["pending", "applied", "rejected"]
    changes: list[ArticleChange]


class DocumentState(BaseModel):
    key: str
    title: str
    edition_date: date
    chunks_count: int
    # False — для документа не настроен поиск изменений на портале опубликования.
    watched: bool
    checked_at: datetime | None
    check_error: str | None
    amendments: list[Amendment]
    pending_edition: Edition | None


class EditionUpload(BaseModel):
    text: Annotated[str, StringConstraints(min_length=1000, max_length=2_000_000)]
    edition_date: date


class AmendmentDecision(BaseModel):
    status: Literal["new", "dismissed"]
