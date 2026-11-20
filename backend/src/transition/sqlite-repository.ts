import { UniqueConstraintError } from '../storage/errors.js'
import { requiredInteger, requiredText } from '../storage/rows.js'
import type { SqlDatabase, SqlRow } from '../storage/sql.js'
import { isLeadMinute, sortLeads, type LeadMinute } from './domain.js'
import type { TransitionRepository, TransitionSettingsRow } from './repository.js'

const COLUMNS = 'student_id, enabled, lead_minutes, sound, background_notifications, updated_at'

export class SqliteTransitionRepository implements TransitionRepository {
  constructor(private readonly db: SqlDatabase) {}

  find(studentId: string): TransitionSettingsRow | null {
    const row = this.db.get(
      `SELECT ${COLUMNS} FROM transition_warning_settings WHERE student_id = ?`,
      [studentId],
    )
    return row ? mapRow(row) : null
  }

  save(row: TransitionSettingsRow): void {
    const leadMinutes = JSON.stringify(sortLeads(row.leadMinutes))
    this.db.transaction(() => {
      const existing = this.find(row.studentId)
      if (existing) {
        this.update(row, leadMinutes)
        return
      }
      try {
        this.insert(row, leadMinutes)
      } catch (error) {
        if (!(error instanceof UniqueConstraintError)) throw error
        this.update(row, leadMinutes)
      }
    })
  }

  private insert(row: TransitionSettingsRow, leadMinutes: string): void {
    this.db.run(
      `INSERT INTO transition_warning_settings (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        row.studentId,
        row.enabled ? 1 : 0,
        leadMinutes,
        row.sound ? 1 : 0,
        row.backgroundNotifications ? 1 : 0,
        row.updatedAt,
      ],
    )
  }

  private update(row: TransitionSettingsRow, leadMinutes: string): void {
    const changes = this.db.run(
      `UPDATE transition_warning_settings
       SET enabled = ?, lead_minutes = ?, sound = ?, background_notifications = ?, updated_at = ?
       WHERE student_id = ?`,
      [
        row.enabled ? 1 : 0,
        leadMinutes,
        row.sound ? 1 : 0,
        row.backgroundNotifications ? 1 : 0,
        row.updatedAt,
        row.studentId,
      ],
    ).changes
    if (changes === 0) throw new Error('transition settings update missed')
  }
}

function mapRow(row: SqlRow): TransitionSettingsRow {
  const leads = parseStoredLeads(requiredText(row, 'lead_minutes'))
  return {
    studentId: requiredText(row, 'student_id'),
    enabled: requiredInteger(row, 'enabled') === 1,
    leadMinutes: leads,
    sound: requiredInteger(row, 'sound') === 1,
    backgroundNotifications: requiredInteger(row, 'background_notifications') === 1,
    updatedAt: requiredText(row, 'updated_at'),
  }
}

function parseStoredLeads(raw: string): LeadMinute[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    throw new Error('transition settings leads are not JSON')
  }
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('transition settings leads are empty')
  const leads: LeadMinute[] = []
  for (const entry of parsed) {
    if (!isLeadMinute(entry)) throw new Error('transition settings lead is not allowed')
    leads.push(entry)
  }
  return sortLeads(leads)
}
