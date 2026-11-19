import { saveReflection } from './client'
import {
  readGuestReflection,
  readGuestReflections,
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
    const written = upsertGuest(input.storage, local)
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
  const written = upsertGuest(input.storage, local)
  if (!written) return { ok: false, message: saved.message }
  return { ok: true, where: 'device', message: OFFLINE_STORAGE_LABEL, reflection: local }
}

export async function importGuestReflections(
  items: readonly StoredReflection[],
  save: (item: StoredReflection) => Promise<{ ok: true } | { ok: false }>,
): Promise<{ imported: string[]; failed: StoredReflection[] }> {
  const imported: string[] = []
  const failed: StoredReflection[] = []
  for (const item of items) {
    const saved = await save(item)
    if (saved.ok) imported.push(item.weekStart)
    else failed.push(item)
  }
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

function upsertGuest(storage: ReflectionStorage, item: StoredReflection): boolean {
  const items = readGuestReflections(safeGet(storage)).filter((entry) => entry.weekStart !== item.weekStart)
  items.push(item)
  return writeGuestReflections(storage, items).ok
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
