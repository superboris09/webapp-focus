import { State } from 'ts-fsrs'

import { localDayBounds } from '../../learning/day'
import { NEW_CARDS_PER_DAY, REQUEST_RETENTION } from '../../learning/settings'
import { calendarDaysBetween, countStudyDays, formatGermanDate } from './dates'

export const MAX_DAILY_NEW_CARDS = 999
export const MAX_EXAM_NAME_LENGTH = 120
export const MAX_MINUTES_PER_DAY = 1440
export const MIN_CREDIT_POINTS = 2
export const MAX_CREDIT_POINTS = 8

/** Planning estimate only. It does not change FSRS intervals. */
export const MINUTES_PER_NEW_CARD = 2
export const MINUTES_PER_DUE_REVIEW = 1

/**
 * A card counts as mastered when its current FSRS retrievability reaches the
 * same request_retention the scheduler already uses. This is an estimate.
 */
export const MASTERY_RETRIEVABILITY = REQUEST_RETENTION

export const KNOWLEDGE_CAPTION =
  'Geschätzter Wissensstand: Mittelwert der FSRS-Erinnerungswahrscheinlichkeit über alle Karten. Karten ohne Bewertung zählen als 0. Als beherrscht gilt eine Karte ab 90 %, dieselbe Ziel-Erinnerung wie im Lernalgorithmus. Das ist keine Garantie für die Prüfung.'

export const PLAN_CAPTION =
  'Das Tagesziel sagt, wie viele neue Karten an einem Lerntag eingeführt werden sollen. Das Tageslimit begrenzt, wie viele neue Karten die Lernsession anbietet. Fällige Wiederholungen zählen zu keinem von beiden und behalten ihren FSRS-Termin. Verpasste Lerntage liegen außerhalb des restlichen Zeitraums, deshalb wird das Ziel auf die verbleibenden ausgewählten Wochentage neu verteilt.'

export const PRIORITY_CAPTION =
  'Die Priorität fasst Zeitdruck, Prüfungsversuch, Credit Points, persönliche Schwierigkeit, Restaufwand und Einführungslücke zusammen. Credit Points beschreiben den Umfang, nicht die Schwierigkeit. Ein Drittversuch erhält mehr Gewicht, verdrängt andere Prüfungen aber nicht.'

export const WEEKDAYS = [
  { day: 1, label: 'Mo', name: 'Montag' },
  { day: 2, label: 'Di', name: 'Dienstag' },
  { day: 3, label: 'Mi', name: 'Mittwoch' },
  { day: 4, label: 'Do', name: 'Donnerstag' },
  { day: 5, label: 'Fr', name: 'Freitag' },
  { day: 6, label: 'Sa', name: 'Samstag' },
  { day: 0, label: 'So', name: 'Sonntag' },
] as const

export const DEFAULT_WEEKDAYS = [1, 2, 3, 4, 5] as const

export type ExamAttempt = 1 | 2 | 3
export type PersonalDifficulty = 'leicht' | 'mittel' | 'schwer'

export const ATTEMPT_LABELS: Record<ExamAttempt, string> = {
  1: 'Erster Versuch',
  2: 'Zweiter Versuch',
  3: 'Dritter Versuch',
}

export const DIFFICULTY_LABELS: Record<PersonalDifficulty, string> = {
  leicht: 'Leicht',
  mittel: 'Mittel',
  schwer: 'Schwer',
}

/**
 * Each factor is 0..1. Weights sum to 1.
 * Attempt 3 scores higher than attempt 1, but only inside its 15 % share.
 * Credit points are scaled by their maximum and are not added to difficulty.
 */
export const PRIORITY_WEIGHTS = {
  urgency: 0.3,
  attempt: 0.15,
  credits: 0.12,
  difficulty: 0.13,
  workload: 0.15,
  progress: 0.15,
} as const

const ATTEMPT_SCORE: Record<ExamAttempt, number> = {
  1: 0.4,
  2: 0.7,
  3: 1,
}

