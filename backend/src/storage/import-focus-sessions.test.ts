import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { SqliteAccountRepository } from '../identity/sqlite-repository.js'
import type { FocusSessionRepository } from '../planning/repository.js'
import { SqliteFocusSessionRepository } from '../planning/sqlite-repository.js'
import { importLegacyFocusSessions } from './import-focus-sessions.js'
import { migrate } from './migrate.js'
import { migrationsDirectory } from './paths.js'
import { openSqliteDatabase, type SqliteDatabase } from './sqlite.js'

function withDatabase(run: (db: SqliteDatabase, directory: string) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'import-focus-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    migrate(db, migrationsDirectory)
    run(db, directory)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

function legacyRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'session-1',
    mode: 'work',
    durationSeconds: 30,
    startedAt: '2026-06-01T00:00:00.000Z',
    status: 'running',
    stoppedAt: null,
    elapsedSeconds: null,
    studentId: null,
    ...overrides,
  }
}

function writeLegacy(directory: string, sessions: Record<string, unknown>[]): string {
  const filePath = join(directory, 'focus-sessions.json')
  writeFileSync(filePath, JSON.stringify({ version: 1, sessions }))
  return filePath
}

describe('legacy focus session import', () => {
  it('imports rows once, renames the file, and does not insert them again', () => {
    withDatabase((db, directory) => {
      new SqliteAccountRepository(db).insert({
        id: 'student-1',
        username: 'Ada',
        usernameKey: 'ada',
        email: 'ada@example.com',
        emailKey: 'ada@example.com',
        emailVerified: false,
        passwordHash: 'scrypt$s$k',
        createdAt: '2026-06-01T00:00:00.000Z',
        isGuest: false,
        lastActiveAt: null,
        expiresAt: null,
      })
      const filePath = writeLegacy(directory, [
        legacyRow({ id: 'anon-1', studentId: null }),
        legacyRow({
          id: 'owned-1',
          mode: 'pause',
          durationSeconds: 359999,
          status: 'stopped',
          stoppedAt: '2026-06-01T00:00:05.000Z',
          elapsedSeconds: 5,
          studentId: 'student-1',
        }),
      ])
      const repo = new SqliteFocusSessionRepository(db)
      const first = importLegacyFocusSessions(repo, db, filePath)
      assert.deepEqual(first, { imported: 2, renamed: true })
      assert.equal(existsSync(filePath), false)
      const archived = `${filePath}.imported`
      assert.equal(existsSync(archived), true)
      assert.equal(repo.count(), 2)
      assert.equal(repo.findById('owned-1')?.mode, 'pause')
      assert.equal(repo.findById('owned-1')?.elapsedSeconds, 5)

      const second = importLegacyFocusSessions(repo, db, filePath)
      assert.deepEqual(second, { imported: 0, renamed: false })
      assert.equal(repo.count(), 2)

      writeFileSync(filePath, readFileSync(archived))
      const third = importLegacyFocusSessions(repo, db, filePath)
      assert.deepEqual(third, { imported: 0, renamed: false })
      assert.equal(existsSync(filePath), true)
      assert.equal(repo.count(), 2)
    })
  })

  it('keeps a legacy student id that has no account and can still stop that session', () => {
    withDatabase((db, directory) => {
      const filePath = writeLegacy(directory, [legacyRow({ id: 'orphan-1', studentId: 'missing-student' })])
      const repo = new SqliteFocusSessionRepository(db)
      assert.deepEqual(importLegacyFocusSessions(repo, db, filePath), { imported: 1, renamed: true })
      assert.equal(db.get('PRAGMA foreign_keys')?.foreign_keys, 1)
      assert.equal(repo.markStopped('orphan-1', '2026-06-01T00:00:04.000Z', 4), 1)
      const stopped = repo.findById('orphan-1')
      assert.equal(stopped?.status, 'stopped')
      assert.equal(stopped?.elapsedSeconds, 4)
      assert.equal(stopped?.studentId, 'missing-student')
    })
  })

  it('renames an empty document and leaves a missing file alone', () => {
    withDatabase((db, directory) => {
      const filePath = writeLegacy(directory, [])
      const repo = new SqliteFocusSessionRepository(db)
      assert.deepEqual(importLegacyFocusSessions(repo, db, filePath), { imported: 0, renamed: true })
      assert.equal(existsSync(`${filePath}.imported`), true)
      assert.deepEqual(importLegacyFocusSessions(repo, db, join(directory, 'absent.json')), {
        imported: 0,
        renamed: false,
      })
    })
  })

  it('does not rename the file when the document or the write fails', () => {
    withDatabase((db, directory) => {
      const corrupt = join(directory, 'focus-sessions.json')
      writeFileSync(corrupt, '{')
      const repo = new SqliteFocusSessionRepository(db)
      assert.throws(() => importLegacyFocusSessions(repo, db, corrupt), /focus session file is invalid/)
      assert.equal(existsSync(corrupt), true)
      assert.equal(existsSync(`${corrupt}.imported`), false)
      assert.equal(repo.count(), 0)

      const duplicate = writeLegacy(directory, [legacyRow({ id: 'same' }), legacyRow({ id: 'same' })])
      assert.throws(() => importLegacyFocusSessions(repo, db, duplicate), /focus session file is invalid/)
      assert.equal(existsSync(duplicate), true)

      const failing = writeLegacy(directory, [legacyRow({ id: 'will-fail' })])
      const boom: FocusSessionRepository = {
        transaction: (fn) => repo.transaction(fn),
        insert: (row) => repo.insert(row),
        upsert: () => {
          throw new Error('boom')
        },
        markStopped: (id, stoppedAt, elapsedSeconds) => repo.markStopped(id, stoppedAt, elapsedSeconds),
        markContinued: (id, durationSeconds) => repo.markContinued(id, durationSeconds),
        setPageTrack: (id, pageTrack) => repo.setPageTrack(id, pageTrack),
        findById: (id) => repo.findById(id),
        listByStudentSince: (studentId, startedAtInclusive) => repo.listByStudentSince(studentId, startedAtInclusive),
        listByStudent: (studentId) => repo.listByStudent(studentId),
        count: () => repo.count(),
        purgeCancellations: (nowIso) => repo.purgeCancellations(nowIso),
        findCancellation: (sessionId, capabilityHash, nowIso) => repo.findCancellation(sessionId, capabilityHash, nowIso),
        touchCancellation: (sessionId, capabilityHash, expiresAt) => repo.touchCancellation(sessionId, capabilityHash, expiresAt),
        insertCancellation: (row) => repo.insertCancellation(row),
        countRecentCancellationInserts: (sinceIso) => repo.countRecentCancellationInserts(sinceIso),
        countCancellationIds: (nowIso) => repo.countCancellationIds(nowIso),
        hasLiveCancellation: (sessionId, nowIso) => repo.hasLiveCancellation(sessionId, nowIso),
      }
      assert.throws(() => importLegacyFocusSessions(boom, db, failing), /boom/)
      assert.equal(existsSync(failing), true)
      assert.equal(repo.count(), 0)
      assert.equal(db.get('PRAGMA foreign_keys')?.foreign_keys, 1)
    })
  })

  it('refuses to replace an existing .imported archive', () => {
    withDatabase((db, directory) => {
      const filePath = writeLegacy(directory, [legacyRow()])
      writeFileSync(`${filePath}.imported`, 'already archived')
      const repo = new SqliteFocusSessionRepository(db)
      assert.throws(() => importLegacyFocusSessions(repo, db, filePath), /import archive/)
      assert.equal(readFileSync(`${filePath}.imported`, 'utf8'), 'already archived')
      assert.equal(repo.count(), 0)
    })
  })
})