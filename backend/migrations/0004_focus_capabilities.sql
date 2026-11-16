-- Client-minted capabilities for multi-client focus sessions.
-- A null capability_hash keeps the older cookie-only rule for rows that
-- were started without one (including the one-time JSON import).
-- Cancellations remember a stop that arrived before its create. They are
-- keyed by session id and capability hash so one client cannot erase another.

ALTER TABLE focus_sessions ADD COLUMN capability_hash TEXT;

CREATE TABLE focus_cancellations (
  session_id TEXT NOT NULL,
  capability_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (session_id, capability_hash)
);

CREATE INDEX focus_cancellations_expires_at ON focus_cancellations (expires_at);
CREATE INDEX focus_cancellations_created_at ON focus_cancellations (created_at);
