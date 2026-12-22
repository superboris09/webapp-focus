import { localeFor } from '../../../i18n/language'

export function localDayBounds(now: Date): { start: number; end: number } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()

  return { start, end }
}

export function formatLocalDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat(localeFor(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export function formatLocalDue(timestamp: number): string {
  const date = new Date(timestamp)
  const day = new Intl.DateTimeFormat(localeFor(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)

  if (date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0) {
    return day
  }

  return formatLocalDateTime(timestamp)
}
