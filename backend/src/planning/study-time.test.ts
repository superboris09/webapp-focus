import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createFocusSessions, listOwnedFocusHistory } from './focus-session.js'
import { MemoryFocusSessionRepository } from './memory-repository.js'
import {
  applyHeartbeat,
  buildStudyWeek,
  isHeartbeatWrite,
  MemoryStudyTimeRepository,
  parseHeartbeat,
  readStudyWeek,
  type ViewerSlice,
} from './study-time.js'

const STUDENT_A = '00000000-0000-4000-8000-0000000000a1'
const STUDENT_B = '00000000-0000-4000-8000-0000000000b1'
const DOCUMENT = '00000000-0000-4000-8000-0000000000c1'
const SLICE = '00000000-0000-4000-8000-0000000000d1'

describe('study week', () => {
  it('buckets this week and the same weekday last week in the requested timezone', () => {
    const week = buildStudyWeek({
      now: new Date('2026-11-11T12:00:00.000Z'),
      timeZone: 'Europe/Berlin',
      slices: [
        slice(STUDENT_A, '2026-11-09T08:00:00.000Z', 3600),
        slice(STUDENT_A, '2026-11-02T08:00:00.000Z', 7200),
        slice(STUDENT_A, '2026-11-08T23:30:00.000Z', 1800, 'edge'),
      ],
    })

    assert.equal(week.weekStart, '2026-11-09')
    assert.equal(week.timezone, 'Europe/Berlin')
    assert.equal(week.yMax, 10)
    assert.equal(week.yStep, 2)
    assert.deepEqual(
      week.days.map((day) => day.weekday),
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    )
    assert.equal(week.days[0]?.date, '2026-11-09')
    assert.equal(week.days[0]?.viewerHours, 1.5)
    assert.equal(week.days[0]?.lastWeekViewerHours, 2)
    assert.equal(week.days[2]?.weekday, 'Wed')
    assert.equal(week.days[2]?.viewerHours, 0)
    assert.equal(week.days[2]?.lastWeekViewerHours, 0)
  })

  it('rejects an unknown timezone and keeps one student’s slices away from another', async () => {
    const repository = new MemoryStudyTimeRepository()
    const rejected = await readStudyWeek(STUDENT_A, { week: 'current', timeZone: 'Not/AZone' }, { repository })
    assert.equal(rejected.status, 400)
    if (rejected.status !== 400) return
    assert.equal(rejected.body.error, 'invalid_query')

    const now = new Date('2026-11-11T12:00:00.000Z')
    const parsed = parseHeartbeat({
      documentId: DOCUMENT,
      sliceId: SLICE,
      clientStartedAt: '2020-01-01T00:00:00.000Z',
      seconds: 90,
    })
    assert.equal(isHeartbeatWrite(parsed), true)
    if (!isHeartbeatWrite(parsed)) return
    const first = await applyHeartbeat(STUDENT_A, parsed.value, repository, now)
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.deepEqual(first.body, { id: SLICE, seconds: 90 })

    const lower = await applyHeartbeat(STUDENT_A, { ...parsed.value, seconds: 15 }, repository, now)
    assert.equal(lower.ok && lower.body.seconds, 90)
    const higher = await applyHeartbeat(STUDENT_A, { ...parsed.value, seconds: 500 }, repository, now)
    assert.equal(higher.ok && higher.body.seconds, 210)

    const moved = await applyHeartbeat(
      STUDENT_A,
      { ...parsed.value, documentId: '00000000-0000-4000-8000-0000000000c2' },
      repository,
      now,
    )
    assert.equal(moved.ok, false)

    const other = await readStudyWeek(
      STUDENT_B,
      { week: 'current', timeZone: 'Europe/Berlin' },
      { now: new Date('2026-11-11T12:00:00.000Z'), repository },
    )
    assert.equal(other.status, 200)
    if (other.status !== 200) return
    assert.equal(other.body.days.reduce((sum, day) => sum + day.viewerHours, 0), 0)

    const owner = await readStudyWeek(
      STUDENT_A,
      { week: 'current', timeZone: 'Europe/Berlin' },
      { now: new Date('2026-11-11T12:00:00.000Z'), repository },
    )
    assert.equal(owner.status, 200)
    if (owner.status !== 200) return
    assert.equal(owner.body.days.reduce((sum, day) => sum + day.viewerHours, 0), 210 / 3600)
  })

  it('clamps one increase to 120 seconds and a Berlin day to 10 hours', async () => {
    const repository = new MemoryStudyTimeRepository()
    const now = new Date('2026-11-11T12:00:00.000Z')
    const parsed = parseHeartbeat({ documentId: DOCUMENT, sliceId: SLICE, seconds: 500 })
    assert.equal(isHeartbeatWrite(parsed), true)
    if (!isHeartbeatWrite(parsed)) return
    const first = await applyHeartbeat(STUDENT_A, parsed.value, repository, now)
    assert.equal(first.ok && first.body.seconds, 120)
    const again = await applyHeartbeat(STUDENT_A, { ...parsed.value, seconds: 500 }, repository, now)
    assert.equal(again.ok && again.body.seconds, 240)

    const day = new MemoryStudyTimeRepository()
    await day.save({
      studentId: STUDENT_A,
      documentId: DOCUMENT,
      sliceId: '00000000-0000-4000-8000-0000000000d2',
      createdAt: '2026-11-11T08:00:00.000Z',
      updatedAt: '2026-11-11T08:00:00.000Z',
      seconds: 10 * 3600 - 30,
    })
    const capped = await applyHeartbeat(
      STUDENT_A,
      { documentId: DOCUMENT, sliceId: '00000000-0000-4000-8000-0000000000d3', seconds: 90 },
      day,
      now,
    )
    assert.equal(capped.ok && capped.body.seconds, 30)
  })

  it('lists focus sessions for one student and leaves anonymous rows out', async () => {
    const repo = new MemoryFocusSessionRepository()
    const store = createFocusSessions(repo)
    const now = new Date('2026-11-11T10:00:00.000Z')
    store.startFocusSession(60, { studentId: STUDENT_A, mode: 'work', now })
    store.startFocusSession(60, { studentId: STUDENT_B, mode: 'pause', now })
    store.startFocusSession(60, { studentId: null, mode: 'work', now })

    const rows = listOwnedFocusHistory(repo, STUDENT_A, now)
    assert.equal(rows.length, 1)
    assert.equal(rows[0]?.mode, 'work')
    assert.equal(listOwnedFocusHistory(repo, STUDENT_B, now).length, 1)
    assert.equal(listOwnedFocusHistory(repo, '00000000-0000-4000-8000-0000000000ee', now).length, 0)
  })
})

function slice(studentId: string, createdAt: string, seconds: number, sliceId = SLICE): ViewerSlice {
  return {
    studentId,
    documentId: DOCUMENT,
    sliceId,
    createdAt,
    updatedAt: createdAt,
    seconds,
  }
}
