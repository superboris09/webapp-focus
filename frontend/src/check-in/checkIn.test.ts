import { describe, expect, it } from 'vitest'
import { importGuestCheckIns, persistCheckIn, skipWithoutSaving, upsertCheckIn } from './actions'
import { QUEUE_STORAGE_KEY, loadDeviceCopies } from './deviceQueue'
import { memoryStorage, readGuestCheckIns, writeGuestCheckIns } from './guestStore'
import {
  ACCOUNT_KEPT_ON_DEVICE,
  DEVICE_SAVE_FAILED,
  ENERGY_REQUIRED,
  GUEST_STORAGE_KEY,
  GUEST_STORAGE_LABEL,
  MIN_CHECKINS_FOR_SUMMARY,
  PROMPT_STORAGE_KEY,
  completeCheckIn,
  emptyDraft,
  insightsEmptyCopy,
  matchingTasks,
  openTasks,
  readPromptEnabled,
  selectEnergy,
  selectMood,
  setNote,
  shouldShowTimerPrompt,
  skipCheckIn,
  suggest,
  suggestedClock,
  summarizeCheckIns,
  taskSize,
  timerHref,
  writePromptEnabled,
  type CheckIn,
  type OpenTask,
} from './model'

const NOW = '2026-11-18T15:00:00.000Z'
const LATER = '2026-11-18T16:00:00.000Z'

function checkIn(partial: Partial<CheckIn> & Pick<CheckIn, 'id' | 'energy' | 'createdAt'>): CheckIn {
  return { mood: null, note: null, ...partial }
}

function task(id: string, text: string, createdAt = NOW): OpenTask {
  return { id, text, createdAt }
}

const TINY = 'Reply to Sam'
const SMALL = 'Read the first two pages of chapter three'
const BIGGER = 'Write the opening paragraph of the history essay and list the three sources you will use'

