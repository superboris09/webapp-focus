import type { LeadMinute } from './domain.js'

export type TransitionSettingsRow = {
  studentId: string
  enabled: boolean
  leadMinutes: LeadMinute[]
  sound: boolean
  backgroundNotifications: boolean
  updatedAt: string
}

/**
 * Persistence port for one student's heads-up preferences.
 * SQL stays in the SQLite adapter. Every read and write is scoped to the
 * signed-in student. There is no lookup by another student's id.
 */
export interface TransitionRepository {
  find(studentId: string): TransitionSettingsRow | null
  save(row: TransitionSettingsRow): void
}
