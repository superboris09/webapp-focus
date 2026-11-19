import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  BODY_INVALID,
  FOLLOW_WINDOW_MS,
  TASKS_INVALID,
  TEXT_TOO_LONG,
  WEEK_INVALID,
  ZONE_INVALID,
  buildWeekSummary,
  energyForSession,
  formatDuration,
  parseReflectionBody,
  parseWeekQuery,
  summaryTone,
  type BrainFact,
  type CheckInFact,
  type FocusFact,
  type NoteFact,
  type WeekFacts,
} from './domain.js'
import { weekWindow, zonedParts } from './week.js'

const FULL_SENTENCE =
  'You finished 3 focus sessions. Focus time was 1 hr 25 min. Wednesday had the most focus time. Brain dump: 4 thoughts, 1 task created, 1 task completed, and 1 thought saved as a note. 1 open task can carry into next week. Energy was highest in the morning. 2 notes were added.'

describe('week boundaries', () => {
  it('uses Monday 00:00 inclusive and next Monday 00:00 exclusive in UTC', () => {
    const week = weekWindow('2026-11-16', 'UTC')
    assert.ok(week)
    assert.equal(new Date(week.startMs).toISOString(), '2026-11-16T00:00:00.000Z')
    assert.equal(new Date(week.endMs).toISOString(), '2026-11-23T00:00:00.000Z')
    assert.equal(week.weekEnd, '2026-11-22')
    assert.equal(week.days[0]?.label, 'Monday')
    assert.equal(week.days[6]?.date, '2026-11-22')
    const summary = summarize('UTC', [
      focus('edge-in', '2026-11-16T00:00:00.000Z', 60),
      focus('edge-out', '2026-11-23T00:00:00.000Z', 60),
      focus('before', '2026-11-15T23:59:59.999Z', 60),
    ])
    assert.equal(summary.focus.sessionsCompleted, 1)
    assert.equal(summary.focus.days[0]?.sessions, 1)
    assert.equal(summary.focus.bestDay?.label, 'Monday')
  })

  it('keeps a Sunday evening in Los Angeles inside the week that UTC already calls Monday', () => {
    const week = weekWindow('2026-11-09', 'America/Los_Angeles')
    assert.ok(week)
    assert.equal(new Date(week.endMs).toISOString(), '2026-11-16T08:00:00.000Z')
    const summary = summarize('America/Los_Angeles', [
      focus('sunday-local', '2026-11-16T07:30:00.000Z', 600),
      focus('monday-local', '2026-11-16T08:00:00.000Z', 600),
    ], '2026-11-09')
    assert.equal(summary.focus.sessionsCompleted, 1)
    assert.equal(summary.focus.days[6]?.label, 'Sunday')
    assert.equal(summary.focus.days[6]?.seconds, 600)
    assert.equal(summary.focus.bestDay?.label, 'Sunday')
  })

  it('starts a Pacific/Kiritimati Monday while it is still Sunday in UTC', () => {
    const week = weekWindow('2026-11-16', 'Pacific/Kiritimati')
    assert.ok(week)
    assert.equal(new Date(week.startMs).toISOString(), '2026-11-15T10:00:00.000Z')
    const onTheDot = new Date(week.startMs).toISOString()
    const justBefore = new Date(week.startMs - 1000).toISOString()
    const summary = summarize('Pacific/Kiritimati', [
      focus('monday-local', onTheDot, 120),
      focus('still-last-week', justBefore, 120),
    ])
    assert.equal(summary.focus.sessionsCompleted, 1)
    assert.equal(summary.focus.bestDay?.label, 'Monday')
  })

  it('shrinks a New York spring-forward week and lengthens the fall-back week', () => {
    const spring = weekWindow('2026-03-02', 'America/New_York')
    const autumn = weekWindow('2026-10-26', 'America/New_York')
    assert.ok(spring)
    assert.ok(autumn)
    assert.equal(new Date(spring.startMs).toISOString(), '2026-03-02T05:00:00.000Z')
    assert.equal(new Date(spring.endMs).toISOString(), '2026-03-09T04:00:00.000Z')
    assert.equal(spring.endMs - spring.startMs, 167 * 60 * 60 * 1000)
    assert.equal(new Date(autumn.startMs).toISOString(), '2026-10-26T04:00:00.000Z')
    assert.equal(new Date(autumn.endMs).toISOString(), '2026-11-02T05:00:00.000Z')
    assert.equal(autumn.endMs - autumn.startMs, 169 * 60 * 60 * 1000)
    const beforeEnd = new Date(spring.endMs - 1).toISOString()
    const atEnd = new Date(spring.endMs).toISOString()
    const summary = summarize(
      'America/New_York',
      [focus('still-sunday', beforeEnd, 30), focus('next-monday', atEnd, 30)],
      '2026-03-02',
    )
    assert.equal(summary.focus.sessionsCompleted, 1)
    assert.equal(summary.focus.bestDay?.label, 'Sunday')
  })

  it('does the same for a London daylight-saving week', () => {
    const spring = weekWindow('2026-03-23', 'Europe/London')
    const autumn = weekWindow('2026-10-19', 'Europe/London')
    assert.ok(spring)
    assert.ok(autumn)
    assert.equal(spring.endMs - spring.startMs, 167 * 60 * 60 * 1000)
    assert.equal(autumn.endMs - autumn.startMs, 169 * 60 * 60 * 1000)
    assert.equal(new Date(spring.endMs).toISOString(), '2026-03-29T23:00:00.000Z')
    assert.equal(new Date(autumn.startMs).toISOString(), '2026-10-18T23:00:00.000Z')
  })

  it('rejects a Tuesday, a bad zone, and a missing zone', () => {
    assert.equal(weekWindow('2026-11-17', 'UTC'), null)
    assert.equal(weekWindow('2026-11-16', 'Not/AZone'), null)
    assert.equal(weekWindow('2026-02-31', 'UTC'), null)
    const tuesday = parseWeekQuery('2026-11-17', 'UTC', Date.parse('2026-11-19T12:00:00.000Z'))
    assert.equal(tuesday.ok, false)
    if (!tuesday.ok) assert.equal(tuesday.message, WEEK_INVALID)
    const zone = parseWeekQuery('2026-11-16', 'Not/AZone', Date.now())
    assert.equal(zone.ok, false)
    if (!zone.ok) assert.equal(zone.message, ZONE_INVALID)
    const blank = parseWeekQuery('2026-11-16', '  UTC  ', Date.now())
    assert.equal(blank.ok, false)
  })

  it('defaults an empty week to the Monday of the given zone', () => {
    const now = Date.parse('2026-11-19T15:30:00.000Z')
    const tokyo = zonedParts(now, 'Asia/Tokyo')
    const utc = zonedParts(now, 'UTC')
    assert.equal(tokyo?.weekday, 5)
    assert.equal(tokyo?.hour, 0)
    assert.equal(utc?.weekday, 4)
    const parsed = parseWeekQuery('', 'Asia/Tokyo', now)
    assert.equal(parsed.ok, true)
    if (parsed.ok) assert.equal(parsed.value.weekStart, '2026-11-16')
    const utcWeek = parseWeekQuery(undefined, 'UTC', now)
    assert.equal(utcWeek.ok, true)
    if (utcWeek.ok) assert.equal(utcWeek.value.weekStart, '2026-11-16')
  })
})

