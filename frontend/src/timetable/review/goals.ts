import type { LearningActivityDocument, WeeklyGoalSnapshot } from '../learning-activity/types'
import type { PlanningInput } from '../planning/engine/types'
import { planWeek } from '../planning/engine/planWeek'
import { weekStart } from '../learning-blocks/calendar'
import { dateInZone } from '../sessions/time'
import type { CarryoverReceipt } from './types'
import { t } from '../../i18n/translate'

/** Each accepted addition is a week-specific overlay, never a mutation of personal settings. */
export function carryoverAdditions(receipts: readonly CarryoverReceipt[] | undefined, weekOf: string) {
  const result = new Map<string, number>()
  for (const receipt of receipts ?? []) if (receipt.targetWeekStart === weekStart(weekOf)) for (const target of receipt.targets) result.set(target.moduleId, (result.get(target.moduleId) ?? 0) + target.minutes)
  return [...result].sort(([a], [b]) => a.localeCompare(b)).map(([moduleId, minutes]) => ({ moduleId, minutes }))
}

export function buildGoalSnapshot(input: PlanningInput, document: LearningActivityDocument, meta: {
  id: string; now: string; sourcePlanningRevision: number; kind: 'plan-acceptance' | 'adaptive-acceptance' | 'carryover-confirmation' | 'explicit'; referenceId: string
}): WeeklyGoalSnapshot | undefined {
  const zone = input.settings.profile?.timeZone
  if (!zone) return undefined
  const week = weekStart(input.weekOf)
  if (week < weekStart(dateInZone(meta.now, zone)) || document.weeklyGoalSnapshots.some(snapshot => snapshot.weekStart === week)) return undefined
  // The original reference excludes incoming carryovers; they remain separately auditable.
  const base = planWeek({ ...input, planningInstant: meta.now, weeklyGoalAdditions: [] })
  return { id: meta.id, weekStart: week, timeZone: zone, revision: 1, createdAt: meta.now, sourcePlanningRevision: meta.sourcePlanningRevision,
    sourceActivityRevision: document.revision, source: { kind: meta.kind, referenceId: meta.referenceId },
    targets: base.modules.map(module => ({ moduleId: module.moduleId, name: module.name, minutes: module.weeklyGoalMinutes ?? (module.demandSource === 'unknown' ? null : module.requestedMinutes) })) }
}

export function appendGoalSnapshot(document: LearningActivityDocument, snapshot?: WeeklyGoalSnapshot): WeeklyGoalSnapshot[] {
  if (!snapshot || document.weeklyGoalSnapshots.some(current => current.weekStart === snapshot.weekStart)) return document.weeklyGoalSnapshots
  if (snapshot.sourceActivityRevision !== document.revision) throw new Error(t('timetable.review.staleGoal'))
  if (snapshot.weekStart < weekStart(dateInZone(snapshot.createdAt, snapshot.timeZone))) throw new Error(t('timetable.review.noPastReference'))
  return [...document.weeklyGoalSnapshots, snapshot]
}
