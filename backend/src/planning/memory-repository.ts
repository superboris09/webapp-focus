import { UniqueConstraintError } from '../storage/errors.js'
import type { FocusCancellationRow, FocusSessionRepository, FocusSessionRow } from './repository.js'

function cancellationKey(sessionId: string, capabilityHash: string): string {
  return `${sessionId}\0${capabilityHash}`
}

export class MemoryFocusSessionRepository implements FocusSessionRepository {
  private readonly rows = new Map<string, FocusSessionRow>()
  private readonly cancellations = new Map<string, FocusCancellationRow>()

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

  markStopped(
    id: string,
    stoppedAt: string,
    elapsedSeconds: number,
    durationSeconds?: number,
    reason: 'leave' | 'user' | 'abandoned' = 'user',
  ): number {
    const row = this.rows.get(id)
    if (!row || row.status !== 'running') return 0
    row.status = 'stopped'
    row.stoppedAt = stoppedAt
    row.elapsedSeconds = elapsedSeconds
    if (durationSeconds !== undefined) row.durationSeconds = durationSeconds
    row.stopReason = reason
    return 1
  }

  markContinued(id: string, durationSeconds: number): number {
    const row = this.rows.get(id)
    if (!row) return 0
    if (row.status === 'running') {
      row.durationSeconds = durationSeconds
      row.resumeGeneration += 1
      return 1
    }
    if (row.status !== 'stopped' || row.stopReason !== 'leave') return 0
    row.status = 'running'
    row.stoppedAt = null
    row.elapsedSeconds = null
    row.stopReason = null
    row.durationSeconds = durationSeconds
    row.resumeGeneration += 1
    return 1
  }

  setPageTrack(id: string, pageTrack: string): void {
    const row = this.rows.get(id)
    if (row) row.pageTrack = pageTrack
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

  purgeCancellations(nowIso: string): void {
    for (const [key, row] of this.cancellations) {
      if (row.expiresAt <= nowIso) this.cancellations.delete(key)
    }
  }

  findCancellation(sessionId: string, capabilityHash: string, nowIso: string): { expiresAt: string } | null {
    const row = this.cancellations.get(cancellationKey(sessionId, capabilityHash))
    if (!row || row.expiresAt <= nowIso) return null
    return { expiresAt: row.expiresAt }
  }

  touchCancellation(sessionId: string, capabilityHash: string, expiresAt: string): boolean {
    const row = this.cancellations.get(cancellationKey(sessionId, capabilityHash))
    if (!row) return false
    row.expiresAt = expiresAt
    return true
  }

  insertCancellation(row: FocusCancellationRow): void {
    const key = cancellationKey(row.sessionId, row.capabilityHash)
    if (this.cancellations.has(key)) throw new UniqueConstraintError('focus_cancellations.session_id, focus_cancellations.capability_hash')
    this.cancellations.set(key, { ...row })
  }

  countRecentCancellationInserts(sinceIso: string): number {
    let total = 0
    for (const row of this.cancellations.values()) {
      if (row.createdAt >= sinceIso) total += 1
    }
    return total
  }

  countCancellationIds(nowIso: string): number {
    const ids = new Set<string>()
    for (const row of this.cancellations.values()) {
      if (row.expiresAt > nowIso) ids.add(row.sessionId)
    }
    return ids.size
  }

  hasLiveCancellation(sessionId: string, nowIso: string): boolean {
    for (const row of this.cancellations.values()) {
      if (row.sessionId === sessionId && row.expiresAt > nowIso) return true
    }
    return false
  }
}
