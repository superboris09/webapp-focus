import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { usernameError } from './accountFields'
import {
  INVALID_MESSAGE,
  idleAccount,
  readPendingSocial,
  requestSocialUsername,
  type AccountResult,
} from './accountClient'
import { notifySessionChanged } from './guestSession'
import { returnQuery, safeNextPath } from './returnPath'
import AccountSummary from './AccountSummary'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function UsernamePage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeNextPath(params.get('next'))
  const nextLink = returnQuery(params.get('next'))
  const [username, setUsername] = useState('')
  const [ready, setReady] = useState(false)
  const [missing, setMissing] = useState(false)
  const [result, setResult] = useState<AccountResult>(idleAccount)
  const busy = useRef(false)

  useEffect(() => {
    let active = true
    readPendingSocial().then((pending) => {
      if (!active) return
      if (!pending) {
        setMissing(true)
        setReady(true)
        return
      }
      setUsername(pending.suggestedUsername)
      setReady(true)
    })
    return () => {
      active = false
    }
  }, [])

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current) return
    const message = usernameError(username)
    if (message) {
      setResult({ state: 'invalid', errors: { username: message }, message: INVALID_MESSAGE })
      return
    }
    setResult({ state: 'submitting', errors: {}, message: '' })
    busy.current = true
    try {
      const next = await requestSocialUsername(username)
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
          <p className="kicker">{t('auth.usernameKicker')}</p>
          <h1>{t('auth.usernameTitle')}</h1>
          <p>{t('auth.usernameLead')}</p>
        </div>
        {!ready ? (
          <p className="provider-note">{t('auth.checkingSignIn')}</p>
        ) : missing ? (
          <p className="provider-note">
            {t('auth.signInExpired')} <Link to={`/signup${nextLink}`}>{t('auth.startAgain')}</Link>
          </p>
        ) : (
          <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
            <AccountSummary result={result} />
            <label>
              {t('auth.username')}
              <input
                name="username"
                autoComplete="username"
                value={username}
                aria-invalid={result.errors.username ? true : undefined}
                aria-describedby={result.errors.username ? 'social-username-error' : undefined}
                onChange={(event) => {
                  const value = event.target.value
                  setUsername(value)
                  const message = usernameError(value)
                  setResult((current) => {
                    if (current.state === 'submitting' || current.state === 'authenticated') return current
                    if (!message) return idleAccount
                    return { state: 'invalid', errors: { username: message }, message: INVALID_MESSAGE }
                  })
                }}
              />
              {result.errors.username && <span id="social-username-error">{result.errors.username}</span>}
            </label>
            <button className="button button-solid" type="submit" disabled={result.state === 'submitting'}>
              {t('auth.saveUsername')}
            </button>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  )
}
