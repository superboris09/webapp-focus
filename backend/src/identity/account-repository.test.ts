import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { UniqueConstraintError } from '../storage/errors.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'
import type { AccountRecord } from './repository.js'
import { SqliteAccountRepository } from './sqlite-repository.js'

function withDatabase(run: (db: SqliteDatabase) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'accounts-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    migrate(db, migrationsDirectory)
    run(db)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

function account(overrides: Partial<AccountRecord> = {}): AccountRecord {
  return {
    id: 'account-1',
    username: 'Ada',
    usernameKey: 'ada',
    email: 'Ada@Example.com',
    emailKey: 'ada@example.com',
    emailVerified: false,
    passwordHash: 'scrypt$salt$key',
    createdAt: '2026-06-15T12:00:00.000Z',
    isGuest: false,
    lastActiveAt: null,
    expiresAt: null,
    ...overrides,
  }
}

describe('sqlite account repository', () => {
  it('stores a scrypt hash and finds the account by id, email key, and username key', () => {
    withDatabase((db) => {
      const repo = new SqliteAccountRepository(db)
      const row = account()
      repo.insert(row)
      assert.deepEqual(repo.findById(row.id), row)
      assert.equal(row.emailKey, 'ada@example.com')
      if (row.emailKey) assert.deepEqual(repo.findByEmailKey(row.emailKey), row)
      assert.deepEqual(repo.findByUsernameKey(row.usernameKey), row)
      assert.equal(repo.findById('missing'), null)
      assert.equal(repo.findByEmailKey(row.email), null)
    })
  })

  it('rejects a duplicate email key or username key', () => {
    withDatabase((db) => {
      const repo = new SqliteAccountRepository(db)
      repo.insert(account())
      assert.throws(
        () => repo.insert(account({ id: 'account-2', username: 'other', usernameKey: 'other' })),
        (error: unknown) => error instanceof UniqueConstraintError && error.constraint === 'accounts.email_key',
      )
      assert.throws(
        () =>
          repo.insert(
            account({ id: 'account-3', email: 'other@example.com', emailKey: 'other@example.com' }),
          ),
        (error: unknown) => error instanceof UniqueConstraintError && error.constraint === 'accounts.username_key',
      )
    })
  })

  it('keeps the row after the database is reopened', () => {
    const directory = mkdtempSync(join(tmpdir(), 'accounts-reopen-'))
    const filename = join(directory, 'app.db')
    const first = openSqliteDatabase(filename)
    try {
      migrate(first, migrationsDirectory)
      new SqliteAccountRepository(first).insert(account())
    } finally {
      first.close()
    }
    const second = openSqliteDatabase(filename)
    try {
      assert.equal(new SqliteAccountRepository(second).findById('account-1')?.passwordHash, 'scrypt$salt$key')
    } finally {
      second.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('lets more than one account leave email_key unclaimed', () => {
    withDatabase((db) => {
      const repo = new SqliteAccountRepository(db)
      repo.insert(account({ emailKey: null, emailVerified: false }))
      repo.insert(
        account({
          id: 'account-2',
          username: 'other',
          usernameKey: 'other',
          email: 'other@example.com',
          emailKey: null,
          emailVerified: false,
        }),
      )
      assert.equal(repo.findByEmailKey('ada@example.com'), null)
      assert.equal(repo.findById('account-1')?.email, 'Ada@Example.com')
      assert.equal(repo.findById('account-2')?.emailKey, null)
    })
  })

  it('rolls back an insert when the surrounding transaction throws', () => {
    withDatabase((db) => {
      const repo = new SqliteAccountRepository(db)
      assert.throws(() => {
        db.transaction(() => {
          db.transaction(() => {
            repo.insert(account())
          })
          throw new Error('nope')
        })
      }, /nope/)
      assert.equal(repo.findById('account-1'), null)
    })
  })
})
