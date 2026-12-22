import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation'
import { weekStart } from '../learning-blocks/calendar'
import { assertNoOverlap, isPlanIdentity, parseBlock } from '../learning-blocks/validation'
import type { LearningBlock } from '../learning-blocks/types'
import type { PlanAcceptanceReceipt } from '../learning-blocks/acceptance.types'
import { normalizeStudySession, normalizeStudySessions } from '../sessions/validation'
import { applySessionCommand } from '../sessions/commands'
import type { SessionState } from '../sessions/types'
import { assertZone } from '../sessions/time'
import type { LearningActivityDocument, WeeklyGoalSnapshot } from './types'
import { parseCarryoverReceipts } from '../review/validation'
import { t } from '../../i18n/translate'

function parseReceipt(value: unknown): PlanAcceptanceReceipt {
  if (!isRecord(value) || !isPlanIdentity(value.planId) || typeof value.requestFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.requestFingerprint)
    || !isTimestamp(value.acceptedAt) || !Array.isArray(value.blockIds) || !Array.isArray(value.proposalBlockIds)
    || !value.blockIds.length || value.blockIds.length !== value.proposalBlockIds.length
    || !value.blockIds.every(isModuleId) || !value.proposalBlockIds.every(isPlanIdentity)
    || new Set(value.blockIds).size !== value.blockIds.length || new Set(value.proposalBlockIds).size !== value.proposalBlockIds.length) throw new Error(t('timetable.storage.invalidReceipt'))
  return { planId: value.planId, requestFingerprint: value.requestFingerprint, acceptedAt: value.acceptedAt,
    blockIds: [...value.blockIds] as string[], proposalBlockIds: [...value.proposalBlockIds] as string[] }
}


