import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { migrate } from '../storage/migrate'
import { migrationsDirectory } from '../storage/paths'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite'
import type { AccountRecord, SessionRecord } from './repository'
import { SqliteAccountRepository, SqliteSessionRepository } from './sqlite-repository'

function withDatabase(run: (db: SqliteDatabase) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'sessions-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    migrate(db, migrationsDirectory)
    run(db)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

const account: AccountRecord = {
  id: 'account-1',
  username: 'Ada',
  usernameKey: 'ada',
  email: 'Ada@Example.com',
  emailKey: 'ada@example.com',
  passwordHash: 'scrypt$salt$key',
  createdAt: '2026-06-15T12:00:00.000Z',
}

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    tokenHash: 'a'.repeat(64),
    accountId: account.id,
    expiresAt: '2026-06-29T12:00:00.000Z',
    createdAt: '2026-06-15T12:00:00.000Z',
    ...overrides,
  }
}

describe('sqlite session repository', () => {
  it('stores the token hash and deletes it', () => {
    withDatabase((db) => {
      new SqliteAccountRepository(db).insert(account)
      const repo = new SqliteSessionRepository(db)
      const row = session()
      repo.insert(row)
      assert.deepEqual(repo.findByTokenHash(row.tokenHash), row)
      assert.equal(repo.findByTokenHash('missing'), null)
      repo.deleteByTokenHash(row.tokenHash)
      assert.equal(repo.findByTokenHash(row.tokenHash), null)
    })
  })

  it('requires an account and removes sessions when that account is deleted', () => {
    withDatabase((db) => {
      const sessions = new SqliteSessionRepository(db)
      assert.throws(() => sessions.insert(session()), /FOREIGN KEY constraint failed/)
      new SqliteAccountRepository(db).insert(account)
      sessions.insert(session())
      db.run('DELETE FROM accounts WHERE id = ?', [account.id])
      assert.equal(sessions.findByTokenHash(session().tokenHash), null)
    })
  })
})
