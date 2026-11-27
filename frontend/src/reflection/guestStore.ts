import { ownerField, ownerFromField, visibleTo, type CopyOwner, type Viewer } from '../device/owner'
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
  deviceOwner?: string
}

export type OwnedReflection = {
  item: StoredReflection
  owner: CopyOwner | null
}

const MAX_STORED_TEXT = 8000

export function readGuestReflections(raw: string | null): StoredReflection[] {
  return readOwnedReflections(raw).map((entry) => entry.item)
}

export function readOwnedReflections(raw: string | null): OwnedReflection[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items: OwnedReflection[] = []
  for (const entry of parsed) {
    const item = parseStored(entry)
    if (!item || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const owner = Object.prototype.hasOwnProperty.call(record, 'deviceOwner') ? ownerFromField(record.deviceOwner) : null
    items.push({ item, owner })
  }
  return items
}

export function writeGuestReflections(
  storage: ReflectionStorage,
  items: readonly StoredReflection[],
): { ok: true } | { ok: false } {
  try {
    if (items.length === 0) storage.removeItem(GUEST_STORAGE_KEY)
    else storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(items))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function readGuestReflection(
  storage: ReflectionStorage,
  weekStart: string,
  viewer?: Viewer,
): StoredReflection | null {
  try {
    const owned = readOwnedReflections(storage.getItem(GUEST_STORAGE_KEY)).filter((entry) => entry.item.weekStart === weekStart)
    if (viewer === undefined) return owned[0]?.item ?? null
    return owned.find((entry) => visibleTo(entry.owner, viewer))?.item ?? null
  } catch {
    return null
  }
}

export function readDraft(storage: ReflectionStorage, weekStart: string, viewer?: Viewer): FormFields | null {
  let parsed: unknown
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    parsed = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  if (viewer === null) return null
  const entry = viewer === undefined ? record[weekStart] : record[draftKey(viewer, weekStart)]
  if (viewer !== undefined && !visibleTo(ownerFromField(ownerOn(entry)), viewer)) return null
  const form = parseForm(entry)
  return form
}

export function writeDraft(
  storage: ReflectionStorage,
  weekStart: string,
  form: FormFields,
  owner?: CopyOwner | null,
): { ok: true } | { ok: false } {
  try {
    const current = readDraftMap(storage)
    const key = owner ? draftKey(owner.kind === 'guest' ? 'guest' : owner.id, weekStart) : weekStart
    current[key] = {
      wentWell: form.wentWell,
      wasHard: form.wasHard,
      tryNext: form.tryNext,
      focusTaskIds: form.focusTaskIds.slice(0, 2),
      ...(owner ? { deviceOwner: ownerField(owner) } : {}),
    }
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(current))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function clearDraft(storage: ReflectionStorage, weekStart: string, owner?: CopyOwner | null): { ok: true } | { ok: false } {
  try {
    const current = readDraftMap(storage)
    delete current[weekStart]
    if (owner) delete current[draftKey(owner.kind === 'guest' ? 'guest' : owner.id, weekStart)]
    if (Object.keys(current).length === 0) storage.removeItem(DRAFT_STORAGE_KEY)
    else storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(current))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function readDismissedWeek(storage: ReflectionStorage, viewer?: Viewer): string | null {
  try {
    const value = storage.getItem(NUDGE_DISMISS_KEY)
    if (!value) return null
    if (isMondayDate(value)) return viewer === undefined ? value : null
    const parsed = JSON.parse(value) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    if (typeof record.weekStart !== 'string' || !isMondayDate(record.weekStart)) return null
    const owner = ownerFromField(record.deviceOwner)
    if (viewer !== undefined && !visibleTo(owner, viewer)) return null
    return record.weekStart
  } catch {
    return null
  }
}

export function writeDismissedWeek(
  storage: ReflectionStorage,
  weekStart: string,
  owner?: CopyOwner | null,
): { ok: true } | { ok: false } {
  try {
    if (!owner) storage.setItem(NUDGE_DISMISS_KEY, weekStart)
    else storage.setItem(NUDGE_DISMISS_KEY, JSON.stringify({ weekStart, deviceOwner: ownerField(owner) }))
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

function draftKey(viewer: Exclude<Viewer, null>, weekStart: string): string {
  return `${viewer}::${weekStart}`
}

function ownerOn(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return (value as { deviceOwner?: unknown }).deviceOwner
}

function readDraftMap(storage: ReflectionStorage): Record<string, FormFields & { deviceOwner?: string }> {
  let parsed: unknown
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY)
    parsed = raw ? (JSON.parse(raw) as unknown) : {}
  } catch {
    return {}
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const map: Record<string, FormFields & { deviceOwner?: string }> = {}
  for (const [key, entry] of Object.entries(parsed)) {
    const weekStart = key.includes('::') ? key.slice(key.indexOf('::') + 2) : key
    if (!isMondayDate(weekStart)) continue
    const form = parseForm(entry)
    if (!form) continue
    const deviceOwner = ownerOn(entry)
    map[key] = { ...form, ...(typeof deviceOwner === 'string' && deviceOwner.length > 0 ? { deviceOwner } : {}) }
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
  const deviceOwner = typeof record.deviceOwner === 'string' && record.deviceOwner.length > 0 ? record.deviceOwner : undefined
  return { ...form, weekStart: record.weekStart, updatedAt: record.updatedAt, ...(deviceOwner ? { deviceOwner } : {}) }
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
