import { planWeek } from '../planning/engine/planWeek'
import { addDays, weekStart, weekDays } from '../learning-blocks/calendar'
import { dateInZone } from '../sessions/time'
import { weeklyReport } from './report'
import { carryoverAdditions } from './goals'
import type { CarryoverRecommendation, ReviewPlanningInput } from './types'
import { t } from '../../i18n/translate'

/** Conservative policy on top of the existing planner, not a second scheduling algorithm. */
export function recommendCarryover(input: ReviewPlanningInput): CarryoverRecommendation {
  const report = weeklyReport(input.report), targetWeekStart = addDays(report.weekStart, 7)
  const timeZone = input.nextWeek.settings.profile?.timeZone ?? input.report.timeZone
  const result: CarryoverRecommendation = { sourceWeekStart: report.weekStart, targetWeekStart, planningInstant: input.nextWeek.planningInstant,
    sourceSnapshotId: report.snapshot?.id ?? null, sourceSnapshotRevision: report.snapshot?.revision ?? null, sourceTimeZone: report.timeZone, targetTimeZone: timeZone, targets: [], messages: [] }
  try { weekDays(targetWeekStart) } catch { result.messages.push(t('timetable.review.nextOutOfRange')); return result }
  if (report.state !== 'completed') { result.messages.push(t('timetable.review.weekOpen')); return result }
  if (!report.snapshot) { result.messages.push(t('timetable.review.noInvented')); return result }
  if (targetWeekStart < weekStart(dateInZone(input.nextWeek.planningInstant, timeZone))) { result.messages.push(t('timetable.review.nextPast')); return result }
  if (!input.nextWeek.settings.profile) { result.messages.push(t('timetable.review.needTimes')); return result }
  const next = { ...input.nextWeek, weekOf: targetWeekStart, weeklyGoalAdditions: carryoverAdditions(input.report.document.carryoverReceipts, targetWeekStart) }
  const baseline = planWeek(next)
  if (baseline.warnings.some(warning => ['existing-week-overload', 'existing-day-overload', 'existing-block-conflict'].includes(warning.code))) {
    result.messages.push(t('timetable.review.nextConflicts')); return result
  }
  if (baseline.unplannedMinutes > 0) { result.messages.push(t('timetable.review.nextTight')); return result }
  const already = (input.report.document.carryoverReceipts ?? []).filter(receipt => receipt.sourceWeekStart === report.weekStart)
  const allowance = Math.max(0, Math.floor(input.nextWeek.settings.profile.maxWeeklySelfStudyMinutes / 4) - already.flatMap(receipt => receipt.targets).reduce((sum, target) => sum + target.minutes, 0))
  const candidates = report.modules.flatMap(module => {
    const summary = baseline.modules.find(value => value.moduleId === module.moduleId)
    const wasTransferred = already.some(receipt => receipt.targets.some(target => target.moduleId === module.moduleId))
    const reliableGap = module.baseShortfallMinutes === null ? 0 : Math.max(0, module.baseShortfallMinutes - Math.ceil(module.pastUnreportedMinutes + module.calendarUncertainMinutes))
    if (module.missingFeedbackCount) result.messages.push(t('timetable.review.openUnknown', { name: module.name }))
    if (module.calendarUncertainMinutes) result.messages.push(t('timetable.review.zoneUncertain', { name: module.name }))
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
    result.messages.push(t('timetable.review.wouldDisplace')); return result
  }
  for (const candidate of proposed) {
    const actual = expanded.modules.find(module => module.moduleId === candidate.module.moduleId)!
    const minutes = Math.min(candidate.minutes, Math.floor(Math.max(0, covered(actual) - candidate.summary.requestedMinutes)),
      Math.max(0, actual.requestedMinutes - candidate.summary.requestedMinutes))
    if (minutes < input.nextWeek.settings.profile.minimumBlockMinutes) continue
    result.targets.push({ moduleId: candidate.module.moduleId, minutes, sourceTargetMinutes: candidate.module.originalTargetMinutes!, sourceActualMinutes: candidate.module.confirmedActualMinutes,
      unreportedMinutes: Math.ceil(candidate.module.pastUnreportedMinutes + candidate.module.calendarUncertainMinutes), baseTargetMinutes: candidate.summary.weeklyGoalMinutes ?? candidate.summary.requestedMinutes })
  }
  if (result.targets.length) result.messages.push(t('timetable.review.policy'))
  else result.messages.push(already.length ? t('timetable.review.alreadyTransferred') : t('timetable.review.noneUseful'))
  return result
}
