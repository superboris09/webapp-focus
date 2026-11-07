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
    const sync = () => {
      const next = readTheme()
      applyTheme(next)
      setThemeState(next)
    }
    window.addEventListener('storage', sync)
    window.addEventListener('focus-theme', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('focus-theme', sync)
    }
  }, [])

  const setTheme = useCallback((next: FocusTheme) => {
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      /* storage unavailable */
    }
    applyTheme(next)
    setThemeState(next)
    window.dispatchEvent(new Event('focus-theme'))
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'day' : 'dark')
  }, [setTheme, theme])

  return { theme, setTheme, toggleTheme }
}
