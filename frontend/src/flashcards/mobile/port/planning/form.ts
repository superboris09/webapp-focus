import { localDayBounds } from '../../learning/day'
import { parseGermanDate } from './dates'
import {
  MAX_DAILY_NEW_CARDS,
  MAX_EXAM_NAME_LENGTH,
  MAX_MINUTES_PER_DAY,
  type DeckSettings,
  type ExamAttempt,
  type PersonalDifficulty,
} from './plan'

export type DeckPlanForm = {
  newCardsPerDay: string
  extraNewToday: string
  uniEnabled: boolean
  examName: string
  examDate: string
  creditPoints: number | null
  examAttempt: ExamAttempt | null
  personalDifficulty: PersonalDifficulty | null
  introduceBy: string
  weekdays: number[]
  minutes: string
  goalOverride: string
}

export type DeckPlanValidation =
  | { ok: true; settings: DeckSettings }
  | { ok: false; message: string }

export function validateDeckPlanForm(
  deckId: number,
  form: DeckPlanForm,
  now: Date
): DeckPlanValidation {
  const newCardsPerDay = parseBoundedInt(form.newCardsPerDay, 0, MAX_DAILY_NEW_CARDS)

  if (newCardsPerDay === null) {
    return {
      ok: false,
      message: `Das Tageslimit ist eine ganze Zahl von 0 bis ${MAX_DAILY_NEW_CARDS}.`,
    }
  }

  const extraNewToday = parseBoundedInt(form.extraNewToday, 0, MAX_DAILY_NEW_CARDS)

  if (extraNewToday === null) {
    return {
      ok: false,
      message: `Die zusätzlichen Karten für heute sind eine ganze Zahl von 0 bis ${MAX_DAILY_NEW_CARDS}.`,
    }
  }

  const goal = parseOptionalInt(form.goalOverride, 0, MAX_DAILY_NEW_CARDS)

  if (goal === 'invalid') {
    return {
      ok: false,
      message: `Das manuelle Tagesziel ist leer oder eine ganze Zahl von 0 bis ${MAX_DAILY_NEW_CARDS}.`,
    }
  }

  const minutes = parseOptionalInt(form.minutes, 1, MAX_MINUTES_PER_DAY)

  if (minutes === 'invalid') {
    return {
      ok: false,
      message: `Das Zeitbudget ist leer oder eine ganze Zahl von 1 bis ${MAX_MINUTES_PER_DAY} Minuten.`,
    }
  }

  const examAt = parseOptionalDate(form.examDate)

  if (examAt === 'invalid') {
    return { ok: false, message: 'Bitte gib den Prüfungstermin als TT.MM.JJJJ ein.' }
  }

  const introduceBy = parseOptionalDate(form.introduceBy)

  if (introduceBy === 'invalid') {
    return { ok: false, message: 'Bitte gib das Wunschdatum als TT.MM.JJJJ ein.' }
  }

  const examName = form.examName.trim()

  if (examName.length > MAX_EXAM_NAME_LENGTH) {
    return { ok: false, message: `Der Prüfungsname darf höchstens ${MAX_EXAM_NAME_LENGTH} Zeichen haben.` }
  }

  if (
    form.creditPoints !== null &&
    (!Number.isInteger(form.creditPoints) || form.creditPoints < 2 || form.creditPoints > 8)
  ) {
    return { ok: false, message: 'Bitte wähle Credit Points von 2 bis 8.' }
  }

  if (form.uniEnabled) {
    if (examName.length === 0) {
      return { ok: false, message: 'Bitte gib den Prüfungsnamen ein.' }
    }

    if (form.examDate.trim().length === 0 || examAt === null) {
      return { ok: false, message: 'Bitte gib den Prüfungstermin ein.' }
    }

    if (form.introduceBy.trim().length === 0 || introduceBy === null) {
      return { ok: false, message: 'Bitte gib das Wunschdatum ein.' }
    }

    if (form.creditPoints === null) {
      return { ok: false, message: 'Bitte wähle Credit Points von 2 bis 8.' }
    }

    if (form.examAttempt === null) {
      return { ok: false, message: 'Bitte wähle den Prüfungsversuch.' }
    }

    if (form.personalDifficulty === null) {
      return { ok: false, message: 'Bitte wähle die persönliche Schwierigkeit.' }
    }

    if (form.weekdays.length === 0) {
      return { ok: false, message: 'Bitte wähle mindestens einen Lerntag.' }
    }
  }

  return {
    ok: true,
    settings: {
      deckId,
      newCardsPerDay,
      extraNewToday,
      extraDayStart: extraNewToday > 0 ? localDayBounds(now).start : null,
      uniEnabled: form.uniEnabled,
      examName,
      examAt,
      creditPoints: form.creditPoints,
      examAttempt: form.examAttempt,
      personalDifficulty: form.personalDifficulty,
      introduceBy,
      studyWeekdays: [...form.weekdays],
      minutesPerStudyDay: minutes,
      dailyGoalOverride: goal,
    },
  }
}

function parseBoundedInt(value: string, min: number, max: number): number | null {
  const trimmed = value.trim()

  if (!/^\d{1,4}$/.test(trimmed)) {
    return null
  }

  const parsed = Number(trimmed)

  if (parsed < min || parsed > max) {
    return null
  }

  return parsed
}

function parseOptionalInt(
  value: string,
  min: number,
  max: number
): number | null | 'invalid' {
  if (value.trim().length === 0) {
    return null
  }

  const parsed = parseBoundedInt(value, min, max)

  return parsed === null ? 'invalid' : parsed
}

function parseOptionalDate(value: string): number | null | 'invalid' {
  if (value.trim().length === 0) {
    return null
  }

  const parsed = parseGermanDate(value)

  return parsed === null ? 'invalid' : parsed.getTime()
}
