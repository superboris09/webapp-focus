import {
  GUEST_STAMP,
  joinImportNotes,
  mergeAfterImport,
  rememberedDeviceUser,
  settleImports,
  stampForDeviceSave,
  visibleTo,
  type DeviceStamp,
} from '../device/deviceCopy'
import { saveReflection } from './client'
import {
  readGuestReflection,
  readGuestReflections,
  reflectionStamps,
  writeGuestReflections,
  type ReflectionStorage,
  type StoredReflection,
} from './guestStore'
import {
  ACCOUNT_STORAGE_LABEL,
  DEVICE_SAVE_FAILED,
  GUEST_STORAGE_KEY,
  GUEST_STORAGE_LABEL,
  OFFLINE_STORAGE_LABEL,
  type FormFields,
} from './present'
import type { ReflectionView } from './domain'

export type SaveResult =
  | { ok: true; where: 'account' | 'device'; message: string; reflection: StoredReflection }
  | { ok: false; message: string }

export async function persistReflection(input: {
  mode: 'student' | 'guest' | 'offline'
  weekStart: string
  timeZone: string
  form: FormFields
  storage: ReflectionStorage
  nowIso: string
}): Promise<SaveResult> {
  const local = toStored(input.weekStart, input.form, input.nowIso)
  if (input.mode !== 'student') {
    const stamp = stampForDeviceSave(input.storage, input.mode)
    if (!stamp) return { ok: false, message: DEVICE_SAVE_FAILED }
    const written = upsertGuest(input.storage, local, stamp)
    if (!written) return { ok: false, message: DEVICE_SAVE_FAILED }
    return {
      ok: true,
      where: 'device',
      message: input.mode === 'offline' ? OFFLINE_STORAGE_LABEL : GUEST_STORAGE_LABEL,
      reflection: local,
    }
  }
  const saved = await saveReflection({
    weekStart: input.weekStart,
    timeZone: input.timeZone,
    wentWell: input.form.wentWell,
    wasHard: input.form.wasHard,
    tryNext: input.form.tryNext,
    focusTaskIds: input.form.focusTaskIds,
  })
  if (saved.ok) {
    removeGuest(input.storage, input.weekStart)
    return {
      ok: true,
      where: 'account',
      message: ACCOUNT_STORAGE_LABEL,
      reflection: toStored(input.weekStart, fieldsOf(saved.reflection), saved.reflection.updatedAt),
    }
  }
  const stamp = stampForDeviceSave(input.storage, 'offline')
  if (!stamp) return { ok: false, message: saved.message }
  const written = upsertGuest(input.storage, local, stamp)
  if (!written) return { ok: false, message: saved.message }
  return { ok: true, where: 'device', message: OFFLINE_STORAGE_LABEL, reflection: local }
}

export async function importGuestReflections(
  items: readonly StoredReflection[],
  save: (item: StoredReflection) => Promise<{ ok: true; kept?: boolean } | { ok: false }>,
  scope?: { userId: string | null; stamps?: ReadonlyMap<string, DeviceStamp> },
): Promise<{
  imported: string[]
  failed: StoredReflection[]
  held: StoredReflection[]
  skipped: StoredReflection[]
  stamps: Map<string, DeviceStamp>
}> {
  const userId = scope?.userId ?? null
  const settled = await settleImports({
    copies: items.map((item) => ({ item, stamp: scope?.stamps?.get(item.weekStart) ?? GUEST_STAMP })),
    userId,
    save,
  })
  return {
    imported: settled.imported.map((item) => item.weekStart),
    failed: settled.failed.map((copy) => copy.item),
    held: settled.held.map((copy) => copy.item),
    skipped: settled.skipped.map((copy) => copy.item),
    stamps: stampMap(settled.failed, settled.held, settled.skipped, (item) => item.weekStart),
  }
}

/** Reads every device reflection, offers the eligible ones to this account, and merges back with anything saved meanwhile. */
export async function importStoredReflections(
  storage: ReflectionStorage,
  save: (item: StoredReflection) => Promise<{ ok: true; kept?: boolean } | { ok: false }>,
): Promise<{ note: string; problem: boolean }> {
  const before = guestReflections(storage)
  const result = await importGuestReflections(before, save, {
    userId: rememberedDeviceUser(storage),
    stamps: reflectionStamps(storage),
  })
  const merged = mergeAfterImport({
    before,
    latest: guestReflections(storage),
    latestStamps: reflectionStamps(storage),
    importedKeys: new Set(result.imported),
    heldStamps: result.stamps,
    keyOf: (item) => item.weekStart,
    same: sameStoredReflection,
  })
  const written = writeGuestReflections(storage, merged.items, merged.stamps)
  const waiting =
    !written.ok || result.failed.length > 0
      ? 'Some reflections saved on this device are still waiting to join your account.'
      : ''
  return { note: joinImportNotes(waiting, result.held.length > 0), problem: !written.ok || result.failed.length > 0 }
}

