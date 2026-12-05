import { describe, expect, it } from 'vitest'
import { guestOwner } from '../device/owner'
import { flushAccountCheckIns, importGuestCheckIns, mergeHeldCheckIns, persistCheckIn } from './actions'
import {
  QUEUE_STORAGE_KEY,
  copiesToFlush,
  copiesToImport,
  keepMine,
  loadDeviceCopies,
  newDeviceCopy,
  phoneCopyBody,
  readDeviceCopies,
  retryDelayMs,
  writeDeviceCopies,
  type DeviceCopy,
  type PhonePostResult,
} from './deviceQueue'
import { memoryStorage } from './guestStore'
import { GUEST_STORAGE_KEY, type CheckIn } from './model'

const ADA = '00000000-0000-4000-8000-0000000000aa'
const GRACE = '00000000-0000-4000-8000-0000000000bb'
const NOW = Date.parse('2026-11-18T15:00:00.000Z')
const VERSION = '2026-11-18T16:00:00.000Z'

function checkIn(partial: Partial<CheckIn> & Pick<CheckIn, 'id'>): CheckIn {
  return {
    energy: 'okay',
    mood: null,
    note: null,
    createdAt: '2026-11-18T12:00:00.000Z',
    ...partial,
  }
}

function accountCopy(id: string, userId: string, note = 'from the phone'): DeviceCopy {
  return newDeviceCopy(checkIn({ id, note }), { kind: 'account', id: userId }, null)
}

describe('phone copy body', () => {
  it('names a version on every device save, null when the check-in is new', () => {
    const created = phoneCopyBody(
      checkIn({ id: 'new', updatedAt: VERSION }),
      null,
      '2026-11-18T15:00:00.000Z',
      '2026-11-18T14:00:00.000Z',
    )
    expect(created.baseUpdatedAt).toBeNull()
    expect(created.updatedAt).toBe('2026-11-18T14:00:00.000Z')
    expect(created.sentAt).toBe('2026-11-18T15:00:00.000Z')

    const edited = phoneCopyBody(
      checkIn({ id: 'old', updatedAt: VERSION }),
      VERSION,
      '2026-11-18T17:00:00.000Z',
      '2026-11-18T16:30:00.000Z',
    )
    expect(edited.baseUpdatedAt).toBe(VERSION)
    expect(edited.updatedAt).toBe('2026-11-18T16:30:00.000Z')
    expect(edited.sentAt).toBe('2026-11-18T17:00:00.000Z')
  })
})

