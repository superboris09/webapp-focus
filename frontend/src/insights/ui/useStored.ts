import { useState } from 'react'

export function useStoredChoice<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key)
      if (saved && (allowed as readonly string[]).includes(saved)) return saved as T
    } catch {
      /* storage unavailable */
    }
    return fallback
  })

  const update = (next: T) => {
    setValue(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      /* storage unavailable */
    }
  }

  return [value, update] as const
}

export function useStoredFlag(key: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) === 'on'
    } catch {
      return false
    }
  })

  const update = (next: boolean) => {
    setValue(next)
    try {
      localStorage.setItem(key, next ? 'on' : 'off')
    } catch {
      /* storage unavailable */
    }
  }

  return [value, update] as const
}
