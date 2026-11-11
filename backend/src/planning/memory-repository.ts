import { UniqueConstraintError } from '../storage/errors'
import type { FocusSessionRepository, FocusSessionRow } from './repository'

export class MemoryFocusSessionRepository implements FocusSessionRepository {
  private readonly rows = new Map<string, FocusSessionRow>()

  transaction<T>(fn: () => T): T {
    return fn()
  }

  insert(row: FocusSessionRow): void {
    if (this.rows.has(row.id)) throw new UniqueConstraintError('focus_sessions.id')
    this.rows.set(row.id, { ...row })
  }

  upsert(row: FocusSessionRow): void {
    this.rows.set(row.id, { ...row })
  }

  markStopped(id: string, stoppedAt: string, elapsedSeconds: number): number {
    const row = this.rows.get(id)
    if (!row || row.status !== 'running') return 0
    row.status = 'stopped'
    row.stoppedAt = stoppedAt
    row.elapsedSeconds = elapsedSeconds
    return 1
  }

  findById(id: string): FocusSessionRow | null {
    const row = this.rows.get(id)
    return row ? { ...row } : null
  }

  listByStudentSince(studentId: string, startedAtInclusive: string): FocusSessionRow[] {
    const matches: FocusSessionRow[] = []
    for (const row of this.rows.values()) {
      if (row.studentId === studentId && row.startedAt >= startedAtInclusive) matches.push({ ...row })
    }
    return matches
  }

  listByStudent(studentId: string): FocusSessionRow[] {
    const matches: FocusSessionRow[] = []
    for (const row of this.rows.values()) {
      if (row.studentId === studentId) matches.push({ ...row })
    }
    return matches
  }

  count(): number {
    return this.rows.size
  }
}
