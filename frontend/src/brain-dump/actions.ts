import { accountOwner, belongsToAccount, mayExplicitlyImport, ownerForSave, visibleTo, type CopyOwner, type Viewer } from '../device/owner'
import { readOwnedItems, writeAllOwnedItems, writeOwnedItems, type GuestStorage } from './guestStore'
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
  discardedFrom?: LiveBucket | null
}

export type PatchBody = {
  text?: string
  bucket?: Bucket
  done?: boolean
}

export type ItemResult = { ok: true; item: BrainItem } | { ok: false; message: string }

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
  userId?: string | null
  create: (body: CreateBody) => Promise<ItemResult>
}): Promise<CaptureSuccess | CaptureFailure> {
  const captured = captureThought(input.items, input.text, input.now, input.id)
  if (!captured.ok) return captured
  if (input.mode !== 'student') {
    const written = storeOwnedItems(input.storage, input.mode, input.userId ?? null, captured.items)
    if (!written) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return captured
  }
  const saved = await input.create({ id: input.id, text: captured.item.text })
  if (!saved.ok) {
    if (!rememberAccountItem(input.storage, input.userId ?? null, captured.item)) {
      return { ok: false, message: saved.message || CAPTURE_KEPT, items: [...input.items] }
    }
    return captured
  }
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
  userId?: string | null
  update: (id: string, patch: PatchBody) => Promise<ItemResult>
}): Promise<
  | { ok: true; items: BrainItem[]; item: BrainItem; previous: BrainItem }
  | { ok: false; message: string; items: BrainItem[] }
> {
  const sorted = sortThought(input.items, input.id, input.bucket, input.now)
  if (!sorted.ok) return sorted
  if (input.mode !== 'student') {
    const written = storeOwnedItems(input.storage, input.mode, input.userId ?? null, sorted.items)
    if (!written) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return sorted
  }
  const saved = await input.update(input.id, { bucket: input.bucket })
  if (!saved.ok) {
    if (!rememberAccountItem(input.storage, input.userId ?? null, sorted.item)) {
      return { ok: false, message: saved.message || UPDATE_KEPT, items: [...input.items] }
    }
    return sorted
  }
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
  userId?: string | null
  update: (id: string, patch: PatchBody) => Promise<ItemResult>
}): Promise<CaptureSuccess | CaptureFailure> {
  const edited = editThought(input.items, input.id, input.text, input.now)
  if (!edited.ok) return edited
  if (input.mode !== 'student') {
    const written = storeOwnedItems(input.storage, input.mode, input.userId ?? null, edited.items)
    if (!written) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return edited
  }
  const saved = await input.update(input.id, { text: edited.item.text })
  if (!saved.ok) {
    if (!rememberAccountItem(input.storage, input.userId ?? null, edited.item)) {
      return { ok: false, message: saved.message || UPDATE_KEPT, items: [...input.items] }
    }
    return edited
  }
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
  userId?: string | null
  update: (id: string, patch: PatchBody) => Promise<ItemResult>
}): Promise<CaptureSuccess | CaptureFailure> {
  const next = setTaskDone(input.items, input.id, input.done, input.now)
  if (!next.ok) return next
  if (input.mode !== 'student') {
    const written = storeOwnedItems(input.storage, input.mode, input.userId ?? null, next.items)
    if (!written) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return next
  }
  const saved = await input.update(input.id, { done: input.done })
  if (!saved.ok) {
    if (!rememberAccountItem(input.storage, input.userId ?? null, next.item)) {
      return { ok: false, message: saved.message || UPDATE_KEPT, items: [...input.items] }
    }
    return next
  }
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
  userId?: string | null
  remove: (id: string) => Promise<{ ok: true } | { ok: false; message: string }>
}): Promise<ListResult> {
  const next = removeThought(input.items, input.id)
  if (next.length === input.items.length) {
    return { ok: false, message: 'That thought is no longer in the list.', items: [...input.items] }
  }
  if (input.mode !== 'student') {
    const written = storeOwnedItems(input.storage, input.mode, input.userId ?? null, next)
    if (!written) return { ok: false, message: DEVICE_SAVE_FAILED, items: [...input.items] }
    return { ok: true, items: next }
  }
  const removed = await input.remove(input.id)
  if (!removed.ok) return { ok: false, message: removed.message || UPDATE_KEPT, items: [...input.items] }
  return { ok: true, items: next }
}

