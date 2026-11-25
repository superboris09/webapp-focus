import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'
import { CheckInError, createCheckInService, type CheckInService } from './service.js'
import { SqliteCheckInRepository } from './sqlite-repository.js'

const STUDENT = '00000000-0000-4000-8000-0000000000aa'
const ID = '00000000-0000-4000-8000-00000000c101'
const OTHER = '00000000-0000-4000-8000-00000000c102'
const T1 = '2026-11-18T21:00:00.000Z'
const T2 = '2026-11-18T21:20:00.000Z'
const T3 = '2026-11-18T21:25:00.000Z'
const FOUR_AHEAD = '2026-11-18T21:29:00.000Z'
const FIVE_AHEAD = '2026-11-18T21:30:00.000Z'
const PAST_FIVE = '2026-11-18T21:30:00.001Z'

type Stored = {
  energy: string
  mood: string | null
  note: string | null
  created_at: string
  updated_at: string
}

function withService(run: (ctx: { db: SqliteDatabase; service: CheckInService; setNow: (iso: string) => void }) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'check-in-updated-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    migrate(db, migrationsDirectory)
    db.run(
      `INSERT INTO accounts (
         id, username, username_key, email, email_key, password_hash, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [STUDENT, 'Ada', 'ada', 'ada@example.com', 'ada@example.com', 'scrypt$s$k', '2026-06-15T12:00:00.000Z'],
    )
    let nowIso = T3
    const service = createCheckInService(new SqliteCheckInRepository(db), () => new Date(nowIso))
    run({
      db,
      service,
      setNow(iso) {
        nowIso = iso
      },
    })
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

function stored(db: SqliteDatabase, id: string): Stored {
  const row = db.get(
    'SELECT energy, mood, note, created_at, updated_at FROM check_ins WHERE id = ?',
    [id],
  )
  assert.ok(row)
  assert.equal(typeof row.energy, 'string')
  assert.equal(typeof row.created_at, 'string')
  assert.equal(typeof row.updated_at, 'string')
  return row as Stored
}

describe('check-in edit time', () => {
  it('stamps create and edit with the server clock, and the newer copy wins', () => {
    withService(({ db, service, setNow }) => {
      setNow(T1)
      const created = service.save(STUDENT, {
        id: ID,
        energy: 'low',
        note: 'first',
        createdAt: '2026-11-18T09:00:00.000Z',
      })
      assert.equal(created.kept, false)
      assert.equal(created.view.updatedAt, T1)
      assert.equal(stored(db, ID).created_at, '2026-11-18T09:00:00.000Z')
      assert.equal(stored(db, ID).updated_at, T1)

      setNow(T2)
      const edited = service.save(STUDENT, { id: ID, energy: 'okay', note: 'edited on the account' })
      assert.equal(edited.kept, false)
      assert.equal(edited.view.note, 'edited on the account')
      assert.equal(edited.view.createdAt, '2026-11-18T09:00:00.000Z')
      assert.equal(stored(db, ID).updated_at, T2)
      assert.equal(stored(db, ID).note, 'edited on the account')

      setNow(T3)
      const older = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        note: 'old phone',
        updatedAt: T1,
      })
      assert.equal(older.kept, true)
      assert.equal(older.view.note, 'edited on the account')
      assert.equal(stored(db, ID).note, 'edited on the account')
      assert.equal(stored(db, ID).updated_at, T2)

      const newer = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        mood: 'calm',
        note: 'newer phone',
        updatedAt: '2026-11-18T21:22:00.000Z',
      })
      assert.equal(newer.kept, false)
      assert.equal(newer.view.note, 'newer phone')
      assert.equal(newer.view.updatedAt, '2026-11-18T21:22:00.000Z')
      assert.equal(stored(db, ID).note, 'newer phone')
      assert.equal(stored(db, ID).updated_at, '2026-11-18T21:22:00.000Z')
      assert.equal(stored(db, ID).energy, 'great')
    })
  })

  it('treats an equal time as the same check-in only when the text matches', () => {
    withService(({ db, service, setNow }) => {
      setNow(T2)
      service.save(STUDENT, { id: ID, energy: 'low', mood: 'tired', note: 'account words' })
      assert.equal(stored(db, ID).updated_at, T2)

      setNow(T3)
      const different = service.save(STUDENT, {
        id: ID,
        energy: 'low',
        mood: 'tired',
        note: 'other words',
        updatedAt: T2,
      })
      assert.equal(different.kept, true)
      assert.equal(different.view.note, 'account words')
      assert.equal(stored(db, ID).note, 'account words')
      assert.equal(stored(db, ID).updated_at, T2)

      const same = service.save(STUDENT, {
        id: ID,
        energy: 'low',
        mood: 'tired',
        note: 'account words',
        updatedAt: T2,
      })
      assert.equal(same.kept, false)
      assert.equal(same.view.note, 'account words')
      assert.equal(stored(db, ID).note, 'account words')
      assert.equal(stored(db, ID).updated_at, T2)
    })
  })

  it('does not let a device timestamp up to five minutes ahead replace the account', () => {
    withService(({ db, service, setNow }) => {
      setNow(T1)
      service.save(STUDENT, { id: ID, energy: 'okay', note: 'account' })

      setNow(T3)
      const four = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        note: 'four minutes ahead',
        updatedAt: FOUR_AHEAD,
      })
      assert.equal(four.kept, true)
      assert.equal(four.view.note, 'account')
      assert.equal(stored(db, ID).note, 'account')
      assert.equal(stored(db, ID).updated_at, T1)

      const five = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        note: 'five minutes ahead',
        updatedAt: FIVE_AHEAD,
      })
      assert.equal(five.kept, true)
      assert.equal(stored(db, ID).note, 'account')
      assert.equal(stored(db, ID).updated_at, T1)

      assert.throws(
        () => service.save(STUDENT, { id: ID, energy: 'great', note: 'too far', updatedAt: PAST_FIVE }),
        (error) => error instanceof CheckInError && error.status === 400,
      )
      assert.equal(stored(db, ID).note, 'account')
      assert.equal(stored(db, ID).updated_at, T1)

      const created = service.save(STUDENT, {
        id: OTHER,
        energy: 'low',
        note: 'new phone',
        updatedAt: FOUR_AHEAD,
      })
      assert.equal(created.created, true)
      assert.equal(created.view.updatedAt, T3)
      assert.equal(stored(db, OTHER).updated_at, T3)
      assert.notEqual(stored(db, OTHER).updated_at, FOUR_AHEAD)
    })
  })
})
