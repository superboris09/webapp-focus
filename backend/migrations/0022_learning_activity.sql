-- One revisioned learning-activity document per student.
-- The document holds the week, sessions, history, and command receipts.

CREATE TABLE learning_activity (
  student_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  updated_at TEXT,
  document TEXT NOT NULL,
  CONSTRAINT learning_activity_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT learning_activity_revision_check
    CHECK (revision >= 0)
);
