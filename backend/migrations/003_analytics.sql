-- Роль администратора и служебные метрики консультаций для дашборда.
-- Тексты вопросов в аналитику не попадают: дашборд читает только эти поля.
BEGIN;
ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Поля nullable: консультации, созданные до миграции, метрик не имеют.
ALTER TABLE consultations
    ADD COLUMN IF NOT EXISTS refusal_reason text
        CHECK (refusal_reason IN ('no_context', 'model_refused', 'no_citations', 'bad_citation')),
    ADD COLUMN IF NOT EXISTS latency_ms integer CHECK (latency_ms >= 0),
    ADD COLUMN IF NOT EXISTS model_name text,
    ADD COLUMN IF NOT EXISTS top_score real,
    ADD COLUMN IF NOT EXISTS cited_articles text[];

CREATE INDEX IF NOT EXISTS consultations_created_idx ON consultations (created_at);
COMMIT;
