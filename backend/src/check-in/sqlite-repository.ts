import { optionalText, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import { isEnergy, isMood } from './domain.js'
import type { CheckInRepository, CheckInRow } from './repository.js'

const COLUMNS = 'id, student_id, energy, mood, note, created_at, updated_at, module_id, task_id'

export class SqliteCheckInRepository implements CheckInRepository {
  constructor(private readonly db: SqlDatabase) {}

  insert(row: CheckInRow): void {
    this.db.run(
      `INSERT INTO check_ins (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.studentId,
        row.energy,
        row.mood,
        row.note,
        row.createdAt,
        row.updatedAt,
        row.moduleId ?? null,
        row.taskId ?? null,
      ],
    )
  }

  update(row: CheckInRow, previousUpdatedAt: string): boolean {
    // previousUpdatedAt is the version we read. Both sides are normalised
    // ISO-8601 UTC, so = is that exact version and not a newer edit.
    return (
      this.db.run(
        `UPDATE check_ins
         SET energy = ?, mood = ?, note = ?, updated_at = ?, module_id = ?, task_id = ?
         WHERE id = ? AND student_id = ? AND (updated_at IS NULL OR updated_at = ?)`,
        [
          row.energy,
          row.mood,
          row.note,
          row.updatedAt,
          row.moduleId ?? null,
          row.taskId ?? null,
          row.id,
          row.studentId,
          previousUpdatedAt,
        ],
      ).changes > 0
    )
  }

  find(studentId: string, id: string): CheckInRow | null {
    const row = this.db.get(
      `SELECT ${COLUMNS} FROM check_ins WHERE id = ? AND student_id = ?`,
      [id, studentId],
    )
    return row ? mapRow(row) : null
  }

  findAny(id: string): CheckInRow | null {
    const row = this.db.get(`SELECT ${COLUMNS} FROM check_ins WHERE id = ?`, [id])
    return row ? mapRow(row) : null
  }

  list(studentId: string): CheckInRow[] {
    return this.db
      .all(
        `SELECT ${COLUMNS}
         FROM check_ins
         WHERE student_id = ?
         ORDER BY created_at DESC, id DESC`,
        [studentId],
      )
      .map((row) => mapRow(row))
  }
}

function mapRow(row: SqlRow): CheckInRow {
  const energy = requiredText(row, 'energy')
  const mood = optionalText(row, 'mood')
  if (!isEnergy(energy)) throw new Error(`unexpected check-in energy: ${energy}`)
  if (mood !== null && !isMood(mood)) throw new Error(`unexpected check-in mood: ${mood}`)
  return {
    id: requiredText(row, 'id'),
    studentId: requiredText(row, 'student_id'),
    energy,
    mood,
    note: optionalText(row, 'note'),
    createdAt: requiredText(row, 'created_at'),
    updatedAt: optionalText(row, 'updated_at') ?? requiredText(row, 'created_at'),
    moduleId: optionalText(row, 'module_id'),
    taskId: optionalText(row, 'task_id'),
  }
}
