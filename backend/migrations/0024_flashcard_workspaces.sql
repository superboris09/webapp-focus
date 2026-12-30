-- Flashcard workspace metadata. The workspace bytes live in a student file.

CREATE TABLE flashcard_workspaces (
  student_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  byte_size INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT flashcard_workspaces_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT flashcard_workspaces_revision_check
    CHECK (revision >= 1),
  CONSTRAINT flashcard_workspaces_size_check
    CHECK (byte_size >= 0)
);
