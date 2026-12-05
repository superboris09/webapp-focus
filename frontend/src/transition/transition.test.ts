import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { bringInSettings, importGuestSettings, loadSettingsForImport, persistSettings, settingsWaitingToImport } from './actions'
import { memoryStorage, readGuestSettings, writeGuestSettings } from './guestStore'
import {
  DEFAULT_SETTINGS,
  GUEST_STORAGE_KEY,
  GUEST_STORAGE_LABEL,
  LEADS_INVALID,
  OFFLINE_STORAGE_LABEL,
  SETTINGS_INVALID,
  parseLeads,
  parseSettings,
  withLead,
  type Settings,
} from './model'
import { SettingsPanel } from './SettingsPanel'
import {
  claimFresh,
  evaluateTransition,
  extendClock,
  finishClock,
  idleClock,
  nextCheckDelay,
  noticeId,
  parseClock,
  pauseClock,
  presentationFor,
  readClaims,
  resetClock,
  resumeClock,
  serializeClock,
  shouldAskNotificationPermission,
  skipClock,
  startClock,
  type ClaimMap,
  type RunClock,
} from './schedule'
import { TransitionToastRegion } from './TransitionToast'
import { reduceToasts, TOAST_VISIBLE_MS, type Toast } from './toasts'

const NOW = 1_700_000_000_000
const RUN = 'run-1'
const LEADS = [5, 1] as const

function running(deadlineMs: number, mode: 'work' | 'pause' = 'work', generation = 0): RunClock {
  return { ...startClock({ runId: RUN, mode, deadlineMs }), extendGeneration: generation }
}

function due(clock: RunClock, now: number, claims: ClaimMap = {}, leads: readonly (1 | 2 | 5 | 10)[] = LEADS) {
  return evaluateTransition(clock, { enabled: true, leadMinutes: [...leads] }, now, claims)
}

