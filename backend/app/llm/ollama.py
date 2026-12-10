"""Генерация локальной моделью Ollama."""

import json
from collections.abc import AsyncGenerator
from typing import Any

import httpx
from pydantic import BaseModel


class _Completion(BaseModel):
    response: str


class _Chunk(BaseModel):
    response: str = ""
    done: bool = False


class OllamaClient:
    def __init__(self, client: httpx.AsyncClient, url: str, model: str) -> None:
        self.client = client
        self.url = url.rstrip("/") + "/api/generate"
        self.model = model

    def _body(self, prompt: str, stream: bool) -> dict[str, Any]:
        # Qwen3+ по умолчанию скрыто рассуждает: ответ дольше в ~30 раз, а текст тот же.
        return {"model": self.model, "prompt": prompt, "stream": stream, "think": False}

    async def complete(self, prompt: str) -> str:
        """Возвращает полный ответ локальной модели."""
        result = await self.client.post(self.url, json=self._body(prompt, False), timeout=180)
        result.raise_for_status()
        return _Completion.model_validate(result.json()).response.strip()

    async def stream(self, prompt: str) -> AsyncGenerator[str, None]:
        """Отдаёт ответ частями; закрытие генератора обрывает соединение и генерацию в Ollama."""
        async with self.client.stream(
            "POST", self.url, json=self._body(prompt, True), timeout=180
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line:
                    continue
                chunk = _Chunk.model_validate(json.loads(line))
                if chunk.response:
                    yield chunk.response
                if chunk.done:
                    return
