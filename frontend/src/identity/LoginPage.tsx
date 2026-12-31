import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { returnQuery, safeNextPath } from './returnPath'
import { loginErrors } from './accountFields'
import {
  OAUTH_FAILED,
  OAUTH_UNVERIFIED,
  assessLoginAttempt,
  idleAccount,
  requestLogin,
  reviseAccount,
  type AccountResult,
} from './accountClient'
import { notifySessionChanged } from './guestSession'
import AccountSummary from './AccountSummary'
import ContinueAsGuest from './ContinueAsGuest'
import ProviderButtons from './ProviderButtons'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function LoginPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeNextPath(params.get('next'))
  const nextLink = returnQuery(params.get('next'))
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const oauthStatus = params.get('oauth')
  const [result, setResult] = useState<AccountResult>(() =>
    oauthStatus === 'unverified'
      ? { state: 'invalid', errors: {}, message: OAUTH_UNVERIFIED }
      : oauthStatus === 'failed'
        ? { state: 'invalid', errors: {}, message: OAUTH_FAILED }
        : idleAccount,
  )
  const busy = useRef(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current) return
    const first = assessLoginAttempt(username, password, result)
    setResult(first)
    if (first.state !== 'submitting') return
    busy.current = true
    try {
      const next = await requestLogin(username, password)
      setResult(next)
      if (next.state === 'authenticated') {
        notifySessionChanged()
        navigate(destination)
      }
    } finally {
      busy.current = false
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="account-page">
        <div className="account-copy">
          <p className="kicker">{t('auth.loginKicker')}</p>
          <h1>{t('auth.loginTitle')}</h1>
          <p>{t('auth.loginLead')}</p>
        </div>
        <div className="account-stack">
          <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
            <AccountSummary result={result} />
            <label>
              {t('auth.username')}
              <input
                name="username"
                autoComplete="username"
                value={username}
                aria-invalid={result.errors.username ? true : undefined}
                aria-describedby={result.errors.username ? 'login-username-error' : undefined}
                onChange={(event) => {
                  const value = event.target.value
                  setUsername(value)
                  setResult((current) => reviseAccount(current, loginErrors(value, password)))
                }}
              />
              {result.errors.username && <span id="login-username-error">{result.errors.username}</span>}
            </label>
            <label>
              {t('auth.password')}
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                aria-invalid={result.errors.password ? true : undefined}
                aria-describedby={result.errors.password ? 'login-password-error' : undefined}
                onChange={(event) => {
                  const value = event.target.value
                  setPassword(value)
                  setResult((current) => reviseAccount(current, loginErrors(username, value)))
                }}
              />
              {result.errors.password && <span id="login-password-error">{result.errors.password}</span>}
            </label>
            <button className="button button-solid" type="submit" disabled={result.state === 'submitting'}>
              {t('auth.logIn')}
            </button>
            <p className="switch-page">
              <Link to="/forgot-password">{t('auth.forgotPassword')}</Link>
            </p>
            <p className="switch-page">
              {t('auth.newHere')} <Link to={`/signup${nextLink}`}>{t('auth.createAccount')}</Link>
            </p>
          </form>
          <ProviderButtons next={params.get('next')} />
          <ContinueAsGuest next="/dashboard" />
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
