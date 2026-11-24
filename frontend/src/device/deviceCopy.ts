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
export const DEVICE_MODE_KEY = 'focus.device.mode'
export const DEVICE_EPOCH_KEY = 'focus.device.epoch'
export const SESSION_EVENT = 'focus-device-session'
const SESSION_CHANNEL = 'focus-device-session'

export const UNSYNCED_LOGOUT_NOTE =
  'Some notes on this device are not on your account yet, so you are still signed in.'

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

/** A signed-in save that could not reach the account. An unknown user is not a guest. */
export function ownerStamp(userId: string): DeviceStamp
export function ownerStamp(userId: null): null
export function ownerStamp(userId: string | null): DeviceStamp | null
export function ownerStamp(userId: string | null): DeviceStamp | null {
  if (!userId) return null
  return { deviceOwner: userId, claimedBy: null }
}

/**
 * Guest copies are allowed only when this browser is definitely in guest mode.
 * A missing account, a locked logout, or a session that just ended does not qualify.
 */
export function stampForDeviceSave(storage: DeviceStorage, mode: 'student' | 'guest' | 'offline'): DeviceStamp | null {
  const marked = readDeviceMode(storage)
  if (marked === 'locked') return null
  if (mode === 'guest') {
    if (marked === 'account') return null
    if (rememberedDeviceUser(storage)) return null
    return GUEST_STAMP
  }
  return ownerStamp(rememberedDeviceUser(storage))
}

export function confirmGuestMode(storage: DeviceStorage): void {
  if (rememberedDeviceUser(storage)) return
  try {
    storage.setItem(DEVICE_MODE_KEY, 'guest')
  } catch {
    /* a later guest save still checks this mark */
  }
}

export function lockDeviceWrites(storage: DeviceStorage): void {
  try {
    storage.setItem(DEVICE_MODE_KEY, 'locked')
  } catch {
    /* stampForDeviceSave also refuses a missing account */
  }
}

export function readDeviceMode(storage: DeviceStorage): 'guest' | 'account' | 'locked' | null {
  try {
    const value = storage.getItem(DEVICE_MODE_KEY)
    if (value === 'guest' || value === 'account' || value === 'locked') return value
    return null
  } catch {
    return null
  }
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

const sessionListeners = new Set<() => void>()

export function shouldResetForStorageEvent(key: string | null): boolean {
  if (!key) return false
  if (key === DEVICE_EPOCH_KEY || key === DEVICE_USER_KEY || key === DEVICE_MODE_KEY) return true
  return (ACCOUNT_LOCAL_KEYS as readonly string[]).includes(key)
}

/** Same-tab listeners and, in a browser, the other tabs watching storage or BroadcastChannel. */
export function publishSessionReset(storage: DeviceStorage): void {
  try {
    storage.setItem(DEVICE_EPOCH_KEY, String(Date.now()))
  } catch {
    /* listeners in this tab still run */
  }
  notifySessionListeners()
  postSessionChannel()
}

export function notifySessionFromStorage(key: string | null): boolean {
  if (!shouldResetForStorageEvent(key)) return false
  notifySessionListeners()
  return true
}

export function subscribeSessionReset(onReset: () => void): () => void {
  sessionListeners.add(onReset)
  const onStorage = (event: StorageEvent) => {
    notifySessionFromStorage(event.key)
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  let channel: BroadcastChannel | null = null
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(SESSION_CHANNEL)
      channel.onmessage = () => notifySessionListeners()
    } catch {
      channel = null
    }
  }
  return () => {
    sessionListeners.delete(onReset)
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
    channel?.close()
  }
}

/**
 * A different account is about to use this browser.
 * The previous account's copies are cleared first so a shared week cannot be dropped or mixed.
 * Returns true when a previous account was cleared.
 */
export function claimDeviceForUser(storage: DeviceStorage, userId: string, session?: DeviceStorage): boolean {
  const previous = rememberedDeviceUser(storage)
  const changed = previous !== null && previous !== userId
  if (changed) {
    clearAccountCache(storage, session)
    publishSessionReset(storage)
  }
  rememberDeviceUser(storage, userId)
  try {
    storage.setItem(DEVICE_MODE_KEY, 'account')
  } catch {
    /* the id is already stored */
  }
  return changed
}

export function mergeAfterImport<T>(input: {
  before: readonly T[]
  latest: readonly T[]
  latestStamps: ReadonlyMap<string, DeviceStamp>
  importedKeys: ReadonlySet<string>
  heldStamps: ReadonlyMap<string, DeviceStamp>
  keyOf: (item: T) => string
  same: (left: T, right: T) => boolean
}): { items: T[]; stamps: Map<string, DeviceStamp> } {
  const beforeByKey = new Map(input.before.map((item) => [input.keyOf(item), item]))
  const items = input.latest.filter((item) => {
    const key = input.keyOf(item)
    if (!input.importedKeys.has(key)) return true
    const prior = beforeByKey.get(key)
    if (!prior || !input.same(prior, item)) return true
    return false
  })
  const stamps = new Map<string, DeviceStamp>()
  for (const item of items) {
    const key = input.keyOf(item)
    const prior = beforeByKey.get(key)
    const unchanged = prior ? input.same(prior, item) : false
    stamps.set(key, (unchanged ? input.heldStamps.get(key) : undefined) ?? input.latestStamps.get(key) ?? GUEST_STAMP)
  }
  return { items, stamps }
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
  const nextKeys = new Set(input.next.map((item) => input.keyOf(item)))
  const hidden = input.existing.filter((item) => {
    const key = input.keyOf(item)
    if (nextKeys.has(key)) return false
    return !visibleTo(stampFor(key), input.userId)
  })
  const items = [...input.next, ...hidden]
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

function notifySessionListeners(): void {
  for (const listener of sessionListeners) listener()
}

function postSessionChannel(): void {
  if (typeof BroadcastChannel === 'undefined') return
  try {
    const channel = new BroadcastChannel(SESSION_CHANNEL)
    channel.postMessage('reset')
    channel.close()
  } catch {
    /* the storage epoch still reaches other tabs */
  }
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
