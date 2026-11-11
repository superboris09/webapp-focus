-- Focus timers. student_id is null for an anonymous timer.
-- A row started for a signed-in account references that account.
-- Legacy JSON rows may cite an account id that was never stored; the one-time
-- import loads those rows with foreign keys suspended, then turns them back on.
-- Later updates of a focus session do not rewrite student_id.

CREATE TABLE focus_sessions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  status TEXT NOT NULL,
  stopped_at TEXT,
  elapsed_seconds INTEGER,
  student_id TEXT,
  CONSTRAINT focus_sessions_mode_check CHECK (mode IN ('work', 'pause')),
  CONSTRAINT focus_sessions_status_check CHECK (status IN ('running', 'stopped')),
  CONSTRAINT focus_sessions_duration_check CHECK (
    duration_seconds >= 1 AND duration_seconds <= 359999
  ),
  CONSTRAINT focus_sessions_elapsed_check CHECK (
    elapsed_seconds IS NULL OR elapsed_seconds >= 0
  ),
  CONSTRAINT focus_sessions_shape_check CHECK (
    (
      status = 'running'
      AND stopped_at IS NULL
      AND elapsed_seconds IS NULL
    )
    OR (
      status = 'stopped'
      AND stopped_at IS NOT NULL
      AND elapsed_seconds IS NOT NULL
    )
  ),
  CONSTRAINT focus_sessions_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE
);

CREATE INDEX focus_sessions_student_started ON focus_sessions (student_id, started_at);
