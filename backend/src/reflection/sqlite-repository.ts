import { isBucket } from '../brain-dump/domain.js'
import { isEnergy, isMood } from '../check-in/domain.js'
import { optionalInteger, optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type { CheckInFact, FocusFact, NoteFact } from './domain.js'
import type { ReflectionRepository, ReflectionRow } from './repository.js'

export class SqliteReflectionRepository implements ReflectionRepository {
  constructor(private readonly db: SqlDatabase) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)
  }

  find(studentId: string, weekStart: string): ReflectionRow | null {
    const row = this.db.get(
      `SELECT student_id, week_start, went_well, was_hard, try_next, focus_task_ids, created_at, updated_at
       FROM weekly_reflections
       WHERE student_id = ? AND week_start = ?`,
      [studentId, weekStart],
    )
    return row ? mapReflection(row) : null
  }

  list(studentId: string): ReflectionRow[] {
    return this.db
      .all(
        `SELECT student_id, week_start, went_well, was_hard, try_next, focus_task_ids, created_at, updated_at
         FROM weekly_reflections
         WHERE student_id = ?
         ORDER BY week_start`,
        [studentId],
      )
      .map((row) => mapReflection(row))
  }

  insert(row: ReflectionRow): void {
    this.db.run(
      `INSERT INTO weekly_reflections (
         student_id, week_start, went_well, was_hard, try_next, focus_task_ids, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.studentId,
        row.weekStart,
        row.wentWell,
        row.wasHard,
        row.tryNext,
        JSON.stringify(row.focusTaskIds),
        row.createdAt,
        row.updatedAt,
      ],
    )
  }

  update(row: ReflectionRow): boolean {
    return (
      this.db.run(
        `UPDATE weekly_reflections
         SET went_well = ?, was_hard = ?, try_next = ?, focus_task_ids = ?, updated_at = ?
         WHERE student_id = ? AND week_start = ?`,
        [
          row.wentWell,
          row.wasHard,
          row.tryNext,
          JSON.stringify(row.focusTaskIds),
          row.updatedAt,
          row.studentId,
          row.weekStart,
        ],
      ).changes > 0
    )
  }

  focusBetween(studentId: string, startIso: string, endIso: string): FocusFact[] {
    return this.db
      .all(
        `SELECT id, mode, status, started_at, elapsed_seconds
         FROM focus_sessions
         WHERE student_id = ? AND started_at >= ? AND started_at < ?`,
        [studentId, startIso, endIso],
      )
      .map((row) => mapFocus(row))
  }

  brainDump(studentId: string) {
    return this.db
      .all(
        `SELECT id, body, bucket, done, created_at, updated_at
         FROM brain_dump_items
         WHERE student_id = ?`,
        [studentId],
      )
      .map((row) => mapBrain(row))
  }

  checkInsBetween(studentId: string, startIso: string, endIso: string): CheckInFact[] {
    return this.db
      .all(
        `SELECT id, energy, mood, note, created_at
         FROM check_ins
         WHERE student_id = ? AND created_at >= ? AND created_at < ?`,
        [studentId, startIso, endIso],
      )
      .map((row) => mapCheckIn(row))
  }

  notesBetween(studentId: string, startIso: string, endIso: string): NoteFact[] {
    return this.db
      .all(
        `SELECT id, original_name, created_at
         FROM notes
         WHERE student_id = ? AND deleted_at IS NULL AND created_at >= ? AND created_at < ?`,
        [studentId, startIso, endIso],
      )
      .map((row) => ({
        id: requiredText(row, 'id'),
        name: requiredText(row, 'original_name'),
        createdAt: requiredText(row, 'created_at'),
      }))
  }
}

function mapReflection(row: SqlRow): ReflectionRow {
  return {
    studentId: requiredText(row, 'student_id'),
    weekStart: requiredText(row, 'week_start'),
    wentWell: optionalText(row, 'went_well'),
    wasHard: optionalText(row, 'was_hard'),
    tryNext: optionalText(row, 'try_next'),
    focusTaskIds: parseTaskIds(requiredText(row, 'focus_task_ids')),
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
  }
}

function mapFocus(row: SqlRow): FocusFact {
  const mode = requiredText(row, 'mode')
  const status = requiredText(row, 'status')
  if (mode !== 'work' && mode !== 'pause') throw new Error(`unexpected focus mode: ${mode}`)
  if (status !== 'running' && status !== 'stopped') throw new Error(`unexpected focus status: ${status}`)
  return {
    id: requiredText(row, 'id'),
    mode,
    status,
    startedAt: requiredText(row, 'started_at'),
    elapsedSeconds: optionalInteger(row, 'elapsed_seconds') ?? 0,
  }
}

function mapBrain(row: SqlRow) {
  const bucket = requiredText(row, 'bucket')
  if (!isBucket(bucket)) throw new Error(`unexpected brain dump bucket: ${bucket}`)
  const done = requiredInteger(row, 'done')
  if (done !== 0 && done !== 1) throw new Error(`unexpected brain dump done: ${done}`)
  return {
    id: requiredText(row, 'id'),
    text: requiredText(row, 'body'),
    bucket,
    done: done === 1,
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
  }
}

function mapCheckIn(row: SqlRow): CheckInFact {
  const energy = requiredText(row, 'energy')
  const mood = optionalText(row, 'mood')
  if (!isEnergy(energy)) throw new Error(`unexpected check-in energy: ${energy}`)
  if (mood !== null && !isMood(mood)) throw new Error(`unexpected check-in mood: ${mood}`)
  return {
    id: requiredText(row, 'id'),
    energy,
    mood,
    note: optionalText(row, 'note'),
    createdAt: requiredText(row, 'created_at'),
  }
}

function parseTaskIds(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}
