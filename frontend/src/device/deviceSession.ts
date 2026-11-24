import { useEffect, useRef } from 'react'
import { importStoredBrainItems } from '../brain-dump/actions'
import { createBrainItem } from '../brain-dump/client'
import { DRAFT_STORAGE_KEY as BRAIN_DRAFT_KEY } from '../brain-dump/model'
import { importStoredCheckIns } from '../check-in/actions'
import { saveCheckIn } from '../check-in/client'
import { importStoredReflections, keptAfterReflectionSave } from '../reflection/actions'
import { resetReflectionImport } from '../reflection/importGate'
import { saveReflection } from '../reflection/client'
import { DRAFT_STORAGE_KEY as REFLECTION_DRAFT_KEY } from '../reflection/present'
import { importStoredSettings } from '../transition/actions'
import { fetchSettings, saveSettings } from '../transition/client'
import { readSettingsCopy } from '../transition/guestStore'
import {
  UNSYNCED_LOGOUT_NOTE,
  claimDeviceForUser,
  clearAccountCache,
  confirmGuestMode,
  lockDeviceWrites,
  publishSessionReset,
  rememberedDeviceUser,
  subscribeSessionReset,
  type DeviceStorage,
} from './deviceCopy'

export function useSessionReset(onReset: () => void): void {
  const saved = useRef(onReset)
  saved.current = onReset
  useEffect(() => subscribeSessionReset(() => saved.current()), [])
}

/** A fresh guest visit after logout. A locked browser stays locked until this runs. */
export function openGuestSession(storage: DeviceStorage): void {
  confirmGuestMode(storage)
}

/**
 * Push device copies to the signed-in account.
 * A draft or a failed copy blocks logout so nothing is deleted quietly.
 */
export async function prepareLogout(
  local: DeviceStorage,
  session?: DeviceStorage,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (hasDraft(local, session)) return { ok: false, message: UNSYNCED_LOGOUT_NOTE }
  if (!rememberedDeviceUser(local)) return { ok: true }

  const reflections = await importStoredReflections(local, async (item) => {
    const saved = await saveReflection({
      weekStart: item.weekStart,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      wentWell: item.wentWell,
      wasHard: item.wasHard,
      tryNext: item.tryNext,
      focusTaskIds: [...item.focusTaskIds],
      keepNewer: true,
      updatedAt: item.updatedAt,
    })
    if (!saved.ok) return { ok: false }
    return { ok: true, kept: keptAfterReflectionSave(item, saved.reflection) }
  })
  if (reflections.problem) return { ok: false, message: UNSYNCED_LOGOUT_NOTE }

  const thoughts = await importStoredBrainItems(local, createBrainItem)
  if (thoughts.problem) return { ok: false, message: UNSYNCED_LOGOUT_NOTE }

  const checkIns = await importStoredCheckIns(local, saveCheckIn)
  if (checkIns.problem) return { ok: false, message: UNSYNCED_LOGOUT_NOTE }

  const remote = await fetchSettings()
  if (!remote.ok) {
    if (readSettingsCopy(local)) return { ok: false, message: UNSYNCED_LOGOUT_NOTE }
    return { ok: true }
  }
  const settings = await importStoredSettings(local, remote.settings, saveSettings)
  if (settings.keepGuest && !settings.held && !settings.skipped && readSettingsCopy(local)) {
    return { ok: false, message: UNSYNCED_LOGOUT_NOTE }
  }
  return { ok: true }
}

export async function prepareAccountSwitch(
  local: DeviceStorage,
  session?: DeviceStorage,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!rememberedDeviceUser(local)) return { ok: true }
  return prepareLogout(local, session)
}

export function finishLogout(local: DeviceStorage, session?: DeviceStorage): void {
  resetReflectionImport()
  publishSessionReset(local)
  clearAccountCache(local, session)
  lockDeviceWrites(local)
}

export function adoptSignedInUser(local: DeviceStorage, userId: string, session?: DeviceStorage): void {
  resetReflectionImport()
  claimDeviceForUser(local, userId, session)
}

function hasDraft(local: DeviceStorage, session?: DeviceStorage): boolean {
  if (hasText(safeGet(local, REFLECTION_DRAFT_KEY))) return true
  if (session && hasText(safeGet(session, BRAIN_DRAFT_KEY))) return true
  return false
}

function safeGet(storage: DeviceStorage, key: string): string | null {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function hasText(raw: string | null): boolean {
  if (!raw) return false
  const trimmed = raw.trim()
  return trimmed.length > 0 && trimmed !== '{}' && trimmed !== '[]'
}
