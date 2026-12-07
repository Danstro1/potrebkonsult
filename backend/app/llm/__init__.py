"""Общий контракт языковой модели."""

from collections.abc import AsyncIterator
from typing import Protocol


class LLMClient(Protocol):
    async def complete(self, prompt: str) -> str:
        """Генерирует ответ по переданному контексту."""
        ...

    def stream(self, prompt: str) -> AsyncIterator[str]:
        """Генерирует ответ по частям по мере готовности."""
        ...
