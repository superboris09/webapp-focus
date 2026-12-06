import { describe, expect, it } from 'vitest'
import { applyHeaderSession, completeLogout, signedOutForCertain } from './presence'
import { flushAccountCheckIns, persistCheckIn } from '../check-in/actions'
import { QUEUE_STORAGE_KEY, loadDeviceCopies } from '../check-in/deviceQueue'
import { GUEST_STORAGE_KEY } from '../check-in/model'
import {
  accountOwner,
  belongsToAccount,
  legacyOwner,
  mayExplicitlyImport,
  mayFlushTo,
  ownerForSave,
  ownerFromField,
  ownerOnRecord,
  visibleTo,
} from './owner'
import { readPresence } from './presence'
import { rememberedDeviceUser, rememberDeviceUser, type DeviceStorage } from './session'

const ADA = '00000000-0000-4000-8000-0000000000aa'
const GRACE = '00000000-0000-4000-8000-0000000000bb'

function storage(initial: Record<string, string> = {}): DeviceStorage & { dump: Record<string, string> } {
  const dump = { ...initial }
  return {
    dump,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(dump, key) ? (dump[key] ?? null) : null
    },
    setItem(key, value) {
      dump[key] = value
    },
    removeItem(key) {
      delete dump[key]
    },
  }
}

describe('device owner', () => {
  it('does not treat a missing or blank owner as the current account or as a guest', () => {
    expect(ownerFromField(undefined)).toBeNull()
    expect(ownerFromField(null)).toBeNull()
    expect(ownerFromField('')).toBeNull()
    expect(ownerFromField(4)).toBeNull()
    expect(belongsToAccount(null, ADA)).toBe(false)
    expect(belongsToAccount(ownerFromField(''), ADA)).toBe(false)
    expect(mayFlushTo(null, ADA)).toBe(false)
    expect(mayExplicitlyImport(null)).toBe(false)
    expect(visibleTo(null, ADA)).toBe(false)
    expect(visibleTo(null, 'guest')).toBe(false)
    expect(ownerOnRecord({})).toEqual(legacyOwner())
    expect(ownerOnRecord({ deviceOwner: '' })).toBeNull()
    expect(visibleTo(legacyOwner(), 'guest')).toBe(true)
    expect(visibleTo(legacyOwner(), ADA)).toBe(false)
    expect(mayExplicitlyImport(legacyOwner())).toBe(true)
    expect(mayFlushTo(legacyOwner(), ADA)).toBe(false)
    expect(accountOwner(null)).toBeNull()
    expect(accountOwner('guest')).toBeNull()
    expect(accountOwner('legacy')).toBeNull()
  })

  it('shows and sends an account copy only to that account', () => {
    const ada = accountOwner(ADA)
    expect(visibleTo(ada, ADA)).toBe(true)
    expect(visibleTo(ada, GRACE)).toBe(false)
    expect(visibleTo(ada, 'guest')).toBe(false)
    expect(mayFlushTo(ada, ADA)).toBe(true)
    expect(mayFlushTo(ada, GRACE)).toBe(false)
    expect(mayFlushTo(ada, null)).toBe(false)
    expect(mayExplicitlyImport(ada)).toBe(false)
  })

  it('lets a guest copy be imported, and does not flush it into whoever is signed in', () => {
    const guest = ownerForSave('guest', null)
    expect(guest).toEqual({ kind: 'guest' })
    expect(mayExplicitlyImport(guest)).toBe(true)
    expect(mayFlushTo(guest, ADA)).toBe(false)
    expect(visibleTo(guest, 'guest')).toBe(true)
    expect(visibleTo(guest, ADA)).toBe(false)
    expect(ownerForSave('offline', null)).toEqual({ kind: 'guest' })
    expect(ownerForSave('student', null)).toBeNull()
    expect(ownerForSave('offline', ADA)).toEqual({ kind: 'account', id: ADA })
  })
})

