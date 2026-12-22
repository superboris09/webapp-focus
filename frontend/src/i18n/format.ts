import { getLanguage, localeFor } from './language'
import type { Language } from './types'

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  language: Language = getLanguage(),
): string {
  return new Intl.NumberFormat(localeFor(language), options).format(value)
}

export function formatDate(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  language: Language = getLanguage(),
): string {
  const date = value instanceof Date ? value : new Date(value)
  return new Intl.DateTimeFormat(localeFor(language), options).format(date)
}

export function formatDateTime(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  language: Language = getLanguage(),
): string {
  return formatDate(
    value,
    options ?? { dateStyle: 'medium', timeStyle: 'short' },
    language,
  )
}

export function formatTime(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  language: Language = getLanguage(),
): string {
  return formatDate(value, options ?? { hour: 'numeric', minute: '2-digit' }, language)
}

/** Calendar dates stored as YYYY-MM-DD. German uses day.month.year; English uses a locale medium date. */
export function formatIsoDate(iso: string, language: Language = getLanguage()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  if (language === 'de') {
    const [year, month, day] = iso.split('-')
    return `${day}.${month}.${year}`
  }
  return formatDate(`${iso}T00:00:00`, { day: 'numeric', month: 'short', year: 'numeric' }, language)
}
