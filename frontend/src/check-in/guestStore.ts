import {
  GUEST_STAMP,
  mergeDeviceRecords,
  rememberedDeviceUser,
  stampFields,
  stampsByField,
  type DeviceStamp,
} from '../device/deviceCopy'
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

export function checkInStamps(storage: CheckInStorage): Map<string, DeviceStamp> {
  try {
    return stampsByField(storage.getItem(GUEST_STORAGE_KEY), 'id')
  } catch {
    return new Map()
  }
}

export function writeGuestCheckIns(
  storage: CheckInStorage,
  items: readonly CheckIn[],
  overrides?: ReadonlyMap<string, DeviceStamp>,
): { ok: true } | { ok: false } {
  try {
    const existing = readGuestCheckIns(storage.getItem(GUEST_STORAGE_KEY))
    const merged = mergeDeviceRecords({
      existing,
      next: items,
      keyOf: (item) => item.id,
      existingStamps: checkInStamps(storage),
      overrides,
      userId: rememberedDeviceUser(storage),
    })
    storage.setItem(
      GUEST_STORAGE_KEY,
      JSON.stringify(merged.items.map((item) => ({ ...item, ...stampFields(merged.stamps.get(item.id) ?? GUEST_STAMP) }))),
    )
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
  const updatedAt = typeof record.updatedAt === 'string' && record.updatedAt.length > 0 ? record.updatedAt : undefined
  return {
    id: record.id,
    energy: record.energy,
    mood: isMood(record.mood) ? record.mood : null,
    note: note.length > 0 ? note : null,
    createdAt: record.createdAt,
    ...(updatedAt ? { updatedAt } : {}),
  }
}
