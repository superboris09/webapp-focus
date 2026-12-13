import { describe, expect, it } from 'vitest'
import { accountSaveBody, bringInReflections, cachedImport, importGuestReflections, persistReflection, reflectionCanSave, syncAccountReflections } from './actions'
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
  it('pauses reflection sync on a 401 and keeps the rest', async () => {
    const storage = memoryStorage()
    await persistReflection({
      mode: 'offline',
      userId: 'ada',
      weekStart: '2026-11-16',
      timeZone: 'UTC',
      form: { wentWell: 'first', wasHard: '', tryNext: '', focusTaskIds: [] },
      storage,
      nowIso: '2026-11-20T10:00:00.000Z',
    })
    await persistReflection({
      mode: 'offline',
      userId: 'ada',
      weekStart: '2026-11-09',
      timeZone: 'UTC',
      form: { wentWell: 'second', wasHard: '', tryNext: '', focusTaskIds: [] },
      storage,
      nowIso: '2026-11-20T11:00:00.000Z',
    })
    const seen: string[] = []
    await syncAccountReflections(storage, 'ada', async (item) => {
      seen.push(item.weekStart)
      return { ok: false, status: 401 }
    })
    expect(seen).toHaveLength(1)
    const left = readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null).map((item) => item.weekStart)
    expect(left.sort()).toEqual(['2026-11-09', '2026-11-16'])
  })

  it('does not save a reflection while the week is still loading', () => {
    expect(reflectionCanSave('loading')).toBe(false)
    expect(reflectionCanSave('ready')).toBe(true)
  })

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

  it('brings an unlabeled reflection in only when asked, and keeps one the account refused', async () => {
    const storage = memoryStorage()
    writeGuestReflections(storage, [
      {
        weekStart: '2026-11-16',
        wentWell: 'old week',
        wasHard: '',
        tryNext: '',
        focusTaskIds: [],
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
    ])
    const offline = await persistReflection({
      mode: 'offline',
      userId: null,
      weekStart: '2026-11-09',
      timeZone: 'UTC',
      form: { wentWell: 'while signed out', wasHard: '', tryNext: '', focusTaskIds: [] },
      storage,
      nowIso: '2026-11-20T11:00:00.000Z',
    })
    expect(offline.ok).toBe(true)
    const seen: string[] = []
    const brought = await bringInReflections(storage, async (item) => {
      seen.push(item.weekStart)
      return item.weekStart === '2026-11-16' ? { ok: true } : { ok: false }
    })
    expect(seen.sort()).toEqual(['2026-11-09', '2026-11-16'])
    expect(brought.imported).toEqual(['2026-11-16'])
    expect(readGuestReflections(storage.dump[GUEST_STORAGE_KEY] ?? null).map((item) => item.weekStart)).toEqual(['2026-11-09'])
  })

  it('drops a failed reflection import from the cache so the next open can try again', async () => {
    const cache = new Map<string, Promise<string>>()
    let calls = 0
    const failed = await cachedImport(cache, 'ada', async () => {
      calls += 1
      return 'Some reflections saved on this device are still waiting to join your account.'
    })
    expect(failed.length).toBeGreaterThan(0)
    expect(cache.has('ada')).toBe(false)
    await cachedImport(cache, 'ada', async () => {
      calls += 1
      return ''
    })
    const again = cachedImport(cache, 'ada', async () => {
      calls += 1
      return ''
    })
    await again
    expect(calls).toBe(2)
    expect(cache.has('ada')).toBe(true)
  })

  it('keeps the typed reflection when the account cannot be reached', async () => {
    const storage = memoryStorage()
    const fetchMock = async () => {
      throw new Error('offline')
    }
    const previous = globalThis.fetch
    globalThis.fetch = fetchMock as typeof fetch
    try {
      const saved = await persistReflection({
        mode: 'student',
        userId: 'ada',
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
        deviceOwner: 'guest',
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
    expect(writeDismissedWeek(fresh, '2026-11-16', { kind: 'account', id: 'ada' }).ok).toBe(true)
    const dismissed = await loadReflectionNudge({
      nowMs: friday,
      timeZone: 'UTC',
      storage: fresh,
      readMode: async () => 'student',
      savedOnAccount: async () => false,
      userId: 'ada',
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
