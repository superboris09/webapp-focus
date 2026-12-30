import type { LearningActivityStore } from '../../learning-activity/store'
import { ActivityRevisionConflictError } from '../../learning-activity/errors'
import { type AcceptanceOptions } from '../acceptance'
import { canonical, planningSourceVersion } from '../preview'
import { createPlanningClock } from '../engine/clock'
import { isTimestamp } from '../../../modules/module.validation'
import { validateAdaptiveChanges } from './engine'
import type { AdaptiveInput, ReschedulePreview } from './types'
import { buildGoalSnapshot, carryoverAdditions } from '../../review/goals'
import { t } from '../../../i18n/translate'
import { clearAcceptanceGuards } from '../../../learning-sync/source'

export function rescheduleExpired(preview: ReschedulePreview, instant: string): boolean {
  if (!isTimestamp(instant)) return true
  const clock = createPlanningClock(preview.plan.timeZone, instant)
  if (clock.today !== createPlanningClock(preview.plan.timeZone, preview.createdAt).today) return true
  return preview.changes.some(change => change.kind !== 'add' && clock.instantRange(change.before.date, change.before.startTime, change.before.endTime).start <= Date.parse(instant)
    || change.kind !== 'remove' && clock.instantRange(change.after.date, change.after.startTime, change.after.endTime).start < Date.parse(instant))
}
export async function rescheduleFingerprint(preview: ReschedulePreview): Promise<string> {
  const payload = canonical({ operationId: preview.operationId, sourceVersion: preview.sourceVersion, activityRevision: preview.activityRevision,
    activityVersion: preview.activityVersion, planningRevision: preview.planningRevision, week: preview.plan.weekStart, changes: preview.changes, edited: preview.edited })
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** A single shared queue and repository write, with captured source bytes and fresh time checks. */
export function applyReschedule(store: LearningActivityStore, preview: ReschedulePreview, options: AcceptanceOptions = {}) {
  const captured = structuredClone(preview)
  return store.execute('save', async () => {
    const requestFingerprint = await rescheduleFingerprint(captured)
    const loaded = await store.repository.load()
    const existing = loaded.rescheduleReceipts?.find(receipt => receipt.operationId === captured.operationId)
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint) throw new ActivityRevisionConflictError()
      return { receipt: existing, alreadyApplied: true }
    }
    if (!captured.changes.length) throw new Error(t('timetable.adaptive.noChanges'))
    try {
      const current = await (options.reader ?? (await (await import('../accountAcceptanceReader')).currentAcceptanceReader())).read()
      const activity = current.activity ?? loaded
      if (activity.revision !== captured.activityRevision || canonical(activity) !== captured.activityVersion || current.planning.revision !== captured.planningRevision
        || planningSourceVersion(current.modules, current.blocks, current.planning, activity.revision) !== captured.sourceVersion) throw new ActivityRevisionConflictError()
      const now = options.now ?? (() => new Date().toISOString())
      const appliedAt = now()
      const verify = () => {
        current.assertUnchanged()
        const instant = now()
        if (rescheduleExpired(captured, instant)) throw new ActivityRevisionConflictError()
        const input: AdaptiveInput = { weekOf: captured.plan.weekStart, planningInstant: instant, settings: current.planning.settings,
          modules: current.modules, existingBlocks: current.blocks, sessions: activity.sessions, lockedBlockIds: activity.lockedBlockIds ?? [],
          weeklyGoalAdditions: carryoverAdditions(activity.carryoverReceipts, captured.plan.weekStart) }
        validateAdaptiveChanges(input, captured.changes)
        current.assertUnchanged()
        if (rescheduleExpired(captured, now())) throw new ActivityRevisionConflictError()
        current.assertUnchanged()
      }
      verify()
      const goalSnapshot = buildGoalSnapshot({ weekOf: captured.plan.weekStart, planningInstant: appliedAt, settings: current.planning.settings,
        modules: current.modules, existingBlocks: current.blocks, sessions: activity.sessions }, activity,
        { id: crypto.randomUUID(), now: appliedAt, sourcePlanningRevision: current.planning.revision, kind: 'adaptive-acceptance', referenceId: captured.operationId })
      return await store.repository.applyReschedule({ operationId: captured.operationId, requestFingerprint, expectedRevision: captured.activityRevision,
        appliedAt, changes: captured.changes, edited: captured.edited, goalSnapshot }, verify)
    } catch (cause) {
      // Another queue/tab may have completed the same operation during asynchronous source reads.
      try {
        const latest = await store.repository.load()
        const receipt = latest.rescheduleReceipts?.find(receipt => receipt.operationId === captured.operationId)
        if (receipt?.requestFingerprint === requestFingerprint) return { receipt, alreadyApplied: true }
      } catch { /* Keep the original actionable read/validation/write error. */ }
      throw cause
    } finally {
      clearAcceptanceGuards()
    }
  })
}
