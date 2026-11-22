import { describe, expect, it } from 'vitest'
import { ownerStamp, rememberDeviceUser } from '../device/deviceCopy'
import { guestItems, importGuestItems, importStoredBrainItems, persistCapture, persistDelete, persistSort } from './actions'
import { memoryStorage, readDraft, readGuestItems, writeDraft, writeGuestItems } from './guestStore'
import {
  CAPTURE_KEPT,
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
    const stored = readGuestItems(storage.dump[GUEST_STORAGE_KEY] ?? null)
    expect(stored.map((entry) => entry.text)).toEqual(['remember the quote'])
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
    const result = await importGuestItems(guest, async (body) => {
      if (body.id === 'skip') return { ok: false, message: 'nope' }
      return { ok: true, item: { ...guest[0]!, text: body.text } }
    })
    expect(result.importedIds).toEqual(['keep'])
    expect(result.failed.map((entry) => entry.id)).toEqual(['skip'])
  })

  it('imports a guest thought once and does not drop a newer device copy or give it to someone else', async () => {
    const ada = '00000000-0000-4000-8000-0000000000aa'
    const grace = '00000000-0000-4000-8000-0000000000bb'
    const storage = memoryStorage()
    const guest = item({ id: '00000000-0000-4000-8000-0000000000c1', text: 'from this device', updatedAt: '2026-11-18T12:00:00.000Z' })
    writeGuestItems(storage, [guest])
    rememberDeviceUser(storage, ada)
    let calls = 0
    const brought = await importStoredBrainItems(storage, async () => {
      calls += 1
      return { ok: true, item: { ...guest, updatedAt: '2026-11-18T12:00:00.000Z' } }
    })
    expect(brought.imported).toBe(1)
    expect(calls).toBe(1)
    expect(readGuestItems(storage.dump[GUEST_STORAGE_KEY] ?? null)).toEqual([])
    await importStoredBrainItems(storage, async () => {
      throw new Error('already imported')
    })

    const newer = item({ id: '00000000-0000-4000-8000-0000000000c2', text: 'edited here', updatedAt: '2026-11-18T13:00:00.000Z' })
    writeGuestItems(storage, [newer])
    const held = await importStoredBrainItems(storage, async () => ({
      ok: true,
      kept: true,
      item: { ...newer, text: 'account is newer', updatedAt: '2026-11-18T14:00:00.000Z' },
    }))
    expect(held.held).toBe(1)
    expect(held.note).toContain('newer version')
    expect(readGuestItems(storage.dump[GUEST_STORAGE_KEY] ?? null)[0]?.text).toBe('edited here')

    writeGuestItems(storage, [item({ id: '00000000-0000-4000-8000-0000000000c3', text: 'ada only' })], new Map([['00000000-0000-4000-8000-0000000000c3', ownerStamp(ada)]]))
    rememberDeviceUser(storage, grace)
    expect(guestItems(storage).map((entry) => entry.text)).not.toContain('ada only')
    await importStoredBrainItems(storage, async (body) => {
      if (body.id === '00000000-0000-4000-8000-0000000000c3') throw new Error('grace must not receive ada’s thought')
      return { ok: false, message: 'no' }
    })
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
