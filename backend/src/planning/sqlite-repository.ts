import { optionalInteger, optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type { FocusCancellationRow, FocusSessionRepository, FocusSessionRow } from './repository.js'

const COLUMNS = `
  id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id, capability_hash,
  stop_reason, resume_generation, page_track, module_id, task_id
`

export class SqliteFocusSessionRepository implements FocusSessionRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(row: FocusSessionRow): void {
    this.db.run(
      `INSERT INTO focus_sessions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      parameters(row),
    )
  }

  upsert(row: FocusSessionRow): void {
    this.db.run(
      `INSERT INTO focus_sessions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         mode = excluded.mode,
         duration_seconds = excluded.duration_seconds,
         started_at = excluded.started_at,
         status = excluded.status,
         stopped_at = excluded.stopped_at,
         elapsed_seconds = excluded.elapsed_seconds,
         student_id = excluded.student_id,
         capability_hash = excluded.capability_hash,
         stop_reason = excluded.stop_reason,
         resume_generation = excluded.resume_generation,
         page_track = excluded.page_track,
         module_id = excluded.module_id,
         task_id = excluded.task_id`,
      parameters(row),
    )
  }

  markStopped(
    id: string,
    stoppedAt: string,
    elapsedSeconds: number,
    durationSeconds?: number,
    reason: 'leave' | 'user' | 'abandoned' = 'user',
  ): number {
    return this.db.run(
      `UPDATE focus_sessions
       SET status = 'stopped', stopped_at = ?, elapsed_seconds = ?,
           duration_seconds = COALESCE(?, duration_seconds), stop_reason = ?
       WHERE id = ? AND status = 'running'`,
      [stoppedAt, elapsedSeconds, durationSeconds ?? null, reason, id],
    ).changes
  }

  markContinued(id: string, durationSeconds: number): number {
    const running = this.db.run(
      `UPDATE focus_sessions
       SET duration_seconds = ?, resume_generation = resume_generation + 1
       WHERE id = ? AND status = 'running'`,
      [durationSeconds, id],
    ).changes
    if (running > 0) return running
    return this.db.run(
      `UPDATE focus_sessions
       SET status = 'running', stopped_at = NULL, elapsed_seconds = NULL, stop_reason = NULL,
           duration_seconds = ?, resume_generation = resume_generation + 1
       WHERE id = ? AND status = 'stopped' AND stop_reason = 'leave'`,
      [durationSeconds, id],
    ).changes
  }

  setPageTrack(id: string, pageTrack: string): void {
    this.db.run(`UPDATE focus_sessions SET page_track = ? WHERE id = ?`, [pageTrack, id])
  }

  findById(id: string): FocusSessionRow | null {
    const row = this.db.get(`SELECT ${COLUMNS} FROM focus_sessions WHERE id = ?`, [id])
    return row ? mapRow(row) : null
  }

  listByStudentSince(studentId: string, startedAtInclusive: string): FocusSessionRow[] {
    return this.db
      .all(
        `SELECT ${COLUMNS}
         FROM focus_sessions
         WHERE student_id = ? AND started_at >= ?`,
        [studentId, startedAtInclusive],
      )
      .map((row) => mapRow(row))
  }

  listByStudent(studentId: string): FocusSessionRow[] {
    return this.db
      .all(
        `SELECT ${COLUMNS}
         FROM focus_sessions
         WHERE student_id = ?`,
        [studentId],
      )
      .map((row) => mapRow(row))
  }

  count(): number {
    const row = this.db.get('SELECT COUNT(*) AS total FROM focus_sessions')
    if (!row) return 0
    return requiredInteger(row, 'total')
  }

  purgeCancellations(nowIso: string): void {
    this.db.run('DELETE FROM focus_cancellations WHERE expires_at <= ?', [nowIso])
  }

  findCancellation(sessionId: string, capabilityHash: string, nowIso: string): { expiresAt: string } | null {
    const row = this.db.get(
      `SELECT expires_at FROM focus_cancellations
       WHERE session_id = ? AND capability_hash = ? AND expires_at > ?`,
      [sessionId, capabilityHash, nowIso],
    )
    if (!row) return null
    return { expiresAt: requiredText(row, 'expires_at') }
  }

  touchCancellation(sessionId: string, capabilityHash: string, expiresAt: string): boolean {
    return (
      this.db.run(
        `UPDATE focus_cancellations SET expires_at = ? WHERE session_id = ? AND capability_hash = ?`,
        [expiresAt, sessionId, capabilityHash],
      ).changes > 0
    )
  }

  insertCancellation(row: FocusCancellationRow): void {
    this.db.run(
      `INSERT INTO focus_cancellations (session_id, capability_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
      [row.sessionId, row.capabilityHash, row.expiresAt, row.createdAt],
    )
  }

  countRecentCancellationInserts(sinceIso: string): number {
    const row = this.db.get(
      'SELECT COUNT(*) AS total FROM focus_cancellations WHERE created_at >= ?',
      [sinceIso],
    )
    if (!row) return 0
    return requiredInteger(row, 'total')
  }

  countCancellationIds(nowIso: string): number {
    const row = this.db.get(
      `SELECT COUNT(DISTINCT session_id) AS total FROM focus_cancellations WHERE expires_at > ?`,
      [nowIso],
    )
    if (!row) return 0
    return requiredInteger(row, 'total')
  }

  hasLiveCancellation(sessionId: string, nowIso: string): boolean {
    const row = this.db.get(
      `SELECT 1 AS present FROM focus_cancellations WHERE session_id = ? AND expires_at > ? LIMIT 1`,
      [sessionId, nowIso],
    )
    return row !== undefined
  }
}

function readStopReason(row: SqlRow): 'leave' | 'user' | 'abandoned' | null {
  const value = optionalText(row, 'stop_reason')
  if (value === 'leave' || value === 'user' || value === 'abandoned') return value
  return null
}

function parameters(row: FocusSessionRow): Array<string | number | null> {
  return [
    row.id,
    row.mode,
    row.durationSeconds,
    row.startedAt,
    row.status,
    row.stoppedAt,
    row.elapsedSeconds,
    row.studentId,
    row.capabilityHash,
    row.stopReason,
    row.resumeGeneration,
    row.pageTrack,
    row.moduleId ?? null,
    row.taskId ?? null,
  ]
}

function mapRow(row: SqlRow): FocusSessionRow {
  const mode = requiredText(row, 'mode')
  const status = requiredText(row, 'status')
  if (mode !== 'work' && mode !== 'pause') throw new Error('focus session mode is invalid')
  if (status !== 'running' && status !== 'stopped') throw new Error('focus session status is invalid')
  return {
    id: requiredText(row, 'id'),
    mode,
    durationSeconds: requiredInteger(row, 'duration_seconds'),
    startedAt: requiredText(row, 'started_at'),
    status,
    stoppedAt: optionalText(row, 'stopped_at'),
    elapsedSeconds: optionalInteger(row, 'elapsed_seconds'),
    studentId: optionalText(row, 'student_id'),
    capabilityHash: optionalText(row, 'capability_hash'),
    stopReason: readStopReason(row),
    resumeGeneration: optionalInteger(row, 'resume_generation') ?? 0,
    pageTrack: optionalText(row, 'page_track'),
    moduleId: optionalText(row, 'module_id'),
    taskId: optionalText(row, 'task_id'),
  }
}
