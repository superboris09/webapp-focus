import type { PlanningInput, WeekPlan, ProposedBlock, ModulePlanSummary, PlanningBottleneck } from './types'
import { prepareInput, type PreparedInput } from './input'
import { computeAvailability, type Availability } from './availability'
import { calculateDemand } from './demand'
import { calculatePriority } from './priority'
import { duration, intersectIntervals, toMinutes, totalMinutes } from './intervals'
import { validatePlan } from './validatePlan'

export function createModuleSummaries(prepared: PreparedInput, needs: ReturnType<typeof calculateDemand>, blocks: readonly ProposedBlock[] = []): ModulePlanSummary[] {
  return needs.modules.map(demand => {
    const proposedMinutes = blocks.filter(block => block.moduleId === demand.module.id).reduce((sum, block) => sum + toMinutes(block.endTime) - toMinutes(block.startTime), 0)
    return { moduleId: demand.module.id, name: demand.module.name, requestedMinutes: demand.requestedMinutes,
      existingMinutes: demand.existingMinutes, creditedMinutes: demand.creditedMinutes, additionalNeededMinutes: demand.additionalNeededMinutes,
      weeklyGoalMinutes: demand.weeklyGoalMinutes, actualMinutes: demand.actualMinutes, futureReservedMinutes: demand.futureReservedMinutes, pastUnreportedMinutes: demand.pastUnreportedMinutes,
      openWeeklyGoalMinutes: demand.openWeeklyGoalMinutes, remainingTotalMinutes: demand.remainingTotalMinutes,
      demandSource: demand.demandSource, proposedMinutes, unplannedMinutes: Math.max(0, demand.additionalNeededMinutes - proposedMinutes),
      priority: calculatePriority(prepared, demand) }
  })
}

/** Shared diagnostics for generated AND user-edited plans. Never reallocates any block. */
export function summarizePlan(input: PlanningInput, blocks: readonly ProposedBlock[]): WeekPlan {
  const prepared = prepareInput(input)
  const initial = computeAvailability(prepared)
  const needs = calculateDemand(prepared)
  return buildWeekPlan(input, prepared, initial, needs, createModuleSummaries(prepared, needs, blocks), [...blocks], true)
}

