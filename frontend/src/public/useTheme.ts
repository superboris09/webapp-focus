import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

export const THEME_KEY = 'focus-theme'
export type FocusTheme = 'day' | 'dark'

export function readTheme(): FocusTheme {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'day' || saved === 'dark') return saved
  } catch {
    /* storage unavailable */
  }
  return 'dark'
}

/** The choice stands even when storage throws. Callers must not reread the old value. */
export function themeAfterWrite(requested: FocusTheme, write: (theme: FocusTheme) => void): FocusTheme {
  try {
    write(requested)
  } catch {
    /* storage unavailable */
  }
  return requested
}

/**
 * Same-document updates carry the theme that was just applied. A failed write
 * leaves storage on the previous value, so rereading it would undo the switch.
 */
export function themeForFocusEvent(event: Event, readStored: () => FocusTheme): FocusTheme {
  if (event instanceof CustomEvent) {
    const detail: unknown = event.detail
    if (detail === 'day' || detail === 'dark') return detail
  }
  return readStored()
}

export function applyTheme(theme: FocusTheme) {
  const root = document.documentElement
  root.dataset.theme = theme
  root.classList.toggle('timer-night', theme === 'dark')
}

export function useTheme() {
  const [theme, setThemeState] = useState<FocusTheme>(readTheme)

  useLayoutEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== THEME_KEY) return
      const next = readTheme()
      applyTheme(next)
      setThemeState(next)
    }
    const onFocus = (event: Event) => {
      const next = themeForFocusEvent(event, readTheme)
      applyTheme(next)
      setThemeState(next)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus-theme', onFocus)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus-theme', onFocus)
    }
  }, [])

  const setTheme = useCallback((next: FocusTheme) => {
    const applied = themeAfterWrite(next, (value) => {
      localStorage.setItem(THEME_KEY, value)
    })
    applyTheme(applied)
    setThemeState(applied)
    window.dispatchEvent(new CustomEvent<FocusTheme>('focus-theme', { detail: applied }))
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'day' : 'dark')
  }, [setTheme, theme])

  return { theme, setTheme, toggleTheme }
}
