import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { SqliteAccountRepository } from '../identity/sqlite-repository.js'
import type { AccountRecord } from '../identity/repository.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'
import type { FocusSessionRow } from './repository.js'
import { SqliteFocusSessionRepository } from './sqlite-repository.js'

const account: AccountRecord = {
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
}

function row(overrides: Partial<FocusSessionRow> = {}): FocusSessionRow {
  return {
    id: 'session-1',
    mode: 'work',
    durationSeconds: 30,
    startedAt: '2026-06-14T12:00:00.000Z',
    status: 'running',
    stoppedAt: null,
    elapsedSeconds: null,
    studentId: null,
    capabilityHash: null,
    stopReason: null,
    resumeGeneration: 0,
    pageTrack: null,
    ...overrides,
  }
}

function withDatabase(run: (db: SqliteDatabase) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'focus-repo-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    migrate(db, migrationsDirectory)
    new SqliteAccountRepository(db).insert(account)
    run(db)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

describe('sqlite focus session repository', () => {
  it('stores an anonymous session and an owned session', () => {
    withDatabase((db) => {
      const repo = new SqliteFocusSessionRepository(db)
      repo.insert(row())
      repo.insert(row({ id: 'session-2', studentId: account.id, mode: 'pause', durationSeconds: 359999 }))
      assert.equal(repo.findById('session-1')?.studentId, null)
      assert.equal(repo.findById('session-2')?.mode, 'pause')
      assert.equal(repo.findById('session-2')?.durationSeconds, 359999)
      assert.equal(repo.count(), 2)
      assert.throws(
        () => repo.insert(row({ id: 'missing-account', studentId: 'missing' })),
        /FOREIGN KEY constraint failed/,
      )
      assert.throws(() => repo.insert(row({ id: 'bad-duration', durationSeconds: 0 })), /CHECK constraint failed/)
    })
  })

  it('lists a student from the cutoff forward and stops without rewriting the student id', () => {
    withDatabase((db) => {
      const repo = new SqliteFocusSessionRepository(db)
      const cutoff = '2026-06-08T12:00:00.000Z'
      repo.insert(row({ id: 'before', studentId: account.id, startedAt: '2026-06-08T11:59:59.999Z' }))
      repo.insert(row({ id: 'edge', studentId: account.id, startedAt: cutoff }))
      repo.insert(row({ id: 'other', studentId: null, startedAt: '2026-06-14T12:00:00.000Z' }))
      assert.deepEqual(
        repo.listByStudentSince(account.id, cutoff).map((item) => item.id).sort(),
        ['edge'],
      )
      assert.equal(repo.markStopped('edge', '2026-06-08T12:00:10.000Z', 10), 1)
      assert.equal(repo.markStopped('edge', '2026-06-08T12:00:40.000Z', 40), 0)
      const stopped = repo.findById('edge')
      assert.equal(stopped?.status, 'stopped')
      assert.equal(stopped?.elapsedSeconds, 10)
      assert.equal(stopped?.studentId, account.id)
    })
  })

  it('upserts an existing id with ON CONFLICT DO UPDATE', () => {
    withDatabase((db) => {
      const repo = new SqliteFocusSessionRepository(db)
      repo.insert(row({ id: 'same' }))
      repo.upsert(
        row({
          id: 'same',
          mode: 'pause',
          status: 'stopped',
          stoppedAt: '2026-06-14T12:00:03.000Z',
          elapsedSeconds: 3,
          studentId: account.id,
        }),
      )
      const saved = repo.findById('same')
      assert.equal(saved?.mode, 'pause')
      assert.equal(saved?.status, 'stopped')
      assert.equal(saved?.elapsedSeconds, 3)
      assert.equal(saved?.studentId, account.id)
      assert.equal(repo.count(), 1)
    })
  })

  it('continues a leave-stop and leaves a Stop-button stop stopped', () => {
    withDatabase((db) => {
      const repo = new SqliteFocusSessionRepository(db)
      repo.insert(row({ id: 'leave', durationSeconds: 1500 }))
      assert.equal(repo.markStopped('leave', '2026-06-14T12:26:00.000Z', 1560, 1800, 'leave'), 1)
      assert.equal(repo.markContinued('leave', 1800), 1)
      const continued = repo.findById('leave')
      assert.equal(continued?.status, 'running')
      assert.equal(continued?.durationSeconds, 1800)
      assert.equal(continued?.elapsedSeconds, null)
      assert.equal(continued?.stopReason, null)
      assert.equal(continued?.resumeGeneration, 1)

      repo.insert(row({ id: 'user', durationSeconds: 1500 }))
      assert.equal(repo.markStopped('user', '2026-06-14T12:10:00.000Z', 600, 1500, 'user'), 1)
      assert.equal(repo.markContinued('user', 1800), 0)
      assert.equal(repo.findById('user')?.status, 'stopped')
    })
  })
})
