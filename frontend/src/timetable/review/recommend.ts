import { planWeek } from '../planning/engine/planWeek'
import { addDays, weekStart, weekDays } from '../learning-blocks/calendar'
import { dateInZone } from '../sessions/time'
import { weeklyReport } from './report'
import { carryoverAdditions } from './goals'
import type { CarryoverRecommendation, ReviewPlanningInput } from './types'

/** Conservative policy on top of the existing planner, not a second scheduling algorithm. */
export function recommendCarryover(input: ReviewPlanningInput): CarryoverRecommendation {
  const report = weeklyReport(input.report), targetWeekStart = addDays(report.weekStart, 7)
  const timeZone = input.nextWeek.settings.profile?.timeZone ?? input.report.timeZone
  const result: CarryoverRecommendation = { sourceWeekStart: report.weekStart, targetWeekStart, planningInstant: input.nextWeek.planningInstant,
    sourceSnapshotId: report.snapshot?.id ?? null, sourceSnapshotRevision: report.snapshot?.revision ?? null, sourceTimeZone: report.timeZone, targetTimeZone: timeZone, targets: [], messages: [] }
  try { weekDays(targetWeekStart) } catch { result.messages.push('Die Folgewoche liegt außerhalb des unterstützten Kalenderbereichs.'); return result }
  if (report.state !== 'completed') { result.messages.push('Die Woche ist noch nicht abgeschlossen. Die Auswertung ist vorläufig.'); return result }
  if (!report.snapshot) { result.messages.push('Ohne ursprüngliches Referenzziel wird kein Rückstand erfunden.'); return result }
  if (targetWeekStart < weekStart(dateInZone(input.nextWeek.planningInstant, timeZone))) { result.messages.push('Die Folgewoche liegt bereits in der Vergangenheit. Es wird keine rückwirkende Übertragung vorgeschlagen.'); return result }
  if (!input.nextWeek.settings.profile) { result.messages.push('Für eine Empfehlung fehlen persönliche Lernzeiten.'); return result }
  const next = { ...input.nextWeek, weekOf: targetWeekStart, weeklyGoalAdditions: carryoverAdditions(input.report.document.carryoverReceipts, targetWeekStart) }
  const baseline = planWeek(next)
  if (baseline.warnings.some(warning => ['existing-week-overload', 'existing-day-overload', 'existing-block-conflict'].includes(warning.code))) {
    result.messages.push('Die Folgewoche enthält bereits Überlastungen oder Terminkonflikte. Bitte prüfe sie vor einer zusätzlichen Übertragung.'); return result
  }
  if (baseline.unplannedMinutes > 0) { result.messages.push('Die bestehenden Ziele der Folgewoche passen noch nicht vollständig in die verfügbare Zeit. Prüfe zuerst weniger dringende Ziele oder deine echte Verfügbarkeit.'); return result }
  const already = (input.report.document.carryoverReceipts ?? []).filter(receipt => receipt.sourceWeekStart === report.weekStart)
  const allowance = Math.max(0, Math.floor(input.nextWeek.settings.profile.maxWeeklySelfStudyMinutes / 4) - already.flatMap(receipt => receipt.targets).reduce((sum, target) => sum + target.minutes, 0))
  const candidates = report.modules.flatMap(module => {
    const summary = baseline.modules.find(value => value.moduleId === module.moduleId)
    const wasTransferred = already.some(receipt => receipt.targets.some(target => target.moduleId === module.moduleId))
    const reliableGap = module.baseShortfallMinutes === null ? 0 : Math.max(0, module.baseShortfallMinutes - Math.ceil(module.pastUnreportedMinutes + module.calendarUncertainMinutes))
    if (module.missingFeedbackCount) result.messages.push(`${module.name}: Offene Rückmeldungen bleiben unbekannt und werden nicht als sicherer Rückstand übertragen.`)
    if (module.calendarUncertainMinutes) result.messages.push(`${module.name}: Die Wochenzuordnung reiner Minutenangaben aus einer anderen Zeitzone bleibt unsicher.`)
    const cap = Math.min(allowance, Math.floor(reliableGap / 2))
    if (wasTransferred || cap < input.nextWeek.settings.profile!.minimumBlockMinutes || !summary || summary.demandSource === 'unknown' || summary.demandSource === 'excluded') return []
    return [{ module, summary, cap }]
  }).sort((a, b) => b.summary.priority.score - a.summary.priority.score || a.module.moduleId.localeCompare(b.module.moduleId))
  let available = allowance
  const proposed = candidates.map(candidate => { const minutes = Math.min(candidate.cap, available); available -= minutes; return { ...candidate, minutes } }).filter(candidate => candidate.minutes >= input.nextWeek.settings.profile!.minimumBlockMinutes)
  const additions = new Map(next.weeklyGoalAdditions.map(target => [target.moduleId, target.minutes]))
  for (const candidate of proposed) additions.set(candidate.module.moduleId, (additions.get(candidate.module.moduleId) ?? 0) + candidate.minutes)
  const expanded = planWeek({ ...next, weeklyGoalAdditions: [...additions].map(([moduleId, minutes]) => ({ moduleId, minutes })) })
  const covered = (summary: typeof baseline.modules[number]) => summary.creditedMinutes + summary.proposedMinutes
  if (baseline.modules.some(base => covered(expanded.modules.find(module => module.moduleId === base.moduleId)!) < Math.min(base.requestedMinutes, covered(base)))) {
    result.messages.push('Zusatzzeit würde bestehende Ziele verdrängen. Es wird keine zusätzliche Belastung empfohlen.'); return result
  }
  for (const candidate of proposed) {
    const actual = expanded.modules.find(module => module.moduleId === candidate.module.moduleId)!
    const minutes = Math.min(candidate.minutes, Math.floor(Math.max(0, covered(actual) - candidate.summary.requestedMinutes)),
      Math.max(0, actual.requestedMinutes - candidate.summary.requestedMinutes))
    if (minutes < input.nextWeek.settings.profile.minimumBlockMinutes) continue
    result.targets.push({ moduleId: candidate.module.moduleId, minutes, sourceTargetMinutes: candidate.module.originalTargetMinutes!, sourceActualMinutes: candidate.module.confirmedActualMinutes,
      unreportedMinutes: Math.ceil(candidate.module.pastUnreportedMinutes + candidate.module.calendarUncertainMinutes), baseTargetMinutes: candidate.summary.weeklyGoalMinutes ?? candidate.summary.requestedMinutes })
  }
  if (result.targets.length) result.messages.push('Empfohlen wird höchstens die Hälfte des belastbaren Zeitfehlbetrags; insgesamt höchstens ein Viertel deines Wochenlimits. Bestehende Ziele und Zeitgrenzen bleiben geschützt.')
  else result.messages.push(already.length ? 'Bereits bestätigte Rückstände werden nicht erneut übertragen.' : 'Unter deinen aktuellen Zielen und Zeitgrenzen ist keine zusätzliche Übertragung sinnvoll.')
  return result
}
