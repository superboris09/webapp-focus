import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation.ts'
import type { LearningBlock, LearningBlockInput } from './types.ts'
import type { PlanAcceptanceBatch, PlanAcceptanceReceipt, PlanAcceptanceResult } from './acceptance.types.ts'
import { assertNoOverlap, isPlanIdentity, normalizeBlock, parseBlock } from './validation.ts'

export interface LearningBlockRepository {
  list(): Promise<LearningBlock[]>
  create(input: LearningBlockInput): Promise<LearningBlock>
  update(id: string, input: LearningBlockInput): Promise<LearningBlock>
  remove(id: string): Promise<void>
  getPlanAcceptance(planId: string): Promise<PlanAcceptanceReceipt | null>
  acceptPlan(batch: PlanAcceptanceBatch, beforeCommit: () => void): Promise<PlanAcceptanceResult>
}

export class LearningBlockNotFoundError extends Error {
  constructor() { super('Dieser Lernblock wurde nicht gefunden. Bitte den Kalender neu laden.'); this.name = 'LearningBlockNotFoundError' }
}

export class LearningBlockStorageError extends Error {
  constructor(message: string, cause: unknown) { super(message, { cause }); this.name = 'LearningBlockStorageError' }
}

export const LEARNING_BLOCK_STORAGE_KEY = 'focus.demo.learningBlocks'
export const LEARNING_BLOCK_STORAGE_VERSION = 2
type StoredState = { blocks: LearningBlock[]; acceptedPlans: PlanAcceptanceReceipt[] }
type Options = { storage?: Pick<Storage, 'getItem' | 'setItem'>; createId?: () => string; now?: () => string }

export class PlanAcceptanceConflictError extends Error {
  constructor(message = 'Die Ausgangsdaten des Wochenplans wurden geändert. Bitte neu laden und einen neuen Vorschlag erstellen.') {
    super(message); this.name = 'PlanAcceptanceConflictError'
  }
}

export function learningBlockVersion(blocks: readonly LearningBlock[]): string {
  return JSON.stringify(blocks.map(block => parseBlock(block)).sort((a, b) => a.id.localeCompare(b.id)))
}

function parseReceipt(value: unknown): PlanAcceptanceReceipt {
  if (!isRecord(value) || !isPlanIdentity(value.planId) || typeof value.requestFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.requestFingerprint)
    || !isTimestamp(value.acceptedAt) || !Array.isArray(value.blockIds) || !Array.isArray(value.proposalBlockIds)
    || !value.blockIds.length || value.blockIds.length !== value.proposalBlockIds.length
    || !value.blockIds.every(isModuleId) || !value.proposalBlockIds.every(isPlanIdentity)
    || new Set(value.blockIds).size !== value.blockIds.length || new Set(value.proposalBlockIds).size !== value.proposalBlockIds.length) throw new Error('Ungültiges Übernahmeprotokoll.')
  return { planId: value.planId, requestFingerprint: value.requestFingerprint, acceptedAt: value.acceptedAt,
    blockIds: [...value.blockIds] as string[], proposalBlockIds: [...value.proposalBlockIds] as string[] }
}

export class LocalStorageLearningBlockRepository implements LearningBlockRepository {
  private readonly options: Options
  constructor(options: Options = {}) { this.options = options }

  private read(): StoredState {
    try {
      const raw = (this.options.storage ?? globalThis.localStorage).getItem(LEARNING_BLOCK_STORAGE_KEY)
      if (raw === null) return { blocks: [], acceptedPlans: [] }
      const data: unknown = JSON.parse(raw)
      if (!isRecord(data) || (data.version !== 1 && data.version !== 2) || !Array.isArray(data.blocks)) throw new Error('Unbekannte Datenversion.')
      const version = data.version
      const blocks = data.blocks.map(value => parseBlock(value, version))
      if (version === 2 && !Array.isArray(data.acceptedPlans) || version === 1 && data.acceptedPlans !== undefined) throw new Error('Ungültiges Übernahmeprotokoll.')
      const acceptedPlans = version === 2 ? (data.acceptedPlans as unknown[]).map(parseReceipt) : []
      if (new Set(acceptedPlans.map(plan => plan.planId)).size !== acceptedPlans.length) throw new Error('Doppelte Plan-IDs.')
      const acceptedIds = acceptedPlans.flatMap(plan => plan.blockIds)
      if (new Set(acceptedIds).size !== acceptedIds.length) throw new Error('Doppelte übernommene Lernblock-IDs.')
      if (new Set(blocks.map(block => block.id)).size !== blocks.length) throw new Error('Doppelte Lernblock-IDs.')
      for (const block of blocks) assertNoOverlap(block, blocks, block.id)
      if (blocks.some(block => block.source === 'manual' && acceptedIds.includes(block.id))) throw new Error('Ungültige Herkunft eines übernommenen Lernblocks.')
      for (const block of blocks) if (block.source === 'planner') {
        const receipt = acceptedPlans.find(plan => plan.planId === block.planId)
        const index = receipt?.blockIds.indexOf(block.id) ?? -1
        if (!receipt || index < 0 || receipt.proposalBlockIds[index] !== block.proposalBlockId || receipt.acceptedAt !== block.acceptedAt) throw new Error('Lernblock und Übernahmeprotokoll stimmen nicht überein.')
      }
      return { blocks, acceptedPlans }
    } catch (cause) {
      throw new LearningBlockStorageError('Lernblöcke konnten nicht gelesen werden. Vorhandene Daten werden nicht überschrieben.', cause)
    }
  }

