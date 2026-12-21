import { GUEST_STORAGE_KEY, isEnergy, isMood, type CheckIn } from './model'

export type CheckInStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function readGuestCheckIns(raw: string | null): CheckIn[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items: CheckIn[] = []
  for (const entry of parsed) {
    const item = parseStoredCheckIn(entry)
    if (item) items.push(item)
  }
  return items
}

export function writeGuestCheckIns(
  storage: CheckInStorage,
  items: readonly CheckIn[],
): { ok: true } | { ok: false } {
  try {
    storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(items))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function memoryStorage(initial: Record<string, string> = {}): CheckInStorage & { dump: Record<string, string> } {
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

function parseStoredCheckIn(value: unknown): CheckIn | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return null
  if (!isEnergy(record.energy)) return null
  if (typeof record.createdAt !== 'string' || record.createdAt.length === 0) return null
  if (record.mood !== null && record.mood !== undefined && !isMood(record.mood)) return null
  if (record.note !== null && record.note !== undefined && typeof record.note !== 'string') return null
  const note = typeof record.note === 'string' ? record.note.trim() : ''
  return {
    id: record.id,
    energy: record.energy,
    mood: isMood(record.mood) ? record.mood : null,
    note: note.length > 0 ? note : null,
    createdAt: record.createdAt,
    ...(typeof record.moduleId === 'string' ? { moduleId: record.moduleId } : {}),
    ...(typeof record.taskId === 'string' ? { taskId: record.taskId } : {}),
  }
}
