# ПотребКонсульт

Учебный ассистент по защите прав потребителей. Поиск использует BGE-M3 и PostgreSQL 16 с pgvector. Qwen получает вопрос и выдержки из базы и отвечает потоком. В карточке консультации можно прочесть источники, составить претензию с выгрузкой в .docx и оценить ответ с указанием причины. Администратор видит обезличенную статистику и следит за изменениями закона на портале официального опубликования.

Пошаговый запуск на Windows-ПК с проверками и разбором неполадок — [RUNBOOK.md](RUNBOOK.md).

## Быстрый показ ДЗ 4

В PowerShell из корня проекта:

```powershell
cd frontend
npm ci
npm run dev
```

Откройте http://localhost:5173/demo. Раскройте статью, поставьте оценку и откройте черновик. На узком экране источники располагаются ниже ответа. Демонстрация работает автономно. [Отчёт](hw4/development_report.md).

## Локальный стенд ДЗ 5

Нужны Docker Desktop с Linux-контейнерами, Python 3.11+, Node.js 22 и Ollama. PostgreSQL хранит данные в томе pgdata. Из корня проекта выполните:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Для новой установки задайте свой пароль в POSTGRES_PASSWORD и DATABASE_URL в .env. Если том уже существует, используйте пароль существующей базы. Следующие команды предполагают имена БД и пользователя из .env.example.

```powershell
docker compose up -d --wait db
docker compose exec db psql -U potreb -d potrebkonsult -v ON_ERROR_STOP=1 -f /migrations/001_create_documents_and_chunks.sql -f /migrations/002_consultations.sql -f /migrations/003_analytics.sql -f /migrations/004_feedback.sql -f /migrations/005_document_updates.sql
ollama pull bge-m3
ollama pull qwen3.5:9b
cd backend
if (!(Test-Path .venv)) { py -3.11 -m venv .venv }
.\.venv\Scripts\python -m pip install -e ".[dev]"
```

При первом запуске заполните базу из каталога backend, затем запустите API:

```powershell
.\.venv\Scripts\python -m app.rag.indexer --file ../data/zozpp_2025-12-28.txt --key zozpp --title "Закон РФ «О защите прав потребителей»" --edition-date 2025-12-28
.\.venv\Scripts\python -m uvicorn app.api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Запустите frontend в другом терминале по инструкции ДЗ 4. Откройте http://localhost:5173/, создайте аккаунт, задайте вопрос длиной от 10 до 2000 символов. После обновления страницы консультация останется в истории. [Архитектура, API и примеры](hw5/backend_documentation.md).

Миграции идемпотентны. Для уже существующей БД достаточно применить новые файлы 003–005 той же командой `psql`. Новая БД применяет все миграции при первом запуске контейнера. Если порт 5432 занят, задайте другой в `POSTGRES_PORT` и в строке подключения к БД.

Модель задаётся в `CHAT_MODEL`. Для видеокарты на 8 ГБ подойдёт `qwen2.5:7b` или `qwen3:8b`: `qwen3.5:9b` вместе с `bge-m3` в 8 ГБ не помещается целиком. Если в системе задан прокси (`HTTP_PROXY`), добавьте `NO_PROXY=localhost,127.0.0.1`, иначе запросы к Ollama уйдут в прокси.

## Администрирование

Роль администратора выдаётся из каталога backend после регистрации пользователя:

```powershell
.\.venv\Scripts\python -m app.cli.grant_admin --username ivan
.\.venv\Scripts\python -m app.cli.grant_admin --username ivan --revoke
```

В шапке появится ссылка «Администрирование»:

- «Аналитика» — консультации и отказы по дням, причины отказов, цитируемые статьи, сходство с порогом, время ответа, причины оценки «Не помогло» и комментарии. Тексты вопросов не показываются.
- «База знаний» — акты, изменяющие закон после даты редакции базы. Их раз в `UPDATE_CHECK_HOURS` часов (0 — отключить) и по кнопке ищет открытый API портала publication.pravo.gov.ru. Новую редакцию администратор загружает файлом. Система сравнивает статьи, модель кратко описывает изменения, а переиндексация выполняется только после подтверждения. Ответы, процитировавшие изменённые статьи, получают пометку в истории.

## Проверка

Из frontend выполните `npm test` и `npm run build`. Для интеграционных тестов нужна отдельная БД с именем, заканчивающимся на `_test`. Тесты очищают документы в этой БД. При первом запуске из корня:

```powershell
docker compose exec db createdb -U potreb potrebkonsult_test
docker compose exec db psql -U potreb -d potrebkonsult_test -v ON_ERROR_STOP=1 -f /migrations/001_create_documents_and_chunks.sql -f /migrations/002_consultations.sql -f /migrations/003_analytics.sql -f /migrations/004_feedback.sql -f /migrations/005_document_updates.sql
cd backend
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\ruff check .
.\.venv\Scripts\python -m mypy --strict app tests
```

Укажите TEST_DATABASE_URL в .env для тестовой БД. Пользовательские тексты и пароли в отчёты не включайте.
