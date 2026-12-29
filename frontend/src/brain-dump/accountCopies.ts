import { accountOwner, belongsToAccount, ownerForSave, type CopyOwner } from '../device'
import {
  readOwnedItems,
  writeAllOwnedItems,
  writeOwnedItems,
  type GuestStorage,
  type OwnedBrainItem,
  type ThoughtDelivery,
} from './guestStore'
import { GUEST_STORAGE_KEY, type BrainItem, type Mode } from './model'

export function readStored(storage: GuestStorage): OwnedBrainItem[] {
  try {
    return readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

export function storeOwnedItems(
  storage: GuestStorage,
  mode: Mode,
  userId: string | null,
  items: readonly BrainItem[],
): boolean {
  const owner = ownerForSave(mode, userId)
  if (!owner) return false
  return writeOwnedItems(storage, owner, items).ok
}

export function rememberAccountItem(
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
export function settlePartialSave(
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

export function accountCopy(storage: GuestStorage, userId: string | null, id: string): OwnedBrainItem | null {
  if (!accountOwner(userId)) return null
  const matches = readStored(storage).filter((copy) => copy.item.id === id && belongsToAccount(copy.owner, userId))
  return matches.find((copy) => copy.delivery.status !== 'parked') ?? matches[0] ?? null
}

export function copyKey(copy: OwnedBrainItem): string {
  const park = copy.delivery.park
  const parkKey = park?.reason === 'changed' ? `changed:${park.item.updatedAt}` : (park?.reason ?? '')
  return [copy.item.id, copy.delivery.status, copy.delivery.kind, copy.delivery.baseUpdatedAt ?? '', copy.item.text, parkKey].join('|')
}

/** A later save reached the account, so this account's older copy of that thought is no longer waiting. */
export function forgetAccountItem(storage: GuestStorage, userId: string | null, id: string, includeParked: boolean): boolean {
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

export type { CopyOwner }
