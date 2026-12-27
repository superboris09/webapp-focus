import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { SKINS, useSkin, type FocusSkin } from '../public/useSkin'

export default function ThemeSwitcher() {
  const { t } = useI18n()
  const { skin, setSkin } = useSkin()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const choose = (next: FocusSkin) => {
    setSkin(next)
    setOpen(false)
  }

  return (
    <div className="theme-switcher" ref={rootRef}>
      {open ? (
        <div className="theme-switcher-menu" id={menuId} role="menu" aria-label={t('nav.themeMenu')}>
          {SKINS.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={skin === option}
              className={skin === option ? 'theme-switcher-option is-active' : 'theme-switcher-option'}
              onClick={() => choose(option)}
            >
              {option === 'dragon' ? t('nav.themeDragon') : option === 'particle' ? t('nav.themeParticle') : t('nav.themeClassic')}
            </button>
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="theme-switcher-fab"
        aria-label={t('nav.themeSwitch')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3.2c-1.4 2.4-3.8 3.7-6.4 3.9 1.7 1.5 2.6 3.6 2.6 5.9 0 3.7 2.2 6.6 5.3 7.8 3.1-1.2 5.3-4.1 5.3-7.8 0-2.3.9-4.4 2.6-5.9-2.6-.2-5-1.5-6.4-3.9Z"
            fill="currentColor"
          />
          <circle cx="9.4" cy="11.2" r="1.05" fill="var(--paper)" />
          <circle cx="14.6" cy="11.2" r="1.05" fill="var(--paper)" />
        </svg>
      </button>
    </div>
  )
}
