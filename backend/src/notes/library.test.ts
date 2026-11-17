import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { SHARE_TTL_MS } from './domain.js'
import { hashShareToken } from './library.js'
import { MemoryNoteRepository } from './repository.js'
import { openNotesService } from './service.js'
import { pdfBytes, recordingTools, STUDENT_A, uploadParts } from './test-support.js'

describe('notes library', () => {
  const roots: string[] = []

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('keeps a high-water progress mark and stores share tokens only as a hash', async () => {
    let clock = new Date('2026-11-11T08:00:00.000Z')
    const root = await mkdtemp(join(tmpdir(), 'focus-notes-library-'))
    roots.push(root)
    const repository = new MemoryNoteRepository()
    const service = openNotesService({
      rootDir: root,
      repository,
      tools: recordingTools(),
      now: () => clock,
    })
    const uploaded = await uploadParts(service, STUDENT_A, [{ kind: 'file', filename: 'lecture.pdf', content: pdfBytes('library') }])
    assert.equal(uploaded.status, 201)
    if (uploaded.status !== 201) return
    const id = uploaded.body.documents[0]?.id
    assert.equal(typeof id, 'string')
    if (!id) return

    const halfway = await service.saveProgress(STUDENT_A, id, { page: null, pageCount: null, scrollRatio: 0.5 })
    assert.equal(halfway.ok, true)
    if (!halfway.ok) return
    assert.equal(halfway.value.percent, 50)
    assert.equal(halfway.value.maxPercent, 50)

    const paged = await service.saveProgress(STUDENT_A, id, { page: 9, pageCount: 12, scrollRatio: null })
    assert.equal(paged.ok, true)
    if (!paged.ok) return
    assert.equal(paged.value.percent, 75)
    assert.equal(paged.value.maxPercent, 75)

    const back = await service.saveProgress(STUDENT_A, id, { page: 1, pageCount: 12, scrollRatio: null })
    assert.equal(back.ok, true)
    if (!back.ok) return
    assert.equal(back.value.percent, 8)
    assert.equal(back.value.maxPercent, 75)

    const opened = await service.getDocument(STUDENT_A, id)
    assert.equal(opened?.progress.maxPercent, 75)
    assert.equal(opened?.progress.percent, 8)

    const image = await service.saveProgress(STUDENT_A, id, { page: 1, pageCount: 1, scrollRatio: null })
    assert.equal(image.ok, true)
    if (!image.ok) return
    assert.equal(image.value.percent, 100)
    assert.equal(image.value.maxPercent, 100)

    const created = await service.createShare(STUDENT_A, id)
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.value.token.length, 43)
    assert.equal(await repository.getShareByHash(created.value.token), null)
    assert.equal((await repository.getShareByHash(hashShareToken(created.value.token)))?.documentId, id)
    const shared = await service.readShare(created.value.token)
    assert.equal(shared?.document.name, 'lecture.pdf')
    assert.equal(shared?.expiresAt, new Date(clock.getTime() + SHARE_TTL_MS).toISOString())

    clock = new Date(clock.getTime() + SHARE_TTL_MS)
    assert.equal(await service.readShare(created.value.token), null)
    assert.equal(await service.readSharedFile(created.value.token, 'original'), null)
    await service.whenIdle()
  })

  it('moves notes out of a deleted topic and drops their share links when the note is deleted', async () => {
    const root = await mkdtemp(join(tmpdir(), 'focus-notes-topic-'))
    roots.push(root)
    const service = openNotesService({ rootDir: root, repository: new MemoryNoteRepository(), tools: recordingTools() })
    const topic = await service.createTopic(STUDENT_A, { name: '  Biology  ' })
    assert.equal(topic.ok, true)
    if (!topic.ok) return
    assert.equal(topic.value.name, 'Biology')
    assert.equal(topic.value.documentCount, 0)

    const uploaded = await uploadParts(service, STUDENT_A, [
      { kind: 'field', name: 'topicId', value: topic.value.id },
      { kind: 'file', filename: 'lecture.pdf', content: pdfBytes('topic') },
    ])
    assert.equal(uploaded.status, 201)
    if (uploaded.status !== 201) return
    const id = uploaded.body.documents[0]?.id
    assert.equal(typeof id, 'string')
    if (!id) return
    assert.equal(uploaded.body.documents[0]?.topicId, topic.value.id)

    const share = await service.createShare(STUDENT_A, id)
    assert.equal(share.ok, true)
    if (!share.ok) return
    const removed = await service.deleteTopic(STUDENT_A, topic.value.id)
    assert.equal(removed.ok, true)
    if (!removed.ok) return
    assert.equal(removed.value.movedDocumentCount, 1)
    assert.equal((await service.getDocument(STUDENT_A, id))?.topicId, null)
    assert.equal((await service.readShare(share.value.token))?.document.name, 'lecture.pdf')

    assert.equal(await service.deleteDocument(STUDENT_A, id), true)
    assert.equal(await service.getDocument(STUDENT_A, id), null)
    assert.equal(await service.readShare(share.value.token), null)
    await service.whenIdle()
  })
})
