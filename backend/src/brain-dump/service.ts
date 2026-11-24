import { randomUUID } from 'node:crypto'

import { UniqueConstraintError } from '../storage/errors.js'
import {
  DONE_ONLY_TASK,
  NOTE_FAILED,
  isLiveBucket,
  parseCreate,
  parsePatch,
  type Bucket,
  type LiveBucket,
  type PatchInput,
} from './domain.js'
import type { BrainDumpRepository, BrainDumpRow } from './repository.js'
import type { SavedNote } from './save-note.js'

export type BrainDumpView = {
  id: string
  text: string
  bucket: Bucket
  done: boolean
  noteDocumentId: string | null
  discardedFrom: LiveBucket | null
  createdAt: string
  updatedAt: string
}

export type NotePort = {
  save(studentId: string, text: string): Promise<SavedNote>
  remove(studentId: string, documentId: string): Promise<void>
}

export class BrainDumpError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: 'invalid_body' | 'not_found' | 'conflict',
    message: string,
  ) {
    super(message)
    this.name = 'BrainDumpError'
  }
}

export type CreatedBrainDump = BrainDumpView & {
  /** True when an existing row was left as-is because the device copy was not newer. */
  kept: boolean
}

export type BrainDumpService = {
  list(studentId: string, bucket: Bucket | null): BrainDumpView[]
  create(studentId: string, body: unknown): Promise<CreatedBrainDump>
  update(studentId: string, id: string, body: unknown): Promise<BrainDumpView>
  delete(studentId: string, id: string): void
}

const NOT_FOUND = 'That thought is not in your inbox.'
const CONFLICT = 'That thought could not be saved. It is still here.'

