import json
from datetime import date, datetime
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.services.analytics import collect_stats, fill_buckets

TODAY = date(2026, 12, 7)


def test_fill_buckets_is_continuous_and_includes_threshold() -> None:
    buckets = fill_buckets({12: 2, 14: 1}, threshold=0.45)
    assert [(b.start, b.end, b.count) for b in buckets] == [
        (0.45, 0.5, 0),
        (0.5, 0.55, 0),
        (0.55, 0.6, 0),
        (0.6, 0.65, 2),
        (0.65, 0.7, 0),
        (0.7, 0.75, 1),
    ]


def test_fill_buckets_empty() -> None:
    assert fill_buckets({}, threshold=0.45) == []


async def _consultation(
    db: AsyncSession,
    owner: object,
    created_at: str,
    *,
    refusal: bool = False,
    reason: str | None = None,
    helpful: bool | None = None,
    latency: int | None = None,
    score: float | None = None,
    articles: list[str] | None = None,
) -> None:
    answer = {"text": "т", "refusal": refusal, "sources": []}
    await db.execute(
        text(
            "INSERT INTO consultations(account_id,question,answer,helpful,refusal_reason,"
            "latency_ms,model_name,top_score,cited_articles,created_at) VALUES (:owner,"
            "'вопрос',CAST(:answer AS jsonb),:helpful,:reason,:latency,:model,:score,"
            ":articles,:created)"
        ),
        {
            "owner": owner,
            "answer": json.dumps(answer),
            "helpful": helpful,
            "reason": reason,
            "latency": latency,
            "model": "qwen3.5:9b" if latency is not None else None,
            "score": score,
            "articles": articles,
            "created": datetime.fromisoformat(created_at),
        },
    )


@pytest.mark.anyio
async def test_collect_stats(session_factory: async_sessionmaker[AsyncSession]) -> None:
    async with session_factory() as db:
        await db.execute(text("DELETE FROM accounts"))
        insert = text("INSERT INTO accounts(username,password_hash) VALUES (:n,'h') RETURNING id")
        first = (await db.execute(insert, {"n": uuid4().hex})).scalar_one()
        second = (await db.execute(insert, {"n": uuid4().hex})).scalar_one()
        # 23:30 UTC 6 декабря — уже 7 декабря по Москве.
        await _consultation(
            db,
            first,
            "2026-12-06T23:30:00Z",
            helpful=True,
            latency=1000,
            score=0.61,
            articles=["18", "22"],
        )
        await _consultation(
            db,
            first,
            "2026-12-05T10:00:00Z",
            helpful=False,
            latency=3000,
            score=0.63,
            articles=["18"],
        )
        await _consultation(
            db,
            second,
            "2026-12-05T11:00:00Z",
            refusal=True,
            reason="no_context",
            latency=500,
            score=0.45,
        )
        await _consultation(db, second, "2026-12-04T09:00:00Z", refusal=True)
        await _consultation(db, second, "2026-11-01T09:00:00Z", latency=99999)
        # Проверочные вопросы администратора не должны попадать ни в одну метрику.
        admin = (await db.execute(insert, {"n": uuid4().hex})).scalar_one()
        await db.execute(text("UPDATE accounts SET role='admin' WHERE id=:id"), {"id": admin})
        await _consultation(
            db,
            admin,
            "2026-12-06T12:00:00Z",
            helpful=False,
            latency=90000,
            score=0.99,
            articles=["35"],
        )
        await _consultation(db, admin, "2026-12-05T12:00:00Z", refusal=True, reason="model_refused")
        await db.execute(
            text(
                "UPDATE consultations SET feedback_reason='wrong',feedback_comment='Сроки не те',"
                "feedback_at=now() WHERE helpful IS FALSE"
            )
        )
        await db.commit()

        stats = await collect_stats(db, days=7, threshold=0.45, today=TODAY)
        await db.execute(text("DELETE FROM accounts"))
        await db.commit()

    assert stats.consultations == 4
    assert stats.refusals == 2
    assert stats.refusal_rate == 0.5
    assert (stats.active_users, stats.total_users, stats.new_users) == (2, 2, 2)
    assert (stats.rated, stats.helpful, stats.helpful_rate) == (2, 1, 0.5)
    assert stats.with_metrics == 3
    assert stats.latency_p50_ms == 1000
    assert stats.latency_p95_ms == 2800
    by_day = {d.day.isoformat(): (d.consultations, d.refusals) for d in stats.daily}
    assert len(stats.daily) == 7
    assert by_day["2026-12-07"] == (1, 0)
    assert by_day["2026-12-05"] == (2, 1)
    assert by_day["2026-12-04"] == (1, 1)
    assert by_day["2026-12-01"] == (0, 0)
    reasons = [(r.label, r.count) for r in stats.refusal_reasons]
    assert reasons == [("no_context", 1), ("unknown", 1)]
    assert [(a.label, a.count) for a in stats.top_articles] == [("18", 2), ("22", 1)]
    assert [(m.label, m.count) for m in stats.models] == [("qwen3.5:9b", 3)]
    assert {(b.start, b.count) for b in stats.score_histogram if b.count} == {
        (0.45, 1),
        (0.6, 2),
    }
    assert [(f.label, f.count) for f in stats.feedback_reasons] == [("wrong", 1)]
    assert [(c.comment, c.reason) for c in stats.recent_comments] == [("Сроки не те", "wrong")]