const DIFFICULTY_SCORE: Record<PersonalDifficulty, number> = {
  leicht: 0.35,
  mittel: 0.65,
  schwer: 1,
}

const URGENCY_HORIZON_DAYS = 14
const WORKLOAD_SCALE = 40

export type DeckSettings = {
  deckId: number
  newCardsPerDay: number
  extraNewToday: number
  extraDayStart: number | null
  uniEnabled: boolean
  examName: string
  examAt: number | null
  creditPoints: number | null
  examAttempt: ExamAttempt | null
  personalDifficulty: PersonalDifficulty | null
  introduceBy: number | null
  studyWeekdays: number[]
  minutesPerStudyDay: number | null
  dailyGoalOverride: number | null
}

export type PlanCard = {
  state: number
  dueAt: number
  introducedAt: number | null
  reviewCount: number
  retrievability: number
}

export type PlanNoticeCode =
  | 'overdue'
  | 'no_study_day'
  | 'budget_short'
  | 'limit_short'
  | 'wish_after_exam'
  | 'incomplete'

export type PlanNotice = {
  code: PlanNoticeCode
  message: string
}

export type DeadlineStatus = 'off' | 'unset' | 'ok' | 'no_study_day' | 'overdue'

export type LearningPlan = {
  total: number
  introduced: number
  newCount: number
  dueCount: number
  introductionRatio: number | null
  knowledgeRatio: number | null
  masteredCount: number
  masteryThreshold: number
  introducedToday: number
  effectiveNewLimit: number
  studyDaysRemaining: number | null
  recommendedNewPerDay: number | null
  activeDailyGoal: number | null
  goalOverridden: boolean
  deadlineStatus: DeadlineStatus
  targetAt: number | null
  requiredMinutes: number | null
  budgetMinutes: number | null
  budgetRealistic: boolean | null
  limitCoversGoal: boolean | null
  recommendationDetail: string | null
  overrideDetail: string | null
  scheduleLabel: string | null
  repetitionNote: string | null
  notices: PlanNotice[]
}

export type PriorityFactorKey = keyof typeof PRIORITY_WEIGHTS

export type PriorityFactor = {
  key: PriorityFactorKey
  label: string
  score: number
  weight: number
  detail: string
}

export type ExamPriority = {
  deckId: number
  score: number
  rank: number
  rankedCount: number
  summary: string
  factors: PriorityFactor[]
}

export function defaultDeckSettings(deckId: number): DeckSettings {
  return {
    deckId,
    newCardsPerDay: NEW_CARDS_PER_DAY,
    extraNewToday: 0,
    extraDayStart: null,
    uniEnabled: false,
    examName: '',
    examAt: null,
    creditPoints: null,
    examAttempt: null,
    personalDifficulty: null,
    introduceBy: null,
    studyWeekdays: [...DEFAULT_WEEKDAYS],
    minutesPerStudyDay: null,
    dailyGoalOverride: null,
  }
}

export function isExamAttempt(value: number): value is ExamAttempt {
  return value === 1 || value === 2 || value === 3
}

export function isPersonalDifficulty(value: string): value is PersonalDifficulty {
  return value === 'leicht' || value === 'mittel' || value === 'schwer'
}

export function parseWeekdays(value: string): number[] {
  const allowed = new Set<number>(WEEKDAYS.map((weekday) => weekday.day))
  const seen = new Set<number>()

  for (const part of value.split(',')) {
    const day = Number(part)

    if (allowed.has(day)) {
      seen.add(day)
    }
  }

  return WEEKDAYS.map((weekday) => weekday.day).filter((day) => seen.has(day))
}

export function serializeWeekdays(days: readonly number[]): string {
  const selected = new Set(days)

  return WEEKDAYS.map((weekday) => weekday.day)
    .filter((day) => selected.has(day))
    .join(',')
}

export function effectiveNewCardLimit(settings: DeckSettings, now: Date): number {
  const today = localDayBounds(now).start
  const extra = settings.extraDayStart === today ? settings.extraNewToday : 0

  return settings.newCardsPerDay + extra
}

