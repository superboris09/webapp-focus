import { requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type { StudyTimeRepository, ViewerSlice } from './study-time.js'

/**
 * Viewer slices in `note_study_slices`. SQL stays in this adapter.
 * A slice is visible only to the student id on the row.
 */
export class SqliteStudyTimeRepository implements StudyTimeRepository {
  constructor(private readonly db: SqlDatabase) {}

  async get(studentId: string, sliceId: string): Promise<ViewerSlice | null> {
    const row = this.db.get(
      `SELECT student_id, slice_id, document_id, seconds, created_at, updated_at
       FROM note_study_slices
       WHERE student_id = ? AND slice_id = ?`,
      [studentId, sliceId],
    )
    return row ? mapSlice(row) : null
  }

  async save(slice: ViewerSlice): Promise<void> {
    this.db.run(
      `INSERT INTO note_study_slices (
         student_id, slice_id, document_id, seconds, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (student_id, slice_id) DO UPDATE SET
         seconds = excluded.seconds,
         updated_at = excluded.updated_at`,
      [slice.studentId, slice.sliceId, slice.documentId, slice.seconds, slice.createdAt, slice.updatedAt],
    )
  }

  async list(studentId: string): Promise<ViewerSlice[]> {
    return this.db
      .all(
        `SELECT student_id, slice_id, document_id, seconds, created_at, updated_at
         FROM note_study_slices
         WHERE student_id = ?
         ORDER BY created_at, slice_id`,
        [studentId],
      )
      .map((row) => mapSlice(row))
  }
}

function mapSlice(row: SqlRow): ViewerSlice {
  return {
    studentId: requiredText(row, 'student_id'),
    documentId: requiredText(row, 'document_id'),
    sliceId: requiredText(row, 'slice_id'),
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
    seconds: requiredInteger(row, 'seconds'),
  }
}
