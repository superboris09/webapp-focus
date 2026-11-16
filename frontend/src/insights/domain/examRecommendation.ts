import { INSIGHTS_CONFIG, type InsightsConfig } from './config'
import { addDays, daysBetween, eachDate } from './dates'
import type {
  DailyStudyRollup,
  ExamInput,
  ExamRecommendation,
  HourProjection,
  InsightsSnapshot,
  Reason,
  ReasonCode,
  Verdict,
} from './types'

export interface PacePlan {
  daysLeft: number
  requiredHours: number
  pacePerDay: number
  projectedHours: number
  paceRatio: number
  remaining: number
  hoursPerDayNeeded: number
  hoursPerWeekNeeded: number
  feasible: boolean
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

function clampScore(value: number) {
  return Math.min(100, Math.max(0, value))
}

function assertFiniteHours(name: string, value: number) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} must be >= 0`)
}

function validate(input: ExamInput) {
  if (!(input.ects > 0)) throw new RangeError('ects must be > 0')
  assertFiniteHours('hoursStudied', input.hoursStudied)
  assertFiniteHours('hoursLastWindow', input.hoursLastWindow)
  daysBetween(input.termStart, input.today)
  daysBetween(input.today, input.examDate)
}

/** Shared by the score and the dotted projection line. */
export function planExam(input: ExamInput, cfg: InsightsConfig = INSIGHTS_CONFIG): PacePlan {
  validate(input)
  const daysLeft = daysBetween(input.today, input.examDate)
  const requiredHours = input.ects * cfg.HOURS_PER_ECTS * cfg.SELF_STUDY_SHARE
  const pacePerDay = input.hoursLastWindow / cfg.PACE_WINDOW_DAYS
  const projectedHours = input.hoursStudied + pacePerDay * Math.max(0, daysLeft)
  const paceRatio = requiredHours === 0 ? 0 : projectedHours / requiredHours
  const remaining = Math.max(0, requiredHours - input.hoursStudied)
  const hoursPerDayNeeded = daysLeft === 0 ? (remaining > 0 ? Number.POSITIVE_INFINITY : 0) : remaining / daysLeft
  const hoursPerWeekNeeded = hoursPerDayNeeded * 7
  const feasible = hoursPerDayNeeded <= cfg.MAX_HOURS_PER_DAY
  return {
    daysLeft,
    requiredHours,
    pacePerDay,
    projectedHours,
    paceRatio,
    remaining,
    hoursPerDayNeeded,
    hoursPerWeekNeeded,
    feasible,
  }
}

export function verdictFor(
  score: number,
  paceRatio: number,
  feasible: boolean,
  cfg: InsightsConfig = INSIGHTS_CONFIG,
): Verdict {
  if (!feasible) return 'postpone'
  if (score >= cfg.LIKELY_MIN_SCORE && paceRatio >= cfg.LIKELY_MIN_PACE_RATIO) return 'likely'
  if (score >= cfg.POSSIBLE_MIN_SCORE) return 'possible'
  return 'postpone'
}

function aboutHours(hours: number) {
  if (!Number.isFinite(hours)) return 'the exam day'
  return `about ${Math.round(hours)} h`
}

function reason(code: ReasonCode, message: string, values?: Record<string, number>): Reason {
  return values ? { code, message, values } : { code, message }
}

function collectReasons(
  input: ExamInput,
  plan: PacePlan,
  score: number,
  coverage: number,
  quizAccuracy: number | null,
  cfg: InsightsConfig,
): Reason[] {
  const reasons: Reason[] = []
  if (!plan.feasible) {
    const load = Number.isFinite(plan.hoursPerDayNeeded) ? Math.round(plan.hoursPerDayNeeded) : null
    reasons.push(
      reason(
        'INFEASIBLE_DAILY_LOAD',
        load === null
          ? 'The exam is today and some hours are still open. Postponing is a valid plan.'
          : `This plan would need ${aboutHours(plan.hoursPerDayNeeded)} a day. Postponing is a valid plan.`,
        { hoursPerDay: plan.hoursPerDayNeeded },
      ),
    )
  }
  if (score >= cfg.LIKELY_MIN_SCORE && plan.paceRatio < cfg.LIKELY_MIN_PACE_RATIO) {
    reasons.push(
      reason(
        'PACE_BELOW_TARGET',
        `The pace sits under the line for Likely. The projection reaches ${Math.round(plan.paceRatio * 100)}% of the hours this module usually needs.`,
        { paceRatio: plan.paceRatio },
      ),
    )
  }
  if (plan.paceRatio >= 1) {
    reasons.push(
      reason(
        'ON_TRACK',
        `At this pace: ${aboutHours(plan.projectedHours)} by exam day. That covers ${aboutHours(plan.requiredHours)}, which is what this module usually needs.`,
        { projected: plan.projectedHours, required: plan.requiredHours },
      ),
    )
  } else {
    reasons.push(
      reason(
        'BEHIND_PACE',
        `At this pace: ${aboutHours(plan.projectedHours)} by exam day. The plan needs ${aboutHours(plan.requiredHours)}.`,
        { projected: plan.projectedHours, required: plan.requiredHours },
      ),
    )
  }
  if (coverage < cfg.COVERAGE_LOW) {
    reasons.push(reason('LOW_COVERAGE', 'A smaller share of the chapters is covered so far.', { coverage }))
  } else if (coverage >= cfg.COVERAGE_STRONG) {
    reasons.push(reason('STRONG_COVERAGE', 'Most of the chapters are covered.', { coverage }))
  }
  if (quizAccuracy === null) {
    reasons.push(reason('NO_QUIZ_DATA', 'Quiz results are not in this estimate yet.'))
  } else if (quizAccuracy < cfg.ACCURACY_LOW) {
    reasons.push(reason('LOW_ACCURACY', 'Quiz answers are still uneven. More practice can lift them.', { accuracy: quizAccuracy }))
  } else if (quizAccuracy >= cfg.ACCURACY_STRONG) {
    reasons.push(reason('STRONG_ACCURACY', 'Quiz answers are landing well.', { accuracy: quizAccuracy }))
  }
  if (input.ects >= cfg.HEAVY_MODULE_ECTS) {
    reasons.push(reason('HEAVY_MODULE', 'This module carries a large credit load.', { ects: input.ects }))
  }
  if (input.priority === 'high') reasons.push(reason('HIGH_PRIORITY', 'You marked this exam as high priority.'))
  if (input.priority === 'low') reasons.push(reason('LOW_PRIORITY', 'You marked this exam as low priority.'))
  return reasons.slice(0, cfg.MAX_REASONS)
}

export function writeExamThisTerm(input: ExamInput, cfg: InsightsConfig = INSIGHTS_CONFIG): ExamRecommendation {
  const plan = planExam(input, cfg)
  const coverage = clamp01(input.coverage)
  const quizAccuracy = input.quizAccuracy === null ? null : clamp01(input.quizAccuracy)

  if (plan.daysLeft < 0) {
    return {
      score: 0,
      verdict: 'postpone',
      reasons: [reason('EXAM_PASSED', 'This exam date has passed.')],
      requiredHours: plan.requiredHours,
      projectedHours: input.hoursStudied,
      paceRatio: plan.requiredHours === 0 ? 0 : input.hoursStudied / plan.requiredHours,
      hoursPerDayNeeded: 0,
      hoursPerWeekNeeded: 0,
      daysLeft: plan.daysLeft,
    }
  }

  const paceComponent = Math.min(plan.paceRatio, 1) * 100
  const coverageComponent = coverage * 100
  const priorityComponent = cfg.PRIORITY_SCORE[input.priority]
  let raw: number
  if (quizAccuracy === null) {
    const weight = cfg.WEIGHTS.pace + cfg.WEIGHTS.coverage + cfg.WEIGHTS.priority
    raw =
      (cfg.WEIGHTS.pace * paceComponent +
        cfg.WEIGHTS.coverage * coverageComponent +
        cfg.WEIGHTS.priority * priorityComponent) /
      weight
  } else {
    const accuracyComponent = quizAccuracy * 100
    raw =
      cfg.WEIGHTS.pace * paceComponent +
      cfg.WEIGHTS.coverage * coverageComponent +
      cfg.WEIGHTS.accuracy * accuracyComponent +
      cfg.WEIGHTS.priority * priorityComponent
  }
  let score = Math.round(clampScore(raw))
  if (!plan.feasible) score = Math.min(score, cfg.POSSIBLE_MIN_SCORE - 1)

  return {
    score,
    verdict: verdictFor(score, plan.paceRatio, plan.feasible, cfg),
    reasons: collectReasons(input, plan, score, coverage, quizAccuracy, cfg),
    requiredHours: plan.requiredHours,
    projectedHours: plan.projectedHours,
    paceRatio: plan.paceRatio,
    hoursPerDayNeeded: plan.hoursPerDayNeeded,
    hoursPerWeekNeeded: plan.hoursPerWeekNeeded,
    daysLeft: plan.daysLeft,
  }
}

export function sumModuleHours(
  rows: readonly DailyStudyRollup[],
  moduleId: string,
  start: string,
  end: string,
) {
  let minutes = 0
  for (const row of rows) {
    if (row.moduleId !== moduleId) continue
    if (row.date < start || row.date > end) continue
    minutes += row.focusMinutes
  }
  return minutes / 60
}

export function toExamInput(
  snapshot: InsightsSnapshot,
  moduleId: string,
  today: string,
  cfg: InsightsConfig = INSIGHTS_CONFIG,
): ExamInput {
  const module = snapshot.modules.find((item) => item.id === moduleId)
  if (!module) throw new RangeError(`Unknown module: ${moduleId}`)
  if (!module.exam) throw new RangeError(`Module has no exam: ${moduleId}`)
  if (!(module.ects > 0)) throw new RangeError('ects must be > 0')
  daysBetween(snapshot.term.start, today)
  daysBetween(today, module.exam.date)

  const hoursStudied = sumModuleHours(snapshot.dailyStudy, moduleId, snapshot.term.start, today)
  const windowStart = addDays(today, -(cfg.PACE_WINDOW_DAYS - 1))
  const hoursLastWindow = sumModuleHours(snapshot.dailyStudy, moduleId, windowStart, today)

  const chapters = snapshot.chapters.filter((chapter) => chapter.moduleId === moduleId)
  let coverage = 0
  if (chapters.length > 0) {
    const weighted = chapters.reduce((sum, chapter) => {
      if (chapter.status === 'done') return sum + 1
      if (chapter.status === 'in_progress') return sum + 0.5
      return sum
    }, 0)
    coverage = weighted / chapters.length
  }

  let answered = 0
  let correct = 0
  for (const row of snapshot.dailyQuiz) {
    if (row.moduleId !== moduleId) continue
    if (row.date < snapshot.term.start || row.date > today) continue
    answered += row.questionsAnswered
    correct += row.questionsCorrect
  }
  const quizAccuracy = answered >= cfg.QUIZ_MIN_QUESTIONS ? correct / answered : null

  return {
    moduleId,
    ects: module.ects,
    priority: module.priority,
    examDate: module.exam.date,
    termStart: snapshot.term.start,
    today,
    hoursStudied,
    hoursLastWindow,
    coverage,
    quizAccuracy,
  }
}

function windowPace(
  rows: readonly DailyStudyRollup[],
  moduleId: string,
  today: string,
  windowDays: number,
) {
  const start = addDays(today, -(windowDays - 1))
  return sumModuleHours(rows, moduleId, start, today) / windowDays
}

export function projectHours(
  input: ExamInput,
  dailyStudy: readonly DailyStudyRollup[],
  cfg: InsightsConfig = INSIGHTS_CONFIG,
): HourProjection {
  const plan = planExam(input, cfg)
  const daysLeft = Math.max(0, plan.daysLeft)
  const actual: HourProjection['actual'] = []
  let running = 0
  for (const date of eachDate(input.termStart, input.today)) {
    running += sumModuleHours(dailyStudy, input.moduleId, date, date)
    actual.push({ date, hours: running })
  }

  const projected: HourProjection['projected'] = []
  for (let day = 0; day <= daysLeft; day += 1) {
    projected.push({
      date: addDays(input.today, day),
      hours: input.hoursStudied + plan.pacePerDay * day,
    })
  }

  const slow = Math.min(
    windowPace(dailyStudy, input.moduleId, input.today, cfg.BAND_SHORT_DAYS),
    windowPace(dailyStudy, input.moduleId, input.today, cfg.BAND_LONG_DAYS),
  )
  const fast = Math.max(
    windowPace(dailyStudy, input.moduleId, input.today, cfg.BAND_SHORT_DAYS),
    windowPace(dailyStudy, input.moduleId, input.today, cfg.BAND_LONG_DAYS),
  )
  const bandLow: HourProjection['bandLow'] = []
  const bandHigh: HourProjection['bandHigh'] = []
  for (let day = 0; day <= daysLeft; day += 1) {
    const date = addDays(input.today, day)
    bandLow.push({ date, hours: input.hoursStudied + slow * day })
    bandHigh.push({ date, hours: input.hoursStudied + fast * day })
  }

  const span = daysBetween(input.termStart, input.examDate)
  const required: HourProjection['required'] = eachDate(input.termStart, input.examDate).map((date) => {
    const along = daysBetween(input.termStart, date)
    const hours = span <= 0 ? (along === 0 ? 0 : plan.requiredHours) : (plan.requiredHours * along) / span
    return { date, hours }
  })

  return { actual, projected, bandLow, bandHigh, required, examDate: input.examDate }
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  likely: 'Likely',
  possible: 'Possible',
  postpone: 'Consider postponing',
}
