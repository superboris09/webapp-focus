export const DECK_SETTINGS_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS deck_settings (
  deck_id INTEGER PRIMARY KEY NOT NULL,
  new_cards_per_day INTEGER NOT NULL DEFAULT 5 CHECK (new_cards_per_day >= 0 AND new_cards_per_day <= 999),
  extra_new_today INTEGER NOT NULL DEFAULT 0 CHECK (extra_new_today >= 0 AND extra_new_today <= 999),
  extra_day_start INTEGER,
  uni_enabled INTEGER NOT NULL DEFAULT 0 CHECK (uni_enabled IN (0, 1)),
  exam_name TEXT,
  exam_at INTEGER,
  credit_points INTEGER CHECK (credit_points IS NULL OR credit_points BETWEEN 2 AND 8),
  exam_attempt INTEGER CHECK (exam_attempt IS NULL OR exam_attempt IN (1, 2, 3)),
  personal_difficulty TEXT CHECK (
    personal_difficulty IS NULL OR personal_difficulty IN ('leicht', 'mittel', 'schwer')
  ),
  introduce_by INTEGER,
  study_weekdays TEXT NOT NULL DEFAULT '1,2,3,4,5',
  minutes_per_study_day INTEGER CHECK (
    minutes_per_study_day IS NULL OR (minutes_per_study_day >= 1 AND minutes_per_study_day <= 1440)
  ),
  daily_goal_override INTEGER CHECK (
    daily_goal_override IS NULL OR (daily_goal_override >= 0 AND daily_goal_override <= 999)
  ),
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);
`

export const DELETE_DECK_SETTINGS_SQL = 'DELETE FROM deck_settings WHERE deck_id = ?'

export const SELECT_DECK_SETTINGS_SQL = `
SELECT
  deck_id,
  new_cards_per_day,
  extra_new_today,
  extra_day_start,
  uni_enabled,
  exam_name,
  exam_at,
  credit_points,
  exam_attempt,
  personal_difficulty,
  introduce_by,
  study_weekdays,
  minutes_per_study_day,
  daily_goal_override
FROM deck_settings
`

export const UPSERT_DECK_SETTINGS_SQL = `
INSERT INTO deck_settings (
  deck_id,
  new_cards_per_day,
  extra_new_today,
  extra_day_start,
  uni_enabled,
  exam_name,
  exam_at,
  credit_points,
  exam_attempt,
  personal_difficulty,
  introduce_by,
  study_weekdays,
  minutes_per_study_day,
  daily_goal_override
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(deck_id) DO UPDATE SET
  new_cards_per_day = excluded.new_cards_per_day,
  extra_new_today = excluded.extra_new_today,
  extra_day_start = excluded.extra_day_start,
  uni_enabled = excluded.uni_enabled,
  exam_name = excluded.exam_name,
  exam_at = excluded.exam_at,
  credit_points = excluded.credit_points,
  exam_attempt = excluded.exam_attempt,
  personal_difficulty = excluded.personal_difficulty,
  introduce_by = excluded.introduce_by,
  study_weekdays = excluded.study_weekdays,
  minutes_per_study_day = excluded.minutes_per_study_day,
  daily_goal_override = excluded.daily_goal_override
`
