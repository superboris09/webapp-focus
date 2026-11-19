-- One weekly reflection per student per Monday-start week.
-- week_start is the civil Monday, YYYY-MM-DD, not a UTC instant.
-- Empty prompts are stored as NULL. focus_task_ids is a JSON array of
-- at most two brain-dump task ids. A second save updates the same row.

CREATE TABLE weekly_reflections (
  student_id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  went_well TEXT,
  was_hard TEXT,
  try_next TEXT,
  focus_task_ids TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, week_start),
  CONSTRAINT weekly_reflections_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT weekly_reflections_week_start_check
    CHECK (length(week_start) = 10),
  CONSTRAINT weekly_reflections_went_well_check
    CHECK (went_well IS NULL OR (length(went_well) >= 1 AND length(went_well) <= 2000)),
  CONSTRAINT weekly_reflections_was_hard_check
    CHECK (was_hard IS NULL OR (length(was_hard) >= 1 AND length(was_hard) <= 2000)),
  CONSTRAINT weekly_reflections_try_next_check
    CHECK (try_next IS NULL OR (length(try_next) >= 1 AND length(try_next) <= 2000)),
  CONSTRAINT weekly_reflections_focus_task_ids_check
    CHECK (length(focus_task_ids) >= 2 AND length(focus_task_ids) <= 120)
);
