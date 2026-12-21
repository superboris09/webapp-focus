import type {
  DocumentPatch,
  NoteDocument,
  NoteTopic,
  ShareRecord,
  StoredProgress,
} from './domain.js'

/**
 * Metadata for one student's notes. Every method that reads or writes a row
 * takes the caller's student id, except share lookup by token hash. A document
 * owned by someone else is absent, the same result as a missing id.
 * The interface does not imply a database. MemoryNoteRepository is process-local.
 * Share tokens are stored only as a hash. The raw token never enters this type.
 */
export interface NoteRepository {
  insert(document: NoteDocument): Promise<void>
  get(studentId: string, documentId: string): Promise<NoteDocument | null>
  list(studentId: string): Promise<NoteDocument[]>
  update(studentId: string, documentId: string, patch: DocumentPatch): Promise<NoteDocument | null>
  softDelete(studentId: string, documentId: string, deletedAt: string): Promise<NoteDocument | null>
  setDocumentTopic(
    studentId: string,
    documentId: string,
    topicId: string | null,
    updatedAt: string,
  ): Promise<NoteDocument | null>
  renameDocument(studentId: string, documentId: string, name: string, updatedAt: string): Promise<NoteDocument | null>
  setDocumentLink(
    studentId: string,
    documentId: string,
    link: { moduleId: string | null; taskId: string | null },
    updatedAt: string,
  ): Promise<NoteDocument | null>

  insertTopic(topic: NoteTopic): Promise<void>
  getTopic(studentId: string, topicId: string): Promise<NoteTopic | null>
  listTopics(studentId: string): Promise<NoteTopic[]>
  updateTopic(
    studentId: string,
    topicId: string,
    patch: { name?: string; sortOrder?: number; moduleId?: string | null; taskId?: string | null; updatedAt: string },
  ): Promise<NoteTopic | null>
  deleteTopic(
    studentId: string,
    topicId: string,
    updatedAt: string,
  ): Promise<{ movedDocumentCount: number } | null>

  getProgress(studentId: string, documentId: string): Promise<StoredProgress | null>
  saveProgress(progress: StoredProgress): Promise<StoredProgress | null>

  insertShare(record: ShareRecord): Promise<void>
  getShareByHash(tokenHash: string): Promise<ShareRecord | null>
  revokeShares(studentId: string, documentId: string, revokedAt: string): Promise<number>
}

export class MemoryNoteRepository implements NoteRepository {
  private readonly documents = new Map<string, NoteDocument>()
  private readonly topics = new Map<string, NoteTopic>()
  private readonly progress = new Map<string, StoredProgress>()
  private readonly shares = new Map<string, ShareRecord>()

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

  async setDocumentTopic(
    studentId: string,
    documentId: string,
    topicId: string | null,
    updatedAt: string,
  ): Promise<NoteDocument | null> {
    const document = this.owned(studentId, documentId)
    if (!document) return null
    document.topicId = topicId
    document.updatedAt = updatedAt
    return clone(document)
  }

  async renameDocument(
    studentId: string,
    documentId: string,
    name: string,
    updatedAt: string,
  ): Promise<NoteDocument | null> {
    const document = this.owned(studentId, documentId)
    if (!document) return null
    document.originalName = name
    document.updatedAt = updatedAt
    return clone(document)
  }

  async setDocumentLink(
    studentId: string,
    documentId: string,
    link: { moduleId: string | null; taskId: string | null },
    updatedAt: string,
  ): Promise<NoteDocument | null> {
    const document = this.owned(studentId, documentId)
    if (!document) return null
    document.moduleId = link.moduleId
    document.taskId = link.taskId
    document.updatedAt = updatedAt
    return clone(document)
  }

  async insertTopic(topic: NoteTopic): Promise<void> {
    if (this.topics.has(topic.id)) throw new Error('duplicate topic id')
    this.topics.set(topic.id, cloneTopic(topic))
  }

  async getTopic(studentId: string, topicId: string): Promise<NoteTopic | null> {
    const topic = this.topics.get(topicId)
    if (!topic || topic.studentId !== studentId) return null
    return cloneTopic(topic)
  }

