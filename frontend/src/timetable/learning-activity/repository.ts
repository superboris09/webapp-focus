import type { SessionCommand, SessionValidationContext } from '../sessions/types'
import type { LearningActivityDocument, SessionWriteResult, WeeklyGoalSnapshot } from './types'
import type { CarryoverBatch, CarryoverReceipt } from '../review/types'
import type { RescheduleBatch, RescheduleResult } from '../planning/adaptive/types'

/** Backend adapters must atomically validate the revision and persist the complete change. */
export interface LearningActivityRepository {
  load(): Promise<LearningActivityDocument>
  recordSession(command: SessionCommand, expectedRevision: number, context: SessionValidationContext): Promise<SessionWriteResult>
  archiveBlock(id: string, expectedRevision: number): Promise<LearningActivityDocument>
  getLoadedDocument(): LearningActivityDocument | null
  applyReschedule(batch: RescheduleBatch, beforeCommit: () => void): Promise<RescheduleResult>
  setBlockProtection(id: string, locked: boolean, expectedRevision: number): Promise<LearningActivityDocument>
  saveWeeklyGoalSnapshot(snapshot: WeeklyGoalSnapshot, expectedRevision: number, beforeCommit: () => void): Promise<WeeklyGoalSnapshot>
  confirmCarryover(batch: CarryoverBatch, beforeCommit: () => void): Promise<{ receipt: CarryoverReceipt; alreadyApplied: boolean }>
}
