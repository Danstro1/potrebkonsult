# Runbook: запуск и выкатка «ПотребКонсульт» на Windows-ПК

Инструкция для AI-агента (Codex, Claude Code) и для человека. Выполняй шаги по порядку,
после каждого шага сверяй результат с «Ожидаемо». Если результат другой — остановись,
найди причину по таблице в конце и только потом продолжай. Не пропускай проверки.

## 0. Контекст

- ОС: Windows, оболочка PowerShell. Корень проекта — папка с этим файлом.
- Железо: NVIDIA RTX 3070 Ti (8 ГБ VRAM). Модель чата — `qwen3:8b` (5,2 ГБ) или `qwen2.5:7b`;
  `qwen3.5:9b` вместе с `bge-m3` в 8 ГБ не помещается и будет медленной.
- Нужны: Docker Desktop (Linux-контейнеры), Python 3.11, Node.js 22+, Ollama, git.
- Архитектура и правила кода — `AGENTS.md`, API — `hw5/backend_documentation.md`, общее — `README.md`.

## Запреты (без явного разрешения пользователя)

- Не удалять контейнеры и тома Docker (`docker rm`, `docker volume rm`, `docker compose down -v`):
  в томе PostgreSQL лежат проиндексированный закон и история пользователей.
- Не коммитить и не выводить в лог содержимое `.env` (там пароль БД). Репозиторий публичный.
- Не делать `git push`, `--force`, не менять глобальный `git config` — сначала показать пользователю
  `git status` и текст коммита и получить подтверждение.
- Не менять код приложения ради запуска. Если без правки кода не обойтись — описать проблему пользователю.

## 1. Проверка окружения

```powershell
docker info --format "{{.OSType}}"
py -3.11 --version
node --version
ollama --version
git --version
```

Ожидаемо: `linux`, Python 3.11.x, Node v22+ — без ошибок.
Если `docker info` пишет про `dockerDesktopLinuxEngine` — запусти Docker Desktop и дождись «Engine running».
`OSType: windows` → в трее Docker: «Switch to Linux containers».

## 2. Файл `.env`

Если `.env` нет: `Copy-Item .env.example .env` и задай свой пароль вместо `change-me`
(в `POSTGRES_PASSWORD`, `DATABASE_URL`, `TEST_DATABASE_URL` — одинаковый).
Если БД уже существует (см. шаг 3), пароль должен совпадать с паролем этой БД — возьми `.env` из прежней папки проекта.

Обязательные значения (поправь, если отличаются):

```
RELEVANCE_THRESHOLD=0.45
CHAT_MODEL=qwen3:8b
```

Сохраняй `.env` в UTF-8 без BOM. Порт БД по умолчанию 5432; если занят — `POSTGRES_PORT` и порт в URL.
Необязательные: `UPDATE_CHECK_HOURS` (по умолчанию 24, 0 — не проверять портал опубликования),
`PUBLICATION_BASE_URL`.

## 3. База данных

Определи, есть ли контейнер с прошлых запусков:

```powershell
docker ps -a --filter "name=potreb-pg" --format "{{.Names}} {{.Status}}"
```

**Вариант А — контейнер `potreb-pg` есть** (обычный случай). Используй его, а не `docker compose up`:
compose из этой папки создаст конфликт имён «container name /potreb-pg is already in use».

```powershell
docker start potreb-pg
docker cp backend\migrations potreb-pg:/tmp/migrations
docker exec potreb-pg psql -U potreb -d potrebkonsult -v ON_ERROR_STOP=1 -f /tmp/migrations/003_analytics.sql -f /tmp/migrations/004_feedback.sql -f /tmp/migrations/005_document_updates.sql -f /tmp/migrations/006_wrong_language.sql
```

**Вариант Б — контейнера нет.** Новая БД сама применит все миграции при первом старте:

```powershell
docker compose up -d --wait db
docker cp backend\migrations potreb-pg:/tmp/migrations
```

Миграции идемпотентны, повторный прогон безопасен. Если `/tmp/migrations` в контейнере уже был,
`docker cp` положит файлы во вложенную папку — тогда сначала `docker exec potreb-pg rm -rf /tmp/migrations`.
Проверка в обоих вариантах:

```powershell
docker exec potreb-pg psql -U potreb -d potrebkonsult -c "\dt"
docker exec potreb-pg psql -U potreb -d potrebkonsult -c "select key, edition_date, chunks_count from documents"
```

