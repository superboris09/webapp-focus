/**
 * Transition-warning preferences.
 * Nothing here touches the database. The HTTP edge and the service both
 * refuse a body this parser rejects.
 */

export const LEAD_MINUTES = [1, 2, 5, 10] as const
export type LeadMinute = (typeof LEAD_MINUTES)[number]

export const DEFAULT_LEAD_MINUTES: readonly LeadMinute[] = [5, 1]

export const SETTINGS_INVALID = 'Those warning settings could not be saved.'
export const LEADS_INVALID = 'Choose 1, 2, 5, or 10 minutes. You can pick more than one.'

export type TransitionSettingsInput = {
  enabled: boolean
  leadMinutes: LeadMinute[]
  sound: boolean
  backgroundNotifications: boolean
}

export function isLeadMinute(value: unknown): value is LeadMinute {
  return value === 1 || value === 2 || value === 5 || value === 10
}

export function parseSettings(
  body: unknown,
): { ok: true; value: TransitionSettingsInput } | { ok: false; message: string } {
  if (!isRecord(body)) return { ok: false, message: SETTINGS_INVALID }
  if (!isBoolean(body.enabled) || !isBoolean(body.sound) || !isBoolean(body.backgroundNotifications)) {
    return { ok: false, message: SETTINGS_INVALID }
  }
  const leads = parseLeads(body.leadMinutes)
  if (!leads.ok) return leads
  return {
    ok: true,
    value: {
      enabled: body.enabled,
      leadMinutes: leads.value,
      sound: body.sound,
      backgroundNotifications: body.backgroundNotifications,
    },
  }
}

export function parseLeads(value: unknown): { ok: true; value: LeadMinute[] } | { ok: false; message: string } {
  if (!Array.isArray(value) || value.length === 0 || value.length > LEAD_MINUTES.length) {
    return { ok: false, message: LEADS_INVALID }
  }
  const seen = new Set<LeadMinute>()
  for (const entry of value) {
    if (!isLeadMinute(entry) || seen.has(entry)) return { ok: false, message: LEADS_INVALID }
    seen.add(entry)
  }
  return { ok: true, value: sortLeads([...seen]) }
}

export function sortLeads(leads: readonly LeadMinute[]): LeadMinute[] {
  return [...leads].sort((left, right) => right - left)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBoolean(value: unknown): value is boolean {
  return value === true || value === false
}
