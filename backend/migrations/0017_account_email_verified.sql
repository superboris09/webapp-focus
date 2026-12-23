-- Track whether an account has a verified email. Local password sign-up and
-- existing rows stay unverified (0). A later Google sign-in may link only
-- when this flag is 1 and the provider also reports a verified email.
-- email_key stays unique when present. NULL means the address was not
-- claimed, so an unverified social email cannot squat the unique slot.
-- SQLite and Postgres both treat each NULL in a UNIQUE column as distinct.

CREATE TABLE accounts_new (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL,
  email TEXT NOT NULL,
  email_key TEXT,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT accounts_username_key_unique UNIQUE (username_key),
  CONSTRAINT accounts_email_key_unique UNIQUE (email_key),
  CONSTRAINT accounts_email_verified_check CHECK (email_verified IN (0, 1))
);

INSERT INTO accounts_new (
  id, username, username_key, email, email_key, password_hash, created_at, email_verified
)
SELECT
  id, username, username_key, email, email_key, password_hash, created_at, 0
FROM accounts;

DROP TABLE accounts;

ALTER TABLE accounts_new RENAME TO accounts;
