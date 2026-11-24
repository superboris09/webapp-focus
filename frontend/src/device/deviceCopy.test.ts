import { describe, expect, it } from 'vitest'
import { GUEST_STORAGE_KEY as BRAIN_KEY, DRAFT_STORAGE_KEY as BRAIN_DRAFT_KEY } from '../brain-dump/model'
import { GUEST_STORAGE_KEY as CHECK_IN_KEY } from '../check-in/model'
import { DRAFT_STORAGE_KEY as REFLECTION_DRAFT_KEY, GUEST_STORAGE_KEY as REFLECTION_KEY, NUDGE_DISMISS_KEY } from '../reflection/present'
import { GUEST_STORAGE_KEY as SETTINGS_KEY } from '../transition/model'
import {
  ACCOUNT_LOCAL_KEYS,
  ACCOUNT_SESSION_KEYS,
  DEVICE_EPOCH_KEY,
  DEVICE_USER_KEY,
  GUEST_STAMP,
  claimDeviceForUser,
  claimStamp,
  clearAccountCache,
  lockDeviceWrites,
  mayImport,
  mergeDeviceRecords,
  notifySessionFromStorage,
  ownerStamp,
  rememberDeviceUser,
  planImport,
  publishSessionReset,
  settleImports,
  stampForDeviceSave,
  subscribeSessionReset,
  visibleTo,
} from './deviceCopy'

const ADA = '00000000-0000-4000-8000-0000000000aa'
const GRACE = '00000000-0000-4000-8000-0000000000bb'

function memory() {
  const dump: Record<string, string> = {}
  return {
    dump,
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(dump, key) ? (dump[key] ?? null) : null
    },
    setItem(key: string, value: string) {
      dump[key] = value
    },
    removeItem(key: string) {
      delete dump[key]
    },
  }
}

