import { ownerForSave } from '../device/owner'
import { clearGuestSettings, writeGuestSettings, type SettingsStorage } from './guestStore'
import {
  DEVICE_SAVE_FAILED,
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
  if (!owner) return { ok: false, settings: input.settings, label: DEVICE_SAVE_FAILED }
  if (input.mode === 'student') {
    const saved = await input.save(stamped)
    if (saved.ok) {
      clearGuestSettings(input.storage, owner)
      return { ok: true, settings: saved.settings, label: storageLabel('student') }
    }
    const written = writeGuestSettings(input.storage, stamped, owner)
    if (!written.ok) return { ok: false, settings: input.settings, label: DEVICE_SAVE_FAILED }
    return { ok: true, settings: stamped, label: storageLabel('offline') }
  }

  const written = writeGuestSettings(input.storage, stamped, owner)
  if (!written.ok) return { ok: false, settings: input.settings, label: DEVICE_SAVE_FAILED }
  return { ok: true, settings: stamped, label: storageLabel(input.mode) }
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
