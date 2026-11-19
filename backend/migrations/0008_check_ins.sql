-- Energy and mood check-ins for one student.
-- energy is required. mood and note are optional.
-- Timestamps are ISO-8601 UTC text. A repeated id updates the same row.

CREATE TABLE check_ins (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  energy TEXT NOT NULL,
  mood TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  CONSTRAINT check_ins_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT check_ins_energy_check
    CHECK (energy IN ('low', 'okay', 'great')),
  CONSTRAINT check_ins_mood_check
    CHECK (mood IS NULL OR mood IN ('calm', 'steady', 'restless', 'tired', 'unsure')),
  CONSTRAINT check_ins_note_check
    CHECK (note IS NULL OR (length(note) >= 1 AND length(note) <= 2000))
);

CREATE INDEX check_ins_student_created
  ON check_ins (student_id, created_at);
