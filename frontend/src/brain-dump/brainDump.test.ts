import { describe, expect, it } from 'vitest'
import { guestOwner } from '../device/owner'
import { importGuestItems, itemsAfterSync, mergePendingItems, parkedRows, persistCapture, persistDelete, persistDone, persistEdit, persistSort, syncAccountItems, thoughtsNeedingChoice } from './actions'
import { memoryStorage, readDraft, readGuestItems, readOwnedItems, writeDraft, writeGuestItems } from './guestStore'
import {
  CAPTURE_KEPT,
  UPDATE_KEPT,
  GUEST_STORAGE_KEY,
  GUEST_STORAGE_LABEL,
  MAX_TEXT_LENGTH,
  captureThought,
  draftAfterSuccess,
  editThought,
  emptyCopy,
  itemsInBucket,
  recoverFailedCapture,
  relativeTime,
  sortThought,
  deviceSaveNotice,
  storageLabel,
  undoDiscard,
  type BrainItem,
} from './model'
import { isBrainDumpShortcut, typingSurface, type ShortcutInput } from './shortcut'
import { parseBrainItem } from './client'

const NOW = '2026-11-18T21:00:00.000Z'
const LATER = '2026-11-18T21:05:00.000Z'

function item(partial: Partial<BrainItem> & Pick<BrainItem, 'id' | 'text'>): BrainItem {
  return {
    bucket: 'inbox',
    done: false,
    noteDocumentId: null,
    discardedFrom: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  }
}

function shortcut(partial: Partial<ShortcutInput> = {}): ShortcutInput {
  return {
    code: 'KeyB',
    key: 'B',
    shiftKey: true,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    repeat: false,
    composing: false,
    surface: 'page',
    dialogOpen: false,
    ...partial,
  }
}