export function createBrainDumpService(
  repository: BrainDumpRepository,
  notes: NotePort,
  now: () => Date = () => new Date(),
): BrainDumpService {
  return {
    list(studentId, bucket) {
      const rows = repository.list(studentId)
      const visible = bucket === null ? rows : rows.filter((row) => row.bucket === bucket)
      return visible.map(toView)
    },

    async create(studentId, body) {
      const parsed = parseCreate(body, now().getTime())
      if (!parsed.ok) throw new BrainDumpError(400, 'invalid_body', parsed.message)
      const input = parsed.value
      const id = input.id ?? randomUUID()

      async function adoptExisting(existing: BrainDumpRow): Promise<CreatedBrainDump> {
        if (input.updatedAt && input.updatedAt === existing.updatedAt) {
          const same =
            existing.body === input.text &&
            existing.bucket === input.bucket &&
            existing.done === input.done &&
            (existing.discardedFrom ?? null) === (input.discardedFrom ?? null)
          return { ...toView(existing), kept: !same }
        }
        if (!input.updatedAt || input.updatedAt < existing.updatedAt) {
          return { ...toView(existing), kept: input.updatedAt !== null }
        }
        let noteDocumentId = existing.noteDocumentId
        let createdNote: string | null = null
        if (input.bucket === 'note' && !noteDocumentId) {
          const saved = await notes.save(studentId, input.text)
          if (!saved.ok) throw new BrainDumpError(400, 'invalid_body', saved.message || NOTE_FAILED)
          noteDocumentId = saved.documentId
          createdNote = saved.documentId
        }
        const next: BrainDumpRow = {
          ...existing,
          body: input.text,
          bucket: input.bucket,
          done: input.done,
          noteDocumentId,
          discardedFrom: input.bucket === 'discarded' ? (input.discardedFrom ?? existing.discardedFrom) : null,
          updatedAt: input.updatedAt,
        }
        try {
          if (!repository.update(next)) {
            await forgetNote(notes, studentId, createdNote)
            throw new BrainDumpError(409, 'conflict', CONFLICT)
          }
        } catch (error) {
          if (!(error instanceof BrainDumpError)) await forgetNote(notes, studentId, createdNote)
          throw error
        }
        return { ...toView(next), kept: false }
      }

      const existing = repository.findAny(id)
      if (existing) {
        if (existing.studentId !== studentId) throw new BrainDumpError(409, 'conflict', CONFLICT)
        return adoptExisting(existing)
      }

      const createdAt = input.createdAt ?? now().toISOString()
      let noteDocumentId: string | null = null
      if (input.bucket === 'note') {
        const saved = await notes.save(studentId, input.text)
        if (!saved.ok) throw new BrainDumpError(400, 'invalid_body', saved.message || NOTE_FAILED)
        noteDocumentId = saved.documentId
      }

      const row: BrainDumpRow = {
        id,
        studentId,
        body: input.text,
        bucket: input.bucket,
        done: input.done,
        noteDocumentId,
        discardedFrom: input.discardedFrom,
        createdAt,
        updatedAt: createdAt,
      }
      try {
        repository.insert(row)
      } catch (error) {
        await forgetNote(notes, studentId, noteDocumentId)
        if (error instanceof UniqueConstraintError) {
          const winner = repository.findAny(id)
          if (winner?.studentId === studentId) return adoptExisting(winner)
          throw new BrainDumpError(409, 'conflict', CONFLICT)
        }
        throw error
      }
      return { ...toView(row), kept: false }
    },

    async update(studentId, id, body) {
      if (!isOwnedId(id)) throw new BrainDumpError(404, 'not_found', NOT_FOUND)
      const parsed = parsePatch(body)
      if (!parsed.ok) throw new BrainDumpError(400, 'invalid_body', parsed.message)
      const existing = repository.find(studentId, id.toLowerCase())
      if (!existing) throw new BrainDumpError(404, 'not_found', NOT_FOUND)

      const next = nextRow(existing, parsed.value, now().toISOString())
      let createdNote: string | null = null
      if (next.bucket === 'note' && existing.bucket !== 'note') {
        const saved = await notes.save(studentId, next.body)
        if (!saved.ok) throw new BrainDumpError(400, 'invalid_body', saved.message || NOTE_FAILED)
        next.noteDocumentId = saved.documentId
        createdNote = saved.documentId
      } else if (next.bucket !== 'note') {
        next.noteDocumentId = existing.noteDocumentId
      }

      try {
        const updated = repository.update(next)
        if (!updated) {
          await forgetNote(notes, studentId, createdNote)
          throw new BrainDumpError(404, 'not_found', NOT_FOUND)
        }
      } catch (error) {
        if (!(error instanceof BrainDumpError)) await forgetNote(notes, studentId, createdNote)
        throw error
      }
      return toView(next)
    },

    delete(studentId, id) {
      if (!isOwnedId(id)) throw new BrainDumpError(404, 'not_found', NOT_FOUND)
      const removed = repository.delete(studentId, id.toLowerCase())
      if (!removed) throw new BrainDumpError(404, 'not_found', NOT_FOUND)
    },
  }
}

function nextRow(existing: BrainDumpRow, patch: PatchInput, updatedAt: string): BrainDumpRow {
  const bucket = patch.bucket ?? existing.bucket
  let done = patch.done ?? existing.done
  if (bucket !== 'task') {
    if (patch.done === true) throw new BrainDumpError(400, 'invalid_body', DONE_ONLY_TASK)
    done = false
  }
  let discardedFrom = existing.discardedFrom
  if (bucket === 'discarded') {
    if (existing.bucket !== 'discarded' && isLiveBucket(existing.bucket)) discardedFrom = existing.bucket
  } else {
    discardedFrom = null
  }
  return {
    ...existing,
    body: patch.text ?? existing.body,
    bucket,
    done,
    discardedFrom,
    updatedAt,
  }
}

function toView(row: BrainDumpRow): BrainDumpView {
  return {
    id: row.id,
    text: row.body,
    bucket: row.bucket,
    done: row.done,
    noteDocumentId: row.noteDocumentId,
    discardedFrom: row.discardedFrom,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function isOwnedId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

async function forgetNote(notes: NotePort, studentId: string, documentId: string | null): Promise<void> {
  if (!documentId) return
  try {
    await notes.remove(studentId, documentId)
  } catch {
    // The brain dump row was not kept. The note may still be in Notes.
  }
}
