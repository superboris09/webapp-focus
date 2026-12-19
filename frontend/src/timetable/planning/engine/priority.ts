import type { PreparedInput } from './input'
import type { ModuleDemand } from './demand'
import type { PriorityExplanation } from './types'
import { dayDistance } from './demand'
import { intersectIntervals, subtractIntervals, totalMinutes, toMinutes } from './intervals'
import { addDays, weekStart } from '../../learning-blocks/calendar'
import { dailyWindows } from './availability'
import { resolveCommitmentsOnDates } from './commitments'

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
    { factor: 'exam', points: round(weights.exam * (days === null ? 0 : clamp(1 - days / input.rules.nearExamDays))), explanation: days === null ? 'Kein Prüfungsdatum bekannt.' : `Prüfung in ${days} Kalendertagen; am Prüfungstag wird nicht automatisch gelernt.` },
    { factor: 'pressure', points: round(weights.pressure * pressure), explanation: estimatedMinutesBeforeExam === null || demand.demand?.remainingMinutes === null || demand.demand?.remainingMinutes === undefined
      ? 'Restaufwand oder Prüfungstermin unbekannt; kein Aufwandsdruck erfunden.'
      : `${demand.demand.remainingMinutes} Minuten Restaufwand gegenüber geschätzt ${Math.floor(estimatedMinutesBeforeExam)} Minuten Selbstlernkapazität bis zur Prüfung. Bekannte Termine und Abwesenheiten sind berücksichtigt; neue Pausen und andere Module können die Schätzung verringern.${estimate?.extrapolated ? ' Zeit nach dem ersten Jahr wird anhand des Wochenprofils hochgerechnet.' : ''}` },
    { factor: 'difficulty', points: round(weights.difficulty * ({ easy: 1 / 3, medium: 2 / 3, hard: 1 }[module.difficulty])), explanation: `Individuelle Schwierigkeit: ${{ easy: 'leicht', medium: 'mittel', hard: 'schwer' }[module.difficulty]}.` },
    { factor: 'attempt', points: round(weights.attempt * clamp((module.examAttempt - 1) / Math.max(1, input.rules.attemptReference - 1))), explanation: `Prüfungsversuch ${module.examAttempt}; der Beitrag ist begrenzt.` },
    { factor: 'credits', points: round(weights.credits * clamp(module.creditPoints / input.rules.creditReference)), explanation: `${module.creditPoints} CP sind ein ergänzendes Signal, keine Schätzung verbleibender Lernstunden.` },
  ]
  return { score: round(components.reduce((sum, part) => sum + part.points, 0)), components, estimatedMinutesBeforeExam }
}
