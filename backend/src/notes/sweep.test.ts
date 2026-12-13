import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { PathSafetyError, type NoteDocument } from './domain.js'
import { MemoryNoteRepository } from './repository.js'
import { resetLibreOfficeGate } from './libreoffice.js'
import { openNotesService } from './service.js'
import { removeDocumentDir } from './storage.js'
import { deleteNoteDocument, orphanSweepEnabled, sweepOrphanFolders } from './sweep.js'

const STUDENT = '00000000-0000-4000-8000-0000000000a1'
const KEPT = '00000000-0000-4000-8000-0000000000b1'
const ORPHAN_DOC = '00000000-0000-4000-8000-0000000000b2'
const ORPHAN_STUDENT = '00000000-0000-4000-8000-0000000000a2'
const LINKED = '00000000-0000-4000-8000-0000000000a3'

function row(studentId: string, id: string): NoteDocument {
  return {
    id,
    studentId,
    topicId: null,
    originalName: 'lecture.pdf',
    storedName: 'original.pdf',
    ext: 'pdf',
    mime: 'application/pdf',
    sizeBytes: 8,
    checksumSha256: 'abc',
    status: 'ready',
    pageCount: 1,
    thumbAvailable: false,
    previewPdfAvailable: false,
    previewSource: 'pdf',
    createdAt: '2026-11-11T07:00:00.000Z',
    updatedAt: '2026-11-11T07:00:00.000Z',
    deletedAt: null,
  }
}

describe('orphan sweep', () => {
  const roots: string[] = []

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('removes folders with no live row, keeps folders that have one, and drops empty student directories', async () => {
    const root = await makeRoot()
    const repository = new MemoryNoteRepository()
    await repository.insert(row(STUDENT, KEPT))
    await writeDoc(root, STUDENT, KEPT, 'kept')
    await writeDoc(root, STUDENT, ORPHAN_DOC, 'orphan')
    await writeDoc(root, ORPHAN_STUDENT, ORPHAN_DOC, 'other')
    await mkdir(join(root, '.incoming'), { recursive: true })
    await writeFile(join(root, '.incoming', 'scratch'), 'leave')

    await sweepOrphanFolders(root, repository)

    assert.equal(await readFile(join(root, STUDENT, KEPT, 'original.pdf'), 'utf8'), 'kept')
    assert.equal(existsSync(join(root, STUDENT, ORPHAN_DOC)), false)
    assert.equal(existsSync(join(root, ORPHAN_STUDENT)), false)
    assert.equal(await readFile(join(root, '.incoming', 'scratch'), 'utf8'), 'leave')
  })

  it('hides a document as soon as it is deleted and retries a failed unlink on the next sweep', async () => {
    const root = await makeRoot()
    const repository = new MemoryNoteRepository()
    await repository.insert(row(STUDENT, KEPT))
    await writeDoc(root, STUDENT, KEPT, 'body')
    const logs: string[] = []
    const original = console.error
    console.error = (...args: unknown[]) => {
      logs.push(args.map(String).join(' '))
    }
    try {
      const deleted = await deleteNoteDocument({
        rootDir: root,
        repository,
        studentId: STUDENT,
        documentId: KEPT,
        now: () => new Date('2026-11-11T08:00:00.000Z'),
        unlink: async () => {
          assert.equal(await repository.get(STUDENT, KEPT), null)
          throw new Error('disk full')
        },
      })
      assert.equal(deleted, true)
      assert.equal(await repository.get(STUDENT, KEPT), null)
      assert.equal(await readFile(join(root, STUDENT, KEPT, 'original.pdf'), 'utf8'), 'body')
      assert.equal(logs.some((line) => line.includes(`notes unlink failed document ${KEPT}`)), true)

      await sweepOrphanFolders(root, repository)
      assert.equal(existsSync(join(root, STUDENT, KEPT)), false)
      assert.equal(existsSync(join(root, STUDENT)), false)
    } finally {
      console.error = original
    }
  })

  it('rejects a path that would leave the notes root and does not follow a symlink', async () => {
    const parent = await makeRoot()
    const root = join(parent, 'notes')
    await mkdir(root)
    const sentinel = join(parent, 'sentinel.txt')
    await writeFile(sentinel, 'keep')
    const outside = await mkdtemp(join(tmpdir(), 'focus-notes-outside-'))
    roots.push(outside)
    await writeFile(join(outside, 'secret.txt'), 'secret')
    await symlink(outside, join(root, LINKED), process.platform === 'win32' ? 'junction' : 'dir')

    await assert.rejects(() => removeDocumentDir(root, '..', KEPT), PathSafetyError)
    await assert.rejects(
      () =>
        deleteNoteDocument({
          rootDir: root,
          repository: new MemoryNoteRepository(),
          studentId: '../etc',
          documentId: KEPT,
          now: () => new Date(),
        }),
      PathSafetyError,
    )
    await sweepOrphanFolders(root, new MemoryNoteRepository())

    assert.equal(await readFile(sentinel, 'utf8'), 'keep')
    assert.equal(await readFile(join(outside, 'secret.txt'), 'utf8'), 'secret')
    assert.equal(existsSync(join(root, LINKED)), true)
  })

  it('leaves files in place when NOTES_ORPHAN_SWEEP is off', async () => {
    assert.equal(orphanSweepEnabled({}), true)
    assert.equal(orphanSweepEnabled({ NOTES_ORPHAN_SWEEP: '0' }), false)
    assert.equal(orphanSweepEnabled({ NOTES_ORPHAN_SWEEP: 'off' }), false)
    const root = await makeRoot()
    await writeDoc(root, ORPHAN_STUDENT, ORPHAN_DOC, 'stay')
    const service = openNotesService({
      rootDir: root,
      tools: {
        async pdfToPng() {
          throw new Error('unused')
        },
        async officeToPdf() {
          throw new Error('unused')
        },
        async rasterToPng() {
          throw new Error('unused')
        },
      },
    })
    await service.prepare({ NOTES_ORPHAN_SWEEP: '0' }, missingBinary)
    assert.equal(await readFile(join(root, ORPHAN_STUDENT, ORPHAN_DOC, 'original.pdf'), 'utf8'), 'stay')
    await service.prepare({ NOTES_ORPHAN_SWEEP: '1' }, missingBinary)
    assert.equal(existsSync(join(root, ORPHAN_STUDENT)), false)
    resetLibreOfficeGate()
  })

  async function makeRoot(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'focus-notes-sweep-'))
    roots.push(root)
    return root
  }
})

async function writeDoc(root: string, studentId: string, documentId: string, body: string): Promise<void> {
  const dir = join(root, studentId, documentId)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'original.pdf'), body)
}

function missingBinary(): never {
  const error = new Error('missing') as NodeJS.ErrnoException
  error.code = 'ENOENT'
  throw error
}