describe('transition warning timing', () => {
  it('warns from the deadline, including a 5 minute focus note and a 2 minute break note', () => {
    const focus = due(running(NOW + 5 * 60 * 1000), NOW)
    expect(focus.show?.message).toBe('5 minutes left in this focus session.')
    expect(focus.show?.canExtend).toBe(true)
    expect(focus.claimIds).toEqual([noticeId(running(NOW + 5 * 60 * 1000), 'lead', 5)])

    const early = due(running(NOW + 6 * 60 * 1000), NOW)
    expect(early.show).toBeNull()

    const breakNote = due(running(NOW + 2 * 60 * 1000, 'pause'), NOW, {}, [2, 1])
    expect(breakNote.show?.message).toBe('Your break ends in 2 minutes.')
    expect(breakNote.show?.canExtend).toBe(false)
  })

  it('shows one note when a session is shorter than every lead, and does not repeat it', () => {
    const clock = running(NOW + 20 * 1000)
    const first = due(clock, NOW)
    expect(first.show?.message).toBe('About 20 seconds left in this focus session.')
    expect(first.claimIds).toEqual([
      noticeId(clock, 'lead', 1),
      noticeId(clock, 'lead', 5),
    ])
    const claimed = claimFresh({}, first.claimIds, NOW).claims
    expect(due(clock, NOW + 1000, claimed).show).toBeNull()
  })

  it('after a background jump, shows the closest note once and marks the earlier leads used', () => {
    const clock = running(NOW + 6 * 60 * 1000)
    expect(due(clock, NOW).show).toBeNull()
    const jumped = due(clock, NOW + 5 * 60 * 1000 + 30 * 1000)
    expect(jumped.show?.message).toBe('About 30 seconds left in this focus session.')
    expect(jumped.claimIds).toHaveLength(2)
    const claimed = claimFresh({}, jumped.claimIds, NOW).claims
    expect(due(clock, NOW + 5 * 60 * 1000 + 40 * 1000, claimed).show).toBeNull()
  })

  it('does not warn while paused, then warns from the new deadline after resume', () => {
    const started = running(NOW + 6 * 60 * 1000)
    const paused = pauseClock(started, NOW + 30 * 1000)
    expect(paused.phase).toBe('paused')
    expect(due(paused, NOW + 10 * 60 * 1000).show).toBeNull()
    const resumed = resumeClock(paused, NOW + 10 * 60 * 1000)
    expect(resumed.deadlineMs).toBe(NOW + 10 * 60 * 1000 + (paused.pausedRemaining ?? 0) * 1000)
    expect(due(resumed, NOW + 10 * 60 * 1000).show).toBeNull()
    const later = NOW + 10 * 60 * 1000 + 30 * 1000
    const note = due(resumed, later)
    expect(note.show?.message).toBe('5 minutes left in this focus session.')
    expect(note.show?.id).toBe(noticeId(resumed, 'lead', 5))
  })

  it('skip and reset clear the heads-up, and a natural finish says the session is wrapping up once', () => {
    const clock = running(NOW + 30 * 1000)
    expect(due(skipClock(clock), NOW).show).toBeNull()
    expect(due(resetClock(), NOW).show).toBeNull()
    expect(due(idleClock(), NOW).show).toBeNull()
    const done = finishClock(clock, 'completed')
    const note = due(done, NOW)
    expect(note.show?.message).toBe('This focus session is wrapping up. A break can wait until you want it.')
    const claimed = claimFresh({}, note.claimIds, NOW).claims
    expect(due(done, NOW + 1000, claimed).show).toBeNull()
    const breakDone = finishClock(running(NOW + 1000, 'pause'), 'completed')
    expect(due(breakDone, NOW).show?.message).toBe('Your break is wrapping up. You can start again whenever you are ready.')
  })

  it('remembers a note across reload and does not show it again', () => {
    const clock = running(NOW + 5 * 60 * 1000)
    const first = due(clock, NOW)
    const stored = JSON.stringify(claimFresh({}, first.claimIds, NOW).claims)
    const restoredClaims = readClaims(stored, NOW + 5_000)
    const restoredClock = parseClock(serializeClock(clock))
    expect(restoredClock).toEqual(clock)
    expect(due(restoredClock ?? clock, NOW + 5_000, restoredClaims).show).toBeNull()
    expect(parseClock('{"phase":"running"}')).toBeNull()
    expect(parseClock('not json')).toBeNull()
    const paused = pauseClock(clock, NOW)
    expect(due(parseClock(serializeClock(paused)) ?? paused, NOW + 60 * 60 * 1000).show).toBeNull()
  })

  it('lets +5 min open a new heads-up later instead of repeating the one already shown', () => {
    const clock = running(NOW + 4 * 60 * 1000)
    const first = due(clock, NOW)
    expect(first.show?.message).toBe('About 4 minutes left in this focus session.')
    const claims = claimFresh({}, first.claimIds, NOW).claims
    const extended = extendClock(clock, 5 * 60, NOW)
    expect(extended).not.toBeNull()
    expect(due(extended ?? clock, NOW, claims).show).toBeNull()
    const atFive = NOW + 4 * 60 * 1000
    expect(due(extended ?? clock, atFive, claims).show?.message).toBe('5 minutes left in this focus session.')
    expect(extendClock(pauseClock(clock, NOW), 300, NOW)).toBeNull()
  })

  it('stays quiet when warnings are off', () => {
    const clock = running(NOW + 30 * 1000)
    expect(evaluateTransition(clock, { enabled: false, leadMinutes: [5, 1] }, NOW, {}).show).toBeNull()
  })

  it('schedules a hidden tab from the timestamp and keeps a visible tab on a one second look', () => {
    const clock = running(NOW + 6 * 60 * 1000)
    expect(nextCheckDelay(clock, [5, 1], NOW, true)).toBe(60 * 1000)
    expect(nextCheckDelay(clock, [5, 1], NOW, false)).toBe(1000)
    expect(nextCheckDelay(pauseClock(clock, NOW), [5, 1], NOW, true)).toBe(1000)
  })
})

