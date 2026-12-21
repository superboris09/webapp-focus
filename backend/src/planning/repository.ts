import type { FocusSessionMode, FocusSessionStatus } from './focus-session.js'

export type FocusSessionRow = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  startedAt: string
  status: FocusSessionStatus
  stoppedAt: string | null
  elapsedSeconds: number | null
  studentId: string | null
  /** SHA-256 of the client capability, or null when the row has none. */
  capabilityHash: string | null
  /** `leave` is a tab close. `user` is the Stop button. `abandoned` is a row left running past the timer maximum. Null on older rows. */
  stopReason: 'leave' | 'user' | 'abandoned' | null
  /** Increases each time a reload continues this session. */
  resumeGeneration: number
  /** Which page loads have continued or closed this session. Null until one does. */
  pageTrack: string | null
  /** Optional timetable module. Null when the session is general. */
  moduleId?: string | null
  /** Optional timetable task. Null when the session is not tied to a task. */
  taskId?: string | null
}

export type FocusCancellationRow = {
  sessionId: string
  capabilityHash: string
  expiresAt: string
  createdAt: string
}

export interface FocusSessionRepository {
  transaction<T>(fn: () => T): T
  insert(row: FocusSessionRow): void
  /** Replace a row with the same id. Used by the one-time JSON import. */
  upsert(row: FocusSessionRow): void
  /**
   * Record the first stop. Does not change `student_id`, so a legacy row whose
   * account was never stored can still be stopped after foreign keys are on.
   * Returns the number of rows updated.
   */
  markStopped(
    id: string,
    stoppedAt: string,
    elapsedSeconds: number,
    durationSeconds?: number,
    reason?: 'leave' | 'user' | 'abandoned',
  ): number
  /**
   * Continue a reload. Bumps `resume_generation` and may restore `duration_seconds`.
   * A stopped row is reopened only when its reason is `leave`.
   * Returns the number of rows updated.
   */
  markContinued(id: string, durationSeconds: number): number
  setPageTrack(id: string, pageTrack: string): void
  findById(id: string): FocusSessionRow | null
  listByStudentSince(studentId: string, startedAtInclusive: string): FocusSessionRow[]
  /** Every row for this student. Anonymous rows are not included. */
  listByStudent(studentId: string): FocusSessionRow[]
  count(): number
  /** Drop cancellations whose expiry is at or before `nowIso`. */
  purgeCancellations(nowIso: string): void
  findCancellation(sessionId: string, capabilityHash: string, nowIso: string): { expiresAt: string } | null
  /** Move the expiry of a stored cancellation. Returns false when it is absent. */
  touchCancellation(sessionId: string, capabilityHash: string, expiresAt: string): boolean
  insertCancellation(row: FocusCancellationRow): void
  /** Live cancellations inserted at or after `sinceIso`. A refresh does not count. */
  countRecentCancellationInserts(sinceIso: string): number
  /** Distinct session ids that still have a live cancellation. */
  countCancellationIds(nowIso: string): number
  hasLiveCancellation(sessionId: string, nowIso: string): boolean
}
