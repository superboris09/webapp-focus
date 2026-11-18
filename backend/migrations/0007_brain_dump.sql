-- Brain dump thoughts for one student. Capture stores an inbox row.
-- Sorting later changes bucket. Timestamps are ISO-8601 UTC text.
-- done is 1 only for a task. discarded_from remembers where Undo should return.

CREATE TABLE brain_dump_items (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  body TEXT NOT NULL,
  bucket TEXT NOT NULL,
  done INTEGER NOT NULL,
  note_document_id TEXT,
  discarded_from TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT brain_dump_items_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT brain_dump_items_body_check
    CHECK (length(body) >= 1 AND length(body) <= 8000),
  CONSTRAINT brain_dump_items_bucket_check
    CHECK (bucket IN ('inbox', 'task', 'note', 'discarded')),
  CONSTRAINT brain_dump_items_done_check
    CHECK (done IN (0, 1)),
  CONSTRAINT brain_dump_items_discarded_from_check
    CHECK (discarded_from IS NULL OR discarded_from IN ('inbox', 'task', 'note'))
);

CREATE INDEX brain_dump_items_student_created
  ON brain_dump_items (student_id, created_at);
