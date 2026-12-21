import { optionalInteger, optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase } from '../storage/sql.js'
import type { CheckInFact, FocusFact, NoteFact, PerformanceFacts, SliceFact } from './domain.js'

/**
 * Reads the existing per-student tables. Soft-deleted notes stay out.
 * Another student's rows are never selected.
 */
export class SqlitePerformanceReader {
  constructor(private readonly db: SqlDatabase) {}

  load(studentId: string): PerformanceFacts {
    return {
      sessions: this.sessions(studentId),
      notes: this.notes(studentId),
      slices: this.slices(studentId),
      checkIns: this.checkIns(studentId),
    }
  }

  private sessions(studentId: string): FocusFact[] {
    return this.db
      .all(
        `SELECT id, mode, duration_seconds, started_at, status, elapsed_seconds, student_id, module_id, task_id
         FROM focus_sessions
         WHERE student_id = ?`,
        [studentId],
      )
      .map((row) => {
        const mode = requiredText(row, 'mode')
        const status = requiredText(row, 'status')
        return {
          id: requiredText(row, 'id'),
          mode: mode === 'pause' ? 'pause' : 'work',
          durationSeconds: requiredInteger(row, 'duration_seconds'),
          startedAt: requiredText(row, 'started_at'),
          status: status === 'running' ? 'running' : 'stopped',
          elapsedSeconds: optionalInteger(row, 'elapsed_seconds'),
          studentId: optionalText(row, 'student_id'),
          moduleId: optionalText(row, 'module_id'),
          taskId: optionalText(row, 'task_id'),
        }
      })
  }

  private notes(studentId: string): NoteFact[] {
    return this.db
      .all(
        `SELECT notes.id, notes.original_name, notes.topic_id, note_topics.name AS topic_name,
                COALESCE(note_progress.max_percent, 0) AS max_percent,
                notes.deleted_at, notes.module_id, notes.task_id,
                note_topics.module_id AS topic_module_id, note_topics.task_id AS topic_task_id
         FROM notes
         LEFT JOIN note_progress
           ON note_progress.document_id = notes.id AND note_progress.student_id = notes.student_id
         LEFT JOIN note_topics
           ON note_topics.id = notes.topic_id AND note_topics.student_id = notes.student_id
         WHERE notes.student_id = ?`,
        [studentId],
      )
      .map((row) => ({
        id: requiredText(row, 'id'),
        name: requiredText(row, 'original_name'),
        topicId: optionalText(row, 'topic_id'),
        topicName: optionalText(row, 'topic_name'),
        maxPercent: requiredInteger(row, 'max_percent'),
        deleted: optionalText(row, 'deleted_at') !== null,
        moduleId: optionalText(row, 'module_id'),
        taskId: optionalText(row, 'task_id'),
        topicModuleId: optionalText(row, 'topic_module_id'),
        topicTaskId: optionalText(row, 'topic_task_id'),
      }))
  }

  private slices(studentId: string): SliceFact[] {
    return this.db
      .all(
        `SELECT document_id, seconds, created_at
         FROM note_study_slices
         WHERE student_id = ?`,
        [studentId],
      )
      .map((row) => ({
        documentId: requiredText(row, 'document_id'),
        seconds: requiredInteger(row, 'seconds'),
        createdAt: requiredText(row, 'created_at'),
      }))
  }

  private checkIns(studentId: string): CheckInFact[] {
    return this.db
      .all(
        `SELECT id, created_at, energy, mood, module_id, task_id
         FROM check_ins
         WHERE student_id = ?`,
        [studentId],
      )
      .map((row) => ({
        id: requiredText(row, 'id'),
        createdAt: requiredText(row, 'created_at'),
        energy: requiredText(row, 'energy'),
        mood: optionalText(row, 'mood'),
        moduleId: optionalText(row, 'module_id'),
        taskId: optionalText(row, 'task_id'),
      }))
  }
}
