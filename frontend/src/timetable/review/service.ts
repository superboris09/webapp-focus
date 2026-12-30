import { canonical } from '../planning/preview'
import { type AcceptanceOptions } from '../planning/acceptance'
import { ActivityRevisionConflictError } from '../learning-activity/errors'
import type { LearningActivityStore } from '../learning-activity/store'
import type { CarryoverPreview } from './types'
import { recommendCarryover } from './recommend'
import { buildGoalSnapshot } from './goals'
import type { DeepReadonly, PlanningDocument } from '../planning/types'
import type { LearningActivityDocument } from '../learning-activity/types'
import type { StudyModule } from '../../modules/module.types'
import { weekStart } from '../learning-blocks/calendar'
import { dateInZone } from '../sessions/time'
import { t } from '../../i18n/translate'
import { clearAcceptanceGuards } from '../../learning-sync/source'

type ReviewSources = { activity?: LearningActivityDocument; modules: readonly DeepReadonly<StudyModule>[]; planning: DeepReadonly<PlanningDocument> }

export function reviewSourceVersion(data: ReviewSources): string {
  return canonical({ activity: data.activity, modules: data.modules, planning: data.planning })
}
export function createCarryoverPreview(data: ReviewSources, weekOf: string, now: string, operationId: string): CarryoverPreview {
  if (!data.activity || !data.planning.settings.profile) throw new Error(t('timetable.review.needSources'))
  const recommendation = recommendCarryover({ report: { weekOf, planningInstant: now, timeZone: data.planning.settings.profile.timeZone, document: data.activity, modules: data.modules },
    nextWeek: { weekOf, planningInstant: now, modules: data.modules, settings: data.planning.settings, existingBlocks: data.activity.blocks, sessions: data.activity.sessions } })
  return { ...recommendation, operationId, sourceVersion: reviewSourceVersion(data), activityRevision: data.activity.revision, planningRevision: data.planning.revision }
}
async function fingerprint(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
export function confirmCarryover(store: LearningActivityStore, preview: CarryoverPreview, options: AcceptanceOptions = {}) {
  const captured = structuredClone(preview)
  return store.execute('save', async () => {
    const requestFingerprint = await fingerprint(captured)
    const loaded = await store.repository.load()
    const existing = loaded.carryoverReceipts?.find(value => value.operationId === captured.operationId)
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint) throw new ActivityRevisionConflictError()
      return { receipt: existing, alreadyApplied: true }
    }
    try {
      const current = await (options.reader ?? (await (await import('../planning/accountAcceptanceReader')).currentAcceptanceReader())).read()
      const activity = current.activity
      if (!activity || reviewSourceVersion(current) !== captured.sourceVersion || activity.revision !== captured.activityRevision || current.planning.revision !== captured.planningRevision) throw new ActivityRevisionConflictError()
      const now = options.now ?? (() => new Date().toISOString()), confirmedAt = now()
      const verify = () => {
        current.assertUnchanged()
        const fresh = createCarryoverPreview(current, captured.sourceWeekStart, now(), captured.operationId)
        if (!fresh.targets.length || canonical(fresh.targets) !== canonical(captured.targets) || fresh.sourceSnapshotId !== captured.sourceSnapshotId || fresh.targetWeekStart !== captured.targetWeekStart) throw new ActivityRevisionConflictError()
        current.assertUnchanged()
      }
      verify()
      if (!captured.sourceSnapshotId || captured.sourceSnapshotRevision === null) throw new Error(t('timetable.review.unknownReference'))
      const goalSnapshot = buildGoalSnapshot({ weekOf: captured.targetWeekStart, planningInstant: confirmedAt, modules: current.modules, settings: current.planning.settings,
        sessions: activity.sessions, existingBlocks: activity.blocks }, activity, { id: crypto.randomUUID(), now: confirmedAt, sourcePlanningRevision: current.planning.revision, kind: 'carryover-confirmation', referenceId: captured.operationId })
      const receipt = { operationId: captured.operationId, requestFingerprint, sourceWeekStart: captured.sourceWeekStart, targetWeekStart: captured.targetWeekStart,
        sourceSnapshotId: captured.sourceSnapshotId, sourceSnapshotRevision: captured.sourceSnapshotRevision, sourceActivityRevision: captured.activityRevision,
        sourcePlanningRevision: captured.planningRevision, sourceTimeZone: captured.sourceTimeZone, targetTimeZone: captured.targetTimeZone, confirmedAt, targets: captured.targets }
      return await store.repository.confirmCarryover({ receipt, expectedRevision: captured.activityRevision, goalSnapshot }, verify)
    } catch (cause) {
      try {
        const current = await store.repository.load(), receipt = current.carryoverReceipts?.find(value => value.operationId === captured.operationId)
        if (receipt?.requestFingerprint === requestFingerprint) return { receipt, alreadyApplied: true }
      } catch { /* Preserve the original error. */ }
      throw cause
    } finally {
      clearAcceptanceGuards()
    }
  })
}

/** Explicit current/future reference capture for weeks planned entirely by hand. Reading never writes. */
export function captureWeeklyGoals(store: LearningActivityStore, weekOf: string, options: AcceptanceOptions = {}) {
  weekOf = weekStart(weekOf)
  return store.execute('save', async () => {
    const current = await (options.reader ?? (await (await import('../planning/accountAcceptanceReader')).currentAcceptanceReader())).read()
    if (!current.activity) throw new Error(t('timetable.review.loadFailed'))
    const now = options.now ?? (() => new Date().toISOString())
    const snapshot = buildGoalSnapshot({ weekOf, planningInstant: now(), modules: current.modules, settings: current.planning.settings, existingBlocks: current.blocks, sessions: current.activity.sessions }, current.activity,
      { id: crypto.randomUUID(), now: now(), sourcePlanningRevision: current.planning.revision, kind: 'explicit', referenceId: crypto.randomUUID() })
    if (!snapshot) {
      const existing = current.activity.weeklyGoalSnapshots.find(snapshot => snapshot.weekStart === weekOf)
      if (existing) return existing
      throw new Error(t('timetable.review.noPastGoals'))
    }
    try {
      return await store.repository.saveWeeklyGoalSnapshot(snapshot, current.activity.revision, () => {
        current.assertUnchanged()
        if (snapshot.weekStart < weekStart(dateInZone(now(), snapshot.timeZone))) throw new ActivityRevisionConflictError()
      })
    } finally {
      clearAcceptanceGuards()
    }
  })
}
