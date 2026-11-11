import { optionalInteger, optionalText, requiredInteger, requiredText } from '../storage/rows'
import type { SqlDatabase, SqlRow } from '../storage/sql'
import type { FocusSessionRepository, FocusSessionRow } from './repository'

const COLUMNS = `
  id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id
`

export class SqliteFocusSessionRepository implements FocusSessionRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  insert(row: FocusSessionRow): void {
    this.db.run(
      `INSERT INTO focus_sessions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      parameters(row),
    )
  }

  upsert(row: FocusSessionRow): void {
    this.db.run(
      `INSERT INTO focus_sessions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         mode = excluded.mode,
         duration_seconds = excluded.duration_seconds,
         started_at = excluded.started_at,
         status = excluded.status,
         stopped_at = excluded.stopped_at,
         elapsed_seconds = excluded.elapsed_seconds,
         student_id = excluded.student_id`,
      parameters(row),
    )
  }

  markStopped(id: string, stoppedAt: string, elapsedSeconds: number): number {
    return this.db.run(
      `UPDATE focus_sessions
       SET status = 'stopped', stopped_at = ?, elapsed_seconds = ?
       WHERE id = ? AND status = 'running'`,
      [stoppedAt, elapsedSeconds, id],
    ).changes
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
  }
}
