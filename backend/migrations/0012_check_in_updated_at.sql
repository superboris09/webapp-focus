-- When a check-in was last edited.
-- Rows already stored were last known when they were created, so they keep that time.
-- The fill runs once. A time that is already written is left alone.

ALTER TABLE check_ins ADD COLUMN updated_at TEXT;

UPDATE check_ins SET updated_at = created_at WHERE updated_at IS NULL;
