import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  aggregatePerformance,
  dateInTimeZone,
  percentOf,
  type PerformanceFacts,
} from './domain.js'

const STUDENT = 'student-a'
const OTHER = 'student-b'
const NOW = new Date('2026-12-20T15:00:00.000Z')

function emptyFacts(): PerformanceFacts {
  return { sessions: [], notes: [], slices: [], checkIns: [] }
}

describe('percentOf', () => {
  it('returns 0 when the whole is 0 or missing', () => {
    assert.equal(percentOf(4, 0), 0)
    assert.equal(percentOf(0, 0), 0)
    assert.equal(percentOf(1, -3), 0)
    assert.equal(percentOf(Number.NaN, 10), 0)
    assert.equal(percentOf(5, Number.POSITIVE_INFINITY), 0)
  })

  it('rounds a real share and never exceeds 100', () => {
    assert.equal(percentOf(1, 3), 33)
    assert.equal(percentOf(2, 3), 67)
    assert.equal(percentOf(12, 10), 100)
  })
})

describe('dateInTimeZone', () => {
  it('places a UTC evening on the next calendar day in Auckland', () => {
    assert.equal(dateInTimeZone('2026-12-20T12:30:00.000Z', 'Pacific/Auckland'), '2026-12-21')
    assert.equal(dateInTimeZone('2026-12-20T12:30:00.000Z', 'UTC'), '2026-12-20')
  })

  it('keeps a late UTC evening on the previous day in New York', () => {
    assert.equal(dateInTimeZone('2026-12-21T03:30:00.000Z', 'America/New_York'), '2026-12-20')
    assert.equal(dateInTimeZone('2026-12-21T03:30:00.000Z', 'UTC'), '2026-12-21')
  })

  it('follows the spring-forward jump in Europe/Berlin', () => {
    // 2026-03-29 01:00 UTC is 03:00 CEST after the clocks jump.
    assert.equal(dateInTimeZone('2026-03-29T00:30:00.000Z', 'Europe/Berlin'), '2026-03-29')
    assert.equal(dateInTimeZone('2026-03-28T23:30:00.000Z', 'Europe/Berlin'), '2026-03-29')
  })

  it('rejects an unreadable timestamp', () => {
    assert.equal(dateInTimeZone('not-a-date', 'UTC'), null)
  })
})