export function validateBlockState(blocks: LearningBlock[], acceptedPlans: PlanAcceptanceReceipt[]): void {
  if (new Set(blocks.map(block => block.id)).size !== blocks.length) throw new Error(t('timetable.storage.duplicateBlocks'))
  if (new Set(acceptedPlans.map(plan => plan.planId)).size !== acceptedPlans.length) throw new Error(t('timetable.storage.duplicatePlans'))
  const acceptedIds = acceptedPlans.flatMap(plan => plan.blockIds)
  if (new Set(acceptedIds).size !== acceptedIds.length) throw new Error(t('timetable.storage.duplicateAccepted'))
  for (const block of blocks) {
    if (block.source === 'manual' && acceptedIds.includes(block.id)) throw new Error(t('timetable.storage.invalidOrigin'))
    if (block.source === 'planner') {
      const receipt = acceptedPlans.find(plan => plan.planId === block.planId)
      const index = receipt?.blockIds.indexOf(block.id) ?? -1
      if (!receipt || index < 0 || receipt.proposalBlockIds[index] !== block.proposalBlockId || receipt.acceptedAt !== block.acceptedAt) throw new Error(t('timetable.storage.receiptMismatch'))
    }
  }
}
export function parseLegacyBlocks(value: Record<string, unknown>, version: 1 | 2) {
  if (!Array.isArray(value.blocks) || version === 2 && !Array.isArray(value.acceptedPlans) || version === 1 && value.acceptedPlans !== undefined) throw new Error(t('timetable.storage.invalidFormat'))
  const blocks = value.blocks.map(block => parseBlock(block, version))
  const acceptedPlans = version === 2 ? (value.acceptedPlans as unknown[]).map(parseReceipt) : []
  validateBlockState(blocks, acceptedPlans)
  for (const block of blocks) assertNoOverlap(block, blocks, block.id)
  return { blocks, acceptedPlans }
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}'
  return JSON.stringify(value)
}
function goal(value: unknown): WeeklyGoalSnapshot {
  if (!isRecord(value) || !isModuleId(value.id) || typeof value.weekStart !== 'string' || weekStart(value.weekStart) !== value.weekStart || !isTimestamp(value.createdAt)
    || !Number.isSafeInteger(value.revision) || (value.revision as number) < 1 || !Number.isSafeInteger(value.sourcePlanningRevision) || (value.sourcePlanningRevision as number) < 0 || !Array.isArray(value.targets)) throw new Error(t('timetable.storage.invalidSnapshot'))
  assertZone(value.timeZone)
  const targets = value.targets.map(target => {
    if (!isRecord(target) || !isModuleId(target.moduleId) || target.minutes !== null && (typeof target.minutes !== 'number' || !Number.isSafeInteger(target.minutes) || target.minutes < 0)) throw new Error(t('timetable.storage.invalidGoal'))
    if (target.name !== undefined && (typeof target.name !== 'string' || !target.name.trim() || target.name.length > 300)) throw new Error(t('timetable.storage.invalidHistoricName'))
    return { moduleId: target.moduleId, minutes: target.minutes as number | null, ...(target.name === undefined ? {} : { name: target.name as string }) }
  })
  if (new Set(targets.map(target => target.moduleId)).size !== targets.length) throw new Error(t('timetable.storage.duplicateGoals'))
  if (value.sourceActivityRevision !== undefined && (!Number.isSafeInteger(value.sourceActivityRevision) || (value.sourceActivityRevision as number) < 0)) throw new Error(t('timetable.storage.invalidSourceRevision'))
  let source: WeeklyGoalSnapshot['source']
  if (value.source !== undefined) {
    if (!isRecord(value.source) || !['plan-acceptance', 'adaptive-acceptance', 'carryover-confirmation', 'explicit'].includes(value.source.kind as string) || !isPlanIdentity(value.source.referenceId)) throw new Error(t('timetable.storage.invalidOriginKind'))
    source = { kind: value.source.kind as NonNullable<WeeklyGoalSnapshot['source']>['kind'], referenceId: value.source.referenceId }
  }
  return { id: value.id, weekStart: value.weekStart, timeZone: value.timeZone, createdAt: value.createdAt, revision: value.revision as number, sourcePlanningRevision: value.sourcePlanningRevision as number, targets,
    ...(value.sourceActivityRevision === undefined ? {} : { sourceActivityRevision: value.sourceActivityRevision as number }), ...(source === undefined ? {} : { source }) }
}
export function parseActivityDocument(value: unknown): LearningActivityDocument {
  if (!isRecord(value) || value.version !== 3 || !Number.isSafeInteger(value.revision) || (value.revision as number) < 1 || !isTimestamp(value.updatedAt)) throw new Error(t('timetable.storage.invalidV3'))
  for (const field of ['blocks', 'archivedBlocks', 'acceptedPlans', 'sessions', 'sessionReceipts', 'sessionHistory', 'weeklyGoalSnapshots']) if (!Array.isArray(value[field])) throw new Error(t('timetable.storage.incomplete', { field }))
  const blocks = (value.blocks as unknown[]).map(block => parseBlock(block, 2))
  const archivedBlocks = (value.archivedBlocks as unknown[]).map(entry => {
    if (!isRecord(entry) || !isTimestamp(entry.archivedAt) || entry.archivedAt > (value.updatedAt as string) || entry.reason !== 'archived' && entry.reason !== 'deleted') throw new Error(t('timetable.storage.invalidArchived'))
    return { block: parseBlock(entry.block, 2), archivedAt: entry.archivedAt, reason: entry.reason as 'archived' | 'deleted' }
  })
  const acceptedPlans = (value.acceptedPlans as unknown[]).map(parseReceipt)
  const allBlocks = [...blocks, ...archivedBlocks.map(entry => entry.block)]
  validateBlockState(allBlocks, acceptedPlans)
  for (const block of blocks) assertNoOverlap(block, blocks, block.id)
  const context = { planningInstant: value.updatedAt }
  const sessions = normalizeStudySessions(value.sessions as unknown[], context)
  const sessionHistory = (value.sessionHistory as unknown[]).map(entry => {
    if (!isRecord(entry) || !Number.isSafeInteger(entry.documentRevision) || (entry.documentRevision as number) < 1 || (entry.documentRevision as number) > (value.revision as number)) throw new Error(t('timetable.storage.invalidHistory'))
    return { documentRevision: entry.documentRevision as number, session: normalizeStudySession(entry.session, context) }
  })
  let replay: SessionState = { sessions: [], receipts: [] }, lastRevision = 0
  for (const entry of sessionHistory) {
    if (entry.documentRevision <= lastRevision) throw new Error(t('timetable.storage.unsortedHistory'))
    lastRevision = entry.documentRevision
    const applied = applySessionCommand(replay, { commandId: entry.session.commandId, expectedRevision: entry.session.revision - 1, session: entry.session }, context)
    if (applied.alreadyApplied) throw new Error(t('timetable.storage.duplicateAction'))
    replay = applied.state
    if (entry.session.kind === 'planned' && !allBlocks.some(block => block.id === entry.session.planned?.blockId)) throw new Error(t('timetable.storage.orphanSnapshot'))
  }
  if (canonical(replay.sessions) !== canonical([...sessions].sort((a, b) => a.id.localeCompare(b.id))) || canonical(replay.receipts) !== canonical(value.sessionReceipts)) throw new Error(t('timetable.storage.mismatch'))
  const weeklyGoalSnapshots = (value.weeklyGoalSnapshots as unknown[]).map(goal)
  if (new Set(weeklyGoalSnapshots.map(snapshot => snapshot.id)).size !== weeklyGoalSnapshots.length) throw new Error(t('timetable.storage.duplicateSnapshots'))
  if (weeklyGoalSnapshots.some(snapshot => snapshot.sourceActivityRevision !== undefined && snapshot.sourceActivityRevision >= (value.revision as number))) throw new Error(t('timetable.storage.snapshotOrder'))
  const carryoverReceipts = parseCarryoverReceipts(value.carryoverReceipts, weeklyGoalSnapshots, value.updatedAt)
  if (carryoverReceipts?.some(receipt => receipt.sourceActivityRevision >= (value.revision as number))) throw new Error(t('timetable.storage.invalidTransfer'))
  if (allBlocks.some(block => block.updatedAt > (value.updatedAt as string)) || acceptedPlans.some(plan => plan.acceptedAt > (value.updatedAt as string)) || weeklyGoalSnapshots.some(snapshot => snapshot.createdAt > (value.updatedAt as string))) throw new Error(t('timetable.storage.documentTime'))
  let lockedBlockIds: string[] | undefined
  if (value.lockedBlockIds !== undefined) {
    if (!Array.isArray(value.lockedBlockIds) || !value.lockedBlockIds.every(isModuleId)
      || new Set(value.lockedBlockIds).size !== value.lockedBlockIds.length || value.lockedBlockIds.some(id => !allBlocks.some(block => block.id === id))) throw new Error(t('timetable.storage.invalidLocks'))
    lockedBlockIds = [...value.lockedBlockIds] as string[]
  } else if (value.rescheduleReceipts === undefined) {
    const edited = allBlocks.filter(block => block.source === 'planner' && block.updatedAt > block.createdAt).map(block => block.id)
    if (edited.length) lockedBlockIds = edited
  }
  const rescheduleReceipts = value.rescheduleReceipts === undefined ? undefined : (() => {
    if (!Array.isArray(value.rescheduleReceipts)) throw new Error(t('timetable.storage.invalidRescheduleReceipts'))
    const receipts = value.rescheduleReceipts.map(receipt => {
      if (!isRecord(receipt) || !isModuleId(receipt.operationId) || typeof receipt.requestFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.requestFingerprint)
        || !isTimestamp(receipt.appliedAt) || receipt.appliedAt > (value.updatedAt as string)) throw new Error(t('timetable.storage.invalidRescheduleReceipt'))
      const ids = (key: string) => {
        const list = receipt[key]
        if (!Array.isArray(list) || !list.every(isModuleId) || new Set(list).size !== list.length || list.some(id => !allBlocks.some(block => block.id === id))) throw new Error(t('timetable.storage.invalidAffected'))
        return [...list] as string[]
      }
      const addedBlockIds = ids('addedBlockIds'), changedBlockIds = ids('changedBlockIds'), archivedBlockIds = ids('archivedBlockIds')
      const all = [...addedBlockIds, ...changedBlockIds, ...archivedBlockIds]
      if (!all.length || new Set(all).size !== all.length) throw new Error(t('timetable.storage.duplicateRescheduleIds'))
      return { operationId: receipt.operationId, requestFingerprint: receipt.requestFingerprint, appliedAt: receipt.appliedAt, addedBlockIds, changedBlockIds, archivedBlockIds }
    })
    if (new Set(receipts.map(receipt => receipt.operationId)).size !== receipts.length) throw new Error(t('timetable.storage.duplicateReschedule'))
    return receipts
  })()
  return { version: 3, revision: value.revision as number, updatedAt: value.updatedAt, blocks, archivedBlocks, acceptedPlans, sessions, sessionReceipts: replay.receipts, sessionHistory, weeklyGoalSnapshots,
    ...(lockedBlockIds === undefined ? {} : { lockedBlockIds }), ...(rescheduleReceipts === undefined ? {} : { rescheduleReceipts }), ...(carryoverReceipts === undefined ? {} : { carryoverReceipts }) }
}