export async function importGuestItems(
  copies: readonly OwnedImport[],
  create: (body: CreateBody) => Promise<ItemResult>,
): Promise<{ importedIds: string[]; failed: BrainItem[]; skipped: OwnedImport[] }> {
  const importedIds: string[] = []
  const failed: BrainItem[] = []
  const skipped: OwnedImport[] = []
  for (const copy of copies) {
    if (!mayExplicitlyImport(copy.owner)) {
      skipped.push(copy)
      continue
    }
    const item = copy.item
    const body: CreateBody = {
      id: item.id,
      text: item.text,
      bucket: item.bucket,
      done: item.bucket === 'task' && item.done,
      createdAt: item.createdAt,
    }
    if (item.bucket === 'discarded' && item.discardedFrom) body.discardedFrom = item.discardedFrom
    const saved = await create(body)
    if (saved.ok) importedIds.push(item.id)
    else failed.push(item)
  }
  return { importedIds, failed, skipped }
}

export type OwnedImport = { item: BrainItem; owner: CopyOwner | null }

export function guestItems(storage: GuestStorage, viewer?: Viewer): BrainItem[] {
  try {
    const owned = readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
    if (viewer === undefined) return owned.map((entry) => entry.item)
    return owned.filter((entry) => visibleTo(entry.owner, viewer)).map((entry) => entry.item)
  } catch {
    return []
  }
}

/**
 * Sends only this account's on-device thoughts. A saved one is removed.
 * Guest copies and another account's copies stay where they are.
 */
export async function syncAccountItems(
  storage: GuestStorage,
  userId: string,
  save: (item: BrainItem) => Promise<ItemResult>,
): Promise<{ savedIds: string[]; pending: BrainItem[] }> {
  const copies = guestCopies(storage).filter((copy) => belongsToAccount(copy.owner, userId))
  const savedIds: string[] = []
  const pending: BrainItem[] = []
  for (const copy of copies) {
    const saved = await save(copy.item)
    if (saved.ok) savedIds.push(copy.item.id)
    else pending.push(copy.item)
  }
  const saved = new Set(savedIds)
  const kept = guestCopies(storage).filter((copy) => !(belongsToAccount(copy.owner, userId) && saved.has(copy.item.id)))
  writeAllOwnedItems(storage, kept)
  return { savedIds, pending }
}

export function mergePendingItems(server: readonly BrainItem[], pending: readonly BrainItem[]): BrainItem[] {
  const pendingIds = new Set(pending.map((item) => item.id))
  return [...server.filter((item) => !pendingIds.has(item.id)), ...pending]
}

export function guestCopies(storage: GuestStorage): OwnedImport[] {
  try {
    return readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

function rememberAccountItem(storage: GuestStorage, userId: string | null, item: BrainItem): boolean {
  const owner = accountOwner(userId)
  if (!owner) return false
  const current = guestCopies(storage)
    .filter((copy) => belongsToAccount(copy.owner, userId))
    .map((copy) => copy.item)
  return writeOwnedItems(storage, owner, [...current.filter((entry) => entry.id !== item.id), item]).ok
}

function storeOwnedItems(
  storage: GuestStorage,
  mode: Mode,
  userId: string | null,
  items: readonly BrainItem[],
): boolean {
  const owner = ownerForSave(mode, userId)
  if (!owner) return false
  return writeOwnedItems(storage, owner, items).ok
}
