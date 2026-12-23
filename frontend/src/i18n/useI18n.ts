import { useCallback, useSyncExternalStore } from 'react'
import { formatDate, formatDateTime, formatIsoDate, formatNumber, formatTime } from './format'
import { getLanguage, localeFor, setLanguage, subscribeLanguage } from './language'
import { t, translate } from './translate'
import { type Language, type TranslateParams } from './types'

export function useI18n() {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage)
  const translateKey = useCallback(
    (key: string, params?: TranslateParams) => translate(key, params, language),
    [language],
  )
  return {
    language,
    locale: localeFor(language),
    setLanguage,
    t: translateKey,
    formatNumber: (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, options, language),
    formatDate: (value: Date | number | string, options?: Intl.DateTimeFormatOptions) =>
      formatDate(value, options, language),
    formatDateTime: (value: Date | number | string, options?: Intl.DateTimeFormatOptions) =>
      formatDateTime(value, options, language),
    formatTime: (value: Date | number | string, options?: Intl.DateTimeFormatOptions) =>
      formatTime(value, options, language),
    formatIsoDate: (iso: string) => formatIsoDate(iso, language),
  }
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage)
}

export { t }
