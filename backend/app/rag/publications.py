"""Поиск официально опубликованных актов, меняющих документ базы знаний.

Источник — открытый API портала официального опубликования
(publication.pravo.gov.ru, спецификация /swagger/v1/swagger.json). Портал отдаёт
реквизиты и название акта, но не консолидированный текст документа, поэтому здесь
только обнаружение изменений; новую редакцию загружает администратор.
"""

import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field

ActKind = Literal["law", "court", "other"]
# Префикс номера электронного опубликования федеральных органов власти.
_FEDERAL_PREFIX = "0001"
_PAGE_SIZE = 100  # допустимые значения API: 10, 30, 100, 200
_SORT_BY_PUBLISH_DATE = 6
# В названиях актов статьи пишут через дефис («статья 26-1»), в базе — через точку («26.1»).
_NUMBER = r"\d+(?:[.-]\d+)*"
_ARTICLES_RE = re.compile(
    rf"стат(?:ья|ьи|ью|ьей|ей|ьям|ьях|ьями)\s+({_NUMBER}(?:\s*(?:,|и)\s*{_NUMBER})*)",
    re.IGNORECASE,
)
_NUMBER_RE = re.compile(_NUMBER)
_OTHER_ACT_RE = re.compile(r"(?:Федерального закона|[Кк]одекса)")


@dataclass(frozen=True, slots=True)
class WatchedLaw:
    """Документ базы знаний, за изменениями которого следим.

    Attributes:
        search_name: Строка для поиска по названию акта.
        mention: Шаблон упоминания документа в названии изменяющего акта.
    """

    search_name: str
    mention: re.Pattern[str]


# Ключ документа в таблице documents → как искать изменяющие его акты.
WATCHED_LAWS: dict[str, WatchedLaw] = {
    "zozpp": WatchedLaw(
        "О защите прав потребителей",
        re.compile(r"Закона?\s+Российской\s+Федерации\s*[«\"„]О защите прав потребителей"),
    ),
}


class _Item(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    eo_number: str = Field(alias="eoNumber")
    complex_name: str = Field(alias="complexName")
    publish_date: datetime = Field(alias="publishDateShort")


class _Page(BaseModel):
    items: list[_Item]
    pages_total: int = Field(alias="pagesTotalCount")


@dataclass(frozen=True, slots=True)
class PublishedAct:
    """Опубликованный акт, затрагивающий документ.

    Attributes:
        eo_number: Номер электронного опубликования.
        title: Название акта одной строкой.
        kind: Федеральный закон, решение суда или иное.
        published_at: Дата опубликования.
        articles: Номера статей документа, упомянутые в названии.
    """

    eo_number: str
    title: str
    kind: ActKind
    published_at: date
    articles: list[str]

    @property
    def url(self) -> str:
        """Страница акта на портале опубликования."""
        return f"http://publication.pravo.gov.ru/document/{self.eo_number}"


def act_kind(title: str) -> ActKind:
    """Определяет вид акта по названию."""
    if title.startswith("Федеральный закон"):
        return "law"
    if "Конституционного Суда" in title or "Верховного Суда" in title:
        return "court"
    return "other"


def affected_articles(title: str, law: WatchedLaw) -> list[str]:
    """Извлекает из названия акта номера статей отслеживаемого документа.

    Статьи документа перечисляются перед его упоминанием («пунктов 1 и 6 статьи 13
    Закона … "О защите прав потребителей"»), поэтому берётся текст до упоминания и после
    последнего упоминания другого закона или кодекса — их статьи сюда не относятся.

    Args:
        title: Название акта.
        law: Отслеживаемый документ.

    Returns:
        Номера статей без повторов в порядке упоминания, через точку («26.1»).
    """
    mention = law.mention.search(title)
    if mention is None:
        return []
    scope = title[: mention.start()]
    others = list(_OTHER_ACT_RE.finditer(scope))
    if others:
        scope = scope[others[-1].end() :]
    numbers = [
        number.replace("-", ".")
        for match in _ARTICLES_RE.finditer(scope)
        for number in _NUMBER_RE.findall(match.group(1))
    ]
    return list(dict.fromkeys(numbers))


def relevant_acts(items: list[_Item], law: WatchedLaw, published_from: date) -> list[PublishedAct]:
    """Оставляет федеральные акты не старше даты, в названии которых упомянут документ.

    Дата проверяется здесь: портал фильтр PublishDateFrom не применяет.
    """
    acts = []
    for item in items:
        title = " ".join(item.complex_name.split())
        if (
            item.eo_number.startswith(_FEDERAL_PREFIX)
            and item.publish_date.date() >= published_from
            and law.mention.search(title)
        ):
            acts.append(
                PublishedAct(
                    eo_number=item.eo_number,
                    title=title,
                    kind=act_kind(title),
                    published_at=item.publish_date.date(),
                    articles=affected_articles(title, law),
                )
            )
    return acts


class PublicationClient:
    """Клиент открытого API портала официального опубликования."""

    def __init__(self, client: httpx.AsyncClient, base_url: str, max_pages: int = 5) -> None:
        """Создаёт клиент.

        Args:
            client: HTTP-клиент.
            base_url: Адрес портала.
            max_pages: Предел страниц выдачи за одну проверку (защита от лишней нагрузки).
        """
        self._client = client
        self._url = base_url.rstrip("/") + "/api/Documents"
        self._max_pages = max_pages

    async def find_changes(self, law: WatchedLaw, published_from: date) -> list[PublishedAct]:
        """Ищет акты, опубликованные начиная с даты и упоминающие документ.

        Args:
            law: Что искать.
            published_from: Дата, с которой учитывать публикации.

        Returns:
            Подходящие акты от новых к старым.

        Raises:
            httpx.HTTPError: Портал недоступен или вернул ошибку.
            pydantic.ValidationError: Портал вернул ответ неожиданного формата.
        """
        acts: list[PublishedAct] = []
        for page in range(1, self._max_pages + 1):
            response = await self._client.get(
                self._url,
                params={
                    "Name": law.search_name,
                    "PublishDateFrom": f"{published_from.isoformat()}T00:00:00",
                    "PageSize": _PAGE_SIZE,
                    "Index": page,
                    "SortedBy": _SORT_BY_PUBLISH_DATE,
                    "SortDestination": 1,
                },
                timeout=60,
            )
            response.raise_for_status()
            result = _Page.model_validate(response.json())
            acts += relevant_acts(result.items, law, published_from)
            if page >= result.pages_total:
                break
        return acts