export function emptyLearningPlan(settings: DeckSettings, now: Date): LearningPlan {
  return buildLearningPlan({ now, settings, cards: [] })
}

export function buildLearningPlan(input: {
  now: Date
  settings: DeckSettings
  cards: readonly PlanCard[]
}): LearningPlan {
  const { now, settings, cards } = input
  const bounds = localDayBounds(now)
  const total = cards.length
  const introduced = cards.filter((card) => card.reviewCount > 0).length
  const newCount = cards.filter((card) => card.state === State.New && card.reviewCount === 0).length
  const dueCount = cards.filter((card) => card.state !== State.New && card.dueAt <= now.getTime()).length
  const introducedToday = cards.filter(
    (card) =>
      card.introducedAt !== null && card.introducedAt >= bounds.start && card.introducedAt < bounds.end
  ).length
  const knowledgeValues = cards.map((card) =>
    card.reviewCount > 0 ? clamp01(card.retrievability) : 0
  )
  const knowledgeRatio = total === 0 ? null : average(knowledgeValues)
  const masteredCount = cards.filter(
    (card) => card.reviewCount > 0 && clamp01(card.retrievability) >= MASTERY_RETRIEVABILITY
  ).length
  const target = resolveTarget(settings)
  const overdue = target.targetAt !== null && target.targetAt < bounds.start
  const studyDays =
    !settings.uniEnabled || target.targetAt === null
      ? null
      : countStudyDays(now, target.targetAt, settings.studyWeekdays)
  const deadlineStatus = deadlineFor(settings, target.targetAt, studyDays, overdue)
  const recommendedNewPerDay =
    !settings.uniEnabled || target.targetAt === null ? null : recommendNewCards(newCount, studyDays ?? 0)
  const goalOverridden = settings.dailyGoalOverride !== null
  const activeDailyGoal = settings.dailyGoalOverride ?? recommendedNewPerDay
  const budget = assessBudget(activeDailyGoal ?? 0, dueCount, settings.minutesPerStudyDay)
  const limitCoversGoal =
    activeDailyGoal === null ? null : activeDailyGoal <= settings.newCardsPerDay
  const notices = buildNotices({
    settings,
    target,
    deadlineStatus,
    newCount,
    dueCount,
    activeDailyGoal,
    recommendedNewPerDay,
    goalOverridden,
    budget,
    limitCoversGoal,
  })

  return {
    total,
    introduced,
    newCount,
    dueCount,
    introductionRatio: total === 0 ? null : introduced / total,
    knowledgeRatio,
    masteredCount,
    masteryThreshold: MASTERY_RETRIEVABILITY,
    introducedToday,
    effectiveNewLimit: effectiveNewCardLimit(settings, now),
    studyDaysRemaining: studyDays,
    recommendedNewPerDay,
    activeDailyGoal,
    goalOverridden,
    deadlineStatus,
    targetAt: target.targetAt,
    requiredMinutes: budget.requiredMinutes,
    budgetMinutes: settings.minutesPerStudyDay,
    budgetRealistic: budget.realistic,
    limitCoversGoal,
    recommendationDetail: recommendationDetail(newCount, studyDays, recommendedNewPerDay, target.targetAt),
    overrideDetail: overrideDetail(settings.dailyGoalOverride, recommendedNewPerDay),
    scheduleLabel: scheduleLabel(deadlineStatus, studyDays, target),
    repetitionNote:
      total === 0
        ? null
        : `Fällige Wiederholungen: ${dueCount}. Sie zählen nicht zum Limit neuer Karten. Ihre FSRS-Termine bleiben unverändert.`,
    notices,
  }
}

export function canRankExam(settings: DeckSettings): boolean {
  return (
    settings.uniEnabled &&
    settings.examName.trim().length > 0 &&
    settings.examAt !== null &&
    settings.creditPoints !== null &&
    settings.examAttempt !== null &&
    settings.personalDifficulty !== null
  )
}

