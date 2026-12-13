import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { NoteDocument } from './domain.js'
import { MemoryNoteRepository } from './repository.js'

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

  it('keeps topics, progress, and share links inside the owning student', async () => {
    const repository = new MemoryNoteRepository()
    const owned = document(A, '00000000-0000-4000-8000-0000000000c3')
    await repository.insert(owned)
    await repository.insertTopic({
      id: '00000000-0000-4000-8000-0000000000d1',
      studentId: A,
      name: 'Biology',
      sortOrder: 0,
      createdAt: '2026-11-11T07:00:00.000Z',
      updatedAt: '2026-11-11T07:00:00.000Z',
    })
    await repository.saveProgress({
      studentId: A,
      documentId: owned.id,
      percent: 10,
      maxPercent: 10,
      page: 1,
      pageCount: 4,
      scrollRatio: null,
    })
    await repository.insertShare({
      tokenHash: 'hash-a',
      studentId: A,
      documentId: owned.id,
      expiresAt: '2026-11-18T07:00:00.000Z',
      createdAt: '2026-11-11T07:00:00.000Z',
      revokedAt: null,
    })

    const topicId = '00000000-0000-4000-8000-0000000000d1'
    await repository.setDocumentTopic(A, owned.id, topicId, '2026-11-11T07:30:00.000Z')

    assert.equal(await repository.getTopic(B, topicId), null)
    assert.deepEqual(await repository.listTopics(B), [])
    assert.equal(await repository.getProgress(B, owned.id), null)
    assert.equal(await repository.revokeShares(B, owned.id, '2026-11-11T08:00:00.000Z'), 0)
    assert.equal((await repository.getShareByHash('hash-a'))?.documentId, owned.id)
    assert.equal(await repository.getShareByHash('not-the-hash'), null)
    assert.equal(await repository.deleteTopic(B, topicId, '2026-11-11T08:00:00.000Z'), null)
    assert.equal((await repository.get(A, owned.id))?.topicId, topicId)

    const removed = await repository.deleteTopic(A, topicId, '2026-11-11T09:00:00.000Z')
    assert.equal(removed?.movedDocumentCount, 1)
    assert.equal((await repository.get(A, owned.id))?.topicId, null)
    assert.equal(await repository.getTopic(A, topicId), null)
  })
})
