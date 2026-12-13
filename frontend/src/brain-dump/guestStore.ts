import { ownerField, ownerFromField, ownerOnRecord, sameOwner, type CopyOwner } from '../device/owner'
import {
  DRAFT_STORAGE_KEY,
  GUEST_STORAGE_KEY,
  isBucket,
  isLiveBucket,
  type BrainItem,
} from './model'

export type ThoughtPark =
  | { reason: 'changed'; item: BrainItem }
  | { reason: 'invalid' }
  | { reason: 'conflict' }

/** How an account copy saved on this device should be sent later. Edits remember the server time they were based on. */
export type ThoughtDelivery = {
  kind: 'create' | 'edit'
  baseUpdatedAt: string | null
  status: 'pending' | 'parked'
  park: ThoughtPark | null
  attempts: number
  nextAttemptAt: string | null
  conflictRetried: boolean
}

export type OwnedBrainItem = {
  item: BrainItem
  owner: CopyOwner | null
  delivery: ThoughtDelivery
}

export type GuestStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function readGuestItems(raw: string | null): BrainItem[] {
  return readOwnedItems(raw).map((entry) => entry.item)
}

export function readOwnedItems(raw: string | null): OwnedBrainItem[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items: OwnedBrainItem[] = []
  for (const entry of parsed) {
    const owned = parseOwnedItem(entry)
    if (owned) items.push(owned)
  }
  return items
}

/** Replaces this owner's thoughts and leaves every other owner's copies in place. */
export function writeAllOwnedItems(
  storage: GuestStorage,
  entries: readonly OwnedBrainItem[],
): { ok: true } | { ok: false } {
  try {
    if (entries.length === 0) storage.removeItem(GUEST_STORAGE_KEY)
    else storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(entries.map(storedItem)))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function writeOwnedItems(
  storage: GuestStorage,
  owner: CopyOwner,
  items: readonly BrainItem[],
): { ok: true } | { ok: false } {
  try {
    const raw = storage.getItem(GUEST_STORAGE_KEY)
    const existing = readOwnedItems(raw)
    const legacyIds = new Set(existing.filter((entry) => entry.owner?.kind === 'legacy').map((entry) => entry.item.id))
    const kept = existing.filter((entry) => !sameOwner(entry.owner, owner))
    const updatedLegacy = kept.map((entry) => {
      if (entry.owner?.kind !== 'legacy' || owner.kind !== 'guest') return entry
      const replacement = items.find((item) => item.id === entry.item.id)
      return replacement ? { ...entry, item: replacement } : entry
    })
    const ownedHere = new Map(
      existing.filter((entry) => sameOwner(entry.owner, owner)).map((entry) => [entry.item.id, entry]),
    )
    const next = [
      ...updatedLegacy.map(storedItem),
      ...items
        .filter((item) => !legacyIds.has(item.id))
        .map((item) => storedItem({ item, owner, delivery: carryDelivery(ownedHere.get(item.id), item) })),
    ]
    storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function writeGuestItems(
  storage: GuestStorage,
  items: readonly BrainItem[],
): { ok: true } | { ok: false } {
  try {
    storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(items))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function readDraft(storage: GuestStorage, viewer?: CopyOwner | null): string {
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return ''
    if (viewer === undefined) return plainDraft(raw)
    const owned = ownedDraft(raw)
    if (!owned || !sameOwner(owned.owner, viewer)) return ''
    return owned.text
  } catch {
    return ''
  }
}

export function writeDraft(storage: GuestStorage, value: string, owner?: CopyOwner | null): void {
  try {
    if (value.length === 0) {
      if (owner) {
        const current = ownedDraft(storage.getItem(DRAFT_STORAGE_KEY))
        if (current && !sameOwner(current.owner, owner)) return
      }
      storage.removeItem(DRAFT_STORAGE_KEY)
      return
    }
    if (!owner) {
      storage.setItem(DRAFT_STORAGE_KEY, value)
      return
    }
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ deviceOwner: ownerField(owner), text: value }))
  } catch {
    // The field on screen still holds the words.
  }
}

