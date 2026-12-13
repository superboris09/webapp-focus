import { describe, expect, it } from 'vitest'
import { importGuestItems, persistCapture } from '../brain-dump/actions'
import { memoryStorage as brainStorage, readOwnedItems } from '../brain-dump/guestStore'
import { GUEST_STORAGE_KEY as BRAIN_KEY } from '../brain-dump/model'
import { importGuestCheckIns, persistCheckIn, visibleCheckIns } from '../check-in/actions'
import { loadDeviceCopies } from '../check-in/deviceQueue'
import { memoryStorage as checkInStorage } from '../check-in/guestStore'
import { GUEST_STORAGE_KEY as CHECK_IN_KEY, type CheckIn } from '../check-in/model'
import { importGuestReflections, persistReflection, syncAccountReflections } from '../reflection/actions'
import { memoryStorage as reflectionStorage, readGuestReflection, readOwnedReflections } from '../reflection/guestStore'
import { GUEST_STORAGE_KEY as REFLECTION_KEY } from '../reflection/present'
import { persistSettings } from '../transition/actions'
import { memoryStorage as settingsStorage, readGuestSettings, readOwnedSettings } from '../transition/guestStore'
import { DEFAULT_SETTINGS, GUEST_STORAGE_KEY as SETTINGS_KEY } from '../transition/model'
import { visibleTo } from './owner'

const ADA = '00000000-0000-4000-8000-0000000000aa'
const NOW = Date.parse('2026-11-18T15:00:00.000Z')

const legacyCheckIn = {
  id: 'old-check-in',
  energy: 'low',
  mood: null,
  note: 'from before',
  createdAt: '2026-11-18T12:00:00.000Z',
}

const legacyThought = {
  id: '00000000-0000-4000-8000-0000000000c1',
  text: 'an old thought',
  bucket: 'inbox' as const,
  done: false,
  noteDocumentId: null,
  discardedFrom: null,
  createdAt: '2026-11-18T12:00:00.000Z',
  updatedAt: '2026-11-18T12:00:00.000Z',
}

const legacyReflection = {
  weekStart: '2026-11-16',
  wentWell: 'old week',
  wasHard: '',
  tryNext: '',
  focusTaskIds: [],
  updatedAt: '2026-11-18T12:00:00.000Z',
}

