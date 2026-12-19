import { isModuleId, isTimestamp } from '../../modules/module.validation'
import { normalizeBlock, parseBlock, isPlanIdentity } from '../learning-blocks/validation'
import type { LearningBlock } from '../learning-blocks/types'
import type { RescheduleBatch, RescheduleResult } from '../planning/adaptive/types'
import { applySessionCommand } from '../sessions/commands'
import { assertSessionFeedbackForWrite } from '../sessions/validation'
import type { SessionCommand, SessionValidationContext } from '../sessions/types'
import { ActivityRevisionConflictError, LearningBlockNotFoundError, LearningBlockStorageError } from './errors'
import { readActivityDocument } from './migration'
import { parseActivityDocument } from './validation'
import type { LearningActivityRepository } from './repository'
import type { LearningActivityDocument, SessionWriteResult, WeeklyGoalSnapshot } from './types'
import type { CarryoverBatch } from '../review/types'
import { LearningActivityStore } from './store'
import { appendGoalSnapshot } from '../review/goals'

export const LEARNING_ACTIVITY_STORAGE_KEY = 'focus.demo.learningBlocks'
export const LEARNING_ACTIVITY_STORAGE_VERSION = 3
export type ActivityStorageOptions = { storage?: Pick<Storage, 'getItem' | 'setItem'>; now?: () => string; createId?: () => string }

