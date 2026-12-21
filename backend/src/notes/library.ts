import { createHash, randomBytes, randomUUID } from 'node:crypto'

import {
  cleanNoteName,
  cleanTopicName,
  isUuid,
  MAX_BULK_DELETE,
  PREVIEW_PDF_NAME,
  readingPercent,
  serveHeaders,
  MAX_SHARE_DAYS,
  THUMB_NAME,
  toDocumentView,
  toProgressView,
  type DocumentFilter,
  type DocumentProgressView,
  type DocumentView,
  type NoteDocument,
  type NoteTopic,
  type ProgressWrite,
  type ServeKind,
  type SharedNoteView,
  type TopicView,
} from './domain.js'
import type { NoteRepository } from './repository.js'
import { readStudyLink } from '../study-link.js'
import { documentDirectory, readInside } from './storage.js'
import { deleteNoteDocument } from './sweep.js'

const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/

export type FilePayload = {
  bytes: Buffer
  contentType: string
  disposition: 'inline' | 'attachment'
  filename: string
}

export type ErrorBody = {
  error: string
  message?: string
}

export type LibraryResult<T> =
  | { ok: true; status: 200 | 201; value: T }
  | { ok: false; status: 400 | 404; body: ErrorBody }

export type ShareCreated = {
  token: string
  expiresAt: string
}

export type Library = {
  listTopics(studentId: string): Promise<LibraryResult<TopicView[]>>
  createTopic(studentId: string, body: unknown): Promise<LibraryResult<TopicView>>
  updateTopic(studentId: string, topicId: string, body: unknown): Promise<LibraryResult<TopicView>>
  deleteTopic(studentId: string, topicId: string): Promise<LibraryResult<{ movedDocumentCount: number }>>
  listDocuments(studentId: string, filter: DocumentFilter): Promise<LibraryResult<DocumentView[]>>
  updateDocument(studentId: string, documentId: string, body: unknown): Promise<LibraryResult<DocumentView>>
  deleteDocuments(studentId: string, body: unknown): Promise<LibraryResult<{ deleted: string[] }>>
  saveProgress(studentId: string, documentId: string, body: unknown): Promise<LibraryResult<DocumentProgressView>>
  createShare(studentId: string, documentId: string, expiresInDays?: number): Promise<LibraryResult<ShareCreated>>
  revokeShare(studentId: string, documentId: string): Promise<LibraryResult<{ ok: true }>>
  readShare(token: string): Promise<SharedNoteView | null>
  readFile(studentId: string, documentId: string, kind: ServeKind): Promise<FilePayload | null>
  readSharedFile(token: string, kind: 'original' | 'preview'): Promise<FilePayload | null>
}

type Lock = <T>(key: string, fn: () => Promise<T>) => Promise<T>

export function hashShareToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function isShareToken(token: string): boolean {
  return SHARE_TOKEN.test(token)
}

export async function presentDocument(
  repository: NoteRepository,
  studentId: string,
  document: NoteDocument,
): Promise<DocumentView> {
  const progress = await repository.getProgress(studentId, document.id)
  if (!progress) return toDocumentView(document)
  return toDocumentView(document, toProgressView(progress))
}