describe('check-in flow', () => {
  it('needs an energy choice and keeps mood and note optional', () => {
    const draft = emptyDraft()
    expect(completeCheckIn(draft, NOW, 'id-0')).toEqual({ ok: false, message: ENERGY_REQUIRED })

    const chosen = selectEnergy(draft, 'low')
    const saved = completeCheckIn(chosen, NOW, 'id-1')
    expect(saved).toEqual({
      ok: true,
      checkIn: { id: 'id-1', energy: 'low', mood: null, note: null, createdAt: NOW },
    })

    const withMood = setNote(selectMood(chosen, 'tired'), '  sleepy  ')
    const full = completeCheckIn(withMood, NOW, 'id-2')
    expect(full.ok).toBe(true)
    if (!full.ok) return
    expect(full.checkIn.mood).toBe('tired')
    expect(full.checkIn.note).toBe('sleepy')
    expect(completeCheckIn(setNote(chosen, 'a'.repeat(281)), NOW, 'id-3').ok).toBe(false)
  })

  it('can be skipped without writing a check-in', () => {
    const storage = memoryStorage()
    const existing = checkIn({ id: 'kept', energy: 'okay', createdAt: NOW })
    writeGuestCheckIns(storage, [existing])
    expect(skipCheckIn()).toEqual({ skipped: true, checkIn: null })
    expect(skipWithoutSaving()).toEqual({ skipped: true, checkIn: null })
    expect(readGuestCheckIns(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([existing])
  })
})

describe('suggestion rules', () => {
  it('maps energy to a task size and a session length', () => {
    expect(wordCounts()).toEqual({ tiny: 'tiny', small: 'small', bigger: 'bigger' })
    const low = suggest('low', [])
    const okay = suggest('okay', [])
    const great = suggest('great', [])
    expect(low).toMatchObject({ size: 'tiny', minutes: 10 })
    expect(okay).toMatchObject({ size: 'small', minutes: 15 })
    expect(great).toMatchObject({ size: 'bigger', minutes: 25 })
    expect(low.summary).toContain('10 minutes')
    expect(great.summary).toContain('Pomodoro')
    expect(timerHref(great.minutes)).toBe('/timer?minutes=25')
    expect(suggestedClock('25')).toEqual({ hours: '0', minutes: '25', seconds: '0', total: 1500 })
    expect(suggestedClock('90')).toEqual({ hours: '1', minutes: '30', seconds: '0', total: 5400 })
    expect(suggestedClock('0')).toBeNull()
    expect(suggestedClock('121')).toBeNull()
    expect(suggestedClock('10.5')).toBeNull()
    expect(suggestedClock(null)).toBeNull()
  })

  it('shows open tasks of the matching size and leaves the rest out', () => {
    const tasks = [
      task('tiny-old', TINY, NOW),
      task('tiny-new', 'Email the lab', LATER),
      task('small', SMALL, LATER),
      task('big', BIGGER, LATER),
      task('blank', '   ', LATER),
    ]
    expect(suggest('low', tasks).tasks.map((item) => item.id)).toEqual(['tiny-new', 'tiny-old'])
    expect(suggest('okay', tasks).tasks.map((item) => item.id)).toEqual(['small'])
    expect(suggest('great', tasks).tasks.map((item) => item.text)).toEqual([BIGGER])
    expect(suggest('okay', [task('big', BIGGER)]).tasks).toEqual([])

    const many = Array.from({ length: 5 }, (_, index) => task(`t-${index}`, `Task number ${index}`, `2026-11-18T15:0${index}:00.000Z`))
    expect(matchingTasks(many, 'tiny')).toHaveLength(3)
    expect(matchingTasks(many, 'tiny')[0]?.id).toBe('t-4')

    expect(
      openTasks([
        { id: 'open', text: TINY, bucket: 'task', done: false, createdAt: NOW },
        { id: 'done', text: TINY, bucket: 'task', done: true, createdAt: LATER },
        { id: 'inbox', text: TINY, bucket: 'inbox', done: false, createdAt: LATER },
      ]).map((item) => item.id),
    ).toEqual(['open'])
  })
})

describe('timer prompt', () => {
  it('shows until it is dismissed or turned off, and remembers that choice', () => {
    const storage = memoryStorage()
    expect(readPromptEnabled(storage)).toBe(true)
    expect(
      shouldShowTimerPrompt({ enabled: true, dismissed: false, timerBusy: false, suggestedMinutes: null }),
    ).toBe(true)
    expect(
      shouldShowTimerPrompt({ enabled: true, dismissed: true, timerBusy: false, suggestedMinutes: null }),
    ).toBe(false)
    expect(
      shouldShowTimerPrompt({ enabled: true, dismissed: false, timerBusy: true, suggestedMinutes: null }),
    ).toBe(false)
    expect(
      shouldShowTimerPrompt({ enabled: true, dismissed: false, timerBusy: false, suggestedMinutes: 10 }),
    ).toBe(false)

    expect(writePromptEnabled(storage, false)).toEqual({ ok: true })
    expect(storage.dump[PROMPT_STORAGE_KEY]).toBe('off')
    expect(readPromptEnabled(storage)).toBe(false)
    expect(
      shouldShowTimerPrompt({
        enabled: readPromptEnabled(storage),
        dismissed: false,
        timerBusy: false,
        suggestedMinutes: null,
      }),
    ).toBe(false)

    expect(writePromptEnabled(storage, true)).toEqual({ ok: true })
    expect(readPromptEnabled(storage)).toBe(true)
    const broken = {
      getItem: () => 'off',
      setItem() {
        throw new Error('full')
      },
    }
    expect(writePromptEnabled(broken, false)).toEqual({ ok: false })
    expect(readPromptEnabled({ getItem: () => { throw new Error('blocked') } })).toBe(true)
  })
})

describe('guest check-ins', () => {
  it('stores a check-in on this device and says so', async () => {
    const storage = memoryStorage()
    const item = checkIn({ id: 'g1', energy: 'low', mood: 'calm', note: 'quiet', createdAt: NOW })
    const saved = await persistCheckIn({
      mode: 'guest',
      items: [],
      checkIn: item,
      storage,
      save: async () => {
        throw new Error('guests do not call the account')
      },
    })
    expect(saved).toMatchObject({ ok: true, where: 'device', message: GUEST_STORAGE_LABEL })
    expect(readGuestCheckIns(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([item])

    const updated = checkIn({ id: 'g1', energy: 'okay', createdAt: NOW })
    const again = await persistCheckIn({
      mode: 'guest',
      items: [item],
      checkIn: updated,
      storage,
      save: async () => ({ ok: false, message: 'no' }),
    })
    expect(again.ok).toBe(true)
    expect(readGuestCheckIns(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([updated])
  })

  it('keeps the check-in on the page when the device cannot store it', async () => {
    const storage = {
      getItem: () => null,
      setItem() {
        throw new Error('full')
      },
      removeItem() {},
    }
    const item = checkIn({ id: 'held', energy: 'great', createdAt: NOW })
    const failed = await persistCheckIn({
      mode: 'guest',
      items: [],
      checkIn: item,
      storage,
      save: async () => ({ ok: true, checkIn: item }),
    })
    expect(failed).toMatchObject({ ok: false, held: item, message: DEVICE_SAVE_FAILED })
  })

  it('keeps a failed account save on this device instead of dropping it', async () => {
    const storage = memoryStorage()
    const item = checkIn({ id: 'pending', energy: 'low', createdAt: NOW })
    const saved = await persistCheckIn({
      mode: 'student',
      userId: 'ada',
      items: [],
      checkIn: item,
      storage,
      save: async () => ({ ok: false, message: 'The server could not be reached. Nothing was lost.' }),
    })
    expect(saved).toMatchObject({ ok: true, where: 'device', message: ACCOUNT_KEPT_ON_DEVICE })
    const queued = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(queued.map((copy) => copy.checkIn.id)).toEqual(['pending'])
    expect(queued[0]?.owner).toEqual({ kind: 'account', id: 'ada' })
    expect(queued[0]?.baseUpdatedAt).toBeNull()
    expect(readGuestCheckIns(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])
  })

  it('keeps an offline check-in as a guest copy when nobody is signed in', async () => {
    const storage = memoryStorage()
    const item = checkIn({ id: 'unnamed', energy: 'low', createdAt: NOW })
    const saved = await persistCheckIn({
      mode: 'offline',
      userId: null,
      items: [],
      checkIn: item,
      storage,
      save: async () => ({ ok: false, message: 'no' }),
    })
    expect(saved.ok).toBe(true)
    expect(loadDeviceCopies(storage, QUEUE_STORAGE_KEY)).toEqual([])
    const waiting = loadDeviceCopies(storage, GUEST_STORAGE_KEY)
    expect(waiting.map((copy) => copy.checkIn.id)).toEqual(['unnamed'])
    expect(waiting[0]?.owner).toEqual({ kind: 'guest' })
  })

  it('imports guest check-ins as phone copies and parks a refusal', async () => {
    const storage = memoryStorage()
    const good = checkIn({ id: 'good', energy: 'great', createdAt: LATER })
    const bad = checkIn({ id: 'bad', energy: 'low', createdAt: NOW })
    await persistCheckIn({
      mode: 'guest',
      items: [],
      checkIn: good,
      storage,
      save: async () => ({ ok: false, message: 'no' }),
    })
    await persistCheckIn({
      mode: 'guest',
      items: [good],
      checkIn: bad,
      storage,
      save: async () => ({ ok: false, message: 'no' }),
    })
    const sent: unknown[] = []
    const result = await importGuestCheckIns({
      storage,
      userId: 'ada',
      now: Date.parse(NOW),
      sentAt: () => '2026-11-18T18:00:00.000Z',
      newId: () => 'fresh-id',
      post: async (body) => {
        sent.push(body)
        if (body.id === 'bad') return { ok: false, status: 400, code: 'invalid_body', item: null }
        return { ok: true, checkIn: { ...good, updatedAt: '2026-11-18T18:00:01.000Z' } }
      },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.importedIds).toEqual(['good'])
    expect(result.remaining.map((copy) => copy.checkIn.id)).toEqual(['bad'])
    expect(result.remaining[0]?.park).toEqual({ reason: 'invalid' })
    expect(sent).toEqual([
      expect.objectContaining({ id: 'good', baseUpdatedAt: null, sentAt: '2026-11-18T18:00:00.000Z' }),
      expect.objectContaining({ id: 'bad', baseUpdatedAt: null }),
    ])
    const goodBody = sent[0] as { updatedAt: string }
    expect(goodBody.updatedAt).not.toBe('2026-11-18T18:00:00.000Z')
    expect(readGuestCheckIns('{')).toEqual([])
    expect(readGuestCheckIns(JSON.stringify([{ id: 'x', energy: 'nope', createdAt: NOW }]))).toEqual([])
    expect(upsertCheckIn([bad], good).map((item) => item.id)).toEqual(['good', 'bad'])
  })
})

describe('check-in insights', () => {
  it('waits for a few check-ins, then counts energy by time, weekday, and later sessions', () => {
    expect(insightsEmptyCopy(0).title).toContain('pattern')
    expect(insightsEmptyCopy(0).detail.toLowerCase()).toContain('no streak')
    expect(insightsEmptyCopy(0).detail.toLowerCase()).not.toContain('behind')
    expect(insightsEmptyCopy(1).title).toContain('early')

    const early = summarizeCheckIns(
      [checkIn({ id: 'one', energy: 'low', createdAt: '2026-11-16T08:00:00.000Z' })],
      [],
      'UTC',
    )
    expect(early.ready).toBe(false)
    expect(early.total).toBe(1)

    const checkIns = [
      checkIn({ id: 'mon-am', energy: 'low', createdAt: '2026-11-16T08:00:00.000Z' }),
      checkIn({ id: 'mon-pm', energy: 'okay', createdAt: '2026-11-16T14:00:00.000Z' }),
      checkIn({ id: 'wed-eve', energy: 'great', createdAt: '2026-11-18T19:30:00.000Z' }),
      checkIn({ id: 'thu-night', energy: 'low', createdAt: '2026-11-19T23:10:00.000Z' }),
    ]
    const summary = summarizeCheckIns(
      checkIns,
      [
        { id: 'after-low', mode: 'work', startedAt: '2026-11-16T08:20:00.000Z', elapsedSeconds: 600 },
        { id: 'break', mode: 'pause', startedAt: '2026-11-16T08:40:00.000Z', elapsedSeconds: 300 },
        { id: 'too-late', mode: 'work', startedAt: '2026-11-16T13:30:00.000Z', elapsedSeconds: 600 },
        { id: 'after-okay', mode: 'work', startedAt: '2026-11-16T14:10:00.000Z', elapsedSeconds: 60 },
        { id: 'zero', mode: 'work', startedAt: '2026-11-18T19:40:00.000Z', elapsedSeconds: 0 },
      ],
      'UTC',
    )
    expect(checkIns.length).toBeGreaterThanOrEqual(MIN_CHECKINS_FOR_SUMMARY)
    expect(summary.ready).toBe(true)
    expect(summary.byTime.find((row) => row.id === 'morning')?.counts).toEqual({ low: 1, okay: 0, great: 0 })
    expect(summary.byTime.find((row) => row.id === 'afternoon')?.counts.okay).toBe(1)
    expect(summary.byTime.find((row) => row.id === 'evening')?.counts.great).toBe(1)
    expect(summary.byTime.find((row) => row.id === 'night')?.counts.low).toBe(1)
    expect(summary.byWeekday.find((row) => row.label === 'Monday')?.total).toBe(2)
    expect(summary.byWeekday.find((row) => row.label === 'Wednesday')?.counts.great).toBe(1)
    expect(summary.byWeekday.find((row) => row.label === 'Thursday')?.counts.low).toBe(1)
    expect(summary.sessionsByEnergy).toEqual([
      { energy: 'low', label: 'Low', sessions: 1 },
      { energy: 'okay', label: 'Okay', sessions: 1 },
      { energy: 'great', label: 'Great', sessions: 0 },
    ])
    expect(summary.recent[0]?.id).toBe('thu-night')
  })
})

function wordCounts() {
  return {
    tiny: taskSize(TINY),
    small: taskSize(SMALL),
    bigger: taskSize(BIGGER),
  }
}
