-- Topics, reading progress, and share links for the notes module.
-- 0003 already created `notes`. This file does not change that table.
-- Share tokens are stored only as a SHA-256 hex digest. The raw token is not a column.

CREATE TABLE note_topics (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT note_topics_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT note_topics_sort_check CHECK (sort_order >= 0)
);

CREATE INDEX note_topics_student_sort ON note_topics (student_id, sort_order, created_at);

CREATE TABLE note_progress (
  student_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  percent INTEGER NOT NULL,
  max_percent INTEGER NOT NULL,
  page INTEGER,
  page_count INTEGER,
  scroll_ratio REAL,
  PRIMARY KEY (student_id, document_id),
  CONSTRAINT note_progress_document_fk
    FOREIGN KEY (document_id) REFERENCES notes (id) ON DELETE CASCADE,
  CONSTRAINT note_progress_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT note_progress_percent_check CHECK (percent >= 0 AND percent <= 100),
  CONSTRAINT note_progress_max_check CHECK (max_percent >= 0 AND max_percent <= 100 AND max_percent >= percent),
  CONSTRAINT note_progress_page_check CHECK (page IS NULL OR page >= 0),
  CONSTRAINT note_progress_page_count_check CHECK (page_count IS NULL OR page_count >= 1),
  CONSTRAINT note_progress_scroll_check CHECK (scroll_ratio IS NULL OR (scroll_ratio >= 0 AND scroll_ratio <= 1))
);

CREATE TABLE note_share_links (
  token_hash TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  CONSTRAINT note_share_links_document_fk
    FOREIGN KEY (document_id) REFERENCES notes (id) ON DELETE CASCADE,
  CONSTRAINT note_share_links_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE
);

CREATE INDEX note_share_links_document ON note_share_links (student_id, document_id);
