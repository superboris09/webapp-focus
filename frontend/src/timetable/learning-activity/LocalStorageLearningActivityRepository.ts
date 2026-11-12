import { isTimestamp } from '../../modules/module.validation'
import { applySessionCommand } from '../sessions/commands'
import { assertSessionFeedbackForWrite } from '../sessions/validation'
import type { SessionCommand, SessionValidationContext } from '../sessions/types'
import { ActivityRevisionConflictError, LearningBlockNotFoundError, LearningBlockStorageError } from './errors'
import { readActivityDocument } from './migration'
import { parseActivityDocument } from './validation'
import type { LearningActivityRepository } from './repository'
import type { LearningActivityDocument, SessionWriteResult } from './types'
import { LearningActivityStore } from './store'

export const LEARNING_ACTIVITY_STORAGE_KEY = 'focus.demo.learningBlocks'
export const LEARNING_ACTIVITY_STORAGE_VERSION = 3
export type ActivityStorageOptions = { storage?: Pick<Storage, 'getItem' | 'setItem'>; now?: () => string }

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
}
