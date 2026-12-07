from datetime import date
from urllib.parse import parse_qs

import httpx
import pytest

from app.rag.publications import WATCHED_LAWS, PublicationClient, act_kind, affected_articles

LAW = WATCHED_LAWS["zozpp"]
NAME = 'Закона Российской Федерации "О защите прав потребителей"'


@pytest.mark.parametrize(
    "title,articles",
    [
        (
            f'Федеральный закон от 26.07.2026 № 266-ФЗ "О внесении изменения в статью 6 {NAME}',
            ["6"],
        ),
        (f'Федеральный закон "О внесении изменений в статьи 10 и 26-1 {NAME}', ["10", "26.1"]),
        (f'Федеральный закон "О внесении изменений в {NAME}', []),
        (
            "Постановление Конституционного Суда Российской Федерации по делу о проверке "
            f"конституционности пункта 2 статьи 10, пунктов 1 и 6 статьи 13 {NAME}, а также "
            'пункта 1 статьи 1 Федерального закона "О внесении изменений"',
            ["10", "13"],
        ),
        (
            f'Федеральный закон "О внесении изменений в статью 5 Федерального закона "О связи" '
            f"и статью 18 {NAME}",
            ["18"],
        ),
    ],
)
def test_affected_articles(title: str, articles: list[str]) -> None:
    assert affected_articles(title, LAW) == articles


def test_act_kind() -> None:
    assert act_kind("Федеральный закон от 26.07.2026 № 266-ФЗ") == "law"
    assert act_kind("Постановление Конституционного Суда Российской Федерации") == "court"
    assert act_kind("Указ Губернатора Брянской области") == "other"


def _item(eo: str, name: str, published: str) -> dict[str, object]:
    return {"eoNumber": eo, "complexName": name, "publishDateShort": f"{published}T00:00:00"}


@pytest.mark.anyio
async def test_find_changes_filters_pages_and_dates() -> None:
    pages = {
        1: [
            _item(
                "0001202607260025",
                f'Федеральный закон\n "О внесении изменения в статью 6 {NAME}',
                "2026-07-26",
            ),
            _item(
                "3200202606170002",
                "Указ Губернатора о совете по защите прав потребителей",
                "2026-06-17",
            ),
        ],
        2: [
            _item(
                "0001202412280001",
                f'Федеральный закон "О внесении изменений в статью 10 {NAME}',
                "2024-12-28",
            ),
        ],
    }
    requests: list[dict[str, list[str]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        query = parse_qs(request.url.query.decode())
        requests.append(query)
        page = int(query["Index"][0])
        return httpx.Response(200, json={"items": pages[page], "pagesTotalCount": 2})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        acts = await PublicationClient(client, "http://portal.test/").find_changes(
            LAW, date(2025, 12, 28)
        )

    assert [(a.eo_number, a.kind, a.articles) for a in acts] == [("0001202607260025", "law", ["6"])]
    assert acts[0].title.startswith('Федеральный закон "О внесении')
    assert acts[0].url == "http://publication.pravo.gov.ru/document/0001202607260025"
    assert len(requests) == 2
    assert requests[0]["Name"] == ["О защите прав потребителей"]
    assert requests[0]["PageSize"] == ["100"]


@pytest.mark.anyio
async def test_find_changes_raises_on_portal_error() -> None:
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(500))
    ) as client:
        with pytest.raises(httpx.HTTPStatusError):
            await PublicationClient(client, "http://portal.test").find_changes(
                LAW, date(2025, 1, 1)
            )
