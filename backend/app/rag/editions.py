"""Сравнение двух редакций документа по статьям."""

from collections.abc import Sequence
from dataclasses import dataclass, field

from app.rag.models import Chunk

PREAMBLE = "преамбула"
# Новая редакция с заметно меньшим числом статей — почти наверняка ошибка разбора файла.
MIN_ARTICLE_RATIO = 0.8


def articles_text(chunks: Sequence[Chunk]) -> dict[str, str]:
    """Собирает текст каждой статьи из её частей.

    Args:
        chunks: Фрагменты документа по порядку.

    Returns:
        Номер статьи (или PREAMBLE) → текст статьи с нормализованными пробелами.
    """
    parts: dict[str, list[str]] = {}
    for chunk in chunks:
        parts.setdefault(chunk.article or PREAMBLE, []).append(" ".join(chunk.content.split()))
    return {article: "\n".join(texts) for article, texts in parts.items()}


@dataclass(frozen=True, slots=True)
class EditionDiff:
    """Различия редакций по статьям (номера в порядке документа)."""

    added: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    changed: list[str] = field(default_factory=list)


def diff_articles(old: dict[str, str], new: dict[str, str]) -> EditionDiff:
    """Сравнивает тексты статей двух редакций.

    Args:
        old: Статьи действующей редакции.
        new: Статьи новой редакции.

    Returns:
        Добавленные, удалённые и изменённые статьи.
    """
    return EditionDiff(
        added=[article for article in new if article not in old],
        removed=[article for article in old if article not in new],
        changed=[article for article in new if article in old and old[article] != new[article]],
    )


def sanity_problems(old: dict[str, str], new: dict[str, str]) -> list[str]:
    """Проверяет, что файл новой редакции разобран правдоподобно.

    Args:
        old: Статьи действующей редакции (пусто, если документа ещё нет).
        new: Статьи новой редакции.

    Returns:
        Описания проблем для администратора; пустой список — проверка пройдена.
    """
    numbered_old = [article for article in old if article != PREAMBLE]
    numbered_new = [article for article in new if article != PREAMBLE]
    if not numbered_new:
        return ["В файле не найдено ни одной статьи вида «Статья N. Название»."]
    if numbered_old and len(numbered_new) < MIN_ARTICLE_RATIO * len(numbered_old):
        return [
            f"В новой редакции {len(numbered_new)} статей, в действующей — {len(numbered_old)}. "
            "Похоже, файл обрезан или разобран неверно."
        ]
    return []