export function rankExamPriorities(
  items: readonly {
    deckId: number
    name: string
    settings: DeckSettings
    plan: LearningPlan
  }[],
  now: Date
): ExamPriority[] {
  const ranked = items
    .filter((item) => canRankExam(item.settings))
    .map((item) => {
      const factors = priorityFactors(item.settings, item.plan, now)
      const raw = factors.reduce((sum, factor) => sum + factor.score * factor.weight, 0)

      return {
        deckId: item.deckId,
        name: item.name,
        examAt: item.settings.examAt ?? 0,
        attempt: item.settings.examAttempt ?? 1,
        raw,
        factors,
        summary: prioritySummary(item.settings, item.plan, now),
      }
    })
    .sort(
      (left, right) =>
        right.raw - left.raw || left.examAt - right.examAt || right.attempt - left.attempt || left.deckId - right.deckId
    )

  return ranked.map((item, index) => ({
    deckId: item.deckId,
    score: Math.round(item.raw * 100),
    rank: index + 1,
    rankedCount: ranked.length,
    summary: item.summary,
    factors: item.factors,
  }))
}

export function formatPercent(ratio: number | null): string {
  if (ratio === null) {
    return '—'
  }

  return `${Math.round(ratio * 100)} %`
}

function priorityFactors(settings: DeckSettings, plan: LearningPlan, now: Date): PriorityFactor[] {
  const days = calendarDaysBetween(now, settings.examAt ?? now.getTime())
  const urgency = days < 0 ? 1 : 1 / (1 + days / URGENCY_HORIZON_DAYS)
  const attempt = ATTEMPT_SCORE[settings.examAttempt ?? 1]
  const credits = clamp01((settings.creditPoints ?? 0) / MAX_CREDIT_POINTS)
  const difficulty = DIFFICULTY_SCORE[settings.personalDifficulty ?? 'mittel']
  const workload = 1 - Math.exp(-(plan.newCount + plan.dueCount) / WORKLOAD_SCALE)
  const progress = plan.total === 0 ? 0 : 1 - plan.introduced / plan.total

  return [
    {
      key: 'urgency',
      label: 'Zeitdruck',
      score: clamp01(urgency),
      weight: PRIORITY_WEIGHTS.urgency,
      detail: urgencyDetail(days),
    },
    {
      key: 'attempt',
      label: 'Prüfungsversuch',
      score: attempt,
      weight: PRIORITY_WEIGHTS.attempt,
      detail: `${ATTEMPT_LABELS[settings.examAttempt ?? 1]}. Der dritte Versuch wiegt am stärksten, bleibt aber ein Teilfaktor.`,
    },
    {
      key: 'credits',
      label: 'Credit Points',
      score: credits,
      weight: PRIORITY_WEIGHTS.credits,
      detail: `${settings.creditPoints} CP beschreiben den Umfang, nicht die persönliche Schwierigkeit.`,
    },
    {
      key: 'difficulty',
      label: 'Persönliche Schwierigkeit',
      score: difficulty,
      weight: PRIORITY_WEIGHTS.difficulty,
      detail: DIFFICULTY_LABELS[settings.personalDifficulty ?? 'mittel'],
    },
    {
      key: 'workload',
      label: 'Restaufwand',
      score: clamp01(workload),
      weight: PRIORITY_WEIGHTS.workload,
      detail: `${plan.newCount} neue Karten und ${plan.dueCount} fällige Wiederholungen.`,
    },
    {
      key: 'progress',
      label: 'Einführungslücke',
      score: clamp01(progress),
      weight: PRIORITY_WEIGHTS.progress,
      detail:
        plan.total === 0
          ? 'Der Stapel enthält noch keine Karten.'
          : `${plan.introduced} von ${plan.total} Karten sind eingeführt.`,
    },
  ]
}

function prioritySummary(settings: DeckSettings, plan: LearningPlan, now: Date): string {
  const days = calendarDaysBetween(now, settings.examAt ?? now.getTime())
  const when = days < 0 ? `seit ${Math.abs(days)} Tagen vorbei` : days === 0 ? 'heute' : `noch ${days} Tage`

  return `${ATTEMPT_LABELS[settings.examAttempt ?? 1]} · ${when} · ${settings.creditPoints} CP · ${DIFFICULTY_LABELS[settings.personalDifficulty ?? 'mittel']} · ${plan.newCount} neue Karten`
}

