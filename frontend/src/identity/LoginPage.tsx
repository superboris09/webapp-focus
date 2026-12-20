import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { returnQuery, safeNextPath } from './returnPath'
import { loginErrors } from './accountFields'
import {
  OAUTH_FAILED,
  assessLoginAttempt,
  idleAccount,
  requestLogin,
  reviseAccount,
  type AccountResult,
} from './accountClient'
import AccountSummary from './AccountSummary'
import ProviderButtons from './ProviderButtons'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeNextPath(params.get('next'))
  const nextLink = returnQuery(params.get('next'))
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [result, setResult] = useState<AccountResult>(() =>
    params.get('oauth') === 'failed'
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
      if (next.state === 'authenticated') navigate(destination)
    } finally {
      busy.current = false
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="account-page">
        <div className="account-copy">
          <p className="kicker">Log in</p>
          <h1>Open the week already on your account.</h1>
          <p>This page is only for a student who already has an account.</p>
        </div>
        <div className="account-stack">
          <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
            <AccountSummary result={result} />
            <label>
              Username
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
              Password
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
              Log in
            </button>
            <p className="switch-page">
              New here? <Link to={`/signup${nextLink}`}>Create an account</Link>
            </p>
          </form>
          <ProviderButtons next={params.get('next')} />
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
