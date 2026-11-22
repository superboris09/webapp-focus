/**
 * One rule for anything saved in this browser.
 *
 * Each copy is tagged with who made it: "guest", or one account id.
 * A copy may join an account only when this person made it as a guest and
 * no account has claimed it yet, or when it is this account's own unclaimed
 * copy. Another account's copy is never imported and never shown.
 *
 * Newest wins. When the account is already newer, the device copy stays and
 * the screen says so. Nothing is deleted quietly.
 */

export type DeviceStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type DeviceOwner = 'guest' | string

export type DeviceStamp = {
  deviceOwner: DeviceOwner
  claimedBy: string | null
}

export const GUEST_STAMP: DeviceStamp = { deviceOwner: 'guest', claimedBy: null }

export const DEVICE_USER_KEY = 'focus.device.user'

/** Account content kept in this browser. Theme and page layout are not in this list. */
export const ACCOUNT_LOCAL_KEYS = [
  'focus.reflection.guest',
  'focus.reflection.drafts',
  'focus.reflection.nudge-dismissed',
  'focus.brain-dump.guest',
  'focus.check-in.guest',
  'focus-transition-warnings',
  DEVICE_USER_KEY,
] as const

export const ACCOUNT_SESSION_KEYS = ['focus.brain-dump.draft'] as const

export const NEWER_KEPT_NOTE =
  'Your account already has a newer version, so the older one saved on this device was not replaced. It stays on this device until you log out.'

export type ImportPlan = 'import' | 'keep-device' | 'skip'

export function stampFrom(value: unknown): DeviceStamp {
  if (!isRecord(value)) return GUEST_STAMP
  const owner = value.deviceOwner
  const deviceOwner = typeof owner === 'string' && owner.length > 0 ? owner : 'guest'
  const claimed = value.claimedBy
  const claimedBy = typeof claimed === 'string' && claimed.length > 0 ? claimed : null
  return { deviceOwner, claimedBy }
}

export function claimStamp(userId: string): DeviceStamp {
  return { deviceOwner: userId, claimedBy: userId }
}

/** A signed-in save that could not reach the account. Null means we do not know who, so it stays a guest copy. */
export function ownerStamp(userId: string | null): DeviceStamp {
  if (!userId) return GUEST_STAMP
  return { deviceOwner: userId, claimedBy: null }
}

/**
 * True only for an unclaimed guest copy, or this account's own unclaimed copy.
 * A claimed copy has already been offered to an account. Someone else's copy is never eligible.
 */
export function mayImport(stamp: DeviceStamp, userId: string | null): boolean {
  if (stamp.claimedBy) return false
  if (stamp.deviceOwner === 'guest') return true
  return userId !== null && stamp.deviceOwner === userId
}

/** Guest copies are visible before they are claimed. An account sees only its own tagged copies besides those. */
export function visibleTo(stamp: DeviceStamp, userId: string | null): boolean {
  if (stamp.deviceOwner === 'guest' && stamp.claimedBy === null) return true
  if (!userId) return false
  return stamp.deviceOwner === userId || stamp.claimedBy === userId
}

/**
 * The account keeps its copy when it has one and the device copy is missing a time,
 * or the account time is the same or later. A missing account time means there is
 * nothing on the account yet.
 */
export function accountKeeps(deviceUpdatedAt: string | null, accountUpdatedAt: string | null): boolean {
  if (!accountUpdatedAt) return false
  if (!deviceUpdatedAt) return true
  return accountUpdatedAt >= deviceUpdatedAt
}

export function planImport(input: {
  stamp: DeviceStamp
  userId: string | null
  deviceUpdatedAt: string | null
  accountUpdatedAt: string | null
  accountHasCopy: boolean
}): ImportPlan {
  if (!mayImport(input.stamp, input.userId)) return 'skip'
  if (!input.accountHasCopy) return 'import'
  if (!input.deviceUpdatedAt || accountKeeps(input.deviceUpdatedAt, input.accountUpdatedAt)) return 'keep-device'
  return 'import'
}

export type SettledCopy<T> = {
  item: T
  stamp: DeviceStamp
}

