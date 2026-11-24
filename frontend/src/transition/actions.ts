import {
  GUEST_STAMP,
  NEWER_KEPT_NOTE,
  planImport,
  rememberedDeviceUser,
  stampForDeviceSave,
  type DeviceStamp,
} from '../device/deviceCopy'
import { clearGuestSettings, readSettingsCopy, writeGuestSettings, type SettingsStorage } from './guestStore'
import {
  DEVICE_SAVE_FAILED,
  storageLabel,
  type Settings,
  type StoredSettings,
} from './model'

export async function persistSettings(input: {
  mode: 'student' | 'guest' | 'offline'
  settings: Settings
  storage: SettingsStorage
  save: (settings: Settings) => Promise<{ ok: true; settings: StoredSettings } | { ok: false }>
}): Promise<{ ok: boolean; settings: Settings; label: string }> {
  const stamped = { ...input.settings, updatedAt: input.settings.updatedAt ?? new Date().toISOString() }
  const stamp = stampForDeviceSave(input.storage, input.mode)
  if (!stamp) return { ok: false, settings: input.settings, label: DEVICE_SAVE_FAILED }
  if (input.mode === 'student') {
    const saved = await input.save(stamped)
    if (saved.ok) {
      clearGuestSettings(input.storage)
      return { ok: true, settings: saved.settings, label: storageLabel('student') }
    }
    const written = writeGuestSettings(input.storage, stamped, stamp)
    if (!written.ok) return { ok: false, settings: input.settings, label: DEVICE_SAVE_FAILED }
    return { ok: true, settings: stamped, label: storageLabel('offline') }
  }

  const written = writeGuestSettings(input.storage, stamped, stamp)
  if (!written.ok) return { ok: false, settings: input.settings, label: DEVICE_SAVE_FAILED }
  return { ok: true, settings: stamped, label: storageLabel(input.mode) }
}

export async function importGuestSettings(
  guest: Settings | null,
  server: StoredSettings,
  save: (settings: Settings) => Promise<{ ok: true; settings: StoredSettings } | { ok: false }>,
  scope?: { stamp?: DeviceStamp; userId?: string | null },
): Promise<{ imported: boolean; settings: Settings; keepGuest: boolean; held: boolean; skipped: boolean; note: string }> {
  if (!guest) return { imported: false, settings: server, keepGuest: false, held: false, skipped: false, note: '' }
  const stamp = scope?.stamp ?? GUEST_STAMP
  const userId = scope?.userId ?? null
  const plan = planImport({
    stamp,
    userId,
    deviceUpdatedAt: guest.updatedAt,
    accountUpdatedAt: server.updatedAt,
    accountHasCopy: server.stored,
  })
  if (plan === 'skip') {
    return { imported: false, settings: server, keepGuest: true, held: false, skipped: true, note: '' }
  }
  if (plan === 'keep-device') {
    return { imported: false, settings: server, keepGuest: true, held: true, skipped: false, note: NEWER_KEPT_NOTE }
  }
  const saved = await save(guest)
  if (!saved.ok) return { imported: false, settings: guest, keepGuest: true, held: false, skipped: false, note: '' }
  return { imported: true, settings: saved.settings, keepGuest: false, held: false, skipped: false, note: '' }
}

export async function importStoredSettings(
  storage: SettingsStorage,
  server: StoredSettings,
  save: (settings: Settings) => Promise<{ ok: true; settings: StoredSettings } | { ok: false }>,
): Promise<{ imported: boolean; settings: Settings; keepGuest: boolean; held: boolean; skipped: boolean; note: string }> {
  const stored = readSettingsCopy(storage)
  const userId = rememberedDeviceUser(storage)
  const result = await importGuestSettings(stored?.settings ?? null, server, save, {
    stamp: stored?.stamp ?? GUEST_STAMP,
    userId,
  })
  if (result.imported) clearGuestSettings(storage)
  else if (result.held && stored && userId) writeGuestSettings(storage, stored.settings, { deviceOwner: userId, claimedBy: userId })
  return result
}