describe('transition warning presentation', () => {
  it('plays a sound only for a visible note, and notifies only in the background after permission', () => {
    expect(
      presentationFor({ visibility: 'visible', soundEnabled: true, backgroundEnabled: true, permission: 'granted' }),
    ).toEqual({ toast: true, sound: true, notification: false })
    expect(
      presentationFor({ visibility: 'visible', soundEnabled: false, backgroundEnabled: true, permission: 'granted' }),
    ).toEqual({ toast: true, sound: false, notification: false })
    expect(
      presentationFor({ visibility: 'hidden', soundEnabled: true, backgroundEnabled: true, permission: 'granted' }),
    ).toEqual({ toast: false, sound: false, notification: true })
    expect(
      presentationFor({ visibility: 'hidden', soundEnabled: false, backgroundEnabled: false, permission: 'granted' }),
    ).toEqual({ toast: false, sound: false, notification: false })
    expect(shouldAskNotificationPermission({ userTurnedOn: false, permission: 'default' })).toBe(false)
    expect(shouldAskNotificationPermission({ userTurnedOn: true, permission: 'default' })).toBe(true)
    expect(shouldAskNotificationPermission({ userTurnedOn: true, permission: 'granted' })).toBe(false)
    expect(shouldAskNotificationPermission({ userTurnedOn: true, permission: 'denied' })).toBe(false)
  })
})

describe('transition toasts', () => {
  const notice = {
    id: 'run-1:0:lead:5',
    runId: 'run-1',
    kind: 'lead' as const,
    leadMinute: 5 as const,
    mode: 'work' as const,
    message: '5 minutes left in this focus session.',
    canExtend: true,
  }

  it('replaces a newer note, ignores a duplicate, closes without moving focus, and expires', () => {
    const shown = reduceToasts([], { type: 'push', notice, nowMs: NOW })
    expect(shown.focus).toBeNull()
    expect(shown.toasts).toHaveLength(1)
    expect(shown.toasts[0]?.until).toBe(NOW + TOAST_VISIBLE_MS)
    const duplicate = reduceToasts(shown.toasts, { type: 'push', notice, nowMs: NOW + 1000 })
    expect(duplicate.toasts).toHaveLength(1)
    expect(duplicate.toasts[0]?.until).toBe(NOW + TOAST_VISIBLE_MS)
    const replaced = reduceToasts(shown.toasts, {
      type: 'push',
      notice: { ...notice, id: 'run-1:0:switch:switch', kind: 'switch', message: 'Wrapping up.', canExtend: false, leadMinute: null },
      nowMs: NOW + 2000,
    })
    expect(replaced.toasts.map((toast) => toast.id)).toEqual(['run-1:0:switch:switch'])
    expect(replaced.focus).toBeNull()
    const closed = reduceToasts(replaced.toasts, { type: 'dismiss', id: 'run-1:0:switch:switch' })
    expect(closed.toasts).toEqual([])
    expect(closed.focus).toBeNull()
    const again = reduceToasts(shown.toasts, { type: 'escape' })
    expect(again.toasts).toEqual([])
    expect(again.focus).toBeNull()
    const kept = reduceToasts(shown.toasts, { type: 'expire', nowMs: NOW + TOAST_VISIBLE_MS - 1 })
    expect(kept.toasts).toHaveLength(1)
    const gone = reduceToasts(shown.toasts, { type: 'expire', nowMs: NOW + TOAST_VISIBLE_MS })
    expect(gone.toasts).toEqual([])
  })

  it('renders a polite note with OK and +5 min, and does not ask for focus', () => {
    const toast: Toast = { ...notice, until: NOW + TOAST_VISIBLE_MS }
    const html = renderToStaticMarkup(
      createElement(TransitionToastRegion, {
        toasts: [toast],
        reduced: false,
        onDismiss: () => {},
        onExtend: () => {},
        onSettings: () => {},
      }),
    )
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('5 minutes left in this focus session.')
    expect(html).toContain('+5 min')
    expect(html).toContain('>OK<')
    expect(html).toContain('aria-label="Close heads-up"')
    expect(html).not.toContain('autofocus')
    expect(html).not.toContain('role="alert"')
    const still = renderToStaticMarkup(
      createElement(TransitionToastRegion, {
        toasts: [toast],
        reduced: true,
        onDismiss: () => {},
        onExtend: () => {},
        onSettings: () => {},
      }),
    )
    expect(still).toContain('transition-toast-still')
    const breakHtml = renderToStaticMarkup(
      createElement(TransitionToastRegion, {
        toasts: [{ ...toast, mode: 'pause', canExtend: false, message: 'Your break ends in 2 minutes.' }],
        reduced: true,
        onDismiss: () => {},
        onExtend: () => {},
        onSettings: () => {},
      }),
    )
    expect(breakHtml).toContain('Your break ends in 2 minutes.')
    expect(breakHtml).not.toContain('+5 min')
  })
})

