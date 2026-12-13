-- Which page load continued a focus session, and which page loads have closed it.
-- A close from an older page is ignored. A close from the current page is kept,
-- and that same page cannot continue the session afterwards.
-- Existing rows have no page history.

ALTER TABLE focus_sessions ADD COLUMN page_track TEXT;