function resolveTarget(settings: DeckSettings): {
  targetAt: number | null
  reason: 'introduce' | 'exam' | 'exam_before_wish' | null
} {
  if (!settings.uniEnabled) {
    return { targetAt: null, reason: null }
  }

  const intro = settings.introduceBy
  const exam = settings.examAt

  if (intro === null && exam === null) {
    return { targetAt: null, reason: null }
  }

  if (intro !== null && exam !== null) {
    if (intro <= exam) {
      return { targetAt: intro, reason: 'introduce' }
    }

    return { targetAt: exam, reason: 'exam_before_wish' }
  }

  if (intro !== null) {
    return { targetAt: intro, reason: 'introduce' }
  }

  return { targetAt: exam, reason: 'exam' }
}

function deadlineFor(
  settings: DeckSettings,
  targetAt: number | null,
  studyDays: number | null,
  overdue: boolean
): DeadlineStatus {
  if (!settings.uniEnabled) {
    return 'off'
  }

  if (targetAt === null) {
    return 'unset'
  }

  if (overdue) {
    return 'overdue'
  }

  if ((studyDays ?? 0) === 0) {
    return 'no_study_day'
  }

  return 'ok'
}

function recommendNewCards(remainingNew: number, studyDays: number): number {
  if (remainingNew <= 0) {
    return 0
  }

  if (studyDays <= 0) {
    return remainingNew
  }

  return Math.ceil(remainingNew / studyDays)
}

function assessBudget(
  plannedNew: number,
  dueCount: number,
  minutesPerStudyDay: number | null
): { requiredMinutes: number | null; realistic: boolean | null; shortfallMinutes: number } {
  if (minutesPerStudyDay === null) {
    return { requiredMinutes: null, realistic: null, shortfallMinutes: 0 }
  }

  const requiredMinutes = plannedNew * MINUTES_PER_NEW_CARD + dueCount * MINUTES_PER_DUE_REVIEW

  return {
    requiredMinutes,
    realistic: requiredMinutes <= minutesPerStudyDay,
    shortfallMinutes: Math.max(0, requiredMinutes - minutesPerStudyDay),
  }
}

function buildNotices(input: {
  settings: DeckSettings
  target: { targetAt: number | null; reason: 'introduce' | 'exam' | 'exam_before_wish' | null }
  deadlineStatus: DeadlineStatus
  newCount: number
  dueCount: number
  activeDailyGoal: number | null
  recommendedNewPerDay: number | null
  goalOverridden: boolean
  budget: { requiredMinutes: number | null; realistic: boolean | null; shortfallMinutes: number }
  limitCoversGoal: boolean | null
}): PlanNotice[] {
  const notices: PlanNotice[] = []

  if (input.settings.uniEnabled && !canRankExam(input.settings)) {
    notices.push({
      code: 'incomplete',
      message: 'Der Uni-Plan ist unvollständig. Priorität und Tagesziel brauchen die Prüfungsangaben.',
    })
  }

  if (input.target.reason === 'exam_before_wish') {
    notices.push({
      code: 'wish_after_exam',
      message:
        'Das Wunschdatum liegt nach dem Prüfungstermin. Für das Tagesziel zählt deshalb der Prüfungstermin. Die FSRS-Termine bleiben unverändert.',
    })
  }

  if (input.deadlineStatus === 'overdue' && input.newCount > 0) {
    notices.push({
      code: 'overdue',
      message: `Der Zieltermin ist überschritten. Es bleiben ${input.newCount} neue Karten. Das empfohlene Tagesziel entspricht dieser Restmenge und verschiebt keine Wiederholungen.`,
    })
  }

  if (input.deadlineStatus === 'no_study_day' && input.newCount > 0) {
    notices.push({
      code: 'no_study_day',
      message:
        'Bis zum Zieldatum liegt kein ausgewählter Lerntag mehr. Das empfohlene Tagesziel ist die gesamte Restmenge neuer Karten.',
    })
  }

  if (input.limitCoversGoal === false) {
    const goalName = input.goalOverridden ? 'Das manuelle Tagesziel' : 'Das empfohlene Tagesziel'
    const goal = input.activeDailyGoal ?? input.recommendedNewPerDay ?? 0
    notices.push({
      code: 'limit_short',
      message: `${goalName} von ${goal} neuen Karten liegt über dem gespeicherten Tageslimit von ${input.settings.newCardsPerDay}. Das Limit wird dadurch nicht angehoben. Zusätzliche Karten kannst du nur für den aktuellen Tag freigeben.`,
    })
  }

  if (input.budget.realistic === false && input.budget.requiredMinutes !== null) {
    notices.push({
      code: 'budget_short',
      message: `Das Pensum braucht schätzungsweise ${input.budget.requiredMinutes} Minuten (${MINUTES_PER_NEW_CARD} Minuten je neue Karte, ${MINUTES_PER_DUE_REVIEW} Minute je fällige Wiederholung). Das Zeitbudget ist ${input.settings.minutesPerStudyDay} Minuten, es fehlen etwa ${input.budget.shortfallMinutes}. Das ist eine Planungshilfe und keine Aussage über die Erinnerungsleistung.`,
    })
  }

  return notices
}

