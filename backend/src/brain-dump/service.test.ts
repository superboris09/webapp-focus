import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { UniqueConstraintError } from '../storage/errors.js'
import type { BrainDumpRepository, BrainDumpRow } from './repository.js'
import { NOTE_FAILED } from './domain.js'
import { BrainDumpError, createBrainDumpService, type NotePort } from './service.js'

const ADA = '00000000-0000-4000-8000-0000000000aa'
const GRACE = '00000000-0000-4000-8000-0000000000bb'
const NOW = new Date('2026-11-18T21:25:00.000Z')

class MemoryBrainDumpRepository implements BrainDumpRepository {
  rows: BrainDumpRow[] = []
  failUpdate = false

  insert(row: BrainDumpRow): void {
    if (this.rows.some((item) => item.id === row.id)) throw new UniqueConstraintError('brain_dump_items.id')
    this.rows.push({ ...row })
  }

  update(row: BrainDumpRow): boolean {
    if (this.failUpdate) return false
    const index = this.rows.findIndex((item) => item.id === row.id && item.studentId === row.studentId)
    if (index < 0) return false
    this.rows[index] = { ...row }
    return true
  }

  delete(studentId: string, id: string): boolean {
    const before = this.rows.length
    this.rows = this.rows.filter((item) => !(item.id === id && item.studentId === studentId))
    return this.rows.length !== before
  }

  find(studentId: string, id: string): BrainDumpRow | null {
    const row = this.rows.find((item) => item.id === id && item.studentId === studentId)
    return row ? { ...row } : null
  }

  findAny(id: string): BrainDumpRow | null {
    const row = this.rows.find((item) => item.id === id)
    return row ? { ...row } : null
  }

  list(studentId: string): BrainDumpRow[] {
    return this.rows
      .filter((item) => item.studentId === studentId)
      .sort((left, right) => (left.createdAt < right.createdAt ? 1 : left.createdAt > right.createdAt ? -1 : right.id.localeCompare(left.id)))
      .map((item) => ({ ...item }))
  }
}

function notesPort(saved: string[] = [], removed: string[] = []): NotePort & { fail: boolean } {
  const port = {
    fail: false,
    async save(_studentId: string, text: string) {
      if (port.fail) return { ok: false as const, message: NOTE_FAILED }
      const documentId = `note-${saved.length + 1}`
      saved.push(text)
      return { ok: true as const, documentId }
    },
    async remove(_studentId: string, documentId: string) {
      removed.push(documentId)
    },
  }
  return port
}

describe('brain dump service', () => {
  it('does not keep a thought when saving it as a note fails', async () => {
    const repository = new MemoryBrainDumpRepository()
    const notes = notesPort()
    notes.fail = true
    const service = createBrainDumpService(repository, notes, () => NOW)
    await assert.rejects(
      () => service.create(ADA, { text: 'remember this', bucket: 'note' }),
      (error: unknown) => error instanceof BrainDumpError && error.status === 400 && error.message === NOTE_FAILED,
    )
    assert.equal(repository.rows.length, 0)
  })

  it('stores a note id, then drops that file if the row cannot be updated', async () => {
    const repository = new MemoryBrainDumpRepository()
    const removed: string[] = []
    const notes = notesPort([], removed)
    const service = createBrainDumpService(repository, notes, () => NOW)
    const created = await service.create(ADA, { text: 'remember this' })
    repository.failUpdate = true
    await assert.rejects(
      () => service.update(ADA, created.id, { bucket: 'note' }),
      (error: unknown) => error instanceof BrainDumpError && error.status === 404,
    )
    assert.deepEqual(removed, ['note-1'])
    assert.equal(repository.rows[0]?.bucket, 'inbox')
    assert.equal(repository.rows[0]?.noteDocumentId, null)
  })

  it('clears done when a task leaves the task list and remembers trash undo', async () => {
    const repository = new MemoryBrainDumpRepository()
    const service = createBrainDumpService(repository, notesPort(), () => NOW)
    const created = await service.create(ADA, { text: 'revise chapter 2', bucket: 'task', done: true })
    assert.equal(created.done, true)
    const discarded = await service.update(ADA, created.id, { bucket: 'discarded' })
    assert.equal(discarded.bucket, 'discarded')
    assert.equal(discarded.done, false)
    assert.equal(discarded.discardedFrom, 'task')
    const restored = await service.update(ADA, created.id, { bucket: 'task' })
    assert.equal(restored.bucket, 'task')
    assert.equal(restored.discardedFrom, null)
    await assert.rejects(
      () => service.update(GRACE, created.id, { text: 'stolen' }),
      (error: unknown) => error instanceof BrainDumpError && error.status === 404,
    )
    assert.equal(repository.find(ADA, created.id)?.body, 'revise chapter 2')
  })

  it('keeps a newer device copy and leaves a newer account row unchanged', async () => {
    const repository = new MemoryBrainDumpRepository()
    const service = createBrainDumpService(repository, notesPort(), () => NOW)
    const id = '00000000-0000-4000-8000-0000000000c1'
    const created = await service.create(ADA, { id, text: 'first', createdAt: '2026-11-18T21:00:00.000Z' })
    assert.equal(created.kept, false)
    assert.equal(created.text, 'first')

    const newer = await service.create(ADA, {
      id,
      text: 'edited on this device',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:20:00.000Z',
    })
    assert.equal(newer.kept, false)
    assert.equal(newer.text, 'edited on this device')
    assert.equal(repository.find(ADA, id)?.body, 'edited on this device')

    const older = await service.create(ADA, {
      id,
      text: 'stale device copy',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:10:00.000Z',
    })
    assert.equal(older.kept, true)
    assert.equal(older.text, 'edited on this device')
    assert.equal(repository.find(ADA, id)?.body, 'edited on this device')

    await assert.rejects(
      () => service.create(GRACE, { id, text: 'not yours', updatedAt: '2026-11-18T21:24:00.000Z' }),
      (error: unknown) => error instanceof BrainDumpError && error.status === 409,
    )
  })
})