describe('brain dump capture', () => {
  it('saves a trimmed thought at the top and clears the box only after it sticks', () => {
    const first = captureThought([], '  call mum  ', NOW, 'a')
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.item.text).toBe('call mum')
    expect(draftAfterSuccess('  call mum  ', 'call mum')).toBe('')
    expect(draftAfterSuccess('buy milk', 'call mum')).toBe('buy milk')

    const second = captureThought(first.items, 'buy milk', LATER, 'b')
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.items.map((entry) => entry.text)).toEqual(['buy milk', 'call mum'])
    expect(captureThought(second.items, '   ', LATER, 'c')).toMatchObject({ ok: false })
    expect(captureThought(second.items, 'a'.repeat(MAX_TEXT_LENGTH + 1), LATER, 'd').ok).toBe(false)
  })

  it('keeps the typed words when the account cannot save them', async () => {
    const storage = memoryStorage()
    let calls = 0
    const failed = await persistCapture({
      mode: 'student',
      items: [],
      text: 'hold this',
      now: NOW,
      id: 'temp-1',
      storage,
      create: async () => {
        calls += 1
        return { ok: false, message: CAPTURE_KEPT }
      },
    })
    expect(calls).toBe(1)
    expect(failed.ok).toBe(false)
    if (failed.ok) return
    expect(failed.items).toEqual([])
    expect(failed.message).toBe(CAPTURE_KEPT)
    expect(recoverFailedCapture('', 'hold this')).toEqual({ field: 'hold this', held: null })
    expect(recoverFailedCapture('next thought', 'hold this')).toEqual({
      field: 'next thought',
      held: 'hold this',
    })
    expect(storage.dump[GUEST_STORAGE_KEY]).toBeUndefined()
  })

  it('stores a guest thought on this device and says so', async () => {
    const storage = memoryStorage()
    const saved = await persistCapture({
      mode: 'guest',
      items: [],
      text: 'remember the quote',
      now: NOW,
      id: 'guest-1',
      storage,
      create: async () => {
        throw new Error('guests do not call the account')
      },
    })
    expect(saved.ok).toBe(true)
    expect(storageLabel('guest')).toBe(GUEST_STORAGE_LABEL)
    expect(GUEST_STORAGE_LABEL).toBe('Saved only on this device.')
    expect(storageLabel('offline')).toContain('Saved only on this device.')
    expect(storageLabel('student')).toBe('Kept with your account.')
    expect(deviceSaveNotice('student', 'ada')).toBe('Saved on this device. It will sync.')
    expect(deviceSaveNotice('guest', null)).not.toContain('will sync')
    expect(deviceSaveNotice('offline', null)).not.toContain('will sync')
    const stored = readGuestItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(stored.map((entry) => entry.text)).toEqual(['remember the quote'])
  })

  it('keeps a signed-in thought that could not reach the account, then sends only that account’s copy', async () => {
    const storage = memoryStorage()
    const saved = await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'hold this',
      now: NOW,
      id: 'temp-1',
      storage,
      create: async () => ({ ok: false, message: CAPTURE_KEPT }),
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.items.map((entry) => entry.text)).toEqual(['hold this'])
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)[0]?.owner).toEqual({ kind: 'account', id: 'ada' })

    await persistCapture({
      mode: 'guest',
      items: [],
      text: 'leave me',
      now: LATER,
      id: 'guest-keep',
      storage,
      create: async () => {
        throw new Error('guest')
      },
    })
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [],
      now: Date.parse(NOW),
      newId: () => 'fresh',
      create: async (entry) => ({ ok: true, item: entry }),
      update: async () => {
        throw new Error('a new thought is not an edit')
      },
    })
    expect(synced.savedIds).toEqual(['temp-1'])
    const left = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(left.map((entry) => entry.item.id)).toEqual(['guest-keep'])
    expect(mergePendingItems([item({ id: 'server', text: 'already there' })], synced.pending)).toEqual([
      item({ id: 'server', text: 'already there' }),
    ])

    const graces = await persistCapture({
      mode: 'student',
      userId: 'grace',
      items: [],
      text: 'grace only',
      now: LATER,
      id: 'grace-1',
      storage,
      create: async () => ({ ok: false, message: CAPTURE_KEPT }),
    })
    expect(graces.ok).toBe(true)
    const sent: string[] = []
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [],
      now: Date.parse(NOW),
      newId: () => 'fresh',
      create: async (entry) => {
        sent.push(entry.id)
        return { ok: true, item: entry }
      },
      update: async () => {
        throw new Error('a new thought is not an edit')
      },
    })
    expect(sent).toEqual([])
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null).some((entry) => entry.item.id === 'grace-1')).toBe(true)
  })

  it('parks a phone edit when the account already has a newer one, and does not send it', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    const edited = await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    expect(edited.ok).toBe(true)
    const calls: string[] = []
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [{ ...server, text: 'account words', updatedAt: '2026-11-18T22:00:00.000Z' }],
      now: Date.parse(LATER),
      newId: () => 'should-not-run',
      create: async (entry) => {
        calls.push(entry.id)
        return { ok: true, item: entry }
      },
      update: async () => {
        throw new Error('a newer account copy is not patched')
      },
    })
    expect(calls).toEqual([])
    const account = { ...server, text: 'account words', updatedAt: '2026-11-18T22:00:00.000Z' }
    expect(synced.pending).toEqual([])
    expect(mergePendingItems([account], synced.pending)).toEqual([account])
    expect(thoughtsNeedingChoice(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null))).toBe(1)
    const parked = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)[0]
    expect(parked?.delivery.status).toBe('parked')
    expect(parked?.delivery.park).toEqual({
      reason: 'changed',
      item: { ...server, text: 'account words', updatedAt: '2026-11-18T22:00:00.000Z' },
    })
    expect(parked?.item.bucket).toBe('note')
  })

  it('shows the account text for a parked conflict and keeps that copy when the account is edited', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    const accountAt = '2026-11-18T22:00:00.000Z'
    const account = item({ id: 'one', text: 'account words', bucket: 'task', done: true, updatedAt: accountAt })
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [account],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('a parked edit is not created')
      },
      update: async () => {
        throw new Error('a newer account copy is not patched')
      },
    })
    const view = mergePendingItems([account], synced.pending)
    expect(view).toEqual([account])
    expect(view[0]?.updatedAt).toBe(accountAt)
    const savedAt = '2026-11-18T22:05:00.000Z'
    let patch: { text?: string; bucket?: string; done?: boolean } | null = null
    const saved = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: view,
      id: 'one',
      text: 'account words, revised',
      now: savedAt,
      storage,
      update: async (_id, body) => {
        patch = body
        return { ok: true, item: { ...account, text: 'account words, revised', updatedAt: savedAt } }
      },
    })
    expect(patch).toEqual({ text: 'account words, revised' })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.item).toMatchObject({ text: 'account words, revised', bucket: 'task', done: true, updatedAt: savedAt })
    const parked = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null).find((entry) => entry.item.id === 'one')
    expect(parked?.delivery.status).toBe('parked')
    expect(parked?.delivery.park?.reason).toBe('changed')
    expect(parked?.item).toMatchObject({ text: 'buy oat milk', bucket: 'note' })
    const sent: string[] = []
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [saved.item],
      now: Date.parse(savedAt),
      newId: () => 'unused',
      create: async () => {
        throw new Error('the parked copy is not created')
      },
      update: async (entry) => {
        sent.push(`${entry.bucket}:${entry.done}:${entry.text}`)
        return { ok: true, item: entry }
      },
    })
    expect(sent).toEqual([])
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null).find((entry) => entry.item.id === 'one')?.delivery.status).toBe('parked')
    const shown = parkedRows(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null))
    expect(shown).toEqual([{ id: 'one', deviceText: 'buy oat milk', accountText: 'account words', canRetry: false }])
  })

  it('stores an offline edit beside a parked copy, against the account version', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'The server could not be reached. Nothing was lost.' }),
    })
    const accountAt = '2026-11-18T22:00:00.000Z'
    const account = item({ id: 'one', text: 'account words', updatedAt: accountAt })
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [account],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('a parked edit is not created')
      },
      update: async () => {
        throw new Error('a newer account copy is not patched')
      },
    })
    const edited = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [account],
      id: 'one',
      text: 'account words, kept',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'The server could not be reached. Nothing was lost.' }),
    })
    expect(edited.ok).toBe(true)
    const copies = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    const parked = copies.find((entry) => entry.delivery.status === 'parked')
    const pending = copies.find((entry) => entry.delivery.status === 'pending')
    expect(parked?.item).toMatchObject({ text: 'buy oat milk', bucket: 'note' })
    expect(pending?.item.text).toBe('account words, kept')
    expect(pending?.delivery).toMatchObject({ kind: 'edit', baseUpdatedAt: accountAt })
    expect(parkedRows(copies)).toEqual([{ id: 'one', deviceText: 'buy oat milk', accountText: 'account words', canRetry: false }])

    const blocked = memoryStorage()
    blocked.setItem(GUEST_STORAGE_KEY, storage.dump[GUEST_STORAGE_KEY] ?? '')
    blocked.setItem = () => {
      throw new Error('full')
    }
    const failed = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [account],
      id: 'one',
      text: 'cannot store this',
      now: LATER,
      storage: blocked,
      update: async () => ({ ok: false, message: 'The server could not be reached. Nothing was lost.' }),
    })
    expect(failed.ok).toBe(false)
    if (failed.ok) return
    expect(failed.message).toBe(UPDATE_KEPT)
    expect(failed.message).not.toContain('Nothing was lost')
    expect(failed.items).toEqual([account])
  })

  it('pauses thought sync on a 401 and does not send the next copy', async () => {
    const storage = memoryStorage()
    await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'first',
      now: NOW,
      id: 'one',
      storage,
      create: async () => ({ ok: false, message: 'offline' }),
    })
    await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'second',
      now: NOW,
      id: 'two',
      storage,
      create: async () => ({ ok: false, message: 'offline' }),
    })
    const seen: string[] = []
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [],
      now: Date.parse(NOW),
      newId: () => 'unused',
      create: async (entry) => {
        seen.push(entry.id)
        return { ok: false, status: 401, code: null }
      },
      update: async () => {
        throw new Error('a new thought is not an edit')
      },
    })
    expect(seen).toEqual(['one'])
    const left = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(left.map((entry) => entry.item.id).sort()).toEqual(['one', 'two'])
    expect(left.every((entry) => entry.delivery.status === 'pending')).toBe(true)
  })

  it('reads the account again after a sync saved something', async () => {
    const listed = [item({ id: 'one', text: 'old' })]
    let reads = 0
    const unchanged = await itemsAfterSync(listed, [], async () => {
      reads += 1
      return { ok: true, items: [] }
    })
    expect(reads).toBe(0)
    expect(unchanged).toEqual(listed)
    const saved = item({ id: 'one', text: 'from the account', updatedAt: LATER })
    const fresh = await itemsAfterSync(listed, ['one'], async () => {
      reads += 1
      return { ok: true, items: [saved] }
    })
    expect(reads).toBe(1)
    expect(fresh).toEqual([saved])
    const kept = await itemsAfterSync(listed, ['one'], async () => ({ ok: false }))
    expect(kept).toEqual(listed)
  })

  it('says a saved edit was not stored when the browser cannot write the leftover copy', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'buy oat milk and bread',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    storage.setItem = () => {
      throw new Error('full')
    }
    storage.removeItem = () => {
      throw new Error('full')
    }
    const failed = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'buy oat milk and bread',
      now: LATER,
      storage,
      update: async () => ({ ok: true, item: { ...server, text: 'buy oat milk and bread', updatedAt: LATER } }),
    })
    expect(failed.ok).toBe(false)
    if (failed.ok) return
    expect(failed.message).toBe('This browser could not store that thought. It is still in the box.')
  })

  it('parks a bad create, a missing one, and a foreign id after one new-id retry', async () => {
    const storage = memoryStorage()
    await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'bad',
      now: NOW,
      id: 'bad',
      storage,
      create: async () => ({ ok: false, message: 'no' }),
    })
    await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'missing',
      now: NOW,
      id: 'missing',
      storage,
      create: async () => ({ ok: false, message: 'no' }),
    })
    await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'taken',
      now: NOW,
      id: 'taken',
      storage,
      create: async () => ({ ok: false, message: 'no' }),
    })
    const seen: string[] = []
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [],
      now: Date.parse(NOW),
      newId: () => 'fresh-id',
      create: async (entry) => {
        seen.push(entry.id)
        if (entry.id === 'bad') return { ok: false, status: 400, code: 'invalid_body' }
        if (entry.id === 'missing') return { ok: false, status: 404, code: 'not_found' }
        return { ok: false, status: 409, code: 'conflict' }
      },
      update: async () => {
        throw new Error('a new thought is not an edit')
      },
    })
    expect(seen.sort()).toEqual(['bad', 'fresh-id', 'missing', 'taken'])
    const parked = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(parked.find((entry) => entry.item.text === 'bad')?.delivery.park).toEqual({ reason: 'invalid' })
    expect(parked.find((entry) => entry.item.text === 'missing')?.delivery.park).toEqual({ reason: 'invalid' })
    expect(parked.find((entry) => entry.item.id === 'fresh-id')?.delivery.park).toEqual({ reason: 'conflict' })
    const again: string[] = []
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [],
      now: Date.parse(LATER),
      newId: () => 'again',
      create: async (entry) => {
        again.push(entry.id)
        return { ok: true, item: entry }
      },
      update: async () => {
        throw new Error('a parked thought is not sent again')
      },
    })
    expect(again).toEqual([])
    expect(thoughtsNeedingChoice(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null))).toBe(3)
  })

  it('sends an edit once when the account still has the same version, then removes the copy', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    let updates = 0
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [server],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('an edit is not created again')
      },
      update: async (entry) => {
        updates += 1
        return { ok: true, item: { ...entry, updatedAt: LATER } }
      },
    })
    expect(updates).toBe(1)
    expect(synced.savedIds).toEqual(['one'])
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [{ ...server, bucket: 'note', updatedAt: LATER }],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('already saved')
      },
      update: async () => {
        updates += 1
        return { ok: true, item: server }
      },
    })
    expect(updates).toBe(1)
  })

  it('drops the device copy after a later edit reaches the account', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    const failed = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'old words',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    expect(failed.ok).toBe(true)
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null).map((entry) => entry.item.text)).toEqual(['old words'])
    const saved = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'new words',
      now: LATER,
      storage,
      update: async () => ({ ok: true, item: { ...server, text: 'new words', updatedAt: LATER } }),
    })
    expect(saved.ok).toBe(true)
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])
    const current = item({ id: 'one', text: 'new words', updatedAt: LATER })
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [current],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('the saved edit is already on the account')
      },
      update: async () => {
        throw new Error('the saved edit is already on the account')
      },
    })
    expect(synced.pending).toEqual([])
    expect(mergePendingItems([current], synced.pending)).toEqual([current])
  })

  it('keeps an unsent text edit when a sort reaches the account, then sends the text once', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    const failed = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'buy oat milk and bread',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    expect(failed.ok).toBe(true)
    if (!failed.ok) return
    const sorted = await persistSort({
      mode: 'student',
      userId: 'ada',
      items: failed.items,
      id: 'one',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: true, item: { ...server, bucket: 'note', updatedAt: LATER } }),
    })
    expect(sorted.ok).toBe(true)
    if (!sorted.ok) return
    expect(sorted.item.text).toBe('buy oat milk and bread')
    expect(sorted.item.bucket).toBe('note')
    const waiting = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null).find((entry) => entry.item.id === 'one')
    expect(waiting?.delivery).toMatchObject({ kind: 'edit', status: 'pending', baseUpdatedAt: LATER })
    expect(waiting?.item.text).toBe('buy oat milk and bread')
    expect(waiting?.item.bucket).toBe('note')
    const account = item({ id: 'one', text: 'buy oat milk', bucket: 'note', updatedAt: LATER })
    let sent: BrainItem | null = null
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [account],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('the remaining edit is not a new thought')
      },
      update: async (entry) => {
        sent = entry
        return { ok: true, item: { ...entry, updatedAt: '2026-11-18T21:10:00.000Z' } }
      },
    })
    expect(sent).toMatchObject({ text: 'buy oat milk and bread', bucket: 'note' })
    expect(synced.savedIds).toEqual(['one'])
    expect(synced.pending).toEqual([])
    const savedOnAccount = item({ id: 'one', text: 'buy oat milk and bread', bucket: 'note', updatedAt: '2026-11-18T21:10:00.000Z' })
    expect(mergePendingItems([savedOnAccount], synced.pending)).toEqual([savedOnAccount])
    let again = 0
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [savedOnAccount],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('already saved')
      },
      update: async () => {
        again += 1
        return { ok: true, item: savedOnAccount }
      },
    })
    expect(again).toBe(0)
  })

  it('keeps an unsent text edit when a done tick reaches the account, then sends the text once', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', bucket: 'task', done: false, updatedAt: NOW })
    const failed = await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'buy oat milk and bread',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    expect(failed.ok).toBe(true)
    if (!failed.ok) return
    const ticked = await persistDone({
      mode: 'student',
      userId: 'ada',
      items: failed.items,
      id: 'one',
      done: true,
      now: LATER,
      storage,
      update: async () => ({ ok: true, item: { ...server, done: true, updatedAt: LATER } }),
    })
    expect(ticked.ok).toBe(true)
    if (!ticked.ok) return
    expect(ticked.item.text).toBe('buy oat milk and bread')
    expect(ticked.item.done).toBe(true)
    const waiting = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null).find((entry) => entry.item.id === 'one')
    expect(waiting?.delivery).toMatchObject({ kind: 'edit', status: 'pending', baseUpdatedAt: LATER })
    expect(waiting?.item).toMatchObject({ text: 'buy oat milk and bread', done: true, bucket: 'task' })
    let sent: BrainItem | null = null
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [{ ...server, done: true, updatedAt: LATER }],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('the remaining edit is not a new thought')
      },
      update: async (entry) => {
        sent = entry
        return { ok: true, item: { ...entry, updatedAt: '2026-11-18T21:10:00.000Z' } }
      },
    })
    expect(sent).toMatchObject({ text: 'buy oat milk and bread', done: true, bucket: 'task' })
    expect(synced.savedIds).toEqual(['one'])
    expect(synced.pending).toEqual([])
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])
  })

  it('drops the device copy after a later delete reaches the account', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'one', text: 'buy oat milk', updatedAt: NOW })
    await persistEdit({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      text: 'old words',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    const removed = await persistDelete({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'one',
      storage,
      remove: async () => ({ ok: true }),
    })
    expect(removed.ok).toBe(true)
    expect(readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('a deleted thought is not created again')
      },
      update: async () => {
        throw new Error('a deleted thought is not sent again')
      },
    })
    expect(synced.pending).toEqual([])
    expect(mergePendingItems([], synced.pending)).toEqual([])
  })

  it('parks an edit the account refuses or can no longer find', async () => {
    const storage = memoryStorage()
    const refused = item({ id: 'bad', text: 'one', updatedAt: NOW })
    const missing = item({ id: 'missing', text: 'two', updatedAt: NOW })
    await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [refused],
      id: 'bad',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [missing],
      id: 'missing',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    const synced = await syncAccountItems({
      storage,
      userId: 'ada',
      server: [refused, missing],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('an edit is not created again')
      },
      update: async (entry) => {
        if (entry.id === 'bad') return { ok: false, status: 400, code: 'invalid_body' }
        return { ok: false, status: 404, code: 'not_found' }
      },
    })
    expect(synced.pending).toEqual([])
    expect(mergePendingItems([refused, missing], synced.pending)).toEqual([refused, missing])
    const parked = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(parked.find((entry) => entry.item.id === 'bad')?.delivery).toMatchObject({
      status: 'parked',
      park: { reason: 'invalid' },
    })
    expect(parked.find((entry) => entry.item.id === 'missing')?.delivery).toMatchObject({
      status: 'parked',
      park: { reason: 'invalid' },
    })
    const again: string[] = []
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [refused, missing],
      now: Date.parse(LATER),
      newId: () => 'unused',
      create: async () => {
        throw new Error('a parked edit is not created')
      },
      update: async (entry) => {
        again.push(entry.id)
        return { ok: true, item: entry }
      },
    })
    expect(again).toEqual([])
  })

  it('keeps an edit and a parked copy when another thought is saved offline', async () => {
    const storage = memoryStorage()
    const server = item({ id: 'edit-me', text: 'buy oat milk', updatedAt: NOW })
    await persistSort({
      mode: 'student',
      userId: 'ada',
      items: [server],
      id: 'edit-me',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'offline' }),
    })
    await persistCapture({
      mode: 'student',
      userId: 'ada',
      items: [],
      text: 'park me',
      now: NOW,
      id: 'parked',
      storage,
      create: async () => ({ ok: false, message: 'no' }),
    })
    await syncAccountItems({
      storage,
      userId: 'ada',
      server: [server],
      now: Date.parse(NOW),
      newId: () => 'fresh',
      create: async () => ({ ok: false, status: 400, code: 'invalid_body' }),
      update: async () => ({ ok: false, status: 0, code: null }),
    })
    const before = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    const edit = before.find((entry) => entry.item.id === 'edit-me')
    const parked = before.find((entry) => entry.item.id === 'parked')
    expect(edit?.delivery.kind).toBe('edit')
    expect(edit?.delivery.baseUpdatedAt).toBe(NOW)
    expect(parked?.delivery.status).toBe('parked')
    await persistCapture({
      mode: 'offline',
      userId: 'ada',
      items: before.map((entry) => entry.item),
      text: 'a new line',
      now: LATER,
      id: 'extra',
      storage,
      create: async () => {
        throw new Error('offline')
      },
    })
    const after = readOwnedItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(after.find((entry) => entry.item.id === 'edit-me')?.delivery).toMatchObject({
      kind: 'edit',
      baseUpdatedAt: NOW,
    })
    expect(after.find((entry) => entry.item.id === 'parked')?.delivery.status).toBe('parked')
    expect(after.find((entry) => entry.item.id === 'extra')?.delivery.kind).toBe('create')
  })
})

