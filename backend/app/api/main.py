"""Точка входа локального HTTP API."""

import asyncio
import json
import logging
import secrets
import time
from collections.abc import AsyncIterator
from contextlib import aclosing, asynccontextmanager
from datetime import date, datetime
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import Cookie, Depends, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import create_engine, create_session_factory
from app.llm.ollama import OllamaClient
from app.rag.embedder import EmbeddingError, OllamaEmbedder
from app.rag.publications import PublicationClient
from app.rag.retriever import VectorRetriever
from app.repositories import consultations as repo
from app.repositories import documents as documents_repo
from app.repositories.consultations import Account, Metrics
from app.schemas.analytics import AdminStats
from app.schemas.claims import ClaimDraft, ClaimForm, DocxRequest
from app.schemas.consultations import Consultation, Credentials, Identity, Question, Vote
from app.schemas.documents import AmendmentDecision, DocumentState, EditionUpload
from app.services.analytics import STATS_TIMEZONE, collect_stats
from app.services.auth import hash_password, matches, token_digest
from app.services.claims import draft_claim, render_docx, search_query
from app.services.consultations import (
    Outcome,
    answer_question,
    build_prompt,
    ground_answer,
    is_foreign,
    refusal,
    select_context,
)
from app.services.updates import (
    EditionRejected,
    apply_edition,
    check_all,
    check_document,
    document_state,
    prepare_edition,
)

settings = get_settings()
engine = create_engine(settings.database_url)
factory = create_session_factory(engine)
logger = logging.getLogger(__name__)


