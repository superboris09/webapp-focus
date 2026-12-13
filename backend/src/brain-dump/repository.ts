import type { Bucket, LiveBucket } from './domain.js'

export type BrainDumpRow = {
  id: string
  studentId: string
  body: string
  bucket: Bucket
  done: boolean
  noteDocumentId: string | null
  discardedFrom: LiveBucket | null
  createdAt: string
  updatedAt: string
}

/**
 * Persistence port for brain dump items.
 * SQL stays in the SQLite adapter. Every read and write is scoped by the caller
 * except `findAny`, which only exists so a client-supplied id cannot collide.
 */
export interface BrainDumpRepository {
  insert(row: BrainDumpRow): void
  update(row: BrainDumpRow): boolean
  delete(studentId: string, id: string): boolean
  find(studentId: string, id: string): BrainDumpRow | null
  findAny(id: string): BrainDumpRow | null
  list(studentId: string): BrainDumpRow[]
}
