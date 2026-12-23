import {
  DEFAULT_LANGUAGE,
  LANGUAGE_KEY,
  isLanguage,
  type Language,
} from './types'

type Listener = () => void

const listeners = new Set<Listener>()
let current: Language | null = null

function readStored(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY)
    if (isLanguage(saved)) return saved
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_LANGUAGE
}

export function getLanguage(): Language {
  if (current === null) current = typeof localStorage === 'undefined' ? DEFAULT_LANGUAGE : readStored()
  ;(globalThis as { __focusLanguage?: Language }).__focusLanguage = current
  return current
}

export function applyLanguage(language: Language) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = language
}

export function languageAfterWrite(requested: Language, write: (language: Language) => void): Language {
  try {
    write(requested)
  } catch {
    /* storage unavailable */
  }
  return requested
}

export function setLanguage(next: Language) {
  const applied = languageAfterWrite(next, (value) => {
    localStorage.setItem(LANGUAGE_KEY, value)
  })
  current = applied
  ;(globalThis as { __focusLanguage?: Language }).__focusLanguage = applied
  applyLanguage(applied)
  for (const listener of listeners) listener()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<Language>('focus-language', { detail: applied }))
  }
  return applied
}

export function subscribeLanguage(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function resetLanguageForTests(language: Language = DEFAULT_LANGUAGE) {
  current = language
  ;(globalThis as { __focusLanguage?: Language }).__focusLanguage = language
  applyLanguage(language)
  for (const listener of listeners) listener()
}

export function hydrateLanguage() {
  current = readStored()
  ;(globalThis as { __focusLanguage?: Language }).__focusLanguage = current
  applyLanguage(current)
  return current
}

export function localeFor(language: Language = getLanguage()): string {
  return language === 'de' ? 'de-DE' : 'en-GB'
}

export function languageForFocusEvent(event: Event, readStoredLanguage: () => Language): Language {
  if (event instanceof CustomEvent && isLanguage(event.detail)) return event.detail
  return readStoredLanguage()
}
