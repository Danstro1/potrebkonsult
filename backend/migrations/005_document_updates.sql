-- Отслеживание изменений документов базы знаний.
BEGIN;
ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS checked_at timestamptz,
    ADD COLUMN IF NOT EXISTS check_error text;

-- Официально опубликованные акты, затрагивающие документ (портал publication.pravo.gov.ru).
CREATE TABLE IF NOT EXISTS document_amendments (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id  uuid NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    eo_number    text NOT NULL,
    title        text NOT NULL,
    kind         text NOT NULL CHECK (kind IN ('law', 'court', 'other')),
    published_at date NOT NULL,
    articles     text[] NOT NULL DEFAULT '{}',
    -- new — ждёт внимания; applied — учтён новой редакцией; dismissed — скрыт администратором.
    status       text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'applied', 'dismissed')),
    found_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (document_id, eo_number)
);

-- Загруженная администратором редакция, ожидающая решения.
CREATE TABLE IF NOT EXISTS document_editions (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id  uuid NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    edition_date date NOT NULL,
    content      text NOT NULL,
    diff         jsonb NOT NULL,
    status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'rejected')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    decided_at   timestamptz
);
CREATE INDEX IF NOT EXISTS document_editions_pending_idx
    ON document_editions (document_id) WHERE status = 'pending';
COMMIT;
