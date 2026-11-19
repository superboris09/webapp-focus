import { readGuestCheckIns, writeGuestCheckIns, type CheckInStorage } from './guestStore'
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
    const next = upsertCheckIn(readStored(input.storage), input.checkIn)
    const written = writeGuestCheckIns(input.storage, next)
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

  const next = upsertCheckIn(readStored(input.storage), input.checkIn)
  const written = writeGuestCheckIns(input.storage, next)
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
  save: (checkIn: CheckIn) => Promise<{ ok: true; checkIn: CheckIn } | { ok: false; message: string }>,
): Promise<{ importedIds: string[]; failed: CheckIn[] }> {
  const importedIds: string[] = []
  const failed: CheckIn[] = []
  for (const item of items) {
    const saved = await save(item)
    if (saved.ok) importedIds.push(item.id)
    else failed.push(item)
  }
  return { importedIds, failed }
}

export function guestCheckIns(storage: CheckInStorage): CheckIn[] {
  try {
    return readGuestCheckIns(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}

/** Skipping does not write. Callers that skip should not call persistCheckIn. */
export function skipWithoutSaving(): { skipped: true; checkIn: null } {
  return skipCheckIn()
}

export function upsertCheckIn(items: readonly CheckIn[], checkIn: CheckIn): CheckIn[] {
  return [...items.filter((item) => item.id !== checkIn.id), checkIn].sort(byNewest)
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
