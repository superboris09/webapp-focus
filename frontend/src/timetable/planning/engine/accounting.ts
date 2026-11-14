import type { LearningBlock } from '../../learning-blocks/types'
import { parseBlock } from '../../learning-blocks/validation'
import { addDays, weekDays } from '../../learning-blocks/calendar'
import { createPlanningClock, type PlanningClock } from './clock'
import { contains, toMinutes } from './intervals'
import { normalizeStudySessions, SessionValidationError } from '../../sessions/validation'
import { assertInstant, assertZone } from '../../sessions/time'
import { isModuleId } from '../../../modules/module.validation'
import type { StudyAllocation, StudySession } from '../../sessions/types'
import type { DeepReadonly } from '../types'

export type LearningTimeInput = {
  weekOf: string
  planningInstant: string
  timeZone: string
  blocks: readonly DeepReadonly<LearningBlock>[]
  sessions: readonly DeepReadonly<StudySession>[]
  weeklyTargets: readonly { moduleId: string; minutes: number | null }[]
  /** Reports may project known absolute intervals into the historical reference zone. */
  projectActualToTimeZone?: boolean
}
export function allocationMinutesInDays(allocation: DeepReadonly<StudyAllocation>, days: readonly string[], clock: PlanningClock, project = false) {
  if (!project || !allocation.startedAt || !allocation.endedAt) return days.includes(allocation.date) ? [{ date: allocation.date, minutes: allocation.minutes }] : []
  const start = Date.parse(allocation.startedAt), end = Date.parse(allocation.endedAt)
  return days.flatMap(date => {
    const begin = clock.instantRange(date, '00:00', '00:01').start
    const finish = clock.instantRange(addDays(date, 1), '00:00', '00:01').start
    const minutes = Math.max(0, Math.min(end, finish) - Math.max(start, begin)) / 60000
    return minutes > 0 ? [{ date, minutes }] : []
  })
}
export type LearningTimeBalance = {
  moduleId: string
  targetMinutes: number | null
  confirmedActualMinutes: number
  futureReservedMinutes: number
  pastUnreportedMinutes: number
  completedSessionCount: number
  partialSessionCount: number
  skippedSessionCount: number
  changedSessionCount: number
  /** Target minus actual performance; future appointments have not achieved the goal yet. */
  openWeeklyGoalMinutes: number | null
  /** Target minus actual performance AND remaining reservations. */
  additionalPlanningMinutes: number | null
  conservativeLoadMinutes: number
}