describe('week summary', () => {
  it('counts the week without praise, and leaves sample numbers out of the sentence', () => {
    const summary = fullWeek()
    assert.equal(summary.sentence, FULL_SENTENCE)
    assert.equal(summary.quiet, false)
    assert.equal(summary.lowWeek, false)
    assert.equal(summaryTone(summary.sentence), true)
    assert.equal(summary.focus.sessionsCompleted, 3)
    assert.equal(summary.focus.totalSeconds, 5100)
    assert.equal(formatDuration(5100), '1 hr 25 min')
    assert.deepEqual(
      summary.focus.days.map((day) => day.seconds),
      [1500, 0, 3000, 0, 0, 0, 600],
    )
    assert.equal(summary.brainDump.thoughtsCaptured, 4)
    assert.equal(summary.brainDump.tasksCreated, 1)
    assert.equal(summary.brainDump.tasksCompleted, 1)
    assert.equal(summary.brainDump.notesSaved, 1)
    assert.equal(summary.brainDump.openTaskCount, 1)
    assert.equal(summary.brainDump.openTasks[0]?.text, 'Carry the lab report')
    assert.deepEqual(summary.checkIn.distribution, { low: 1, okay: 1, great: 2 })
    assert.equal(summary.checkIn.highest?.when, 'in the morning')
    assert.deepEqual(
      summary.checkIn.sessionsByEnergy.map((row) => [row.energy, row.sessions]),
      [
        ['low', 0],
        ['okay', 1],
        ['great', 1],
      ],
    )
    assert.equal(summary.notes.available, true)
    if (summary.notes.available) {
      assert.equal(summary.notes.count, 2)
      assert.deepEqual(
        summary.notes.created.map((note) => note.name),
        ['Cells.md', 'Essay plan.md'],
      )
    }
    assert.equal(summary.sentence.includes('sample'), false)
  })

  it('uses a kind sentence for a quiet week and a low week', () => {
    const quiet = summarize('UTC', [])
    assert.equal(quiet.quiet, true)
    assert.equal(quiet.lowWeek, false)
    assert.equal(
      quiet.sentence,
      'A quiet week. That is allowed. You can still leave a short note for next week.',
    )
    assert.equal(summaryTone(quiet.sentence), true)
    const low = buildWeekSummary(mustWeek(), {
      focus: [],
      brain: [],
      checkIns: [checkIn('c-low', '2026-11-18T15:00:00.000Z', 'okay', 'steady')],
      notes: [],
    }, null)
    assert.equal(low.lowWeek, true)
    assert.equal(low.sentence, 'Showing up counts. Energy stayed Okay.')
    assert.equal(summaryTone(low.sentence), true)
    const one = summarize('UTC', [focus('only', '2026-11-16T10:00:00.000Z', 1500)])
    assert.equal(
      one.sentence,
      'You finished 1 focus session. Showing up counts. Focus time was 25 min. Monday had the most focus time.',
    )
    assert.equal(one.lowWeek, true)
  })

  it('names the weekday when one day clearly had the highest energy', () => {
    const summary = buildWeekSummary(mustWeek(), {
      focus: [],
      brain: [],
      checkIns: [
        checkIn('mon', '2026-11-16T15:00:00.000Z', 'okay', null),
        checkIn('wed-a', '2026-11-18T15:00:00.000Z', 'great', 'calm'),
        checkIn('wed-b', '2026-11-18T16:00:00.000Z', 'great', null),
        checkIn('wed-c', '2026-11-18T18:30:00.000Z', 'great', 'tired'),
      ],
      notes: [],
    }, null)
    assert.equal(summary.checkIn.highest?.energy, 'great')
    assert.equal(summary.checkIn.highest?.when, 'on Wednesday afternoon')
    assert.match(summary.sentence, /Energy was highest on Wednesday afternoon\./)
  })

  it('keeps an earlier day when focus time ties', () => {
    const summary = summarize('UTC', [
      focus('mon', '2026-11-16T10:00:00.000Z', 600),
      focus('wed', '2026-11-18T10:00:00.000Z', 600),
    ])
    assert.equal(summary.focus.bestDay?.label, 'Monday')
  })

  it('ignores pause timers, running timers, and a session outside the week', () => {
    const summary = summarize('UTC', [
      focus('pause', '2026-11-16T11:00:00.000Z', 300, 'pause'),
      { id: 'running', mode: 'work', status: 'running', startedAt: '2026-11-17T11:00:00.000Z', elapsedSeconds: 100 },
      focus('zero', '2026-11-17T12:00:00.000Z', 0),
      focus('next', '2026-11-23T00:00:00.000Z', 500),
    ])
    assert.equal(summary.focus.sessionsCompleted, 0)
    assert.equal(summary.quiet, true)
  })

  it('follows the latest check-in inside four hours, including the exact boundary', () => {
    const checkIns = [
      checkIn('early', '2026-11-16T10:00:00.000Z', 'low', null),
      checkIn('later', '2026-11-16T11:00:00.000Z', 'great', null),
    ]
    const inside = focus('inside', '2026-11-16T11:30:00.000Z', 60)
    assert.equal(energyForSession(inside, checkIns), 'great')
    const exact = focus('exact', new Date(Date.parse('2026-11-16T10:00:00.000Z') + FOLLOW_WINDOW_MS).toISOString(), 60)
    assert.equal(energyForSession(exact, [checkIns[0]!]), 'low')
    const over = focus(
      'over',
      new Date(Date.parse('2026-11-16T10:00:00.000Z') + FOLLOW_WINDOW_MS + 1).toISOString(),
      60,
    )
    assert.equal(energyForSession(over, [checkIns[0]!]), null)
    const before = focus('before', '2026-11-16T09:59:59.000Z', 60)
    assert.equal(energyForSession(before, checkIns), null)
    const summary = buildWeekSummary(mustWeek(), { focus: [inside], brain: [], checkIns, notes: [] }, null)
    assert.equal(summary.checkIn.sessionsByEnergy.find((row) => row.energy === 'great')?.sessions, 1)
    assert.equal(summary.checkIn.sessionsByEnergy.find((row) => row.energy === 'low')?.sessions, 0)
  })

  it('does not treat an older thought sorted this week as a task created this week', () => {
    const older: BrainFact = {
      id: 'old',
      text: 'From last month',
      bucket: 'task',
      done: false,
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-11-18T10:00:00.000Z',
    }
    const summary = buildWeekSummary(mustWeek(), { focus: [], brain: [older], checkIns: [], notes: [] }, null)
    assert.equal(summary.brainDump.thoughtsCaptured, 0)
    assert.equal(summary.brainDump.tasksCreated, 0)
    assert.equal(summary.brainDump.openTaskCount, 1)
    assert.match(summary.sentence, /Showing up counts\./)
    assert.match(summary.sentence, /1 open task can carry into next week\./)
  })

  it('leaves notes out of the sentence when they are not known', () => {
    const summary = buildWeekSummary(
      mustWeek(),
      { focus: [], brain: [], checkIns: [], notes: [note('hidden', '2026-11-16T10:00:00.000Z', 'Secret.md')] },
      null,
      { notesKnown: false },
    )
    assert.equal(summary.notes.available, false)
    assert.equal(summary.sentence.includes('note'), true)
    assert.equal(summary.sentence.includes('Secret'), false)
    assert.equal(summary.sentence.includes('1 note'), false)
    assert.equal(
      summary.sentence,
      'A quiet week on this device. That is allowed. You can still leave a short note for next week.',
    )
  })
})

