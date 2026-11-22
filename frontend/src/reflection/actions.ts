import {
  GUEST_STAMP,
  joinImportNotes,
  ownerStamp,
  rememberedDeviceUser,
  settleImports,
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
    const written = upsertGuest(input.storage, local, input.mode === 'guest' ? GUEST_STAMP : ownerStamp(rememberedDeviceUser(input.storage)))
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
  const written = upsertGuest(input.storage, local, ownerStamp(rememberedDeviceUser(input.storage)))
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

/** Reads every device reflection, offers the eligible ones to this account, and writes back whatever was not stored. */
export async function importStoredReflections(
  storage: ReflectionStorage,
  save: (item: StoredReflection) => Promise<{ ok: true; kept?: boolean } | { ok: false }>,
): Promise<{ note: string }> {
  const items = guestReflections(storage)
  const result = await importGuestReflections(items, save, {
    userId: rememberedDeviceUser(storage),
    stamps: reflectionStamps(storage),
  })
  const remain = [...result.failed, ...result.held, ...result.skipped]
  const written = writeGuestReflections(storage, remain, result.stamps)
  const waiting =
    !written.ok || result.failed.length > 0
      ? 'Some reflections saved on this device are still waiting to join your account.'
      : ''
  return { note: joinImportNotes(waiting, result.held.length > 0) }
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
