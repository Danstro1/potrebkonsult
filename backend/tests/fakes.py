"""Тестовые двойники внешних зависимостей."""

import re
from collections.abc import AsyncGenerator, Callable, Sequence

from app.rag.models import EMBEDDING_DIMENSION


class FakeLLMClient:
    """Предсказуемая модель для проверки промптов без сети.

    Ответы выдаются по очереди на каждый вызов; последний повторяется.
    """

    def __init__(self, reply: str, *more: str) -> None:
        self.replies = [reply, *more]
        self.prompts: list[str] = []
        self.closed_streams = 0

    def _next(self, prompt: str) -> str:
        self.prompts.append(prompt)
        return self.replies[min(len(self.prompts), len(self.replies)) - 1]

    async def complete(self, prompt: str) -> str:
        """Сохраняет промпт и возвращает очередной ответ."""
        return self._next(prompt)

    async def stream(self, prompt: str) -> AsyncGenerator[str, None]:
        """Отдаёт очередной ответ по словам; считает закрытые потоки."""
        try:
            for part in re.findall(r"\S+\s*", self._next(prompt)):
                yield part
        finally:
            self.closed_streams += 1


def one_hot(index: int, dimension: int = EMBEDDING_DIMENSION) -> list[float]:
    """Возвращает единичный вектор: косинусное сходство двух таких векторов — 1 или 0."""
    vector = [0.0] * dimension
    vector[index] = 1.0
    return vector


class FakeEmbedder:
    """Эмбеддер без сети: векторы задаются функцией, вызовы запоминаются."""

    def __init__(self, vector_for: Callable[[str], list[float]] | None = None) -> None:
        self._vector_for = vector_for or (lambda text: one_hot(len(text) % EMBEDDING_DIMENSION))
        self.batches: list[list[str]] = []

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        self.batches.append(list(texts))
        return [self._vector_for(text) for text in texts]
