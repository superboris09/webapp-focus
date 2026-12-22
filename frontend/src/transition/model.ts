/**
 * Heads-up preferences. Signed-in students keep a copy on the account.
 * Guests keep the same shape on this device.
 */

import { t } from '../i18n/translate'

export const LEAD_MINUTES = [1, 2, 5, 10] as const
export type LeadMinute = (typeof LEAD_MINUTES)[number]

export const GUEST_STORAGE_KEY = 'focus-transition-warnings'
export const GUEST_STORAGE_LABEL = 'Saved only on this device.'
export const ACCOUNT_STORAGE_LABEL = 'Kept with your account.'
export const OFFLINE_STORAGE_LABEL = 'Your account could not be reached. Saved only on this device.'
export const DEVICE_SAVE_FAILED = 'This browser could not store that choice. It is still selected here.'
export const SETTINGS_INVALID = 'Those warning settings could not be saved.'
export const LEADS_INVALID = 'Choose 1, 2, 5, or 10 minutes. You can pick more than one.'

export type Settings = {
  enabled: boolean
  leadMinutes: LeadMinute[]
  sound: boolean
  backgroundNotifications: boolean
  updatedAt: string | null
}

export type StoredSettings = Settings & { stored: boolean }

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  leadMinutes: [5, 1],
  sound: false,
  backgroundNotifications: false,
  updatedAt: null,
}

export function isLeadMinute(value: unknown): value is LeadMinute {
  return value === 1 || value === 2 || value === 5 || value === 10
}

export function sortLeads(leads: readonly LeadMinute[]): LeadMinute[] {
  return [...leads].sort((left, right) => right - left)
}

export function parseSettings(value: unknown): Settings | null {
  if (!isRecord(value)) return null
  if (!isBoolean(value.enabled) || !isBoolean(value.sound) || !isBoolean(value.backgroundNotifications)) return null
  const leadMinutes = parseLeads(value.leadMinutes)
  if (!leadMinutes) return null
  let updatedAt: string | null = null
  if (value.updatedAt !== undefined && value.updatedAt !== null) {
    if (typeof value.updatedAt !== 'string' || value.updatedAt.length === 0) return null
    updatedAt = value.updatedAt
  }
  return {
    enabled: value.enabled,
    leadMinutes,
    sound: value.sound,
    backgroundNotifications: value.backgroundNotifications,
    updatedAt,
  }
}

export function parseStoredSettings(value: unknown): StoredSettings | null {
  const settings = parseSettings(value)
  if (!settings || !isRecord(value) || typeof value.stored !== 'boolean') return null
  return { ...settings, stored: value.stored }
}

export function parseLeads(value: unknown): LeadMinute[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > LEAD_MINUTES.length) return null
  const seen = new Set<LeadMinute>()
  for (const entry of value) {
    if (!isLeadMinute(entry) || seen.has(entry)) return null
    seen.add(entry)
  }
  return sortLeads([...seen])
}

export function withLead(settings: Settings, lead: LeadMinute, on: boolean): Settings | null {
  const next = new Set(settings.leadMinutes)
  if (on) next.add(lead)
  else next.delete(lead)
  if (next.size === 0) return null
  return { ...settings, leadMinutes: sortLeads([...next]) }
}

export function storageLabel(mode: 'student' | 'guest' | 'offline'): string {
  if (mode === 'student') return t('transition.accountStorage')
  if (mode === 'offline') return t('transition.offlineStorage')
  return t('transition.guestStorage')
}

export function deviceSaveFailedLabel(): string {
  return t('transition.deviceSaveFailed')
}

export function guestShouldReplace(guest: Settings, server: StoredSettings): boolean {
  if (!server.stored) return true
  if (!guest.updatedAt) return false
  if (!server.updatedAt) return true
  return guest.updatedAt > server.updatedAt
}

function isBoolean(value: unknown): value is boolean {
  return value === true || value === false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
