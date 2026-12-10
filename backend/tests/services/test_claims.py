import io
from datetime import date, timedelta
from typing import Any
from uuid import uuid4

import pytest
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from pydantic import ValidationError

from app.rag.retriever import ScoredChunk
from app.schemas.claims import ClaimForm
from app.services.claims import TITLE, compose, draft_claim, render_docx, search_query
from tests.fakes import FakeLLMClient

PERSONAL = {
    "full_name": "Иванов Иван Иванович",
    "contact": "г. Москва, ул. Тестовая, д. 1, кв. 2",
    "seller_name": "ООО «Ромашка»",
    "seller_address": "г. Москва, ул. Продавцов, д. 5",
}


def _form(**overrides: Any) -> ClaimForm:
    data: dict[str, Any] = {
        **PERSONAL,
        "product": "Смартфон X",
        "purchase_date": date(2026, 11, 20),
        "problem": "Через десять дней после покупки телефон перестал включаться.",
        "demand": "refund",
        **overrides,
    }
    return ClaimForm.model_validate(data)


def _chunk(article: str, score: float = 0.8) -> ScoredChunk:
    return ScoredChunk(uuid4(), "Закон", article, None, 1, f"Текст статьи {article}", score)


@pytest.mark.anyio
async def test_personal_data_never_reaches_model() -> None:
    llm = FakeLLMClient("Телефон неисправен, что даёт право на возврат денег [1].")
    draft = await draft_claim(_form(), [_chunk("18")], llm, 0.5)
    [prompt] = llm.prompts
    for value in PERSONAL.values():
        assert value not in prompt
        assert value in draft.text
    assert "перестал включаться" in prompt
    assert draft.justification_generated
    assert [(s.document, s.title) for s in draft.sources] == [("Закон", "Статья 18")]
    assert "Источники:\n[1] Закон — Статья 18" in draft.text


@pytest.mark.anyio
@pytest.mark.parametrize("reply", ["ОТКАЗ", "Без ссылок", "Ссылка мимо [3]"])
async def test_unverified_justification_is_dropped(reply: str) -> None:
    draft = await draft_claim(_form(), [_chunk("18")], FakeLLMClient(reply), 0.5)
    assert not draft.justification_generated
    assert draft.sources == []
    assert reply not in draft.text
    assert "статьи 18" in draft.text and "Источники" not in draft.text


@pytest.mark.anyio
async def test_without_context_model_is_not_called() -> None:
    llm = FakeLLMClient("[1]")
    draft = await draft_claim(_form(), [_chunk("18", score=0.3)], llm, 0.5)
    assert llm.prompts == []
    assert not draft.justification_generated
    assert TITLE in draft.text


@pytest.mark.parametrize(
    "demand,expected",
    [
        ("replace", "в течение 7 дней"),
        ("repair", "не может превышать 45 дней"),
        ("refund", "в течение 10 дней"),
        ("price_reduction", "уменьшить покупную цену"),
    ],
)
def test_statutory_deadline_and_penalty(demand: str, expected: str) -> None:
    text = compose(_form(demand=demand), None, [])
    assert expected in text
    assert "неустойку в размере 1% цены товара" in text
    assert "Дата покупки: 20.11.2026." in text


def test_other_demand_uses_user_text_without_penalty() -> None:
    text = compose(_form(demand="other", demand_text="Вернуть деньги за доставку"), None, [])
    assert "Требую: Вернуть деньги за доставку." in text
    assert "неустойку" not in text


def test_search_query_has_no_personal_data() -> None:
    query = search_query(_form())
    assert all(value not in query for value in PERSONAL.values())
    assert "возврат уплаченной суммы" in query


def test_form_validation() -> None:
    with pytest.raises(ValidationError):
        _form(purchase_date=date.today() + timedelta(days=2))
    with pytest.raises(ValidationError):
        _form(demand="other")
    with pytest.raises(ValidationError):
        _form(problem="Коротко")


def test_docx_layout() -> None:
    text = compose(_form(), "Обоснование [1].", ["Закон · ст. 18"])
    document = Document(io.BytesIO(render_docx(text)))
    paragraphs = document.paragraphs
    title = next(p for p in paragraphs if p.text == TITLE)
    assert title.alignment == WD_ALIGN_PARAGRAPH.CENTER and title.runs[0].bold
    assert paragraphs[0].alignment == WD_ALIGN_PARAGRAPH.RIGHT
    assert (
        paragraphs[0].text
        == f"Кому: {PERSONAL['seller_name']}\nАдрес: {PERSONAL['seller_address']}"
    )
    body = paragraphs[paragraphs.index(title) + 1]
    assert body.alignment == WD_ALIGN_PARAGRAPH.JUSTIFY
    assert any("Обоснование [1]." == p.text for p in paragraphs)
