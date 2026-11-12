import type { LearningBlock } from '../learning-blocks/types'
import type { PlanAcceptanceReceipt } from '../learning-blocks/acceptance.types'
import type { StudySession, SessionState } from '../sessions/types'

export type ArchivedLearningBlock = { block: LearningBlock; archivedAt: string; reason: 'archived' | 'deleted' }
export type SessionHistoryEntry = { documentRevision: number; session: StudySession }
export type WeeklyGoalSnapshot = {
  id: string
  weekStart: string
  timeZone: string
  revision: number
  createdAt: string
  sourcePlanningRevision: number
  targets: { moduleId: string; minutes: number | null }[]
}
export type LearningActivityDocument = {
  version: 3
  revision: number
  updatedAt: string | null
  blocks: LearningBlock[]
  archivedBlocks: ArchivedLearningBlock[]
  acceptedPlans: PlanAcceptanceReceipt[]
  sessions: StudySession[]
  sessionReceipts: SessionState['receipts']
  sessionHistory: SessionHistoryEntry[]
  weeklyGoalSnapshots: WeeklyGoalSnapshot[]
}
export function emptyActivityDocument(): LearningActivityDocument {
  return { version: 3, revision: 0, updatedAt: null, blocks: [], archivedBlocks: [], acceptedPlans: [], sessions: [], sessionReceipts: [], sessionHistory: [], weeklyGoalSnapshots: [] }
}
export type SessionWriteResult = { session: StudySession; alreadyApplied: boolean; document: LearningActivityDocument }
