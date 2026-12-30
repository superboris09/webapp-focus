-- One revisioned planning-settings document per student.

CREATE TABLE planning_settings (
  student_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  document TEXT NOT NULL,
  CONSTRAINT planning_settings_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT planning_settings_revision_check
    CHECK (revision >= 1)
);
