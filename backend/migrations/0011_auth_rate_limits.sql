-- Failed sign-in and sign-up attempts. One row is one counter.
-- A restart keeps an active lockout. The application deletes expired rows
-- and keeps at most 10,000.
-- bucket is a JSON array: the kind, then the email and/or client address.
-- attempts is the number of tries in the current window.
-- window_started_at and expires_at are ISO-8601 UTC text.

CREATE TABLE auth_rate_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  window_started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  CONSTRAINT auth_rate_limits_attempts_check CHECK (attempts > 0)
);

CREATE INDEX auth_rate_limits_expires_at ON auth_rate_limits (expires_at);
