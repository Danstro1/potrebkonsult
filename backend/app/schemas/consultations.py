"""Контракты HTTP API консультаций."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, model_validator

Role = Literal["user", "admin"]
RefusalReason = Literal[
    "no_context", "model_refused", "no_citations", "bad_citation", "wrong_language"
]
FeedbackReason = Literal["off_topic", "wrong", "unclear", "incomplete"]


class Credentials(BaseModel):
    username: Annotated[
        str, StringConstraints(strip_whitespace=True, pattern=r"^[a-zA-Z0-9_-]{3,64}$")
    ]
    password: str = Field(min_length=10, max_length=128)


class Question(BaseModel):
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)
    ]


class Vote(BaseModel):
    helpful: bool
    reason: FeedbackReason | None = None
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None = None

    @model_validator(mode="after")
    def _details_only_for_negative(self) -> "Vote":
        if self.helpful and (self.reason or self.comment):
            raise ValueError("Причина и комментарий указываются только для оценки «Не помогло»")
        if self.comment == "":
            self.comment = None
        return self


class Source(BaseModel):
    # «Статья 15. Компенсация морального вреда»; в ответах до этой версии — «Закон … · ст. 15».
    title: str
    excerpt: str
    document: str | None = None


class Answer(BaseModel):
    text: str
    refusal: bool
    # None у ответов по существу и у отказов, сохранённых до миграции 003.
    refusal_reason: RefusalReason | None = None
    sources: list[Source]


class LawChange(BaseModel):
    article: str
    act_title: str
    kind: Literal["law", "court", "other"]
    published_at: date


class Consultation(Question):
    id: UUID
    answer: Answer
    helpful: bool | None
    feedback_reason: FeedbackReason | None = None
    feedback_comment: str | None = None
    # Акты, опубликованные после ответа и затрагивающие процитированные статьи.
    law_changes: list[LawChange] = []
    created_at: datetime | None = None


class Identity(BaseModel):
    username: str
    role: Role
