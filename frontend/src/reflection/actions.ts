import { t } from '../i18n/translate'
import { mayExplicitlyImport, ownerField, ownerForSave, ownerOnRecord, sameOwner, type CopyOwner } from '../device/owner'
import { saveReflection } from './client'
import {
  readGuestReflection,
  readGuestReflections,
  readOwnedReflections,
  writeGuestReflections,
  type OwnedReflection,
  type ReflectionStorage,
  type StoredReflection,
} from './guestStore'
import {
  GUEST_STORAGE_KEY,
  type FormFields,
} from './present'
import type { ReflectionView } from './domain'

export type SaveResult =
  | { ok: true; where: 'account' | 'device'; message: string; reflection: StoredReflection }
  | { ok: false; message: string }

/** The week form is not saved until the week has finished loading. */
export function reflectionCanSave(phase: 'loading' | 'ready'): boolean {
  return phase === 'ready'
}

export async function persistReflection(input: {
  mode: 'student' | 'guest' | 'offline'
  weekStart: string
  timeZone: string
  form: FormFields
  storage: ReflectionStorage
  nowIso: string
  userId?: string | null
}): Promise<SaveResult> {
  const owner = ownerForSave(input.mode, input.userId ?? null)
  const local = toStored(input.weekStart, input.form, input.nowIso, owner)
  if (input.mode !== 'student') {
    if (!owner) return { ok: false, message: t('reflection.deviceSaveFailed') }
    const written = upsertGuest(input.storage, local, owner)
    if (!written) return { ok: false, message: t('reflection.deviceSaveFailed') }
    return {
      ok: true,
      where: 'device',
      message: input.mode === 'offline' ? t('reflection.offlineStorage') : t('reflection.guestStorage'),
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
    if (owner) removeGuest(input.storage, input.weekStart, owner)
    return {
      ok: true,
      where: 'account',
      message: t('reflection.accountStorage'),
      reflection: toStored(input.weekStart, fieldsOf(saved.reflection), saved.reflection.updatedAt, null),
    }
  }
  if (!owner) return { ok: false, message: saved.message }
  const written = upsertGuest(input.storage, local, owner)
  if (!written) return { ok: false, message: saved.message }
  return { ok: true, where: 'device', message: t('reflection.offlineStorage'), reflection: local }
}

export function importableReflections(storage: ReflectionStorage): StoredReflection[] {
  return readOwned(storage)
    .filter((entry) => mayExplicitlyImport(entry.owner))
    .map((entry) => entry.item)
}

/** Guest and unlabeled reflections join an account only from this call. */
export async function bringInReflections(
  storage: ReflectionStorage,
  save: (item: StoredReflection) => Promise<{ ok: true } | { ok: false }>,
): Promise<{ imported: string[]; failed: StoredReflection[] }> {
  const result = await importGuestReflections(importableReflections(storage), save)
  const failedWeeks = new Set(result.failed.map((item) => item.weekStart))
  const next = readOwned(storage).filter((entry) => {
    if (!mayExplicitlyImport(entry.owner)) return true
    return failedWeeks.has(entry.item.weekStart)
  })
  writeOwned(storage, next)
  return result
}

/**
 * Runs an import once per account. A failure is dropped from the cache so the next open can try again.
 * A success stays cached so the same page does not send it twice.
 */
export function cachedImport(
  cache: Map<string, Promise<string>>,
  userId: string,
  run: () => Promise<string>,
): Promise<string> {
  const existing = cache.get(userId)
  if (existing) return existing
  const promise = run().then((note) => {
    if (note) cache.delete(userId)
    return note
  })
  cache.set(userId, promise)
  return promise
}

export async function importGuestReflections(
  items: readonly StoredReflection[],
  save: (item: StoredReflection) => Promise<{ ok: true } | { ok: false }>,
): Promise<{ imported: string[]; failed: StoredReflection[] }> {
  const imported: string[] = []
  const failed: StoredReflection[] = []
  for (const item of items) {
    const owner = ownerOnRecord(item)
    if (!mayExplicitlyImport(owner)) continue
    const saved = await save(item)
    if (saved.ok) imported.push(item.weekStart)
    else failed.push(item)
  }
  return { imported, failed }
}

/** Copies this account already made on the device. Guest copies are not included. */
export async function syncAccountReflections(
  storage: ReflectionStorage,
  userId: string,
  save: (item: StoredReflection) => Promise<{ ok: true } | { ok: false; status?: number }>,
): Promise<{ imported: string[]; failed: StoredReflection[] }> {
  const owned = readOwned(storage).filter((entry) => entry.owner?.kind === 'account' && entry.owner.id === userId)
  const imported: string[] = []
  const failed: StoredReflection[] = []
  for (let index = 0; index < owned.length; index += 1) {
    const entry = owned[index]
    if (!entry) continue
    const saved = await save(entry.item)
    if (!saved.ok && saved.status === 401) {
      failed.push(...owned.slice(index).map((item) => item.item))
      break
    }
    if (saved.ok) imported.push(entry.item.weekStart)
    else failed.push(entry.item)
  }
  const failedKeys = new Set(failed.map((item) => item.weekStart))
  const next = readOwned(storage).filter((entry) => {
    if (!(entry.owner?.kind === 'account' && entry.owner.id === userId)) return true
    return failedKeys.has(entry.item.weekStart)
  })
  writeOwned(storage, next)
  return { imported, failed }
}

export function guestReflection(storage: ReflectionStorage, weekStart: string): StoredReflection | null {
  return readGuestReflection(storage, weekStart)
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

function upsertGuest(storage: ReflectionStorage, item: StoredReflection, owner: CopyOwner): boolean {
  const all = readOwned(storage)
  const legacy = owner.kind === 'guest'
    ? all.find((entry) => entry.owner?.kind === 'legacy' && entry.item.weekStart === item.weekStart)
    : undefined
  if (legacy) {
    const kept = all.filter((entry) => entry !== legacy)
    return writeOwned(storage, [...kept, { item, owner: legacy.owner }])
  }
  const kept = all.filter((entry) => !(entry.item.weekStart === item.weekStart && sameOwner(entry.owner, owner)))
  return writeOwned(storage, [...kept, { item, owner }])
}

function removeGuest(storage: ReflectionStorage, weekStart: string, owner: CopyOwner): void {
  const kept = readOwned(storage).filter((entry) => !(entry.item.weekStart === weekStart && sameOwner(entry.owner, owner)))
  writeOwned(storage, kept)
}

function readOwned(storage: ReflectionStorage): OwnedReflection[] {
  return readOwnedReflections(safeGet(storage))
}

function writeOwned(storage: ReflectionStorage, entries: readonly OwnedReflection[]): boolean {
  const items = entries.map((entry) => {
    const deviceOwner = entry.owner ? ownerField(entry.owner) : null
    return { ...entry.item, deviceOwner }
  })
  return writeGuestReflections(storage, items as StoredReflection[]).ok
}

function safeGet(storage: ReflectionStorage): string | null {
  try {
    return storage.getItem(GUEST_STORAGE_KEY)
  } catch {
    return null
  }
}

function toStored(weekStart: string, form: FormFields, updatedAt: string, owner: CopyOwner | null): StoredReflection {
  return {
    weekStart,
    ...form,
    focusTaskIds: [...form.focusTaskIds],
    updatedAt,
    ...(owner ? { deviceOwner: ownerField(owner) } : {}),
  }
}

function fieldsOf(reflection: ReflectionView): FormFields {
  return {
    wentWell: reflection.wentWell ?? '',
    wasHard: reflection.wasHard ?? '',
    tryNext: reflection.tryNext ?? '',
    focusTaskIds: [...reflection.focusTaskIds],
  }
}