export function memoryStorage(initial: Record<string, string> = {}): GuestStorage & { dump: Record<string, string> } {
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

function parseOwnedItem(value: unknown): OwnedBrainItem | null {
  const item = parseStoredItem(value)
  if (!item || !value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const owner = ownerOnRecord(record)
  return { item, owner, delivery: deliveryFrom(record) }
}

function storedItem(entry: OwnedBrainItem): BrainItem & {
  deviceOwner: string | null
  syncKind: ThoughtDelivery['kind']
  baseUpdatedAt: string | null
  delivery: ThoughtDelivery['status']
  park: ThoughtPark | null
  attempts: number
  nextAttemptAt: string | null
  conflictRetried: boolean
} {
  return {
    ...entry.item,
    deviceOwner: entry.owner ? ownerField(entry.owner) : null,
    syncKind: entry.delivery.kind,
    baseUpdatedAt: entry.delivery.baseUpdatedAt,
    delivery: entry.delivery.status,
    park: entry.delivery.park,
    attempts: entry.delivery.attempts,
    nextAttemptAt: entry.delivery.nextAttemptAt,
    conflictRetried: entry.delivery.conflictRetried,
  }
}

/** Keeps a parked copy and an edit's account version. A brand-new row is a create. */
function carryDelivery(prior: OwnedBrainItem | undefined, item: BrainItem): ThoughtDelivery {
  if (!prior) return freshDelivery('create', null)
  if (prior.delivery.status === 'parked') return prior.delivery
  if (prior.delivery.kind === 'edit' || prior.delivery.baseUpdatedAt) {
    const changed = prior.item.text !== item.text || prior.item.bucket !== item.bucket || prior.item.done !== item.done
    if (changed || prior.delivery.kind === 'edit') {
      return { ...prior.delivery, kind: 'edit', baseUpdatedAt: prior.delivery.baseUpdatedAt }
    }
  }
  return prior.delivery
}

function freshDelivery(kind: 'create' | 'edit', baseUpdatedAt: string | null): ThoughtDelivery {
  return {
    kind,
    baseUpdatedAt,
    status: 'pending',
    park: null,
    attempts: 0,
    nextAttemptAt: null,
    conflictRetried: false,
  }
}

function deliveryFrom(record: Record<string, unknown>): ThoughtDelivery {
  const park = parsePark(record.park)
  const status = record.delivery === 'parked' || park ? 'parked' : 'pending'
  const attempts = typeof record.attempts === 'number' && record.attempts > 0 ? Math.floor(record.attempts) : 0
  return {
    kind: record.syncKind === 'edit' ? 'edit' : 'create',
    baseUpdatedAt: typeof record.baseUpdatedAt === 'string' && record.baseUpdatedAt.length > 0 ? record.baseUpdatedAt : null,
    status,
    park: park ?? (status === 'parked' ? { reason: 'invalid' } : null),
    attempts,
    nextAttemptAt: typeof record.nextAttemptAt === 'string' && record.nextAttemptAt.length > 0 ? record.nextAttemptAt : null,
    conflictRetried: record.conflictRetried === true,
  }
}

function parsePark(value: unknown): ThoughtPark | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record.reason === 'changed') {
    const item = parseStoredItem(record.item)
    if (!item) return null
    return { reason: 'changed', item }
  }
  if (record.reason === 'conflict') return { reason: 'conflict' }
  if (record.reason === 'invalid') return { reason: 'invalid' }
  return null
}

function plainDraft(raw: string): string {
  const owned = ownedDraft(raw)
  if (owned) return ''
  return raw
}

function ownedDraft(raw: string | null): { owner: CopyOwner | null; text: string } | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    if (typeof record.text !== 'string' || !Object.prototype.hasOwnProperty.call(record, 'deviceOwner')) return null
    return { owner: ownerFromField(record.deviceOwner), text: record.text }
  } catch {
    return null
  }
}

function parseStoredItem(value: unknown): BrainItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return null
  if (typeof record.text !== 'string' || record.text.trim().length === 0) return null
  if (!isBucket(record.bucket)) return null
  if (typeof record.createdAt !== 'string' || typeof record.updatedAt !== 'string') return null
  const discardedFrom = record.discardedFrom
  if (discardedFrom !== null && discardedFrom !== undefined && !isLiveBucket(discardedFrom)) return null
  const noteDocumentId = record.noteDocumentId
  if (noteDocumentId !== null && noteDocumentId !== undefined && typeof noteDocumentId !== 'string') return null
  return {
    id: record.id,
    text: record.text.trim(),
    bucket: record.bucket,
    done: record.done === true && record.bucket === 'task',
    noteDocumentId: typeof noteDocumentId === 'string' ? noteDocumentId : null,
    discardedFrom: isLiveBucket(discardedFrom) ? discardedFrom : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}
