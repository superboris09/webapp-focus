import { requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import type { ModuleDifficulty, StudyModule } from './domain.js'
import type { StudyModuleRepository, StudyModuleSet } from './repository.js'

const COLUMNS = 'id, student_id, name, exam_date, credit_points, exam_attempt, difficulty, created_at, updated_at'

export class SqliteStudyModuleRepository implements StudyModuleRepository {
  constructor(private readonly db: SqlDatabase) {}

  load(studentId: string): StudyModuleSet {
    const set = this.db.get('SELECT revision FROM study_module_sets WHERE student_id = ?', [studentId])
    const modules = this.db
      .all(`SELECT ${COLUMNS} FROM study_modules WHERE student_id = ? ORDER BY created_at ASC, id ASC`, [studentId])
      .map(mapRow)
    return { revision: set ? requiredInteger(set, 'revision') : 0, modules }
  }

  find(studentId: string, id: string): StudyModule | null {
    const row = this.db.get(`SELECT ${COLUMNS} FROM study_modules WHERE id = ? AND student_id = ?`, [id, studentId])
    return row ? mapRow(row) : null
  }

  findAny(id: string): { studentId: string; module: StudyModule } | null {
    const row = this.db.get(`SELECT ${COLUMNS} FROM study_modules WHERE id = ?`, [id])
    if (!row) return null
    return { studentId: requiredText(row, 'student_id'), module: mapRow(row) }
  }

  insert(studentId: string, module: StudyModule, nextRevision: number, updatedAt: string): void {
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO study_modules (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          module.id,
          studentId,
          module.name,
          module.examDate,
          module.creditPoints,
          module.examAttempt,
          module.difficulty,
          module.createdAt,
          module.updatedAt,
        ],
      )
      this.writeSet(studentId, nextRevision, updatedAt)
    })
  }

  update(studentId: string, module: StudyModule, nextRevision: number, updatedAt: string): boolean {
    return this.db.transaction(() => {
      const changed = this.db.run(
        `UPDATE study_modules
         SET name = ?, exam_date = ?, credit_points = ?, exam_attempt = ?, difficulty = ?, updated_at = ?
         WHERE id = ? AND student_id = ?`,
        [
          module.name,
          module.examDate,
          module.creditPoints,
          module.examAttempt,
          module.difficulty,
          module.updatedAt,
          module.id,
          studentId,
        ],
      ).changes
      if (changed === 0) return false
      this.writeSet(studentId, nextRevision, updatedAt)
      return true
    })
  }

  remove(studentId: string, id: string, nextRevision: number, updatedAt: string): boolean {
    return this.db.transaction(() => {
      const changed = this.db.run('DELETE FROM study_modules WHERE id = ? AND student_id = ?', [id, studentId]).changes
      if (changed === 0) return false
      this.writeSet(studentId, nextRevision, updatedAt)
      return true
    })
  }

  replaceAll(
    studentId: string,
    modules: StudyModule[],
    expectedRevision: number,
    nextRevision: number,
    updatedAt: string,
  ): boolean {
    return this.db.transaction(() => {
      const current = this.load(studentId).revision
      if (current !== expectedRevision) return false
      this.db.run('DELETE FROM study_modules WHERE student_id = ?', [studentId])
      for (const module of modules) {
        this.db.run(
          `INSERT INTO study_modules (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            module.id,
            studentId,
            module.name,
            module.examDate,
            module.creditPoints,
            module.examAttempt,
            module.difficulty,
            module.createdAt,
            module.updatedAt,
          ],
        )
      }
      this.writeSet(studentId, nextRevision, updatedAt)
      return true
    })
  }

  private writeSet(studentId: string, revision: number, updatedAt: string): void {
    this.db.run(
      `INSERT INTO study_module_sets (student_id, revision, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (student_id) DO UPDATE SET revision = excluded.revision, updated_at = excluded.updated_at`,
      [studentId, revision, updatedAt],
    )
  }
}

function mapRow(row: SqlRow): StudyModule {
  const difficulty = requiredText(row, 'difficulty')
  if (difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') {
    throw new Error(`unexpected module difficulty: ${difficulty}`)
  }
  const credits = row.credit_points
  if (typeof credits !== 'number') throw new Error('expected number in credit_points')
  const exam = row.exam_date
  return {
    id: requiredText(row, 'id'),
    name: requiredText(row, 'name'),
    examDate: exam === null ? null : requiredText(row, 'exam_date'),
    creditPoints: credits,
    examAttempt: requiredInteger(row, 'exam_attempt'),
    difficulty: difficulty as ModuleDifficulty,
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
  }
}