function recommendationDetail(
  newCount: number,
  studyDays: number | null,
  recommended: number | null,
  targetAt: number | null
): string | null {
  if (recommended === null || studyDays === null || targetAt === null) {
    return null
  }

  if (newCount === 0) {
    return 'Es sind keine neuen Karten mehr übrig. Das empfohlene Tagesziel ist 0.'
  }

  if (studyDays <= 0) {
    return `Es bleiben ${newCount} neue Karten und kein Lerntag im Zielzeitraum. Das empfohlene Tagesziel ist deshalb ${newCount}.`
  }

  return `${recommended} neue Karten pro Lerntag: ${newCount} noch neue Karten geteilt durch ${studyDays} verbleibende Lerntage bis ${formatGermanDate(targetAt)}, aufgerundet.`
}

function overrideDetail(override: number | null, recommended: number | null): string | null {
  if (override === null) {
    return null
  }

  const recommendation = recommended === null ? 'keine automatische Empfehlung' : `Empfehlung ${recommended}`

  return `Manuelles Tagesziel: ${override}. ${recommendation}. Das Tageslimit bleibt davon getrennt.`
}

function scheduleLabel(
  status: DeadlineStatus,
  studyDays: number | null,
  target: { targetAt: number | null; reason: 'introduce' | 'exam' | 'exam_before_wish' | null }
): string | null {
  if (status === 'off' || target.targetAt === null || studyDays === null) {
    return null
  }

  const date = formatGermanDate(target.targetAt)
  const reason =
    target.reason === 'exam_before_wish'
      ? 'Prüfungstermin, weil er vor dem Wunschdatum liegt'
      : target.reason === 'exam'
        ? 'Prüfungstermin'
        : 'Wunschdatum'

  if (status === 'overdue') {
    return `Zieltermin ${date} ist überschritten (${reason}).`
  }

  if (status === 'no_study_day') {
    return `Kein ausgewählter Lerntag bis ${date} (${reason}).`
  }

  const dayWord = studyDays === 1 ? '1 Lerntag' : `${studyDays} Lerntage`

  return `Noch ${dayWord} bis ${date} (${reason}).`
}

function urgencyDetail(days: number): string {
  if (days < 0) {
    return `Prüfung seit ${Math.abs(days)} Tagen vorbei.`
  }

  if (days === 0) {
    return 'Prüfung heute.'
  }

  if (days === 1) {
    return 'Noch 1 Tag bis zur Prüfung.'
  }

  return `Noch ${days} Tage bis zur Prüfung.`
}

function average(values: number[]): number {
  if (values.length === 0) {
    return 0
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.min(1, Math.max(0, value))
}