describe('reflection validation', () => {
  const now = Date.parse('2026-11-19T12:00:00.000Z')

  it('accepts an empty reflection and trims text', () => {
    const parsed = parseReflectionBody({ weekStart: '2026-11-16', timeZone: 'UTC', wentWell: '  I started  ' }, now)
    assert.equal(parsed.ok, true)
    if (!parsed.ok) return
    assert.equal(parsed.value.wentWell, 'I started')
    assert.equal(parsed.value.wasHard, null)
    assert.equal(parsed.value.tryNext, null)
    assert.deepEqual(parsed.value.focusTaskIds, [])
    assert.equal(parsed.value.keepNewer, false)
  })

  it('rejects a long note, a bad task list, and a body that is not an object', () => {
    const long = parseReflectionBody(
      { weekStart: '2026-11-16', timeZone: 'UTC', wasHard: 'x'.repeat(2001) },
      now,
    )
    assert.equal(long.ok, false)
    if (!long.ok) assert.equal(long.message, TEXT_TOO_LONG)
    const tasks = parseReflectionBody(
      {
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        focusTaskIds: [
          '00000000-0000-4000-8000-000000000001',
          '00000000-0000-4000-8000-000000000002',
          '00000000-0000-4000-8000-000000000003',
        ],
      },
      now,
    )
    assert.equal(tasks.ok, false)
    if (!tasks.ok) assert.equal(tasks.message, TASKS_INVALID)
    const duplicate = parseReflectionBody(
      {
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        focusTaskIds: ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001'],
      },
      now,
    )
    assert.equal(duplicate.ok, false)
    const broken = parseReflectionBody(null, now)
    assert.equal(broken.ok, false)
    if (!broken.ok) assert.equal(broken.message, BODY_INVALID)
    const nul = parseReflectionBody({ weekStart: '2026-11-16', timeZone: 'UTC', tryNext: 'a\0b' }, now)
    assert.equal(nul.ok, false)
  })

  it('requires a timestamp when an import should keep the newer copy', () => {
    const missing = parseReflectionBody({ weekStart: '2026-11-16', timeZone: 'UTC', keepNewer: true }, now)
    assert.equal(missing.ok, false)
    const parsed = parseReflectionBody(
      {
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        keepNewer: true,
        updatedAt: '2026-11-18T00:00:00.000Z',
        focusTaskIds: ['00000000-0000-4000-8000-0000000000AA'],
      },
      now,
    )
    assert.equal(parsed.ok, true)
    if (parsed.ok) {
      assert.equal(parsed.value.keepNewer, true)
      assert.deepEqual(parsed.value.focusTaskIds, ['00000000-0000-4000-8000-0000000000aa'])
    }
  })
})

