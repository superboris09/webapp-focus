import { learningJson, LearningSyncError } from '../../learning-sync/http'
import { memoryStorage } from '../../learning-sync/memoryStorage'
import { takeAcceptanceGuards } from '../../learning-sync/source'
import { LEARNING_ACTIVITY_STORAGE_KEY, LocalStorageLearningActivityRepository } from '../learning-activity/LocalStorageLearningActivityRepository'
import { ActivityRevisionConflictError, LearningBlockStorageError } from '../learning-activity/errors'
import type { LearningActivityRepository } from '../learning-activity/repository'
import type { LearningActivityDocument, SessionWriteResult, WeeklyGoalSnapshot } from '../learning-activity/types'
import type { LearningActivityStore } from '../learning-activity/store'
import { LearningActivityStore as ActivityStore } from '../learning-activity/store'
import { readActivityDocument } from '../learning-activity/migration'
import type { SessionCommand, SessionValidationContext } from '../sessions/types'
import type { CarryoverBatch, CarryoverReceipt } from '../review/types'
import type { RescheduleBatch, RescheduleResult } from '../planning/adaptive/types'
import {
  LocalStorageLearningBlockRepository,
  type LearningBlockRepository,
} from './repository'
import type { LearningBlock, LearningBlockInput } from './types'
import type { PlanAcceptanceBatch, PlanAcceptanceReceipt, PlanAcceptanceResult } from './acceptance.types'
import { t } from '../../i18n/translate'

async function fetchActivity(): Promise<LearningActivityDocument> {
  const body = await learningJson<unknown>('/api/learning-activity')
  if (body && typeof body === 'object' && 'revision' in body && (body as { revision: unknown }).revision === 0) {
    return readActivityDocument(null)
  }
  return readActivityDocument(JSON.stringify(body))
}

async function putActivity(document: LearningActivityDocument, expectedRevision: number): Promise<void> {
  const guards = takeAcceptanceGuards()
  try {
    await learningJson('/api/learning-activity', {
      method: 'PUT',
      body: {
        expectedRevision,
        document,
        ...(guards
          ? { expectedModuleRevision: guards.moduleRevision, expectedPlanningRevision: guards.planningRevision }
          : {}),
      },
    })
  } catch (cause) {
    if (cause instanceof LearningSyncError && cause.status === 409) throw new ActivityRevisionConflictError()
    throw new LearningBlockStorageError(t('timetable.storage.saveActivities'), cause)
  }
}

/** Runs the existing local write rules against the account document, then saves that document. */
export class AccountLearningActivityRepository implements LearningActivityRepository {
  private loaded: LearningActivityDocument | null = null
  private store: LearningActivityStore | undefined

  getStore(): LearningActivityStore {
    return (this.store ??= new ActivityStore(this))
  }

  getLoadedDocument(): LearningActivityDocument | null {
    return this.loaded && structuredClone(this.loaded)
  }

  async load(): Promise<LearningActivityDocument> {
    try {
      this.loaded = await fetchActivity()
      return structuredClone(this.loaded)
    } catch (cause) {
      throw new LearningBlockStorageError(t('timetable.storage.readActivities'), cause)
    }
  }

  private async withLocal<T>(run: (local: LocalStorageLearningActivityRepository) => Promise<T>): Promise<T> {
    const current = await this.load()
    const raw = current.revision === 0 ? null : JSON.stringify(current)
    const storage = memoryStorage(LEARNING_ACTIVITY_STORAGE_KEY, raw)
    const local = new LocalStorageLearningActivityRepository({ storage })
    const result = await run(local)
    const nextRaw = storage.snapshot()
    const next = readActivityDocument(nextRaw)
    if (next.revision !== current.revision) await putActivity(next, current.revision)
    this.loaded = next
    return result
  }

  recordSession(command: SessionCommand, expectedRevision: number, context: SessionValidationContext): Promise<SessionWriteResult> {
    return this.withLocal((local) => local.recordSession(command, expectedRevision, context))
  }

  archiveBlock(id: string, expectedRevision: number): Promise<LearningActivityDocument> {
    return this.withLocal((local) => local.archiveBlock(id, expectedRevision))
  }

  applyReschedule(batch: RescheduleBatch, beforeCommit: () => void): Promise<RescheduleResult> {
    return this.withLocal((local) => local.applyReschedule(batch, beforeCommit))
  }

  setBlockProtection(id: string, locked: boolean, expectedRevision: number): Promise<LearningActivityDocument> {
    return this.withLocal((local) => local.setBlockProtection(id, locked, expectedRevision))
  }

  saveWeeklyGoalSnapshot(snapshot: WeeklyGoalSnapshot, expectedRevision: number, beforeCommit: () => void): Promise<WeeklyGoalSnapshot> {
    return this.withLocal((local) => local.saveWeeklyGoalSnapshot(snapshot, expectedRevision, beforeCommit))
  }

  confirmCarryover(batch: CarryoverBatch, beforeCommit: () => void): Promise<{ receipt: CarryoverReceipt; alreadyApplied: boolean }> {
    return this.withLocal((local) => local.confirmCarryover(batch, beforeCommit))
  }
}

export class AccountLearningBlockRepository implements LearningBlockRepository {
  readonly activityRepository: AccountLearningActivityRepository
  readonly activityStore: LearningActivityStore

  constructor(activityRepository = new AccountLearningActivityRepository()) {
    this.activityRepository = activityRepository
    this.activityStore = activityRepository.getStore()
  }

  private async withLocal<T>(run: (local: LocalStorageLearningBlockRepository) => Promise<T>): Promise<T> {
    const current = await this.activityRepository.load()
    const raw = current.revision === 0 ? null : JSON.stringify(current)
    const storage = memoryStorage(LEARNING_ACTIVITY_STORAGE_KEY, raw)
    const activity = new LocalStorageLearningActivityRepository({ storage })
    const local = new LocalStorageLearningBlockRepository({ storage, activityRepository: activity })
    const result = await run(local)
    const next = readActivityDocument(storage.snapshot())
    if (next.revision !== current.revision) await putActivity(next, current.revision)
    await this.activityRepository.load()
    return result
  }

  list(): Promise<LearningBlock[]> {
    return this.withLocal((local) => local.list())
  }

  create(input: LearningBlockInput): Promise<LearningBlock> {
    return this.withLocal((local) => local.create(input))
  }

  update(id: string, input: LearningBlockInput): Promise<LearningBlock> {
    return this.withLocal((local) => local.update(id, input))
  }

  remove(id: string): Promise<void> {
    return this.withLocal((local) => local.remove(id))
  }

  getPlanAcceptance(planId: string): Promise<PlanAcceptanceReceipt | null> {
    return this.withLocal((local) => local.getPlanAcceptance(planId))
  }

  acceptPlan(batch: PlanAcceptanceBatch, beforeCommit: () => void): Promise<PlanAcceptanceResult> {
    return this.withLocal((local) => local.acceptPlan(batch, beforeCommit))
  }
}