async def watch_documents(interval_hours: float) -> None:
    """Периодически ищет изменения документов на портале опубликования."""
    # Пауза перед первой проверкой: при частых перезапусках (--reload) портал не дёргается
    # на каждый старт, а запуск API не ждёт внешний сервис.
    await asyncio.sleep(60)
    while True:
        try:
            async with httpx.AsyncClient() as client:
                await check_all(factory, PublicationClient(client, settings.publication_base_url))
        except Exception:
            # Фоновая проверка не должна останавливать API: ошибка логируется, цикл идёт дальше.
            logger.exception("document_watch_failed")
        await asyncio.sleep(interval_hours * 3600)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Запускает фоновую проверку документов и освобождает подключения при остановке."""
    configure_logging()
    watcher = None
    if settings.update_check_hours > 0:
        watcher = asyncio.create_task(watch_documents(settings.update_check_hours))
    try:
        yield
    finally:
        if watcher:
            watcher.cancel()
        await engine.dispose()


app = FastAPI(title="ПотребКонсульт", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)


async def database() -> AsyncIterator[AsyncSession]:
    """Выдаёт сессию на один запрос."""
    async with factory() as db:
        yield db


Database = Annotated[AsyncSession, Depends(database)]


def sessions() -> async_sessionmaker[AsyncSession]:
    """Фабрика сессий для работы после отправки заголовков ответа (потоковые маршруты)."""
    return factory


Sessions = Annotated[async_sessionmaker[AsyncSession], Depends(sessions)]
DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _embedder(client: httpx.AsyncClient) -> OllamaEmbedder:
    """Эмбеддер BGE-M3 из настроек."""
    return OllamaEmbedder(
        client,
        settings.ollama_base_url,
        settings.embedding_model,
        settings.embedding_timeout_seconds,
    )


def _rag(client: httpx.AsyncClient) -> tuple[VectorRetriever, OllamaClient]:
    """Поисковик и модель поверх одного HTTP-клиента."""
    return VectorRetriever(factory, _embedder(client)), OllamaClient(
        client, settings.ollama_base_url, settings.chat_model
    )


Ticket = Annotated[str | None, Cookie(alias="pk_session")]


async def identity(db: Database, ticket: Ticket = None) -> Account:
    """Проверяет срок и подлинность сессионного токена."""
    owner = await repo.session_owner(db, token_digest(ticket)) if ticket else None
    if owner is None:
        raise HTTPException(401, "Войдите в аккаунт")
    return owner


Owner = Annotated[Account, Depends(identity)]


async def administrator(owner: Owner) -> Account:
    """Пропускает только пользователей с ролью admin."""
    if owner.role != "admin":
        raise HTTPException(403, "Недостаточно прав")
    return owner


Admin = Annotated[Account, Depends(administrator)]


async def _session(db: AsyncSession, response: Response, account: Account) -> Identity:
    token = secrets.token_urlsafe(32)
    await repo.open_session(db, account.id, token_digest(token))
    response.set_cookie(
        "pk_session", token, httponly=True, samesite="strict", max_age=604800, path="/api"
    )
    return Identity(username=account.username, role=account.role)


@app.post("/api/auth/register", status_code=201)
async def register(data: Credentials, db: Database, response: Response) -> Identity:
    """Регистрирует пользователя и открывает сессию."""
    name = data.username.lower()
    key = await repo.register(db, name, await run_in_threadpool(hash_password, data.password))
    if key is None:
        raise HTTPException(409, "Имя пользователя занято")
    return await _session(db, response, Account(key, name, "user"))


@app.post("/api/auth/login")
async def login(data: Credentials, db: Database, response: Response) -> Identity:
    """Открывает сессию по паролю."""
    name = data.username.lower()
    account = await repo.credentials(db, name)
    if not account or not await run_in_threadpool(matches, data.password, account[1]):
        raise HTTPException(401, "Неверное имя или пароль")
    return await _session(db, response, account[0])


@app.get("/api/auth/me")
async def me(owner: Owner) -> Identity:
    """Возвращает имя владельца сессии."""
    return Identity(username=owner.username, role=owner.role)


@app.post("/api/auth/logout", status_code=204)
async def logout(db: Database, response: Response, ticket: Ticket = None) -> None:
    """Завершает сессию."""
    if ticket:
        await repo.close_session(db, token_digest(ticket))
    response.delete_cookie("pk_session", path="/api")


@app.get("/api/consultations")
async def history(db: Database, owner: Owner) -> list[Consultation]:
    """Читает личную историю."""
    return await repo.history(db, owner.id)


@app.post("/api/consultations", status_code=201)
async def ask(data: Question, db: Database, owner: Owner) -> Consultation:
    """Ищет правовые основания и сохраняет консультацию."""
    async with httpx.AsyncClient() as client:
        retriever, llm = _rag(client)
        started = time.perf_counter()
        try:
            chunks = await retriever.retrieve(data.question)
            outcome = await answer_question(
                data.question, chunks, llm, settings.relevance_threshold
            )
        except (EmbeddingError, httpx.HTTPError, ValidationError) as exc:
            logger.warning("model_unavailable")
            raise HTTPException(503, "Сервис модели недоступен. Повторите позже.") from exc
    return await _store(db, owner.id, data.question, outcome, started)


async def _store(
    db: AsyncSession, owner: UUID, question: str, outcome: Outcome, started: float
) -> Consultation:
    """Сохраняет консультацию вместе с метриками для дашборда."""
    metrics = Metrics(
        latency_ms=round((time.perf_counter() - started) * 1000),
        model_name=settings.chat_model,
        top_score=outcome.top_score,
        cited_articles=outcome.cited_articles,
    )
    logger.info(
        "consultation_processed",
        extra={
            "question_length": len(question),
            "latency_ms": metrics.latency_ms,
            "refusal_reason": outcome.answer.refusal_reason,
        },
    )
    return await repo.save(db, owner, question, outcome.answer, metrics)


def _sse(event: str, data: object) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.post("/api/consultations/stream")
async def ask_stream(data: Question, owner: Owner, db_sessions: Sessions) -> StreamingResponse:
    """Отвечает потоком SSE: token… → done с сохранённой консультацией или error.

    Поиск выполняется до начала потока, поэтому его сбой — обычный HTTP 503. Ссылки
    проверяются после генерации: при неудаче событие done приносит отказ, и клиент
    заменяет показанный текст. Если клиент отключился, генерация прерывается
    и консультация не сохраняется.
    """
    started = time.perf_counter()
    async with httpx.AsyncClient() as client:
        try:
            chunks = await _rag(client)[0].retrieve(data.question)
        except (EmbeddingError, httpx.HTTPError) as exc:
            logger.warning("model_unavailable")
            raise HTTPException(503, "Сервис модели недоступен. Повторите позже.") from exc
    top_score = max((chunk.score for chunk in chunks), default=None)
    context = select_context(chunks, settings.relevance_threshold)

    async def events() -> AsyncIterator[str]:
        outcome = Outcome(refusal("no_context"), top_score, [])
        if context:
            reply, drifted = "", False
            async with httpx.AsyncClient() as client:
                llm = _rag(client)[1]
                try:
                    for retry in (False, True):
                        reply, drifted = "", False
                        prompt = build_prompt(data.question, context, retry)
                        # aclosing закрывает поток сразу при выходе из цикла — Ollama
                        # прекращает генерацию, а не дописывает ответ в фоне.
                        async with aclosing(llm.stream(prompt)) as tokens:
                            async for token in tokens:
                                if is_foreign(token):
                                    drifted = True
                                    break
                                reply += token
                                yield _sse("token", {"text": token})
                        if not drifted:
                            break
                        logger.warning("answer_wrong_language", extra={"retry": retry})
                        yield _sse("reset", {})
                except (httpx.HTTPError, ValidationError, ValueError):
                    logger.warning("model_unavailable")
                    yield _sse("error", {"message": "Сервис модели недоступен. Повторите позже."})
                    return
            if drifted:
                outcome = Outcome(refusal("wrong_language"), top_score, [])
            else:
                answer, articles = ground_answer(reply, context)
                outcome = Outcome(answer, top_score, articles)
        async with db_sessions() as db:
            item = await _store(db, owner.id, data.question, outcome, started)
        yield _sse("done", item.model_dump(mode="json"))

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.patch("/api/consultations/{key}", status_code=204)
async def vote(key: UUID, data: Vote, db: Database, owner: Owner) -> None:
    """Сохраняет оценку ответа."""
    if not await repo.vote(db, owner.id, key, data):
        raise HTTPException(404, "Консультация не найдена")


@app.delete("/api/consultations/{key}", status_code=204)
async def remove(key: UUID, db: Database, owner: Owner) -> None:
    """Удаляет консультацию владельца."""
    if not await repo.remove(db, owner.id, key):
        raise HTTPException(404, "Консультация не найдена")


@app.get("/api/admin/stats")
async def stats(
    db: Database, _: Admin, days: Annotated[int, Query(ge=1, le=365)] = 30
) -> AdminStats:
    """Возвращает агрегированную статистику за последние days суток."""
    today = datetime.now(ZoneInfo(STATS_TIMEZONE)).date()
    return await collect_stats(db, days, settings.relevance_threshold, today)


@app.post("/api/claims/draft")
async def claim_draft(data: ClaimForm, _: Owner) -> ClaimDraft:
    """Составляет черновик претензии; данные формы не сохраняются."""
    started = time.perf_counter()
    async with httpx.AsyncClient() as client:
        retriever, llm = _rag(client)
        try:
            chunks = await retriever.retrieve(search_query(data))
            draft = await draft_claim(data, chunks, llm, settings.relevance_threshold)
        except (EmbeddingError, httpx.HTTPError, ValidationError) as exc:
            logger.warning("model_unavailable")
            raise HTTPException(503, "Сервис модели недоступен. Повторите позже.") from exc
    logger.info(
        "claim_drafted",
        extra={
            "demand": data.demand,
            "problem_length": len(data.problem),
            "justification_generated": draft.justification_generated,
            "latency_ms": round((time.perf_counter() - started) * 1000),
        },
    )
    return draft


@app.post("/api/claims/docx")
async def claim_docx(data: DocxRequest, _: Owner) -> Response:
    """Возвращает претензию файлом Word."""
    content = await run_in_threadpool(render_docx, data.text)
    filename = f"pretenziya_{date.today().isoformat()}.docx"
    return Response(
        content,
        media_type=DOCX_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def _document(db: AsyncSession, key: str) -> DocumentState:
    row = await documents_repo.document(db, key)
    if row is None:
        raise HTTPException(404, "Документ не найден")
    return await document_state(db, row)


@app.get("/api/admin/documents")
async def admin_documents(db: Database, _: Admin) -> list[DocumentState]:
    """Документы базы знаний, найденные изменения и ожидающие редакции."""
    return [await document_state(db, row) for row in await documents_repo.documents(db)]


@app.post("/api/admin/documents/{key}/check")
async def admin_check(key: str, db: Database, _: Admin) -> DocumentState:
    """Немедленно ищет изменения документа на портале опубликования."""
    async with httpx.AsyncClient() as client:
        try:
            await check_document(db, PublicationClient(client, settings.publication_base_url), key)
        except LookupError as exc:
            raise HTTPException(404, "Для документа не настроен поиск изменений") from exc
        except ConnectionError as exc:
            raise HTTPException(503, str(exc)) from exc
    return await _document(db, key)


@app.patch("/api/admin/amendments/{amendment_id}", status_code=204)
async def admin_amendment(
    amendment_id: UUID, data: AmendmentDecision, db: Database, _: Admin
) -> None:
    """Скрывает найденный акт или возвращает его в работу."""
    if not await documents_repo.set_amendment_status(db, amendment_id, data.status):
        raise HTTPException(404, "Изменение не найдено")
    await db.commit()


@app.post("/api/admin/documents/{key}/editions")
async def admin_upload_edition(
    key: str, data: EditionUpload, db: Database, _: Admin
) -> DocumentState:
    """Сравнивает загруженную редакцию с действующей и сохраняет её на проверку."""
    async with httpx.AsyncClient() as client:
        llm = _rag(client)[1]
        try:
            return await prepare_edition(db, key, data, llm)
        except LookupError as exc:
            raise HTTPException(404, "Документ не найден") from exc
        except EditionRejected as exc:
            raise HTTPException(422, " ".join(exc.problems)) from exc


@app.post("/api/admin/editions/{edition_id}/apply")
async def admin_apply_edition(edition_id: UUID, db: Database, _: Admin) -> DocumentState:
    """Переиндексирует документ по проверенной редакции."""
    async with httpx.AsyncClient() as client:
        try:
            key = await apply_edition(
                db, factory, _embedder(client), edition_id, settings.embedding_batch_size
            )
        except LookupError as exc:
            raise HTTPException(404, "Редакция не найдена или уже обработана") from exc
        except (EmbeddingError, httpx.HTTPError) as exc:
            raise HTTPException(503, "Сервис эмбеддингов недоступен. Повторите позже.") from exc
    return await _document(db, key)


@app.post("/api/admin/editions/{edition_id}/reject", status_code=204)
async def admin_reject_edition(edition_id: UUID, db: Database, _: Admin) -> None:
    """Отклоняет загруженную редакцию."""
    if not await documents_repo.decide_edition(db, edition_id, "rejected"):
        raise HTTPException(404, "Редакция не найдена или уже обработана")
    await db.commit()
