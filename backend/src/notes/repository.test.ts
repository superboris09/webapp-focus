import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { NoteDocument } from './domain'
import { MemoryNoteRepository } from './repository'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'

function document(studentId: string, id: string): NoteDocument {
  return {
    id,
    studentId,
    topicId: null,
    originalName: 'lecture.pdf',
    storedName: 'original.pdf',
    ext: 'pdf',
    mime: 'application/pdf',
    sizeBytes: 12,
    checksumSha256: 'abc',
    status: 'processing',
    pageCount: null,
    thumbAvailable: false,
    previewPdfAvailable: false,
    previewSource: null,
    createdAt: '2026-11-11T07:00:00.000Z',
    updatedAt: '2026-11-11T07:00:00.000Z',
    deletedAt: null,
  }
}

describe('note repository isolation', () => {
  it('hides one student from another on read, update, list, and delete', async () => {
    const repository = new MemoryNoteRepository()
    const owned = document(A, '00000000-0000-4000-8000-0000000000c1')
    await repository.insert(owned)

    assert.equal((await repository.get(B, owned.id))?.id, undefined)
    assert.deepEqual(await repository.list(B), [])
    assert.equal(
      await repository.update(B, owned.id, {
        status: 'ready',
        pageCount: 1,
        thumbAvailable: true,
        previewPdfAvailable: false,
        previewSource: 'pdf',
        updatedAt: '2026-11-11T08:00:00.000Z',
      }),
      null,
    )
    assert.equal(await repository.softDelete(B, owned.id, '2026-11-11T09:00:00.000Z'), null)

    const unchanged = await repository.get(A, owned.id)
    assert.equal(unchanged?.status, 'processing')
    assert.equal(unchanged?.deletedAt, null)
    assert.equal(unchanged?.thumbAvailable, false)

    const removed = await repository.softDelete(A, owned.id, '2026-11-11T09:00:00.000Z')
    assert.equal(removed?.deletedAt, '2026-11-11T09:00:00.000Z')
    assert.equal(await repository.get(A, owned.id), null)
    assert.deepEqual(await repository.list(A), [])
  })

  it('returns a copy so a caller cannot mutate another read', async () => {
    const repository = new MemoryNoteRepository()
    const owned = document(A, '00000000-0000-4000-8000-0000000000c2')
    await repository.insert(owned)
    const first = await repository.get(A, owned.id)
    assert.ok(first)
    first.originalName = 'changed'
    assert.equal((await repository.get(A, owned.id))?.originalName, 'lecture.pdf')
  })
})
