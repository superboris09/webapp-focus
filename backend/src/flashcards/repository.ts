import { requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase } from '../storage/sql.js'

export type FlashcardWorkspaceMeta = {
  revision: number
  byteSize: number
  updatedAt: string
}

export interface FlashcardWorkspaceRepository {
  load(studentId: string): FlashcardWorkspaceMeta | null
  save(studentId: string, expectedRevision: number, nextRevision: number, byteSize: number, updatedAt: string): boolean
}

export class SqliteFlashcardWorkspaceRepository implements FlashcardWorkspaceRepository {
  constructor(private readonly db: SqlDatabase) {}

  load(studentId: string): FlashcardWorkspaceMeta | null {
    const row = this.db.get(
      'SELECT revision, byte_size, updated_at FROM flashcard_workspaces WHERE student_id = ?',
      [studentId],
    )
    if (!row) return null
    return {
      revision: requiredInteger(row, 'revision'),
      byteSize: requiredInteger(row, 'byte_size'),
      updatedAt: requiredText(row, 'updated_at'),
    }
  }

  save(
    studentId: string,
    expectedRevision: number,
    nextRevision: number,
    byteSize: number,
    updatedAt: string,
  ): boolean {
    return this.db.transaction(() => {
      const current = this.load(studentId)
      if ((current?.revision ?? 0) !== expectedRevision) return false
      if (!current) {
        this.db.run(
          `INSERT INTO flashcard_workspaces (student_id, revision, byte_size, updated_at) VALUES (?, ?, ?, ?)`,
          [studentId, nextRevision, byteSize, updatedAt],
        )
        return true
      }
      return (
        this.db.run(
          `UPDATE flashcard_workspaces
           SET revision = ?, byte_size = ?, updated_at = ?
           WHERE student_id = ? AND revision = ?`,
          [nextRevision, byteSize, updatedAt, studentId, expectedRevision],
        ).changes > 0
      )
    })
  }
}
