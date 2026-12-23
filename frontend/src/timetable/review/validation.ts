import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation'
import { addDays, weekStart } from '../learning-blocks/calendar'
import { assertZone, dateInZone } from '../sessions/time'
import type { WeeklyGoalSnapshot } from '../learning-activity/types'
import type { CarryoverReceipt } from './types'
import { t } from '../../i18n/translate'

export function parseCarryoverReceipts(value: unknown, snapshots: WeeklyGoalSnapshot[], updatedAt: string): CarryoverReceipt[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error(t('timetable.storage.invalidCarryoverList'))
  const seen = new Set<string>(), operations = new Set<string>()
  return value.map(receipt => {
    if (!isRecord(receipt) || !isModuleId(receipt.operationId) || operations.has(receipt.operationId) || !isModuleId(receipt.sourceSnapshotId)
      || typeof receipt.requestFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.requestFingerprint)
      || !isTimestamp(receipt.confirmedAt) || receipt.confirmedAt > updatedAt || typeof receipt.sourceWeekStart !== 'string' || weekStart(receipt.sourceWeekStart) !== receipt.sourceWeekStart
      || receipt.targetWeekStart !== addDays(receipt.sourceWeekStart, 7) || !Array.isArray(receipt.targets) || !receipt.targets.length) throw new Error(t('timetable.storage.invalidCarryover'))
    for (const field of ['sourceSnapshotRevision', 'sourceActivityRevision', 'sourcePlanningRevision']) if (!Number.isSafeInteger(receipt[field]) || (receipt[field] as number) < (field === 'sourceSnapshotRevision' ? 1 : 0)) throw new Error(t('timetable.storage.invalidTransferRevision'))
    assertZone(receipt.sourceTimeZone); assertZone(receipt.targetTimeZone)
    const snapshot = snapshots.find(snapshot => snapshot.id === receipt.sourceSnapshotId)
    if (!snapshot || snapshot.weekStart !== receipt.sourceWeekStart || snapshot.timeZone !== receipt.sourceTimeZone || snapshot.revision !== receipt.sourceSnapshotRevision
      || !snapshots.some(snapshot => snapshot.weekStart === receipt.targetWeekStart)
      || receipt.sourceWeekStart >= weekStart(dateInZone(receipt.confirmedAt, receipt.sourceTimeZone))
      || receipt.targetWeekStart < weekStart(dateInZone(receipt.confirmedAt, receipt.targetTimeZone))) throw new Error(t('timetable.storage.mismatchWeek'))
    const ids = new Set<string>()
    const targets = receipt.targets.map(target => {
      if (!isRecord(target) || !isModuleId(target.moduleId) || ids.has(target.moduleId)) throw new Error(t('timetable.storage.invalidTransferModules'))
      for (const field of ['minutes', 'sourceTargetMinutes', 'unreportedMinutes', 'baseTargetMinutes']) if (!Number.isSafeInteger(target[field]) || (target[field] as number) < (field === 'minutes' ? 1 : 0)) throw new Error(t('timetable.storage.invalidTransferMinutes'))
      if (typeof target.sourceActualMinutes !== 'number' || !Number.isFinite(target.sourceActualMinutes) || target.sourceActualMinutes < 0) throw new Error(t('timetable.storage.invalidConfirmed'))
      if (snapshot.targets.find(value => value.moduleId === target.moduleId)?.minutes !== target.sourceTargetMinutes
        || (target.minutes as number) > Math.max(0, (target.sourceTargetMinutes as number) - (target.sourceActualMinutes as number) - (target.unreportedMinutes as number))) throw new Error(t('timetable.storage.unreliable'))
      const key = `${receipt.sourceWeekStart}/${target.moduleId}`
      if (seen.has(key)) throw new Error(t('timetable.storage.alreadyTransferred'))
      seen.add(key); ids.add(target.moduleId)
      return { moduleId: target.moduleId, minutes: target.minutes as number, sourceTargetMinutes: target.sourceTargetMinutes as number,
        sourceActualMinutes: target.sourceActualMinutes as number, unreportedMinutes: target.unreportedMinutes as number, baseTargetMinutes: target.baseTargetMinutes as number }
    })
    operations.add(receipt.operationId)
    return { operationId: receipt.operationId, requestFingerprint: receipt.requestFingerprint, sourceWeekStart: receipt.sourceWeekStart, targetWeekStart: receipt.targetWeekStart as string,
      sourceSnapshotId: receipt.sourceSnapshotId, sourceSnapshotRevision: receipt.sourceSnapshotRevision as number,
      sourceActivityRevision: receipt.sourceActivityRevision as number, sourcePlanningRevision: receipt.sourcePlanningRevision as number,
      sourceTimeZone: receipt.sourceTimeZone, targetTimeZone: receipt.targetTimeZone, confirmedAt: receipt.confirmedAt, targets }
  })
}
