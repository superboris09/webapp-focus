import {
  DRAFT_STORAGE_KEY,
  GUEST_STORAGE_KEY,
  isBucket,
  isLiveBucket,
  type BrainItem,
} from './model'

export type GuestStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function readGuestItems(raw: string | null): BrainItem[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items: BrainItem[] = []
  for (const entry of parsed) {
    const item = parseStoredItem(entry)
    if (item) items.push(item)
  }
  return items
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

export function readDraft(storage: GuestStorage): string {
  try {
    return storage.getItem(DRAFT_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function writeDraft(storage: GuestStorage, value: string): void {
  try {
    if (value.length === 0) storage.removeItem(DRAFT_STORAGE_KEY)
    else storage.setItem(DRAFT_STORAGE_KEY, value)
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
