import type { ResolvedCommitment, MinuteInterval, ProposedBlock, PlanningWarning } from './types'
import type { PreparedInput } from './input'
import { resolveCommitments } from './commitments'
import { contains, intersectIntervals, mergeIntervals, overlaps, subtractIntervals, toMinutes, totalMinutes } from './intervals'
import { allocationMinutesInDays, calculateLearningTime } from './accounting'

export function dailyWindows(input: PreparedInput, date: string, commitments: readonly ResolvedCommitment[]) {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7 + 1
  const source = input.settings.dayOverrides.find(day => day.date === date) ?? input.profile.days.find(day => day.weekday === weekday)!
  const allowed = source.allowedWindows.map(window => ({ start: toMinutes(window.startTime), end: toMinutes(window.endTime) }))
  const preferred = source.preferredWindows.map(window => ({ start: toMinutes(window.startTime), end: toMinutes(window.endTime) }))
  const blocked: MinuteInterval[] = commitments.filter(commitment => commitment.date === date).map(commitment => ({ start: toMinutes(commitment.startTime), end: toMinutes(commitment.endTime) }))
  for (const absence of input.settings.absences) {
    if (date < absence.startDate || date > absence.endDate) continue
    blocked.push(absence.window ? { start: toMinutes(absence.window.startTime), end: toMinutes(absence.window.endTime) } : { start: 0, end: 1440 })
  }
  return { allowed: mergeIntervals(allowed), preferred: mergeIntervals(preferred), free: subtractIntervals(allowed, blocked), maxMinutes: source.maxSelfStudyMinutes }
}

export function computeAvailability(input: PreparedInput, proposed: readonly ProposedBlock[] = []) {
  const commitments = resolveCommitments(input.settings, input.days[0])
  const first = Date.parse(`${input.days[0]}T00:00:00Z`) - 2 * 86400000
  const last = Date.parse(`${input.days[6]}T00:00:00Z`) + 2 * 86400000
  const nearBlocks = input.existingBlocks.filter(block => {
    const date = Date.parse(`${block.date}T00:00:00Z`)
    return date >= first && date <= last
  })
  const pause = input.profile.minimumBreakMinutes * 60000
  const exactBarriers = (input.sessions ?? []).flatMap(session => session.allocations.flatMap(part => part.startedAt && part.endedAt
    ? [{ start: Date.parse(part.startedAt) - pause, end: Date.parse(part.endedAt) + pause }] : []))
  // Minutes-only entries on today have no known end: conservatively reserve a break after now.
  const unknownToday = (input.sessions ?? []).some(session => session.allocations.some(part => !part.endedAt && part.date === input.clock.today))
  if (unknownToday) exactBarriers.push({ start: Date.parse(input.planningInstant) - pause, end: Date.parse(input.planningInstant) + pause })
  const barriers = mergeIntervals([...input.clock.learningBarriers([...nearBlocks, ...proposed], input.profile.minimumBreakMinutes), ...exactBarriers])
  const balance = input.sessions === undefined ? undefined : calculateLearningTime({ weekOf: input.days[0], planningInstant: input.planningInstant,
    timeZone: input.profile.timeZone, blocks: input.existingBlocks, sessions: input.sessions, weeklyTargets: [], projectActualToTimeZone: true })
  const weeklyExisting = input.existingBlocks.filter(block => block.date >= input.days[0] && block.date <= input.days[6])
  const blockMinutes = (block: { startTime: string; endTime: string }) => toMinutes(block.endTime) - toMinutes(block.startTime)
  const existingMinutes = balance?.conservativeLoadMinutes ?? weeklyExisting.reduce((sum, block) => sum + blockMinutes(block), 0)
  const proposedMinutes = proposed.reduce((sum, block) => sum + blockMinutes(block), 0)
  const weeklyBudget = Math.floor(Math.max(0, input.profile.maxWeeklySelfStudyMinutes - existingMinutes - proposedMinutes))
  const warnings: PlanningWarning[] = balance?.warnings.map(warning => ({ code: warning.code, message: warning.message })) ?? []
  if (existingMinutes > input.profile.maxWeeklySelfStudyMinutes) warnings.push({ code: 'existing-week-overload', message: 'Vorhandene Lernblöcke überschreiten bereits das Wochenlimit. Sie bleiben erhalten.' })
  const days = input.days.map(date => {
    const raw = dailyWindows(input, date, commitments)
    const existing = weeklyExisting.filter(block => block.date === date)
    if (existing.some((block, i) => {
      const interval = { start: toMinutes(block.startTime), end: toMinutes(block.endTime) }
      return !contains(raw.free, interval) || existing.slice(i + 1).some(other => overlaps(interval, { start: toMinutes(other.startTime), end: toMinutes(other.endTime) }))
    })) warnings.push({ code: 'existing-block-conflict', date, message: `Vorhandene Lernblöcke am ${date} widersprechen der aktuellen Verfügbarkeit oder überschneiden sich. Sie bleiben unverändert geschützt.` })
    const additions = proposed.filter(block => block.date === date)
    const used = (balance?.days.find(day => day.date === date)?.conservativeLoadMinutes ?? existing.reduce((sum, block) => sum + blockMinutes(block), 0))
      + additions.reduce((sum, block) => sum + blockMinutes(block), 0)
    const unreported = input.sessions === undefined ? existing : existing.filter(block => !input.sessions!.some(session => session.kind === 'planned' && session.planned.blockId === block.id))
    const moduleIds = [...new Set([...unreported, ...additions, ...(input.sessions ?? []).flatMap(session => session.allocations.filter(part => allocationMinutesInDays(part, [date], input.clock, true).length > 0))].map(block => block.moduleId))].sort()
    const dayBudget = Math.floor(Math.max(0, raw.maxMinutes - used))
    let free = intersectIntervals(raw.free, input.clock.safeWindows(date, barriers))
    if (date < input.clock.today) free = []
    else if (date === input.clock.today) free = input.clock.earliestMinute < 1439 ? intersectIntervals(free, [{ start: input.clock.earliestMinute, end: 1439 }]) : []
    if (used > raw.maxMinutes || moduleIds.length > input.profile.maxModulesPerDay) {
      warnings.push({ code: 'existing-day-overload', date, message: `Vorhandene Lernblöcke überlasten den ${date}. An diesem Tag wird nichts ergänzt.` })
      free = []
    }
    const safe = input.clock.safeWindows(date)
    if (totalMinutes(safe) < 1439) warnings.push({ code: 'timezone-transition', date, message: `Am ${date} werden mehrdeutige oder nicht existierende lokale Minuten wegen einer Zeitumstellung ausgespart.` })
    return { date, ...raw, free, dayBudget, moduleIds, usedMinutes: used,
      capacityUpperBoundMinutes: Math.min(dayBudget, totalMinutes(free)) }
  })
  return { days, commitments, weeklyBudget, existingMinutes, proposedMinutes, warnings,
    capacityUpperBoundMinutes: Math.min(weeklyBudget, days.reduce((sum, day) => sum + day.capacityUpperBoundMinutes, 0)) }
}
export type Availability = ReturnType<typeof computeAvailability>
