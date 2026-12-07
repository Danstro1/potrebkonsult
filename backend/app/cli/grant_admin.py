"""Выдача и снятие роли администратора.

Запуск из папки backend:
    python -m app.cli.grant_admin --username ivan
    python -m app.cli.grant_admin --username ivan --revoke
"""

import argparse
import asyncio
import logging
import sys
from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import create_engine, create_session_factory
from app.repositories.consultations import set_role
from app.schemas.consultations import Role

logger = logging.getLogger(__name__)


async def run(
    session_factory: async_sessionmaker[AsyncSession], username: str, revoke: bool
) -> bool:
    """Назначает пользователю роль admin или возвращает роль user.

    Args:
        session_factory: Фабрика сессий БД.
        username: Имя пользователя (регистр не важен, как при входе).
        revoke: True — снять роль администратора.

    Returns:
        False, если пользователь не найден.
    """
    role: Role = "user" if revoke else "admin"
    async with session_factory() as db:
        found = await set_role(db, username.strip().lower(), role)
    if found:
        logger.info("role_changed", extra={"role": role})
    else:
        logger.error("role_change_user_not_found")
    return found


async def _main(args: argparse.Namespace) -> bool:
    engine = create_engine(get_settings().database_url)
    try:
        return await run(create_session_factory(engine), args.username, args.revoke)
    finally:
        await engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    """Точка входа CLI; код возврата 1, если пользователь не найден.

    Args:
        argv: Аргументы командной строки (по умолчанию — sys.argv).
    """
    parser = argparse.ArgumentParser(description="Роль администратора")
    parser.add_argument("--username", required=True)
    parser.add_argument("--revoke", action="store_true", help="Снять роль администратора")
    configure_logging()
    if not asyncio.run(_main(parser.parse_args(argv))):
        sys.exit(1)


if __name__ == "__main__":
    main()
