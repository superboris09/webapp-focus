import {
  mayExplicitlyImport,
  mayFlushTo,
  ownerField,
  ownerOnRecord,
  sameOwner,
  type CopyOwner,
} from '../device/owner'
import { isEnergy, isMood, type CheckIn, type Energy, type Mood } from './model'

export const QUEUE_STORAGE_KEY = 'focus.check-in.queue'

const RETRY_BASE_MS = 1000
const RETRY_CAP_STEPS = 5

export type PhoneCheckInBody = {
  id: string
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string
  updatedAt: string
  sentAt: string
  baseUpdatedAt: string | null
}

export type ParkedCopy =
  | { reason: 'changed'; item: CheckIn }
  | { reason: 'conflict' }
  | { reason: 'invalid' }

export type DeviceCopy = {
  checkIn: CheckIn
  owner: CopyOwner | null
  baseUpdatedAt: string | null
  /** When this device last changed the words. This is not the account version. */
  editedAt: string | null
  status: 'pending' | 'parked'
  park: ParkedCopy | null
  attempts: number
  nextAttemptAt: string | null
  conflictRetried: boolean
}

export type PhonePostResult =
  | { ok: true; checkIn: CheckIn }
  | { ok: false; status: number; code: string | null; item: CheckIn | null }

export type QueueStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/**
 * A device, queue, or guest-import save is a phone copy.
 * It always names the account version it was based on. A create has no version yet, so that field is null.
 * sentAt is the time of this attempt, passed in by the caller so each try can read a fresh clock.
 */
export function phoneCopyBody(
  checkIn: CheckIn,
  baseUpdatedAt: string | null,
  sentAt: string,
  editedAt: string | null,
): PhoneCheckInBody {
  return {
    id: checkIn.id,
    energy: checkIn.energy,
    mood: checkIn.mood,
    note: checkIn.note,
    createdAt: checkIn.createdAt,
    updatedAt: realTime(editedAt) ?? realTime(checkIn.createdAt) ?? sentAt,
    sentAt,
    baseUpdatedAt,
  }
}

export function liveCheckInBody(checkIn: CheckIn): {
  id: string
  energy: Energy
  mood: Mood | null
  note: string | null
  createdAt: string
} {
  return {
    id: checkIn.id,
    energy: checkIn.energy,
    mood: checkIn.mood,
    note: checkIn.note,
    createdAt: checkIn.createdAt,
    ...(checkIn.moduleId || checkIn.taskId ? { moduleId: checkIn.moduleId ?? null, taskId: checkIn.taskId ?? null } : {}),
  }
}

/** Keep-mine sends the parked words again, based on the account version that came back with the refusal. */
export function keepMine(copy: DeviceCopy): DeviceCopy | null {
  if (copy.status !== 'parked' || copy.park?.reason !== 'changed') return null
  const base = realTime(copy.park.item.updatedAt)
  if (!base) return null
  return {
    ...copy,
    status: 'pending',
    baseUpdatedAt: base,
    park: null,
    attempts: 0,
    nextAttemptAt: null,
    conflictRetried: false,
  }
}

export function retryDelayMs(attemptsAfterFailure: number): number {
  const step = Math.min(Math.max(attemptsAfterFailure, 1), RETRY_CAP_STEPS)
  return RETRY_BASE_MS * 2 ** (step - 1)
}

export function isDue(copy: DeviceCopy, now: number): boolean {
  if (copy.status !== 'pending') return false
  if (!copy.nextAttemptAt) return true
  const at = Date.parse(copy.nextAttemptAt)
  return !Number.isFinite(at) || at <= now
}

export function copiesToFlush(copies: readonly DeviceCopy[], userId: string | null, now: number): DeviceCopy[] {
  return copies.filter((copy) => mayFlushTo(copy.owner, userId) && isDue(copy, now))
}

export function copiesToImport(copies: readonly DeviceCopy[], now: number): DeviceCopy[] {
  return copies.filter((copy) => mayExplicitlyImport(copy.owner) && isDue(copy, now))
}

export function rememberBase(checkIn: CheckIn): CheckIn {
  const updatedAt = realTime(checkIn.updatedAt)
  if (!updatedAt) return checkIn
  return { ...checkIn, updatedAt }
}

/**
 * Sends each due copy. A parked refusal stays in the list and the loop moves on.
 * A foreign id is given a new id and tried once more in this pass. A bad request is parked.
 * A network failure or a server error waits, and the next pass reads sentAt again.
 */
