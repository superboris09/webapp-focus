import { isModuleId, isTimestamp } from '../../modules/module.validation.ts'
import type { LearningBlock, LearningBlockInput } from './types.ts'
import type { PlanAcceptanceBatch, PlanAcceptanceReceipt, PlanAcceptanceResult } from './acceptance.types.ts'
import { assertNoOverlap, isPlanIdentity, normalizeBlock, parseBlock } from './validation.ts'
import { LocalStorageLearningActivityRepository } from '../learning-activity/LocalStorageLearningActivityRepository'
import { LearningBlockNotFoundError, PlanAcceptanceConflictError } from '../learning-activity/errors'
import type { LearningActivityDocument } from '../learning-activity/types'
import type { LearningActivityStore } from '../learning-activity/store'
import { appendGoalSnapshot } from '../review/goals'
import { t } from '../../i18n/translate'
export { LearningBlockNotFoundError, LearningBlockStorageError, PlanAcceptanceConflictError } from '../learning-activity/errors'

export interface LearningBlockRepository {
  readonly activityStore?: LearningActivityStore
  list(): Promise<LearningBlock[]>
  create(input: LearningBlockInput): Promise<LearningBlock>
  update(id: string, input: LearningBlockInput): Promise<LearningBlock>
  remove(id: string): Promise<void>
  getPlanAcceptance(planId: string): Promise<PlanAcceptanceReceipt | null>
  acceptPlan(batch: PlanAcceptanceBatch, beforeCommit: () => void): Promise<PlanAcceptanceResult>
}

export const LEARNING_BLOCK_STORAGE_KEY = 'focus.demo.learningBlocks'
export const LEARNING_BLOCK_STORAGE_VERSION = 3
type StoredState = LearningActivityDocument
type Options = { storage?: Pick<Storage, 'getItem' | 'setItem'>; createId?: () => string; now?: () => string; activityRepository?: LocalStorageLearningActivityRepository }

export function learningBlockVersion(blocks: readonly LearningBlock[]): string {
  return JSON.stringify(blocks.map(block => parseBlock(block)).sort((a, b) => a.id.localeCompare(b.id)))
}

export class LocalStorageLearningBlockRepository implements LearningBlockRepository {
  private readonly options: Options
  readonly activityRepository: LocalStorageLearningActivityRepository
  readonly activityStore: LearningActivityStore
  constructor(options: Options = {}) {
    this.options = options
    this.activityRepository = options.activityRepository ?? new LocalStorageLearningActivityRepository(options)
    this.activityStore = this.activityRepository.getStore()
  }
  private read(): StoredState { return this.activityRepository.readCurrent() }
  private write(state: StoredState, beforeCommit: () => void = () => undefined): void {
    this.activityRepository.commit(state.revision, () => state, beforeCommit)
  }

  private now(): string {
    const now = (this.options.now ?? (() => new Date().toISOString()))()
    if (!isTimestamp(now)) throw new Error(t('timetable.storage.invalidStamp'))
    return now
  }

  async list(): Promise<LearningBlock[]> { return this.read().blocks }

  async create(input: LearningBlockInput): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    const state = this.read(), { blocks } = state
    assertNoOverlap(normalized, blocks)
    const id = (this.options.createId ?? (() => globalThis.crypto.randomUUID()))()
    if (!isModuleId(id) || [...blocks, ...state.archivedBlocks.map(entry => entry.block)].some(block => block.id === id) || state.acceptedPlans.some(plan => plan.blockIds.includes(id))) throw new Error(t('timetable.storage.invalidBlockId'))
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
    this.write({ ...state, blocks: blocks.map(item => item.id === id ? block : item),
      ...(block.source === 'planner' ? { lockedBlockIds: [...new Set([...(state.lockedBlockIds ?? []), id])] } : {}) })
    return block
  }

  async remove(id: string): Promise<void> {
    const state = this.read(), { blocks } = state
    if (!blocks.some(block => block.id === id)) throw new LearningBlockNotFoundError()
    const block = blocks.find(block => block.id === id)!
    this.write({ ...state, blocks: blocks.filter(block => block.id !== id), archivedBlocks: [...state.archivedBlocks, { block, archivedAt: this.now(), reason: 'deleted' }] })
  }

  async getPlanAcceptance(planId: string): Promise<PlanAcceptanceReceipt | null> {
    return this.read().acceptedPlans.find(plan => plan.planId === planId) ?? null
  }

  /** No awaits between the last read, validation and the single write. Not a cross-tab transaction. */
  async acceptPlan(batch: PlanAcceptanceBatch, beforeCommit: () => void): Promise<PlanAcceptanceResult> {
    const state = this.read()
    const existing = state.acceptedPlans.find(plan => plan.planId === batch.planId)
    if (existing) {
      if (existing.requestFingerprint !== batch.requestFingerprint) throw new PlanAcceptanceConflictError(t('timetable.planning.planAcceptedOther'))
      return { blocks: state.blocks, receipt: existing, alreadyAccepted: true }
    }
    if (!isPlanIdentity(batch.planId) || !/^[a-f0-9]{64}$/.test(batch.requestFingerprint) || !isTimestamp(batch.acceptedAt)
      || !batch.expectedSourceVersion || !Number.isSafeInteger(batch.expectedPlanningRevision) || batch.expectedPlanningRevision < 1
      || !batch.proposals.length || new Set(batch.proposals.map(proposal => proposal.proposalBlockId)).size !== batch.proposals.length) throw new Error(t('timetable.planning.invalidAcceptance'))
    if (learningBlockVersion(state.blocks) !== learningBlockVersion(batch.expectedBlocks)) throw new PlanAcceptanceConflictError()
    const usedIds = new Set([...state.blocks.map(block => block.id), ...state.archivedBlocks.map(entry => entry.block.id), ...state.acceptedPlans.flatMap(plan => plan.blockIds)])
    const additions: LearningBlock[] = []
    for (const proposal of batch.proposals) {
      if (!isPlanIdentity(proposal.proposalBlockId)) throw new Error(t('timetable.planning.invalidProposal'))
      const normalized = normalizeBlock(proposal.input)
      assertNoOverlap(normalized, [...state.blocks, ...additions])
      const id = (this.options.createId ?? (() => globalThis.crypto.randomUUID()))()
      if (!isModuleId(id) || usedIds.has(id)) throw new Error(t('timetable.storage.invalidBlockId'))
      usedIds.add(id)
      additions.push({ ...normalized, id, createdAt: batch.acceptedAt, updatedAt: batch.acceptedAt, source: 'planner',
        planId: batch.planId, proposalBlockId: proposal.proposalBlockId, acceptedAt: batch.acceptedAt })
    }
    const receipt: PlanAcceptanceReceipt = { planId: batch.planId, requestFingerprint: batch.requestFingerprint, acceptedAt: batch.acceptedAt,
      blockIds: additions.map(block => block.id), proposalBlockIds: batch.proposals.map(proposal => proposal.proposalBlockId) }
    this.write({ ...state, blocks: [...state.blocks, ...additions], acceptedPlans: [...state.acceptedPlans, receipt], weeklyGoalSnapshots: appendGoalSnapshot(state, batch.goalSnapshot) }, beforeCommit)
    return { blocks: [...state.blocks, ...additions], receipt, alreadyAccepted: false }
  }
}
