import {
  GUEST_STAMP,
  joinImportNotes,
  mayImport,
  mergeAfterImport,
  rememberedDeviceUser,
  settleImports,
  stampForDeviceSave,
  visibleTo,
  type DeviceStamp,
} from '../device/deviceCopy'
import { brainStamps, readGuestItems, writeGuestItems, type GuestStorage } from './guestStore'
import {
  CAPTURE_KEPT,
  DEVICE_SAVE_FAILED,
  GUEST_STORAGE_KEY,
  UPDATE_KEPT,
  captureThought,
  editThought,
  removeThought,
  setTaskDone,
  sortThought,
  type BrainItem,
  type Bucket,
  type LiveBucket,
  type Mode,
} from './model'

export type CreateBody = {
  id: string
  text: string
  bucket?: Bucket
  done?: boolean
  createdAt?: string
  updatedAt?: string
  discardedFrom?: LiveBucket | null
}

export type PatchBody = {
  text?: string
  bucket?: Bucket
  done?: boolean
}

export type ItemResult = { ok: true; item: BrainItem; kept?: boolean } | { ok: false; message: string }

export type ListResult = { ok: true; items: BrainItem[] } | { ok: false; message: string; items: BrainItem[] }

type CaptureSuccess = { ok: true; items: BrainItem[]; item: BrainItem }
type CaptureFailure = { ok: false; message: string; items: BrainItem[] }

export async function persistCapture(input: {
  mode: Mode
  items: readonly BrainItem[]
  text: string
  now: string
  id: string
  storage: GuestStorage
  create: (body: CreateBody) => Promise<ItemResult>
}): Promise<CaptureSuccess | CaptureFailure> {
  const captured = captureThought(input.items, input.text, input.now, input.id)
  if (!captured.ok) return captured
  if (input.mode !== 'student') {
    const stamps = touchedStamp(input.mode, input.storage, input.id)
    if (!stamps) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    const written = writeGuestItems(input.storage, captured.items, stamps)
    if (!written.ok) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return captured
  }
  const saved = await input.create({ id: input.id, text: captured.item.text })
  if (!saved.ok) return { ok: false, message: saved.message || CAPTURE_KEPT, items: [...input.items] }
  return {
    ok: true,
    item: saved.item,
    items: captured.items.map((item) => (item.id === input.id ? saved.item : item)),
  }
}

export async function persistSort(input: {
  mode: Mode
  items: readonly BrainItem[]
  id: string
  bucket: Bucket
  now: string
  storage: GuestStorage
  update: (id: string, patch: PatchBody) => Promise<ItemResult>
}): Promise<
  | { ok: true; items: BrainItem[]; item: BrainItem; previous: BrainItem }
  | { ok: false; message: string; items: BrainItem[] }
> {
  const sorted = sortThought(input.items, input.id, input.bucket, input.now)
  if (!sorted.ok) return sorted
  if (input.mode !== 'student') {
    const stamps = touchedStamp(input.mode, input.storage, input.id)
    if (!stamps) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    const written = writeGuestItems(input.storage, sorted.items, stamps)
    if (!written.ok) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return sorted
  }
  const saved = await input.update(input.id, { bucket: input.bucket })
  if (!saved.ok) return { ok: false, message: saved.message || UPDATE_KEPT, items: [...input.items] }
  return {
    ok: true,
    item: saved.item,
    previous: sorted.previous,
    items: sorted.items.map((item) => (item.id === input.id ? saved.item : item)),
  }
}

export async function persistEdit(input: {
  mode: Mode
  items: readonly BrainItem[]
  id: string
  text: string
  now: string
  storage: GuestStorage
  update: (id: string, patch: PatchBody) => Promise<ItemResult>
}): Promise<CaptureSuccess | CaptureFailure> {
  const edited = editThought(input.items, input.id, input.text, input.now)
  if (!edited.ok) return edited
  if (input.mode !== 'student') {
    const stamps = touchedStamp(input.mode, input.storage, input.id)
    if (!stamps) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    const written = writeGuestItems(input.storage, edited.items, stamps)
    if (!written.ok) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return edited
  }
  const saved = await input.update(input.id, { text: edited.item.text })
  if (!saved.ok) return { ok: false, message: saved.message || UPDATE_KEPT, items: [...input.items] }
  return {
    ok: true,
    item: saved.item,
    items: edited.items.map((item) => (item.id === input.id ? saved.item : item)),
  }
}

export async function persistDone(input: {
  mode: Mode
  items: readonly BrainItem[]
  id: string
  done: boolean
  now: string
  storage: GuestStorage
  update: (id: string, patch: PatchBody) => Promise<ItemResult>
}): Promise<CaptureSuccess | CaptureFailure> {
  const next = setTaskDone(input.items, input.id, input.done, input.now)
  if (!next.ok) return next
  if (input.mode !== 'student') {
    const stamps = touchedStamp(input.mode, input.storage, input.id)
    if (!stamps) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    const written = writeGuestItems(input.storage, next.items, stamps)
    if (!written.ok) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return next
  }
  const saved = await input.update(input.id, { done: input.done })
  if (!saved.ok) return { ok: false, message: saved.message || UPDATE_KEPT, items: [...input.items] }
  return {
    ok: true,
    item: saved.item,
    items: next.items.map((item) => (item.id === input.id ? saved.item : item)),
  }
}

