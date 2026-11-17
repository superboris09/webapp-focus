-- Notes metadata for the notes module. This migration only creates the table.
-- The repository that reads and writes it is added separately.
-- topic_id is an optional UUID. There is no topics table yet, so it is not a foreign key.
-- thumb_available and preview_pdf_available are integers 0 or 1.
-- Timestamps are ISO-8601 UTC text. deleted_at is null until a soft delete.

CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  topic_id TEXT,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  ext TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  status TEXT NOT NULL,
  page_count INTEGER,
  thumb_available INTEGER NOT NULL,
  preview_pdf_available INTEGER NOT NULL,
  preview_source TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CONSTRAINT notes_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT notes_size_check CHECK (size_bytes >= 0),
  CONSTRAINT notes_page_count_check CHECK (page_count IS NULL OR page_count >= 0),
  CONSTRAINT notes_thumb_check CHECK (thumb_available IN (0, 1)),
  CONSTRAINT notes_preview_pdf_check CHECK (preview_pdf_available IN (0, 1)),
  CONSTRAINT notes_status_check CHECK (status IN ('processing', 'ready', 'preview_failed')),
  CONSTRAINT notes_preview_source_check CHECK (
    preview_source IS NULL
    OR preview_source IN ('pdf', 'libreoffice', 'iwork_embedded', 'image', 'text', 'none')
  )
);

CREATE INDEX notes_student_created ON notes (student_id, created_at);