describe('who is signed in', () => {
  it('uses only the account id in a real response, and does not borrow a remembered id when the response names nobody', async () => {
    const box = storage()
    rememberDeviceUser(box, ADA)
    const previous = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({ id: GRACE, username: 'grace', email: 'g@example.com' }), { status: 200 })) as typeof fetch
    try {
      await expect(readPresence(box)).resolves.toEqual({ mode: 'student', userId: GRACE })
      expect(rememberedDeviceUser(box)).toBe(GRACE)
    } finally {
      globalThis.fetch = previous
    }

    globalThis.fetch = (async () => new Response(JSON.stringify({}), { status: 200 })) as typeof fetch
    try {
      await expect(readPresence(box)).resolves.toEqual({ mode: 'offline', userId: null })
    } finally {
      globalThis.fetch = previous
    }

    globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch
    try {
      await expect(readPresence(box)).resolves.toEqual({ mode: 'guest', userId: null })
      expect(rememberedDeviceUser(box)).toBeNull()
    } finally {
      globalThis.fetch = previous
    }

    globalThis.fetch = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    try {
      await expect(readPresence(box)).resolves.toEqual({ mode: 'offline', userId: null })
    } finally {
      globalThis.fetch = previous
    }
  })

  it('keeps the remembered account when a 401 is not confirmed by the account check', async () => {
    const box = storage()
    rememberDeviceUser(box, ADA, 'ada')
    const previous = globalThis.fetch
    globalThis.fetch = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    try {
      await expect(signedOutForCertain(box)).resolves.toBe(false)
      expect(rememberedDeviceUser(box)).toBe(ADA)
    } finally {
      globalThis.fetch = previous
    }

    let calls = 0
    globalThis.fetch = (async () => {
      calls += 1
      if (calls === 1) {
        return new Response(JSON.stringify({ id: ADA, username: 'ada', email: 'a@example.com' }), { status: 200 })
      }
      return new Response(null, { status: 401 })
    }) as typeof fetch
    try {
      await expect(signedOutForCertain(box)).resolves.toBe(false)
      expect(rememberedDeviceUser(box)).toBe(ADA)
      globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch
      await expect(signedOutForCertain(box)).resolves.toBe(true)
      expect(rememberedDeviceUser(box)).toBeNull()
    } finally {
      globalThis.fetch = previous
    }
  })

  it('does not label a guest check-in with an account after sign-out, or send it when that account returns', async () => {
    const box = storage()
    rememberDeviceUser(box, ADA)
    const previous = globalThis.fetch
    globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch
    try {
      await expect(readPresence(box)).resolves.toEqual({ mode: 'guest', userId: null })
      expect(rememberedDeviceUser(box)).toBeNull()
    } finally {
      globalThis.fetch = previous
    }

    globalThis.fetch = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    let dropped: { mode: string; userId: string | null }
    try {
      dropped = await readPresence(box)
    } finally {
      globalThis.fetch = previous
    }
    expect(dropped).toEqual({ mode: 'offline', userId: null })

    const offline = await persistCheckIn({
      mode: 'offline',
      userId: dropped.userId,
      items: [],
      checkIn: { id: 'offline-after', energy: 'low', mood: null, note: 'not Ada', createdAt: '2026-11-18T12:00:00.000Z' },
      storage: box,
      save: async () => ({ ok: false, message: 'offline' }),
    })
    expect(offline.ok).toBe(true)
    expect(loadDeviceCopies(box, QUEUE_STORAGE_KEY)).toEqual([])
    expect(loadDeviceCopies(box, GUEST_STORAGE_KEY)[0]?.owner).toEqual({ kind: 'guest' })

    const saved = await persistCheckIn({
      mode: 'guest',
      userId: dropped.userId,
      items: [],
      checkIn: { id: 'guest-after', energy: 'okay', mood: null, note: 'still here', createdAt: '2026-11-18T12:05:00.000Z' },
      storage: box,
      save: async () => {
        throw new Error('guests do not call the account')
      },
    })
    expect(saved.ok).toBe(true)
    expect(loadDeviceCopies(box, GUEST_STORAGE_KEY)[0]?.owner).toEqual({ kind: 'guest' })

    const posted: string[] = []
    await flushAccountCheckIns({
      storage: box,
      userId: ADA,
      now: Date.parse('2026-11-18T15:00:00.000Z'),
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        posted.push(body.id)
        return { ok: true, checkIn: { id: body.id, energy: 'okay', mood: null, note: null, createdAt: '2026-11-18T12:05:00.000Z' } }
      },
    })
    expect(posted).toEqual([])
    expect(loadDeviceCopies(box, GUEST_STORAGE_KEY)).toHaveLength(2)
  })

  it('forgets the account on logout and when the header hears that nobody is signed in', async () => {
    const box = storage()
    rememberDeviceUser(box, ADA)
    expect(applyHeaderSession(box, { state: 'in', student: { id: ADA, username: 'ada', email: 'a@example.com' } })?.id).toBe(ADA)
    expect(rememberedDeviceUser(box)).toBe(ADA)

    expect(applyHeaderSession(box, { state: 'down' })?.id).toBe(ADA)
    expect(rememberedDeviceUser(box)).toBe(ADA)

    expect(applyHeaderSession(box, { state: 'out' })).toBeNull()
    expect(rememberedDeviceUser(box)).toBeNull()

    rememberDeviceUser(box, ADA)
    completeLogout(box)
    expect(rememberedDeviceUser(box)).toBeNull()

    const saved = await persistCheckIn({
      mode: 'offline',
      userId: rememberedDeviceUser(box),
      items: [],
      checkIn: { id: 'after-logout', energy: 'okay', mood: null, note: 'guest now', createdAt: '2026-11-18T12:00:00.000Z' },
      storage: box,
      save: async () => ({ ok: false, message: 'offline' }),
    })
    expect(saved.ok).toBe(true)
    expect(loadDeviceCopies(box, GUEST_STORAGE_KEY)[0]?.owner).toEqual({ kind: 'guest' })
    const posted: string[] = []
    await flushAccountCheckIns({
      storage: box,
      userId: ADA,
      now: Date.parse('2026-11-18T15:00:00.000Z'),
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        posted.push(body.id)
        return { ok: true, checkIn: { id: body.id, energy: 'okay', mood: null, note: null, createdAt: '2026-11-18T12:00:00.000Z' } }
      },
    })
    expect(posted).toEqual([])
  })

  it('keeps Log out available when a reload cannot reach the account', () => {
    const box = storage()
    applyHeaderSession(box, { state: 'in', student: { id: ADA, username: 'ada', email: 'a@example.com' } })
    const reloaded = applyHeaderSession(box, { state: 'down' })
    expect(reloaded?.id).toBe(ADA)
    expect(reloaded?.username).toBe('ada')
    expect(rememberedDeviceUser(box)).toBe(ADA)
    completeLogout(box)
    expect(rememberedDeviceUser(box)).toBeNull()
    expect(applyHeaderSession(box, { state: 'down' })).toBeNull()
  })

  it('keeps A’s unsent check-in through B and sends it only when A returns', async () => {
    const box = storage()
    await persistCheckIn({
      mode: 'offline',
      userId: ADA,
      items: [],
      checkIn: { id: 'ada-held', energy: 'low', mood: null, note: 'older words', createdAt: '2026-11-18T12:00:00.000Z' },
      storage: box,
      save: async () => {
        throw new Error('offline')
      },
    })
    completeLogout(box)
    expect(rememberedDeviceUser(box)).toBeNull()
    expect(loadDeviceCopies(box, QUEUE_STORAGE_KEY).map((copy) => copy.checkIn.id)).toEqual(['ada-held'])

    const duringGrace: string[] = []
    await flushAccountCheckIns({
      storage: box,
      userId: GRACE,
      now: Date.parse('2026-11-18T15:00:00.000Z'),
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        duringGrace.push(body.id)
        return { ok: true, checkIn: { id: body.id, energy: 'low', mood: null, note: null, createdAt: '2026-11-18T12:00:00.000Z' } }
      },
    })
    expect(duringGrace).toEqual([])
    expect(loadDeviceCopies(box, QUEUE_STORAGE_KEY)).toHaveLength(1)

    rememberDeviceUser(box, ADA)
    const duringAda: string[] = []
    await flushAccountCheckIns({
      storage: box,
      userId: ADA,
      now: Date.parse('2026-11-18T16:00:00.000Z'),
      sentAt: () => '2026-11-18T16:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        duringAda.push(body.note ?? '')
        return { ok: true, checkIn: { id: body.id, energy: 'low', mood: null, note: body.note, createdAt: body.createdAt, updatedAt: '2026-11-18T16:00:00.000Z' } }
      },
    })
    expect(duringAda).toEqual(['older words'])
  })
})
