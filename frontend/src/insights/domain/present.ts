import { formatNumber } from '../../i18n/format'
import { getLanguage, localeFor } from '../../i18n/language'
import { t } from '../../i18n/translate'
import { INSIGHTS_CONFIG, type InsightsConfig } from './config'
import { countSessions } from './sessions'
import { addDays, daysBetween, eachDate, mondayOf, parseISODate, shortDate, weekdayIndex, weekdayName } from './dates'
import { projectHours, sumModuleHours, toExamInput, writeExamThisTerm } from './examRecommendation'
import type { HourProjection, InsightsSnapshot, ModuleStatus } from './types'
import {
  caloriesSentence,
  chaptersSentence,
  creditsSentence,
  focusPeriodSentence,
  sessionsPeriodSentence,
  formatDuration,
  MOOD_LABEL,
  moodSentence,
  nextExamSentence,
  pomodoroSentence,
  sleepSentence,
  STATUS_LABEL,
  stepsSentence,
  waterSentence,
  weeklyNeedSentence,
  type Period,
} from './wording'

export interface SeriesPoint {
  label: string
  actual: number | null
  goal: number | null
  previous: number | null
  /** The bucket includes today and the period has not finished. */
  inProgress?: boolean
}

export interface SlicePoint {
  label: string
  value: number
}

export interface TopicSeries {
  id: string
  name: string
  points: Array<{ label: string; value: number | null; previous: number | null }>
}

export interface GlanceModel {
  focusMinutes: number
  focusSentence: string
  sessions: number
  sessionsSentence: string
  chaptersDone: number
  chaptersInProgress: number
  chaptersNotStarted: number
  chaptersSentence: string
  nextExamDays: number
  nextExamSentence: string
  emptyWeek: boolean
  lightWeekSentence: string
}

export interface CreditModel {
  earned: number
  target: number
  sentence: string
  slices: SlicePoint[]
  modules: Array<{ id: string; name: string; ects: number; status: ModuleStatus; statusLabel: string }>
}

export interface WeeklyNeedModel {
  headline: string
  unit: string
  sentence: string
  rows: Array<{
    name: string
    perWeek: number
    perDay: number
    studiedThisWeek: number
    studiedLastWeek: number
    sentence: string
  }>
}

export interface ExamModel {
  moduleId: string
  name: string
  date: string
  dateLabel: string
  recommendation: ReturnType<typeof writeExamThisTerm>
  projection: HourProjection
}

export interface ReadinessRow {
  date: string
  label: string
  actual: number | null
  projected: number | null
  bandLow: number | null
  bandHigh: number | null
  required: number | null
  hoursActual: number | null
  hoursProjected: number | null
  hoursBandLow: number | null
  hoursBandHigh: number | null
  hoursRequired: number | null
}

export interface HealthModel {
  sleepSentence: string
  sleepValue: string
  stepsSentence: string
  stepsValue: string
  caloriesSentence: string
  caloriesValue: string
  waterSentence: string
  waterValue: string
  moodSentence: string
  moodLabel: string
  mood: 'low' | 'okay' | 'good' | null
}

function focusMinutes(snapshot: InsightsSnapshot, start: string, end: string) {
  let minutes = 0
  for (const row of snapshot.dailyStudy) {
    if (row.date < start || row.date > end) continue
    minutes += row.focusMinutes
  }
  return minutes
}

function sessionCount(snapshot: InsightsSnapshot, start: string, end: string) {
  return countSessions(snapshot.dailyStudy, start, end).total
}

function goalMinutes(snapshot: InsightsSnapshot, weekStart: string) {
  return snapshot.goals.find((goal) => goal.weekStart === weekStart)?.focusMinutesGoal ?? 0
}

