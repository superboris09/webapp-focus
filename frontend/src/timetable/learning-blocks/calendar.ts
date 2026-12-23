import { t } from '../../i18n/translate'
import { formatIsoDate } from '../../i18n/format'

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function localDate(now = new Date()): string {
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function addDays(value: string, days: number): string {
  if (!isCalendarDate(value) || !Number.isInteger(days)) throw new Error(t('timetable.blocks.invalidDate'))
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) throw new Error(t('timetable.blocks.dateLimit'))
  return date.toISOString().slice(0, 10)
}

export function weekStart(value: string): string {
  if (!isCalendarDate(value)) throw new Error(t('timetable.blocks.invalidDate'))
  const weekday = new Date(`${value}T00:00:00.000Z`).getUTCDay()
  return addDays(value, -((weekday + 6) % 7))
}

export function weekDays(value: string): string[] {
  const monday = weekStart(value)
  return Array.from({ length: 7 }, (_, day) => addDays(monday, day))
}

export function weekNumber(value: string): { year: number; week: number } {
  const thursday = addDays(weekStart(value), 3)
  const year = Number(thursday.slice(0, 4))
  const firstMonday = weekStart(`${String(year).padStart(4, '0')}-01-04`)
  return { year, week: Math.round((Date.parse(`${weekStart(value)}T00:00:00Z`) - Date.parse(`${firstMonday}T00:00:00Z`)) / 604_800_000) + 1 }
}

export function displayDate(value: string): string {
  return formatIsoDate(value)
}

export function minutes(value: string): number {
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}
