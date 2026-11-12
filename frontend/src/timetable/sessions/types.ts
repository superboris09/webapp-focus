import type { LearningBlockInput } from '../learning-blocks/types'

export type SessionOutcome = 'completed' | 'partial' | 'skipped' | 'changed'
export type SessionFeedback = {
  understanding: 1 | 2 | 3 | 4 | 5 | null
  moduleProgressPercent: number | null
  note: string
}
export type StudyAllocation = {
  id: string
  moduleId: string
  date: string
  timeZone: string
  minutes: number
  startedAt: string | null
  endedAt: string | null
  taskId: string | null
  materialId: string | null
  feedback: SessionFeedback | null
}
export type PlannedSessionSnapshot = LearningBlockInput & { blockId: string; timeZone: string }
type SessionBase = {
  id: string
  revision: number
  commandId: string
  createdAt: string
  updatedAt: string
  allocations: StudyAllocation[]
  feedback: SessionFeedback | null
}
export type StudySession = SessionBase & (
  | { kind: 'planned'; planned: PlannedSessionSnapshot; outcome: SessionOutcome }
  | { kind: 'spontaneous'; planned: null; outcome: null }
)
export type SessionStatus = SessionOutcome | 'planned' | 'in-progress' | 'feedback-open'
export type SessionValidationContext = {
  planningInstant: string
  /** Optional caller-supplied catalog; omitted means syntax-only reference validation. */
  moduleIds?: readonly string[]
}
export type SessionCommand = { commandId: string; expectedRevision: number; session: StudySession }
export type SessionState = {
  sessions: StudySession[]
  receipts: { commandId: string; fingerprint: string; sessionId: string; revision: number }[]
}