function mustWeek() {
  const week = weekWindow('2026-11-16', 'UTC')
  assert.ok(week)
  return week
}

function fullWeek() {
  const facts: WeekFacts = {
    focus: [
      focus('mon', '2026-11-16T10:00:00.000Z', 1500),
      focus('wed', '2026-11-18T10:00:00.000Z', 3000),
      focus('pause', '2026-11-18T12:00:00.000Z', 300, 'pause'),
      { id: 'running', mode: 'work', status: 'running', startedAt: '2026-11-17T10:00:00.000Z', elapsedSeconds: 0 },
      focus('sun', '2026-11-22T23:00:00.000Z', 600),
      focus('before', '2026-11-15T23:00:00.000Z', 600),
      focus('after', '2026-11-23T00:00:00.000Z', 600),
    ],
    brain: [
      brain('b1', 'Buy milk', 'inbox', false, '2026-11-16T09:00:00.000Z', '2026-11-16T09:00:00.000Z'),
      brain('b2', 'Read chapter 1', 'task', true, '2026-11-17T09:00:00.000Z', '2026-11-17T18:00:00.000Z'),
      brain('b3', 'Lecture idea', 'note', false, '2026-11-18T09:00:00.000Z', '2026-11-18T11:00:00.000Z'),
      brain('b4', 'noise', 'discarded', false, '2026-11-19T09:00:00.000Z', '2026-11-19T09:00:00.000Z'),
      brain('b5', 'Carry the lab report', 'task', false, '2026-11-10T09:00:00.000Z', '2026-11-10T09:00:00.000Z'),
      brain('b6', 'Next week task', 'task', false, '2026-11-23T09:00:00.000Z', '2026-11-23T09:00:00.000Z'),
    ],
    checkIns: [
      checkIn('c1', '2026-11-16T08:00:00.000Z', 'great', 'calm', 'ready'),
      checkIn('c2', '2026-11-16T09:30:00.000Z', 'okay', null),
      checkIn('c3', '2026-11-18T09:00:00.000Z', 'low', 'tired'),
      checkIn('c4', '2026-11-18T09:30:00.000Z', 'great', 'steady'),
    ],
    notes: [
      note('n1', '2026-11-16T12:00:00.000Z', 'Cells.md'),
      note('n2', '2026-11-20T12:00:00.000Z', 'Essay plan.md'),
      note('n3', '2026-11-10T12:00:00.000Z', 'Old.md'),
    ],
  }
  return buildWeekSummary(mustWeek(), facts, null)
}

function summarize(timeZone: string, focusRows: FocusFact[], weekStart = '2026-11-16') {
  const week = weekWindow(weekStart, timeZone)
  assert.ok(week)
  return buildWeekSummary(week, { focus: focusRows, brain: [], checkIns: [], notes: [] }, null)
}

function focus(id: string, startedAt: string, elapsedSeconds: number, mode: 'work' | 'pause' = 'work'): FocusFact {
  return { id, mode, status: 'stopped', startedAt, elapsedSeconds }
}

function brain(
  id: string,
  text: string,
  bucket: BrainFact['bucket'],
  done: boolean,
  createdAt: string,
  updatedAt: string,
): BrainFact {
  return { id, text, bucket, done, createdAt, updatedAt }
}

function checkIn(
  id: string,
  createdAt: string,
  energy: CheckInFact['energy'],
  mood: CheckInFact['mood'],
  note: string | null = null,
): CheckInFact {
  return { id, energy, mood, note, createdAt }
}

function note(id: string, createdAt: string, name: string): NoteFact {
  return { id, name, createdAt }
}
