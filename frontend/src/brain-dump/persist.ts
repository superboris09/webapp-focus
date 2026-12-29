import { t } from '../i18n/translate'
import { mayExplicitlyImport, type CopyOwner } from '../device'
import {
  accountCopy,
  forgetAccountItem,
  rememberAccountItem,
  settlePartialSave,
  storeOwnedItems,
} from './accountCopies'
import type { GuestStorage } from './guestStore'
import {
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

type CaptureSuccess = { ok: true; items: BrainItem[]; item: BrainItem; where: 'account' | 'device' }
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
    if (!written) return { ok: false, message: t('brainDump.storeFailed'), items: [...input.items] }
    return { ...captured, where: 'device' }
  }
  const saved = await input.create({ id: input.id, text: captured.item.text })
  if (!saved.ok) {
    if (!rememberAccountItem(input.storage, input.userId ?? null, captured.item, 'create', null)) {
      return { ok: false, message: saved.message || t('brainDump.captureKept'), items: [...input.items] }
    }
    return { ...captured, where: 'device' }
  }
  forgetAccountItem(input.storage, input.userId ?? null, input.id, true)
  return {
    ok: true,
    where: 'account',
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
    if (!written) return { ok: false, message: t('brainDump.storeFailed'), items: [...input.items] }
    return sorted
  }
  const seen = accountCopy(input.storage, input.userId ?? null, input.id)
  const saved = await input.update(input.id, { bucket: input.bucket })
  if (!saved.ok) {
    const prior = input.items.find((entry) => entry.id === input.id)
    if (!rememberAccountItem(input.storage, input.userId ?? null, sorted.item, 'edit', prior?.updatedAt ?? null)) {
      return { ok: false, message: input.userId ? t('brainDump.updateKept') : saved.message || t('brainDump.updateKept'), items: [...input.items] }
    }
    return sorted
  }
  const shown = settlePartialSave(input.storage, input.userId ?? null, saved.item, 'bucket', seen, sorted.previous.bucket)
  if (!shown.ok) {
    return { ok: false, message: t('brainDump.storeFailed'), items: input.items.map((item) => (item.id === input.id ? shown.item : item)) }
  }
  return {
    ok: true,
    item: shown.item,
    previous: sorted.previous,
    items: sorted.items.map((item) => (item.id === input.id ? shown.item : item)),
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
    if (!written) return { ok: false, message: t('brainDump.storeFailed'), items: [...input.items] }
    return { ...edited, where: 'device' }
  }
  const seen = accountCopy(input.storage, input.userId ?? null, input.id)
  const saved = await input.update(input.id, { text: edited.item.text })
  if (!saved.ok) {
    const prior = input.items.find((entry) => entry.id === input.id)
    if (!rememberAccountItem(input.storage, input.userId ?? null, edited.item, 'edit', prior?.updatedAt ?? null)) {
      return { ok: false, message: input.userId ? t('brainDump.updateKept') : saved.message || t('brainDump.updateKept'), items: [...input.items] }
    }
    return { ...edited, where: 'device' }
  }
  const shown = settlePartialSave(
    input.storage,
    input.userId ?? null,
    saved.item,
    'text',
    seen,
    input.items.find((entry) => entry.id === input.id)?.text ?? edited.item.text,
  )
  if (!shown.ok) {
    return { ok: false, message: t('brainDump.storeFailed'), items: edited.items.map((item) => (item.id === input.id ? shown.item : item)) }
  }
  return {
    ok: true,
    where: 'account',
    item: shown.item,
    items: edited.items.map((item) => (item.id === input.id ? shown.item : item)),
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
    if (!written) return { ok: false, message: t('brainDump.storeFailed'), items: [...input.items] }
    return { ...next, where: 'device' }
  }
  const seen = accountCopy(input.storage, input.userId ?? null, input.id)
  const saved = await input.update(input.id, { done: input.done })
  if (!saved.ok) {
    const prior = input.items.find((entry) => entry.id === input.id)
    if (!rememberAccountItem(input.storage, input.userId ?? null, next.item, 'edit', prior?.updatedAt ?? null)) {
      return { ok: false, message: input.userId ? t('brainDump.updateKept') : saved.message || t('brainDump.updateKept'), items: [...input.items] }
    }
    return { ...next, where: 'device' }
  }
  const shown = settlePartialSave(
    input.storage,
    input.userId ?? null,
    saved.item,
    'done',
    seen,
    input.items.find((entry) => entry.id === input.id)?.done ?? input.done,
  )
  if (!shown.ok) {
    return { ok: false, message: t('brainDump.storeFailed'), items: next.items.map((item) => (item.id === input.id ? shown.item : item)) }
  }
  return {
    ok: true,
    where: 'account',
    item: shown.item,
    items: next.items.map((item) => (item.id === input.id ? shown.item : item)),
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
    return { ok: false, message: t('brainDump.gone'), items: [...input.items] }
  }
  if (input.mode !== 'student') {
    const written = storeOwnedItems(input.storage, input.mode, input.userId ?? null, next)
    if (!written) return { ok: false, message: t('brainDump.storeFailed'), items: [...input.items] }
    return { ok: true, items: next }
  }
  const removed = await input.remove(input.id)
  if (!removed.ok) return { ok: false, message: removed.message || t('brainDump.updateKept'), items: [...input.items] }
  forgetAccountItem(input.storage, input.userId ?? null, input.id, true)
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
