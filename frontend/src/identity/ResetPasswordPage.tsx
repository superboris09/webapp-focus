import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { resetPasswordErrors } from './accountFields'
import {
  INVALID_MESSAGE,
  RESET_INVALID,
  idlePasswordReset,
  requestResetPassword,
  type PasswordResetResult,
} from './accountClient'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{20,128}$/

export default function ResetPasswordPage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const token = params.get('token')?.trim() ?? ''
  const tokenReady = TOKEN_SHAPE.test(token)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [result, setResult] = useState<PasswordResetResult>(idlePasswordReset)
  const busy = useRef(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current || !tokenReady) return
    const errors = resetPasswordErrors(password, confirm)
    if (Object.keys(errors).length > 0) {
      setResult({ state: 'invalid', errors, message: INVALID_MESSAGE })
      return
    }
    setResult({ state: 'submitting', errors: {}, message: '' })
    busy.current = true
    try {
      setResult(await requestResetPassword(token, password))
    } finally {
      busy.current = false
    }
  }

  const invalidLink = !tokenReady || (result.state === 'invalid' && result.message === RESET_INVALID)

  return (
    <>
      <SiteHeader />
      <main className="account-page">
        <div className="account-copy">
          <p className="kicker">{t('auth.resetKicker')}</p>
          <h1>{t('auth.resetTitle')}</h1>
          <p>{t('auth.resetLead')}</p>
        </div>
        {result.state === 'done' ? (
          <div className="account-form">
            <p className="form-ready" role="status">
              {t('auth.resetSuccess')}
            </p>
            <p className="switch-page">
              <Link to="/login">{t('auth.logIn')}</Link>
            </p>
          </div>
        ) : invalidLink ? (
          <div className="account-form">
            <p className="form-alert" role="alert">
              {tokenReady ? t('auth.resetInvalid') : t('auth.resetMissing')}
            </p>
            <p className="switch-page">
              <Link to="/forgot-password">{t('auth.requestNewReset')}</Link>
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
              {t('auth.newPassword')}
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                aria-invalid={result.errors.password ? true : undefined}
                aria-describedby={result.errors.password ? 'reset-password-error' : undefined}
                onChange={(event) => {
                  const value = event.target.value
                  setPassword(value)
                  if (result.state === 'invalid') {
                    const next = resetPasswordErrors(value, confirm)
                    setResult(
                      Object.keys(next).length === 0
                        ? idlePasswordReset
                        : { state: 'invalid', errors: next, message: INVALID_MESSAGE },
                    )
                  }
                }}
              />
              {result.errors.password && <span id="reset-password-error">{result.errors.password}</span>}
            </label>
            <label>
              {t('auth.repeatPassword')}
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                aria-invalid={result.errors.confirm ? true : undefined}
                aria-describedby={result.errors.confirm ? 'reset-confirm-error' : undefined}
                onChange={(event) => {
                  const value = event.target.value
                  setConfirm(value)
                  if (result.state === 'invalid') {
                    const next = resetPasswordErrors(password, value)
                    setResult(
                      Object.keys(next).length === 0
                        ? idlePasswordReset
                        : { state: 'invalid', errors: next, message: INVALID_MESSAGE },
                    )
                  }
                }}
              />
              {result.errors.confirm && <span id="reset-confirm-error">{result.errors.confirm}</span>}
            </label>
            <button className="button button-solid" type="submit" disabled={result.state === 'submitting'}>
              {t('auth.saveNewPassword')}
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