export function buildGlance(snapshot: InsightsSnapshot, today: string): GlanceModel {
  const week = mondayOf(today)
  const lastStart = addDays(week, -7)
  const lastEnd = addDays(week, -1)
  const focus = focusMinutes(snapshot, week, today)
  const lastFocus = focusMinutes(snapshot, lastStart, lastEnd)
  const sessions = sessionCount(snapshot, week, today)
  const lastSessions = sessionCount(snapshot, lastStart, lastEnd)
  let done = 0
  let inProgress = 0
  let notStarted = 0
  for (const chapter of snapshot.chapters) {
    if (chapter.status === 'done') done += 1
    else if (chapter.status === 'in_progress') inProgress += 1
    else notStarted += 1
  }
  const upcoming = snapshot.modules
    .filter((module) => module.exam && module.exam.date >= today)
    .sort((left, right) => (left.exam!.date < right.exam!.date ? -1 : 1))
  const next = upcoming[0]
  const days = next?.exam ? Math.max(0, daysBetween(today, next.exam.date)) : 0
  return {
    focusMinutes: focus,
    focusSentence: focusPeriodSentence(focus, lastFocus, goalMinutes(snapshot, week), 'week', true),
    sessions,
    sessionsSentence: sessionsPeriodSentence(sessions, lastSessions, 'week', true),
    chaptersDone: done,
    chaptersInProgress: inProgress,
    chaptersNotStarted: notStarted,
    chaptersSentence: chaptersSentence(done, inProgress),
    nextExamDays: days,
    nextExamSentence: nextExamSentence(next?.name ?? null, next ? days : null),
    emptyWeek: focus <= 0,
    lightWeekSentence: lightWeekSentence(snapshot, today),
  }
}

function lightWeekSentence(snapshot: InsightsSnapshot, today: string) {
  let week = mondayOf(snapshot.term.start)
  const current = mondayOf(today)
  let lightestWeek = week
  let lightestMinutes = Number.POSITIVE_INFINITY
  let found = false
  while (week < current) {
    const end = addDays(week, 6)
    const minutes = focusMinutes(snapshot, week < snapshot.term.start ? snapshot.term.start : week, end)
    if (minutes < lightestMinutes) {
      lightestMinutes = minutes
      lightestWeek = week
      found = true
    }
    week = addDays(week, 7)
  }
  if (!found) return t('performance.lighterWeekFine')
  return t('performance.lightWeek', { date: displayShortDate(lightestWeek), time: formatDuration(lightestMinutes) })
}

function displayWeekday(iso: string) {
  if (getLanguage() === 'en') return weekdayName(iso)
  const { year, month, day } = parseISODate(iso)
  return new Intl.DateTimeFormat(localeFor(), { weekday: 'short' }).format(new Date(year, month - 1, day))
}

