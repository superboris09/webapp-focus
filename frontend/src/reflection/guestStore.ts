import {
  GUEST_STAMP,
  mergeDeviceRecords,
  rememberedDeviceUser,
  stampFields,
  stampsByField,
  type DeviceStamp,
} from '../device/deviceCopy'
import {
  DRAFT_STORAGE_KEY,
  GUEST_STORAGE_KEY,
  NUDGE_DISMISS_KEY,
  type FormFields,
} from './present'
import { isMondayDate } from './week'

export type ReflectionStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type StoredReflection = FormFields & {
  weekStart: string
  updatedAt: string
}

const MAX_STORED_TEXT = 8000

export function readGuestReflections(raw: string | null): StoredReflection[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items: StoredReflection[] = []
  for (const entry of parsed) {
    const item = parseStored(entry)
    if (item) items.push(item)
  }
  return items
}

export function reflectionStamps(storage: ReflectionStorage): Map<string, DeviceStamp> {
  try {
    return stampsByField(storage.getItem(GUEST_STORAGE_KEY), 'weekStart')
  } catch {
    return new Map()
  }
}

export function writeGuestReflections(
  storage: ReflectionStorage,
  items: readonly StoredReflection[],
  overrides?: ReadonlyMap<string, DeviceStamp>,
): { ok: true } | { ok: false } {
  try {
    const existing = readGuestReflections(storage.getItem(GUEST_STORAGE_KEY))
    const merged = mergeDeviceRecords({
      existing,
      next: items,
      keyOf: (item) => item.weekStart,
      existingStamps: reflectionStamps(storage),
      overrides,
      userId: rememberedDeviceUser(storage),
    })
    if (merged.items.length === 0) storage.removeItem(GUEST_STORAGE_KEY)
    else {
      storage.setItem(
        GUEST_STORAGE_KEY,
        JSON.stringify(merged.items.map((item) => ({ ...item, ...stampFields(merged.stamps.get(item.weekStart) ?? GUEST_STAMP) }))),
      )
    }
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function readGuestReflection(storage: ReflectionStorage, weekStart: string): StoredReflection | null {
  try {
    return readGuestReflections(storage.getItem(GUEST_STORAGE_KEY)).find((item) => item.weekStart === weekStart) ?? null
  } catch {
    return null
  }
}

export function readDraft(storage: ReflectionStorage, weekStart: string): FormFields | null {
  let parsed: unknown
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    parsed = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const entry = (parsed as Record<string, unknown>)[weekStart]
  const form = parseForm(entry)
  return form
}

export function writeDraft(
  storage: ReflectionStorage,
  weekStart: string,
  form: FormFields,
): { ok: true } | { ok: false } {
  try {
    const current = readDraftMap(storage)
    current[weekStart] = {
      wentWell: form.wentWell,
      wasHard: form.wasHard,
      tryNext: form.tryNext,
      focusTaskIds: form.focusTaskIds.slice(0, 2),
    }
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(current))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function clearDraft(storage: ReflectionStorage, weekStart: string): { ok: true } | { ok: false } {
  try {
    const current = readDraftMap(storage)
    delete current[weekStart]
    if (Object.keys(current).length === 0) storage.removeItem(DRAFT_STORAGE_KEY)
    else storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(current))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function readDismissedWeek(storage: ReflectionStorage): string | null {
  try {
    const value = storage.getItem(NUDGE_DISMISS_KEY)
    return value && isMondayDate(value) ? value : null
  } catch {
    return null
  }
}

export function writeDismissedWeek(storage: ReflectionStorage, weekStart: string): { ok: true } | { ok: false } {
  try {
    storage.setItem(NUDGE_DISMISS_KEY, weekStart)
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function memoryStorage(initial: Record<string, string> = {}): ReflectionStorage & { dump: Record<string, string> } {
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

function readDraftMap(storage: ReflectionStorage): Record<string, FormFields> {
  let parsed: unknown
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY)
    parsed = raw ? (JSON.parse(raw) as unknown) : {}
  } catch {
    return {}
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const map: Record<string, FormFields> = {}
  for (const [weekStart, entry] of Object.entries(parsed)) {
    if (!isMondayDate(weekStart)) continue
    const form = parseForm(entry)
    if (form) map[weekStart] = form
  }
  return map
}

function parseStored(value: unknown): StoredReflection | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.weekStart !== 'string' || !isMondayDate(record.weekStart)) return null
  if (typeof record.updatedAt !== 'string' || record.updatedAt.length === 0) return null
  const form = parseForm(record)
  if (!form) return null
  return { ...form, weekStart: record.weekStart, updatedAt: record.updatedAt }
}

function parseForm(value: unknown): FormFields | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const wentWell = textField(record.wentWell)
  const wasHard = textField(record.wasHard)
  const tryNext = textField(record.tryNext)
  if (wentWell === null || wasHard === null || tryNext === null) return null
  if (!Array.isArray(record.focusTaskIds)) return null
  const focusTaskIds: string[] = []
  for (const entry of record.focusTaskIds) {
    if (typeof entry !== 'string' || entry.length === 0 || entry.length > 80) return null
    if (focusTaskIds.includes(entry) || focusTaskIds.length >= 2) return null
    focusTaskIds.push(entry)
  }
  return { wentWell, wasHard, tryNext, focusTaskIds }
}

function textField(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (value.length > MAX_STORED_TEXT) return null
  return value
}
