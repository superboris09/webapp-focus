import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { SqliteAccountRepository } from '../identity/sqlite-repository'
import { migrate } from '../storage/migrate'
import { migrationsDirectory } from '../storage/paths'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite'
import {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  createFocusSessions,
  type FocusSessionMode,
  type FocusSessionStore,
} from './focus-session'
import { MemoryFocusSessionRepository } from './memory-repository'
import { SqliteFocusSessionRepository } from './sqlite-repository'

const start = new Date('2026-01-01T00:00:00.000Z')

function newStore(): FocusSessionStore {
  return createFocusSessions(new MemoryFocusSessionRepository())
}

describe('focus session duration', () => {
  it('accepts the timer maximum of 99:59:59 and rejects one second more', () => {
    const store = newStore()
    assert.equal(MIN_DURATION_SECONDS, 1)
    assert.equal(MAX_DURATION_SECONDS, 359_999)
    const session = store.startFocusSession(MAX_DURATION_SECONDS, { now: start })
    assert.equal(session.durationSeconds, 359_999)
    assert.equal(session.mode, 'work')
    assert.equal(session.status, 'running')
    assert.throws(
      () => store.startFocusSession(MAX_DURATION_SECONDS + 1),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'invalid_duration',
    )
    assert.equal(store.startFocusSession(86_401).durationSeconds, 86_401)
    assert.equal(store.startFocusSession(86_400).status, 'running')
  })

  it('defaults mode to work, accepts pause, and rejects any other mode', () => {
    const store = newStore()
    assert.equal(store.startFocusSession(10, { now: start }).mode, 'work')
    const pause = store.startFocusSession(10, { mode: 'pause', now: start })
    assert.equal(pause.mode, 'pause')
    assert.equal(store.getFocusSession(pause.id).mode, 'pause')
    assert.equal(store.endFocusSession(pause.id, { now: start }).mode, 'pause')
    assert.throws(
      () => store.startFocusSession(10, { mode: 'break' as FocusSessionMode }),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'invalid_mode',
    )
  })
})

describe('focus session stop', () => {
  it('returns the first elapsed time when stop is repeated', () => {
    const store = newStore()
    const session = store.startFocusSession(30, { now: start })
    const first = store.endFocusSession(session.id, { now: new Date('2026-01-01T00:00:10.000Z') })
    const second = store.endFocusSession(session.id, { now: new Date('2026-01-01T00:00:40.000Z') })
    assert.deepEqual(first, { id: session.id, mode: 'work', status: 'stopped', elapsedSeconds: 10 })
    assert.deepEqual(second, first)
    assert.equal(store.getFocusSession(session.id, { now: new Date('2026-01-01T00:01:00.000Z') }).status, 'stopped')
  })
})

describe('focus session ownership', () => {
  it('hides an owned session from everyone else and leaves anonymous sessions readable', () => {
    const store = newStore()
    const owned = store.startFocusSession(25, { studentId: 'student-a', now: start })
    assert.equal(store.getFocusSession(owned.id, { studentId: 'student-a' }).id, owned.id)
    assert.throws(
      () => store.getFocusSession(owned.id, { studentId: 'student-b' }),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'not_found',
    )
    assert.throws(
      () => store.endFocusSession(owned.id),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'not_found',
    )
    assert.equal(store.getFocusSession(owned.id, { studentId: 'student-a' }).status, 'running')

    const anon = store.startFocusSession(25, { now: start })
    assert.equal(store.getFocusSession(anon.id, { studentId: 'student-a' }).id, anon.id)
    assert.equal(store.endFocusSession(anon.id, { now: new Date('2026-01-01T00:00:04.000Z') }).elapsedSeconds, 4)
  })
})

describe('focus session history', () => {
  it('reloads week and month rows from the database for that student only', () => {
    const opened: SqliteDatabase[] = []
    const directory = mkdtempSync(join(tmpdir(), 'focus-history-'))
    const filename = join(directory, 'app.db')
    const open = () => {
      const database = openSqliteDatabase(filename)
      opened.push(database)
      return database
    }
    try {
      const database = open()
      migrate(database, migrationsDirectory)
      const accounts = new SqliteAccountRepository(database)
      for (const id of ['student-a', 'student-b']) {
        accounts.insert({
          id,
          username: id,
          usernameKey: id,
          email: `${id}@example.com`,
          emailKey: `${id}@example.com`,
          passwordHash: 'scrypt$unused$unused',
          createdAt: '2026-06-15T12:00:00.000Z',
        })
      }
      const store = createFocusSessions(new SqliteFocusSessionRepository(database))
      const now = new Date('2026-06-15T12:00:00.000Z')
      const day = 24 * 60 * 60 * 1000
      const recent = store.startFocusSession(25, {
        studentId: 'student-a',
        mode: 'work',
        now: new Date('2026-06-14T12:00:00.000Z'),
      })
      const withinMonth = store.startFocusSession(5, {
        studentId: 'student-a',
        mode: 'pause',
        now: new Date('2026-06-01T12:00:00.000Z'),
      })
      store.startFocusSession(5, {
        studentId: 'student-a',
        now: new Date('2026-05-01T12:00:00.000Z'),
      })
      const edge = store.startFocusSession(15, {
        studentId: 'student-a',
        mode: 'pause',
        now: new Date(now.getTime() - 7 * day),
      })
      const outsideWeek = store.startFocusSession(15, {
        studentId: 'student-a',
        now: new Date(now.getTime() - 7 * day - 1),
      })
      store.startFocusSession(15, {
        studentId: 'student-b',
        now: new Date('2026-06-14T12:00:00.000Z'),
      })
      const anon = store.startFocusSession(15, { now: new Date('2026-06-14T12:00:00.000Z') })
      const running = store.startFocusSession(40, {
        studentId: 'student-a',
        mode: 'work',
        now: new Date(now.getTime() - 10_000),
      })

      const week = store.listFocusSessions('week', 'student-a', now)
      assert.deepEqual(
        week.map((item) => item.id),
        [running.id, recent.id, edge.id],
      )
      assert.equal(week[0]?.elapsedSeconds, 10)
      assert.equal(week[0]?.stoppedAt, null)
      assert.equal(week[0]?.status, 'running')
      assert.equal(week.some((item) => item.id === anon.id), false)

      const month = store.listFocusSessions('month', 'student-a', now)
      assert.deepEqual(
        month.map((item) => item.id),
        [running.id, recent.id, edge.id, outsideWeek.id, withinMonth.id],
      )
      assert.equal(month.find((item) => item.id === withinMonth.id)?.mode, 'pause')
      assert.equal(store.listFocusSessions('week', 'student-b', now).length, 1)

      const stopped = store.endFocusSession(running.id, { now, studentId: 'student-a' })
      const reloaded = createFocusSessions(new SqliteFocusSessionRepository(open()))
      const again = reloaded.listFocusSessions('week', 'student-a', now)
      const reloadedRunning = again.find((item) => item.id === running.id)
      assert.equal(reloadedRunning?.status, 'stopped')
      assert.equal(reloadedRunning?.elapsedSeconds, stopped.elapsedSeconds)
      assert.equal(reloadedRunning?.stoppedAt, now.toISOString())
      assert.equal(reloadedRunning?.mode, 'work')
      assert.deepEqual(
        again.map((item) => item.id),
        week.map((item) => item.id),
      )
      assert.equal(reloaded.getFocusSession(anon.id).id, anon.id)
    } finally {
      for (const database of opened) database.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
