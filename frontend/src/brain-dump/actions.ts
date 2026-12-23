import { t } from '../i18n/translate'
import { accountOwner, belongsToAccount, mayExplicitlyImport, ownerForSave, visibleTo, type CopyOwner, type Viewer } from '../device'
import { readOwnedItems, writeAllOwnedItems, writeOwnedItems, type GuestStorage, type OwnedBrainItem, type ThoughtDelivery } from './guestStore'
import {
  GUEST_STORAGE_KEY,
  captureThought,
  editThought,
  removeThought,
  setTaskDone,
  parseThoughtText,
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

export function guestItems(storage: GuestStorage, viewer?: Viewer): BrainItem[] {
  try {
    const owned = readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
    if (viewer === undefined) return owned.map((entry) => entry.item)
    return owned.filter((entry) => visibleTo(entry.owner, viewer)).map((entry) => entry.item)
  } catch {
    return []
  }
}

export type ThoughtPost =
  | { ok: true; item: BrainItem }
  | { ok: false; status: number; code: string | null }

/**
 * Sends this account's new thoughts, and an edit only when the account still has the version it was based on.
 * If the account's copy has moved on, the edit is parked beside it and nothing is sent.
 * A bad request or a foreign id is parked. A network or server error waits.
 */
export async function syncAccountItems(input: {
  storage: GuestStorage
  userId: string
  server: readonly BrainItem[]
  now: number
  newId: () => string
  create: (item: BrainItem) => Promise<ThoughtPost>
  update: (item: BrainItem) => Promise<ThoughtPost>
}): Promise<{ savedIds: string[]; pending: BrainItem[] }> {
  const mine = readOwnedItems(input.storage.getItem(GUEST_STORAGE_KEY)).filter((copy) => belongsToAccount(copy.owner, input.userId))
  const savedIds: string[] = []
  const pending: BrainItem[] = []
  const settled = new Map<string, { drop: boolean; keep: OwnedBrainItem | null }>()
  for (let index = 0; index < mine.length; index += 1) {
    const copy = mine[index]
    if (!copy) continue
    const outcome = await settleThought(copy, input)
    if (outcome.pause) {
      settled.set(copyKey(copy), { drop: false, keep: copy })
      for (const rest of mine.slice(index + 1)) settled.set(copyKey(rest), { drop: false, keep: rest })
      break
    }
    settled.set(copyKey(copy), { drop: Boolean(outcome.savedId), keep: outcome.keep })
    if (outcome.savedId) savedIds.push(outcome.savedId)
    if (outcome.keep && showWhileWaiting(outcome.keep, input.server)) pending.push(outcome.keep.item)
  }
  const kept = readOwnedItems(input.storage.getItem(GUEST_STORAGE_KEY)).flatMap((copy) => {
    if (!belongsToAccount(copy.owner, input.userId)) return [copy]
    const outcome = settled.get(copyKey(copy))
    if (!outcome) return [copy]
    if (outcome.drop) return []
    return [outcome.keep ?? copy]
  })
  writeAllOwnedItems(input.storage, kept)
  return { savedIds, pending }
}

/** The list from before a sync is stale once a copy was saved. Read the account again. */
export async function itemsAfterSync(
  listed: readonly BrainItem[],
  savedIds: readonly string[],
  refetch: () => Promise<{ ok: true; items: BrainItem[] } | { ok: false }>,
): Promise<BrainItem[]> {
  if (savedIds.length === 0) return [...listed]
  const again = await refetch()
  return again.ok ? again.items : [...listed]
}

export function thoughtsNeedingChoice(copies: readonly OwnedBrainItem[]): number {
  return copies.filter((copy) => copy.delivery.status === 'parked').length
}

export function parkedCopies(storage: GuestStorage, viewer: Viewer): OwnedBrainItem[] {
  return guestCopies(storage).filter((copy) => visibleTo(copy.owner, viewer) && copy.delivery.status === 'parked')
}

/** What to show for a parked copy. A conflict keeps the account words beside the device words. */
export function parkedRows(copies: readonly OwnedBrainItem[]): ParkedRow[] {
  return copies
    .filter((copy) => copy.delivery.status === 'parked')
    .map((copy) => ({
      id: copy.item.id,
      deviceText: copy.item.text,
      accountText: copy.delivery.park?.reason === 'changed' ? copy.delivery.park.item.text : null,
      canRetry: copy.delivery.kind === 'create',
    }))
}

export type ParkedRow = {
  id: string
  deviceText: string
  accountText: string | null
  canRetry: boolean
}

function showWhileWaiting(copy: OwnedBrainItem, server: readonly BrainItem[]): boolean {
  if (copy.delivery.status === 'parked') return false
  if (copy.delivery.kind === 'edit') {
    const current = server.find((item) => item.id === copy.item.id)
    return !current || current.updatedAt === copy.delivery.baseUpdatedAt
  }
  return !server.some((item) => item.id === copy.item.id)
}

export function mergePendingItems(server: readonly BrainItem[], pending: readonly BrainItem[]): BrainItem[] {
  const pendingIds = new Set(pending.map((item) => item.id))
  return [...server.filter((item) => !pendingIds.has(item.id)), ...pending]
}

export function guestCopies(storage: GuestStorage): OwnedBrainItem[] {
  try {
    return readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

const RETRY_BASE_MS = 1000

function rememberAccountItem(
  storage: GuestStorage,
  userId: string | null,
  item: BrainItem,
  kind: 'create' | 'edit',
  baseUpdatedAt: string | null,
): boolean {
  const owner = accountOwner(userId)
  if (!owner) return false
  let raw: string | null = null
  try {
    raw = storage.getItem(GUEST_STORAGE_KEY)
  } catch {
    return false
  }
  const existing = readOwnedItems(raw)
  const mine = existing.filter((copy) => copy.item.id === item.id && belongsToAccount(copy.owner, userId))
  const prior = mine.find((copy) => copy.delivery.status !== 'parked')
  const base = baseUpdatedAt ?? serverVersionSeen(mine)
  const delivery: ThoughtDelivery = prior?.delivery.kind === 'create'
    ? { ...prior.delivery, status: 'pending', park: null, nextAttemptAt: null }
    : {
        kind,
        baseUpdatedAt: kind === 'edit' ? base : null,
        status: 'pending',
        park: null,
        attempts: 0,
        nextAttemptAt: null,
        conflictRetried: false,
      }
  const others = existing.filter((copy) => {
    if (!(copy.item.id === item.id && belongsToAccount(copy.owner, userId))) return true
    return copy.delivery.status === 'parked'
  })
  return writeAllOwnedItems(storage, [...others, { item, owner, delivery }]).ok
}

function serverVersionSeen(copies: readonly OwnedBrainItem[]): string | null {
  for (const copy of copies) {
    const park = copy.delivery.park
    if (park?.reason === 'changed') return park.item.updatedAt
  }
  return null
}

type SentField = 'text' | 'bucket' | 'done'

/**
 * A one-field save reached the account. Drop this account's device copy only when
 * nothing else is still unsent. Otherwise keep those fields as a pending edit based
 * on the version the account just saved, and keep showing them.
 * A copy another tab wrote while this request was in flight is left in place.
 */
function settlePartialSave(
  storage: GuestStorage,
  userId: string | null,
  saved: BrainItem,
  sent: SentField,
  seen: OwnedBrainItem | null,
  priorField: string | boolean,
): { ok: true; item: BrainItem } | { ok: false; item: BrainItem } {
  if (!accountOwner(userId)) return { ok: true, item: saved }
  const current = accountCopy(storage, userId, saved.id)
  if (!current) return { ok: true, item: saved }
  // A parked copy is waiting for a choice. This edit keeps the account's version and must not fold the parked words back in.
  if (current.delivery.status === 'parked' || seen?.delivery.status === 'parked') return { ok: true, item: saved }
  const fieldMoved = seen ? current.item[sent] !== seen.item[sent] : current.item[sent] !== priorField
  const kept = mergeUnsent(current.item, saved, fieldMoved ? null : sent)
  if (sameContent(current.item, saved) || (!fieldMoved && sameContent(kept, saved))) {
    if (!forgetAccountItem(storage, userId, saved.id, false)) return { ok: false, item: saved }
    return { ok: true, item: saved }
  }
  const owner = accountOwner(userId)
  if (!owner) return { ok: false, item: saved }
  const others = readStored(storage).filter((copy) => {
    if (!(copy.item.id === saved.id && belongsToAccount(copy.owner, userId))) return true
    return copy.delivery.status === 'parked'
  })
  const delivery: ThoughtDelivery = {
    kind: 'edit',
    baseUpdatedAt: saved.updatedAt,
    status: 'pending',
    park: null,
    attempts: 0,
    nextAttemptAt: null,
    conflictRetried: false,
  }
  if (!writeAllOwnedItems(storage, [...others, { item: kept, owner, delivery }]).ok) return { ok: false, item: saved }
  return { ok: true, item: kept }
}

function mergeUnsent(copy: BrainItem, saved: BrainItem, sent: SentField | null): BrainItem {
  const next: BrainItem = { ...saved, text: copy.text, bucket: copy.bucket, done: copy.done }
  if (sent === 'text') next.text = saved.text
  if (sent === 'done') next.done = saved.done
  if (sent === 'bucket') {
    next.bucket = saved.bucket
    next.discardedFrom = saved.discardedFrom
    next.noteDocumentId = saved.noteDocumentId
    if (saved.bucket !== 'task') next.done = saved.done
  } else {
    next.discardedFrom = copy.discardedFrom
    next.noteDocumentId = copy.noteDocumentId
  }
  return next
}

function sameContent(left: BrainItem, right: BrainItem): boolean {
  return left.text === right.text && left.bucket === right.bucket && left.done === right.done
}

function accountCopy(storage: GuestStorage, userId: string | null, id: string): OwnedBrainItem | null {
  if (!accountOwner(userId)) return null
  const matches = readStored(storage).filter((copy) => copy.item.id === id && belongsToAccount(copy.owner, userId))
  return matches.find((copy) => copy.delivery.status !== 'parked') ?? matches[0] ?? null
}

function copyKey(copy: OwnedBrainItem): string {
  const park = copy.delivery.park
  const parkKey = park?.reason === 'changed' ? `changed:${park.item.updatedAt}` : (park?.reason ?? '')
  return [copy.item.id, copy.delivery.status, copy.delivery.kind, copy.delivery.baseUpdatedAt ?? '', copy.item.text, parkKey].join('|')
}

export function discardParkedCopy(storage: GuestStorage, userId: string | null, id: string): boolean {
  if (!accountOwner(userId)) return false
  const existing = readStored(storage)
  const next = existing.filter(
    (copy) => !(copy.item.id === id && belongsToAccount(copy.owner, userId) && copy.delivery.status === 'parked'),
  )
  if (next.length === existing.length) return true
  return writeAllOwnedItems(storage, next).ok
}

export function reviseParkedCreate(
  storage: GuestStorage,
  userId: string | null,
  id: string,
  text: string,
): { ok: true } | { ok: false; message: string } {
  const parsed = parseThoughtText(text)
  if (!parsed.ok) return { ok: false, message: parsed.message }
  if (!accountOwner(userId)) return { ok: false, message: t('brainDump.updateKept') }
  const existing = readStored(storage)
  let found = false
  const next = existing.map((copy) => {
    if (!(copy.item.id === id && belongsToAccount(copy.owner, userId) && copy.delivery.status === 'parked' && copy.delivery.kind === 'create')) {
      return copy
    }
    found = true
    return { ...copy, item: { ...copy.item, text: parsed.text } }
  })
  if (!found) return { ok: false, message: t('brainDump.updateKept') }
  if (!writeAllOwnedItems(storage, next).ok) return { ok: false, message: t('brainDump.storeFailed') }
  return { ok: true }
}

export async function retryParkedCreate(
  storage: GuestStorage,
  userId: string | null,
  id: string,
  create: (item: BrainItem) => Promise<ThoughtPost>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!accountOwner(userId)) return { ok: false, message: t('brainDump.updateKept') }
  const existing = readStored(storage)
  const copy = existing.find(
    (entry) => entry.item.id === id && belongsToAccount(entry.owner, userId) && entry.delivery.status === 'parked' && entry.delivery.kind === 'create',
  )
  if (!copy) return { ok: false, message: t('brainDump.updateKept') }
  const result = await create(copy.item)
  if (!result.ok) return { ok: false, message: t('brainDump.updateKept') }
  const same = result.item.text === copy.item.text && result.item.bucket === copy.item.bucket && result.item.done === copy.item.done
  const next = same
    ? existing.filter((entry) => entry !== copy)
    : existing.map((entry) =>
        entry === copy
          ? {
              ...entry,
              delivery: {
                ...entry.delivery,
                status: 'parked' as const,
                park: { reason: 'changed' as const, item: result.item },
                nextAttemptAt: null,
              },
            }
          : entry,
      )
  if (!writeAllOwnedItems(storage, next).ok) return { ok: false, message: t('brainDump.storeFailed') }
  return { ok: true }
}

function readStored(storage: GuestStorage): OwnedBrainItem[] {
  try {
    return readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

/** A later save reached the account, so this account's older copy of that thought is no longer waiting. */
function forgetAccountItem(storage: GuestStorage, userId: string | null, id: string, includeParked: boolean): boolean {
  if (!accountOwner(userId)) return false
  let raw: string | null = null
  try {
    raw = storage.getItem(GUEST_STORAGE_KEY)
  } catch {
    return false
  }
  const existing = readOwnedItems(raw)
  const others = existing.filter((copy) => {
    if (!(copy.item.id === id && belongsToAccount(copy.owner, userId))) return true
    if (!includeParked && copy.delivery.status === 'parked') return true
    return false
  })
  if (others.length === existing.length) return true
  return writeAllOwnedItems(storage, others).ok
}

async function settleThought(
  copy: OwnedBrainItem,
  input: {
    server: readonly BrainItem[]
    now: number
    newId: () => string
    create: (item: BrainItem) => Promise<ThoughtPost>
    update: (item: BrainItem) => Promise<ThoughtPost>
  },
): Promise<{ savedId: string | null; keep: OwnedBrainItem | null; pause?: boolean }> {
  if (copy.delivery.status === 'parked') return { savedId: null, keep: copy }
  if (!isDue(copy.delivery, input.now)) return { savedId: null, keep: copy }
  if (copy.delivery.kind === 'edit') {
    const current = input.server.find((item) => item.id === copy.item.id)
    if (!current || current.updatedAt !== copy.delivery.baseUpdatedAt) {
      return { savedId: null, keep: parkEditIfMoved(copy, input.server) }
    }
    const updated = await input.update(copy.item)
    if (updated.ok) return { savedId: copy.item.id, keep: null }
    if (updated.status === 401) return { savedId: null, keep: copy, pause: true }
    return { savedId: null, keep: parkPost(copy, updated, input.now) }
  }
  const first = await input.create(copy.item)
  if (first.ok) return created(copy, first.item)
  if (first.status === 401) return { savedId: null, keep: copy, pause: true }
  if (first.status === 409 && first.code === 'conflict' && !copy.delivery.conflictRetried) {
    const reissued: OwnedBrainItem = {
      ...copy,
      item: { ...copy.item, id: input.newId() },
      delivery: { ...copy.delivery, conflictRetried: true },
    }
    const second = await input.create(reissued.item)
    if (second.ok) return created(reissued, second.item)
    if (second.status === 401) return { savedId: null, keep: reissued, pause: true }
    return { savedId: null, keep: parkPost(reissued, second, input.now) }
  }
  return { savedId: null, keep: parkPost(copy, first, input.now) }
}

function created(copy: OwnedBrainItem, saved: BrainItem): { savedId: string | null; keep: OwnedBrainItem | null } {
  if (saved.text !== copy.item.text || saved.bucket !== copy.item.bucket || saved.done !== copy.item.done) {
    return {
      savedId: null,
      keep: {
        ...copy,
        delivery: { ...copy.delivery, status: 'parked', park: { reason: 'changed', item: saved }, nextAttemptAt: null },
      },
    }
  }
  return { savedId: copy.item.id, keep: null }
}

function parkEditIfMoved(copy: OwnedBrainItem, server: readonly BrainItem[]): OwnedBrainItem {
  const current = server.find((item) => item.id === copy.item.id)
  if (!current || current.updatedAt !== copy.delivery.baseUpdatedAt) {
    return {
      ...copy,
      delivery: {
        ...copy.delivery,
        status: 'parked',
        park: current ? { reason: 'changed', item: current } : { reason: 'invalid' },
        nextAttemptAt: null,
      },
    }
  }
  return copy
}

function parkPost(copy: OwnedBrainItem, result: Exclude<ThoughtPost, { ok: true }>, now: number): OwnedBrainItem {
  if (result.status === 409 && result.code === 'conflict') {
    return { ...copy, delivery: { ...copy.delivery, status: 'parked', park: { reason: 'conflict' }, nextAttemptAt: null } }
  }
  if (result.status === 400 || result.status === 404 || result.status === 409) {
    return { ...copy, delivery: { ...copy.delivery, status: 'parked', park: { reason: 'invalid' }, nextAttemptAt: null } }
  }
  const attempts = copy.delivery.attempts + 1
  return {
    ...copy,
    delivery: {
      ...copy.delivery,
      status: 'pending',
      park: null,
      attempts,
      nextAttemptAt: new Date(now + retryDelayMs(attempts)).toISOString(),
    },
  }
}

function isDue(delivery: ThoughtDelivery, now: number): boolean {
  if (!delivery.nextAttemptAt) return true
  const at = Date.parse(delivery.nextAttemptAt)
  return !Number.isFinite(at) || at <= now
}

function retryDelayMs(attemptsAfterFailure: number): number {
  const step = Math.min(Math.max(attemptsAfterFailure, 1), 5)
  return RETRY_BASE_MS * 2 ** (step - 1)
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