Ожидаемо: таблицы `accounts, chunks, consultations, document_amendments, document_editions, documents, sessions`;
в `documents` строка `zozpp | 2025-12-28 | 130`. Если документов нет — индексация на шаге 5.

Тестовая БД (нужна только для интеграционных тестов на шаге 7):

```powershell
docker exec potreb-pg createdb -U potreb potrebkonsult_test
docker exec potreb-pg psql -U potreb -d potrebkonsult_test -v ON_ERROR_STOP=1 -f /tmp/migrations/001_create_documents_and_chunks.sql -f /tmp/migrations/002_consultations.sql -f /tmp/migrations/003_analytics.sql -f /tmp/migrations/004_feedback.sql -f /tmp/migrations/005_document_updates.sql -f /tmp/migrations/006_wrong_language.sql
```

Если `createdb` ответил «already exists» — БД уже есть, просто примени миграции второй командой.

## 4. Модели Ollama

```powershell
ollama pull bge-m3
ollama pull qwen3:8b
ollama list
```

Ожидаемо: в списке `bge-m3` и модель из `CHAT_MODEL`.

## 5. Backend

```powershell
cd backend
if (!(Test-Path .venv)) { py -3.11 -m venv .venv }
.\.venv\Scripts\python -m pip install -e ".[dev]"
```

Ожидаемо: без ошибок; среди пакетов `python-docx 1.2.0`.

Только если на шаге 3 в `documents` пусто:

```powershell
.\.venv\Scripts\python -m app.rag.indexer --file ../data/zozpp_2025-12-28.txt --key zozpp --title "Закон РФ «О защите прав потребителей»" --edition-date 2025-12-28
```

Ожидаемо: в последней строке лога `index_document_done` и `"chunks_count": 130`.

Запуск API (держи окно открытым):

```powershell
$env:NO_PROXY = "localhost,127.0.0.1"
.\.venv\Scripts\python -m uvicorn app.api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

`NO_PROXY` обязателен, если в системе задан `HTTP_PROXY`: иначе запросы к Ollama уходят в прокси
и любой вопрос заканчивается 503. Ожидаемо: `Application startup complete`, страница http://127.0.0.1:8000/docs открывается.

## 6. Frontend

В новом окне PowerShell из корня проекта:

```powershell
cd frontend
npm ci
npm run dev
```

Ожидаемо: `Local: http://localhost:5173/`. Vite проксирует `/api` на `127.0.0.1:8000`.

Режим, близкий к боевому (собранные файлы вместо dev-сервера, тот же прокси):

```powershell
npm run build
npx vite preview --port 5173
```

## 7. Проверки

Автотесты (API можно не останавливать):

```powershell
cd backend
$env:NO_PROXY = "localhost,127.0.0.1"
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\ruff check .
.\.venv\Scripts\python -m mypy --strict app tests
cd ..\frontend
npm test
npm run build
```

Ожидаемо: backend — `102 passed` (без тестовой БД интеграционные тесты помечаются skipped — это не ошибка),
ruff и mypy без замечаний; frontend — `25 passed`, сборка без ошибок.

Ручная проверка в браузере на http://localhost:5173:

1. Зарегистрировать пользователя (имя латиницей, пароль от 10 символов).
2. Выдать ему роль администратора:
   `cd backend; .\.venv\Scripts\python -m app.cli.grant_admin --username <имя>` → в логе `role_changed`. Обновить страницу (F5).
3. Вопрос «Купил телефон, через 10 дней он сломался. Могу ли я вернуть деньги?» — текст появляется по частям,
   в источниках ст. 18 или соседние; ссылки `[1]` кликабельны.
4. Вопрос «Как приготовить борщ на шесть человек?» — отказ «В базе нет точного ответа…», без источников.
5. «Не помогло» → причина → «Отправить отзыв» → «Спасибо, отзыв сохранён».
6. «Черновик претензии» → заполнить форму → «Составить претензию» → «Скачать .docx» — файл открывается в Word.
7. «Администрирование» → «Аналитика»: консультации и отказы за сегодня. «База знаний» → «Проверить сейчас»:
   найдутся акты после 28.12.2025 (ФЗ № 266-ФЗ по ст. 6 и постановления КС). Если портал недоступен —
   «Последняя проверка не удалась», остальное работает.

## 8. Публикация в GitHub

Репозиторий: https://github.com/Danstro1/potrebkonsult (публичный, ветка `main`).
Если в папке нет `.git` (проект распакован из архива), работай в отдельном клоне:

```powershell
cd $HOME\Desktop
git clone https://github.com/Danstro1/potrebkonsult.git potrebkonsult-git
robocopy <папка-проекта> potrebkonsult-git /E /XD .git .venv node_modules dist .idea __pycache__ .pytest_cache .mypy_cache .ruff_cache /XF .env
cd potrebkonsult-git
git status
```

`robocopy` с кодом выхода 1–3 — успех. Перед коммитом убедись, что в `git status` нет `.env`, `.venv`, `node_modules`, `dist`.
Покажи пользователю `git status` и текст коммита, дождись подтверждения, затем:

```powershell
git add -A
git commit -m "feat: аналитика, отзывы, претензии в .docx, отслеживание изменений закона, стриминг"
git push
```

## 9. Повседневный запуск

```powershell
docker start potreb-pg
# окно 1
cd backend; $env:NO_PROXY = "localhost,127.0.0.1"; .\.venv\Scripts\python -m uvicorn app.api.main:app --host 127.0.0.1 --port 8000 --no-access-log
# окно 2
cd frontend; npm run dev
```

### Если порты 5173 и 8000 заняты прежней версией

Для копии с рабочего стола можно использовать порты 5174 и 8001.
Сначала запусти Docker Desktop и проверь состояние базы:

```powershell
docker info --format "{{.OSType}}"
docker start potreb-pg
ollama list
```

Ожидаемо: Docker сообщает `linux`, а Ollama показывает `bge-m3` и модель из `CHAT_MODEL`.
Если Docker Desktop открыт, но Linux-движок не отвечает, перезапусти Docker Desktop.
Если зависла и WSL, сохрани работу во всех дистрибутивах, выйди из Docker Desktop,
выполни `wsl --shutdown` и снова запусти Docker Desktop.

Если контейнер отсутствует, но остался том `potrebkonsult_pgdata`, возьми настройки
подключения из прежнего `.env` и выполни из корня проекта
`docker compose -p potrebkonsult up -d --wait db`. Затем примени миграции и проверь
документы по шагу 3.

В первом окне PowerShell из корня проекта:

```powershell
cd backend
$env:NO_PROXY = "localhost,127.0.0.1"
.\.venv\Scripts\python -m uvicorn app.api.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

Во втором окне из корня проекта запусти Vite с прокси на порт 8001:

```powershell
cd frontend
@'
import { createServer } from "vite"
const server = await createServer({
  server: {
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8001" }
  }
})
await server.listen()
server.printUrls()
'@ | node --input-type=module
```

Открой http://127.0.0.1:5174/. Документация API доступна на http://127.0.0.1:8001/docs.

## Публичный сервер — не выполнять без решения пользователя

Текущая конфигурация рассчитана на локальную машину: cookie без `Secure`, CORS только на `localhost:5173`,
HTTP без TLS, ограничения частоты запросов нет. Для сервера нужно решить и согласовать с пользователем:
домен и HTTPS (обратный прокси nginx/Caddy с `X-Accel-Buffering: no` для SSE), `Secure` cookie и CORS
для домена, хранение БД и требования 152-ФЗ (открытый вопрос в ТЗ), GPU для Ollama на сервере,
ограничение частоты запросов. Это изменения кода — делать отдельной задачей.

## Неполадки

| Симптом | Причина и решение |
|---|---|
| `open //./pipe/dockerDesktopLinuxEngine` | Docker Desktop не запущен — запустить, дождаться «Engine running» |
| `container name "/potreb-pg" is already in use` | контейнер с прошлых запусков: вариант А шага 3, `docker start potreb-pg` |
| `password authentication failed` | пароль в `.env` не совпадает с паролем существующей БД — взять прежний `.env` |
| `column ... does not exist`, `relation document_amendments does not exist` | не применены миграции 003–005 (шаг 3) |
| `ModuleNotFoundError: No module named 'docx'` | не выполнен `pip install -e ".[dev]"` (шаг 5) |
| Каждый вопрос → 503 «Сервис модели недоступен» | Ollama не запущена, модель из `CHAT_MODEL` не скачана, или не задан `NO_PROXY` |
| Ответ идёт минутами | модель не помещается в VRAM — `CHAT_MODEL=qwen3:8b` или `qwen2.5:7b`, перезапустить API |
| Вопрос про навязанную страховку получает отказ | в `.env` осталось `RELEVANCE_THRESHOLD=0.5` |
| «Недостаточно прав» на `/admin` | роль не выдана этому пользователю или страница не обновлена |
| Интеграционные тесты `skipped` | нет `TEST_DATABASE_URL` или тестовой БД — шаг 3, «Тестовая БД» |