  async listTopics(studentId: string): Promise<NoteTopic[]> {
    const rows: NoteTopic[] = []
    for (const topic of this.topics.values()) {
      if (topic.studentId === studentId) rows.push(cloneTopic(topic))
    }
    rows.sort((left, right) => left.sortOrder - right.sortOrder || left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
    return rows
  }

  async updateTopic(
    studentId: string,
    topicId: string,
    patch: { name?: string; sortOrder?: number; moduleId?: string | null; taskId?: string | null; updatedAt: string },
  ): Promise<NoteTopic | null> {
    const topic = this.topics.get(topicId)
    if (!topic || topic.studentId !== studentId) return null
    if (patch.name !== undefined) topic.name = patch.name
    if (patch.sortOrder !== undefined) topic.sortOrder = patch.sortOrder
    if (patch.moduleId !== undefined) topic.moduleId = patch.moduleId
    if (patch.taskId !== undefined) topic.taskId = patch.taskId
    topic.updatedAt = patch.updatedAt
    return cloneTopic(topic)
  }

  async deleteTopic(
    studentId: string,
    topicId: string,
    updatedAt: string,
  ): Promise<{ movedDocumentCount: number } | null> {
    const topic = this.topics.get(topicId)
    if (!topic || topic.studentId !== studentId) return null
    let movedDocumentCount = 0
    for (const document of this.documents.values()) {
      if (document.studentId !== studentId || document.deletedAt !== null || document.topicId !== topicId) continue
      document.topicId = null
      document.updatedAt = updatedAt
      movedDocumentCount += 1
    }
    this.topics.delete(topicId)
    return { movedDocumentCount }
  }

  async getProgress(studentId: string, documentId: string): Promise<StoredProgress | null> {
    if (!this.owned(studentId, documentId)) return null
    const row = this.progress.get(progressKey(studentId, documentId))
    return row ? cloneProgress(row) : null
  }

  async saveProgress(progress: StoredProgress): Promise<StoredProgress | null> {
    if (!this.owned(progress.studentId, progress.documentId)) return null
    const copy = cloneProgress(progress)
    this.progress.set(progressKey(progress.studentId, progress.documentId), copy)
    return cloneProgress(copy)
  }

  async insertShare(record: ShareRecord): Promise<void> {
    if (this.shares.has(record.tokenHash)) throw new Error('duplicate share token')
    this.shares.set(record.tokenHash, cloneShare(record))
  }

  async getShareByHash(tokenHash: string): Promise<ShareRecord | null> {
    const record = this.shares.get(tokenHash)
    if (!record || record.revokedAt !== null) return null
    return cloneShare(record)
  }

  async revokeShares(studentId: string, documentId: string, revokedAt: string): Promise<number> {
    let count = 0
    for (const record of this.shares.values()) {
      if (record.studentId !== studentId || record.documentId !== documentId || record.revokedAt !== null) continue
      record.revokedAt = revokedAt
      count += 1
    }
    return count
  }

  private owned(studentId: string, documentId: string): NoteDocument | undefined {
    const document = this.documents.get(documentId)
    if (!document || document.deletedAt !== null || document.studentId !== studentId) return undefined
    return document
  }
}

function progressKey(studentId: string, documentId: string): string {
  return `${studentId}:${documentId}`
}

function cloneTopic(topic: NoteTopic): NoteTopic {
  return {
    id: topic.id,
    studentId: topic.studentId,
    name: topic.name,
    sortOrder: topic.sortOrder,
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt,
    moduleId: topic.moduleId ?? null,
    taskId: topic.taskId ?? null,
  }
}

function cloneProgress(progress: StoredProgress): StoredProgress {
  return {
    studentId: progress.studentId,
    documentId: progress.documentId,
    percent: progress.percent,
    maxPercent: progress.maxPercent,
    page: progress.page,
    pageCount: progress.pageCount,
    scrollRatio: progress.scrollRatio,
  }
}

function cloneShare(record: ShareRecord): ShareRecord {
  return {
    tokenHash: record.tokenHash,
    studentId: record.studentId,
    documentId: record.documentId,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
    revokedAt: record.revokedAt,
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
    moduleId: document.moduleId ?? null,
    taskId: document.taskId ?? null,
  }
}
