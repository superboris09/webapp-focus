-- Viewer study slices for the notes chart.
-- seconds is the running total for one slice. created_at is the server time of
-- the first heartbeat and is not taken from the client.
-- A slice belongs to one student and one note.

CREATE TABLE note_study_slices (
  student_id TEXT NOT NULL,
  slice_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (student_id, slice_id),
  CONSTRAINT note_study_slices_document_fk
    FOREIGN KEY (document_id) REFERENCES notes (id) ON DELETE CASCADE,
  CONSTRAINT note_study_slices_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT note_study_slices_seconds_check CHECK (seconds >= 0)
);

CREATE INDEX note_study_slices_student_created ON note_study_slices (student_id, created_at);