describe('brain dump sorting', () => {
  it('turns a thought into a task, discards it, and undoes back to the task', () => {
    const captured = captureThought([], 'revise chapter 2', NOW, 'task-1')
    expect(captured.ok).toBe(true)
    if (!captured.ok) return
    const task = sortThought(captured.items, 'task-1', 'task', LATER)
    expect(task.ok).toBe(true)
    if (!task.ok) return
    expect(itemsInBucket(task.items, 'task').map((entry) => entry.text)).toEqual(['revise chapter 2'])
    const withDone = task.items.map((entry) => (entry.id === 'task-1' ? { ...entry, done: true } : entry))
    const discarded = sortThought(withDone, 'task-1', 'discarded', LATER)
    expect(discarded.ok).toBe(true)
    if (!discarded.ok) return
    expect(discarded.item.bucket).toBe('discarded')
    expect(discarded.item.discardedFrom).toBe('task')
    expect(discarded.item.done).toBe(false)
    const undone = undoDiscard(discarded.items, 'task-1', LATER)
    expect(undone.ok).toBe(true)
    if (!undone.ok) return
    expect(undone.item.bucket).toBe('task')
    expect(undone.item.discardedFrom).toBeNull()
    expect(itemsInBucket(undone.items, 'discarded')).toEqual([])
  })

  it('rolls a failed sort back and still edits the text', async () => {
    const original = [item({ id: 'one', text: 'buy oat milk' })]
    const storage = memoryStorage()
    const failed = await persistSort({
      mode: 'student',
      items: original,
      id: 'one',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => ({ ok: false, message: 'That thought could not be saved as a note. It is still in your inbox.' }),
    })
    expect(failed.ok).toBe(false)
    if (failed.ok) return
    expect(failed.items).toEqual(original)
    expect(failed.message).toContain('still in your inbox')

    const edited = editThought(original, 'one', '  buy oat milk and bread  ', LATER)
    expect(edited.ok).toBe(true)
    if (!edited.ok) return
    expect(edited.item.text).toBe('buy oat milk and bread')
    expect(editThought(original, 'one', '   ', LATER).ok).toBe(false)
  })

  it('puts a guest thought in the saved-as-note bucket without calling the account', async () => {
    const storage = memoryStorage()
    const saved = await persistSort({
      mode: 'guest',
      items: [item({ id: 'note-1', text: 'a quiet line' })],
      id: 'note-1',
      bucket: 'note',
      now: LATER,
      storage,
      update: async () => {
        throw new Error('guest notes stay on the device')
      },
    })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.item.bucket).toBe('note')
    expect(readGuestItems(storage.dump[GUEST_STORAGE_KEY] ?? null)[0]?.bucket).toBe('note')
  })

  it('imports device thoughts and keeps the ones the account refused', async () => {
    const guest = [
      item({ id: 'keep', text: 'keep me', bucket: 'note' }),
      item({ id: 'skip', text: 'try again' }),
    ]
    const result = await importGuestItems(
      guest.map((item) => ({ item, owner: guestOwner() })),
      async (body) => {
        if (body.id === 'skip') return { ok: false, message: 'nope' }
        return { ok: true, item: { ...guest[0]!, text: body.text } }
      },
    )
    expect(result.importedIds).toEqual(['keep'])
    expect(result.failed.map((entry) => entry.id)).toEqual(['skip'])
    const blocked = await importGuestItems(
      [{ item: guest[0]!, owner: { kind: 'account', id: 'someone-else' } }, { item: guest[1]!, owner: null }],
      async () => {
        throw new Error('another account or an unknown owner is not imported')
      },
    )
    expect(blocked.importedIds).toEqual([])
    expect(blocked.failed).toEqual([])
    expect(blocked.skipped).toHaveLength(2)
  })

  it('restores a deleted guest thought when the browser cannot write', async () => {
    const storage = memoryStorage()
    storage.setItem = () => {
      throw new Error('quota')
    }
    const items = [item({ id: 'gone', text: 'still here', bucket: 'discarded' })]
    const result = await persistDelete({
      mode: 'guest',
      items,
      id: 'gone',
      storage,
      remove: async () => ({ ok: true }),
    })
    expect(result.ok).toBe(false)
    expect(result.items).toEqual(items)
  })
})

