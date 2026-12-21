import {
  isExtension,
  type DocumentPatch,
  type DocumentStatus,
  type NoteDocument,
  type NoteTopic,
  type PreviewSource,
  type ShareRecord,
  type StoredProgress,
} from './domain.js'
import type { NoteRepository } from './repository.js'
import { optionalInteger, optionalText, requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'

const COLUMNS = `
  id, student_id, topic_id, original_name, stored_name, ext, mime, size_bytes,
  checksum_sha256, status, page_count, thumb_available, preview_pdf_available,
  preview_source, created_at, updated_at, deleted_at, module_id, task_id
`

/**
 * Notes metadata in the `notes` table from migration 0003.
 * SQL stays in this adapter. `get` and `list` hide soft-deleted rows and never
 * return another student's document.
 */
export class SqliteNoteRepository implements NoteRepository {
  constructor(private readonly db: SqlDatabase) {}

  async insert(document: NoteDocument): Promise<void> {
    this.db.run(
      `INSERT INTO notes (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      parameters(document),
    )
  }

  async get(studentId: string, documentId: string): Promise<NoteDocument | null> {
    const row = this.db.get(
      `SELECT ${COLUMNS} FROM notes WHERE id = ? AND student_id = ? AND deleted_at IS NULL`,
      [documentId, studentId],
    )
    return row ? mapDocument(row) : null
  }

  async list(studentId: string): Promise<NoteDocument[]> {
    return this.db
      .all(
        `SELECT ${COLUMNS}
         FROM notes
         WHERE student_id = ? AND deleted_at IS NULL
         ORDER BY created_at, id`,
        [studentId],
      )
      .map((row) => mapDocument(row))
  }

  async update(studentId: string, documentId: string, patch: DocumentPatch): Promise<NoteDocument | null> {
    const result = this.db.run(
      `UPDATE notes
       SET status = ?, page_count = ?, thumb_available = ?, preview_pdf_available = ?,
           preview_source = ?, updated_at = ?
       WHERE id = ? AND student_id = ? AND deleted_at IS NULL`,
      [
        patch.status,
        patch.pageCount,
        bit(patch.thumbAvailable),
        bit(patch.previewPdfAvailable),
        patch.previewSource,
        patch.updatedAt,
        documentId,
        studentId,
      ],
    )
    if (result.changes === 0) return null
    return this.get(studentId, documentId)
  }

  async softDelete(studentId: string, documentId: string, deletedAt: string): Promise<NoteDocument | null> {
    const result = this.db.run(
      `UPDATE notes
       SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND student_id = ? AND deleted_at IS NULL`,
      [deletedAt, deletedAt, documentId, studentId],
    )
    if (result.changes === 0) return null
    const row = this.db.get(`SELECT ${COLUMNS} FROM notes WHERE id = ? AND student_id = ?`, [documentId, studentId])
    return row ? mapDocument(row) : null
  }

  async setDocumentTopic(
    studentId: string,
    documentId: string,
    topicId: string | null,
    updatedAt: string,
  ): Promise<NoteDocument | null> {
    const result = this.db.run(
      `UPDATE notes
       SET topic_id = ?, updated_at = ?
       WHERE id = ? AND student_id = ? AND deleted_at IS NULL
         AND (
           ? IS NULL
           OR EXISTS (SELECT 1 FROM note_topics WHERE id = ? AND student_id = ?)
         )`,
      [topicId, updatedAt, documentId, studentId, topicId, topicId, studentId],
    )
    if (result.changes === 0) return null
    return this.get(studentId, documentId)
  }

  async renameDocument(
    studentId: string,
    documentId: string,
    name: string,
    updatedAt: string,
  ): Promise<NoteDocument | null> {
    const result = this.db.run(
      `UPDATE notes
       SET original_name = ?, updated_at = ?
       WHERE id = ? AND student_id = ? AND deleted_at IS NULL`,
      [name, updatedAt, documentId, studentId],
    )
    if (result.changes === 0) return null
    return this.get(studentId, documentId)
  }

  async setDocumentLink(
    studentId: string,
    documentId: string,
    link: { moduleId: string | null; taskId: string | null },
    updatedAt: string,
  ): Promise<NoteDocument | null> {
    const result = this.db.run(
      `UPDATE notes
       SET module_id = ?, task_id = ?, updated_at = ?
       WHERE id = ? AND student_id = ? AND deleted_at IS NULL`,
      [link.moduleId, link.taskId, updatedAt, documentId, studentId],
    )
    if (result.changes === 0) return null
    return this.get(studentId, documentId)
  }

  async insertTopic(topic: NoteTopic): Promise<void> {
    this.db.run(
      `INSERT INTO note_topics (id, student_id, name, sort_order, created_at, updated_at, module_id, task_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        topic.id,
        topic.studentId,
        topic.name,
        topic.sortOrder,
        topic.createdAt,
        topic.updatedAt,
        topic.moduleId ?? null,
        topic.taskId ?? null,
      ],
    )
  }

  async getTopic(studentId: string, topicId: string): Promise<NoteTopic | null> {
    const row = this.db.get(
      `SELECT id, student_id, name, sort_order, created_at, updated_at, module_id, task_id
       FROM note_topics WHERE id = ? AND student_id = ?`,
      [topicId, studentId],
    )
    return row ? mapTopic(row) : null
  }

  async listTopics(studentId: string): Promise<NoteTopic[]> {
    return this.db
      .all(
        `SELECT id, student_id, name, sort_order, created_at, updated_at, module_id, task_id
         FROM note_topics
         WHERE student_id = ?
         ORDER BY sort_order, created_at, id`,
        [studentId],
      )
      .map((row) => mapTopic(row))
  }

  async updateTopic(
    studentId: string,
    topicId: string,
    patch: { name?: string; sortOrder?: number; moduleId?: string | null; taskId?: string | null; updatedAt: string },
  ): Promise<NoteTopic | null> {
    const sets = ['updated_at = ?']
    const params: Array<string | number | null> = [patch.updatedAt]
    if (patch.name !== undefined) {
      sets.unshift('name = ?')
      params.unshift(patch.name)
    }
    if (patch.sortOrder !== undefined) {
      sets.unshift('sort_order = ?')
      params.unshift(patch.sortOrder)
    }
    if (patch.moduleId !== undefined) {
      sets.push('module_id = ?')
      params.push(patch.moduleId)
    }
    if (patch.taskId !== undefined) {
      sets.push('task_id = ?')
      params.push(patch.taskId)
    }
    params.push(topicId, studentId)
    const result = this.db.run(
      `UPDATE note_topics SET ${sets.join(', ')} WHERE id = ? AND student_id = ?`,
      params,
    )
    if (result.changes === 0) return null
    return this.getTopic(studentId, topicId)
  }

  async deleteTopic(
    studentId: string,
    topicId: string,
    updatedAt: string,
  ): Promise<{ movedDocumentCount: number } | null> {
    return this.db.transaction(() => {
      const topic = this.db.get('SELECT id FROM note_topics WHERE id = ? AND student_id = ?', [topicId, studentId])
      if (!topic) return null
      const moved = this.db.run(
        `UPDATE notes
         SET topic_id = NULL, updated_at = ?
         WHERE student_id = ? AND topic_id = ? AND deleted_at IS NULL`,
        [updatedAt, studentId, topicId],
      )
      this.db.run('DELETE FROM note_topics WHERE id = ? AND student_id = ?', [topicId, studentId])
      return { movedDocumentCount: moved.changes }
    })
  }

  async getProgress(studentId: string, documentId: string): Promise<StoredProgress | null> {
    const row = this.db.get(
      `SELECT progress.student_id, progress.document_id, progress.percent, progress.max_percent,
              progress.page, progress.page_count, progress.scroll_ratio
       FROM note_progress AS progress
       JOIN notes ON notes.id = progress.document_id AND notes.student_id = progress.student_id
       WHERE progress.student_id = ? AND progress.document_id = ? AND notes.deleted_at IS NULL`,
      [studentId, documentId],
    )
    return row ? mapProgress(row) : null
  }

  async saveProgress(progress: StoredProgress): Promise<StoredProgress | null> {
    const owned = this.db.get(
      'SELECT id FROM notes WHERE id = ? AND student_id = ? AND deleted_at IS NULL',
      [progress.documentId, progress.studentId],
    )
    if (!owned) return null
    this.db.run(
      `INSERT INTO note_progress (
         student_id, document_id, percent, max_percent, page, page_count, scroll_ratio
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (student_id, document_id) DO UPDATE SET
         percent = excluded.percent,
         max_percent = excluded.max_percent,
         page = excluded.page,
         page_count = excluded.page_count,
         scroll_ratio = excluded.scroll_ratio`,
      [
        progress.studentId,
        progress.documentId,
        progress.percent,
        progress.maxPercent,
        progress.page,
        progress.pageCount,
        progress.scrollRatio,
      ],
    )
    return this.getProgress(progress.studentId, progress.documentId)
  }

  async insertShare(record: ShareRecord): Promise<void> {
    this.db.run(
      `INSERT INTO note_share_links (
         token_hash, student_id, document_id, expires_at, created_at, revoked_at
       ) VALUES (?, ?, ?, ?, ?, ?)`,
      [record.tokenHash, record.studentId, record.documentId, record.expiresAt, record.createdAt, record.revokedAt],
    )
  }

  async getShareByHash(tokenHash: string): Promise<ShareRecord | null> {
    const row = this.db.get(
      `SELECT token_hash, student_id, document_id, expires_at, created_at, revoked_at
       FROM note_share_links
       WHERE token_hash = ? AND revoked_at IS NULL`,
      [tokenHash],
    )
    return row ? mapShare(row) : null
  }

  async revokeShares(studentId: string, documentId: string, revokedAt: string): Promise<number> {
    return this.db.run(
      `UPDATE note_share_links
       SET revoked_at = ?
       WHERE student_id = ? AND document_id = ? AND revoked_at IS NULL`,
      [revokedAt, studentId, documentId],
    ).changes
  }
}

function parameters(document: NoteDocument): Array<string | number | null> {
  return [
    document.id,
    document.studentId,
    document.topicId,
    document.originalName,
    document.storedName,
    document.ext,
    document.mime,
    document.sizeBytes,
    document.checksumSha256,
    document.status,
    document.pageCount,
    bit(document.thumbAvailable),
    bit(document.previewPdfAvailable),
    document.previewSource,
    document.createdAt,
    document.updatedAt,
    document.deletedAt,
    document.moduleId ?? null,
    document.taskId ?? null,
  ]
}

function mapDocument(row: SqlRow): NoteDocument {
  const ext = requiredText(row, 'ext')
  if (!isExtension(ext)) throw new Error('note extension is invalid')
  return {
    id: requiredText(row, 'id'),
    studentId: requiredText(row, 'student_id'),
    topicId: optionalText(row, 'topic_id'),
    originalName: requiredText(row, 'original_name'),
    storedName: requiredText(row, 'stored_name'),
    ext,
    mime: requiredText(row, 'mime'),
    sizeBytes: requiredInteger(row, 'size_bytes'),
    checksumSha256: requiredText(row, 'checksum_sha256'),
    status: statusOf(requiredText(row, 'status')),
    pageCount: optionalInteger(row, 'page_count'),
    thumbAvailable: flag(requiredInteger(row, 'thumb_available')),
    previewPdfAvailable: flag(requiredInteger(row, 'preview_pdf_available')),
    previewSource: previewSourceOf(optionalText(row, 'preview_source')),
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
    deletedAt: optionalText(row, 'deleted_at'),
    moduleId: optionalText(row, 'module_id'),
    taskId: optionalText(row, 'task_id'),
  }
}

function statusOf(value: string): DocumentStatus {
  if (value === 'processing' || value === 'ready' || value === 'preview_failed') return value
  throw new Error('note status is invalid')
}

function previewSourceOf(value: string | null): PreviewSource | null {
  if (value === null) return null
  if (value === 'pdf' || value === 'libreoffice' || value === 'iwork_embedded' || value === 'image' || value === 'text' || value === 'none') {
    return value
  }
  throw new Error('note preview source is invalid')
}

function mapTopic(row: SqlRow): NoteTopic {
  return {
    id: requiredText(row, 'id'),
    studentId: requiredText(row, 'student_id'),
    name: requiredText(row, 'name'),
    sortOrder: requiredInteger(row, 'sort_order'),
    createdAt: requiredText(row, 'created_at'),
    updatedAt: requiredText(row, 'updated_at'),
    moduleId: optionalText(row, 'module_id'),
    taskId: optionalText(row, 'task_id'),
  }
}

function mapProgress(row: SqlRow): StoredProgress {
  return {
    studentId: requiredText(row, 'student_id'),
    documentId: requiredText(row, 'document_id'),
    percent: requiredInteger(row, 'percent'),
    maxPercent: requiredInteger(row, 'max_percent'),
    page: optionalInteger(row, 'page'),
    pageCount: optionalInteger(row, 'page_count'),
    scrollRatio: optionalReal(row, 'scroll_ratio'),
  }
}

function mapShare(row: SqlRow): ShareRecord {
  return {
    tokenHash: requiredText(row, 'token_hash'),
    studentId: requiredText(row, 'student_id'),
    documentId: requiredText(row, 'document_id'),
    expiresAt: requiredText(row, 'expires_at'),
    createdAt: requiredText(row, 'created_at'),
    revokedAt: optionalText(row, 'revoked_at'),
  }
}

function optionalReal(row: SqlRow, column: string): number | null {
  const value = row[column]
  if (value === null) return null
  if (value === undefined) throw new Error(`expected number in ${column}`)
  if (typeof value === 'bigint') return Number(value)
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`expected number in ${column}`)
  return value
}

function bit(value: boolean): number {
  return value ? 1 : 0
}

function flag(value: number): boolean {
  if (value !== 0 && value !== 1) throw new Error('note flag is invalid')
  return value === 1
}
