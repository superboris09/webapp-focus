import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { forgotPasswordErrors } from './accountFields'
import {
  INVALID_MESSAGE,
  idlePasswordReset,
  requestForgotPassword,
  type PasswordResetResult,
} from './accountClient'
import { mapUserFacingMessage } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function ForgotPasswordPage() {
  const { t, language } = useI18n()
  const [email, setEmail] = useState('')
  const [result, setResult] = useState<PasswordResetResult>(idlePasswordReset)
  const busy = useRef(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current) return
    const errors = forgotPasswordErrors(email)
    if (Object.keys(errors).length > 0) {
      setResult({ state: 'invalid', errors, message: INVALID_MESSAGE })
      return
    }
    setResult({ state: 'submitting', errors: {}, message: '' })
    busy.current = true
    try {
      setResult(await requestForgotPassword(email, language))
    } finally {
      busy.current = false
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="account-page">
        <div className="account-copy">
          <p className="kicker">{t('auth.forgotKicker')}</p>
          <h1>{t('auth.forgotTitle')}</h1>
          <p>{t('auth.forgotLead')}</p>
        </div>
        {result.state === 'sent' ? (
          <div className="account-form">
            <p className="form-ready" role="status">
              {t('auth.forgotSent')}
            </p>
            <p className="switch-page">
              <Link to="/login">{t('auth.backToLogin')}</Link>
            </p>
          </div>
        ) : (
          <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
            {(result.state === 'invalid' || result.state === 'unavailable' || result.state === 'limited') && (
              <p className="form-alert" role="alert">
                {mapUserFacingMessage(result.message)}
              </p>
            )}
            <label>
              {t('auth.email')}
              <input
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                aria-invalid={result.errors.email ? true : undefined}
                aria-describedby={result.errors.email ? 'forgot-email-error' : undefined}
                onChange={(event) => {
                  const value = event.target.value
                  setEmail(value)
                  if (result.state === 'invalid') {
                    const next = forgotPasswordErrors(value)
                    setResult(
                      Object.keys(next).length === 0
                        ? idlePasswordReset
                        : { state: 'invalid', errors: next, message: INVALID_MESSAGE },
                    )
                  }
                }}
              />
              {result.errors.email && <span id="forgot-email-error">{result.errors.email}</span>}
            </label>
            <button className="button button-solid" type="submit" disabled={result.state === 'submitting'}>
              {t('auth.sendResetLink')}
            </button>
            <p className="switch-page">
              <Link to="/login">{t('auth.backToLogin')}</Link>
            </p>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  )
}
