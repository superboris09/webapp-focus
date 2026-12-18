import { isTimestamp } from '../../modules/module.validation'
import { isCalendarDate } from '../learning-blocks/calendar'
import { createPlanningClock } from '../planning/engine/clock'

export function assertInstant(value: unknown): asserts value is string {
  if (!isTimestamp(value)) throw new Error('Bitte einen gültigen expliziten ISO-Zeitpunkt angeben.')
}
export function assertZone(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value || /^[+-]/.test(value)) throw new Error('Bitte eine gültige IANA-Zeitzone angeben.')
  try { new Intl.DateTimeFormat('de', { timeZone: value }).format(0) }
  catch { throw new Error('Bitte eine gültige IANA-Zeitzone angeben.') }
}
export function dateInZone(instant: string, timeZone: string): string {
  assertInstant(instant); assertZone(timeZone)
  return createPlanningClock(timeZone, instant).today
}
export function assertDate(value: unknown): asserts value is string {
  if (!isCalendarDate(value)) throw new Error('Bitte einen gültigen Kalendertag angeben.')
}