describe('brain dump guest storage', () => {
  it('round-trips thoughts and drops a broken row without dropping the rest', () => {
    const storage = memoryStorage()
    const items = [item({ id: 'good', text: 'hello' })]
    expect(writeGuestItems(storage, items)).toEqual({ ok: true })
    const raw = JSON.parse(storage.dump[GUEST_STORAGE_KEY] ?? '[]') as unknown[]
    raw.push({ id: 'bad', text: '', bucket: 'inbox' })
    storage.dump[GUEST_STORAGE_KEY] = JSON.stringify(raw)
    expect(readGuestItems(storage.dump[GUEST_STORAGE_KEY] ?? null).map((entry) => entry.id)).toEqual(['good'])
    expect(readGuestItems('{')).toEqual([])
    writeDraft(storage, 'half a thought')
    expect(readDraft(storage)).toBe('half a thought')
    writeDraft(storage, '')
    expect(readDraft(storage)).toBe('')
  })

  it('shows a clear empty inbox', () => {
    expect(emptyCopy('inbox').title).toBe('Your head is clear')
    expect(relativeTime(new Date(Date.parse(NOW) - 5 * 60 * 1000).toISOString(), Date.parse(NOW))).toBe('5 min ago')
    expect(relativeTime(NOW, Date.parse(NOW) + 10_000)).toBe('just now')
  })
})

