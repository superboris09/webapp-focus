import { t } from '../i18n/translate'
import { ownerForSave, sameOwner, visibleTo, type CopyOwner, type Viewer } from '../device/owner'
import {
  QUEUE_STORAGE_KEY,
  copiesToFlush,
  copiesToImport,
  loadDeviceCopies,
  newDeviceCopy,
  runDeviceQueue,
  upsertDeviceCopy,
  writeDeviceCopies,
  type DeviceCopy,
  type PhoneCheckInBody,
  type PhonePostResult,
  type QueueStorage,
} from './deviceQueue'
import { readGuestCheckIns, type CheckInStorage } from './guestStore'
import {
  GUEST_STORAGE_KEY,
  skipCheckIn,
  storageLabel,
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
  userId?: string | null
  save: (checkIn: CheckIn) => Promise<{ ok: true; checkIn: CheckIn } | { ok: false; message: string }>
}): Promise<SaveResult> {
  const owner = ownerForSave(input.mode, input.userId ?? null)
  if (!owner) {
    return { ok: false, items: [...input.items], held: input.checkIn, message: t('checkIn.deviceSaveFailed') }
  }

  if (input.mode !== 'student') {
    const known = knownBase(input.items, input.checkIn)
    const stored = storeCopy(input.storage, deviceKey(owner), newDeviceCopy(input.checkIn, owner, known, new Date().toISOString()))
    if (!stored) return { ok: false, items: [...input.items], held: input.checkIn, message: t('checkIn.deviceSaveFailed') }
    return {
      ok: true,
      items: upsertCheckIn(
        visibleCheckIns(input.storage, owner.kind === 'account' ? owner.id : 'guest'),
        input.checkIn,
      ),
      where: 'device',
      message: storageLabel(input.mode === 'offline' ? 'offline' : 'guest'),
    }
  }

  const parked = parkedCopy(input.storage, input.checkIn.id, owner)
  if (parked) {
    const accountRow = parked.park?.reason === 'changed' ? parked.park.item : null
    return {
      ok: true,
      items: accountRow ? upsertCheckIn(input.items, accountRow) : [...input.items],
      where: 'account',
      message: storageLabel('student'),
    }
  }

  const saved = await input.save(input.checkIn)
  if (saved.ok) {
    dropCopy(input.storage, GUEST_STORAGE_KEY, saved.checkIn.id, owner)
    dropCopy(input.storage, QUEUE_STORAGE_KEY, saved.checkIn.id, owner)
    return {
      ok: true,
      items: upsertCheckIn(input.items, saved.checkIn),
      where: 'account',
      message: storageLabel('student'),
    }
  }

  const known = knownBase(input.items, input.checkIn)
  const stored = storeCopy(input.storage, QUEUE_STORAGE_KEY, newDeviceCopy(input.checkIn, owner, known, new Date().toISOString()))
  if (!stored) return { ok: false, items: [...input.items], held: input.checkIn, message: t('checkIn.accountSaveFailed') }
  return {
    ok: true,
    items: upsertCheckIn(input.items, input.checkIn),
    where: 'device',
    message: t('checkIn.accountKeptOnDevice'),
  }
}

export async function flushAccountCheckIns(input: {
  storage: QueueStorage
  userId: string | null
  now: number
  sentAt: () => string
  newId: () => string
  post: (body: PhoneCheckInBody) => Promise<PhonePostResult>
}): Promise<{ ok: true; saved: CheckIn[] } | { ok: false; saved: CheckIn[] }> {
  const result = await runDeviceQueue({
    storage: input.storage,
    key: QUEUE_STORAGE_KEY,
    select: (copies) => copiesToFlush(copies, input.userId, input.now),
    now: input.now,
    sentAt: input.sentAt,
    newId: input.newId,
    post: input.post,
  })
  if (!result.ok) return { ok: false, saved: result.saved }
  return { ok: true, saved: result.saved }
}

/**
 * Guest copies join an account only from this call.
 * Each one is sent as a phone copy. A refusal is parked and the rest still go.
 */
export async function importGuestCheckIns(input: {
  storage: QueueStorage
  userId: string
  now: number
  sentAt: () => string
  newId: () => string
  post: (body: PhoneCheckInBody) => Promise<PhonePostResult>
}): Promise<{ ok: true; importedIds: string[]; remaining: DeviceCopy[] } | { ok: false; importedIds: string[] }> {
  const result = await runDeviceQueue({
    storage: input.storage,
    key: GUEST_STORAGE_KEY,
    select: (copies) => copiesToImport(copies, input.now),
    now: input.now,
    sentAt: input.sentAt,
    newId: input.newId,
    post: input.post,
  })
  if (!result.ok) return { ok: false, importedIds: result.saved.map((item) => item.id) }
  return { ok: true, importedIds: result.saved.map((item) => item.id), remaining: result.remaining }
}

export function visibleCheckIns(storage: QueueStorage, viewer: Viewer): CheckIn[] {
  const guest = loadDeviceCopies(storage, GUEST_STORAGE_KEY)
  const queued = loadDeviceCopies(storage, QUEUE_STORAGE_KEY)
  return [...guest, ...queued]
    .filter((copy) => visibleTo(copy.owner, viewer))
    .map((copy) => copy.checkIn)
    .sort(byNewest)
}

export function pendingGuestCount(storage: QueueStorage, now: number): number {
  return copiesToImport(loadDeviceCopies(storage, GUEST_STORAGE_KEY), now).length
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

/** A held check-in is shown only when the account does not already have that id. The server row always wins. */
export function mergeHeldCheckIns(server: readonly CheckIn[], held: readonly CheckIn[]): CheckIn[] {
  const serverIds = new Set(server.map((item) => item.id))
  return [...server, ...held.filter((item) => !serverIds.has(item.id))].sort(byNewest)
}

function deviceKey(owner: CopyOwner): string {
  return owner.kind === 'account' ? QUEUE_STORAGE_KEY : GUEST_STORAGE_KEY
}

function knownBase(items: readonly CheckIn[], checkIn: CheckIn): string | null {
  return realTime(checkIn.updatedAt) ?? realTime(items.find((item) => item.id === checkIn.id)?.updatedAt)
}

function storeCopy(storage: QueueStorage, key: string, copy: DeviceCopy): boolean {
  const existing = loadDeviceCopies(storage, key)
  const prior = existing.find((item) => item.checkIn.id === copy.checkIn.id && sameOwner(item.owner, copy.owner))
  const next = copy.baseUpdatedAt ? copy : { ...copy, baseUpdatedAt: prior?.baseUpdatedAt ?? null }
  return writeDeviceCopies(storage, key, upsertDeviceCopy(existing, next)).ok
}

function parkedCopy(storage: QueueStorage, id: string, owner: CopyOwner): DeviceCopy | null {
  return (
    loadDeviceCopies(storage, QUEUE_STORAGE_KEY).find(
      (copy) => copy.checkIn.id === id && copy.status === 'parked' && sameOwner(copy.owner, owner),
    ) ?? null
  )
}

function dropCopy(storage: QueueStorage, key: string, id: string, owner: CopyOwner): void {
  const existing = loadDeviceCopies(storage, key)
  const next = existing.filter((copy) => !(copy.checkIn.id === id && sameOwner(copy.owner, owner)))
  if (next.length !== existing.length) writeDeviceCopies(storage, key, next)
}

function realTime(value: string | undefined): string | null {
  if (!value) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}

function byNewest(left: CheckIn, right: CheckIn): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0
}
