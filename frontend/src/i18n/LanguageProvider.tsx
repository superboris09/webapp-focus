import { useEffect, type ReactNode } from 'react'
import { applyLanguage, getLanguage, hydrateLanguage, languageForFocusEvent, setLanguage } from './language'
import { LANGUAGE_KEY } from './types'
import { useLanguage } from './useI18n'

export function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useLanguage()

  useEffect(() => {
    hydrateLanguage()
    applyLanguage(getLanguage())
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== LANGUAGE_KEY) return
      setLanguage(hydrateLanguage())
    }
    const onFocus = (event: Event) => {
      const next = languageForFocusEvent(event, () => hydrateLanguage())
      applyLanguage(next)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus-language', onFocus)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus-language', onFocus)
    }
  }, [])

  useEffect(() => {
    applyLanguage(language)
  }, [language])

  return children
}
