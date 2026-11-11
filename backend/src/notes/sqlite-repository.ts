import {
  isExtension,
  type DocumentPatch,
  type DocumentStatus,
  type NoteDocument,
  type PreviewSource,
} from './domain'
import type { NoteRepository } from './repository'
import { optionalInteger, optionalText, requiredInteger, requiredText } from '../storage/rows'
import type { SqlDatabase, SqlRow } from '../storage/sql'

const COLUMNS = `
  id, student_id, topic_id, original_name, stored_name, ext, mime, size_bytes,
  checksum_sha256, status, page_count, thumb_available, preview_pdf_available,
  preview_source, created_at, updated_at, deleted_at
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
      `INSERT INTO notes (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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

function bit(value: boolean): number {
  return value ? 1 : 0
}

function flag(value: number): boolean {
  if (value !== 0 && value !== 1) throw new Error('note flag is invalid')
  return value === 1
}
