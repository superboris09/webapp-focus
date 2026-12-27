import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

export const SKIN_KEY = 'focus-skin'
export const SKINS = ['dragon', 'particle', 'classic'] as const
export type FocusSkin = (typeof SKINS)[number]
export const DEFAULT_SKIN: FocusSkin = 'dragon'

export function isSkin(value: unknown): value is FocusSkin {
  return value === 'dragon' || value === 'particle' || value === 'classic'
}

export function readSkin(): FocusSkin {
  try {
    const saved = localStorage.getItem(SKIN_KEY)
    if (isSkin(saved)) return saved
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_SKIN
}

export function skinAfterWrite(requested: FocusSkin, write: (skin: FocusSkin) => void): FocusSkin {
  try {
    write(requested)
  } catch {
    /* storage unavailable */
  }
  return requested
}

export function skinForFocusEvent(event: Event, readStored: () => FocusSkin): FocusSkin {
  if (event instanceof CustomEvent && isSkin(event.detail)) return event.detail
  return readStored()
}

export function applySkin(skin: FocusSkin) {
  document.documentElement.dataset.skin = skin
}

export function useSkin() {
  const [skin, setSkinState] = useState<FocusSkin>(readSkin)

  useLayoutEffect(() => {
    applySkin(skin)
  }, [skin])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== SKIN_KEY) return
      const next = readSkin()
      applySkin(next)
      setSkinState(next)
    }
    const onFocus = (event: Event) => {
      const next = skinForFocusEvent(event, readSkin)
      applySkin(next)
      setSkinState(next)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus-skin', onFocus)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus-skin', onFocus)
    }
  }, [])

  const setSkin = useCallback((next: FocusSkin) => {
    const applied = skinAfterWrite(next, (value) => {
      localStorage.setItem(SKIN_KEY, value)
    })
    applySkin(applied)
    setSkinState(applied)
    window.dispatchEvent(new CustomEvent<FocusSkin>('focus-skin', { detail: applied }))
  }, [])

  return { skin, setSkin }
}
