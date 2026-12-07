from app.rag.editions import PREAMBLE, articles_text, diff_articles, sanity_problems
from app.rag.models import Chunk


def _chunk(article: str | None, content: str, part: int = 1) -> Chunk:
    return Chunk(document_title="Закон", article=article, part=part, content=content)


def test_articles_text_joins_parts_and_normalizes_spaces() -> None:
    chunks = [
        _chunk(None, "Преамбула"),
        _chunk("18", "1. Часть  первая"),
        _chunk("18", "2. Вторая", 2),
    ]
    assert articles_text(chunks) == {PREAMBLE: "Преамбула", "18": "1. Часть первая\n2. Вторая"}


def test_diff_articles() -> None:
    old = {"1": "a", "2": "b", "3": "c"}
    new = {"1": "a", "2": "B", "4": "d"}
    diff = diff_articles(old, new)
    assert (diff.added, diff.changed, diff.removed) == (["4"], ["2"], ["3"])


def test_sanity_rejects_empty_and_truncated_files() -> None:
    old = {str(n): "т" for n in range(1, 11)}
    assert sanity_problems(old, {PREAMBLE: "текст без статей"})
    assert sanity_problems(old, {str(n): "т" for n in range(1, 8)})
    assert sanity_problems(old, {str(n): "т" for n in range(1, 9)}) == []
    assert sanity_problems({}, {"1": "т"}) == []
