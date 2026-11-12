import { weekDays } from '../../learning-blocks/calendar'
import type { DeepReadonly, FixedCommitment, PlanningSettings } from '../types'
import type { ResolvedCommitment } from './types'

export function occursOn(commitment: DeepReadonly<FixedCommitment>, date: string): boolean {
  const schedule = commitment.schedule
  if (schedule.kind === 'once') return schedule.date === date
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7 + 1
  return schedule.weekdays.some(day => day === weekday) && (!schedule.validFrom || date >= schedule.validFrom) && (!schedule.validUntil || date <= schedule.validUntil)
}

/** Resolve both outgoing AND incoming exceptions, even if their original date is outside this week. */
export function resolveCommitments(settings: DeepReadonly<PlanningSettings>, weekOf: string): ResolvedCommitment[] {
  const days = weekDays(weekOf)
  return resolveCommitmentsOnDates(settings, days)
}

export function resolveCommitmentsOnDates(settings: DeepReadonly<PlanningSettings>, days: readonly string[]): ResolvedCommitment[] {
  const dates = new Set(days)
  const result: ResolvedCommitment[] = []
  for (const commitment of [...settings.commitments].sort((a, b) => a.id.localeCompare(b.id))) {
    const exceptions = settings.commitmentExceptions.filter(exception => exception.commitmentId === commitment.id)
    for (const date of days) {
      if (!occursOn(commitment, date) || exceptions.some(exception => exception.occurrenceDate === date)) continue
      result.push({ occurrenceId: `${commitment.id}/${date}`, commitmentId: commitment.id, occurrenceDate: date,
        date, startTime: commitment.startTime, endTime: commitment.endTime, title: commitment.title })
    }
    for (const exception of exceptions) {
      if (exception.kind !== 'replace' || !dates.has(exception.date)) continue
      result.push({ occurrenceId: `${commitment.id}/${exception.occurrenceDate}`, commitmentId: commitment.id,
        occurrenceDate: exception.occurrenceDate, date: exception.date, startTime: exception.startTime, endTime: exception.endTime, title: commitment.title })
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.occurrenceId.localeCompare(b.occurrenceId))
}
