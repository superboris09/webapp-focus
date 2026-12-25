import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { SqliteAccountRepository } from '../identity/sqlite-repository.js'
import { migrate } from '../storage/migrate.js'
import { migrationsDirectory } from '../storage/paths.js'
import { openSqliteDatabase, type SqliteDatabase } from '../storage/sqlite.js'
import {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  createFocusSessions,
  defaultCancellationLimits,
  mintFocusCredentials,
  type FocusSessionMode,
  type FocusSessionStore,
} from './focus-session.js'
import { MemoryFocusSessionRepository } from './memory-repository.js'
import { SqliteFocusSessionRepository } from './sqlite-repository.js'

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
    assert.equal(store.getFocusSession(owned.id, { studentId: 'student-a', now: start }).id, owned.id)
    assert.throws(
      () => store.getFocusSession(owned.id, { studentId: 'student-b' }),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'not_found',
    )
    assert.throws(
      () => store.endFocusSession(owned.id),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'not_found',
    )
    assert.equal(store.getFocusSession(owned.id, { studentId: 'student-a', now: start }).status, 'running')

    const anon = store.startFocusSession(25, { now: start })
    assert.equal(store.getFocusSession(anon.id, { studentId: 'student-a', now: start }).id, anon.id)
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
          emailVerified: false,
          passwordHash: 'scrypt$unused$unused',
          createdAt: '2026-06-15T12:00:00.000Z',
          isGuest: false,
          lastActiveAt: null,
          expiresAt: null,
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

function codeOf(run: () => unknown) {
  try {
    run()
  } catch (error) {
    assert.ok(error instanceof FocusSessionError)
    return error.code
  }
  assert.fail('expected FocusSessionError')
}