export async function deliverDeviceCopies(input: {
  copies: readonly DeviceCopy[]
  now: number
  sentAt: () => string
  newId: () => string
  post: (body: PhoneCheckInBody) => Promise<PhonePostResult>
}): Promise<{ remaining: DeviceCopy[]; saved: CheckIn[] }> {
  const remaining: DeviceCopy[] = []
  const saved: CheckIn[] = []
  for (let index = 0; index < input.copies.length; index += 1) {
    const copy = input.copies[index]
    if (!copy) continue
    const outcome = await sendOne(copy, input)
    if (outcome.pause) {
      remaining.push(outcome.keep ?? copy, ...input.copies.slice(index + 1))
      return { remaining, saved }
    }
    if (outcome.saved) saved.push(outcome.saved)
    if (outcome.keep) remaining.push(outcome.keep)
  }
  return { remaining, saved }
}

export function readDeviceCopies(raw: string | null): DeviceCopy[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const copies: DeviceCopy[] = []
  for (const entry of parsed) {
    const copy = parseDeviceCopy(entry)
    if (copy) copies.push(copy)
  }
  return copies
}

export function writeDeviceCopies(
  storage: QueueStorage,
  key: string,
  copies: readonly DeviceCopy[],
): { ok: true } | { ok: false } {
  try {
    if (copies.length === 0) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(copies.map(toStored)))
    return { ok: true }
  } catch {
    return { ok: false }
  }
}

export function loadDeviceCopies(storage: QueueStorage, key: string): DeviceCopy[] {
  try {
    return readDeviceCopies(storage.getItem(key))
  } catch {
    return []
  }
}

export function upsertDeviceCopy(copies: readonly DeviceCopy[], next: DeviceCopy): DeviceCopy[] {
  return [...copies.filter((copy) => !sameCopy(copy, next)), next]
}

export function newDeviceCopy(
  checkIn: CheckIn,
  owner: CopyOwner,
  baseUpdatedAt: string | null,
  editedAt: string | null = null,
): DeviceCopy {
  return {
    checkIn,
    owner,
    baseUpdatedAt,
    editedAt: realTime(editedAt) ?? realTime(checkIn.createdAt),
    status: 'pending',
    park: null,
    attempts: 0,
    nextAttemptAt: null,
    conflictRetried: false,
  }
}

export async function runDeviceQueue(input: {
  storage: QueueStorage
  key: string
  select: (copies: readonly DeviceCopy[]) => DeviceCopy[]
  now: number
  sentAt: () => string
  newId: () => string
  post: (body: PhoneCheckInBody) => Promise<PhonePostResult>
}): Promise<{ ok: true; saved: CheckIn[]; remaining: DeviceCopy[] } | { ok: false; saved: CheckIn[] }> {
  const all = loadDeviceCopies(input.storage, input.key)
  const selected = input.select(all)
  const selectedKeys = new Set(selected.map(copyKey))
  const others = all.filter((copy) => !selectedKeys.has(copyKey(copy)))
  const delivered = await deliverDeviceCopies({
    copies: selected,
    now: input.now,
    sentAt: input.sentAt,
    newId: input.newId,
    post: input.post,
  })
  const written = writeDeviceCopies(input.storage, input.key, [...others, ...delivered.remaining])
  if (!written.ok) return { ok: false, saved: delivered.saved }
  return { ok: true, saved: delivered.saved, remaining: delivered.remaining }
}

function sameCopy(left: DeviceCopy, right: DeviceCopy): boolean {
  return left.checkIn.id === right.checkIn.id && sameOwner(left.owner, right.owner)
}

function copyKey(copy: DeviceCopy): string {
  const owner = copy.owner ? ownerField(copy.owner) : 'unknown'
  return `${owner}:${copy.checkIn.id}`
}

async function sendOne(
  copy: DeviceCopy,
  input: {
    now: number
    sentAt: () => string
    newId: () => string
    post: (body: PhoneCheckInBody) => Promise<PhonePostResult>
  },
): Promise<{ saved: CheckIn | null; keep: DeviceCopy | null; pause?: boolean }> {
  const first = await input.post(phoneCopyBody(copy.checkIn, baseFor(copy), input.sentAt(), copy.editedAt))
  if (first.ok) return { saved: rememberBase(first.checkIn), keep: null }
  if (first.status === 401) return { saved: null, keep: copy, pause: true }
  if (first.status === 409 && first.code === 'conflict' && !copy.conflictRetried) {
    const reissued: DeviceCopy = {
      ...copy,
      checkIn: { ...copy.checkIn, id: input.newId() },
      baseUpdatedAt: null,
      conflictRetried: true,
    }
    const second = await input.post(phoneCopyBody(reissued.checkIn, null, input.sentAt(), reissued.editedAt))
    if (second.ok) return { saved: rememberBase(second.checkIn), keep: null }
    if (second.status === 401) return { saved: null, keep: reissued, pause: true }
    return { saved: null, keep: settleFailure(reissued, second, input.now) }
  }
  return { saved: null, keep: settleFailure(copy, first, input.now) }
}

