import json

import httpx
import pytest

from app.llm.ollama import OllamaClient

pytestmark = pytest.mark.anyio

BASE_URL = "http://ollama.test"


async def test_disables_thinking_and_strips_answer() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url == f"{BASE_URL}/api/generate"
        assert json.loads(request.content) == {
            "model": "qwen3.5:9b",
            "prompt": "вопрос",
            "stream": False,
            "think": False,
        }
        return httpx.Response(200, json={"response": "  ответ [1]\n"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        llm = OllamaClient(client, BASE_URL + "/", "qwen3.5:9b")
        assert await llm.complete("вопрос") == "ответ [1]"


async def test_http_error_is_raised() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "model not found"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(httpx.HTTPStatusError):
            await OllamaClient(client, BASE_URL, "qwen3.5:9b").complete("вопрос")


async def test_stream_yields_parts_until_done() -> None:
    lines = [
        {"response": "Ответ ", "done": False},
        {"response": "", "done": False},
        {"response": "[1]", "done": False},
        {"response": "", "done": True},
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert (body["stream"], body["think"]) == (True, False)
        return httpx.Response(200, content="\n".join(json.dumps(line) for line in lines) + "\n")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        llm = OllamaClient(client, BASE_URL, "qwen3.5:9b")
        assert [part async for part in llm.stream("вопрос")] == ["Ответ ", "[1]"]


async def test_stream_raises_on_http_error() -> None:
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(503))
    ) as client:
        with pytest.raises(httpx.HTTPStatusError):
            async for _ in OllamaClient(client, BASE_URL, "qwen3.5:9b").stream("вопрос"):
                pass
