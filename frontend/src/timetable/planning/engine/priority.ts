import type { PreparedInput } from './input'
import type { ModuleDemand } from './demand'
import type { PriorityExplanation } from './types'
import { dayDistance } from './demand'
import { intersectIntervals, subtractIntervals, totalMinutes, toMinutes } from './intervals'
import { addDays, weekStart } from '../../learning-blocks/calendar'
import { dailyWindows } from './availability'
import { resolveCommitmentsOnDates } from './commitments'
import { t } from '../../../i18n/translate'

/** Conservative profile-based estimate, not a reservation or promise of future free time. */
export function typicalWeeklyCapacity(input: PreparedInput): number {
  return Math.min(input.profile.maxWeeklySelfStudyMinutes, input.profile.days.reduce((sum, day) => sum + Math.min(day.maxSelfStudyMinutes,
    totalMinutes(day.allowedWindows.map(window => ({ start: toMinutes(window.startTime), end: toMinutes(window.endTime) })))), 0))
}

/** Up to a year of known calendar constraints, then an explicitly disclosed extrapolation. */
export function estimateCapacityBeforeExam(input: PreparedInput, examDate: string): { minutes: number; extrapolated: boolean } {
  const daysRemaining = Math.max(0, dayDistance(input.clock.today, examDate))
  const sampleDays = Math.min(366, daysRemaining)
  const dates = Array.from({ length: sampleDays }, (_, index) => addDays(input.clock.today, index))
  const commitments = resolveCommitmentsOnDates(input.settings, dates)
  const weeklyUsed = new Map<string, number>()
  const existingByDay = new Map<string, typeof input.existingBlocks>()
  for (const block of input.existingBlocks) {
    const week = weekStart(block.date)
    weeklyUsed.set(week, (weeklyUsed.get(week) ?? 0) + toMinutes(block.endTime) - toMinutes(block.startTime))
    existingByDay.set(block.date, [...(existingByDay.get(block.date) ?? []), block])
  }
  let capacity = 0
  for (const date of dates) {
    const day = dailyWindows(input, date, commitments)
    const existing = existingByDay.get(date) ?? []
    let free = subtractIntervals(day.free, existing.map(block => ({ start: toMinutes(block.startTime) - input.profile.minimumBreakMinutes,
      end: toMinutes(block.endTime) + input.profile.minimumBreakMinutes })))
    if (date === input.clock.today) free = input.clock.earliestMinute < 1439 ? intersectIntervals(free, [{ start: input.clock.earliestMinute, end: 1439 }]) : []
    const dayUsed = existing.reduce((sum, block) => sum + toMinutes(block.endTime) - toMinutes(block.startTime), 0)
    const week = weekStart(date)
    const minutes = Math.max(0, Math.min(totalMinutes(free), day.maxMinutes - dayUsed, input.profile.maxWeeklySelfStudyMinutes - (weeklyUsed.get(week) ?? 0)))
    weeklyUsed.set(week, (weeklyUsed.get(week) ?? 0) + minutes)
    capacity += minutes
  }
  return { minutes: capacity + (daysRemaining - sampleDays) / 7 * typicalWeeklyCapacity(input), extrapolated: daysRemaining > sampleDays }
}

export function calculatePriority(input: PreparedInput, demand: ModuleDemand): PriorityExplanation {
  const module = demand.module
  const days = module.examDate === null ? null : Math.max(0, dayDistance(input.clock.today, module.examDate))
  const estimate = module.examDate === null ? null : estimateCapacityBeforeExam(input, module.examDate)
  const estimatedMinutesBeforeExam = estimate?.minutes ?? null
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const weights = input.rules.weights
  const round = (value: number) => Math.round(value * 10000) / 10000
  const pressure = demand.demand?.remainingMinutes === null || demand.demand?.remainingMinutes === undefined || estimatedMinutesBeforeExam === null
    ? 0 : estimatedMinutesBeforeExam === 0 ? demand.demand.remainingMinutes > 0 ? 1 : 0 : clamp(demand.demand.remainingMinutes / estimatedMinutesBeforeExam)
  const components: PriorityExplanation['components'] = [
    { factor: 'exam', points: round(weights.exam * (days === null ? 0 : clamp(1 - days / input.rules.nearExamDays))), explanation: days === null ? t('timetable.engine.noExamDate') : t('timetable.engine.examInDays', { days }) },
    { factor: 'pressure', points: round(weights.pressure * pressure), explanation: estimatedMinutesBeforeExam === null || demand.demand?.remainingMinutes === null || demand.demand?.remainingMinutes === undefined
      ? t('timetable.engine.unknownPressure')
      : t('timetable.engine.pressure', { remaining: demand.demand.remainingMinutes, capacity: Math.floor(estimatedMinutesBeforeExam), extra: estimate?.extrapolated ? t('timetable.engine.extrapolated') : '' }) },
    { factor: 'difficulty', points: round(weights.difficulty * ({ easy: 1 / 3, medium: 2 / 3, hard: 1 }[module.difficulty])), explanation: t('timetable.engine.difficulty', { level: t(`timetable.engine.${module.difficulty}`) }) },
    { factor: 'attempt', points: round(weights.attempt * clamp((module.examAttempt - 1) / Math.max(1, input.rules.attemptReference - 1))), explanation: t('timetable.engine.attempt', { count: module.examAttempt }) },
    { factor: 'credits', points: round(weights.credits * clamp(module.creditPoints / input.rules.creditReference)), explanation: t('timetable.engine.credits', { credits: module.creditPoints }) },
  ]
  return { score: round(components.reduce((sum, part) => sum + part.points, 0)), components, estimatedMinutesBeforeExam }
}
