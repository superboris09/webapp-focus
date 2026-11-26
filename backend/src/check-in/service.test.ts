import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'
import { CheckInError, createCheckInService, type CheckInService, type CheckInView } from './service.js'
import { SqliteCheckInRepository } from './sqlite-repository.js'

const STUDENT = '00000000-0000-4000-8000-0000000000aa'
const ID = '00000000-0000-4000-8000-00000000c101'
const OTHER = '00000000-0000-4000-8000-00000000c102'
const T1 = '2026-11-18T21:00:00.000Z'
const T2 = '2026-11-18T21:20:00.000Z'
const T3 = '2026-11-18T21:25:00.000Z'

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
      assert.equal(created.view.updatedAt, T1)
      assert.equal(stored(db, ID).created_at, '2026-11-18T09:00:00.000Z')
      assert.equal(stored(db, ID).updated_at, T1)

      setNow(T2)
      const edited = service.save(STUDENT, { id: ID, energy: 'okay', note: 'edited on the account' })
      assert.equal(edited.view.note, 'edited on the account')
      assert.equal(edited.view.createdAt, '2026-11-18T09:00:00.000Z')
      assert.equal(stored(db, ID).updated_at, T2)
      assert.equal(stored(db, ID).note, 'edited on the account')

      setNow(T3)
      const older = expectConflict(() =>
        service.save(STUDENT, {
          id: ID,
          energy: 'great',
          note: 'old phone',
          baseUpdatedAt: T1,
        }),
      )
      assert.equal(older.note, 'edited on the account')
      assert.equal(stored(db, ID).note, 'edited on the account')
      assert.equal(stored(db, ID).updated_at, T2)

      const newer = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        mood: 'calm',
        note: 'newer phone',
        baseUpdatedAt: T2,
      })
      assert.equal(newer.view.note, 'newer phone')
      assert.equal(newer.view.updatedAt, T3)
      assert.equal(stored(db, ID).note, 'newer phone')
      assert.equal(stored(db, ID).updated_at, T3)
      assert.equal(stored(db, ID).energy, 'great')
    })
  })

  it('leaves matching words unchanged and applies a different edit only on the same version', () => {
    withService(({ db, service, setNow }) => {
      setNow(T2)
      service.save(STUDENT, { id: ID, energy: 'low', mood: 'tired', note: 'account words' })
      assert.equal(stored(db, ID).updated_at, T2)

      setNow(T3)
      const same = service.save(STUDENT, {
        id: ID,
        energy: 'low',
        mood: 'tired',
        note: 'account words',
        baseUpdatedAt: T1,
      })
      assert.equal(stored(db, ID).note, 'account words')
      assert.equal(stored(db, ID).updated_at, T2)

      const different = service.save(STUDENT, {
        id: ID,
        energy: 'low',
        mood: 'tired',
        note: 'other words',
        baseUpdatedAt: T2,
      })
      assert.equal(stored(db, ID).note, 'other words')
      assert.equal(stored(db, ID).updated_at, T3)
    })
  })

  it('saves a phone edit that is based on the current account version, whatever the phone clock says', () => {
    withService(({ db, service, setNow }) => {
      setNow(T1)
      service.save(STUDENT, { id: ID, energy: 'okay', note: 'account' })

      setNow(T3)
      const saved = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        note: 'phone edit',
        updatedAt: '2026-11-18T21:26:00.000Z',
        sentAt: '2026-11-18T21:29:00.000Z',
        baseUpdatedAt: T1,
      })
      assert.equal(saved.view.note, 'phone edit')
      assert.equal(stored(db, ID).note, 'phone edit')
      assert.equal(stored(db, ID).updated_at, T3)
    })
  })

  it('accepts a stamp far in the future and stores a time no later than the server', () => {
    withService(({ db, service, setNow }) => {
      setNow(T1)
      service.save(STUDENT, { id: ID, energy: 'okay', note: 'account' })

      setNow(T3)
      const saved = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        note: 'far ahead',
        updatedAt: '2090-01-01T00:00:00.000Z',
        sentAt: '2090-01-01T00:04:00.000Z',
        baseUpdatedAt: T1,
      })
      assert.equal(saved.view.note, 'far ahead')
      assert.equal(stored(db, ID).updated_at, T3)

      const created = service.save(STUDENT, {
        id: OTHER,
        energy: 'low',
        note: 'born later',
        createdAt: '2090-06-01T00:00:00.000Z',
        updatedAt: '2099-01-01T00:00:00.000Z',
        sentAt: '2099-01-01T00:00:00.000Z',
      })
      assert.equal(created.created, true)
      assert.equal(stored(db, OTHER).created_at, T3)
      assert.equal(stored(db, OTHER).updated_at, T3)
    })
  })

  it('leaves an identical copy unchanged when the send time moves by a fraction of a second', () => {
    withService(({ db, service, setNow }) => {
      const sent = '2026-11-18T21:25:00.000Z'
      const edited = '2026-11-18T21:20:00.000Z'
      const copy = { id: ID, energy: 'okay', mood: 'calm', note: 'same words', updatedAt: edited, sentAt: sent }
      setNow(sent)
      service.save(STUDENT, copy)
      const at = stored(db, ID).updated_at

      for (const delta of [150, -150]) {
        const next = new Date(Date.parse(sent) + delta).toISOString()
        setNow(next)
        const again = service.save(STUDENT, { ...copy, sentAt: next })
        assert.equal(stored(db, ID).updated_at, at)
        assert.equal(stored(db, ID).note, 'same words')
      }

      setNow(new Date(Date.parse(sent) + 150).toISOString())
      const stale = service.save(STUDENT, copy)
      assert.equal(stored(db, ID).updated_at, at)
    })
  })

  it('does not let a fast phone resend an old copy over a newer edit, even with a fresh send time', () => {
    withService(({ db, service, setNow }) => {
      setNow(T1)
      service.save(STUDENT, { id: ID, energy: 'low', note: 'phone' })

      setNow(T2)
      service.save(STUDENT, { id: ID, energy: 'great', note: 'account edit' })
      assert.equal(stored(db, ID).updated_at, T2)

      // The phone is about a minute fast and stamps this resend as "now".
      const realNow = new Date(Date.parse(T3) + 60_000).toISOString()
      const phoneNow = new Date(Date.parse(realNow) + 60_000).toISOString()
      setNow(realNow)
      const fresh = expectConflict(() =>
        service.save(STUDENT, {
          id: ID,
          energy: 'low',
          note: 'phone',
          updatedAt: phoneNow,
          sentAt: phoneNow,
          baseUpdatedAt: T1,
        }),
      )
      assert.equal(fresh.note, 'account edit')
      assert.equal(fresh.updatedAt, T2)
      assert.equal(stored(db, ID).note, 'account edit')
      assert.equal(stored(db, ID).updated_at, T2)

      const stale = expectConflict(() =>
        service.save(STUDENT, {
          id: ID,
          energy: 'low',
          note: 'phone',
          updatedAt: T1,
          sentAt: T1,
          baseUpdatedAt: T1,
        }),
      )
      assert.equal(stale.note, 'account edit')
      assert.equal(stored(db, ID).updated_at, T2)
    })
  })

  it('keeps a later phone edit when that phone clock is slow', () => {
    withService(({ db, service, setNow }) => {
      setNow(T2)
      service.save(STUDENT, { id: ID, energy: 'okay', note: 'account' })

      setNow(T3)
      const saved = service.save(STUDENT, {
        id: ID,
        energy: 'great',
        note: 'slow phone',
        updatedAt: T1,
        sentAt: T1,
        baseUpdatedAt: T2,
      })
      assert.equal(saved.view.note, 'slow phone')
      assert.equal(saved.view.updatedAt, T3)
      assert.equal(stored(db, ID).note, 'slow phone')
      assert.equal(stored(db, ID).updated_at, T3)
    })
  })

  it('does not let a phone overwrite a second edit made in the same millisecond', () => {
    withService(({ db, service, setNow }) => {
      setNow(T1)
      const first = service.save(STUDENT, { id: ID, energy: 'low', note: 'first' })
      const seen = first.view.updatedAt
      const second = service.save(STUDENT, { id: ID, energy: 'okay', note: 'second' })
      assert.ok(Date.parse(second.view.updatedAt) > Date.parse(seen))
      const phone = expectConflict(() =>
        service.save(STUDENT, { id: ID, energy: 'great', note: 'old phone', baseUpdatedAt: seen }),
      )
      assert.equal(phone.note, 'second')
      assert.equal(stored(db, ID).note, 'second')
      assert.equal(stored(db, ID).updated_at, second.view.updatedAt)
    })
  })

  it('keeps versions moving forward when the server clock steps back', () => {
    withService(({ db, service, setNow }) => {
      setNow(T2)
      const first = service.save(STUDENT, { id: ID, energy: 'low', note: 'first' })
      setNow(T1)
      const second = service.save(STUDENT, { id: ID, energy: 'okay', note: 'second' })
      assert.ok(Date.parse(second.view.updatedAt) > Date.parse(first.view.updatedAt))
      const phone = expectConflict(() =>
        service.save(STUDENT, { id: ID, energy: 'great', note: 'old phone', baseUpdatedAt: first.view.updatedAt }),
      )
      assert.equal(phone.note, 'second')
      assert.equal(stored(db, ID).note, 'second')
      assert.equal(stored(db, ID).updated_at, second.view.updatedAt)
    })
  })

  it('does not let a far-future stamp replace a later account edit', () => {
    withService(({ db, service, setNow }) => {
      setNow(T2)
      service.save(STUDENT, { id: ID, energy: 'okay', note: 'later account' })

      setNow(T3)
      const far = expectConflict(() =>
        service.save(STUDENT, {
          id: ID,
          energy: 'great',
          note: 'from the future',
          updatedAt: '2099-01-01T00:00:00.000Z',
          sentAt: '2099-01-01T01:00:00.000Z',
          baseUpdatedAt: T1,
        }),
      )
      assert.equal(far.note, 'later account')
      assert.equal(stored(db, ID).note, 'later account')
      assert.equal(stored(db, ID).updated_at, T2)
    })
  })
})

function expectConflict(run: () => void): CheckInView {
  try {
    run()
  } catch (error) {
    assert.ok(error instanceof CheckInError)
    assert.equal(error.status, 409)
    assert.equal(error.code, 'changed')
    assert.ok(error.view)
    return error.view
  }
  assert.fail('expected the account copy to stay')
}
