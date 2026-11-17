import { randomUUID } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import type { Readable } from 'node:stream'

import {
  assertUuid,
  isUuid,
  MAX_FILE_BYTES,
  MAX_FILES_PER_REQUEST,
  originalStoredName,
  QUOTA_BYTES,
  toDocumentView,
  type DocumentView,
  type NoteDocument,
  type UploadFileError,
} from './domain.js'
import { createLibrary, presentDocument, type Library } from './library.js'
import { evaluateLibreOfficeProbe, logLibreOfficeGate, setLibreOfficeGate } from './libreoffice.js'
import { PreviewQueue, runPreview, type PreviewDeps } from './preview.js'
import { MemoryNoteRepository, type NoteRepository } from './repository.js'
import { commitOriginal, removeDocumentDir, usageBytes } from './storage.js'
import { deleteNoteDocument, orphanSweepEnabled, sweepOrphanFolders } from './sweep.js'
import { createDefaultTools, spawnCommand, versionProbeFromExec, type CommandExecutor, type PreviewTools } from './tools.js'
import { parseUpload, type UploadCandidate } from './upload.js'

export type UploadResponse =
  | { status: 400; body: { error: 'invalid_body'; message: string } }
  | { status: 201 | 400; body: { documents: DocumentView[]; errors: UploadFileError[] } }

export type NotesService = Library & {
  upload(studentId: string, headers: IncomingHttpHeaders, stream: Readable): Promise<UploadResponse>
  getDocument(studentId: string, documentId: string): Promise<DocumentView | null>
  deleteDocument(studentId: string, documentId: string): Promise<boolean>
  prepare(env?: NodeJS.ProcessEnv, exec?: CommandExecutor): Promise<void>
  whenIdle(): Promise<void>
}

export type NotesOptions = {
  rootDir: string
  repository?: NoteRepository
  tools?: PreviewTools
  quotaBytes?: number
  maxFileBytes?: number
  maxFiles?: number
  now?: () => Date
}

export function openNotesService(options: NotesOptions): NotesService {
  const repository = options.repository ?? new MemoryNoteRepository()
  const tools = options.tools ?? createDefaultTools()
  const quotaBytes = options.quotaBytes ?? QUOTA_BYTES
  const maxFileBytes = options.maxFileBytes ?? MAX_FILE_BYTES
  const maxFiles = options.maxFiles ?? MAX_FILES_PER_REQUEST
  const now = options.now ?? (() => new Date())
  const withLock = createLock()
  const queue = new PreviewQueue()
  const library = createLibrary({ rootDir: options.rootDir, repository, now, withLock })
  const preview: PreviewDeps = {
    rootDir: options.rootDir,
    repository,
    tools,
    quotaBytes,
    now,
    withLock,
  }

  return {
    async upload(studentId, headers, stream) {
      const owner = assertUuid(studentId, 'student id')
      const parsed = await parseUpload(options.rootDir, headers, stream, { maxFileBytes, maxFiles })
      if (parsed.invalid) {
        await parsed.cleanup()
        return { status: 400, body: { error: 'invalid_body', message: parsed.invalid } }
      }

      try {
        const stored = await withLock(owner, async () => {
          if (parsed.topicId) {
            const topic = await repository.getTopic(owner, parsed.topicId)
            if (!topic) return null
          }
          const candidates = [...parsed.candidates].sort((left, right) => left.index - right.index)
          return commitCandidates(options.rootDir, repository, owner, parsed.topicId, candidates, quotaBytes, now)
        })
        if (!stored) {
          return { status: 400, body: { error: 'invalid_body', message: 'Choose a topic from your library.' } }
        }
        const errors = [...parsed.errors, ...stored.errors].sort((left, right) => left.index - right.index)
        const documents = stored.documents.map((document) => toDocumentView(document))
        for (const document of stored.documents) {
          queue.enqueue({ studentId: document.studentId, documentId: document.id }, (job) => runPreview(job, preview))
        }
        return {
          status: documents.length > 0 ? 201 : 400,
          body: {
            documents,
            errors: errors.map(({ name, error }) => ({ name, error })),
          },
        }
      } finally {
        await parsed.cleanup()
      }
    },

    async getDocument(studentId, documentId) {
      if (!isUuid(studentId.toLowerCase()) || !isUuid(documentId.toLowerCase())) return null
      const owner = studentId.toLowerCase()
      const id = documentId.toLowerCase()
      const document = await repository.get(owner, id)
      if (!document) return null
      return presentDocument(repository, owner, document)
    },

    deleteDocument(studentId, documentId) {
      return deleteNoteDocument({
        rootDir: options.rootDir,
        repository,
        studentId,
        documentId,
        now,
      })
    },

    async prepare(env = process.env, exec = spawnCommand) {
      try {
        const gate = evaluateLibreOfficeProbe(await versionProbeFromExec(exec), env)
        setLibreOfficeGate(gate)
        logLibreOfficeGate(gate)
      } catch {
        const gate = evaluateLibreOfficeProbe({ status: 'unparsed' }, env)
        setLibreOfficeGate(gate)
        logLibreOfficeGate(gate)
      }
      if (!orphanSweepEnabled(env)) return
      await sweepOrphanFolders(options.rootDir, repository)
    },

    whenIdle() {
      return queue.drain()
    },

    ...library,
  }
}

async function commitCandidates(
  rootDir: string,
  repository: NoteRepository,
  studentId: string,
  topicId: string | null,
  candidates: UploadCandidate[],
  quotaBytes: number,
  now: () => Date,
): Promise<{ documents: NoteDocument[]; errors: Array<UploadFileError & { index: number }> }> {
  const documents: NoteDocument[] = []
  const errors: Array<UploadFileError & { index: number }> = []
  let used = await usageBytes(rootDir, studentId)
  for (const candidate of candidates) {
    if (used + candidate.size > quotaBytes) {
      errors.push({ index: candidate.index, name: candidate.displayName, error: 'quota_exceeded' })
      continue
    }
    const id = randomUUID()
    const createdAt = now().toISOString()
    try {
      await commitOriginal(rootDir, studentId, id, candidate.ext, candidate.tempPath)
    } catch (error) {
      await removeDocumentDir(rootDir, studentId, id).catch(() => undefined)
      throw error
    }
    // topicId is not checked against an owned topic: migration 0003 has no topics table.
    const document: NoteDocument = {
      id,
      studentId,
      topicId,
      originalName: candidate.displayName,
      storedName: originalStoredName(candidate.ext),
      ext: candidate.ext,
      mime: candidate.mime,
      sizeBytes: candidate.size,
      checksumSha256: candidate.checksumSha256,
      status: 'processing',
      pageCount: null,
      thumbAvailable: false,
      previewPdfAvailable: false,
      previewSource: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    }
    await repository.insert(document)
    documents.push(document)
    used += candidate.size
  }
  return { documents, errors }
}

function createLock(): <T>(key: string, fn: () => Promise<T>) => Promise<T> {
  const tails = new Map<string, Promise<void>>()
  return async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = tails.get(key) ?? Promise.resolve()
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const settled = prev.then(
      () => gate,
      () => gate,
    )
    tails.set(key, settled)
    await prev
    try {
      return await fn()
    } finally {
      release()
    }
  }
}