describe('elapsed time on stop', () => {
  it('keeps the last partial second on a read and rounds a stop in that half-second', () => {
    const store = newStore()
    const session = store.startFocusSession(1, { now: start })
    assert.equal(store.getFocusSession(session.id, { now: new Date(start.getTime() + 600) }).remainingSeconds, 1)
    assert.equal(store.getFocusSession(session.id, { now: new Date(start.getTime() + 999) }).remainingSeconds, 1)
    assert.equal(store.getFocusSession(session.id, { now: new Date(start.getTime() + 1000) }).remainingSeconds, 0)
    assert.equal(store.endFocusSession(session.id, { now: new Date(start.getTime() + 1000) }).elapsedSeconds, 1)

    const early = store.startFocusSession(1, { now: start })
    assert.equal(store.endFocusSession(early.id, { now: new Date(start.getTime() + 499) }).elapsedSeconds, 0)
    const half = store.startFocusSession(1, { now: start })
    assert.equal(store.endFocusSession(half.id, { now: new Date(start.getTime() + 600) }).elapsedSeconds, 1)
  })

  it('does not record more than the planned length when a stop arrives long after the end', () => {
    const store = newStore()
    const duration = 120
    const session = store.startFocusSession(duration, { studentId: 'student-a', now: start })
    const tomorrow = new Date(start.getTime() + 24 * 60 * 60 * 1000)
    const listed = store.listFocusSessions('week', 'student-a', tomorrow)
    assert.equal(listed.find((item) => item.id === session.id)?.status, 'running')
    assert.equal(listed.find((item) => item.id === session.id)?.elapsedSeconds, duration)
    const stopped = store.endFocusSession(session.id, { studentId: 'student-a', now: tomorrow })
    assert.equal(stopped.elapsedSeconds, duration)
    assert.equal(
      store.listFocusSessions('week', 'student-a', tomorrow).find((item) => item.id === session.id)?.elapsedSeconds,
      duration,
    )
  })

  it('records an extended session in full and does not honor a duration longer than the clock', () => {
    const store = newStore()
    const original = 25 * 60
    const extended = 35 * 60
    const session = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const atEnd = new Date(start.getTime() + extended * 1000)
    const stopped = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: atEnd,
      durationSeconds: extended,
    })
    assert.equal(stopped.elapsedSeconds, extended)
    const saved = store.listFocusSessions('week', 'student-a', atEnd).find((item) => item.id === session.id)
    assert.equal(saved?.elapsedSeconds, extended)
    assert.equal(saved?.durationSeconds, extended)
    assert.equal(store.getFocusSession(session.id, { studentId: 'student-a', now: atEnd }).durationSeconds, extended)

    const midway = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const atThirty = new Date(start.getTime() + 30 * 60 * 1000)
    const partial = store.endFocusSession(midway.id, {
      studentId: 'student-a',
      now: atThirty,
      durationSeconds: extended,
    })
    assert.equal(partial.elapsedSeconds, 30 * 60)

    const shrunk = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const ignored = store.endFocusSession(shrunk.id, {
      studentId: 'student-a',
      now: atEnd,
      durationSeconds: 1,
    })
    assert.equal(ignored.elapsedSeconds, original)

    const early = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const short = store.endFocusSession(early.id, {
      studentId: 'student-a',
      now: new Date(start.getTime() + 10_000),
      durationSeconds: 24 * 60 * 60,
    })
    assert.equal(short.elapsedSeconds, 10)
    assert.equal(store.getFocusSession(early.id, { studentId: 'student-a' }).durationSeconds, original)

    const huge = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const wayLater = new Date(start.getTime() + (MAX_DURATION_SECONDS + 10_000) * 1000)
    const clamped = store.endFocusSession(huge.id, {
      studentId: 'student-a',
      now: wayLater,
      durationSeconds: MAX_DURATION_SECONDS + 10_000,
    })
    assert.equal(clamped.elapsedSeconds, MAX_DURATION_SECONDS)
    assert.equal(
      store.getFocusSession(huge.id, { studentId: 'student-a', now: wayLater }).durationSeconds,
      MAX_DURATION_SECONDS,
    )
  })

  it('records about ten seconds when a tab closes then, not the planned length', () => {
    const store = newStore()
    const plan = 5 * 60
    const session = store.startFocusSession(plan, { studentId: 'student-a', now: start })
    const leftAt = new Date(start.getTime() + 10_000)
    const closed = store.endFocusSession(session.id, { studentId: 'student-a', now: leftAt, leftAt })
    assert.equal(closed.status, 'stopped')
    assert.equal(closed.elapsedSeconds, 10)
    assert.notEqual(closed.elapsedSeconds, plan)
    const listed = store.listFocusSessions('week', 'student-a', leftAt).find((item) => item.id === session.id)
    assert.equal(listed?.elapsedSeconds, 10)

    const futureLeave = store.startFocusSession(plan, { studentId: 'student-a', now: start })
    const tooSoon = new Date(start.getTime() + 10_000)
    const inflated = store.endFocusSession(futureLeave.id, {
      studentId: 'student-a',
      now: tooSoon,
      leftAt: new Date(start.getTime() + 60 * 60 * 1000),
    })
    assert.equal(inflated.elapsedSeconds, 10)

    const earlyLeave = store.startFocusSession(plan, { studentId: 'student-a', now: start })
    const beforeStart = store.endFocusSession(earlyLeave.id, {
      studentId: 'student-a',
      now: tooSoon,
      leftAt: new Date(start.getTime() - 60_000),
    })
    assert.equal(beforeStart.elapsedSeconds, 10)

    const reopened = store.continueFocusSession(session.id, { studentId: 'student-a', now: leftAt })
    assert.equal(reopened.status, 'running')
    const stale = store.endFocusSession(session.id, { studentId: 'student-a', now: leftAt, leftAt })
    assert.equal(stale.status, 'running')
    assert.equal(store.getFocusSession(session.id, { studentId: 'student-a', now: leftAt }).status, 'running')
  })

  it('continues an extended session that was left after the original length', () => {
    const store = newStore()
    const original = 25 * 60
    const extended = 30 * 60
    const session = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const at26 = new Date(start.getTime() + 26 * 60 * 1000)
    const left = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: at26,
      leftAt: at26,
      durationSeconds: extended,
    })
    assert.equal(left.status, 'stopped')
    assert.equal(left.elapsedSeconds, 26 * 60)
    assert.equal(store.getFocusSession(session.id, { studentId: 'student-a', now: at26 }).durationSeconds, extended)
    const continued = store.continueFocusSession(session.id, {
      studentId: 'student-a',
      now: at26,
      durationSeconds: extended,
    })
    assert.equal(continued.status, 'running')
    assert.equal(continued.durationSeconds, extended)
    assert.equal(continued.resumeGeneration, 1)
    const skewed = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: new Date(at26.getTime() + 1_000),
      leftAt: new Date(at26.getTime() + 60_000),
      resumeGeneration: 0,
      durationSeconds: extended,
    })
    assert.equal(skewed.status, 'running')
    assert.equal(store.getFocusSession(session.id, { studentId: 'student-a', now: at26 }).status, 'running')
    const closedAgain = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: new Date(at26.getTime() + 2_000),
      leftAt: new Date(at26.getTime() + 2_000),
      resumeGeneration: 1,
      durationSeconds: extended,
    })
    assert.equal(closedAgain.status, 'stopped')
    assert.equal(closedAgain.elapsedSeconds, 26 * 60 + 2)
  })

  it('does not continue a deliberate stop, a finished session, a late reload, or the wrong owner', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    const other = mintFocusCredentials()
    const deliberate = store.startFocusSession(5 * 60, { ...owner, studentId: 'student-a', now: start })
    const leftAt = new Date(start.getTime() + 10_000)
    store.endFocusSession(deliberate.id, { ...owner, studentId: 'student-a', now: leftAt })
    assert.equal(
      codeOf(() => store.continueFocusSession(deliberate.id, { ...owner, studentId: 'student-a', now: leftAt })),
      'already_stopped',
    )

    const leaveOwner = mintFocusCredentials()
    const leave = store.startFocusSession(5 * 60, { ...leaveOwner, studentId: 'student-a', now: start })
    store.endFocusSession(leave.id, { ...leaveOwner, studentId: 'student-a', now: leftAt, leftAt })
    assert.equal(
      codeOf(() => store.continueFocusSession(leave.id, { ...leaveOwner, studentId: 'student-b', now: leftAt })),
      'not_found',
    )
    assert.equal(
      codeOf(() =>
        store.continueFocusSession(leave.id, { capability: other.capability, studentId: 'student-a', now: leftAt }),
      ),
      'not_found',
    )
    assert.equal(
      codeOf(() =>
        store.continueFocusSession(leave.id, {
          ...leaveOwner,
          studentId: 'student-a',
          now: new Date(leftAt.getTime() + 121_000),
          durationSeconds: 5 * 60,
        }),
      ),
      'already_stopped',
    )

    const done = store.startFocusSession(60, { studentId: 'student-a', now: start })
    const end = new Date(start.getTime() + 60_000)
    store.endFocusSession(done.id, { studentId: 'student-a', now: end, leftAt: end })
    assert.equal(codeOf(() => store.continueFocusSession(done.id, { studentId: 'student-a', now: end })), 'already_stopped')
  })

  it('a close after a slow continue stops the session, and a late continue does not reopen it', () => {
    const store = newStore()
    const pageA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const pageB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const session = store.startFocusSession(300, { studentId: 'student-a', now: start })
    const continued = store.continueFocusSession(session.id, {
      studentId: 'student-a',
      now: start,
      pageId: pageB,
      previousPageId: pageA,
    })
    assert.equal(continued.status, 'running')
    const leftAt = new Date(start.getTime() + 10_000)
    const closed = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: leftAt,
      leftAt,
      pageId: pageB,
      resumeGeneration: 0,
    })
    assert.equal(closed.status, 'stopped')
    assert.equal(closed.elapsedSeconds, 10)

    const late = store.startFocusSession(300, { studentId: 'student-a', now: start })
    const closedFirst = store.endFocusSession(late.id, {
      studentId: 'student-a',
      now: leftAt,
      leftAt,
      pageId: pageB,
    })
    assert.equal(closedFirst.status, 'stopped')
    assert.equal(closedFirst.elapsedSeconds, 10)
    assert.equal(
      codeOf(() =>
        store.continueFocusSession(late.id, {
          studentId: 'student-a',
          now: leftAt,
          pageId: pageB,
          previousPageId: pageA,
          durationSeconds: 300,
        }),
      ),
      'already_stopped',
    )
    assert.equal(store.getFocusSession(late.id, { studentId: 'student-a', now: leftAt }).status, 'stopped')

    const older = store.startFocusSession(300, { studentId: 'student-a', now: start })
    store.continueFocusSession(older.id, {
      studentId: 'student-a',
      now: start,
      pageId: pageB,
      previousPageId: pageA,
    })
    const fromOldPage = store.endFocusSession(older.id, {
      studentId: 'student-a',
      now: leftAt,
      leftAt,
      pageId: pageA,
    })
    assert.equal(fromOldPage.status, 'running')
    assert.equal(store.getFocusSession(older.id, { studentId: 'student-a', now: leftAt }).status, 'running')
  })

  it('records a later page close on an already stopped row so that page cannot continue', () => {
    const store = newStore()
    const pageA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const pageB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const session = store.startFocusSession(300, { studentId: 'student-a', now: start })
    const firstLeave = new Date(start.getTime() + 6_000)
    const first = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: firstLeave,
      leftAt: firstLeave,
      pageId: pageA,
    })
    assert.equal(first.status, 'stopped')
    assert.equal(first.elapsedSeconds, 6)
    const secondLeave = new Date(start.getTime() + 37_000)
    const second = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: secondLeave,
      leftAt: secondLeave,
      pageId: pageB,
    })
    assert.equal(second.status, 'stopped')
    assert.equal(second.elapsedSeconds, 6)
    assert.equal(
      codeOf(() =>
        store.continueFocusSession(session.id, {
          studentId: 'student-a',
          now: secondLeave,
          pageId: pageB,
          previousPageId: pageA,
          durationSeconds: 300,
        }),
      ),
      'already_stopped',
    )
    assert.equal(store.getFocusSession(session.id, { studentId: 'student-a', now: secondLeave }).status, 'stopped')
    const listed = store.listFocusSessions('week', 'student-a', secondLeave).find((item) => item.id === session.id)
    assert.equal(listed?.elapsedSeconds, 6)
    assert.equal(listed?.status, 'stopped')
  })

  it('does not let an older page continue take over a newer page', () => {
    const store = newStore()
    const page2 = '22222222-2222-4222-8222-222222222222'
    const page3 = '33333333-3333-4333-8333-333333333333'
    const session = store.startFocusSession(300, { studentId: 'student-a', now: start })
    store.continueFocusSession(session.id, { studentId: 'student-a', now: start, pageId: page2 })
    store.continueFocusSession(session.id, {
      studentId: 'student-a',
      now: start,
      pageId: page3,
      previousPageId: page2,
    })
    const late = store.continueFocusSession(session.id, {
      studentId: 'student-a',
      now: start,
      pageId: page2,
      previousPageId: page3,
    })
    assert.equal(late.status, 'running')
    const leftAt = new Date(start.getTime() + 10_000)
    const closed = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: leftAt,
      leftAt,
      pageId: page3,
    })
    assert.equal(closed.status, 'stopped')
    assert.equal(closed.elapsedSeconds, 10)
  })

  it('keeps a session running after the stored plan when the client has extended it', () => {
    const store = newStore()
    const original = 25 * 60
    const extended = 40 * 60
    const session = store.startFocusSession(original, { studentId: 'student-a', now: start })
    const at36 = new Date(start.getTime() + 36 * 60 * 1000)
    const listed = store.listFocusSessions('week', 'student-a', at36).find((item) => item.id === session.id)
    assert.equal(listed?.status, 'running')
    assert.equal(listed?.elapsedSeconds, original)
    const read = store.getFocusSession(session.id, { studentId: 'student-a', now: at36 })
    assert.equal(read.status, 'running')
    assert.equal(read.remainingSeconds, 0)
    const at40 = new Date(start.getTime() + extended * 1000)
    const stopped = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: at40,
      durationSeconds: extended,
    })
    assert.equal(stopped.elapsedSeconds, extended)
    const saved = store.listFocusSessions('week', 'student-a', at40).find((item) => item.id === session.id)
    assert.equal(saved?.status, 'stopped')
    assert.equal(saved?.elapsedSeconds, extended)
    assert.equal(saved?.durationSeconds, extended)
  })

  it('persists a session left running past the timer maximum and a grace period', () => {
    const store = newStore()
    const duration = 60
    const session = store.startFocusSession(duration, { studentId: 'student-a', now: start })
    const beyond = new Date(start.getTime() + (MAX_DURATION_SECONDS + 10 * 60) * 1000 + 1000)
    const read = store.getFocusSession(session.id, { studentId: 'student-a', now: beyond })
    assert.equal(read.status, 'stopped')
    assert.equal(read.remainingSeconds, 0)
    const listed = store.listFocusSessions('week', 'student-a', beyond).find((item) => item.id === session.id)
    assert.equal(listed?.status, 'stopped')
    assert.equal(listed?.elapsedSeconds, duration)
    const again = store.listFocusSessions('week', 'student-a', new Date(beyond.getTime() + 60_000))
    assert.equal(again.find((item) => item.id === session.id)?.elapsedSeconds, duration)
    const repeated = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: beyond,
      durationSeconds: MAX_DURATION_SECONDS,
    })
    assert.equal(repeated.elapsedSeconds, duration)
    assert.equal(
      codeOf(() =>
        store.continueFocusSession(session.id, { studentId: 'student-a', now: beyond, durationSeconds: duration }),
      ),
      'already_stopped',
    )
  })

  it('keeps a user stop when it races the abandoned close', () => {
    const store = newStore()
    const duration = 60
    const session = store.startFocusSession(duration, { studentId: 'student-a', now: start })
    const userStopped = store.endFocusSession(session.id, {
      studentId: 'student-a',
      now: new Date(start.getTime() + 10_000),
    })
    assert.equal(userStopped.elapsedSeconds, 10)
    const beyond = new Date(start.getTime() + (MAX_DURATION_SECONDS + 10 * 60) * 1000 + 1000)
    assert.equal(
      store.listFocusSessions('week', 'student-a', beyond).find((item) => item.id === session.id)?.elapsedSeconds,
      10,
    )
    assert.equal(store.getFocusSession(session.id, { studentId: 'student-a', now: beyond }).status, 'stopped')

    const racing = new MemoryFocusSessionRepository()
    const wrapped = createFocusSessions({
      transaction: (fn) => racing.transaction(fn),
      insert: (row) => racing.insert(row),
      upsert: (row) => racing.upsert(row),
      markStopped(id, stoppedAt, elapsedSeconds, durationSeconds, reason) {
        if (reason === 'abandoned') {
          racing.markStopped(id, stoppedAt, 10, durationSeconds, 'user')
          return 0
        }
        return racing.markStopped(id, stoppedAt, elapsedSeconds, durationSeconds, reason)
      },
      markContinued: (id, durationSeconds) => racing.markContinued(id, durationSeconds),
      setPageTrack: (id, pageTrack) => racing.setPageTrack(id, pageTrack),
      findById: (id) => racing.findById(id),
      listByStudentSince: (studentId, startedAtInclusive) => racing.listByStudentSince(studentId, startedAtInclusive),
      listByStudent: (studentId) => racing.listByStudent(studentId),
      count: () => racing.count(),
      purgeCancellations: (nowIso) => racing.purgeCancellations(nowIso),
      findCancellation: (sessionId, capabilityHash, nowIso) => racing.findCancellation(sessionId, capabilityHash, nowIso),
      touchCancellation: (sessionId, capabilityHash, expiresAt) => racing.touchCancellation(sessionId, capabilityHash, expiresAt),
      insertCancellation: (row) => racing.insertCancellation(row),
      countRecentCancellationInserts: (sinceIso) => racing.countRecentCancellationInserts(sinceIso),
      countCancellationIds: (nowIso) => racing.countCancellationIds(nowIso),
      hasLiveCancellation: (sessionId, nowIso) => racing.hasLiveCancellation(sessionId, nowIso),
    })
    const live = wrapped.startFocusSession(duration, { studentId: 'student-a', now: start })
    const closed = wrapped.getFocusSession(live.id, { studentId: 'student-a', now: beyond })
    assert.equal(closed.status, 'stopped')
    assert.equal(
      wrapped.listFocusSessions('week', 'student-a', beyond).find((item) => item.id === live.id)?.elapsedSeconds,
      10,
    )
    assert.equal(wrapped.endFocusSession(live.id, { studentId: 'student-a', now: beyond }).elapsedSeconds, 10)
  })
})

