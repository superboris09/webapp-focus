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
})