export class LocalStorageLearningActivityRepository implements LearningActivityRepository {
  private loaded: LearningActivityDocument | null = null
  private store: LearningActivityStore | undefined
  private readonly options: ActivityStorageOptions
  constructor(options: ActivityStorageOptions = {}) { this.options = options }
  getStore(): LearningActivityStore { return this.store ??= new LearningActivityStore(this) }
  getLoadedDocument(): LearningActivityDocument | null { return this.loaded && structuredClone(this.loaded) }
  private get storage() { return this.options.storage ?? globalThis.localStorage }
  private readRaw(): string | null {
    try { return this.storage.getItem(LEARNING_ACTIVITY_STORAGE_KEY) }
    catch (cause) { throw new LearningBlockStorageError('Lernaktivitäten konnten nicht gelesen werden. Vorhandene Daten werden nicht überschrieben.', cause) }
  }
  readCurrent(): LearningActivityDocument {
    try {
      const document = readActivityDocument(this.readRaw())
      this.loaded = structuredClone(document)
      return document
    } catch (cause) {
      throw new LearningBlockStorageError('Lernblöcke und Sessions konnten nicht gelesen werden. Vorhandene Daten werden nicht überschrieben.', cause)
    }
  }
  async load(): Promise<LearningActivityDocument> { return this.readCurrent() }
  private now(): string {
    const instant = (this.options.now ?? (() => new Date().toISOString()))()
    if (!isTimestamp(instant)) throw new Error('Ungültiger Zeitstempel.')
    return instant
  }
  /** A single synchronous local write; localStorage provides no cross-tab compare-and-swap. */
  commit(expectedRevision: number, update: (current: LearningActivityDocument) => LearningActivityDocument, beforeCommit: () => void = () => undefined): LearningActivityDocument {
    const raw = this.readRaw()
    let current: LearningActivityDocument
    try { current = readActivityDocument(raw) }
    catch (cause) { throw new LearningBlockStorageError('Beschädigte oder unbekannte Daten werden nicht überschrieben.', cause) }
    if (current.revision !== expectedRevision) throw new ActivityRevisionConflictError()
    const candidate = update(structuredClone(current))
    const timestamps = [this.now(), current.updatedAt ?? '', ...candidate.blocks.map(block => block.updatedAt),
      ...candidate.archivedBlocks.flatMap(entry => [entry.archivedAt, entry.block.updatedAt]), ...candidate.acceptedPlans.map(plan => plan.acceptedAt),
      ...candidate.sessions.map(session => session.updatedAt), ...candidate.weeklyGoalSnapshots.map(goal => goal.createdAt)]
    timestamps.push(...(candidate.rescheduleReceipts ?? []).map(receipt => receipt.appliedAt))
    timestamps.push(...(candidate.carryoverReceipts ?? []).map(receipt => receipt.confirmedAt))
    const document = parseActivityDocument({ ...candidate, version: 3, revision: current.revision + 1, updatedAt: timestamps.sort().at(-1)! })
    const serialized = JSON.stringify(document)
    beforeCommit()
    if (this.readRaw() !== raw) throw new ActivityRevisionConflictError()
    try { this.storage.setItem(LEARNING_ACTIVITY_STORAGE_KEY, serialized) }
    catch (cause) { throw new LearningBlockStorageError('Lernaktivitäten konnten nicht gespeichert werden. Bitte erneut versuchen.', cause) }
    this.loaded = structuredClone(document)
    return document
  }
  async recordSession(command: SessionCommand, expectedRevision: number, context: SessionValidationContext): Promise<SessionWriteResult> {
    const current = this.readCurrent()
    const captured = structuredClone(command)
    // A second tab may already have reported this block under another session ID.
    // Surface stale document revisions as reviewable conflicts before collection validation.
    // Known command IDs still reach the pure command handler for idempotent retries.
    if (current.revision !== expectedRevision && !current.sessionReceipts.some(receipt => receipt.commandId === captured.commandId)) throw new ActivityRevisionConflictError()
    const result = applySessionCommand({ sessions: current.sessions, receipts: current.sessionReceipts }, captured, context)
    if (result.alreadyApplied) return { session: current.sessions.find(session => session.id === captured.session.id)!, alreadyApplied: true, document: current }
    if (current.revision !== expectedRevision) throw new ActivityRevisionConflictError()
    const session = result.state.sessions.find(session => session.id === captured.session.id)!
    assertSessionFeedbackForWrite(session)
    if (session.kind === 'planned' && !current.sessions.some(previous => previous.id === session.id)) {
      const block = [...current.blocks, ...current.archivedBlocks.map(entry => entry.block)].find(block => block.id === session.planned.blockId)
      if (!block || (['moduleId', 'date', 'startTime', 'endTime', 'goal'] as const).some(key => block[key] !== session.planned[key])) throw new Error('Der ursprüngliche Session-Termin stimmt nicht mit dem Lernblock überein.')
    }
    const document = this.commit(expectedRevision, state => ({ ...state, sessions: result.state.sessions, sessionReceipts: result.state.receipts,
      sessionHistory: [...state.sessionHistory, { documentRevision: state.revision + 1, session }] }))
    return { session, alreadyApplied: false, document }
  }
  async archiveBlock(id: string, expectedRevision: number): Promise<LearningActivityDocument> {
    return this.commit(expectedRevision, current => {
      const block = current.blocks.find(block => block.id === id)
      if (!block) throw new LearningBlockNotFoundError()
      return { ...current, blocks: current.blocks.filter(block => block.id !== id), archivedBlocks: [...current.archivedBlocks, { block, archivedAt: this.now(), reason: 'archived' }] }
    })
  }
  async setBlockProtection(id: string, locked: boolean, expectedRevision: number): Promise<LearningActivityDocument> {
    return this.commit(expectedRevision, current => {
      if (!current.blocks.some(block => block.id === id)) throw new LearningBlockNotFoundError()
      return { ...current, lockedBlockIds: locked ? [...new Set([...(current.lockedBlockIds ?? []), id])] : (current.lockedBlockIds ?? []).filter(value => value !== id) }
    })
  }
  async saveWeeklyGoalSnapshot(snapshot: WeeklyGoalSnapshot, expectedRevision: number, beforeCommit: () => void): Promise<WeeklyGoalSnapshot> {
    const current = this.readCurrent(), existing = current.weeklyGoalSnapshots.find(value => value.weekStart === snapshot.weekStart)
    if (existing) return existing
    this.commit(expectedRevision, state => ({ ...state, weeklyGoalSnapshots: appendGoalSnapshot(state, snapshot) }), beforeCommit)
    return snapshot
  }
  async confirmCarryover(batch: CarryoverBatch, beforeCommit: () => void) {
    const current = this.readCurrent(), receipt = batch.receipt
    const existing = current.carryoverReceipts?.find(value => value.operationId === receipt.operationId)
    if (existing) {
      if (existing.requestFingerprint !== receipt.requestFingerprint) throw new ActivityRevisionConflictError()
      return { receipt: existing, alreadyApplied: true }
    }
    if (receipt.sourceActivityRevision !== batch.expectedRevision || current.carryoverReceipts?.some(value => value.sourceWeekStart === receipt.sourceWeekStart && value.targets.some(target => receipt.targets.some(next => next.moduleId === target.moduleId)))) throw new ActivityRevisionConflictError()
    this.commit(batch.expectedRevision, state => ({ ...state, weeklyGoalSnapshots: appendGoalSnapshot(state, batch.goalSnapshot), carryoverReceipts: [...(state.carryoverReceipts ?? []), receipt] }), beforeCommit)
    return { receipt, alreadyApplied: false }
  }
  async applyReschedule(batch: RescheduleBatch, beforeCommit: () => void): Promise<RescheduleResult> {
    const current = this.readCurrent()
    const existing = current.rescheduleReceipts?.find(receipt => receipt.operationId === batch.operationId)
    if (existing) {
      if (existing.requestFingerprint !== batch.requestFingerprint) throw new ActivityRevisionConflictError()
      return { receipt: existing, alreadyApplied: true }
    }
    if (!isModuleId(batch.operationId) || !/^[a-f0-9]{64}$/.test(batch.requestFingerprint) || !isTimestamp(batch.appliedAt) || !batch.changes.length) throw new Error('Ungültige Umplanung.')
    const affected = new Set<string>(), proposalIds = new Set<string>()
    const changedBlockIds: string[] = [], archivedBlockIds: string[] = [], addedBlockIds: string[] = []
    const usedIds = new Set([...current.blocks.map(block => block.id), ...current.archivedBlocks.map(entry => entry.block.id), ...current.acceptedPlans.flatMap(plan => plan.blockIds)])
    const additions: LearningBlock[] = [], moves = new Map<string, LearningBlock>()
    const archives = [...current.archivedBlocks]
    // The service rechecks future times and the complete final plan in the profile zone.
    for (const change of batch.changes) {
      if (change.kind !== 'add' && change.kind !== 'move' && change.kind !== 'remove') throw new Error('Unbekannte Umplanungsänderung.')
      if (change.kind !== 'add') {
        const block = current.blocks.find(block => block.id === change.before.id)
        if (!block || affected.has(block.id) || block.source !== 'planner' || current.lockedBlockIds?.includes(block.id)
          || current.sessions.some(session => session.kind === 'planned' && session.planned.blockId === block.id)
          || JSON.stringify(parseBlock(block)) !== JSON.stringify(parseBlock(change.before))) throw new ActivityRevisionConflictError()
        affected.add(block.id)
        if (change.kind === 'remove') { archivedBlockIds.push(block.id); archives.push({ block, archivedAt: batch.appliedAt, reason: 'archived' }) }
        else {
          moves.set(block.id, { ...block, ...normalizeBlock(change.after), updatedAt: [block.updatedAt, batch.appliedAt].sort().at(-1)! })
          changedBlockIds.push(block.id)
        }
      }
      if (change.kind !== 'remove') {
        if (!isPlanIdentity(change.after.proposalId) || proposalIds.has(change.after.proposalId)) throw new Error('Ungültige oder doppelte Vorschlags-ID.')
        proposalIds.add(change.after.proposalId)
      }
      if (change.kind === 'add') {
        const id = (this.options.createId ?? (() => crypto.randomUUID()))()
        if (!isModuleId(id) || usedIds.has(id)) throw new Error('Ungültige oder doppelte Lernblock-ID.')
        usedIds.add(id); addedBlockIds.push(id)
        additions.push({ ...normalizeBlock(change.after), id, source: 'planner', planId: `reschedule/${batch.operationId}`, proposalBlockId: change.after.proposalId,
          acceptedAt: batch.appliedAt, createdAt: batch.appliedAt, updatedAt: batch.appliedAt })
      }
    }
    const receipt = { operationId: batch.operationId, requestFingerprint: batch.requestFingerprint, appliedAt: batch.appliedAt, addedBlockIds, changedBlockIds, archivedBlockIds }
    this.commit(batch.expectedRevision, state => ({ ...state,
      blocks: [...state.blocks.filter(block => !archivedBlockIds.includes(block.id)).map(block => moves.get(block.id) ?? block), ...additions], archivedBlocks: archives,
      acceptedPlans: [...state.acceptedPlans, ...(additions.length ? [{ planId: `reschedule/${batch.operationId}`, requestFingerprint: batch.requestFingerprint, acceptedAt: batch.appliedAt,
        blockIds: additions.map(block => block.id), proposalBlockIds: additions.map(block => block.source === 'planner' ? block.proposalBlockId : '') }] : [])],
      rescheduleReceipts: [...(state.rescheduleReceipts ?? []), receipt],
      weeklyGoalSnapshots: appendGoalSnapshot(state, batch.goalSnapshot),
      lockedBlockIds: [...new Set([...(state.lockedBlockIds ?? []), ...(batch.edited ? [...addedBlockIds, ...changedBlockIds] : [])])],
    }), () => {
      beforeCommit()
      // No asynchronous gap between the caller's final time/source check and setItem.
    })
    return { receipt, alreadyApplied: false }
  }
}
