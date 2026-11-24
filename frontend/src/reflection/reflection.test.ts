import { describe, expect, it } from 'vitest'
import { ownerStamp, rememberDeviceUser, lockDeviceWrites } from '../device/deviceCopy'
import { UNSYNCED_LOGOUT_NOTE } from '../device/deviceCopy'
import { prepareLogout } from '../device/deviceSession'
import { ensureReflectionImport, resetReflectionImport } from './importGate'
import { accountSaveBody, guestReflection, importGuestReflections, importStoredReflections, keptAfterReflectionSave, persistReflection } from './actions'
import { parseSummary } from './client'
import {
  buildWeekSummary,
  type BrainFact,
  type CheckInFact,
  type FocusFact,
  type NoteFact,
  type WeekFacts,
} from './domain'
import { memoryStorage, readDraft, readGuestReflections, writeDraft, writeDismissedWeek, writeGuestReflections } from './guestStore'
import { decideNudge, loadReflectionNudge } from './nudge'
import { performancePreview, SAMPLE_DATA_LABEL } from './performancePreview'
import { DEMO_SNAPSHOT } from '../insights/data/demoFixture'
import {
  BRAIN_EMPTY,
  CHECK_IN_EMPTY,
  FOCUS_EMPTY,
  GUEST_STORAGE_KEY,
  GUEST_STORAGE_LABEL,
  NOTES_EMPTY,
  NOTES_GUEST,
  chipSelected,
  chooseForm,
  emptyForm,
  resolveForm,
  summaryLines,
  toggleChip,
  toggleFocusTask,
} from './present'
import { weekWindow } from './week'

const FULL_SENTENCE =
  'You finished 3 focus sessions. Focus time was 1 hr 25 min. Wednesday had the most focus time. Brain dump: 4 thoughts, 1 task created, 1 task completed, and 1 thought saved as a note. 1 open task can carry into next week. Energy was highest in the morning. 2 notes were added.'

describe('weekly summary', () => {
  it('renders a full week and keeps the sample performance label out of it', () => {
    const summary = fullWeek()
    expect(summary.sentence).toBe(FULL_SENTENCE)
    const lines = summaryLines(summary)
    expect(lines).toContain('3 focus sessions')
    expect(lines).toContain('Focus time: 1 hr 25 min')
    expect(lines).toContain('Best day: Wednesday')
    expect(lines).toContain('Monday: 25 min, 1 session')
    expect(lines).toContain('Wednesday: 50 min, 1 session')
    expect(lines).toContain('Low: 1 check-in')
    expect(lines).toContain('Great: 1 focus session after a check-in')
    expect(lines).toContain('Cells.md')
    expect(lines.join('\n')).not.toContain(SAMPLE_DATA_LABEL)
    expect(parseSummary(summary)?.sentence).toBe(FULL_SENTENCE)
  })

  it('uses kind empty states and a device sentence when notes are unknown', () => {
    const quiet = buildWeekSummary(mustWeek(), { focus: [], brain: [], checkIns: [], notes: [] }, null)
    const lines = summaryLines(quiet)
    expect(quiet.sentence).toBe('A quiet week. That is allowed. You can still leave a short note for next week.')
    expect(lines).toContain(FOCUS_EMPTY.title)
    expect(lines).toContain(FOCUS_EMPTY.detail)
    expect(lines).toContain(BRAIN_EMPTY.title)
    expect(lines).toContain(CHECK_IN_EMPTY.title)
    expect(lines).toContain(NOTES_EMPTY.title)
    expect(lines.join(' ')).not.toMatch(/shame|guilt|failed|behind|lazy|should have/i)

    const device = buildWeekSummary(mustWeek(), { focus: [], brain: [], checkIns: [], notes: [] }, null, {
      notesKnown: false,
      notesReason: 'guest',
    })
    expect(summaryLines(device)).toContain(NOTES_GUEST.title)
    expect(device.sentence).toBe(
      'A quiet week on this device. That is allowed. You can still leave a short note for next week.',
    )
  })

  it('labels performance as sample data and hides numbers when it is not a demo', () => {
    const preview = performancePreview(DEMO_SNAPSHOT)
    expect(preview.kind).toBe('sample')
    if (preview.kind !== 'sample') return
    expect(preview.label).toBe('Preview with sample data, not your real study data yet')
    expect(preview.modules.length).toBeGreaterThan(0)
    expect(preview.exam).not.toBeNull()
    const hidden = performancePreview({ ...DEMO_SNAPSHOT, isDemo: false })
    expect(hidden.kind).toBe('unavailable')
    expect(JSON.stringify(hidden)).not.toMatch(/\d/)
    const lines = summaryLines(fullWeek()).join('\n')
    expect(lines).not.toContain(preview.label)
    expect(lines).not.toContain(preview.study)
    expect(lines).not.toContain(`Estimate ${preview.kind === 'sample' ? preview.exam?.score : ''}`)
  })
})

