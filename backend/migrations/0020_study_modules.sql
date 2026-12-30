-- Subjects for one signed-in student, including a guest account.
-- revision on study_module_sets lets a plan accept reject a stale subject list.

CREATE TABLE study_module_sets (
  student_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT study_module_sets_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT study_module_sets_revision_check
    CHECK (revision >= 0)
);

CREATE TABLE study_modules (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  name TEXT NOT NULL,
  exam_date TEXT,
  credit_points REAL NOT NULL,
  exam_attempt INTEGER NOT NULL,
  difficulty TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT study_modules_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT study_modules_name_check
    CHECK (length(name) >= 1 AND length(name) <= 120),
  CONSTRAINT study_modules_credits_check
    CHECK (credit_points > 0 AND credit_points <= 60),
  CONSTRAINT study_modules_attempt_check
    CHECK (exam_attempt >= 1),
  CONSTRAINT study_modules_difficulty_check
    CHECK (difficulty IN ('easy', 'medium', 'hard'))
);

CREATE INDEX study_modules_student
  ON study_modules (student_id, created_at, id);
