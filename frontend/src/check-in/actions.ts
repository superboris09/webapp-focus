import {
  GUEST_STAMP,
  joinImportNotes,
  mayImport,
  mergeAfterImport,
  rememberedDeviceUser,
  settleImports,
  stampForDeviceSave,
  visibleTo,
  type DeviceStamp,
} from '../device/deviceCopy'
import { checkInStamps, readGuestCheckIns, writeGuestCheckIns, type CheckInStorage } from './guestStore'
import {
  ACCOUNT_KEPT_ON_DEVICE,
  ACCOUNT_SAVE_FAILED,
  ACCOUNT_STORAGE_LABEL,
  DEVICE_SAVE_FAILED,
  GUEST_STORAGE_KEY,
  GUEST_STORAGE_LABEL,
  OFFLINE_STORAGE_LABEL,
  skipCheckIn,
  type CheckIn,
  type Mode,
} from './model'

export type SaveResult =
  | { ok: true; items: CheckIn[]; where: 'account' | 'device'; message: string }
  | { ok: false; items: CheckIn[]; held: CheckIn; message: string }

export async function persistCheckIn(input: {
  mode: Mode
  items: readonly CheckIn[]
  checkIn: CheckIn
  storage: CheckInStorage
  save: (checkIn: CheckIn) => Promise<{ ok: true; checkIn: CheckIn } | { ok: false; message: string }>
}): Promise<SaveResult> {
  if (input.mode !== 'student') {
    const stamp = stampForDeviceSave(input.storage, input.mode)
    if (!stamp) return { ok: false, items: [...input.items], held: input.checkIn, message: DEVICE_SAVE_FAILED }
    const next = upsertCheckIn(readStored(input.storage), stampedCheckIn(input.checkIn))
    const written = writeGuestCheckIns(input.storage, next, stampFor(input.storage, input.checkIn.id, stamp))
    if (!written.ok) {
      return { ok: false, items: [...input.items], held: input.checkIn, message: DEVICE_SAVE_FAILED }
    }
    return {
      ok: true,
      items: next,
      where: 'device',
      message: input.mode === 'offline' ? OFFLINE_STORAGE_LABEL : GUEST_STORAGE_LABEL,
    }
  }

  const saved = await input.save(input.checkIn)
  if (saved.ok) {
    const guest = readStored(input.storage).filter((item) => item.id !== saved.checkIn.id)
    if (guest.length !== readStored(input.storage).length) writeGuestCheckIns(input.storage, guest)
    return {
      ok: true,
      items: upsertCheckIn(input.items, saved.checkIn),
      where: 'account',
      message: ACCOUNT_STORAGE_LABEL,
    }
  }

  const stamp = stampForDeviceSave(input.storage, 'offline')
  if (!stamp) return { ok: false, items: [...input.items], held: input.checkIn, message: ACCOUNT_SAVE_FAILED }
  const next = upsertCheckIn(readStored(input.storage), stampedCheckIn(input.checkIn))
  const written = writeGuestCheckIns(input.storage, next, stampFor(input.storage, input.checkIn.id, stamp))
  if (!written.ok) {
    return { ok: false, items: [...input.items], held: input.checkIn, message: ACCOUNT_SAVE_FAILED }
  }
  return {
    ok: true,
    items: upsertCheckIn(input.items, input.checkIn),
    where: 'device',
    message: ACCOUNT_KEPT_ON_DEVICE,
  }
}

export async function importGuestCheckIns(
  items: readonly CheckIn[],
  save: (checkIn: CheckIn) => Promise<{ ok: true; checkIn: CheckIn; kept?: boolean } | { ok: false; message: string }>,
  scope?: { userId: string | null; stamps?: ReadonlyMap<string, DeviceStamp> },
): Promise<{
  importedIds: string[]
  failed: CheckIn[]
  held: CheckIn[]
  skipped: CheckIn[]
  stamps: Map<string, DeviceStamp>
}> {
  const userId = scope?.userId ?? null
  const settled = await settleImports({
    copies: items.map((item) => ({ item, stamp: scope?.stamps?.get(item.id) ?? GUEST_STAMP })),
    userId,
    save: async (item) => {
      const saved = await save(item)
      if (!saved.ok) return { ok: false }
      return { ok: true, kept: saved.kept === true }
    },
  })
  return {
    importedIds: settled.imported.map((item) => item.id),
    failed: settled.failed.map((copy) => copy.item),
    held: settled.held.map((copy) => copy.item),
    skipped: settled.skipped.map((copy) => copy.item),
    stamps: stampMap(settled.failed, settled.held, settled.skipped),
  }
}

