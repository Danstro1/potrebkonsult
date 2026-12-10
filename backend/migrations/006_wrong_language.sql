-- Новая причина отказа: модель ответила не на русском (Qwen иногда переходит на китайский).
BEGIN;
ALTER TABLE consultations DROP CONSTRAINT IF EXISTS consultations_refusal_reason_check;
ALTER TABLE consultations ADD CONSTRAINT consultations_refusal_reason_check
    CHECK (refusal_reason IN ('no_context', 'model_refused', 'no_citations', 'bad_citation', 'wrong_language'));
COMMIT;
