"""Контракты API черновика претензии. Данные формы не сохраняются и не логируются."""

from datetime import date, datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, StringConstraints, field_validator, model_validator

from app.schemas.consultations import Source

DemandType = Literal["replace", "repair", "refund", "price_reduction", "other"]

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=200)]
Address = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)]
Problem = Annotated[str, StringConstraints(strip_whitespace=True, min_length=20, max_length=2000)]
Demand = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class ClaimForm(BaseModel):
    full_name: ShortText
    contact: Address
    seller_name: ShortText
    seller_address: Address
    product: ShortText
    purchase_date: date
    problem: Problem
    demand: DemandType
    demand_text: Demand | None = None

    @field_validator("purchase_date")
    @classmethod
    def _not_in_future(cls, value: date) -> date:
        if value > datetime.now(ZoneInfo("Europe/Moscow")).date():
            raise ValueError("Дата покупки не может быть в будущем")
        return value

    @model_validator(mode="after")
    def _other_needs_text(self) -> "ClaimForm":
        if self.demand == "other" and not self.demand_text:
            raise ValueError("Опишите своё требование")
        return self


class ClaimDraft(BaseModel):
    text: str
    sources: list[Source]
    # False — модель не дала обоснования со ссылками, в тексте только шаблонные нормы закона.
    justification_generated: bool


class DocxRequest(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)]