export async function importStoredCheckIns(
  storage: CheckInStorage,
  save: (checkIn: CheckIn) => Promise<{ ok: true; checkIn: CheckIn; kept?: boolean } | { ok: false; message: string }>,
): Promise<{ note: string; problem: boolean; failed: number; held: number; imported: number }> {
  const before = readStored(storage)
  const result = await importGuestCheckIns(before, save, {
    userId: rememberedDeviceUser(storage),
    stamps: checkInStamps(storage),
  })
  const merged = mergeAfterImport({
    before,
    latest: readStored(storage),
    latestStamps: checkInStamps(storage),
    importedKeys: new Set(result.importedIds),
    heldStamps: result.stamps,
    keyOf: (item) => item.id,
    same: (left, right) => left.createdAt === right.createdAt && left.energy === right.energy && left.mood === right.mood && left.note === right.note && left.updatedAt === right.updatedAt,
  })
  const written = writeGuestCheckIns(storage, merged.items, merged.stamps)
  const waiting = !written.ok
    ? 'Brought some check-ins into your account, but this browser could not update the on-device copy.'
    : result.failed.length > 0
      ? 'Some check-ins could not be brought in. They are still saved only on this device.'
      : ''
  return {
    note: joinImportNotes(waiting, result.held.length > 0),
    problem: !written.ok || result.failed.length > 0,
    failed: result.failed.length,
    held: result.held.length,
    imported: result.importedIds.length,
  }
}

export function guestCheckIns(storage: CheckInStorage): CheckIn[] {
  const userId = rememberedDeviceUser(storage)
  const stamps = checkInStamps(storage)
  return readStored(storage).filter((item) => visibleTo(stamps.get(item.id) ?? GUEST_STAMP, userId))
}

export function pendingCheckInCount(storage: CheckInStorage): number {
  const userId = rememberedDeviceUser(storage)
  const stamps = checkInStamps(storage)
  return readStored(storage).filter((item) => mayImport(stamps.get(item.id) ?? GUEST_STAMP, userId)).length
}

/** Skipping does not write. Callers that skip should not call persistCheckIn. */
export function skipWithoutSaving(): { skipped: true; checkIn: null } {
  return skipCheckIn()
}

export function upsertCheckIn(items: readonly CheckIn[], checkIn: CheckIn): CheckIn[] {
  return [...items.filter((item) => item.id !== checkIn.id), checkIn].sort(byNewest)
}

function stampedCheckIn(checkIn: CheckIn): CheckIn {
  return checkIn.updatedAt ? checkIn : { ...checkIn, updatedAt: new Date().toISOString() }
}

function stampFor(storage: CheckInStorage, id: string, stamp: DeviceStamp): Map<string, DeviceStamp> {
  const stamps = checkInStamps(storage)
  stamps.set(id, stamp)
  return stamps
}

function stampMap(
  failed: ReadonlyArray<{ item: CheckIn; stamp: DeviceStamp }>,
  held: ReadonlyArray<{ item: CheckIn; stamp: DeviceStamp }>,
  skipped: ReadonlyArray<{ item: CheckIn; stamp: DeviceStamp }>,
): Map<string, DeviceStamp> {
  const stamps = new Map<string, DeviceStamp>()
  for (const copy of [...failed, ...held, ...skipped]) stamps.set(copy.item.id, copy.stamp)
  return stamps
}

function readStored(storage: CheckInStorage): CheckIn[] {
  try {
    return readGuestCheckIns(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

function byNewest(left: CheckIn, right: CheckIn): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0
}