/**
 * Walks device copies once. `kept` means the account already had the newer copy,
 * so the device copy is claimed and kept. A failed save stays unclaimed.
 */
export async function settleImports<T>(input: {
  copies: ReadonlyArray<{ item: T; stamp: DeviceStamp }>
  userId: string | null
  save: (item: T) => Promise<{ ok: true; kept?: boolean } | { ok: false }>
}): Promise<{
  imported: T[]
  failed: SettledCopy<T>[]
  held: SettledCopy<T>[]
  skipped: SettledCopy<T>[]
}> {
  const imported: T[] = []
  const failed: SettledCopy<T>[] = []
  const held: SettledCopy<T>[] = []
  const skipped: SettledCopy<T>[] = []
  for (const copy of input.copies) {
    if (!mayImport(copy.stamp, input.userId)) {
      skipped.push(copy)
      continue
    }
    const saved = await input.save(copy.item)
    if (!saved.ok) {
      failed.push(copy)
      continue
    }
    if (saved.kept) {
      held.push({ item: copy.item, stamp: input.userId ? claimStamp(input.userId) : copy.stamp })
      continue
    }
    imported.push(copy.item)
  }
  return { imported, failed, held, skipped }
}

export function joinImportNotes(waiting: string, held: boolean): string {
  if (held && waiting) return `${waiting} ${NEWER_KEPT_NOTE}`
  if (held) return NEWER_KEPT_NOTE
  return waiting
}

export function rememberDeviceUser(storage: DeviceStorage, userId: string | null): void {
  try {
    if (!userId) storage.removeItem(DEVICE_USER_KEY)
    else storage.setItem(DEVICE_USER_KEY, userId)
  } catch {
    /* a later save still keeps the copy on screen */
  }
}

export function rememberedDeviceUser(storage: DeviceStorage): string | null {
  try {
    const value = storage.getItem(DEVICE_USER_KEY)
    return value && value.length > 0 ? value : null
  } catch {
    return null
  }
}

export function clearAccountCache(local: DeviceStorage, session?: DeviceStorage): void {
  for (const key of ACCOUNT_LOCAL_KEYS) removeKey(local, key)
  if (!session) return
  for (const key of ACCOUNT_SESSION_KEYS) removeKey(session, key)
}

export function stampsByField(raw: string | null, field: string): Map<string, DeviceStamp> {
  const stamps = new Map<string, DeviceStamp>()
  for (const record of readRawRecords(raw)) {
    const id = record[field]
    if (typeof id !== 'string' || id.length === 0) continue
    stamps.set(id, stampFrom(record))
  }
  return stamps
}

export function mergeDeviceRecords<T>(input: {
  existing: readonly T[]
  next: readonly T[]
  keyOf: (item: T) => string
  existingStamps: ReadonlyMap<string, DeviceStamp>
  overrides?: ReadonlyMap<string, DeviceStamp>
  userId: string | null
}): { items: T[]; stamps: Map<string, DeviceStamp> } {
  const stampFor = (key: string): DeviceStamp => input.overrides?.get(key) ?? input.existingStamps.get(key) ?? GUEST_STAMP
  const hidden = input.existing.filter((item) => !visibleTo(stampFor(input.keyOf(item)), input.userId))
  const hiddenKeys = new Set(hidden.map((item) => input.keyOf(item)))
  const items = [...input.next.filter((item) => !hiddenKeys.has(input.keyOf(item))), ...hidden]
  const stamps = new Map<string, DeviceStamp>()
  for (const item of items) {
    const key = input.keyOf(item)
    stamps.set(key, stampFor(key))
  }
  return { items, stamps }
}

export function stampFields(stamp: DeviceStamp): { deviceOwner: DeviceOwner; claimedBy: string | null } {
  return { deviceOwner: stamp.deviceOwner, claimedBy: stamp.claimedBy }
}

function removeKey(storage: DeviceStorage, key: string): void {
  try {
    storage.removeItem(key)
  } catch {
    /* already gone */
  }
}

function readRawRecords(raw: string | null): Record<string, unknown>[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isRecord)
  } catch {
    return []
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