export function calculateLearningTime(input: LearningTimeInput) {
  assertInstant(input.planningInstant); assertZone(input.timeZone)
  const days = weekDays(input.weekOf), first = days[0], last = days[6]
  const inWeek = (date: string) => date >= first && date <= last
  const blocks = input.blocks.map(value => parseBlock(value))
  if (new Set(blocks.map(block => block.id)).size !== blocks.length) throw new SessionValidationError('blocks', 'Doppelte Lernblock-IDs.')
  const sessions = normalizeStudySessions(input.sessions, { planningInstant: input.planningInstant })
  const clock = createPlanningClock(input.timeZone, input.planningInstant), now = Date.parse(input.planningInstant)
  if (new Set(input.weeklyTargets.map(target => target.moduleId)).size !== input.weeklyTargets.length) throw new SessionValidationError('weeklyTargets', 'Doppelte Modulziele.')
  for (const target of input.weeklyTargets) if (!isModuleId(target.moduleId) || target.minutes !== null && (!Number.isSafeInteger(target.minutes) || target.minutes < 0)) throw new SessionValidationError('weeklyTargets', 'Ungültiges oder fehlendes Wochenziel; unbekannte Werte ausdrücklich als null angeben.')
  const balances = new Map<string, LearningTimeBalance>()
  const get = (moduleId: string) => {
    let value = balances.get(moduleId)
    if (!value) {
      value = { moduleId, targetMinutes: input.weeklyTargets.find(target => target.moduleId === moduleId)?.minutes ?? null,
        confirmedActualMinutes: 0, futureReservedMinutes: 0, pastUnreportedMinutes: 0, completedSessionCount: 0, partialSessionCount: 0,
        skippedSessionCount: 0, changedSessionCount: 0, openWeeklyGoalMinutes: null, additionalPlanningMinutes: null, conservativeLoadMinutes: 0 }
      balances.set(moduleId, value)
    }
    return value
  }
  const daily = days.map(date => ({ date, confirmedActualMinutes: 0, futureReservedMinutes: 0, pastUnreportedMinutes: 0, conservativeLoadMinutes: 0 }))
  const warnings: { code: string; message: string; blockId?: string }[] = []
  input.weeklyTargets.forEach(target => get(target.moduleId))
  for (const session of sessions) {
    for (const allocation of session.allocations) for (const part of allocationMinutesInDays(allocation, days, clock, input.projectActualToTimeZone)) {
      get(allocation.moduleId).confirmedActualMinutes += part.minutes
      daily.find(day => day.date === part.date)!.confirmedActualMinutes += part.minutes
    }
    // Session outcome belongs to the ORIGINAL appointment/module, actual credit to the actual allocations.
    if (session.kind === 'planned' && inWeek(session.planned.date)) {
      const summary = get(session.planned.moduleId)
      if (session.outcome === 'completed') summary.completedSessionCount++
      if (session.outcome === 'partial') summary.partialSessionCount++
      if (session.outcome === 'skipped') summary.skippedSessionCount++
      if (session.outcome === 'changed') summary.changedSessionCount++
    }
  }
  for (const block of blocks.filter(block => inWeek(block.date))) {
    const reported = sessions.find(session => session.kind === 'planned' && session.planned.blockId === block.id)
    if (reported) continue // Never add planned minutes on top of this session's actual minutes.
    const range = clock.instantRange(block.date, block.startTime, block.endTime)
    const scheduled = (range.end - range.start) / 60000
    const future = Math.max(0, Math.min(scheduled, (range.end - Math.max(now, range.start)) / 60000))
    const unknown = scheduled - future
    const balance = get(block.moduleId), day = daily.find(day => day.date === block.date)!
    balance.futureReservedMinutes += future; balance.pastUnreportedMinutes += unknown
    day.futureReservedMinutes += future; day.pastUnreportedMinutes += unknown
    if (unknown > 0) warnings.push({ code: 'feedback-open', blockId: block.id, message: 'Vergangene Lernzeit ohne Rückmeldung ist keine bestätigte Leistung und wird für die Belastung konservativ reserviert.' })
    if (!contains(clock.safeWindows(block.date), { start: toMinutes(block.startTime), end: toMinutes(block.endTime) })) warnings.push({ code: 'ambiguous-planned-time', blockId: block.id, message: 'Der geplante Termin berührt eine Zeitumstellung; die Zeitbilanz verwendet konservativ alle möglichen Zeitinterpretationen.' })
  }
  for (const balance of balances.values()) {
    if (balance.targetMinutes !== null) {
      balance.openWeeklyGoalMinutes = Math.max(0, balance.targetMinutes - balance.confirmedActualMinutes)
      balance.additionalPlanningMinutes = Math.max(0, balance.openWeeklyGoalMinutes - balance.futureReservedMinutes)
    }
    balance.conservativeLoadMinutes = balance.confirmedActualMinutes + balance.futureReservedMinutes + balance.pastUnreportedMinutes
  }
  for (const day of daily) day.conservativeLoadMinutes = day.confirmedActualMinutes + day.futureReservedMinutes + day.pastUnreportedMinutes
  const modules = [...balances.values()].sort((a, b) => a.moduleId.localeCompare(b.moduleId))
  const sum = (key: 'confirmedActualMinutes' | 'futureReservedMinutes' | 'pastUnreportedMinutes' | 'conservativeLoadMinutes') => modules.reduce((total, module) => total + module[key], 0)
  return { weekStart: first, weekEnd: last, modules, days: daily,
    confirmedActualMinutes: sum('confirmedActualMinutes'), futureReservedMinutes: sum('futureReservedMinutes'), pastUnreportedMinutes: sum('pastUnreportedMinutes'), conservativeLoadMinutes: sum('conservativeLoadMinutes'),
    warnings: warnings.sort((a, b) => a.code.localeCompare(b.code) || (a.blockId ?? '').localeCompare(b.blockId ?? '')) }
}
