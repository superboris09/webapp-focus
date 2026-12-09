-- Why a focus session stopped, and which reload continued it.
-- "user" is the Stop button and must not be undone.
-- "leave" is a tab close. A reload may continue that one for a short while.
-- Rows from before this file have no reason, so they stay stopped.
-- resume_generation increases each time a reload continues the session.
-- A leave-stop that still carries an older generation is ignored.

ALTER TABLE focus_sessions ADD COLUMN stop_reason TEXT;
ALTER TABLE focus_sessions ADD COLUMN resume_generation INTEGER NOT NULL DEFAULT 0;
