import { allocationMinutesInDays, calculateLearningTime } from '../planning/engine/accounting'
import { createPlanningClock } from '../planning/engine/clock'
import { weekDays } from '../learning-blocks/calendar'
import { carryoverAdditions } from './goals'
import type { WeeklyReportInput } from './types'
import { dateInZone } from '../sessions/time'

/** Read-only report. Historical targets never come from today's planning settings. */
export function weeklyReport(input: WeeklyReportInput) {
  const days = weekDays(input.weekOf), week = days[0]
  const references = input.document.weeklyGoalSnapshots.filter(snapshot => snapshot.weekStart === week && dateInZone(snapshot.createdAt, snapshot.timeZone) <= days[6])
  const snapshot = references.length === 1 ? references[0] : undefined
  const timeZone = snapshot?.timeZone ?? input.timeZone
  const clock = createPlanningClock(timeZone, input.planningInstant), instant = Date.parse(input.planningInstant)
  const state = clock.today < week ? 'future' : clock.today > days[6] ? 'completed' : 'current'
  const inWeek = (date: string) => days.includes(date)
  const archived = input.document.archivedBlocks.filter(entry => Date.parse(entry.archivedAt) >= clock.instantRange(entry.block.date, entry.block.startTime, entry.block.endTime).end).map(entry => entry.block)
  const blocks = [...input.document.blocks, ...archived]
  const incoming = carryoverAdditions(input.document.carryoverReceipts, week)
  const targets = snapshot?.targets.map(target => ({ moduleId: target.moduleId,
    minutes: target.minutes === null ? null : target.minutes + (incoming.find(value => value.moduleId === target.moduleId)?.minutes ?? 0) })) ?? []
  for (const addition of incoming) if (!targets.some(target => target.moduleId === addition.moduleId)) targets.push({ moduleId: addition.moduleId, minutes: null })
  const balance = calculateLearningTime({ weekOf: week, planningInstant: input.planningInstant, timeZone, blocks,
    sessions: input.document.sessions, weeklyTargets: targets, projectActualToTimeZone: true })
  const missing = blocks.filter(block => inWeek(block.date) && clock.instantRange(block.date, block.startTime, block.endTime).end <= instant
    && !input.document.sessions.some(session => session.kind === 'planned' && session.planned.blockId === block.id))
  const warnings: string[] = []
  if (!snapshot) warnings.push(references.length > 1 ? 'Mehrere Zielreferenzen: Das ursprüngliche Ziel ist nicht eindeutig.' : 'Referenzziel unbekannt. Heutige Einstellungen werden nicht rückwirkend verwendet.')
  const modules = balance.modules.map(value => {
    const reference = snapshot?.targets.find(target => target.moduleId === value.moduleId)
    const originalTargetMinutes = reference?.minutes ?? null
    const incomingMinutes = incoming.find(target => target.moduleId === value.moduleId)?.minutes ?? 0
    const effectiveTargetMinutes = originalTargetMinutes === null ? null : originalTargetMinutes + incomingMinutes
    const understanding: { sessionId: string; value: number; note: string }[] = []
    const openAcademicGoals: { goal: string; outcome: string }[] = []
    let spontaneousCount = 0, inconsistentFeedbackCount = 0
    for (const session of input.document.sessions) {
      const parts = session.allocations.filter(part => part.moduleId === value.moduleId && allocationMinutesInDays(part, days, clock, true).length > 0)
      if (session.kind === 'spontaneous' && parts.length) spontaneousCount++
      if (session.kind === 'planned' && inWeek(session.planned.date) && session.planned.moduleId === value.moduleId) {
        if (session.outcome !== 'completed' && session.planned.goal) openAcademicGoals.push({ goal: session.planned.goal, outcome: session.outcome })
        if (session.outcome === 'skipped' && session.feedback?.understanding != null) inconsistentFeedbackCount++
      }
      for (const part of parts) if (part.feedback?.understanding != null) understanding.push({ sessionId: session.id, value: part.feedback.understanding, note: part.feedback.note })
      const actualModules = new Set(session.allocations.map(part => part.moduleId))
      if (parts.length && actualModules.size === 1 && session.feedback?.understanding != null) understanding.push({ sessionId: session.id, value: session.feedback.understanding, note: session.feedback.note })
    }
    const transferred = (input.document.carryoverReceipts ?? []).filter(receipt => receipt.sourceWeekStart === week).flatMap(receipt => receipt.targets).find(target => target.moduleId === value.moduleId)
    const calendarUncertainMinutes = input.document.sessions.flatMap(session => session.allocations).filter(part => part.moduleId === value.moduleId && !part.startedAt && part.timeZone !== timeZone
      && Date.parse(part.date) >= Date.parse(week) - 2 * 86400000 && Date.parse(part.date) <= Date.parse(days[6]) + 2 * 86400000).reduce((sum, part) => sum + part.minutes, 0)
    return { ...value, name: reference?.name ?? input.modules.find(module => module.id === value.moduleId)?.name ?? 'Gelöschtes Modul', originalTargetMinutes,
      incomingMinutes, effectiveTargetMinutes, openMinutes: effectiveTargetMinutes === null ? null : Math.max(0, effectiveTargetMinutes - value.confirmedActualMinutes),
      // Incoming backlog is never rolled forward as another new backlog.
      baseShortfallMinutes: originalTargetMinutes === null ? null : Math.max(0, originalTargetMinutes - value.confirmedActualMinutes),
      achieved: effectiveTargetMinutes === null ? null : value.confirmedActualMinutes >= effectiveTargetMinutes,
      percentage: effectiveTargetMinutes === null || effectiveTargetMinutes === 0 ? null : Math.min(100, Math.round(value.confirmedActualMinutes / effectiveTargetMinutes * 100)),
      missingFeedbackCount: missing.filter(block => block.moduleId === value.moduleId).length, calendarUncertainMinutes, spontaneousCount, understanding, openAcademicGoals, inconsistentFeedbackCount,
      transferredMinutes: transferred?.minutes ?? 0, transferBasisChanged: !!transferred && transferred.sourceActualMinutes !== value.confirmedActualMinutes }
  })
  return { weekStart: week, weekEnd: days[6], timeZone, state, provisional: state !== 'completed', snapshot: snapshot ?? null,
    referenceCapturedDuringWeek: !!snapshot && dateInZone(snapshot.createdAt, timeZone) >= week,
    modules, actualMinutes: balance.confirmedActualMinutes, missingFeedbackCount: missing.length,
    missingBlocks: missing.map(block => ({ id: block.id, moduleId: block.moduleId, date: block.date, startTime: block.startTime, endTime: block.endTime, goal: block.goal })),
    achievedCount: modules.filter(module => module.achieved === true).length, unknownTargetCount: modules.filter(module => module.originalTargetMinutes === null).length, warnings }
}