describe('aggregatePerformance', () => {
  it('returns zeros when the student has no data', () => {
    const snapshot = aggregatePerformance(emptyFacts(), { studentId: STUDENT, timeZone: 'UTC', now: NOW })
    assert.deepEqual(snapshot.daily, [])
    assert.deepEqual(snapshot.notes, [])
    assert.deepEqual(snapshot.checkIns, [])
    assert.equal(snapshot.totals.pomodoroMinutes, 0)
    assert.equal(snapshot.totals.pomodoroFinished, 0)
    assert.equal(snapshot.totals.notesMinutes, 0)
    assert.equal(snapshot.totals.notesReadPercent, 0)
    assert.equal(snapshot.totals.checkIns, 0)
    assert.equal(snapshot.today, '2026-12-20')
  })

  it('counts only this student, ignores pause timers, and splits finished from ended early', () => {
    const snapshot = aggregatePerformance(
      {
        sessions: [
          {
            id: 'done',
            mode: 'work',
            durationSeconds: 1500,
            startedAt: '2026-12-20T10:00:00.000Z',
            status: 'stopped',
            elapsedSeconds: 1500,
            studentId: STUDENT,
          },
          {
            id: 'early',
            mode: 'work',
            durationSeconds: 1500,
            startedAt: '2026-12-20T11:00:00.000Z',
            status: 'stopped',
            elapsedSeconds: 400,
            studentId: STUDENT,
          },
          {
            id: 'pause',
            mode: 'pause',
            durationSeconds: 300,
            startedAt: '2026-12-20T11:30:00.000Z',
            status: 'stopped',
            elapsedSeconds: 300,
            studentId: STUDENT,
          },
          {
            id: 'other',
            mode: 'work',
            durationSeconds: 1500,
            startedAt: '2026-12-20T12:00:00.000Z',
            status: 'stopped',
            elapsedSeconds: 1500,
            studentId: OTHER,
          },
          {
            id: 'anon',
            mode: 'work',
            durationSeconds: 1500,
            startedAt: '2026-12-20T12:00:00.000Z',
            status: 'stopped',
            elapsedSeconds: 1500,
            studentId: null,
          },
        ],
        notes: [],
        slices: [],
        checkIns: [],
      },
      { studentId: STUDENT, timeZone: 'UTC', now: NOW },
    )
    assert.equal(snapshot.daily.length, 1)
    assert.equal(snapshot.daily[0]?.date, '2026-12-20')
    assert.equal(snapshot.totals.pomodoroFinished, 1)
    assert.equal(snapshot.totals.pomodoroEndedEarly, 1)
    assert.equal(Math.round(snapshot.totals.pomodoroMinutes), 32)
  })

  it('buckets the same instant onto different local days', () => {
    const facts: PerformanceFacts = {
      sessions: [
        {
          id: 'late',
          mode: 'work',
          durationSeconds: 600,
          startedAt: '2026-12-21T03:30:00.000Z',
          status: 'stopped',
          elapsedSeconds: 600,
          studentId: STUDENT,
        },
      ],
      notes: [],
      slices: [],
      checkIns: [{ id: 'c1', createdAt: '2026-12-21T03:30:00.000Z', energy: 'okay', mood: null }],
    }
    const utc = aggregatePerformance(facts, { studentId: STUDENT, timeZone: 'UTC', now: NOW })
    const ny = aggregatePerformance(facts, {
      studentId: STUDENT,
      timeZone: 'America/New_York',
      now: NOW,
    })
    assert.equal(utc.daily[0]?.date, '2026-12-21')
    assert.equal(ny.daily[0]?.date, '2026-12-20')
    assert.equal(utc.checkIns[0]?.date, '2026-12-21')
    assert.equal(ny.checkIns[0]?.date, '2026-12-20')
  })

  it('drops deleted notes and the viewer slices that belonged to them', () => {
    const snapshot = aggregatePerformance(
      {
        sessions: [],
        notes: [
          {
            id: 'live',
            name: 'Live note',
            topicId: null,
            topicName: null,
            maxPercent: 100,
            deleted: false,
          },
          {
            id: 'gone',
            name: 'Deleted note',
            topicId: null,
            topicName: null,
            maxPercent: 80,
            deleted: true,
          },
        ],
        slices: [
          { documentId: 'live', seconds: 120, createdAt: '2026-12-20T09:00:00.000Z' },
          { documentId: 'gone', seconds: 600, createdAt: '2026-12-20T09:00:00.000Z' },
        ],
        checkIns: [],
      },
      { studentId: STUDENT, timeZone: 'UTC', now: NOW },
    )
    assert.equal(snapshot.notes.length, 1)
    assert.equal(snapshot.notes[0]?.id, 'live')
    assert.equal(snapshot.totals.notesDone, 1)
    assert.equal(snapshot.totals.notesMinutes, 2)
    assert.equal(snapshot.totals.notesReadPercent, 100)
  })

  it('treats a note with no progress as not started and a partial note as in progress', () => {
    const snapshot = aggregatePerformance(
      {
        sessions: [],
        notes: [
          { id: 'a', name: 'A', topicId: null, topicName: null, maxPercent: 0, deleted: false },
          { id: 'b', name: 'B', topicId: 't', topicName: 'Chem', maxPercent: 40, deleted: false },
        ],
        slices: [],
        checkIns: [],
      },
      { studentId: STUDENT, timeZone: 'UTC', now: NOW },
    )
    assert.equal(snapshot.totals.notesNotStarted, 1)
    assert.equal(snapshot.totals.notesInProgress, 1)
    assert.equal(snapshot.totals.notesReadPercent, 20)
  })

  it('rolls linked minutes into the subject and keeps unlinked minutes separate', () => {
    const snapshot = aggregatePerformance(
      {
        sessions: [
          {
            id: 'linked',
            mode: 'work',
            durationSeconds: 1800,
            startedAt: '2026-12-20T10:00:00.000Z',
            status: 'stopped',
            elapsedSeconds: 1800,
            studentId: STUDENT,
            moduleId: '00000000-0000-4000-8000-0000000000aa',
            taskId: '00000000-0000-4000-8000-0000000000bb',
          },
          {
            id: 'open',
            mode: 'work',
            durationSeconds: 600,
            startedAt: '2026-12-20T11:00:00.000Z',
            status: 'stopped',
            elapsedSeconds: 600,
            studentId: STUDENT,
          },
        ],
        notes: [
          {
            id: 'own',
            name: 'Own',
            topicId: 'topic',
            topicName: 'Chem',
            maxPercent: 50,
            deleted: false,
            moduleId: '00000000-0000-4000-8000-0000000000aa',
            taskId: null,
            topicModuleId: '00000000-0000-4000-8000-0000000000cc',
            topicTaskId: null,
          },
          {
            id: 'inherited',
            name: 'Inherited',
            topicId: 'topic',
            topicName: 'Chem',
            maxPercent: 0,
            deleted: false,
            topicModuleId: '00000000-0000-4000-8000-0000000000cc',
            topicTaskId: '00000000-0000-4000-8000-0000000000dd',
          },
          {
            id: 'plain',
            name: 'Plain',
            topicId: null,
            topicName: null,
            maxPercent: 0,
            deleted: false,
          },
        ],
        slices: [
          { documentId: 'own', seconds: 1200, createdAt: '2026-12-20T09:00:00.000Z' },
          { documentId: 'inherited', seconds: 600, createdAt: '2026-12-20T09:10:00.000Z' },
          { documentId: 'plain', seconds: 300, createdAt: '2026-12-20T09:20:00.000Z' },
        ],
        checkIns: [
          {
            id: 'c-linked',
            createdAt: '2026-12-20T08:00:00.000Z',
            energy: 'great',
            mood: null,
            moduleId: '00000000-0000-4000-8000-0000000000aa',
            taskId: '00000000-0000-4000-8000-0000000000bb',
          },
          { id: 'c-open', createdAt: '2026-12-20T08:30:00.000Z', energy: 'okay', mood: null },
        ],
      },
      { studentId: STUDENT, timeZone: 'UTC', now: NOW },
    )

    assert.equal(snapshot.totals.pomodoroMinutes, 40)
    assert.equal(snapshot.totals.notesMinutes, 35)
    assert.equal(snapshot.totals.checkIns, 2)
    const linked = snapshot.links.find(
      (row) => row.moduleId === '00000000-0000-4000-8000-0000000000aa' && row.taskId === '00000000-0000-4000-8000-0000000000bb',
    )
    const ownNote = snapshot.links.find(
      (row) => row.moduleId === '00000000-0000-4000-8000-0000000000aa' && row.taskId === null,
    )
    const inherited = snapshot.links.find((row) => row.moduleId === '00000000-0000-4000-8000-0000000000cc')
    const unlinked = snapshot.links.find((row) => row.moduleId === null && row.taskId === null)
    assert.equal(linked?.pomodoroMinutes, 30)
    assert.equal(ownNote?.notesMinutes, 20)
    assert.equal(linked?.checkIns, 1)
    assert.equal(inherited?.notesMinutes, 10)
    assert.equal(unlinked?.pomodoroMinutes, 10)
    assert.equal(unlinked?.notesMinutes, 5)
    assert.equal(unlinked?.checkIns, 1)
    const minutes = snapshot.links.reduce(
      (sum, row) => sum + row.pomodoroMinutes + row.notesMinutes,
      0,
    )
    assert.equal(minutes, snapshot.totals.pomodoroMinutes + snapshot.totals.notesMinutes)
    assert.equal(snapshot.notes.find((note) => note.id === 'own')?.moduleId, '00000000-0000-4000-8000-0000000000aa')
    assert.equal(snapshot.notes.find((note) => note.id === 'inherited')?.taskId, '00000000-0000-4000-8000-0000000000dd')
    assert.equal(snapshot.notes.find((note) => note.id === 'plain')?.moduleId, null)
  })

  it('keeps a deleted module id on the rollup instead of dropping the hours', () => {
    const snapshot = aggregatePerformance(
      {
        sessions: [
          {
            id: 'gone',
            mode: 'work',
            durationSeconds: 900,
            startedAt: '2026-12-21T03:30:00.000Z',
            status: 'stopped',
            elapsedSeconds: 900,
            studentId: STUDENT,
            moduleId: 'deleted-module',
            taskId: 'deleted-task',
          },
        ],
        notes: [],
        slices: [],
        checkIns: [],
      },
      { studentId: STUDENT, timeZone: 'America/New_York', now: NOW },
    )
    assert.equal(snapshot.daily[0]?.date, '2026-12-20')
    assert.equal(snapshot.links[0]?.date, '2026-12-20')
    assert.equal(snapshot.links[0]?.moduleId, 'deleted-module')
    assert.equal(snapshot.links[0]?.pomodoroMinutes, 15)
    assert.equal(snapshot.totals.pomodoroMinutes, 15)
  })
})
