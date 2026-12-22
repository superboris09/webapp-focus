import { mayExplicitlyImport, ownerForSave } from '../device/owner'
import { clearGuestSettings, readOwnedSettings, writeGuestSettings, type SettingsStorage } from './guestStore'
import {
  deviceSaveFailedLabel,
  guestShouldReplace,
  storageLabel,
  type Settings,
  type StoredSettings,
} from './model'

export async function persistSettings(input: {
  mode: 'student' | 'guest' | 'offline'
  settings: Settings
  storage: SettingsStorage
  userId?: string | null
  save: (settings: Settings) => Promise<{ ok: true; settings: StoredSettings } | { ok: false }>
}): Promise<{ ok: boolean; settings: Settings; label: string }> {
  const owner = ownerForSave(input.mode, input.userId ?? null)
  const stamped = { ...input.settings, updatedAt: input.settings.updatedAt ?? new Date().toISOString() }
  if (!owner) return { ok: false, settings: input.settings, label: deviceSaveFailedLabel() }
  if (input.mode === 'student') {
    const saved = await input.save(stamped)
    if (saved.ok) {
      clearGuestSettings(input.storage, owner)
      return { ok: true, settings: saved.settings, label: storageLabel('student') }
    }
    const written = writeGuestSettings(input.storage, stamped, owner)
    if (!written.ok) return { ok: false, settings: input.settings, label: deviceSaveFailedLabel() }
    return { ok: true, settings: stamped, label: storageLabel('offline') }
  }

  const written = writeGuestSettings(input.storage, stamped, owner)
  if (!written.ok) return { ok: false, settings: input.settings, label: deviceSaveFailedLabel() }
  return { ok: true, settings: stamped, label: storageLabel(input.mode) }
}

/** Tries the account once, and once more if that try does not answer. The waiting copy stays either way. */
export async function loadSettingsForImport<T extends { ok: boolean }>(
  read: () => Promise<T>,
): Promise<T> {
  const first = await read()
  if (first.ok) return first
  return read()
}

export function settingsWaitingToImport(storage: SettingsStorage): boolean {
  return readOwnedSettings(storage).some((copy) => mayExplicitlyImport(copy.owner))
}

/** Guest and unlabeled heads-up settings join an account only from this call. */
export async function bringInSettings(
  storage: SettingsStorage,
  server: StoredSettings,
  save: (settings: Settings) => Promise<{ ok: true; settings: StoredSettings } | { ok: false }>,
): Promise<{ imported: boolean; settings: Settings; waiting: boolean }> {
  let current = server
  let imported = false
  for (const copy of readOwnedSettings(storage)) {
    if (!mayExplicitlyImport(copy.owner) || !copy.owner) continue
    const result = await importGuestSettings(copy.settings, current, save)
    if (!result.keepGuest) clearGuestSettings(storage, copy.owner)
    if (!result.imported) continue
    current = { ...result.settings, stored: true }
    imported = true
  }
  return { imported, settings: current, waiting: settingsWaitingToImport(storage) }
}

export async function importGuestSettings(
  guest: Settings | null,
  server: StoredSettings,
  save: (settings: Settings) => Promise<{ ok: true; settings: StoredSettings } | { ok: false }>,
): Promise<{ imported: boolean; settings: Settings; keepGuest: boolean }> {
  if (!guest || !guestShouldReplace(guest, server)) {
    return { imported: false, settings: server, keepGuest: false }
  }
  const saved = await save(guest)
  if (!saved.ok) return { imported: false, settings: guest, keepGuest: true }
  return { imported: true, settings: saved.settings, keepGuest: false }
}