describe('capability ownership', () => {
  it('hides a capability session from every other capability and from another student', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    const other = mintFocusCredentials()
    const session = store.startFocusSession(30, { ...owner, studentId: 'student-a', now: start })
    assert.equal(session.capability, owner.capability)
    assert.equal(codeOf(() => store.getFocusSession(session.id, { studentId: 'student-a' })), 'not_found')
    assert.equal(
      codeOf(() => store.getFocusSession(session.id, { capability: other.capability, studentId: 'student-a' })),
      'not_found',
    )
    assert.equal(
      codeOf(() => store.endFocusSession(session.id, { capability: owner.capability, studentId: 'student-b' })),
      'not_found',
    )
    assert.equal(
      store.getFocusSession(session.id, { capability: owner.capability, studentId: 'student-a', now: start }).status,
      'running',
    )
    assert.equal('capability' in store.getFocusSession(session.id, { capability: owner.capability, studentId: 'student-a' }), false)
    assert.equal(
      store.endFocusSession(session.id, { capability: owner.capability, studentId: 'student-a', now: new Date(start.getTime() + 1000) })
        .status,
      'stopped',
    )
  })

  it('rejects a half-specified credential', () => {
    const store = newStore()
    const credentials = mintFocusCredentials()
    assert.equal(codeOf(() => store.startFocusSession(5, { id: credentials.id, now: start })), 'invalid_credentials')
    assert.equal(
      codeOf(() => store.startFocusSession(5, { id: credentials.id, capability: 'short', now: start })),
      'invalid_credentials',
    )
  })
})

