import { useEffect, useId, useRef, useState } from 'react'
import { LANGUAGES, type Language } from '../i18n/types'
import { useI18n } from '../i18n'

const LANGUAGE_LABEL: Record<Language, 'nav.english' | 'nav.german'> = {
  en: 'nav.english',
  de: 'nav.german',
}

export default function LanguageChoice() {
  const { language, setLanguage, t } = useI18n()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const choose = (next: Language) => {
    setLanguage(next)
    setOpen(false)
    buttonRef.current?.focus()
  }

  return (
    <div className="language-choice" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="language-choice-button"
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        aria-label={t('account.languageOpen')}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{t('account.language')}</span>
        <span className="language-choice-current">{t(LANGUAGE_LABEL[language])}</span>
      </button>
      {open ? (
        <ul className="language-choice-list" id={listId} role="listbox" aria-label={t('account.languageList')}>
          {LANGUAGES.map((option) => (
            <li key={option} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={option === language}
                className={option === language ? 'language-choice-option is-selected' : 'language-choice-option'}
                onClick={() => choose(option)}
              >
                {t(LANGUAGE_LABEL[option])}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
