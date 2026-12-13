import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, describe, it } from 'node:test'

import {
  displayNameFromFilename,
  MAX_DISPLAY_NAME_CHARS,
  MAX_FILE_BYTES,
  MAX_FILES_PER_REQUEST,
  QUOTA_BYTES,
  extensionFromFilename,
} from './domain.js'
import { MemoryNoteRepository } from './repository.js'
import { openNotesService, type NotesService } from './service.js'
import { usageBytes } from './storage.js'
import {
  pdfBytes,
  pngBytes,
  recordingTools,
  sha256,
  STUDENT_A,
  STUDENT_B,
  uploadParts,
} from './test-support.js'

describe('note uploads', () => {
  let root = ''
  const roots: string[] = []
  const services: NotesService[] = []

  afterEach(async () => {
    await Promise.all(services.splice(0).map((service) => service.whenIdle()))
    await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('keeps the agreed limits', () => {
    assert.equal(MAX_FILE_BYTES, 25 * 1024 * 1024)
    assert.equal(MAX_FILES_PER_REQUEST, 20)
    assert.equal(QUOTA_BYTES, 1024 * 1024 * 1024)
    assert.equal(extensionFromFilename('../../etc/passwd.pdf'), 'pdf')
    assert.equal(extensionFromFilename('virus.exe'), null)
  })

  it('stores an allowlisted file under uuid paths and reports per-file errors', async () => {
    const { service, repository } = await open()
    const topicId = '00000000-0000-4000-8000-0000000000cc'
    await repository.insertTopic({
      id: topicId,
      studentId: STUDENT_A,
      name: 'Biology',
      sortOrder: 0,
      createdAt: '2026-11-11T07:00:00.000Z',
      updatedAt: '2026-11-11T07:00:00.000Z',
    })
    const body = pdfBytes('lecture')
    const result = await uploadParts(service, STUDENT_A, [
      { kind: 'field', name: 'topicId', value: topicId },
      { kind: 'file', filename: '../../Lecture Notes.PDF', content: body, mime: 'application/x-msdownload' },
      { kind: 'file', filename: 'virus.exe', content: Buffer.from('MZ') },
      { kind: 'file', filename: 'fake.pdf', content: Buffer.from([0x50, 0x4b, 0x03, 0x04]) },
    ])
    assert.equal(result.status, 201)
    if (result.status !== 201) return
    assert.equal(result.body.documents.length, 1)
    assert.deepEqual(
      result.body.errors.map((error) => error.error),
      ['unsupported_type', 'unsupported_type'],
    )
    const document = result.body.documents[0]
    assert.ok(document)
    assert.equal(document.status, 'processing')
    assert.equal(document.name, 'Lecture Notes.PDF')
    assert.equal(document.ext, 'pdf')
    assert.equal(document.mime, 'application/pdf')
    assert.equal(document.topicId, '00000000-0000-4000-8000-0000000000cc')
    assert.equal(document.sizeBytes, body.length)
    assert.deepEqual(document.progress, {
      percent: 0,
      maxPercent: 0,
      page: null,
      pageCount: null,
      scrollRatio: null,
    })

    const stored = await repository.get(STUDENT_A, document.id)
    assert.equal(stored?.checksumSha256, sha256(body))
    assert.equal(stored?.storedName, 'original.pdf')
    const dir = join(root, STUDENT_A, document.id)
    assert.deepEqual(await readdir(dir), ['original.pdf'])
    assert.equal((await readFile(join(dir, 'original.pdf'))).equals(body), true)
    const other = await service.getDocument(STUDENT_B, document.id)
    assert.equal(other, null)
  })

  it('rejects a topic owned by someone else', async () => {
    const { service, repository } = await open()
    const topicId = '00000000-0000-4000-8000-0000000000cd'
    await repository.insertTopic({
      id: topicId,
      studentId: STUDENT_B,
      name: 'Theirs',
      sortOrder: 0,
      createdAt: '2026-11-11T07:00:00.000Z',
      updatedAt: '2026-11-11T07:00:00.000Z',
    })
    const result = await uploadParts(service, STUDENT_A, [
      { kind: 'field', name: 'topicId', value: topicId },
      { kind: 'file', filename: 'lecture.pdf', content: pdfBytes('owned') },
    ])
    assert.equal(result.status, 400)
    assert.deepEqual(result.body, { error: 'invalid_body', message: 'Choose a topic from your library.' })
  })

  it('rejects the 21st file, a file over the size cap, and a file over the quota', async () => {
    const files = Array.from({ length: 21 }, (_item, index) => ({
      kind: 'file' as const,
      filename: `note-${index}.pdf`,
      content: pdfBytes(String(index)),
    }))
    const counted = await open()
    const tooMany = await uploadParts(counted.service, STUDENT_A, files)
    assert.equal(tooMany.status, 201)
    if (!('documents' in tooMany.body)) return
    assert.equal(tooMany.body.documents.length, 20)
    assert.deepEqual(tooMany.body.errors, [{ name: 'note-20.pdf', error: 'too_many_files' }])

    const sized = await open({ maxFileBytes: 32 })
    const tooLarge = await uploadParts(sized.service, STUDENT_A, [
      { kind: 'file', filename: 'big.pdf', content: Buffer.concat([pdfBytes(), Buffer.alloc(64, 0x20)]) },
      { kind: 'file', filename: 'small.pdf', content: pdfBytes('ok') },
    ])
    assert.equal(tooLarge.status, 201)
    if (!('documents' in tooLarge.body)) return
    assert.equal(tooLarge.body.documents.length, 1)
    assert.deepEqual(tooLarge.body.errors, [{ name: 'big.pdf', error: 'too_large' }])

    const capped = await open({ quotaBytes: 40 })
    const first = pdfBytes('12345678901234567890')
    const second = pdfBytes('abcdefghijklmnopqrstuvwxyz')
    const quota = await uploadParts(capped.service, STUDENT_A, [
      { kind: 'file', filename: 'one.pdf', content: first },
      { kind: 'file', filename: 'two.pdf', content: second },
    ])
    assert.equal(quota.status, 201)
    if (!('documents' in quota.body)) return
    assert.equal(quota.body.documents.length, 1)
    assert.deepEqual(quota.body.errors, [{ name: 'two.pdf', error: 'quota_exceeded' }])
    await capped.service.whenIdle()
    assert.equal(await usageBytes(root, STUDENT_A), first.length)
  })

  it('returns 400 when every file is rejected and when the form is not multipart', async () => {
    const { service } = await open()
    const rejected = await uploadParts(service, STUDENT_A, [
      { kind: 'file', filename: 'page.html', content: Buffer.from('<html></html>') },
    ])
    assert.equal(rejected.status, 400)
    assert.deepEqual(rejected.body, {
      documents: [],
      errors: [{ name: 'page.html', error: 'unsupported_type' }],
    })

    const invalid = await service.upload(
      STUDENT_A,
      { 'content-type': 'application/json' },
      Readable.from(Buffer.from('{}')),
    )
    assert.equal(invalid.status, 400)
    assert.deepEqual(invalid.body, { error: 'invalid_body', message: 'Upload must be multipart/form-data.' })

    const badTopic = await uploadParts(service, STUDENT_A, [
      { kind: 'field', name: 'topicId', value: '../biology' },
      { kind: 'file', filename: 'note.pdf', content: pdfBytes() },
    ])
    assert.equal(badTopic.status, 400)
    assert.deepEqual(badTopic.body, { error: 'invalid_body', message: 'topicId must be a UUID.' })
    assert.equal(await usageBytes(root, STUDENT_A), 0)
  })

  it('drops a generated thumbnail that would exceed the quota and keeps the original', async () => {
    const bytes = pngBytes()
    const { service } = await open({ quotaBytes: bytes.length + 10 })
    const created = await uploadParts(service, STUDENT_A, [{ kind: 'file', filename: 'scan.png', content: bytes }])
    assert.equal(created.status, 201)
    await service.whenIdle()
    const saved = await service.getDocument(STUDENT_A, created.status === 201 ? created.body.documents[0]?.id ?? '' : '')
    assert.equal(saved?.status, 'preview_failed')
    assert.equal(await usageBytes(root, STUDENT_A), bytes.length)
    const again = await uploadParts(service, STUDENT_A, [{ kind: 'file', filename: 'more.png', content: pngBytes() }])
    if (!('errors' in again.body)) return
    assert.deepEqual(again.body.errors, [{ name: 'more.png', error: 'quota_exceeded' }])
  })

  it('rejects an image whose pixels would not fit before storing it', async () => {
    const { service, repository } = await open()
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(100_000, 0)
    ihdr.writeUInt32BE(100_000, 4)
    ihdr[8] = 8
    ihdr[9] = 6
    const chunk = Buffer.alloc(8 + 13)
    chunk.writeUInt32BE(13, 0)
    chunk.write('IHDR', 4, 'ascii')
    ihdr.copy(chunk, 8)
    const bomb = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk])
    const result = await uploadParts(service, STUDENT_A, [{ kind: 'file', filename: 'bomb.png', content: bomb }])
    assert.equal(result.status, 400)
    if (!('errors' in result.body)) return
    assert.deepEqual(result.body.errors, [{ name: 'bomb.png', error: 'image_too_large' }])
    assert.deepEqual(result.body.documents, [])
    assert.equal((await repository.list(STUDENT_A)).length, 0)
  })

  it('truncates a display name at 255 characters and still ignores it as a path', () => {
    const name = `${'a'.repeat(300)}.pdf`
    assert.equal(extensionFromFilename(name), 'pdf')
    assert.equal([...displayNameFromFilename(name, 'pdf')].length, MAX_DISPLAY_NAME_CHARS)
    assert.equal(displayNameFromFilename('../../etc/passwd.pdf', 'pdf').includes('/'), false)
  })

  async function open(options: { quotaBytes?: number; maxFileBytes?: number } = {}): Promise<{
    service: NotesService
    repository: MemoryNoteRepository
  }> {
    root = await mkdtemp(join(tmpdir(), 'focus-notes-upload-'))
    roots.push(root)
    const repository = new MemoryNoteRepository()
    const service = openNotesService({
      rootDir: root,
      repository,
      tools: recordingTools(),
      ...(options.quotaBytes !== undefined ? { quotaBytes: options.quotaBytes } : {}),
      ...(options.maxFileBytes !== undefined ? { maxFileBytes: options.maxFileBytes } : {}),
    })
    services.push(service)
    return { service, repository }
  }
})
