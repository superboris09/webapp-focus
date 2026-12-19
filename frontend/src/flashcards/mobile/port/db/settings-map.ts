import {
  defaultDeckSettings,
  isExamAttempt,
  isPersonalDifficulty,
  parseWeekdays,
  serializeWeekdays,
  type DeckSettings,
} from '../planning/plan'

export type SettingsRow = {
  deck_id: number
  new_cards_per_day: number | null
  extra_new_today: number | null
  extra_day_start: number | null
  uni_enabled: number | null
  exam_name: string | null
  exam_at: number | null
  credit_points: number | null
  exam_attempt: number | null
  personal_difficulty: string | null
  introduce_by: number | null
  study_weekdays: string | null
  minutes_per_study_day: number | null
  daily_goal_override: number | null
}

export function mapSettingsRow(row: SettingsRow): DeckSettings {
  const defaults = defaultDeckSettings(row.deck_id)
  const attempt = integerOrNull(row.exam_attempt)
  const difficulty = row.personal_difficulty ?? ''
  const creditPoints = integerOrNull(row.credit_points)

  return {
    deckId: row.deck_id,
    newCardsPerDay: integerOrNull(row.new_cards_per_day) ?? defaults.newCardsPerDay,
    extraNewToday: integerOrNull(row.extra_new_today) ?? 0,
    extraDayStart: integerOrNull(row.extra_day_start),
    uniEnabled: Number(row.uni_enabled) === 1,
    examName: row.exam_name?.trim() ?? '',
    examAt: integerOrNull(row.exam_at),
    creditPoints:
      creditPoints !== null && creditPoints >= 2 && creditPoints <= 8 ? creditPoints : null,
    examAttempt: attempt !== null && isExamAttempt(attempt) ? attempt : null,
    personalDifficulty: isPersonalDifficulty(difficulty) ? difficulty : null,
    introduceBy: integerOrNull(row.introduce_by),
    studyWeekdays: parseWeekdays(row.study_weekdays ?? ''),
    minutesPerStudyDay: positiveMinutes(row.minutes_per_study_day),
    dailyGoalOverride: nonNegativeOrNull(row.daily_goal_override),
  }
}

export function settingsToParams(settings: DeckSettings): (string | number | null)[] {
  return [
    settings.deckId,
    settings.newCardsPerDay,
    settings.extraNewToday,
    settings.extraDayStart,
    settings.uniEnabled ? 1 : 0,
    settings.examName.trim(),
    settings.examAt,
    settings.creditPoints,
    settings.examAttempt,
    settings.personalDifficulty,
    settings.introduceBy,
    serializeWeekdays(settings.studyWeekdays),
    settings.minutesPerStudyDay,
    settings.dailyGoalOverride,
  ]
}

function integerOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null
  }

  const parsed = Number(value)

  return Number.isInteger(parsed) ? parsed : null
}

function nonNegativeOrNull(value: unknown): number | null {
  const parsed = integerOrNull(value)

  if (parsed === null || parsed < 0 || parsed > 999) {
    return null
  }

  return parsed
}

function positiveMinutes(value: unknown): number | null {
  const parsed = integerOrNull(value)

  if (parsed === null || parsed < 1 || parsed > 1440) {
    return null
  }

  return parsed
}