function displayShortDate(iso: string) {
  if (getLanguage() === 'en') return shortDate(iso)
  const { year, month, day } = parseISODate(iso)
  return new Intl.DateTimeFormat(localeFor(), { day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

export function studyPoints(snapshot: InsightsSnapshot, today: string, period: Period): SeriesPoint[] {
  return timePoints(snapshot, today, period, 'hours')
}

export function sessionPoints(snapshot: InsightsSnapshot, today: string, period: Period): SeriesPoint[] {
  return timePoints(snapshot, today, period, 'sessions')
}

export interface StackPoint {
  label: string
  finished: number
  endedEarly: number
  previousFinished: number | null
  previousEndedEarly: number | null
  inProgress?: boolean
}

export function pomodoroThisWeek(snapshot: InsightsSnapshot, today: string) {
  const week = mondayOf(today)
  const counts = countSessions(snapshot.dailyStudy, week, today)
  return { ...counts, sentence: pomodoroSentence(counts.finished, counts.endedEarly) }
}

export function sessionStacks(snapshot: InsightsSnapshot, today: string, period: Period): StackPoint[] {
  const read = (start: string, end: string) => countSessions(snapshot.dailyStudy, start, end)
  if (period === 'day') {
    const current = read(today, today)
    const previous = read(addDays(today, -1), addDays(today, -1))
    return [
      {
        label: t('performance.todayLabel'),
        finished: current.finished,
        endedEarly: current.endedEarly,
        previousFinished: previous.finished,
        previousEndedEarly: previous.endedEarly,
        inProgress: true,
      },
    ]
  }
  if (period === 'week') {
    const week = mondayOf(today)
    return eachDate(week, addDays(week, 6)).map((date) => {
      const current = date > today ? { finished: 0, endedEarly: 0 } : read(date, date)
      const previous = read(addDays(date, -7), addDays(date, -7))
      return {
        label: displayWeekday(date),
        finished: current.finished,
        endedEarly: current.endedEarly,
        previousFinished: previous.finished,
        previousEndedEarly: previous.endedEarly,
        inProgress: date === today,
      }
    })
  }
  const points: StackPoint[] = []
  let week = mondayOf(snapshot.term.start)
  const last = mondayOf(today)
  while (week <= last) {
    const from = week < snapshot.term.start ? snapshot.term.start : week
    const to = addDays(week, 6) > today ? today : addDays(week, 6)
    const current = read(from, to)
    points.push({
      label: displayShortDate(week),
      finished: current.finished,
      endedEarly: current.endedEarly,
      previousFinished: null,
      previousEndedEarly: null,
      inProgress: week === last,
    })
    week = addDays(week, 7)
  }
  return points
}

function timePoints(
  snapshot: InsightsSnapshot,
  today: string,
  period: Period,
  metric: 'hours' | 'sessions',
): SeriesPoint[] {
  const read = (start: string, end: string) => {
    if (metric === 'hours') return focusMinutes(snapshot, start, end) / 60
    return sessionCount(snapshot, start, end)
  }
  if (period === 'day') {
    const yesterday = addDays(today, -1)
    const week = mondayOf(today)
    const goal = metric === 'hours' ? goalMinutes(snapshot, week) / 60 / 7 : null
    return [
      {
        label: t('performance.todayLabel'),
        actual: read(today, today),
        goal,
        previous: read(yesterday, yesterday),
        inProgress: true,
      },
    ]
  }
  if (period === 'week') {
    const week = mondayOf(today)
    const goalDay = metric === 'hours' ? goalMinutes(snapshot, week) / 60 / 7 : null
    return eachDate(week, addDays(week, 6)).map((date) => ({
      label: displayWeekday(date),
      actual: date > today ? null : read(date, date),
      goal: goalDay,
      previous: read(addDays(date, -7), addDays(date, -7)),
      inProgress: date === today,
    }))
  }
  const points: SeriesPoint[] = []
  let week = mondayOf(snapshot.term.start)
  const last = mondayOf(today)
  while (week <= last) {
    const from = week < snapshot.term.start ? snapshot.term.start : week
    const to = addDays(week, 6) > today ? today : addDays(week, 6)
    const goal = metric === 'hours' ? goalMinutes(snapshot, week) / 60 : null
    points.push({
      label: displayShortDate(week),
      actual: read(from, to),
      goal: goal && goal > 0 ? goal : null,
      previous: null,
      inProgress: week === last,
    })
    week = addDays(week, 7)
  }
  return points
}

/** Hours and the matching sentence for the period selected on the study card. */
export function studyPeriodSummary(snapshot: InsightsSnapshot, today: string, period: Period) {
  const range = periodRange(snapshot, today, period)
  const minutes = focusMinutes(snapshot, range.start, range.end)
  const previous =
    range.previousStart && range.previousEnd ? focusMinutes(snapshot, range.previousStart, range.previousEnd) : 0
  const goal = periodGoalHours(snapshot, today, period) * 60
  const inProgress = period === 'term' ? today < snapshot.term.end : true
  return {
    minutes,
    sentence: focusPeriodSentence(minutes, previous, goal, period, inProgress),
  }
}

export function studyPeriodSentence(snapshot: InsightsSnapshot, today: string, period: Period) {
  return studyPeriodSummary(snapshot, today, period).sentence
}

export function pomodoroPeriod(snapshot: InsightsSnapshot, today: string, period: Period) {
  const points = sessionStacks(snapshot, today, period)
  const finished = points.reduce((sum, point) => sum + point.finished, 0)
  const endedEarly = points.reduce((sum, point) => sum + point.endedEarly, 0)
  return {
    finished,
    endedEarly,
    total: finished + endedEarly,
    sentence: pomodoroSentence(finished, endedEarly),
  }
}

export function quizPeriodPercent(snapshot: InsightsSnapshot, today: string, period: Period) {
  const range = periodRange(snapshot, today, period)
  let answered = 0
  let correct = 0
  for (const row of snapshot.dailyQuiz) {
    if (row.date < range.start || row.date > range.end) continue
    answered += row.questionsAnswered
    correct += row.questionsCorrect
  }
  if (answered === 0) return null
  return Math.round((correct / answered) * 100)
}

export function chapterSlices(snapshot: InsightsSnapshot): SlicePoint[] {
  let done = 0
  let inProgress = 0
  let notStarted = 0
  for (const chapter of snapshot.chapters) {
    if (chapter.status === 'done') done += 1
    else if (chapter.status === 'in_progress') inProgress += 1
    else notStarted += 1
  }
  return [
    { label: t('performance.chapterDone'), value: done },
    { label: t('performance.chapterInProgress'), value: inProgress },
    { label: t('performance.chapterNotStarted'), value: notStarted },
  ].filter((slice) => slice.value > 0)
}

export function quizSeries(snapshot: InsightsSnapshot, today: string, period: Period): TopicSeries[] {
  const ranges = bucketRanges(snapshot, today, period)
  return snapshot.modules.map((module) => ({
    id: module.id,
    name: module.name,
    points: ranges.map((range) => ({
      label: range.label,
      value: accuracy(snapshot, module.id, range.start, range.end),
      previous: range.previousStart ? accuracy(snapshot, module.id, range.previousStart, range.previousEnd!) : null,
    })),
  }))
}

function accuracy(snapshot: InsightsSnapshot, moduleId: string, start: string, end: string) {
  let answered = 0
  let correct = 0
  for (const row of snapshot.dailyQuiz) {
    if (row.moduleId !== moduleId || row.date < start || row.date > end) continue
    answered += row.questionsAnswered
    correct += row.questionsCorrect
  }
  if (answered <= 0) return null
  return (correct / answered) * 100
}

function bucketRanges(snapshot: InsightsSnapshot, today: string, period: Period) {
  if (period === 'day') {
    return [
      {
        label: t('performance.todayLabel'),
        start: today,
        end: today,
        previousStart: addDays(today, -1),
        previousEnd: addDays(today, -1),
      },
    ]
  }
  if (period === 'week') {
    const week = mondayOf(today)
    return eachDate(week, addDays(week, 6))
      .filter((date) => date <= today)
      .map((date) => ({
        label: displayWeekday(date),
        start: date,
        end: date,
        previousStart: addDays(date, -7),
        previousEnd: addDays(date, -7),
      }))
  }
  const ranges: Array<{ label: string; start: string; end: string; previousStart: string | null; previousEnd: string | null }> = []
  let week = mondayOf(snapshot.term.start)
  const last = mondayOf(today)
  while (week <= last) {
    ranges.push({
      label: displayShortDate(week),
      start: week < snapshot.term.start ? snapshot.term.start : week,
      end: addDays(week, 6) > today ? today : addDays(week, 6),
      previousStart: null,
      previousEnd: null,
    })
    week = addDays(week, 7)
  }
  return ranges
}

export function creditModel(snapshot: InsightsSnapshot): CreditModel {
  const earned = snapshot.modules
    .filter((module) => module.status === 'done')
    .reduce((sum, module) => sum + module.ects, 0)
  const modulesLeft = snapshot.modules.filter((module) => module.status !== 'done').length
  const byStatus = new Map<ModuleStatus, number>()
  for (const module of snapshot.modules) {
    byStatus.set(module.status, (byStatus.get(module.status) ?? 0) + module.ects)
  }
  const slices = (['done', 'in_progress', 'planned'] as const)
    .map((status) => ({ label: STATUS_LABEL[status], value: byStatus.get(status) ?? 0 }))
    .filter((slice) => slice.value > 0)
  return {
    earned,
    target: snapshot.term.creditsTarget,
    sentence: creditsSentence(earned, snapshot.term.creditsTarget, modulesLeft),
    slices,
    modules: snapshot.modules.map((module) => ({
      id: module.id,
      name: module.name,
      ects: module.ects,
      status: module.status,
      statusLabel: STATUS_LABEL[module.status],
    })),
  }
}

export function weeklyNeedModel(
  snapshot: InsightsSnapshot,
  today: string,
  cfg: InsightsConfig = INSIGHTS_CONFIG,
): WeeklyNeedModel {
  const week = mondayOf(today)
  const lastStart = addDays(week, -7)
  const lastEnd = addDays(week, -1)
  const rows = snapshot.modules
    .filter((module) => module.exam && module.exam.date >= today)
    .map((module) => {
      const recommendation = writeExamThisTerm(toExamInput(snapshot, module.id, today, cfg), cfg)
      return {
        name: module.name,
        perWeek: recommendation.hoursPerWeekNeeded,
        perDay: recommendation.hoursPerDayNeeded,
        studiedThisWeek: sumModuleHours(snapshot.dailyStudy, module.id, week, today),
        studiedLastWeek: sumModuleHours(snapshot.dailyStudy, module.id, lastStart, lastEnd),
        sentence: weeklyNeedSentence(module.name, recommendation.hoursPerDayNeeded, recommendation.hoursPerWeekNeeded),
        days: recommendation.daysLeft,
      }
    })
    .sort((left, right) => left.days - right.days)
  const first = rows[0]
  return {
    headline: first && Number.isFinite(first.perWeek) ? formatHoursValue(first.perWeek) : '0',
    unit: t('performance.hoursPerWeek'),
    sentence: first
      ? t('performance.soonestExam', { sentence: first.sentence })
      : t('performance.noExam'),
    rows,
  }
}

function formatHoursValue(hours: number) {
  const rounded = Math.round(hours * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function examModels(
  snapshot: InsightsSnapshot,
  today: string,
  cfg: InsightsConfig = INSIGHTS_CONFIG,
): ExamModel[] {
  return snapshot.modules
    .filter((module) => module.exam && module.exam.date >= today)
    .map((module) => {
      const input = toExamInput(snapshot, module.id, today, cfg)
      return {
        moduleId: module.id,
        name: module.name,
        date: module.exam!.date,
        dateLabel: displayShortDate(module.exam!.date),
        recommendation: writeExamThisTerm(input, cfg),
        projection: projectHours(input, snapshot.dailyStudy, cfg),
      }
    })
    .sort((left, right) => left.recommendation.daysLeft - right.recommendation.daysLeft)
}

export function readinessOf(hours: number, requiredHours: number) {
  if (!(requiredHours > 0)) return 0
  return Math.min(100, (hours / requiredHours) * 100)
}

export function readinessRows(
  projection: HourProjection,
  requiredHours: number,
  period: Period,
  today: string,
): ReadinessRow[] {
  const actual = new Map(projection.actual.map((point) => [point.date, point.hours]))
  const projected = new Map(projection.projected.map((point) => [point.date, point.hours]))
  const bandLow = new Map(projection.bandLow.map((point) => [point.date, point.hours]))
  const bandHigh = new Map(projection.bandHigh.map((point) => [point.date, point.hours]))
  const required = new Map(projection.required.map((point) => [point.date, point.hours]))
  const dates = projection.required.map((point) => point.date)
  const examDate = projection.examDate
  const first = dates[0]
  return dates
    .filter((date) => keepReadinessDate(date, period, today, examDate, first))
    .map((date) => {
      const hoursActual = actual.get(date) ?? null
      const hoursProjected = projected.get(date) ?? null
      const hoursBandLow = bandLow.get(date) ?? null
      const hoursBandHigh = bandHigh.get(date) ?? null
      const hoursRequired = required.get(date) ?? null
      return {
        date,
        label: displayShortDate(date),
        actual: hoursActual === null ? null : readinessOf(hoursActual, requiredHours),
        projected: hoursProjected === null ? null : readinessOf(hoursProjected, requiredHours),
        bandLow: hoursBandLow === null ? null : readinessOf(hoursBandLow, requiredHours),
        bandHigh: hoursBandHigh === null ? null : readinessOf(hoursBandHigh, requiredHours),
        required: hoursRequired === null ? null : readinessOf(hoursRequired, requiredHours),
        hoursActual,
        hoursProjected,
        hoursBandLow,
        hoursBandHigh,
        hoursRequired,
      }
    })
}

function keepReadinessDate(date: string, period: Period, today: string, examDate: string, first: string | undefined) {
  if (date === today || date === examDate || date === first) return true
  if (period === 'day') {
    const fromToday = daysBetween(today, date)
    return fromToday > 0 && fromToday % 7 === 0
  }
  if (period === 'week') return date >= mondayOf(today)
  return weekdayIndex(date) === 6
}

export function healthModel(snapshot: InsightsSnapshot): HealthModel {
  const days = snapshot.health ?? []
  const sleep = average(days.map((day) => day.sleepMinutes).filter(isNumber))
  const steps = average(days.map((day) => day.steps).filter(isNumber))
  const calories = average(days.map((day) => day.calories).filter(isNumber))
  const water = average(days.map((day) => day.waterMl).filter(isNumber))
  const latest = [...days].reverse().find((day) => day.mood)
  const mood = latest?.mood ?? null
  const sleepHours = sleep === null ? null : sleep / 60
  return {
    sleepSentence: sleepSentence(sleepHours),
    sleepValue: sleepHours === null ? '—' : formatHoursValue(sleepHours),
    stepsSentence: stepsSentence(steps),
    stepsValue: steps === null ? '—' : formatCountValue(steps),
    caloriesSentence: caloriesSentence(calories),
    caloriesValue: calories === null ? '—' : formatCountValue(calories),
    waterSentence: waterSentence(water),
    waterValue: water === null ? '—' : formatCountValue(water),
    moodSentence: moodSentence(mood ? MOOD_LABEL[mood] : null),
    moodLabel: mood ? MOOD_LABEL[mood] : '—',
    mood,
  }
}

function average(values: number[]) {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function isNumber(value: number | undefined): value is number {
  return typeof value === 'number'
}

function formatCountValue(value: number) {
  return formatNumber(Math.round(value), { maximumFractionDigits: 0 })
}

export interface PeriodRange {
  start: string
  end: string
  previousStart: string | null
  previousEnd: string | null
}

export function periodRange(snapshot: InsightsSnapshot, today: string, period: Period): PeriodRange {
  if (period === 'day') {
    return { start: today, end: today, previousStart: addDays(today, -1), previousEnd: addDays(today, -1) }
  }
  if (period === 'week') {
    const week = mondayOf(today)
    return { start: week, end: today, previousStart: addDays(week, -7), previousEnd: addDays(week, -1) }
  }
  return { start: snapshot.term.start, end: today, previousStart: null, previousEnd: null }
}

export function periodGoalHours(snapshot: InsightsSnapshot, today: string, period: Period) {
  if (period === 'day') return goalMinutes(snapshot, mondayOf(today)) / 60 / 7
  if (period === 'week') return goalMinutes(snapshot, mondayOf(today)) / 60
  let total = 0
  let week = mondayOf(snapshot.term.start)
  const last = mondayOf(today)
  while (week <= last) {
    total += goalMinutes(snapshot, week) / 60
    week = addDays(week, 7)
  }
  return total
}

export function healthSeries(
  snapshot: InsightsSnapshot,
  today: string,
  period: Period,
  field: 'sleepMinutes' | 'steps' | 'calories' | 'waterMl',
  asHours = false,
): SeriesPoint[] {
  const days = snapshot.health ?? []
  const read = (date: string) => {
    const match = days.find((day) => day.date === date)
    const raw = match?.[field]
    if (typeof raw !== 'number') return null
    return asHours ? raw / 60 : raw
  }
  if (period === 'day') {
    return [{ label: t('performance.todayLabel'), actual: read(today), goal: null, previous: read(addDays(today, -1)) }]
  }
  if (period === 'week') {
    const week = mondayOf(today)
    return eachDate(week, addDays(week, 6))
      .filter((date) => date <= today)
      .map((date) => ({
        label: displayWeekday(date),
        actual: read(date),
        goal: null,
        previous: read(addDays(date, -7)),
      }))
  }
  return days.map((day) => ({ label: displayShortDate(day.date), actual: read(day.date), goal: null, previous: null }))
}

export function focusShare(snapshot: InsightsSnapshot, today: string, period: Period): SlicePoint[] {
  const range = periodRange(snapshot, today, period)
  const totals = new Map<string, number>()
  let pomodoro = 0
  let notes = 0
  for (const row of snapshot.dailyStudy) {
    if (row.date < range.start || row.date > range.end) continue
    const hours = row.focusMinutes / 60
    if (row.moduleId) {
      totals.set(row.moduleId, (totals.get(row.moduleId) ?? 0) + hours)
      continue
    }
    if (row.source === 'pomodoro') {
      pomodoro += hours
      continue
    }
    if (row.source === 'notes') {
      notes += hours
      continue
    }
  }
  const slices = snapshot.modules
    .map((module) => ({ label: module.name, value: totals.get(module.id) ?? 0 }))
    .filter((slice) => slice.value > 0)
  let deleted = 0
  for (const [moduleId, value] of totals) {
    if (value <= 0) continue
    if (snapshot.modules.some((module) => module.id === moduleId)) continue
    deleted += value
  }
  if (deleted > 0) slices.push({ label: t('performance.deletedModule'), value: deleted })
  if (pomodoro > 0) slices.push({ label: t('performance.pomodoro'), value: pomodoro })
  if (notes > 0) slices.push({ label: t('performance.notes'), value: notes })
  return slices
}
