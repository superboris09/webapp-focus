import { describe, expect, it } from 'vitest'
import {
  accountOwner,
  belongsToAccount,
  mayExplicitlyImport,
  mayFlushTo,
  ownerForSave,
  ownerFromField,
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
    expect(accountOwner(null)).toBeNull()
    expect(accountOwner('guest')).toBeNull()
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
    expect(ownerForSave('offline', null)).toBeNull()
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
      expect(rememberedDeviceUser(box)).toBe(GRACE)
    } finally {
      globalThis.fetch = previous
    }

    globalThis.fetch = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    try {
      await expect(readPresence(box)).resolves.toEqual({ mode: 'offline', userId: GRACE })
    } finally {
      globalThis.fetch = previous
    }
  })
})
