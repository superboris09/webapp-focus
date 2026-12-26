-- One-time password reset tokens. The raw token is never stored; the
-- application keeps its SHA-256 hash. expires_at and created_at are
-- ISO-8601 UTC text. A successful reset deletes every token for that account.

CREATE TABLE password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CONSTRAINT password_reset_tokens_account_fk
    FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
);

CREATE INDEX password_reset_tokens_account_id ON password_reset_tokens (account_id);
CREATE INDEX password_reset_tokens_expires_at ON password_reset_tokens (expires_at);
