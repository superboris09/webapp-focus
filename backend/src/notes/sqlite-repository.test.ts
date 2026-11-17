import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'

import type { NoteDocument } from './domain.js'
import { resetLibreOfficeGate } from './libreoffice.js'
import { openNotesService } from './service.js'
import { SqliteNoteRepository } from './sqlite-repository.js'
import { SqliteStudyTimeRepository } from '../planning/sqlite-study-repository.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'

const STUDENT = '00000000-0000-4000-8000-0000000000c1'
const OTHER = '00000000-0000-4000-8000-0000000000c2'
const DOCUMENT = '00000000-0000-4000-8000-0000000000d1'
const ORPHAN = '00000000-0000-4000-8000-0000000000d2'

function note(id = DOCUMENT, studentId = STUDENT): NoteDocument {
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

describe('sqlite note repository', () => {
  const directories: string[] = []

  afterEach(async () => {
    resetLibreOfficeGate()
    await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('isolates rows by student and hides a soft delete', async () => {
    const db = await openMigrated()
    try {
      insertAccount(db, STUDENT, 'ada')
      insertAccount(db, OTHER, 'grace')
      const repository = new SqliteNoteRepository(db)
      const owned = note()
      await repository.insert(owned)
      assert.equal((await repository.get(OTHER, owned.id))?.id, undefined)
      assert.deepEqual(await repository.list(OTHER), [])
      assert.equal(
        await repository.update(OTHER, owned.id, {
          status: 'ready',
          pageCount: 2,
          thumbAvailable: true,
          previewPdfAvailable: false,
          previewSource: 'pdf',
          updatedAt: '2026-11-11T08:00:00.000Z',
        }),
        null,
      )
      assert.equal((await repository.get(STUDENT, owned.id))?.status, 'processing')
      const removed = await repository.softDelete(STUDENT, owned.id, '2026-11-11T09:00:00.000Z')
      assert.equal(removed?.deletedAt, '2026-11-11T09:00:00.000Z')
      assert.equal(await repository.get(STUDENT, owned.id), null)
      assert.deepEqual(await repository.list(STUDENT), [])
    } finally {
      db.close()
    }
  })

  it('keeps an uploaded file across a reopen and deletes only real orphans', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'notes-sqlite-restart-'))
    directories.push(directory)
    const dbPath = join(directory, 'app.db')
    const notesRoot = join(directory, 'notes')
    const first = openSqliteDatabase(dbPath)
    migrate(first, migrationsDirectory)
    insertAccount(first, STUDENT, 'ada')
    await new SqliteNoteRepository(first).insert(note())
    await writeOriginal(notesRoot, STUDENT, DOCUMENT, 'kept')
    await writeOriginal(notesRoot, OTHER, ORPHAN, 'orphan')
    first.close()

    const second = openSqliteDatabase(dbPath)
    try {
      const reopened = new SqliteNoteRepository(second)
      const service = openNotesService({
        rootDir: notesRoot,
        repository: reopened,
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
      await service.prepare({ NOTES_ORPHAN_SWEEP: '1' }, async () => {
        const error = new Error('missing') as NodeJS.ErrnoException
        error.code = 'ENOENT'
        throw error
      })
      const saved = await reopened.get(STUDENT, DOCUMENT)
      assert.equal(saved?.originalName, 'lecture.pdf')
      assert.equal(saved?.status, 'processing')
      assert.equal(await readFile(join(notesRoot, STUDENT, DOCUMENT, 'original.pdf'), 'utf8'), 'kept')
      assert.equal(existsSync(join(notesRoot, OTHER, ORPHAN)), false)
      assert.equal(existsSync(join(notesRoot, OTHER)), false)
    } finally {
      second.close()
    }
  })

  it('keeps topics, progress, and share links across a restart and hides them from another student', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'notes-sqlite-library-'))
    directories.push(directory)
    const dbPath = join(directory, 'app.db')
    const first = openSqliteDatabase(dbPath)
    const applied = migrate(first, migrationsDirectory)
    assert.equal(applied.includes('0005_note_library'), true)
    assert.deepEqual(migrate(first, migrationsDirectory), [])
    insertAccount(first, STUDENT, 'ada')
    insertAccount(first, OTHER, 'grace')
    const repository = new SqliteNoteRepository(first)
    const topicId = '00000000-0000-4000-8000-0000000000e1'
    await repository.insertTopic({
      id: topicId,
      studentId: STUDENT,
      name: 'Biology',
      sortOrder: 0,
      createdAt: '2026-11-11T07:00:00.000Z',
      updatedAt: '2026-11-11T07:00:00.000Z',
    })
    const owned = note()
    owned.topicId = topicId
    await repository.insert(owned)
    await repository.saveProgress({
      studentId: STUDENT,
      documentId: owned.id,
      percent: 75,
      maxPercent: 75,
      page: 9,
      pageCount: 12,
      scrollRatio: null,
    })
    await repository.insertShare({
      tokenHash: 'hashed-token',
      studentId: STUDENT,
      documentId: owned.id,
      expiresAt: '2026-11-18T07:00:00.000Z',
      createdAt: '2026-11-11T07:00:00.000Z',
      revokedAt: null,
    })
    assert.equal(await repository.getTopic(OTHER, topicId), null)
    assert.equal(await repository.getProgress(OTHER, owned.id), null)
    assert.equal(await repository.get(OTHER, owned.id), null)
    assert.equal(await repository.revokeShares(OTHER, owned.id, '2026-11-11T08:00:00.000Z'), 0)
    assert.equal((await repository.getShareByHash('hashed-token'))?.documentId, owned.id)
    const study = new SqliteStudyTimeRepository(first)
    await study.save({
      studentId: STUDENT,
      documentId: owned.id,
      sliceId: '00000000-0000-4000-8000-0000000000f1',
      createdAt: '2026-11-11T07:00:00.000Z',
      updatedAt: '2026-11-11T07:00:00.000Z',
      seconds: 90,
    })
    first.close()

    const second = openSqliteDatabase(dbPath)
    try {
      assert.deepEqual(migrate(second, migrationsDirectory), [])
      const reopened = new SqliteNoteRepository(second)
      assert.equal((await reopened.getTopic(STUDENT, topicId))?.name, 'Biology')
      assert.equal((await reopened.get(STUDENT, DOCUMENT))?.topicId, topicId)
      assert.equal((await reopened.getProgress(STUDENT, DOCUMENT))?.maxPercent, 75)
      assert.equal((await reopened.getShareByHash('hashed-token'))?.studentId, STUDENT)
      assert.equal(
        (await new SqliteStudyTimeRepository(second).get(STUDENT, '00000000-0000-4000-8000-0000000000f1'))?.seconds,
        90,
      )
      assert.equal(await new SqliteStudyTimeRepository(second).get(OTHER, '00000000-0000-4000-8000-0000000000f1'), null)
      assert.equal(await reopened.getTopic(OTHER, topicId), null)
      assert.deepEqual(await reopened.list(OTHER), [])
      const removed = await reopened.deleteTopic(STUDENT, topicId, '2026-11-11T09:00:00.000Z')
      assert.equal(removed?.movedDocumentCount, 1)
      assert.equal((await reopened.get(STUDENT, DOCUMENT))?.topicId, null)
    } finally {
      second.close()
    }
  })

  async function openMigrated(): Promise<SqliteDatabase> {
    const directory = await mkdtemp(join(tmpdir(), 'notes-sqlite-'))
    directories.push(directory)
    const db = openSqliteDatabase(join(directory, 'app.db'))
    migrate(db, migrationsDirectory)
    return db
  }
})

function insertAccount(db: SqliteDatabase, id: string, name: string): void {
  db.run(
    `INSERT INTO accounts (
       id, username, username_key, email, email_key, password_hash, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, name, name, `${name}@example.com`, `${name}@example.com`, 'scrypt$s$k', '2026-11-11T07:00:00.000Z'],
  )
}

async function writeOriginal(root: string, studentId: string, documentId: string, body: string): Promise<void> {
  const dir = join(root, studentId, documentId)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'original.pdf'), body)
}