describe('brain dump shortcut', () => {
  it('opens on Shift+B and stays quiet while typing', () => {
    expect(isBrainDumpShortcut(shortcut())).toBe(true)
    expect(isBrainDumpShortcut(shortcut({ code: '', key: 'B' }))).toBe(true)
    expect(isBrainDumpShortcut(shortcut({ shiftKey: false, key: 'b', code: 'KeyB' }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ code: 'KeyA', key: 'A' }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ metaKey: true }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ ctrlKey: true }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ altKey: true }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ repeat: true }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ composing: true }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ dialogOpen: true }))).toBe(false)
    expect(isBrainDumpShortcut(shortcut({ surface: 'field' }))).toBe(false)
    expect(typingSurface({ tagName: 'textarea' })).toBe('field')
    expect(typingSurface({ tagName: 'input' })).toBe('field')
    expect(typingSurface({ tagName: 'select' })).toBe('field')
    expect(typingSurface({ tagName: 'div', isContentEditable: true })).toBe('field')
    expect(typingSurface({ tagName: 'div', getAttribute: (name) => (name === 'role' ? 'textbox' : null) })).toBe('field')
    expect(typingSurface({ tagName: 'button' })).toBe('page')
    expect(typingSurface(null)).toBe('page')
  })

  it('reads an account item', () => {
    expect(
      parseBrainItem({
        id: '1',
        text: 'hello',
        bucket: 'inbox',
        done: false,
        noteDocumentId: null,
        discardedFrom: null,
        createdAt: NOW,
        updatedAt: NOW,
      })?.text,
    ).toBe('hello')
    expect(parseBrainItem({ text: 'hello' })).toBeNull()
  })
})