/** Equal times count as imported only when the words match. A different reflection stays on the device. */
export function keptAfterReflectionSave(
  device: StoredReflection,
  account: {
    kept: boolean
    wentWell: string | null
    wasHard: string | null
    tryNext: string | null
    focusTaskIds: readonly string[]
  },
): boolean {
  if (!account.kept) return false
  return !sameReflectionContent(device, account)
}

export function guestReflection(storage: ReflectionStorage, weekStart: string): StoredReflection | null {
  const item = readGuestReflection(storage, weekStart)
  if (!item) return null
  const stamp = reflectionStamps(storage).get(weekStart) ?? GUEST_STAMP
  return visibleTo(stamp, rememberedDeviceUser(storage)) ? item : null
}

export function guestReflections(storage: ReflectionStorage): StoredReflection[] {
  try {
    return readGuestReflections(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

export function accountSaveBody(item: StoredReflection, timeZone: string) {
  return {
    weekStart: item.weekStart,
    timeZone,
    wentWell: item.wentWell,
    wasHard: item.wasHard,
    tryNext: item.tryNext,
    focusTaskIds: item.focusTaskIds,
    keepNewer: true,
    updatedAt: item.updatedAt,
  }
}

function upsertGuest(storage: ReflectionStorage, item: StoredReflection, stamp: DeviceStamp): boolean {
  const items = readGuestReflections(safeGet(storage)).filter((entry) => entry.weekStart !== item.weekStart)
  items.push(item)
  const stamps = reflectionStamps(storage)
  stamps.set(item.weekStart, stamp)
  return writeGuestReflections(storage, items, stamps).ok
}

function stampMap<T>(
  failed: ReadonlyArray<{ item: T; stamp: DeviceStamp }>,
  held: ReadonlyArray<{ item: T; stamp: DeviceStamp }>,
  skipped: ReadonlyArray<{ item: T; stamp: DeviceStamp }>,
  keyOf: (item: T) => string,
): Map<string, DeviceStamp> {
  const stamps = new Map<string, DeviceStamp>()
  for (const copy of [...failed, ...held, ...skipped]) stamps.set(keyOf(copy.item), copy.stamp)
  return stamps
}

function removeGuest(storage: ReflectionStorage, weekStart: string): void {
  const items = readGuestReflections(safeGet(storage)).filter((entry) => entry.weekStart !== weekStart)
  writeGuestReflections(storage, items)
}

function safeGet(storage: ReflectionStorage): string | null {
  try {
    return storage.getItem(GUEST_STORAGE_KEY)
  } catch {
    return null
  }
}

function sameStoredReflection(left: StoredReflection, right: StoredReflection): boolean {
  return left.updatedAt === right.updatedAt && sameReflectionContent(left, right)
}

function sameReflectionContent(
  device: { wentWell: string; wasHard: string; tryNext: string; focusTaskIds: readonly string[] },
  account: { wentWell: string | null; wasHard: string | null; tryNext: string | null; focusTaskIds: readonly string[] },
): boolean {
  const text = (value: string | null | undefined) => (value ?? '').trim()
  return (
    text(device.wentWell) === text(account.wentWell) &&
    text(device.wasHard) === text(account.wasHard) &&
    text(device.tryNext) === text(account.tryNext) &&
    device.focusTaskIds.length === account.focusTaskIds.length &&
    device.focusTaskIds.every((id, index) => id === account.focusTaskIds[index])
  )
}

function toStored(weekStart: string, form: FormFields, updatedAt: string): StoredReflection {
  return { weekStart, ...form, focusTaskIds: [...form.focusTaskIds], updatedAt }
}

function fieldsOf(reflection: ReflectionView): FormFields {
  return {
    wentWell: reflection.wentWell ?? '',
    wasHard: reflection.wasHard ?? '',
    tryNext: reflection.tryNext ?? '',
    focusTaskIds: [...reflection.focusTaskIds],
  }
}
