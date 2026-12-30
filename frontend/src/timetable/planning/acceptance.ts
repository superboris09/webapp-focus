import { LocalStorageModuleRepository, MODULE_STORAGE_KEY } from '../../modules/localStorageModuleRepository'
import type { StudyModule } from '../../modules/module.types'
import { isTimestamp } from '../../modules/module.validation'
import { LEARNING_BLOCK_STORAGE_KEY, LocalStorageLearningBlockRepository, PlanAcceptanceConflictError, type LearningBlockRepository } from '../learning-blocks/repository'
import type { LearningBlock } from '../learning-blocks/types'
import type { PlanAcceptanceResult } from '../learning-blocks/acceptance.types'
import { isPlanIdentity, normalizeBlock } from '../learning-blocks/validation'
import { LocalStoragePlanningRepository, PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import type { PlanningDocument } from './types'
import { canonical, planningSourceVersion, previewHasExpired, type PlanPreview } from './preview'
import { validatePlan } from './engine/validatePlan'
import { createPlanningClock } from './engine/clock'
import { readActivityDocument } from '../learning-activity/migration'
import type { StudySession } from '../sessions/types'
import type { LearningActivityDocument } from '../learning-activity/types'
import { buildGoalSnapshot, carryoverAdditions } from '../review/goals'
import { t } from '../../i18n/translate'
import { clearAcceptanceGuards } from '../../learning-sync/source'

export type AcceptPlanRequest = { preview: PlanPreview; externalEpoch: number }
export type AcceptanceData = {
  modules: StudyModule[]
  blocks: LearningBlock[]
  planning: PlanningDocument
  activityRevision?: number
  sessions?: StudySession[]
  activity?: LearningActivityDocument
  /** Synchronous final precondition check; an API adapter must instead enforce server revisions transactionally. */
  assertUnchanged: () => void
}
export interface AcceptanceDataReader { read(): Promise<AcceptanceData> }
export type AcceptanceOptions = { reader?: AcceptanceDataReader; now?: () => string }

/** Captures all three local documents first, then uses the existing validators/adapters to parse exactly that capture. */
export class LocalAcceptanceDataReader implements AcceptanceDataReader {
  private readonly storage: Pick<Storage, 'getItem'> | undefined
  constructor(storage?: Pick<Storage, 'getItem'>) { this.storage = storage }
  async read(): Promise<AcceptanceData> {
    const storage = this.storage ?? globalThis.localStorage
    const keys = [MODULE_STORAGE_KEY, LEARNING_BLOCK_STORAGE_KEY, PLANNING_STORAGE_KEY]
    const captured = new Map(keys.map(key => [key, storage.getItem(key)]))
    const readOnly = {
      getItem: (key: string) => captured.get(key) ?? null,
      setItem: () => { throw new Error(t('timetable.planning.readOnlyCheck')) },
    }
    const [modules, blocks, planning] = await Promise.all([
      new LocalStorageModuleRepository({ storage: readOnly }).list(),
      new LocalStorageLearningBlockRepository({ storage: readOnly }).list(),
      new LocalStoragePlanningRepository({ storage: readOnly }).load(),
    ])
    const activity = readActivityDocument(captured.get(LEARNING_BLOCK_STORAGE_KEY) ?? null)
    return { modules, blocks, planning, activityRevision: activity.revision, activity, sessions: activity.sessions, assertUnchanged: () => {
      if (keys.some(key => storage.getItem(key) !== captured.get(key))) throw new PlanAcceptanceConflictError()
    } }
  }
}

/** Only the explicit confirmation workflow calls this function. Proposal editing stays read-only. */
export async function acceptPreview(repository: LearningBlockRepository, request: AcceptPlanRequest, options: AcceptanceOptions = {}): Promise<PlanAcceptanceResult> {
  const { preview, externalEpoch } = structuredClone(request)
  if (!isPlanIdentity(preview.planId) || !Number.isSafeInteger(preview.previewRevision) || preview.previewRevision < 0 || !preview.plan.blocks.length) throw new Error(t('timetable.planning.noValidPlan'))
  const proposals = preview.plan.blocks.map(block => {
    if (!isPlanIdentity(block.proposalId)) throw new Error(t('timetable.planning.invalidProposalId'))
    return { proposalBlockId: block.proposalId, input: normalizeBlock(block) }
  }).sort((a, b) => a.proposalBlockId.localeCompare(b.proposalBlockId))
  if (new Set(proposals.map(proposal => proposal.proposalBlockId)).size !== proposals.length) throw new Error(t('timetable.planning.duplicateProposalIds'))
  const payload = canonical({ planId: preview.planId, previewRevision: preview.previewRevision, sourceVersion: preview.sourceVersion,
    week: preview.plan.weekStart, rules: preview.input.rules ?? null, proposals })
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
  const requestFingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  // A retry returns the original receipt even if blocks were edited/deleted or time has moved on. It never resurrects them.
  const receipt = await repository.getPlanAcceptance(preview.planId)
  if (receipt) {
    if (receipt.requestFingerprint !== requestFingerprint) throw new PlanAcceptanceConflictError(t('timetable.planning.acceptedOther'))
    return { blocks: await repository.list(), receipt, alreadyAccepted: true }
  }
  if (preview.invalidated || preview.externalEpoch !== externalEpoch) throw new PlanAcceptanceConflictError(t('timetable.planning.previewOutdated'))
  try {
    const current = await (options.reader ?? (await (await import('./accountAcceptanceReader')).currentAcceptanceReader())).read()
    if (current.planning.revision !== preview.planningRevision || planningSourceVersion(current.modules, current.blocks, current.planning, current.activityRevision ?? 0) !== preview.sourceVersion) throw new PlanAcceptanceConflictError()
    const now = options.now ?? (() => new Date().toISOString())
    const acceptedAt = now()
    if (!isTimestamp(acceptedAt)) throw new Error(t('timetable.planning.invalidAcceptTime'))
    const proposedBlocks = proposals.map(proposal => ({ ...proposal.input, proposalId: proposal.proposalBlockId }))
    const clock = createPlanningClock(current.planning.settings.profile?.timeZone ?? preview.plan.timeZone, acceptedAt)
    const earliestStart = Math.min(...proposedBlocks.map(block => clock.instantRange(block.date, block.startTime, block.endTime).start))
    const verify = () => {
      current.assertUnchanged()
      const instant = now()
      if (!isTimestamp(instant)) throw new Error(t('timetable.planning.invalidAcceptTime'))
      if (previewHasExpired(preview, instant)) throw new PlanAcceptanceConflictError(t('timetable.planning.expiredAccept'))
      const input = { weekOf: preview.plan.weekStart, planningInstant: instant, modules: current.modules,
        existingBlocks: current.blocks, sessions: current.sessions ?? [], settings: current.planning.settings, rules: preview.input.rules,
        weeklyGoalAdditions: carryoverAdditions(current.activity?.carryoverReceipts, preview.plan.weekStart) }
      const issues = validatePlan(input, proposedBlocks)
      if (issues.length) throw new Error(t('timetable.planning.cannotAccept', { issues: [...new Set(issues.map(issue => issue.message))].join(' ') }))
      current.assertUnchanged()
      const finalInstant = now()
      if (!isTimestamp(finalInstant) || Date.parse(finalInstant) > earliestStart) throw new PlanAcceptanceConflictError(t('timetable.planning.startedAccept'))
    }
    verify()
    const goalSnapshot = current.activity ? buildGoalSnapshot({ weekOf: preview.plan.weekStart, planningInstant: acceptedAt, modules: current.modules,
      existingBlocks: current.blocks, sessions: current.sessions ?? [], settings: current.planning.settings }, current.activity,
      { id: crypto.randomUUID(), now: acceptedAt, sourcePlanningRevision: current.planning.revision, kind: 'plan-acceptance', referenceId: preview.planId }) : undefined
    return await repository.acceptPlan({ planId: preview.planId, requestFingerprint, acceptedAt, expectedBlocks: current.blocks,
      expectedSourceVersion: preview.sourceVersion, expectedPlanningRevision: preview.planningRevision, proposals, goalSnapshot }, verify)
  } catch (cause) {
    // Another store/tab may have accepted this exact request while asynchronous reads were running.
    // Return its receipt, never append a second copy. Preserve the original error if storage cannot be read.
    try {
      const accepted = await repository.getPlanAcceptance(preview.planId)
      if (accepted?.requestFingerprint === requestFingerprint) return { blocks: await repository.list(), receipt: accepted, alreadyAccepted: true }
    } catch { /* The first error remains the actionable failure. */ }
    throw cause
  } finally {
    clearAcceptanceGuards()
  }
}