describe('cancel before create', () => {
  it('does not leave a running session when stop wins the race', () => {
    const store = newStore()
    const credentials = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(credentials.id, { capability: credentials.capability, now: start })), 'not_found')
    assert.equal(
      codeOf(() => store.startFocusSession(30, { ...credentials, now: new Date(start.getTime() + 10) })),
      'cancelled',
    )
    assert.equal(
      codeOf(() => store.getFocusSession(credentials.id, { capability: credentials.capability, now: new Date(start.getTime() + 10) })),
      'not_found',
    )
  })

  it('does not let a stranger cancel an id they cannot prove', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    const stranger = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: stranger.capability, now: start })), 'not_found')
    const session = store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 10) })
    assert.equal(session.status, 'running')
    assert.equal(
      store.getFocusSession(owner.id, { capability: owner.capability, now: new Date(start.getTime() + 10) }).status,
      'running',
    )
  })

  it('keeps every capability and still cancels the owner when a foreign stop arrived first', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    const other = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: other.capability, now: start })), 'not_found')
    assert.equal(
      codeOf(() => store.endFocusSession(owner.id, { capability: owner.capability, now: new Date(start.getTime() + 10) })),
      'not_found',
    )
    assert.equal(codeOf(() => store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 20) })), 'cancelled')
    assert.equal(
      codeOf(() => store.startFocusSession(30, { id: owner.id, capability: other.capability, now: new Date(start.getTime() + 30) })),
      'cancelled',
    )
  })

  it('keeps the owner cancellation after foreign stops fill the default id list', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    const cap = defaultCancellationLimits.maxTombstones
    for (let i = 0; i < cap; i += 1) {
      const foreign = mintFocusCredentials()
      assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: foreign.capability, now: start })), 'not_found')
    }
    assert.equal(
      codeOf(() => store.endFocusSession(owner.id, { capability: owner.capability, now: new Date(start.getTime() + 10) })),
      'not_found',
    )
    assert.equal(codeOf(() => store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 20) })), 'cancelled')
  })

  it('keeps an earlier owner cancellation when foreign stops then fill the list', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: owner.capability, now: start })), 'not_found')
    const cap = defaultCancellationLimits.maxTombstones
    for (let i = 0; i < cap; i += 1) {
      const foreign = mintFocusCredentials()
      assert.equal(
        codeOf(() => store.endFocusSession(owner.id, { capability: foreign.capability, now: new Date(start.getTime() + 10) })),
        'not_found',
      )
    }
    assert.equal(codeOf(() => store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 20) })), 'cancelled')
    assert.equal(
      codeOf(() => store.getFocusSession(owner.id, { capability: owner.capability, now: new Date(start.getTime() + 20) })),
      'not_found',
    )
  })

  it('refuses a further cancellation instead of erasing one already stored', () => {
    const store = createFocusSessions(new MemoryFocusSessionRepository(), {
      limits: { maxCancellationInsertsPerWindow: 1, cancellationWindowMs: 60_000 },
    })
    const owner = mintFocusCredentials()
    const foreign = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: owner.capability, now: start })), 'not_found')
    assert.equal(
      codeOf(() => store.endFocusSession(owner.id, { capability: owner.capability, now: new Date(start.getTime() + 5) })),
      'not_found',
    )
    assert.equal(
      codeOf(() => store.endFocusSession(owner.id, { capability: foreign.capability, now: new Date(start.getTime() + 10) })),
      'rate_limited',
    )
    assert.equal(codeOf(() => store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 20) })), 'cancelled')
    const untouched = mintFocusCredentials()
    assert.equal(store.startFocusSession(30, { ...untouched, now: new Date(start.getTime() + 30) }).status, 'running')
  })

  it('does not let a saturated foreign-only flood block the owner create', () => {
    const store = newStore()
    const owner = mintFocusCredentials()
    const cap = defaultCancellationLimits.maxTombstones
    for (let i = 0; i < cap; i += 1) {
      const foreign = mintFocusCredentials()
      assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: foreign.capability, now: start })), 'not_found')
    }
    assert.equal(store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 10) }).status, 'running')
    assert.equal(
      store.getFocusSession(owner.id, { capability: owner.capability, now: new Date(start.getTime() + 10) }).status,
      'running',
    )
  })

  it('refuses a new id once the cancellation id cap is full and keeps the stored one', () => {
    const store = createFocusSessions(new MemoryFocusSessionRepository(), { limits: { maxTombstones: 1 } })
    const owner = mintFocusCredentials()
    const other = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(owner.id, { capability: owner.capability, now: start })), 'not_found')
    assert.equal(
      codeOf(() => store.endFocusSession(other.id, { capability: other.capability, now: new Date(start.getTime() + 10) })),
      'over_capacity',
    )
    assert.equal(codeOf(() => store.startFocusSession(30, { ...owner, now: new Date(start.getTime() + 20) })), 'cancelled')
    assert.equal(store.startFocusSession(30, { ...other, now: new Date(start.getTime() + 30) }).status, 'running')
  })

  it('forgets a cancellation after it expires', () => {
    const store = createFocusSessions(new MemoryFocusSessionRepository(), { limits: { tombstoneTtlMs: 1_000 } })
    const credentials = mintFocusCredentials()
    assert.equal(codeOf(() => store.endFocusSession(credentials.id, { capability: credentials.capability, now: start })), 'not_found')
    assert.equal(
      codeOf(() => store.startFocusSession(30, { ...credentials, now: new Date(start.getTime() + 999) })),
      'cancelled',
    )
    assert.equal(store.startFocusSession(30, { ...credentials, now: new Date(start.getTime() + 1_000) }).status, 'running')
  })

  it('reloads a cancellation from SQLite and still blocks that create', () => {
    const opened: SqliteDatabase[] = []
    const directory = mkdtempSync(join(tmpdir(), 'focus-cancel-'))
    const filename = join(directory, 'app.db')
    const open = () => {
      const database = openSqliteDatabase(filename)
      opened.push(database)
      return database
    }
    try {
      const database = open()
      migrate(database, migrationsDirectory)
      const credentials = mintFocusCredentials()
      const store = createFocusSessions(new SqliteFocusSessionRepository(database))
      assert.equal(codeOf(() => store.endFocusSession(credentials.id, { capability: credentials.capability, now: start })), 'not_found')
      const reloaded = createFocusSessions(new SqliteFocusSessionRepository(open()))
      assert.equal(codeOf(() => reloaded.startFocusSession(30, { ...credentials, now: new Date(start.getTime() + 10) })), 'cancelled')
      assert.equal(
        codeOf(() => reloaded.getFocusSession(credentials.id, { capability: credentials.capability })),
        'not_found',
      )
    } finally {
      for (const database of opened) database.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
