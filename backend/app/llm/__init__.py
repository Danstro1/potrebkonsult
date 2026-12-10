"""Общий контракт языковой модели."""

from collections.abc import AsyncGenerator
from typing import Protocol


class LLMClient(Protocol):
    async def complete(self, prompt: str) -> str:
        """Генерирует ответ по переданному контексту."""
        ...

    def stream(self, prompt: str) -> AsyncGenerator[str, None]:
        """Генерирует ответ по частям по мере готовности."""
        ...
