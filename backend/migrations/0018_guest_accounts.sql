-- Ephemeral guest accounts. Real accounts stay is_guest = 0.
-- last_active_at and expires_at are ISO-8601 UTC text for guests, and null
-- for a password or social account. Guest rows are deleted with their data
-- when the visitor leaves, when a leftover cookie has no matching tab, and
-- when idle or absolute expiry cleanup runs.

ALTER TABLE accounts ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN last_active_at TEXT;
ALTER TABLE accounts ADD COLUMN expires_at TEXT;
