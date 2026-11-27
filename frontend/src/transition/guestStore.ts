import { ownerField, ownerOnRecord, sameOwner, visibleTo, type CopyOwner, type Viewer } from '../device/owner'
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

export type OwnedSettings = {
  settings: Settings
  owner: CopyOwner | null
}

export function readGuestSettings(storage: SettingsStorage, viewer?: Viewer): Settings | null {
  try {
    const copies = readOwnedSettings(storage)
    if (viewer === undefined) return copies[copies.length - 1]?.settings ?? null
    return copies.find((copy) => visibleTo(copy.owner, viewer))?.settings ?? null
  } catch {
    return null
  }
}

export function readOwnedSettings(storage: SettingsStorage): OwnedSettings[] {
  try {
    return parseSettingsCopies(parseJson(storage.getItem(GUEST_STORAGE_KEY)))
  } catch {
    return []
  }
}

export function writeGuestSettings(storage: SettingsStorage, settings: Settings, owner?: CopyOwner | null): { ok: true } | { ok: false } {
  try {
    if (!owner) {
      storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(settings))
      return { ok: true }
    }
    const existing = readOwnedSettings(storage)
    if (owner.kind === 'guest' && existing.some((copy) => copy.owner?.kind === 'legacy')) {
      const kept = existing.filter((copy) => copy.owner?.kind !== 'legacy' && !sameOwner(copy.owner, owner))
      const next = [...kept.map(storedSettings), { ...settings, deviceOwner: 'legacy' }]
      storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next))
      return { ok: true }
    }
    const kept = existing.filter((copy) => !sameOwner(copy.owner, owner))
    const next = [...kept.map(storedSettings), { ...settings, deviceOwner: ownerField(owner) }]
    storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function clearGuestSettings(storage: SettingsStorage, owner?: CopyOwner | null): void {
  try {
    if (!owner) {
      storage.removeItem(GUEST_STORAGE_KEY)
      return
    }
    const kept = readOwnedSettings(storage).filter((copy) => !sameOwner(copy.owner, owner))
    if (kept.length === 0) storage.removeItem(GUEST_STORAGE_KEY)
    else storage.setItem(GUEST_STORAGE_KEY, JSON.stringify(kept.map(storedSettings)))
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

function storedSettings(copy: OwnedSettings): Settings & { deviceOwner: string | null } {
  return { ...copy.settings, deviceOwner: copy.owner ? ownerField(copy.owner) : null }
}

function parseSettingsCopies(value: unknown): OwnedSettings[] {
  if (Array.isArray(value)) {
    const copies: OwnedSettings[] = []
    for (const entry of value) {
      const settings = parseSettings(entry)
      if (!settings || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const record = entry as Record<string, unknown>
      const owner = ownerOnRecord(record)
      copies.push({ settings, owner })
    }
    return copies
  }
  const settings = parseSettings(value)
  if (!settings || !value || typeof value !== 'object' || Array.isArray(value)) return []
  const record = value as Record<string, unknown>
  const owner = ownerOnRecord(record)
  return [{ settings, owner }]
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}
