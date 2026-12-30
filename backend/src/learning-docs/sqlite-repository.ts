import { optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase } from '../storage/sql.js'
import type { LearningDocumentRepository, StoredDocument } from './repository.js'

export class SqliteLearningDocumentRepository implements LearningDocumentRepository {
  constructor(
    private readonly db: SqlDatabase,
    private readonly table: 'planning_settings' | 'learning_activity' | 'study_organizer',
  ) {}

  load(studentId: string): StoredDocument | null {
    const row = this.db.get(
      `SELECT revision, updated_at, document FROM ${this.table} WHERE student_id = ?`,
      [studentId],
    )
    if (!row) return null
    return {
      revision: requiredInteger(row, 'revision'),
      updatedAt: optionalText(row, 'updated_at'),
      document: requiredText(row, 'document'),
    }
  }

  save(
    studentId: string,
    expectedRevision: number,
    nextRevision: number,
    updatedAt: string | null,
    document: string,
  ): boolean {
    return this.db.transaction(() => {
      const current = this.load(studentId)
      const revision = current?.revision ?? 0
      if (revision !== expectedRevision) return false
      if (!current) {
        this.db.run(
          `INSERT INTO ${this.table} (student_id, revision, updated_at, document) VALUES (?, ?, ?, ?)`,
          [studentId, nextRevision, updatedAt, document],
        )
        return true
      }
      return (
        this.db.run(
          `UPDATE ${this.table}
           SET revision = ?, updated_at = ?, document = ?
           WHERE student_id = ? AND revision = ?`,
          [nextRevision, updatedAt, document, studentId, expectedRevision],
        ).changes > 0
      )
    })
  }
}