describe('check-in device queue', () => {
  it('parks a changed copy with the account check-in and still sends the next one', async () => {
    const storage = memoryStorage()
    const first = accountCopy('one', ADA, 'older words')
    const second = accountCopy('two', ADA, 'second')
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [first, second])
    const accountItem = checkIn({ id: 'one', note: 'newer words', updatedAt: VERSION })
    const seen: string[] = []
    const result = await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:01.000Z',
      newId: () => 'unused',
      post: async (body) => {
        seen.push(body.id)
        if (body.id === 'one') return { ok: false, status: 409, code: 'changed', item: accountItem }
        return { ok: true, checkIn: { ...second.checkIn, updatedAt: '2026-11-18T15:00:02.000Z' } }
      },
    })
    expect(result.ok).toBe(true)
    expect(seen).toEqual(['one', 'two'])
    const left = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(left).toHaveLength(1)
    expect(left[0]?.status).toBe('parked')
    expect(left[0]?.park).toEqual({ reason: 'changed', item: accountItem })
    expect(left[0]?.checkIn.note).toBe('older words')
  })

  it('resubmits a parked copy from the account version when the person keeps theirs', async () => {
    const storage = memoryStorage()
    const accountItem = checkIn({ id: 'one', note: 'account words', updatedAt: VERSION })
    const parked: DeviceCopy = {
      ...accountCopy('one', ADA, 'phone words'),
      status: 'parked',
      park: { reason: 'changed', item: accountItem },
    }
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [parked])
    const resumed = keepMine(parked)
    expect(resumed?.baseUpdatedAt).toBe(VERSION)
    expect(resumed?.status).toBe('pending')
    if (!resumed) return
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [resumed])
    const bodies: { baseUpdatedAt: string | null }[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T18:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        bodies.push(body)
        return { ok: true, checkIn: { ...resumed.checkIn, updatedAt: '2026-11-18T18:00:01.000Z' } }
      },
    })
    expect(bodies).toEqual([expect.objectContaining({ baseUpdatedAt: VERSION, sentAt: '2026-11-18T18:00:00.000Z' })])
    expect(loadDeviceCopies(storage, QUEUE_STORAGE_KEY)).toEqual([])
  })

  it('gives a foreign id a new id once, then parks it if that is refused too', async () => {
    const storage = memoryStorage()
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [accountCopy('taken', ADA)])
    const ids: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'fresh-id',
      post: async (body) => {
        ids.push(body.id)
        expect(body.baseUpdatedAt).toBeNull()
        return { ok: false, status: 409, code: 'conflict', item: null }
      },
    })
    expect(ids).toEqual(['taken', 'fresh-id'])
    const parked = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(parked).toHaveLength(1)
    expect(parked[0]?.checkIn.id).toBe('fresh-id')
    expect(parked[0]?.park).toEqual({ reason: 'conflict' })
    expect(parked[0]?.checkIn.note).toBe('from the phone')
  })

  it('parks a bad request and still sends the copy after it', async () => {
    const storage = memoryStorage()
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [accountCopy('bad', ADA, 'nope'), accountCopy('good', ADA, 'yes')])
    const seen: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        seen.push(body.id)
        if (body.id === 'bad') return { ok: false, status: 400, code: 'invalid_body', item: null }
        return { ok: true, checkIn: { ...checkIn({ id: body.id }), updatedAt: VERSION } }
      },
    })
    expect(seen).toEqual(['bad', 'good'])
    const left = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(left.map((copy) => copy.checkIn.id)).toEqual(['bad'])
    expect(left[0]?.park).toEqual({ reason: 'invalid' })
  })

  it('waits out a server error and reads sentAt again on the next try', async () => {
    const storage = memoryStorage()
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [accountCopy('later', ADA)])
    const sent: string[] = []
    const post = async (): Promise<PhonePostResult> => {
      sent.push('called')
      return { ok: false, status: 503, code: null, item: null }
    }
    let clock = NOW
    const sentAt = () => new Date(clock).toISOString()
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: clock,
      sentAt,
      newId: () => 'unused',
      post: async (body) => {
        sent.push(body.sentAt)
        return post()
      },
    })
    const waiting = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)[0]
    expect(waiting?.attempts).toBe(1)
    expect(Date.parse(waiting?.nextAttemptAt ?? '') - NOW).toBe(retryDelayMs(1))
    const tooSoon = copiesToFlush(loadDeviceCopies(storage, QUEUE_STORAGE_KEY), ADA, NOW + 500)
    expect(tooSoon).toEqual([])

    clock = NOW + retryDelayMs(1)
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: clock,
      sentAt: () => new Date(clock + 5).toISOString(),
      newId: () => 'unused',
      post: async (body) => {
        sent.push(body.sentAt)
        return { ok: false, status: 0, code: null, item: null }
      },
    })
    const stamps = sent.filter((value) => value !== 'called')
    expect(stamps).toEqual(['2026-11-18T15:00:00.000Z', new Date(clock + 5).toISOString()])
    expect(stamps[0]).not.toBe(stamps[1])
  })

  it('does not send one account queue after a different account signs in', async () => {
    const storage = memoryStorage()
    const saved = await persistCheckIn({
      mode: 'offline',
      userId: ADA,
      items: [],
      checkIn: checkIn({ id: 'adas-note', note: 'private' }),
      storage,
      save: async () => ({ ok: false, message: 'offline' }),
    })
    expect(saved.ok).toBe(true)
    const posted: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: GRACE,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'should-not-run',
      post: async (body) => {
        posted.push(body.id)
        return { ok: true, checkIn: checkIn({ id: body.id, updatedAt: VERSION }) }
      },
    })
    expect(posted).toEqual([])
    const still = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(still).toHaveLength(1)
    expect(still[0]?.owner).toEqual({ kind: 'account', id: ADA })
    expect(still[0]?.checkIn.note).toBe('private')

    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        posted.push(body.id)
        expect(body.baseUpdatedAt).toBeNull()
        return { ok: true, checkIn: { ...checkIn({ id: body.id, note: 'private' }), updatedAt: VERSION } }
      },
    })
    expect(posted).toEqual(['adas-note'])
  })

  it('sends a guest copy only when that account imports it', async () => {
    const storage = memoryStorage()
    await persistCheckIn({
      mode: 'guest',
      items: [],
      checkIn: checkIn({ id: 'guest-note', note: 'before sign-in' }),
      storage,
      save: async () => {
        throw new Error('guest copies are not sent by a queue flush')
      },
    })
    const flushed: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        flushed.push(body.id)
        return { ok: true, checkIn: checkIn({ id: body.id }) }
      },
    })
    expect(flushed).toEqual([])
    expect(loadDeviceCopies(storage, GUEST_STORAGE_KEY)).toHaveLength(1)

    const imported: string[] = []
    const result = await importGuestCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T16:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        imported.push(body.id)
        expect(body.baseUpdatedAt).toBeNull()
        expect(body.sentAt).toBe('2026-11-18T16:00:00.000Z')
        return { ok: true, checkIn: { ...checkIn({ id: body.id, note: 'before sign-in' }), updatedAt: VERSION } }
      },
    })
    expect(imported).toEqual(['guest-note'])
    expect(result.ok).toBe(true)
    expect(loadDeviceCopies(storage, GUEST_STORAGE_KEY)).toEqual([])
  })

  it('parks a refusal it does not understand instead of retrying it', async () => {
    const storage = memoryStorage()
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [accountCopy('odd', ADA)])
    let calls = 0
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async () => {
        calls += 1
        return { ok: false, status: 409, code: 'something-else', item: null }
      },
    })
    expect(calls).toBe(1)
    const parked = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(parked[0]?.status).toBe('parked')
    expect(parked[0]?.park).toEqual({ reason: 'invalid' })
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW + 60_000,
      sentAt: () => '2026-11-18T16:00:00.000Z',
      newId: () => 'unused',
      post: async () => {
        calls += 1
        return { ok: true, checkIn: checkIn({ id: 'odd', updatedAt: VERSION }) }
      },
    })
    expect(calls).toBe(1)
    expect(loadDeviceCopies(storage, QUEUE_STORAGE_KEY)[0]?.checkIn.note).toBe('from the phone')
  })

  it('never treats a copy with no owner as the current account', async () => {
    const storage = memoryStorage()
    storage.setItem(
      QUEUE_STORAGE_KEY,
      JSON.stringify([checkIn({ id: 'loose', note: 'untagged' })]),
    )
    storage.setItem(
      GUEST_STORAGE_KEY,
      JSON.stringify([{ ...checkIn({ id: 'also-loose' }), deviceOwner: '' }]),
    )
    const unlabeled = readDeviceCopies(storage.dump[QUEUE_STORAGE_KEY] ?? null)
    expect(unlabeled[0]?.owner).toEqual({ kind: 'legacy' })
    expect(copiesToFlush(unlabeled, ADA, NOW)).toEqual([])
    expect(copiesToImport(unlabeled, NOW).map((copy) => copy.checkIn.id)).toEqual(['loose'])
    expect(copiesToImport(readDeviceCopies(storage.dump[GUEST_STORAGE_KEY] ?? null), NOW)).toEqual([])
    const posted: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        posted.push(body.id)
        return { ok: true, checkIn: checkIn({ id: body.id }) }
      },
    })
    await importGuestCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:00.000Z',
      newId: () => 'unused',
      post: async (body) => {
        posted.push(body.id)
        return { ok: true, checkIn: checkIn({ id: body.id }) }
      },
    })
    expect(posted).toEqual([])
    expect(loadDeviceCopies(storage, QUEUE_STORAGE_KEY)[0]?.checkIn.id).toBe('loose')
    expect(loadDeviceCopies(storage, GUEST_STORAGE_KEY)[0]?.owner).toBeNull()
    expect(guestOwner().kind).toBe('guest')
  })

  it('stores the account version as the next base', async () => {
    const storage = memoryStorage()
    const created = checkIn({ id: 'row', note: 'first' })
    const saved = await persistCheckIn({
      mode: 'student',
      userId: ADA,
      items: [],
      checkIn: created,
      storage,
      save: async () => ({ ok: true, checkIn: { ...created, updatedAt: VERSION } }),
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.items[0]?.updatedAt).toBe(VERSION)

    const again = await persistCheckIn({
      mode: 'student',
      userId: ADA,
      items: saved.items,
      checkIn: { ...created, note: 'second' },
      storage,
      save: async () => ({ ok: false, message: 'offline' }),
    })
    expect(again.ok).toBe(true)
    expect(loadDeviceCopies(storage, QUEUE_STORAGE_KEY)[0]?.baseUpdatedAt).toBe(VERSION)
  })

  it('pauses the queue on a 401 and leaves the rest unsent', async () => {
    const storage = memoryStorage()
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [accountCopy('one', ADA, 'first'), accountCopy('two', ADA, 'second')])
    const seen: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:01.000Z',
      newId: () => 'unused',
      post: async (body) => {
        seen.push(body.id)
        return { ok: false, status: 401, code: null, item: null }
      },
    })
    expect(seen).toEqual(['one'])
    const left = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(left.map((copy) => copy.checkIn.id)).toEqual(['one', 'two'])
    expect(left.every((copy) => copy.status === 'pending')).toBe(true)
  })

  it('shows an older held check-in instead of dropping it', () => {
    const server = [checkIn({ id: 'one', note: 'account words', updatedAt: VERSION })]
    const held = [checkIn({ id: 'one', note: 'older words' }), checkIn({ id: 'two', note: 'only on this device' })]
    const shown = mergeHeldCheckIns(server, held)
    expect(shown.find((item) => item.id === 'one')?.note).toBe('account words')
    expect(shown.find((item) => item.id === 'two')?.note).toBe('only on this device')
  })

  it('does not save a parked phone copy over the account check-in', async () => {
    const storage = memoryStorage()
    const account = checkIn({ id: 'x', note: 'laptop words', updatedAt: VERSION })
    const parked: DeviceCopy = {
      ...accountCopy('x', ADA, 'phone words'),
      status: 'parked',
      park: { reason: 'changed', item: account },
    }
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [parked])
    const shown = mergeHeldCheckIns([account], [parked.checkIn])
    expect(shown.find((item) => item.id === 'x')?.note).toBe('laptop words')
    let calls = 0
    const saved = await persistCheckIn({
      mode: 'student',
      userId: ADA,
      items: shown,
      checkIn: parked.checkIn,
      storage,
      save: async () => {
        calls += 1
        return { ok: true, checkIn: parked.checkIn }
      },
    })
    expect(calls).toBe(0)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.items.find((item) => item.id === 'x')?.note).toBe('laptop words')
    const left = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(left[0]?.status).toBe('parked')
    expect(left[0]?.park).toEqual({ reason: 'changed', item: account })
    expect(left[0]?.checkIn.note).toBe('phone words')
  })

  it('pauses when a new id is refused with 401', async () => {
    const storage = memoryStorage()
    writeDeviceCopies(storage, QUEUE_STORAGE_KEY, [accountCopy('one', ADA, 'first'), accountCopy('two', ADA, 'second')])
    const seen: string[] = []
    await flushAccountCheckIns({
      storage,
      userId: ADA,
      now: NOW,
      sentAt: () => '2026-11-18T15:00:01.000Z',
      newId: () => 'fresh-id',
      post: async (body) => {
        seen.push(body.id)
        if (body.id === 'one') return { ok: false, status: 409, code: 'conflict', item: null }
        return { ok: false, status: 401, code: null, item: null }
      },
    })
    expect(seen).toEqual(['one', 'fresh-id'])
    const left = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
    expect(left.map((copy) => copy.checkIn.id).sort()).toEqual(['fresh-id', 'two'])
    expect(left.find((copy) => copy.checkIn.id === 'fresh-id')?.nextAttemptAt).toBeNull()
    expect(left.find((copy) => copy.checkIn.id === 'two')?.status).toBe('pending')
  })
})