export function createLibrary(options: {
  rootDir: string
  repository: NoteRepository
  now: () => Date
  withLock: Lock
}): Library {
  const { rootDir, repository, now, withLock } = options

  async function topicView(studentId: string, topic: NoteTopic): Promise<TopicView> {
    const documents = await repository.list(studentId)
    return {
      id: topic.id,
      name: topic.name,
      sortOrder: topic.sortOrder,
      documentCount: documents.filter((document) => document.topicId === topic.id).length,
      moduleId: topic.moduleId ?? null,
      taskId: topic.taskId ?? null,
    }
  }

  async function readDocumentFile(studentId: string, documentId: string, kind: ServeKind): Promise<FilePayload | null> {
    const document = await repository.get(studentId, documentId)
    if (!document) return null
    if (kind === 'thumb' && !document.thumbAvailable) return null
    if (kind === 'preview' && !document.previewPdfAvailable) return null
    const name = kind === 'thumb' ? THUMB_NAME : kind === 'preview' ? PREVIEW_PDF_NAME : document.storedName
    let directory: string
    try {
      directory = documentDirectory(rootDir, studentId, documentId)
    } catch {
      return null
    }
    const bytes = await readInside(directory, name)
    if (!bytes) return null
    const headers = serveHeaders(document.ext, kind)
    return {
      bytes,
      contentType: headers.contentType,
      disposition: headers.disposition,
      filename: document.originalName,
    }
  }

  async function activeShare(token: string) {
    if (!isShareToken(token)) return null
    const record = await repository.getShareByHash(hashShareToken(token))
    if (!record) return null
    if (Date.parse(record.expiresAt) <= now().getTime()) return null
    return record
  }

  return {
    async listTopics(studentId) {
      const owner = asUuid(studentId)
      if (!owner) return missing()
      const topics = await repository.listTopics(owner)
      const views: TopicView[] = []
      for (const topic of topics) views.push(await topicView(owner, topic))
      return { ok: true, status: 200, value: views }
    },

    async createTopic(studentId, body) {
      const owner = asUuid(studentId)
      if (!owner) return missing()
      const parsed = asRecord(body)
      if (!parsed || typeof parsed.name !== 'string') return invalid('Enter a topic name.')
      const name = cleanTopicName(parsed.name)
      if (!name.ok) return invalid(name.message)
      return withLock(owner, async () => {
        const existing = await repository.listTopics(owner)
        const sortOrder = existing.reduce((max, topic) => Math.max(max, topic.sortOrder), -1) + 1
        const createdAt = now().toISOString()
        const topic: NoteTopic = {
          id: randomUUID(),
          studentId: owner,
          name: name.value,
          sortOrder,
          createdAt,
          updatedAt: createdAt,
        }
        await repository.insertTopic(topic)
        return { ok: true, status: 201, value: await topicView(owner, topic) }
      })
    },

    async updateTopic(studentId, topicId, body) {
      const owner = asUuid(studentId)
      const id = asUuid(topicId)
      if (!owner || !id) return missing()
      const parsed = asRecord(body)
      if (!parsed) return invalid('Nothing to update.')
      const patch: {
        name?: string
        sortOrder?: number
        moduleId?: string | null
        taskId?: string | null
        updatedAt: string
      } = { updatedAt: now().toISOString() }
      if ('name' in parsed) {
        if (typeof parsed.name !== 'string') return invalid('Enter a topic name.')
        const name = cleanTopicName(parsed.name)
        if (!name.ok) return invalid(name.message)
        patch.name = name.value
      }
      if ('sortOrder' in parsed) {
        const sortOrder = parsed.sortOrder
        if (typeof sortOrder !== 'number' || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 1_000_000) {
          return invalid('sortOrder must be a whole number.')
        }
        patch.sortOrder = sortOrder
      }
      const topicLink = readStudyLink(parsed)
      if (!topicLink.ok) return invalid('Choose a subject or task from your timetable.')
      if (topicLink.present) {
        patch.moduleId = topicLink.link.moduleId
        patch.taskId = topicLink.link.taskId
      }
      if (patch.name === undefined && patch.sortOrder === undefined && !topicLink.present) {
        return invalid('Nothing to update.')
      }
      return withLock(owner, async () => {
        const updated = await repository.updateTopic(owner, id, patch)
        if (!updated) return missing()
        return { ok: true, status: 200, value: await topicView(owner, updated) }
      })
    },

    async deleteTopic(studentId, topicId) {
      const owner = asUuid(studentId)
      const id = asUuid(topicId)
      if (!owner || !id) return missing()
      return withLock(owner, async () => {
        const removed = await repository.deleteTopic(owner, id, now().toISOString())
        if (!removed) return missing()
        return { ok: true, status: 200, value: removed }
      })
    },

    async listDocuments(studentId, filter) {
      const owner = asUuid(studentId)
      if (!owner) return missing()
      if (filter.kind === 'topic') {
        const topic = await repository.getTopic(owner, filter.id)
        if (!topic) return missing()
      }
      const documents = await repository.list(owner)
      const selected = documents.filter((document) => {
        if (filter.kind === 'all') return true
        if (filter.kind === 'uncategorized') return document.topicId === null
        return document.topicId === filter.id
      })
      const views: DocumentView[] = []
      for (const document of selected) views.push(await presentDocument(repository, owner, document))
      return { ok: true, status: 200, value: views }
    },

    async updateDocument(studentId, documentId, body) {
      const owner = asUuid(studentId)
      const id = asUuid(documentId)
      if (!owner || !id) return missing()
      const parsed = asRecord(body)
      if (!parsed) return invalid('Nothing to update.')
      let nextTopic: string | null | undefined
      let nextName: string | undefined
      const documentLink = readStudyLink(parsed)
      if (!documentLink.ok) return invalid('Choose a subject or task from your timetable.')
      if ('topicId' in parsed) {
        if (parsed.topicId === null) {
          nextTopic = null
        } else if (typeof parsed.topicId === 'string') {
          const topicId = asUuid(parsed.topicId)
          if (!topicId) return invalid('Choose a topic from your library.')
          const topic = await repository.getTopic(owner, topicId)
          if (!topic) return invalid('Choose a topic from your library.')
          nextTopic = topicId
        } else {
          return invalid('Choose a topic from your library.')
        }
      }
      if ('name' in parsed) {
        if (typeof parsed.name !== 'string') return invalid('Enter a note name.')
        const name = cleanNoteName(parsed.name)
        if (!name.ok) return invalid(name.message)
        nextName = name.value
      }
      if (nextTopic === undefined && nextName === undefined && !documentLink.present) {
        return invalid('Nothing to update.')
      }
      const stamp = now().toISOString()
      return withLock(owner, async () => {
        const existing = await repository.get(owner, id)
        if (!existing) return missing()
        if (nextTopic !== undefined) {
          const topicStillOwned = nextTopic === null || (await repository.getTopic(owner, nextTopic)) !== null
          if (!topicStillOwned) return invalid('Choose a topic from your library.')
          const moved = await repository.setDocumentTopic(owner, id, nextTopic, stamp)
          if (!moved) return missing()
        }
        if (nextName !== undefined) {
          const renamed = await repository.renameDocument(owner, id, nextName, stamp)
          if (!renamed) return missing()
        }
        if (documentLink.present) {
          const linked = await repository.setDocumentLink(owner, id, documentLink.link, stamp)
          if (!linked) return missing()
        }
        const document = await repository.get(owner, id)
        if (!document) return missing()
        return { ok: true, status: 200, value: await presentDocument(repository, owner, document) }
      })
    },

    async deleteDocuments(studentId, body) {
      const owner = asUuid(studentId)
      if (!owner) return missing()
      const parsed = asRecord(body)
      if (!parsed || !Array.isArray(parsed.ids)) return invalid('Choose notes to delete.')
      if (parsed.ids.length > MAX_BULK_DELETE) return invalid('Too many notes to delete at once.')
      const ids: string[] = []
      for (const value of parsed.ids) {
        if (typeof value !== 'string') return invalid('Choose notes to delete.')
        const id = asUuid(value)
        if (!id) return invalid('Choose notes to delete.')
        if (!ids.includes(id)) ids.push(id)
      }
      return withLock(owner, async () => {
        const deleted: string[] = []
        for (const id of ids) {
          const removed = await deleteNoteDocument({
            rootDir,
            repository,
            studentId: owner,
            documentId: id,
            now,
          })
          if (removed) deleted.push(id)
        }
        return { ok: true, status: 200, value: { deleted } }
      })
    },

    async saveProgress(studentId, documentId, body) {
      const owner = asUuid(studentId)
      const id = asUuid(documentId)
      if (!owner || !id) return missing()
      const write = parseProgressWrite(body)
      if (!write) return invalid('Progress was not accepted.')
      return withLock(owner, async () => {
        const document = await repository.get(owner, id)
        if (!document) return missing()
        const existing = await repository.getProgress(owner, id)
        const percent = readingPercent(write)
        const saved = await repository.saveProgress({
          studentId: owner,
          documentId: id,
          percent,
          maxPercent: Math.max(existing?.maxPercent ?? 0, percent),
          page: write.page,
          pageCount: write.pageCount,
          scrollRatio: write.scrollRatio,
        })
        if (!saved) return missing()
        return { ok: true, status: 200, value: toProgressView(saved) }
      })
    },

    async createShare(studentId, documentId, expiresInDays = MAX_SHARE_DAYS) {
      const owner = asUuid(studentId)
      const id = asUuid(documentId)
      if (!owner || !id) return missing()
      if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > MAX_SHARE_DAYS) {
        return invalid('Share links last at most 7 days.')
      }
      return withLock(owner, async () => {
        const document = await repository.get(owner, id)
        if (!document) return missing()
        const clock = now()
        const token = randomBytes(32).toString('base64url')
        const expiresAt = new Date(clock.getTime() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
        await repository.insertShare({
          tokenHash: hashShareToken(token),
          studentId: owner,
          documentId: id,
          expiresAt,
          createdAt: clock.toISOString(),
          revokedAt: null,
        })
        return { ok: true, status: 201, value: { token, expiresAt } }
      })
    },

    async revokeShare(studentId, documentId) {
      const owner = asUuid(studentId)
      const id = asUuid(documentId)
      if (!owner || !id) return missing()
      return withLock(owner, async () => {
        const document = await repository.get(owner, id)
        if (!document) return missing()
        await repository.revokeShares(owner, id, now().toISOString())
        return { ok: true, status: 200, value: { ok: true as const } }
      })
    },

    async readShare(token) {
      const record = await activeShare(token)
      if (!record) return null
      const document = await repository.get(record.studentId, record.documentId)
      if (!document) return null
      return {
        document: {
          name: document.originalName,
          ext: document.ext,
          mime: document.mime,
          status: document.status,
          previewPdfAvailable: document.previewPdfAvailable,
          thumbAvailable: document.thumbAvailable,
        },
        expiresAt: record.expiresAt,
      }
    },

    readFile(studentId, documentId, kind) {
      const owner = asUuid(studentId)
      const id = asUuid(documentId)
      if (!owner || !id) return Promise.resolve(null)
      return readDocumentFile(owner, id, kind)
    },

    async readSharedFile(token, kind) {
      const record = await activeShare(token)
      if (!record) return null
      return readDocumentFile(record.studentId, record.documentId, kind)
    },
  }
}

function parseProgressWrite(body: unknown): ProgressWrite | null {
  const parsed = asRecord(body)
  if (!parsed) return null
  if (!('page' in parsed) || !('pageCount' in parsed) || !('scrollRatio' in parsed)) return null
  const page = boundedInteger(parsed.page, 0, 100_000)
  const pageCount = boundedInteger(parsed.pageCount, 1, 100_000)
  const scrollRatio = ratio(parsed.scrollRatio)
  if (page === 'bad' || pageCount === 'bad' || scrollRatio === 'bad') return null
  return { page, pageCount, scrollRatio }
}

function boundedInteger(value: unknown, min: number, max: number): number | null | 'bad' {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) return 'bad'
  return value
}

function ratio(value: unknown): number | null | 'bad' {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) return 'bad'
  return value
}

function asUuid(value: string): string | null {
  const lower = value.toLowerCase()
  return isUuid(lower) ? lower : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function invalid(message: string): LibraryResult<never> {
  return { ok: false, status: 400, body: { error: 'invalid_body', message } }
}

function missing(): LibraryResult<never> {
  return { ok: false, status: 404, body: { error: 'not_found' } }
}
