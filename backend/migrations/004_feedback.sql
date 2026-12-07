-- Причина и комментарий к оценке «Не помогло».
BEGIN;
ALTER TABLE consultations
    ADD COLUMN IF NOT EXISTS feedback_reason text
        CHECK (feedback_reason IN ('off_topic', 'wrong', 'unclear', 'incomplete')),
    ADD COLUMN IF NOT EXISTS feedback_comment text CHECK (char_length(feedback_comment) <= 500),
    ADD COLUMN IF NOT EXISTS feedback_at timestamptz;
COMMIT;
