import type { PreparedInput } from './input'
import type { PlanningWarning } from './types'
import { toMinutes } from './intervals'
import { allocationMinutesInDays, calculateLearningTime } from './accounting'
import { dateInZone } from '../../sessions/time'

export function dayDistance(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
}

export function calculateDemand(input: PreparedInput) {
  const warnings: PlanningWarning[] = []
  const modules = input.modules.map(module => {
    const demand = input.settings.moduleDemands.find(demand => demand.moduleId === module.id)
    const blocks = input.existingBlocks.filter(block => block.moduleId === module.id && block.date >= input.days[0] && block.date <= input.days[6])
    const length = (block: typeof blocks[number]) => toMinutes(block.endTime) - toMinutes(block.startTime)
    const existingMinutes = blocks.reduce((sum, block) => sum + length(block), 0)
    const creditedMinutes = blocks.filter(block => !module.examDate || block.date < module.examDate).reduce((sum, block) => sum + length(block), 0)
    const horizonStart = input.days[0] > input.clock.today ? input.days[0] : input.clock.today
    let requestedMinutes = 0
    let source: 'weekly-target' | 'remaining-effort' | 'unknown' | 'excluded' = 'unknown'
    if (module.examDate && module.examDate <= horizonStart) {
      source = 'excluded'
      warnings.push({ code: 'exam-cutoff', moduleId: module.id, message: `${module.name}: Die Prüfung liegt am oder vor dem ersten planbaren Tag. Es wird keine neue Lernzeit eingeplant.` })
    } else if (demand?.weeklyTargetMinutes !== null && demand?.weeklyTargetMinutes !== undefined) {
      source = 'weekly-target'
      requestedMinutes = demand.weeklyTargetMinutes
      if (demand.remainingMinutes !== null) {
        if (requestedMinutes > demand.remainingMinutes) warnings.push({ code: 'weekly-target-capped', moduleId: module.id, message: `${module.name}: Das Wochenziel wird auf den ausdrücklich angegebenen Restaufwand begrenzt.` })
        requestedMinutes = Math.min(requestedMinutes, demand.remainingMinutes)
      }
    } else if (demand?.remainingMinutes === 0) {
      source = 'remaining-effort'
    } else if (demand?.remainingMinutes !== null && demand?.remainingMinutes !== undefined && module.examDate) {
      source = 'remaining-effort'
      const remainingWeeks = Math.max(1, Math.ceil(dayDistance(horizonStart, module.examDate) / 7))
      requestedMinutes = Math.ceil(demand.remainingMinutes / remainingWeeks)
    } else {
      warnings.push({ code: 'missing-demand', moduleId: module.id, message: `${module.name}: Bitte ein Wochenlernziel oder einen Restaufwand mit zukünftigem Prüfungsdatum angeben. Unbekannter Aufwand wird nicht als null interpretiert.` })
    }
    if (blocks.some(block => module.examDate && block.date >= module.examDate)) warnings.push({ code: 'existing-after-exam', moduleId: module.id, message: `${module.name}: Vorhandene Blöcke am oder nach dem Prüfungstag bleiben erhalten, zählen aber nicht als Prüfungsvorbereitung.` })
    const balance = input.sessions === undefined ? undefined : calculateLearningTime({ weekOf: input.days[0], planningInstant: input.planningInstant,
      timeZone: input.profile.timeZone, blocks: input.existingBlocks.filter(block => !module.examDate || block.date < module.examDate), sessions: input.sessions, weeklyTargets: [{ moduleId: module.id, minutes: source === 'unknown' ? null : requestedMinutes }], projectActualToTimeZone: true }).modules.find(value => value.moduleId === module.id)
    // Remaining effort is a snapshot, not a lifetime total. Never deduct progress percentages.
    // For minute-only entries on the estimate's day, ordering is unknown: do not invent a deduction.
    const sinceEstimateParts = (input.sessions ?? []).flatMap(session => session.allocations).filter(part => part.moduleId === module.id && demand?.estimateUpdatedAt
      && (part.startedAt ? part.startedAt >= demand.estimateUpdatedAt : part.date > dateInZone(demand.estimateUpdatedAt, part.timeZone)))
    const sinceEstimate = sinceEstimateParts.reduce((sum, part) => sum + part.minutes, 0)
    const remainingTotalMinutes = demand?.remainingMinutes == null ? null : Math.max(0, demand.remainingMinutes - sinceEstimate)
    const actualMinutes = balance?.confirmedActualMinutes ?? 0
    const futureReservedMinutes = balance?.futureReservedMinutes ?? 0
    if (balance && source === 'remaining-effort' && remainingTotalMinutes !== null && module.examDate) {
      const thisWeekDeduction = sinceEstimateParts.reduce((sum, part) => sum + allocationMinutesInDays(part, input.days, input.clock, true).reduce((total, day) => total + day.minutes, 0), 0)
      const remainingWeeks = Math.max(1, Math.ceil(dayDistance(horizonStart, module.examDate) / 7))
      requestedMinutes = Math.ceil((remainingTotalMinutes + thisWeekDeduction) / remainingWeeks)
    }
    const baseGoal = demand?.weeklyTargetMinutes ?? (source === 'unknown' ? null : requestedMinutes)
    const addition = source === 'unknown' || source === 'excluded' ? 0 : input.weeklyGoalAdditions.find(target => target.moduleId === module.id)?.minutes ?? 0
    requestedMinutes += addition
    const weeklyGoalMinutes = baseGoal === null ? null : baseGoal + addition
    if (balance && remainingTotalMinutes !== null && requestedMinutes > actualMinutes + remainingTotalMinutes) {
      requestedMinutes = actualMinutes + remainingTotalMinutes
      warnings.push({ code: 'derived-remaining-cap', moduleId: module.id, message: `${module.name}: Der zusätzlich planbare Bedarf wird auf den abgeleiteten Restaufwand begrenzt. Das gespeicherte Wochenziel bleibt unverändert.` })
    }
    // Reservations during a running block can contain fractional minutes. New appointments
    // use whole wall-clock minutes: round demand conservatively, never exceed known total effort.
    let additionalNeededMinutes = balance ? source === 'unknown' ? 0 : Math.ceil(Math.max(0, requestedMinutes - actualMinutes - futureReservedMinutes)) : Math.max(0, requestedMinutes - creditedMinutes)
    if (input.sessions !== undefined && remainingTotalMinutes !== null) additionalNeededMinutes = Math.min(additionalNeededMinutes, Math.floor(Math.max(0, remainingTotalMinutes - futureReservedMinutes)))
    return { module, demand, requestedMinutes, weeklyGoalMinutes, existingMinutes, creditedMinutes: balance ? actualMinutes + futureReservedMinutes : creditedMinutes,
      actualMinutes, futureReservedMinutes, pastUnreportedMinutes: balance?.pastUnreportedMinutes ?? 0,
      openWeeklyGoalMinutes: balance ? weeklyGoalMinutes === null ? null : Math.max(0, weeklyGoalMinutes - actualMinutes) : source === 'unknown' ? null : Math.max(0, requestedMinutes - creditedMinutes),
      remainingTotalMinutes, additionalNeededMinutes, demandSource: source }
  })
  for (const demand of input.settings.moduleDemands) if (!input.modules.some(module => module.id === demand.moduleId)) {
    warnings.push({ code: 'orphan-demand', moduleId: demand.moduleId, message: 'Lernbedarf eines gelöschten Moduls wird nicht automatisch eingeplant und bleibt unverändert.' })
  }
  for (const block of input.existingBlocks) if (input.days.includes(block.date) && !input.modules.some(module => module.id === block.moduleId)) {
    warnings.push({ code: 'orphan-block', moduleId: block.moduleId, date: block.date, message: 'Ein Lernblock eines gelöschten Moduls belegt weiterhin Zeit, Budget und einen Modulplatz.' })
  }
  return { modules, warnings }
}
export type ModuleDemand = ReturnType<typeof calculateDemand>['modules'][number]
