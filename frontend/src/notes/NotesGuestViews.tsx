import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

import { useI18n } from '../i18n'
import { NOTES_LOGIN_HREF, NOTES_SIGNUP_HREF, guestSignInCopy } from './guestGate'

export function GuestPanel() {
  const { t } = useI18n()
  return (
    <section className="notes-guest" aria-label={t('notes.signIn')}>
      <p className="kicker">{t('notes.guestKicker')}</p>
      <h2>{guestSignInCopy()}</h2>
      <p>{t('notes.guestLead')}</p>
      <div className="notes-guest-actions">
        <Link className="button button-solid" to={NOTES_LOGIN_HREF}>
          {t('notes.logIn')}
        </Link>
        <Link className="button" to={NOTES_SIGNUP_HREF}>
          {t('notes.signUp')}
        </Link>
      </div>
    </section>
  )
}

export function SignInDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="notes-dialog"
      aria-labelledby="notes-signin-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id="notes-signin-title">{guestSignInCopy()}</h2>
      <p>{t('notes.guestNoLibrary')}</p>
      <div className="notes-dialog-actions">
        <button type="button" className="button" onClick={onClose}>
          {t('notes.notNow')}
        </button>
        <Link className="button" to={NOTES_SIGNUP_HREF}>
          {t('notes.signUp')}
        </Link>
        <Link className="button button-solid" to={NOTES_LOGIN_HREF}>
          {t('notes.logIn')}
        </Link>
      </div>
    </dialog>
  )
}