describe('copies saved before they were labeled', () => {
  it('keeps an unlabeled check-in visible to a guest and imports it only on purpose, with no version', async () => {
    const storage = checkInStorage()
    storage.setItem(CHECK_IN_KEY, JSON.stringify([legacyCheckIn]))
    expect(visibleCheckIns(storage, 'guest').map((item) => item.id)).toEqual(['old-check-in'])
    expect(visibleCheckIns(storage, ADA)).toEqual([])
    expect(visibleTo(loadDeviceCopies(storage, CHECK_IN_KEY)[0]?.owner ?? null, 'guest')).toBe(true)

    await persistCheckIn({
      mode: 'guest',
      items: [],
      checkIn: { ...legacyCheckIn, id: 'new-guest', energy: 'okay', note: 'today' },
      storage,
      save: async () => {
        throw new Error('not sent')
      },
    })
    const stored = loadDeviceCopies(storage, CHECK_IN_KEY)
    expect(stored.map((copy) => copy.checkIn.id).sort()).toEqual(['new-guest', 'old-check-in'])
    expect(stored.find((copy) => copy.checkIn.id === 'old-check-in')?.owner).toEqual({ kind: 'legacy' })

    const posted: { id: string; baseUpdatedAt: string | null }[] = []
    const imported = await importGuestCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        posted.push({ id: body.id, baseUpdatedAt: body.baseUpdatedAt })
        if (body.id !== 'old-check-in') return { ok: false, status: 500, code: null, item: null }
        const saved: CheckIn = { ...legacyCheckIn, energy: 'low', updatedAt: '2026-11-18T15:00:01.000Z' }
        return { ok: true, checkIn: saved }
      },
    })
    expect(posted).toContainEqual({ id: 'old-check-in', baseUpdatedAt: null })
    expect(imported.ok).toBe(true)
    expect(loadDeviceCopies(storage, CHECK_IN_KEY).some((copy) => copy.checkIn.id === 'old-check-in')).toBe(false)
    expect(loadDeviceCopies(storage, CHECK_IN_KEY).some((copy) => copy.checkIn.id === 'new-guest')).toBe(true)
  })

  it('keeps an unlabeled thought visible and does not drop it when a new guest thought is saved', async () => {
    const storage = brainStorage()
    storage.setItem(BRAIN_KEY, JSON.stringify([legacyThought]))
    expect(readOwnedItems(storage.dump[BRAIN_KEY] ?? null)[0]?.owner).toEqual({ kind: 'legacy' })

    const saved = await persistCapture({
      mode: 'guest',
      items: [legacyThought],
      text: 'a new line',
      now: '2026-11-18T13:00:00.000Z',
      id: '00000000-0000-4000-8000-0000000000c2',
      storage,
      create: async () => {
        throw new Error('guest')
      },
    })
    expect(saved.ok).toBe(true)
    const owners = readOwnedItems(storage.dump[BRAIN_KEY] ?? null)
    expect(owners.find((entry) => entry.item.id === legacyThought.id)?.owner).toEqual({ kind: 'legacy' })
    expect(owners.find((entry) => entry.item.text === 'a new line')?.owner).toEqual({ kind: 'guest' })

    const sent: string[] = []
    const result = await importGuestItems(owners, async (body) => {
      sent.push(body.id)
      if (body.id === legacyThought.id) return { ok: true, item: legacyThought }
      return { ok: false, message: 'leave the new one' }
    })
    expect(sent).toContain(legacyThought.id)
    expect(result.importedIds).toEqual([legacyThought.id])
    expect(result.failed.map((item) => item.text)).toEqual(['a new line'])
  })

  it('keeps an unlabeled reflection visible to a guest and does not send it with an account sync', async () => {
    const storage = reflectionStorage()
    storage.setItem(REFLECTION_KEY, JSON.stringify([legacyReflection]))
    expect(readGuestReflection(storage, '2026-11-16', 'guest')?.wentWell).toBe('old week')
    expect(readGuestReflection(storage, '2026-11-16', ADA)).toBeNull()

    const calls: string[] = []
    const synced = await syncAccountReflections(storage, ADA, async (item) => {
      calls.push(item.weekStart)
      return { ok: true }
    })
    expect(calls).toEqual([])
    expect(synced.imported).toEqual([])
    expect(readOwnedReflections(storage.dump[REFLECTION_KEY] ?? null)[0]?.owner).toEqual({ kind: 'legacy' })

    await persistReflection({
      mode: 'guest',
      weekStart: '2026-11-09',
      timeZone: 'UTC',
      form: { wentWell: 'another week', wasHard: '', tryNext: '', focusTaskIds: [] },
      storage,
      nowIso: '2026-11-18T13:00:00.000Z',
    })
    expect(readOwnedReflections(storage.dump[REFLECTION_KEY] ?? null).map((entry) => entry.item.weekStart).sort()).toEqual([
      '2026-11-09',
      '2026-11-16',
    ])

    const imported = await importGuestReflections(readOwnedReflections(storage.dump[REFLECTION_KEY] ?? null).map((entry) => entry.item), async (item) => {
      calls.push(item.weekStart)
      return item.weekStart === '2026-11-16' ? { ok: true } : { ok: false }
    })
    expect(imported.imported).toEqual(['2026-11-16'])
    expect(calls).toContain('2026-11-16')
  })

  it('keeps unlabeled warning settings visible to a guest and leaves them in place for an account save', async () => {
    const storage = settingsStorage()
    storage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, sound: true, updatedAt: '2026-11-18T12:00:00.000Z' }))
    expect(readGuestSettings(storage, 'guest')?.sound).toBe(true)
    expect(readGuestSettings(storage, ADA)).toBeNull()
    expect(readOwnedSettings(storage)[0]?.owner).toEqual({ kind: 'legacy' })

    const saved = await persistSettings({
      mode: 'offline',
      userId: ADA,
      settings: { ...DEFAULT_SETTINGS, backgroundNotifications: true, updatedAt: '2026-11-18T13:00:00.000Z' },
      storage,
      save: async () => ({ ok: false }),
    })
    expect(saved.ok).toBe(true)
    expect(readGuestSettings(storage, 'guest')?.sound).toBe(true)
    expect(readGuestSettings(storage, ADA)?.backgroundNotifications).toBe(true)
    expect(readOwnedSettings(storage).some((copy) => copy.owner?.kind === 'legacy')).toBe(true)
  })
})
