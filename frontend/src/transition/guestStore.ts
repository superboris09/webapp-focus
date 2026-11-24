import { GUEST_STAMP, stampFields, stampFrom, type DeviceStamp } from '../device/deviceCopy'
import { GUEST_STORAGE_KEY, parseSettings, type Settings } from './model'
import { parseClock, type RunClock } from './schedule'

export type SettingsStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const RUN_STORAGE_KEY = 'focus-transition-run'
export const CLAIM_STORAGE_KEY = 'focus-transition-warning-claims'
export const EXTEND_STORAGE_KEY = 'focus-transition-extend-request'

export type PublishedRun = {
  ownerId: string
  clock: RunClock
  canExtend: boolean
  updatedAt: number
}

export type ExtendRequest = {
  runId: string
  at: number
  nonce: string
}

export function readGuestSettings(storage: SettingsStorage): Settings | null {
  try {
    return parseSettings(parseJson(storage.getItem(GUEST_STORAGE_KEY)))
  } catch {
    return null
  }
}

export function readSettingsCopy(storage: SettingsStorage): { settings: Settings; stamp: DeviceStamp } | null {
  try {
    const raw = storage.getItem(GUEST_STORAGE_KEY)
    const settings = parseSettings(parseJson(raw))
    if (!settings) return null
    return { settings, stamp: stampFrom(parseJson(raw)) }
  } catch {
    return null
  }
}

export function writeGuestSettings(
  storage: SettingsStorage,
  settings: Settings,
  stamp: DeviceStamp = GUEST_STAMP,
): { ok: true } | { ok: false } {
  try {
    storage.setItem(GUEST_STORAGE_KEY, JSON.stringify({ ...settings, ...stampFields(stamp) }))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function clearGuestSettings(storage: SettingsStorage): void {
  try {
    storage.removeItem(GUEST_STORAGE_KEY)
  } catch {
    /* already gone */
  }
}

export function readPublishedRun(raw: string | null): PublishedRun | null {
  const parsed = parseJson(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  if (typeof record.ownerId !== 'string' || record.ownerId.length === 0) return null
  if (typeof record.canExtend !== 'boolean') return null
  if (typeof record.updatedAt !== 'number' || !Number.isFinite(record.updatedAt)) return null
  const clock = parseClock(JSON.stringify(record.clock ?? null))
  if (!clock) return null
  return { ownerId: record.ownerId, clock, canExtend: record.canExtend, updatedAt: record.updatedAt }
}

export function writePublishedRun(storage: SettingsStorage, ownerId: string, run: PublishedRun | null): void {
  try {
    if (!run || run.clock.phase === 'idle') {
      const existing = readPublishedRun(storage.getItem(RUN_STORAGE_KEY))
      if (!existing || existing.ownerId === ownerId) storage.removeItem(RUN_STORAGE_KEY)
      return
    }
    storage.setItem(RUN_STORAGE_KEY, JSON.stringify(run))
  } catch {
    /* another tab can keep its own countdown */
  }
}

export function readExtendRequest(raw: string | null): ExtendRequest | null {
  const parsed = parseJson(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  if (typeof record.runId !== 'string' || record.runId.length === 0) return null
  if (typeof record.nonce !== 'string' || record.nonce.length === 0) return null
  if (typeof record.at !== 'number' || !Number.isFinite(record.at)) return null
  return { runId: record.runId, nonce: record.nonce, at: record.at }
}

export function writeExtendRequest(storage: SettingsStorage, request: ExtendRequest): void {
  try {
    storage.setItem(EXTEND_STORAGE_KEY, JSON.stringify(request))
  } catch {
    /* the open tab can still extend itself */
  }
}

export function memoryStorage(initial: Record<string, string> = {}): SettingsStorage & { dump: Record<string, string> } {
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

function parseJson(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}
