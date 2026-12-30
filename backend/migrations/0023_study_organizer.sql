-- One revisioned study-organizer document per student.

CREATE TABLE study_organizer (
  student_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  document TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT study_organizer_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT study_organizer_revision_check
    CHECK (revision >= 0)
);
