import type { DocumentPatch, NoteDocument } from './domain'

/**
 * Metadata for one student's notes. Every method takes the caller's student id.
 * A document owned by someone else is absent, the same result as a missing id.
 * The interface does not imply a database. MemoryNoteRepository is process-local.
 */
export interface NoteRepository {
  insert(document: NoteDocument): Promise<void>
  get(studentId: string, documentId: string): Promise<NoteDocument | null>
  list(studentId: string): Promise<NoteDocument[]>
  update(studentId: string, documentId: string, patch: DocumentPatch): Promise<NoteDocument | null>
  softDelete(studentId: string, documentId: string, deletedAt: string): Promise<NoteDocument | null>
}

export class MemoryNoteRepository implements NoteRepository {
  private readonly documents = new Map<string, NoteDocument>()

  async insert(document: NoteDocument): Promise<void> {
    if (this.documents.has(document.id)) {
      throw new Error('duplicate document id')
    }
    this.documents.set(document.id, clone(document))
  }

  async get(studentId: string, documentId: string): Promise<NoteDocument | null> {
    const document = this.owned(studentId, documentId)
    return document ? clone(document) : null
  }

  async list(studentId: string): Promise<NoteDocument[]> {
    const rows: NoteDocument[] = []
    for (const document of this.documents.values()) {
      if (document.studentId === studentId && document.deletedAt === null) {
        rows.push(clone(document))
      }
    }
    rows.sort((left, right) => (left.createdAt < right.createdAt ? -1 : left.createdAt > right.createdAt ? 1 : 0))
    return rows
  }

  async update(studentId: string, documentId: string, patch: DocumentPatch): Promise<NoteDocument | null> {
    const document = this.owned(studentId, documentId)
    if (!document) return null
    document.status = patch.status
    document.pageCount = patch.pageCount
    document.thumbAvailable = patch.thumbAvailable
    document.previewPdfAvailable = patch.previewPdfAvailable
    document.previewSource = patch.previewSource
    document.updatedAt = patch.updatedAt
    return clone(document)
  }

  async softDelete(studentId: string, documentId: string, deletedAt: string): Promise<NoteDocument | null> {
    const document = this.owned(studentId, documentId)
    if (!document) return null
    document.deletedAt = deletedAt
    document.updatedAt = deletedAt
    return clone(document)
  }

  private owned(studentId: string, documentId: string): NoteDocument | undefined {
    const document = this.documents.get(documentId)
    if (!document || document.deletedAt !== null || document.studentId !== studentId) return undefined
    return document
  }
}

function clone(document: NoteDocument): NoteDocument {
  return {
    id: document.id,
    studentId: document.studentId,
    topicId: document.topicId,
    originalName: document.originalName,
    storedName: document.storedName,
    ext: document.ext,
    mime: document.mime,
    sizeBytes: document.sizeBytes,
    checksumSha256: document.checksumSha256,
    status: document.status,
    pageCount: document.pageCount,
    thumbAvailable: document.thumbAvailable,
    previewPdfAvailable: document.previewPdfAvailable,
    previewSource: document.previewSource,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    deletedAt: document.deletedAt,
  }
}