export function buildWeekPlan(input: PlanningInput, prepared: PreparedInput, initial: Availability,
  needs: ReturnType<typeof calculateDemand>, modules: ModulePlanSummary[], blocks: ProposedBlock[], edited = false): WeekPlan {
  const minimum = prepared.profile.minimumBlockMinutes
  const additionalNeededMinutes = modules.reduce((sum, module) => sum + module.additionalNeededMinutes, 0)
  const unplannedMinutes = modules.reduce((sum, module) => sum + module.unplannedMinutes, 0)
  const bottlenecks: PlanningBottleneck[] = []
  const unmet = modules.filter(module => module.unplannedMinutes > 0)
  const warnings = [...initial.warnings, ...needs.warnings]
  function causes(summary?: ModulePlanSummary): PlanningBottleneck['causes'] {
    const result: PlanningBottleneck['causes'] = []
    if (initial.weeklyBudget < additionalNeededMinutes) result.push('weekly-limit')
    if (initial.days.some(day => day.dayBudget < totalMinutes(day.free))) result.push('daily-limit')
    if (initial.commitments.some(commitment => {
      const day = initial.days.find(day => day.date === commitment.date)!
      return totalMinutes(intersectIntervals(day.allowed, [{ start: toMinutes(commitment.startTime), end: toMinutes(commitment.endTime) }])) > 0
    })) result.push('fixed-commitment')
    if (prepared.settings.absences.some(absence => initial.days.some(day => day.date >= absence.startDate && day.date <= absence.endDate
      && totalMinutes(intersectIntervals(day.allowed, [absence.window ? { start: toMinutes(absence.window.startTime), end: toMinutes(absence.window.endTime) } : { start: 0, end: 1440 }])) > 0))) result.push('absence')
    if (initial.days.some(day => day.date < prepared.clock.today && day.allowed.length > 0
      || day.date === prepared.clock.today && day.allowed.some(interval => interval.start < prepared.clock.earliestMinute))) result.push('past-time')
    if (prepared.profile.minimumBreakMinutes > 0 && (blocks.length > 1 || prepared.existingBlocks.length > 0)) result.push('minimum-break')
    if (summary) {
      const module = prepared.modules.find(module => module.id === summary.moduleId)!
      if (module.examDate && initial.days.some(day => day.date >= module.examDate! && day.capacityUpperBoundMinutes > 0)) result.push('exam-cutoff')
      if (initial.days.some(day => day.capacityUpperBoundMinutes > 0 && !day.moduleIds.includes(module.id) && day.moduleIds.length >= prepared.profile.maxModulesPerDay)) result.push('module-limit')
      if (summary.unplannedMinutes < minimum || initial.days.some(day => day.free.some(interval => duration(interval) < minimum))) result.push('minimum-block')
    }
    return result
  }
  if (additionalNeededMinutes > initial.capacityUpperBoundMinutes) {
    bottlenecks.push({ kind: 'capacity', moduleIds: unmet.map(module => module.moduleId), unplannedMinutes,
      causes: causes(), provenShortfallMinutes: additionalNeededMinutes - initial.capacityUpperBoundMinutes,
      message: `Du benötigst zusätzlich ${additionalNeededMinutes} Lernminuten, hast unter deinen Einstellungen aber höchstens ${initial.capacityUpperBoundMinutes} Minuten frei. Pausen zwischen neuen Blöcken können die nutzbare Zeit weiter verringern.` })
  }
  for (const summary of unmet) {
    const module = prepared.modules.find(module => module.id === summary.moduleId)!
    const suitableDays = initial.days.filter(day => (!module.examDate || day.date < module.examDate)
      && (day.moduleIds.includes(module.id) || day.moduleIds.length < prepared.profile.maxModulesPerDay))
    const moduleUpperBound = Math.min(initial.weeklyBudget, suitableDays.reduce((sum, day) => sum + Math.min(day.dayBudget,
      day.free.filter(interval => duration(interval) >= minimum).reduce((total, interval) => total + duration(interval), 0)), 0))
    const provenConstraint = summary.additionalNeededMinutes < minimum || moduleUpperBound < summary.additionalNeededMinutes
    const reason = summary.additionalNeededMinutes < minimum ? 'Der Restbedarf unterschreitet die minimale Blockdauer.'
      : moduleUpperBound < summary.additionalNeededMinutes ? 'Prüfungsschluss, Modulplätze, Tageslimits oder zu kurze freie Fenster begrenzen die passende Zeit.'
        : edited ? 'Dieser Bedarf ist in der bearbeiteten Vorschau noch nicht abgedeckt. Es wird nicht automatisch nachgeplant; eine andere Verteilung kann möglich sein.'
          : 'Die Heuristik konnte unter Blockdauer, Pausen, Modulplätzen und konkurrierenden Zielen keine vollständige Verteilung finden. Eine bessere Verteilung ist nicht ausgeschlossen.'
    bottlenecks.push({ kind: provenConstraint ? 'constraints' : 'heuristic', moduleIds: [module.id], unplannedMinutes: summary.unplannedMinutes,
      causes: [...causes(summary), ...(!provenConstraint ? ['heuristic' as const] : [])],
      provenShortfallMinutes: provenConstraint ? summary.additionalNeededMinutes < minimum ? summary.additionalNeededMinutes : summary.additionalNeededMinutes - moduleUpperBound : 0,
      message: `${module.name}: ${summary.unplannedMinutes} Minuten nicht eingeplant. ${reason}` })
  }
  const violations = validatePlan(input, blocks)
  if (violations.length) throw new Error(`Interner Planungsfehler: ${violations.map(violation => violation.message).join(' ')}`)
  return { weekStart: prepared.days[0], weekEnd: prepared.days[6], timeZone: prepared.profile.timeZone,
    planningInstant: input.planningInstant, rulesVersion: prepared.rules.version, blocks, commitments: initial.commitments,
    modules, warnings: warnings.sort((a, b) => a.code.localeCompare(b.code) || (a.moduleId ?? '').localeCompare(b.moduleId ?? '') || (a.date ?? '').localeCompare(b.date ?? '')), bottlenecks, capacityUpperBoundMinutes: initial.capacityUpperBoundMinutes,
    additionalNeededMinutes, proposedMinutes: modules.reduce((sum, module) => sum + module.proposedMinutes, 0), unplannedMinutes }
}
