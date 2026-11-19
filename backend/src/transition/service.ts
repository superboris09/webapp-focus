import { DEFAULT_LEAD_MINUTES, parseSettings, type LeadMinute } from './domain.js'
import type { TransitionRepository, TransitionSettingsRow } from './repository.js'

export type TransitionSettingsView = {
  enabled: boolean
  leadMinutes: LeadMinute[]
  sound: boolean
  backgroundNotifications: boolean
  updatedAt: string | null
  stored: boolean
}

export class TransitionSettingsError extends Error {
  constructor(
    readonly status: 400,
    readonly code: 'invalid_body',
    message: string,
  ) {
    super(message)
    this.name = 'TransitionSettingsError'
  }
}

export type TransitionSettingsService = {
  read(studentId: string): TransitionSettingsView
  save(studentId: string, body: unknown): TransitionSettingsView
}

/**
 * One student's heads-up preferences.
 * A missing row is the calm default: warnings on, at 5 minutes and 1 minute,
 * sound off, background notifications off. The row is never shared.
 */
export function createTransitionSettingsService(
  repository: TransitionRepository,
  now: () => Date = () => new Date(),
): TransitionSettingsService {
  return {
    read(studentId) {
      const row = repository.find(studentId)
      if (!row) return defaults()
      return toView(row)
    },

    save(studentId, body) {
      const parsed = parseSettings(body)
      if (!parsed.ok) throw new TransitionSettingsError(400, 'invalid_body', parsed.message)
      const row: TransitionSettingsRow = {
        studentId,
        enabled: parsed.value.enabled,
        leadMinutes: parsed.value.leadMinutes,
        sound: parsed.value.sound,
        backgroundNotifications: parsed.value.backgroundNotifications,
        updatedAt: now().toISOString(),
      }
      repository.save(row)
      return toView(row)
    },
  }
}

function defaults(): TransitionSettingsView {
  return {
    enabled: true,
    leadMinutes: [...DEFAULT_LEAD_MINUTES],
    sound: false,
    backgroundNotifications: false,
    updatedAt: null,
    stored: false,
  }
}

function toView(row: TransitionSettingsRow): TransitionSettingsView {
  return {
    enabled: row.enabled,
    leadMinutes: row.leadMinutes,
    sound: row.sound,
    backgroundNotifications: row.backgroundNotifications,
    updatedAt: row.updatedAt,
    stored: true,
  }
}