describe('reflection form', () => {
  it('toggles chips and keeps at most two focus tasks', () => {
    expect(toggleChip('', 'I started')).toBe('I started')
    expect(chipSelected('I started', 'I started')).toBe(true)
    expect(toggleChip('I started\nI rested', 'I started')).toBe('I rested')
    expect(toggleFocusTask([], 'a')).toEqual(['a'])
    expect(toggleFocusTask(['a', 'b'], 'c')).toEqual(['a', 'b'])
    expect(toggleFocusTask(['a', 'b'], 'a')).toEqual(['b'])
  })

  it('restores a draft after a reload and lets the draft win over a saved reflection', () => {
    const storage = memoryStorage()
    const draft = { wentWell: 'Still typing', wasHard: 'Getting started', tryNext: '', focusTaskIds: ['task-1'] }
    expect(writeDraft(storage, '2026-11-16', draft).ok).toBe(true)
    const reloaded = memoryStorage(storage.dump)
    expect(readDraft(reloaded, '2026-11-16')).toEqual(draft)
    expect(readDraft(reloaded, '2026-11-09')).toBeNull()
    const saved = { ...emptyForm(), wentWell: 'Already saved' }
    expect(chooseForm(draft, saved, null, false).wentWell).toBe('Still typing')
    expect(resolveForm(null, saved).wentWell).toBe('Already saved')
  })

  it('keeps guest reflections on this device and imports them after sign-in', async () => {
    const storage = memoryStorage()
    const saved = await persistReflection({
      mode: 'guest',
      weekStart: '2026-11-09',
      timeZone: 'UTC',
      form: { wentWell: 'I rested', wasHard: '', tryNext: 'One short session', focusTaskIds: [] },
      storage,
      nowIso: '2026-11-15T12:00:00.000Z',
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.where).toBe('device')
    expect(saved.message).toBe(GUEST_STORAGE_LABEL)
    const stored = readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(stored[0]?.wentWell).toBe('I rested')
    expect(readGuestReflections('{')).toEqual([])
    expect(readGuestReflections('[]')).toEqual([])

    const broken = memoryStorage()
    const failing = {
      ...broken,
      setItem() {
        throw new Error('full')
      },
    }
    const lost = await persistReflection({
      mode: 'guest',
      weekStart: '2026-11-09',
      timeZone: 'UTC',
      form: { wentWell: 'Keep me', wasHard: '', tryNext: '', focusTaskIds: [] },
      storage: failing,
      nowIso: '2026-11-15T12:00:00.000Z',
    })
    expect(lost).toMatchObject({ ok: false })

    const older = { ...saved.reflection, weekStart: '2026-11-02', wentWell: 'Older' }
    const seen: string[] = []
    const result = await importGuestReflections([saved.reflection, older], async (item) => {
      seen.push(item.weekStart)
      return item.weekStart === '2026-11-09' ? { ok: true } : { ok: false }
    })
    expect(seen).toEqual(['2026-11-09', '2026-11-02'])
    expect(result.imported).toEqual(['2026-11-09'])
    expect(result.failed.map((item) => item.weekStart)).toEqual(['2026-11-02'])
    const kept = memoryStorage()
    expect(writeGuestReflections(kept, result.failed).ok).toBe(true)
    expect(readGuestReflections(kept.dump[GUEST_STORAGE_KEY] ?? null).map((item) => item.weekStart)).toEqual([
      '2026-11-02',
    ])
    expect(accountSaveBody(saved.reflection, 'UTC').keepNewer).toBe(true)
  })

  it('imports a guest reflection once and never into a second account', async () => {
    const ada = '00000000-0000-4000-8000-0000000000aa'
    const grace = '00000000-0000-4000-8000-0000000000bb'
    const storage = memoryStorage()
    writeGuestReflections(storage, [
      {
        weekStart: '2026-11-09',
        wentWell: 'From this device',
        wasHard: '',
        tryNext: '',
        focusTaskIds: [],
        updatedAt: '2026-11-15T12:00:00.000Z',
      },
    ])
    rememberDeviceUser(storage, ada)
    let calls = 0
    const first = await importStoredReflections(storage, async () => {
      calls += 1
      return { ok: true, kept: false }
    })
    expect(first.note).toBe('')
    expect(calls).toBe(1)
    expect(readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])

    rememberDeviceUser(storage, grace)
    const second = await importStoredReflections(storage, async () => {
      throw new Error('already imported')
    })
    expect(second.note).toBe('')
    expect(calls).toBe(1)
  })

  it('keeps an older guest reflection and hides one account’s copy from the next', async () => {
    const ada = '00000000-0000-4000-8000-0000000000aa'
    const grace = '00000000-0000-4000-8000-0000000000bb'
    const storage = memoryStorage()
    const older = {
      weekStart: '2026-11-09',
      wentWell: 'Older on this device',
      wasHard: '',
      tryNext: '',
      focusTaskIds: [],
      updatedAt: '2026-11-15T12:00:00.000Z',
    }
    writeGuestReflections(storage, [older])
    rememberDeviceUser(storage, ada)
    const held = await importStoredReflections(storage, async () => ({ ok: true, kept: true }))
    expect(held.note).toContain('newer version')
    expect(readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null)[0]?.wentWell).toBe('Older on this device')

    rememberDeviceUser(storage, grace)
    const skipped = await importStoredReflections(storage, async () => {
      throw new Error('grace must not receive ada’s reflection')
    })
    expect(skipped.note).toBe('')
    expect(guestReflection(storage, '2026-11-09')).toBeNull()

    rememberDeviceUser(storage, ada)
    const previous = globalThis.fetch
    globalThis.fetch = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    try {
      const saved = await persistReflection({
        mode: 'student',
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        form: { wentWell: 'Ada offline', wasHard: '', tryNext: '', focusTaskIds: [] },
        storage,
        nowIso: '2026-11-19T12:00:00.000Z',
      })
      expect(saved.ok).toBe(true)
    } finally {
      globalThis.fetch = previous
    }
    writeGuestReflections(storage, readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null), new Map([['2026-11-16', ownerStamp(ada)]]))
    rememberDeviceUser(storage, grace)
    expect(guestReflection(storage, '2026-11-16')).toBeNull()
    await importStoredReflections(storage, async (item) => {
      if (item.weekStart === '2026-11-16') throw new Error('ada’s offline reflection')
      return { ok: false }
    })
  })

  it('does not turn an unknown or locked save into a guest copy', async () => {
    const storage = memoryStorage()
    const form = { wentWell: 'Do not share me', wasHard: '', tryNext: '', focusTaskIds: [] as string[] }
    const unknown = await persistReflection({
      mode: 'offline',
      weekStart: '2026-11-16',
      timeZone: 'UTC',
      form,
      storage,
      nowIso: '2026-11-19T12:00:00.000Z',
    })
    expect(unknown.ok).toBe(false)
    expect(readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])

    lockDeviceWrites(storage)
    const locked = await persistReflection({
      mode: 'guest',
      weekStart: '2026-11-16',
      timeZone: 'UTC',
      form,
      storage,
      nowIso: '2026-11-19T12:00:00.000Z',
    })
    expect(locked.ok).toBe(false)
    expect(storage.dump[GUEST_STORAGE_KEY]).toBeUndefined()
  })

  it('keeps a reflection saved while an import is still running', async () => {
    const storage = memoryStorage()
    const first = {
      weekStart: '2026-11-09',
      wentWell: 'Imported',
      wasHard: '',
      tryNext: '',
      focusTaskIds: [] as string[],
      updatedAt: '2026-11-15T12:00:00.000Z',
    }
    writeGuestReflections(storage, [first])
    rememberDeviceUser(storage, '00000000-0000-4000-8000-0000000000aa')
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const pending = importStoredReflections(storage, async () => {
      writeGuestReflections(storage, [
        ...readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null),
        {
          weekStart: '2026-11-16',
          wentWell: 'Typed during import',
          wasHard: '',
          tryNext: '',
          focusTaskIds: [],
          updatedAt: '2026-11-19T12:00:00.000Z',
        },
      ])
      await gate
      return { ok: true, kept: false }
    })
    release()
    await pending
    const left = readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(left.map((item) => item.wentWell)).toEqual(['Typed during import'])
  })

  it('does not count an equal time as imported when the words differ', () => {
    const device = {
      weekStart: '2026-11-16',
      wentWell: 'On this device',
      wasHard: '',
      tryNext: '',
      focusTaskIds: [] as string[],
      updatedAt: '2026-11-19T12:00:00.000Z',
    }
    expect(
      keptAfterReflectionSave(device, {
        kept: true,
        wentWell: 'On the account',
        wasHard: null,
        tryNext: null,
        focusTaskIds: [],
      }),
    ).toBe(true)
    expect(
      keptAfterReflectionSave(device, {
        kept: true,
        wentWell: 'On this device',
        wasHard: null,
        tryNext: null,
        focusTaskIds: [],
      }),
    ).toBe(false)
  })

  it('keeps unsynced writing when logout cannot reach the account', async () => {
    const storage = memoryStorage()
    rememberDeviceUser(storage, '00000000-0000-4000-8000-0000000000aa')
    writeGuestReflections(
      storage,
      [
        {
          weekStart: '2026-11-16',
          wentWell: 'Still only here',
          wasHard: '',
          tryNext: '',
          focusTaskIds: [],
          updatedAt: '2026-11-19T12:00:00.000Z',
        },
      ],
      new Map([['2026-11-16', ownerStamp('00000000-0000-4000-8000-0000000000aa')!]]),
    )
    const ready = await prepareLogout(storage)
    expect(ready).toEqual({ ok: false, message: UNSYNCED_LOGOUT_NOTE })
    expect(readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null)[0]?.wentWell).toBe('Still only here')
  })

  it('starts a new reflection import after the previous one finishes and when the account changes', async () => {
    resetReflectionImport()
    let calls = 0
    const first = ensureReflectionImport('ada', '1', async () => {
      calls += 1
      return 'a'
    })
    const again = ensureReflectionImport('ada', '1', async () => {
      calls += 1
      return 'b'
    })
    expect(await first).toBe('a')
    expect(await again).toBe('a')
    expect(calls).toBe(1)
    const third = ensureReflectionImport('ada', '1', async () => {
      calls += 1
      return 'c'
    })
    expect(await third).toBe('c')
    const switched = ensureReflectionImport('grace', '2', async () => {
      calls += 1
      return 'd'
    })
    expect(await switched).toBe('d')
    expect(calls).toBe(3)
    resetReflectionImport()
  })

  it('keeps the typed reflection when the account cannot be reached', async () => {
    const storage = memoryStorage()
    rememberDeviceUser(storage, '00000000-0000-4000-8000-0000000000aa')
    const fetchMock = async () => {
      throw new Error('offline')
    }
    const previous = globalThis.fetch
    globalThis.fetch = fetchMock as typeof fetch
    try {
      const saved = await persistReflection({
        mode: 'student',
        weekStart: '2026-11-16',
        timeZone: 'UTC',
        form: { wentWell: 'Do not lose this', wasHard: 'Low energy', tryNext: '', focusTaskIds: [] },
        storage,
        nowIso: '2026-11-19T12:00:00.000Z',
      })
      expect(saved.ok).toBe(true)
      if (!saved.ok) return
      expect(saved.where).toBe('device')
      expect(saved.reflection.wentWell).toBe('Do not lose this')
      expect(readGuestReflections(storage.dump['focus.reflection.guest'] ?? null)[0]?.wasHard).toBe('Low energy')
    } finally {
      globalThis.fetch = previous
    }
  })
})