describe('device copy rule', () => {
  it('never gives one account the other account’s copy on the same device', () => {
    const adas = ownerStamp(ADA)
    expect(mayImport(adas, GRACE)).toBe(false)
    expect(visibleTo(adas, GRACE)).toBe(false)
    expect(mayImport(adas, ADA)).toBe(true)
    expect(visibleTo(adas, ADA)).toBe(true)
    expect(planImport({ stamp: adas, userId: GRACE, deviceUpdatedAt: '2026-11-20T00:00:00.000Z', accountUpdatedAt: null, accountHasCopy: false })).toBe('skip')
  })

  it('imports a guest copy once, into the first account', async () => {
    const seen: string[] = []
    const first = await settleImports({
      copies: [{ item: 'week', stamp: GUEST_STAMP }],
      userId: ADA,
      save: async () => {
        seen.push('ada')
        return { ok: true }
      },
    })
    expect(first.imported).toEqual(['week'])
    expect(seen).toEqual(['ada'])

    const claimed = claimStamp(ADA)
    expect(mayImport(claimed, ADA)).toBe(false)
    expect(mayImport(claimed, GRACE)).toBe(false)
    const second = await settleImports({
      copies: [{ item: 'week', stamp: claimed }],
      userId: GRACE,
      save: async () => {
        throw new Error('the second account must not receive this copy')
      },
    })
    expect(second.imported).toEqual([])
    expect(second.skipped.map((copy) => copy.item)).toEqual(['week'])
  })

  it('does not overwrite a newer account copy and does not drop the device copy', async () => {
    const plan = planImport({
      stamp: GUEST_STAMP,
      userId: ADA,
      deviceUpdatedAt: '2026-11-18T12:00:00.000Z',
      accountUpdatedAt: '2026-11-19T12:00:00.000Z',
      accountHasCopy: true,
    })
    expect(plan).toBe('keep-device')
    expect(
      planImport({
        stamp: GUEST_STAMP,
        userId: ADA,
        deviceUpdatedAt: null,
        accountUpdatedAt: '2026-11-19T12:00:00.000Z',
        accountHasCopy: true,
      }),
    ).toBe('keep-device')
    expect(
      planImport({
        stamp: GUEST_STAMP,
        userId: ADA,
        deviceUpdatedAt: '2026-11-20T12:00:00.000Z',
        accountUpdatedAt: '2026-11-19T12:00:00.000Z',
        accountHasCopy: true,
      }),
    ).toBe('import')

    const settled = await settleImports({
      copies: [{ item: { week: 'older' }, stamp: GUEST_STAMP }],
      userId: ADA,
      save: async () => ({ ok: true, kept: true }),
    })
    expect(settled.imported).toEqual([])
    expect(settled.held.map((copy) => copy.item)).toEqual([{ week: 'older' }])
    expect(settled.held[0]?.stamp).toEqual(claimStamp(ADA))
    expect(visibleTo(settled.held[0]!.stamp, GRACE)).toBe(false)
  })

  it('clears account caches on logout and leaves the theme key alone', () => {
    const local = memory()
    const session = memory()
    for (const key of ACCOUNT_LOCAL_KEYS) local.setItem(key, 'private')
    for (const key of ACCOUNT_SESSION_KEYS) session.setItem(key, 'draft')
    local.setItem('focus-theme', 'dark')
    clearAccountCache(local, session)
    expect(local.dump).toEqual({ 'focus-theme': 'dark' })
    expect(session.dump).toEqual({})
    expect(ACCOUNT_LOCAL_KEYS).toEqual(
      expect.arrayContaining([REFLECTION_KEY, REFLECTION_DRAFT_KEY, NUDGE_DISMISS_KEY, BRAIN_KEY, CHECK_IN_KEY, SETTINGS_KEY, DEVICE_USER_KEY]),
    )
    expect(ACCOUNT_SESSION_KEYS).toContain(BRAIN_DRAFT_KEY)
  })

  it('refuses a guest copy when the signed-in person is unknown or logout has locked the browser', () => {
    const storage = memory()
    expect(stampForDeviceSave(storage, 'offline')).toBeNull()
    expect(stampForDeviceSave(storage, 'student')).toBeNull()
    expect(stampForDeviceSave(storage, 'guest')).toEqual(GUEST_STAMP)
    rememberDeviceUser(storage, ADA)
    expect(stampForDeviceSave(storage, 'guest')).toBeNull()
    lockDeviceWrites(storage)
    rememberDeviceUser(storage, null)
    expect(stampForDeviceSave(storage, 'guest')).toBeNull()
    expect(stampForDeviceSave(storage, 'offline')).toBeNull()
  })

  it('tells every open tab when the session changes', () => {
    const heard: string[] = []
    const first = subscribeSessionReset(() => heard.push('one'))
    const second = subscribeSessionReset(() => heard.push('two'))
    publishSessionReset(memory())
    expect(heard).toEqual(['one', 'two'])
    expect(notifySessionFromStorage(DEVICE_EPOCH_KEY)).toBe(true)
    expect(heard).toEqual(['one', 'two', 'one', 'two'])
    expect(notifySessionFromStorage('focus-theme')).toBe(false)
    first()
    second()
    expect(notifySessionFromStorage(DEVICE_USER_KEY)).toBe(true)
    expect(heard).toEqual(['one', 'two', 'one', 'two'])
  })

  it('keeps the new account’s week when an older hidden copy uses the same week', () => {
    const merged = mergeDeviceRecords({
      existing: [{ week: '2026-11-16', text: 'Ada' }],
      next: [{ week: '2026-11-16', text: 'Grace' }],
      keyOf: (item) => item.week,
      existingStamps: new Map([['2026-11-16', ownerStamp(ADA)!]]),
      overrides: new Map([['2026-11-16', ownerStamp(GRACE)!]]),
      userId: GRACE,
    })
    expect(merged.items).toEqual([{ week: '2026-11-16', text: 'Grace' }])
  })

  it('clears the previous account when a second account signs in without logging out', () => {
    const storage = memory()
    rememberDeviceUser(storage, ADA)
    storage.setItem(REFLECTION_KEY, JSON.stringify([{ weekStart: '2026-11-16', wentWell: 'Ada' }]))
    expect(claimDeviceForUser(storage, GRACE)).toBe(true)
    expect(storage.dump[REFLECTION_KEY]).toBeUndefined()
    expect(storage.dump[DEVICE_USER_KEY]).toBe(GRACE)
  })
})
