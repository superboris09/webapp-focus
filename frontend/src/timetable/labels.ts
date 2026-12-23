import { t } from '../i18n/translate'
import type { SessionOutcome } from './sessions/types'

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const

export function weekdayNames(): string[] {
  return WEEKDAYS.map(day => t(`timetable.weekdays.${day}`))
}

export function statusLabel(status: string): string {
  const keys: Record<string, string> = {
    planned: 'timetable.status.planned',
    'in-progress': 'timetable.status.inProgress',
    'feedback-open': 'timetable.status.feedbackOpen',
    completed: 'timetable.status.completed',
    partial: 'timetable.status.partial',
    skipped: 'timetable.status.skipped',
    changed: 'timetable.status.changed',
  }
  return t(keys[status] ?? 'timetable.checkTimes')
}

export const statusLabels = new Proxy({} as Record<string, string>, {
  get: (_target, key) => (typeof key === 'string' ? statusLabel(key) : undefined),
})

export function understandingLabel(value: number | null | undefined): string {
  if (value == null) return t('timetable.understanding.none')
  if (value >= 4) return t('timetable.understanding.good')
  if (value >= 2) return t('timetable.understanding.partial')
  return t('timetable.understanding.little')
}

export function outcomeLabel(outcome: SessionOutcome): string {
  return statusLabel(outcome)
}

export function deletedModuleName(): string {
  return t('timetable.deletedModule')
}
