import { optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import { isBucket, isLiveBucket } from './domain.js'
import type { BrainDumpRepository, BrainDumpRow } from './repository.js'

const COLUMNS = `
  id, student_id, body, bucket, done, note_document_id, discarded_from, created_at, updated_at
`

export class SqliteBrainDumpRepository implements BrainDumpRepository {
  constructor(private readonly db: SqlDatabase) {}

  insert(row: BrainDumpRow): void {
    this.db.run(
      `INSERT INTO brain_dump_items (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      parameters(row),
    )
  }

  update(row: BrainDumpRow): boolean {
    return (
      this.db.run(
        `UPDATE brain_dump_items
         SET body = ?, bucket = ?, done = ?, note_document_id = ?, discarded_from = ?, updated_at = ?
         WHERE id = ? AND student_id = ?`,
        [
          row.body,
          row.bucket,
          row.done ? 1 : 0,
          row.noteDocumentId,
          row.discardedFrom,
          row.updatedAt,
          row.id,
          row.studentId,
        ],
      ).changes > 0
    )
  }

  delete(studentId: string, id: string): boolean {
    return (
      this.db.run('DELETE FROM brain_dump_items WHERE id = ? AND student_id = ?', [id, studentId]).changes > 0
    )
  }

  find(studentId: string, id: string): BrainDumpRow | null {
    const row = this.db.get(
      `SELECT ${COLUMNS} FROM brain_dump_items WHERE id = ? AND student_id = ?`,
      [id, studentId],
    )
    return row ? mapRow(row) : null
  }

  findAny(id: string): BrainDumpRow | null {
    const row = this.db.get(`SELECT ${COLUMNS} FROM brain_dump_items WHERE id = ?`, [id])
    return row ? mapRow(row) : null
  }

  list(studentId: string): BrainDumpRow[] {
    return this.db
      .all(
        `SELECT ${COLUMNS}
         FROM brain_dump_items
         WHERE student_id = ?
         ORDER BY created_at DESC, id DESC`,
        [studentId],
      )
      .map((row) => mapRow(row))
  }
}

function parameters(row: BrainDumpRow): Array<string | number | null> {
  return [
    row.id,
    row.studentId,
    row.body,
    row.bucket,
    row.done ? 1 : 0,
    row.noteDocumentId,
    row.discardedFrom,
    row.createdAt,
    row.updatedAt,
  ]
}

function mapRow(row: SqlRow): BrainDumpRow {
  const bucket = requiredText(row, 'bucket')
  const discardedFrom = optionalText(row, 'discarded_from')
  if (!isBucket(bucket)) throw new Error(`unexpected brain dump bucket: ${bucket}`)
  if (discardedFrom !== null && !isLiveBucket(discardedFrom)) {
    throw new Error(`unexpected brain dump discarded_from: ${discardedFrom}`)
  }
  return {
    id: requiredText(row, 'id'),
    studentId: requiredText(row, 'student_id'),
    body: requiredText(row, 'body'),
    bucket,
    done: requiredInteger(row, 'done') === 1,
    noteDocumentId: optionalText(row, 'note_document_id'),
    discardedFrom,
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
  }
}
