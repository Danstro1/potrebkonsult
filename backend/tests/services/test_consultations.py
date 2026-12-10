from uuid import uuid4

import pytest

from app.rag.retriever import ScoredChunk
from app.services.consultations import (
    REFUSAL_TEXT,
    answer_question,
    build_prompt,
    ground_answer,
)
from tests.fakes import FakeLLMClient


def _chunk(article: str | None, score: float = 0.9, content: str = "Выдержка") -> ScoredChunk:
    return ScoredChunk(uuid4(), "Закон", article, None, 1, content, score)


@pytest.mark.anyio
@pytest.mark.parametrize(
    "score,reply,reason",
    [
        (0.5, "Ответ [1]", "no_context"),
        (0.7, "Ответ [1]", None),
        (0.7, "Можно обжаловать отказ магазина [1].", None),
        (0.7, "Ответ [2]", "bad_citation"),
        (0.7, "Ответ [0]", "bad_citation"),
        (0.7, "Без ссылки", "no_citations"),
        (0.7, "ОТКАЗ", "model_refused"),
        (0.7, "ОТКАЗ. В выдержках нет оснований [1].", "model_refused"),
        (0.7, "Отказавшись от исполнения договора, требую вернуть деньги [1].", None),
        (0.7, "Отказ магазина принять товар незаконен [1].", None),
    ],
)
async def test_grounding(score: float, reply: str, reason: str | None) -> None:
    llm = FakeLLMClient(reply)
    result = await answer_question("Вопрос", [_chunk("18", score)], llm, 0.5)
    assert result.answer.refusal is (reason is not None)
    assert result.answer.refusal_reason == reason
    assert bool(result.answer.sources) is (reason is None)
    assert len(llm.prompts) == int(score > 0.5)
    assert result.top_score == score
    if reason:
        assert result.answer.text == REFUSAL_TEXT
        assert result.cited_articles == []


@pytest.mark.anyio
async def test_no_chunks_means_no_context_without_score() -> None:
    result = await answer_question("Вопрос", [], FakeLLMClient("Ответ [1]"), 0.5)
    assert result.answer.refusal_reason == "no_context"
    assert result.top_score is None


def test_keeps_only_cited_sources_and_renumbers() -> None:
    context = [_chunk("16", content="А"), _chunk("18", content="Б"), _chunk("16.1", content="В")]
    answer, articles = ground_answer("Вывод [3]. Ещё [1], снова [3].", context)
    assert answer.text == "Вывод [1]. Ещё [2], снова [1]."
    assert [source.excerpt for source in answer.sources] == ["В", "А"]
    assert articles == ["16.1", "16"]


@pytest.mark.anyio
async def test_foreign_reply_is_retried_once_in_russian() -> None:
    llm = FakeLLMClient("根据《消费者权益保护法》第25条 [1]", "Товар можно обменять [1].")
    result = await answer_question("Вопрос", [_chunk("25")], llm, 0.5)
    assert result.answer.text == "Товар можно обменять [1]."
    assert len(llm.prompts) == 2
    assert llm.prompts[0].endswith("Отвечай только на русском языке.")
    assert "перешла на другой язык" in llm.prompts[1]


@pytest.mark.anyio
async def test_repeated_foreign_reply_is_refused() -> None:
    llm = FakeLLMClient("Согласно ст. 25 [1] 以下为翻译内容")
    result = await answer_question("Вопрос", [_chunk("25")], llm, 0.5)
    assert result.answer.refusal_reason == "wrong_language"
    assert len(llm.prompts) == 2


def test_markdown_bold_is_removed() -> None:
    answer, _ = ground_answer("Срок — **15 дней** [1].", [_chunk("18")])
    assert answer.text == "Срок — 15 дней [1]."


def test_cited_articles_are_unique_and_skip_preamble() -> None:
    context = [_chunk("18"), _chunk("18"), _chunk(None)]
    answer, articles = ground_answer("[1] [2] [3]", context)
    assert len(answer.sources) == 3
    assert articles == ["18"]


def test_source_title_names_the_article() -> None:
    chunk = ScoredChunk(uuid4(), "Закон", "15", "Компенсация морального вреда", 1, "Текст", 0.9)
    answer, _ = ground_answer("Можно [1].", [chunk])
    [source] = answer.sources
    assert (source.title, source.document) == ("Статья 15. Компенсация морального вреда", "Закон")


def test_prompt_asks_for_sections() -> None:
    prompt = build_prompt("Вопрос", [_chunk("18")])
    assert "Коротко:" in prompt and "Что делать:" in prompt
    assert "письменная претензия" in prompt
    assert "[1] Закон, Статья 18" in prompt
