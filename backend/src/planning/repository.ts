import type { FocusSessionMode, FocusSessionStatus } from './focus-session'

export type FocusSessionRow = {
  id: string
  mode: FocusSessionMode
  durationSeconds: number
  startedAt: string
  status: FocusSessionStatus
  stoppedAt: string | null
  elapsedSeconds: number | null
  studentId: string | null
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
  markStopped(id: string, stoppedAt: string, elapsedSeconds: number): number
  findById(id: string): FocusSessionRow | null
  listByStudentSince(studentId: string, startedAtInclusive: string): FocusSessionRow[]
  /** Every row for this student. Anonymous rows are not included. */
  listByStudent(studentId: string): FocusSessionRow[]
  count(): number
}