function settleFailure(copy: DeviceCopy, result: Exclude<PhonePostResult, { ok: true }>, now: number): DeviceCopy {
  if (result.status === 409 && result.code === 'changed') {
    if (!result.item) return { ...copy, status: 'parked', park: { reason: 'invalid' }, nextAttemptAt: null }
    return { ...copy, status: 'parked', park: { reason: 'changed', item: result.item }, nextAttemptAt: null }
  }
  if (result.status === 409 && result.code === 'conflict') {
    return { ...copy, status: 'parked', park: { reason: 'conflict' }, nextAttemptAt: null }
  }
  if (result.status === 409) {
    return { ...copy, status: 'parked', park: { reason: 'invalid' }, nextAttemptAt: null }
  }
  if (result.status === 400 || (result.status >= 400 && result.status < 500 && result.status !== 401)) {
    return { ...copy, status: 'parked', park: { reason: 'invalid' }, nextAttemptAt: null }
  }
  const attempts = copy.attempts + 1
  return {
    ...copy,
    status: 'pending',
    park: null,
    attempts,
    nextAttemptAt: new Date(now + retryDelayMs(attempts)).toISOString(),
  }
}

function parseDeviceCopy(value: unknown): DeviceCopy | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const checkIn = parseStoredCheckIn(record)
  if (!checkIn) return null
  const owner = ownerOnRecord(record)
  const park = parsePark(record.park)
  const status = record.delivery === 'parked' || park ? 'parked' : 'pending'
  const attempts = typeof record.attempts === 'number' && Number.isFinite(record.attempts) && record.attempts > 0 ? Math.floor(record.attempts) : 0
  const nextAttemptAt = typeof record.nextAttemptAt === 'string' && record.nextAttemptAt.length > 0 ? record.nextAttemptAt : null
  return {
    checkIn,
    owner,
    baseUpdatedAt: realTime(record.baseUpdatedAt),
    editedAt: realTime(record.editedAt),
    status: status === 'parked' && !park ? 'parked' : status,
    park: park ?? (status === 'parked' ? { reason: 'invalid' } : null),
    attempts,
    nextAttemptAt,
    conflictRetried: record.conflictRetried === true,
  }
}

function parsePark(value: unknown): ParkedCopy | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record.reason === 'changed') {
    const item = parseStoredCheckIn(record.item)
    if (!item) return null
    return { reason: 'changed', item }
  }
  if (record.reason === 'conflict') return { reason: 'conflict' }
  if (record.reason === 'invalid') return { reason: 'invalid' }
  return null
}

function parseStoredCheckIn(value: unknown): CheckIn | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return null
  if (!isEnergy(record.energy)) return null
  if (typeof record.createdAt !== 'string' || record.createdAt.length === 0) return null
  if (record.mood !== null && record.mood !== undefined && !isMood(record.mood)) return null
  if (record.note !== null && record.note !== undefined && typeof record.note !== 'string') return null
  const note = typeof record.note === 'string' ? record.note.trim() : ''
  const updatedAt = realTime(record.updatedAt)
  return {
    id: record.id,
    energy: record.energy,
    mood: isMood(record.mood) ? record.mood : null,
    note: note.length > 0 ? note : null,
    createdAt: record.createdAt,
    ...(updatedAt ? { updatedAt } : {}),
  }
}

function baseFor(copy: DeviceCopy): string | null {
  if (copy.owner?.kind === 'legacy') return null
  return copy.baseUpdatedAt
}

function toStored(copy: DeviceCopy): Record<string, unknown> {
  return {
    ...copy.checkIn,
    deviceOwner: copy.owner ? ownerField(copy.owner) : null,
    baseUpdatedAt: copy.baseUpdatedAt,
    editedAt: copy.editedAt,
    delivery: copy.status,
    park: copy.park,
    attempts: copy.attempts,
    nextAttemptAt: copy.nextAttemptAt,
    conflictRetried: copy.conflictRetried,
  }
}

function realTime(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}
