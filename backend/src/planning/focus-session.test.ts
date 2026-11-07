import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  FocusSessionError,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  endFocusSession,
  getFocusSession,
  startFocusSession,
} from './focus-session'

const start = new Date('2026-01-01T00:00:00.000Z')

describe('focus session duration', () => {
  it('accepts the timer maximum of 99:59:59 and rejects one second more', () => {
    assert.equal(MIN_DURATION_SECONDS, 1)
    assert.equal(MAX_DURATION_SECONDS, 359_999)
    const session = startFocusSession(MAX_DURATION_SECONDS, { now: start })
    assert.equal(session.durationSeconds, 359_999)
    assert.equal(session.status, 'running')
    assert.throws(
      () => startFocusSession(MAX_DURATION_SECONDS + 1),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'invalid_duration',
    )
    assert.equal(startFocusSession(86_401).durationSeconds, 86_401)
    assert.equal(startFocusSession(86_400).status, 'running')
  })
})

describe('focus session stop', () => {
  it('returns the first elapsed time when stop is repeated', () => {
    const session = startFocusSession(30, { now: start })
    const first = endFocusSession(session.id, { now: new Date('2026-01-01T00:00:10.000Z') })
    const second = endFocusSession(session.id, { now: new Date('2026-01-01T00:00:40.000Z') })
    assert.deepEqual(first, { id: session.id, status: 'stopped', elapsedSeconds: 10 })
    assert.deepEqual(second, first)
    assert.equal(getFocusSession(session.id, { now: new Date('2026-01-01T00:01:00.000Z') }).status, 'stopped')
  })
})

describe('focus session ownership', () => {
  it('hides an owned session from everyone else and leaves anonymous sessions readable', () => {
    const owned = startFocusSession(25, { studentId: 'student-a', now: start })
    assert.equal(getFocusSession(owned.id, { studentId: 'student-a' }).id, owned.id)
    assert.throws(
      () => getFocusSession(owned.id, { studentId: 'student-b' }),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'not_found',
    )
    assert.throws(
      () => endFocusSession(owned.id),
      (error: unknown) => error instanceof FocusSessionError && error.code === 'not_found',
    )
    assert.equal(getFocusSession(owned.id, { studentId: 'student-a' }).status, 'running')

    const anon = startFocusSession(25, { now: start })
    assert.equal(getFocusSession(anon.id, { studentId: 'student-a' }).id, anon.id)
    assert.equal(endFocusSession(anon.id, { now: new Date('2026-01-01T00:00:04.000Z') }).elapsedSeconds, 4)
  })
})