describe('reflection nudge', () => {
  const friday = Date.parse('2026-11-20T12:00:00.000Z')
  const thursday = Date.parse('2026-11-19T12:00:00.000Z')
  const sunday = Date.parse('2026-11-22T18:00:00.000Z')
  const monday = Date.parse('2026-11-23T12:00:00.000Z')
  const tokyoFriday = Date.parse('2026-11-19T15:30:00.000Z')

  it('shows on Friday to Sunday until the week is saved or dismissed', () => {
    expect(decideNudge({ nowMs: friday, timeZone: 'UTC', saved: false, dismissedWeek: null })).toEqual({
      show: true,
      weekStart: '2026-11-16',
    })
    expect(decideNudge({ nowMs: thursday, timeZone: 'UTC', saved: false, dismissedWeek: null }).show).toBe(false)
    expect(decideNudge({ nowMs: sunday, timeZone: 'UTC', saved: false, dismissedWeek: null }).show).toBe(true)
    expect(decideNudge({ nowMs: monday, timeZone: 'UTC', saved: false, dismissedWeek: null }).show).toBe(false)
    expect(decideNudge({ nowMs: friday, timeZone: 'UTC', saved: true, dismissedWeek: null }).show).toBe(false)
    expect(decideNudge({ nowMs: friday, timeZone: 'UTC', saved: false, dismissedWeek: '2026-11-16' }).show).toBe(false)
    expect(decideNudge({ nowMs: friday, timeZone: 'UTC', saved: null, dismissedWeek: null }).show).toBe(false)
    expect(decideNudge({ nowMs: tokyoFriday, timeZone: 'Asia/Tokyo', saved: false, dismissedWeek: null }).show).toBe(true)
    expect(decideNudge({ nowMs: tokyoFriday, timeZone: 'UTC', saved: false, dismissedWeek: null }).show).toBe(false)
  })

  it('reads guest storage, stays quiet offline, and remembers a dismissal', async () => {
    const storage = memoryStorage()
    const open = await loadReflectionNudge({
      nowMs: friday,
      timeZone: 'UTC',
      storage,
      readMode: async () => 'guest',
      savedOnAccount: async () => true,
    })
    expect(open.show).toBe(true)
    writeGuestReflections(storage, [
      {
        weekStart: '2026-11-16',
        wentWell: 'I started',
        wasHard: '',
        tryNext: '',
        focusTaskIds: [],
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
    ])
    const done = await loadReflectionNudge({
      nowMs: friday,
      timeZone: 'UTC',
      storage,
      readMode: async () => 'guest',
      savedOnAccount: async () => false,
    })
    expect(done.show).toBe(false)
    const offline = await loadReflectionNudge({
      nowMs: friday,
      timeZone: 'UTC',
      storage: memoryStorage(),
      readMode: async () => 'offline',
      savedOnAccount: async () => false,
    })
    expect(offline.show).toBe(false)
    const fresh = memoryStorage()
    expect(writeDismissedWeek(fresh, '2026-11-16').ok).toBe(true)
    const dismissed = await loadReflectionNudge({
      nowMs: friday,
      timeZone: 'UTC',
      storage: fresh,
      readMode: async () => 'student',
      savedOnAccount: async () => false,
    })
    expect(dismissed.show).toBe(false)
  })
})

function mustWeek() {
  const week = weekWindow('2026-11-16', 'UTC')
  if (!week) throw new Error('expected a week')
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