export async function persistDelete(input: {
  mode: Mode
  items: readonly BrainItem[]
  id: string
  storage: GuestStorage
  remove: (id: string) => Promise<{ ok: true } | { ok: false; message: string }>
}): Promise<ListResult> {
  const next = removeThought(input.items, input.id)
  if (next.length === input.items.length) {
    return { ok: false, message: 'That thought is no longer in the list.', items: [...input.items] }
  }
  if (input.mode !== 'student') {
    if (!stampForDeviceSave(input.storage, input.mode)) {
      return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    }
    const written = writeGuestItems(input.storage, next)
    if (!written.ok) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return { ok: true, items: next }
  }
  const removed = await input.remove(input.id)
  if (!removed.ok) return { ok: false, message: removed.message || UPDATE_KEPT, items: [...input.items] }
  return { ok: true, items: next }
}

export async function importGuestItems(
  items: readonly BrainItem[],
  create: (body: CreateBody) => Promise<ItemResult>,
  scope?: { userId: string | null; stamps?: ReadonlyMap<string, DeviceStamp> },
): Promise<{
  importedIds: string[]
  failed: BrainItem[]
  held: BrainItem[]
  skipped: BrainItem[]
  stamps: Map<string, DeviceStamp>
}> {
  const userId = scope?.userId ?? null
  const settled = await settleImports({
    copies: items.map((item) => ({ item, stamp: scope?.stamps?.get(item.id) ?? GUEST_STAMP })),
    userId,
    save: async (item) => {
      const body: CreateBody = {
        id: item.id,
        text: item.text,
        bucket: item.bucket,
        done: item.bucket === 'task' && item.done,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      }
      if (item.bucket === 'discarded' && item.discardedFrom) body.discardedFrom = item.discardedFrom
      const saved = await create(body)
      if (!saved.ok) return { ok: false }
      const same =
        saved.item.text === item.text && saved.item.bucket === item.bucket && saved.item.done === item.done
      if (saved.item.updatedAt === item.updatedAt && same) return { ok: true, kept: false }
      const droppedNewer = saved.item.updatedAt > item.updatedAt && !same
      return { ok: true, kept: saved.kept === true || droppedNewer }
    },
  })
  return {
    importedIds: settled.imported.map((item) => item.id),
    failed: settled.failed.map((copy) => copy.item),
    held: settled.held.map((copy) => copy.item),
    skipped: settled.skipped.map((copy) => copy.item),
    stamps: stampMap(settled.failed, settled.held, settled.skipped),
  }
}

export async function importStoredBrainItems(
  storage: GuestStorage,
  create: (body: CreateBody) => Promise<ItemResult>,
): Promise<{ note: string; problem: boolean; failed: number; held: number; imported: number }> {
  const before = allGuestItems(storage)
  const result = await importGuestItems(before, create, {
    userId: rememberedDeviceUser(storage),
    stamps: brainStamps(storage),
  })
  const merged = mergeAfterImport({
    before,
    latest: allGuestItems(storage),
    latestStamps: brainStamps(storage),
    importedKeys: new Set(result.importedIds),
    heldStamps: result.stamps,
    keyOf: (item) => item.id,
    same: (left, right) => left.updatedAt === right.updatedAt && left.text === right.text && left.bucket === right.bucket && left.done === right.done,
  })
  const written = writeGuestItems(storage, merged.items, merged.stamps)
  const waiting = !written.ok
    ? 'Brought some thoughts into your account, but this browser could not update the on-device copy.'
    : result.failed.length > 0
      ? 'Some thoughts could not be brought in. They are still saved only on this device.'
      : ''
  return {
    note: joinImportNotes(waiting, result.held.length > 0),
    problem: !written.ok || result.failed.length > 0,
    failed: result.failed.length,
    held: result.held.length,
    imported: result.importedIds.length,
  }
}

export function guestItems(storage: GuestStorage): BrainItem[] {
  const userId = rememberedDeviceUser(storage)
  return allGuestItems(storage).filter((item) => visibleTo(brainStamps(storage).get(item.id) ?? GUEST_STAMP, userId))
}

export function pendingBrainCount(storage: GuestStorage): number {
  const userId = rememberedDeviceUser(storage)
  const stamps = brainStamps(storage)
  return allGuestItems(storage).filter((item) => mayImport(stamps.get(item.id) ?? GUEST_STAMP, userId)).length
}

function touchedStamp(mode: Mode, storage: GuestStorage, id: string): Map<string, DeviceStamp> | null {
  const stamp = stampForDeviceSave(storage, mode)
  if (!stamp) return null
  const stamps = brainStamps(storage)
  stamps.set(id, stamp)
  return stamps
}

function allGuestItems(storage: GuestStorage): BrainItem[] {
  try {
    return readGuestItems(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

function stampMap(
  failed: ReadonlyArray<{ item: BrainItem; stamp: DeviceStamp }>,
  held: ReadonlyArray<{ item: BrainItem; stamp: DeviceStamp }>,
  skipped: ReadonlyArray<{ item: BrainItem; stamp: DeviceStamp }>,
): Map<string, DeviceStamp> {
  const stamps = new Map<string, DeviceStamp>()
  for (const copy of [...failed, ...held, ...skipped]) stamps.set(copy.item.id, copy.stamp)
  return stamps
}
