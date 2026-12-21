-- Optional links from Pomodoro sessions, notes, note topics, and check-ins
-- to a timetable module and/or task. The timetable lives in the browser, so
-- these columns are text ids with no foreign key. Existing rows stay unlinked.
-- A deleted module or task leaves the stored ids in place so historical hours
-- are not lost.

ALTER TABLE focus_sessions ADD COLUMN module_id TEXT;
ALTER TABLE focus_sessions ADD COLUMN task_id TEXT;

ALTER TABLE notes ADD COLUMN module_id TEXT;
ALTER TABLE notes ADD COLUMN task_id TEXT;

ALTER TABLE note_topics ADD COLUMN module_id TEXT;
ALTER TABLE note_topics ADD COLUMN task_id TEXT;

ALTER TABLE check_ins ADD COLUMN module_id TEXT;
ALTER TABLE check_ins ADD COLUMN task_id TEXT;
