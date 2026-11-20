-- Quiet heads-up preferences for one student. One row per account.
-- lead_minutes is a JSON array drawn from 1, 2, 5, and 10.
-- Flags are 0 or 1. Timestamps are ISO-8601 UTC text.

CREATE TABLE transition_warning_settings (
  student_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL,
  lead_minutes TEXT NOT NULL,
  sound INTEGER NOT NULL,
  background_notifications INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT transition_warning_settings_student_fk
    FOREIGN KEY (student_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT transition_warning_settings_enabled_check
    CHECK (enabled IN (0, 1)),
  CONSTRAINT transition_warning_settings_sound_check
    CHECK (sound IN (0, 1)),
  CONSTRAINT transition_warning_settings_background_check
    CHECK (background_notifications IN (0, 1)),
  CONSTRAINT transition_warning_settings_leads_check
    CHECK (length(lead_minutes) >= 3 AND length(lead_minutes) <= 32)
);