describe('transition settings', () => {
  it('accepts several heads-up times and rejects anything else', () => {
    expect(parseLeads([1, 10, 2])).toEqual([10, 2, 1])
    expect(parseSettings({ ...DEFAULT_SETTINGS, leadMinutes: [5, 1], updatedAt: null })).toMatchObject({
      enabled: true,
      leadMinutes: [5, 1],
      sound: false,
      backgroundNotifications: false,
    })
    for (const leadMinutes of [[], [3], [5, 5], ['5'], [1.5]]) {
      expect(parseSettings({ ...DEFAULT_SETTINGS, leadMinutes })).toBeNull()
    }
    expect(parseSettings({ ...DEFAULT_SETTINGS, enabled: 'yes' })).toBeNull()
    expect(parseSettings(null)).toBeNull()
    expect(withLead(DEFAULT_SETTINGS, 1, false)?.leadMinutes).toEqual([5])
    expect(withLead({ ...DEFAULT_SETTINGS, leadMinutes: [5] }, 5, false)).toBeNull()
    expect(LEADS_INVALID.length).toBeGreaterThan(0)
    expect(SETTINGS_INVALID.length).toBeGreaterThan(0)
  })

  it('renders the choices and the device label without taking over the page', () => {
    const html = renderToStaticMarkup(
      createElement(SettingsPanel, {
        settings: DEFAULT_SETTINGS,
        label: GUEST_STORAGE_LABEL,
        notice: '',
        onClose: () => {},
        onEnabled: () => {},
        onLead: () => {},
        onSound: () => {},
        onBackground: () => {},
      }),
    )
    expect(html).toContain('Heads-up')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="false"')
    expect(html).toContain('Saved only on this device.')
    expect(html).toContain('Warnings')
    expect(html).toContain('Soft sound')
    expect(html).toContain('Background notification')
    expect(html).toContain('10 min')
    expect(html).toContain('aria-pressed="true"')
    expect(html).not.toContain('autofocus')
  })

  it('keeps guest choices on this device and imports them after sign-in', async () => {
    const storage = memoryStorage()
    const guest: Settings = { ...DEFAULT_SETTINGS, sound: true, leadMinutes: [10, 2], updatedAt: '2026-11-19T12:00:00.000Z' }
    const saved = await persistSettings({
      mode: 'guest',
      settings: { ...guest },
      storage,
      save: async () => ({ ok: false }),
    })
    expect(saved.ok).toBe(true)
    expect(saved.label).toBe(GUEST_STORAGE_LABEL)
    expect(readGuestSettings(storage)?.sound).toBe(true)
    expect(storage.dump[GUEST_STORAGE_KEY]).toContain('"sound":true')

    const failed = await importGuestSettings(
      readGuestSettings(storage),
      { ...DEFAULT_SETTINGS, stored: false },
      async () => ({ ok: false }),
    )
    expect(failed.keepGuest).toBe(true)
    expect(failed.imported).toBe(false)

    const imported = await importGuestSettings(readGuestSettings(storage), { ...DEFAULT_SETTINGS, stored: false }, async (item) => ({
      ok: true,
      settings: { ...item, stored: true, updatedAt: '2026-11-19T12:01:00.000Z' },
    }))
    expect(imported.imported).toBe(true)
    expect(imported.keepGuest).toBe(false)
    expect(imported.settings.leadMinutes).toEqual([10, 2])

    const older = await importGuestSettings(
      { ...guest, updatedAt: '2026-11-19T11:00:00.000Z' },
      { ...DEFAULT_SETTINGS, sound: false, stored: true, updatedAt: '2026-11-19T12:00:00.000Z' },
      async () => {
        throw new Error('should not save an older device copy')
      },
    )
    expect(older.imported).toBe(false)
    expect(older.settings.sound).toBe(false)

    const offline = await persistSettings({
      mode: 'student',
      userId: 'ada',
      settings: { ...DEFAULT_SETTINGS, backgroundNotifications: true },
      storage,
      save: async () => ({ ok: false }),
    })
    expect(offline.label).toBe(OFFLINE_STORAGE_LABEL)
    expect(readGuestSettings(storage, 'ada')?.backgroundNotifications).toBe(true)
    expect(readGuestSettings(storage, 'grace')).toBeNull()

    writeGuestSettings(storage, { ...DEFAULT_SETTINGS, updatedAt: '2026-11-19T12:02:00.000Z' }, { kind: 'account', id: 'ada' })
    const account = await persistSettings({
      mode: 'student',
      userId: 'ada',
      settings: { ...DEFAULT_SETTINGS, enabled: false, updatedAt: '2026-11-19T12:03:00.000Z' },
      storage,
      save: async (item) => ({ ok: true, settings: { ...item, stored: true } }),
    })
    expect(account.label).toContain('account')
    expect(readGuestSettings(storage, 'ada')).toBeNull()
    expect(readGuestSettings(storage, 'guest')?.sound).toBe(true)
  })

  it('brings unlabeled heads-up settings in only when asked', async () => {
    const storage = memoryStorage()
    writeGuestSettings(storage, { ...DEFAULT_SETTINGS, sound: true, updatedAt: '2026-11-19T12:00:00.000Z' })
    expect(settingsWaitingToImport(storage)).toBe(true)
    const kept = await bringInSettings(
      storage,
      { ...DEFAULT_SETTINGS, sound: false, stored: true, updatedAt: '2026-11-19T13:00:00.000Z' },
      async () => {
        throw new Error('an older device copy stays put')
      },
    )
    expect(kept.imported).toBe(false)
    expect(kept.waiting).toBe(false)
    expect(readGuestSettings(storage, 'guest')).toBeNull()

    writeGuestSettings(storage, { ...DEFAULT_SETTINGS, sound: true, updatedAt: '2026-11-19T12:00:00.000Z' })
    const brought = await bringInSettings(
      storage,
      { ...DEFAULT_SETTINGS, stored: false, updatedAt: null },
      async (item) => ({ ok: true, settings: { ...item, stored: true, updatedAt: '2026-11-19T14:00:00.000Z' } }),
    )
    expect(brought.imported).toBe(true)
    expect(brought.settings.sound).toBe(true)
    expect(brought.waiting).toBe(false)
    expect(readGuestSettings(storage, 'guest')).toBeNull()

    writeGuestSettings(storage, { ...DEFAULT_SETTINGS, sound: true, updatedAt: '2026-11-19T15:00:00.000Z' })
    const refused = await bringInSettings(storage, { ...DEFAULT_SETTINGS, stored: false, updatedAt: null }, async () => ({ ok: false }))
    expect(refused.imported).toBe(false)
    expect(refused.waiting).toBe(true)
    expect(readGuestSettings(storage, 'guest')?.sound).toBe(true)
  })

  it('tries the account again when the first read fails, and keeps the copy when both fail', async () => {
    let calls = 0
    const recovered = await loadSettingsForImport(async () => {
      calls += 1
      if (calls === 1) return { ok: false as const }
      return { ok: true as const, settings: DEFAULT_SETTINGS }
    })
    expect(recovered.ok).toBe(true)
    expect(calls).toBe(2)

    const down = await loadSettingsForImport(async () => ({ ok: false as const }))
    expect(down.ok).toBe(false)
  })
})
