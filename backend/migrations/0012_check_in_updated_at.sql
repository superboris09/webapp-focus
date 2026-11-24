-- When a check-in was last edited. Older rows keep the time they were created.
-- A device copy that is older than this time does not replace the account.

ALTER TABLE check_ins ADD COLUMN updated_at TEXT;

UPDATE check_ins SET updated_at = created_at WHERE updated_at IS NULL;