  private write(state: StoredState, beforeCommit: () => void = () => undefined): void {
    const serialized = JSON.stringify({ version: LEARNING_BLOCK_STORAGE_VERSION, ...state })
    beforeCommit()
    try {
      (this.options.storage ?? globalThis.localStorage).setItem(LEARNING_BLOCK_STORAGE_KEY, serialized)
    } catch (cause) {
      throw new LearningBlockStorageError('Der Lernblock konnte nicht gespeichert werden. Bitte erneut versuchen.', cause)
    }
  }

  private now(): string {
    const now = (this.options.now ?? (() => new Date().toISOString()))()
    if (!isTimestamp(now)) throw new Error('Ungültiger Zeitstempel.')
    return now
  }

  async list(): Promise<LearningBlock[]> { return this.read().blocks }

  async create(input: LearningBlockInput): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    const state = this.read(), { blocks } = state
    assertNoOverlap(normalized, blocks)
    const id = (this.options.createId ?? (() => globalThis.crypto.randomUUID()))()
    if (!isModuleId(id) || blocks.some(block => block.id === id) || state.acceptedPlans.some(plan => plan.blockIds.includes(id))) throw new Error('Ungültige oder doppelte Lernblock-ID.')
    const now = this.now()
    const block: LearningBlock = { ...normalized, id, createdAt: now, updatedAt: now, source: 'manual' }
    this.write({ ...state, blocks: [...blocks, block] })
    return block
  }

  async update(id: string, input: LearningBlockInput): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    const state = this.read(), { blocks } = state
    const current = blocks.find(block => block.id === id)
    if (!current) throw new LearningBlockNotFoundError()
    assertNoOverlap(normalized, blocks, id)
    const block: LearningBlock = { ...current, ...normalized, updatedAt: [current.updatedAt, this.now()].sort().at(-1)! }
    this.write({ ...state, blocks: blocks.map(item => item.id === id ? block : item) })
    return block
  }

  async remove(id: string): Promise<void> {
    const state = this.read(), { blocks } = state
    if (!blocks.some(block => block.id === id)) throw new LearningBlockNotFoundError()
    this.write({ ...state, blocks: blocks.filter(block => block.id !== id) })
  }

  async getPlanAcceptance(planId: string): Promise<PlanAcceptanceReceipt | null> {
    return this.read().acceptedPlans.find(plan => plan.planId === planId) ?? null
  }

  /** No awaits between the last read, validation and the single write. Not a cross-tab transaction. */
  async acceptPlan(batch: PlanAcceptanceBatch, beforeCommit: () => void): Promise<PlanAcceptanceResult> {
    const state = this.read()
    const existing = state.acceptedPlans.find(plan => plan.planId === batch.planId)
    if (existing) {
      if (existing.requestFingerprint !== batch.requestFingerprint) throw new PlanAcceptanceConflictError('Dieser Plan wurde bereits mit anderem Inhalt übernommen.')
      return { blocks: state.blocks, receipt: existing, alreadyAccepted: true }
    }
    if (!isPlanIdentity(batch.planId) || !/^[a-f0-9]{64}$/.test(batch.requestFingerprint) || !isTimestamp(batch.acceptedAt)
      || !batch.expectedSourceVersion || !Number.isSafeInteger(batch.expectedPlanningRevision) || batch.expectedPlanningRevision < 1
      || !batch.proposals.length || new Set(batch.proposals.map(proposal => proposal.proposalBlockId)).size !== batch.proposals.length) throw new Error('Ungültige Planübernahme.')
    if (learningBlockVersion(state.blocks) !== learningBlockVersion(batch.expectedBlocks)) throw new PlanAcceptanceConflictError()
    const usedIds = new Set([...state.blocks.map(block => block.id), ...state.acceptedPlans.flatMap(plan => plan.blockIds)])
    const additions: LearningBlock[] = []
    for (const proposal of batch.proposals) {
      if (!isPlanIdentity(proposal.proposalBlockId)) throw new Error('Ungültige Vorschlags-ID.')
      const normalized = normalizeBlock(proposal.input)
      assertNoOverlap(normalized, [...state.blocks, ...additions])
      const id = (this.options.createId ?? (() => globalThis.crypto.randomUUID()))()
      if (!isModuleId(id) || usedIds.has(id)) throw new Error('Ungültige oder doppelte Lernblock-ID.')
      usedIds.add(id)
      additions.push({ ...normalized, id, createdAt: batch.acceptedAt, updatedAt: batch.acceptedAt, source: 'planner',
        planId: batch.planId, proposalBlockId: proposal.proposalBlockId, acceptedAt: batch.acceptedAt })
    }
    const receipt: PlanAcceptanceReceipt = { planId: batch.planId, requestFingerprint: batch.requestFingerprint, acceptedAt: batch.acceptedAt,
      blockIds: additions.map(block => block.id), proposalBlockIds: batch.proposals.map(proposal => proposal.proposalBlockId) }
    this.write({ blocks: [...state.blocks, ...additions], acceptedPlans: [...state.acceptedPlans, receipt] }, beforeCommit)
    return { blocks: [...state.blocks, ...additions], receipt, alreadyAccepted: false }
  }
}
