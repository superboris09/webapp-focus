import { lazy, Suspense, useRef, useState, type FormEvent } from 'react'
import GridClockBoundary from './GridClockBoundary'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { returnQuery, safeNextPath } from './returnPath'
import { signupErrors, type AccountInput } from './accountFields'
import { adoptSignedInUser, prepareAccountSwitch } from '../device/deviceSession'
import { assessSignup, idleAccount, readCurrentStudent, requestSignup, reviseAccount, type AccountResult } from './accountClient'
import AccountSummary from './AccountSummary'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'

const GridClock = lazy(() => import('./GridClock'))

const empty: AccountInput = { username: '', email: '', confirmEmail: '', password: '', confirm: '' }

function GoogleMark() {
  return (
    <svg className="provider-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.5z" />
      <path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.4 1.2-3.9 1.2-3 0-5.6-2-6.5-4.8H1.7v3c1.9 3.8 5.8 6.3 10.3 6.3z" />
      <path fill="#FBBC05" d="M5.5 14.7A7.2 7.2 0 0 1 5.1 12c0-.9.2-1.8.4-2.7V6.3H1.7A12 12 0 0 0 0 12c0 1.9.5 3.8 1.7 5.7l3.8-3z" />
      <path fill="#EA4335" d="M12 4.8c1.7 0 3.2.6 4.4 1.7l3.3-3.3C17.7 1.1 15.1 0 12 0 7.5 0 3.6 2.5 1.7 6.3l3.8 3C6.4 6.8 9 4.8 12 4.8z" />
    </svg>
  )
}

function FacebookMark() {
  return (
    <svg className="provider-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#1877F2" d="M24 12.1C24 5.4 18.6 0 12 0S0 5.4 0 12.1c0 6 4.4 11 10.1 11.9v-8.4H7.1v-3.5h3V9.4c0-3 1.8-4.6 4.5-4.6 1.3 0 2.6.2 2.6.2v2.9h-1.5c-1.5 0-1.9.9-1.9 1.8v2.2h3.3l-.5 3.5h-2.8V24C19.6 23.1 24 18.1 24 12.1z" />
    </svg>
  )
}

export default function SignupPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeNextPath(params.get('next'))
  const nextLink = returnQuery(params.get('next'))
  const reduced = usePrefersReducedMotion()
  const [input, setInput] = useState<AccountInput>(empty)
  const [result, setResult] = useState<AccountResult>(idleAccount)
  const busy = useRef(false)

  const update = (field: keyof AccountInput, value: string) => {
    const next = { ...input, [field]: value }
    setInput(next)
    setResult((current) => reviseAccount(current, signupErrors(next)))
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current) return
    const first = assessSignup(input)
    setResult(first)
    if (first.state !== 'submitting') return
    busy.current = true
    try {
      const ready = await prepareAccountSwitch(localStorage, sessionStorage)
      if (!ready.ok) {
        setResult({ state: 'unavailable', errors: {}, message: ready.message })
        return
      }
      const next = await requestSignup(input)
      setResult(next)
      if (next.state === 'authenticated') {
        const student = await readCurrentStudent()
        if (student) adoptSignedInUser(localStorage, student.id, sessionStorage)
        navigate(destination)
      }
    } finally {
      busy.current = false
    }
  }

  return (
    <>
      <SiteHeader open />
      <main className="signup-page">
        <section className="signup-copy" aria-labelledby="signup-title">
          <p className="kicker">Sign up</p>
          <h1 id="signup-title">Create the account that holds your week.</h1>
          <p>Subjects, accepted weeks, and study time belong to this login. Another student cannot open them.</p>
          <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
            <AccountSummary result={result} />
            <label>
              Username
              <input
                name="username"
                autoComplete="username"
                value={input.username}
                aria-invalid={result.errors.username ? true : undefined}
                aria-describedby={result.errors.username ? 'username-error' : undefined}
                onChange={(event) => update('username', event.target.value)}
              />
              {result.errors.username && <span id="username-error">{result.errors.username}</span>}
            </label>
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="email"
                value={input.email}
                aria-invalid={result.errors.email ? true : undefined}
                aria-describedby={result.errors.email ? 'email-error' : undefined}
                onChange={(event) => update('email', event.target.value)}
              />
              {result.errors.email && <span id="email-error">{result.errors.email}</span>}
            </label>
            <label>
              Confirm email
              <input
                name="confirmEmail"
                type="email"
                autoComplete="email"
                value={input.confirmEmail}
                aria-invalid={result.errors.confirmEmail ? true : undefined}
                aria-describedby={result.errors.confirmEmail ? 'confirm-email-error' : undefined}
                onChange={(event) => update('confirmEmail', event.target.value)}
              />
              {result.errors.confirmEmail && <span id="confirm-email-error">{result.errors.confirmEmail}</span>}
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                value={input.password}
                aria-invalid={result.errors.password ? true : undefined}
                aria-describedby={result.errors.password ? 'password-error' : undefined}
                onChange={(event) => update('password', event.target.value)}
              />
              {result.errors.password && <span id="password-error">{result.errors.password}</span>}
            </label>
            <label>
              Repeat password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                value={input.confirm}
                aria-invalid={result.errors.confirm ? true : undefined}
                aria-describedby={result.errors.confirm ? 'confirm-error' : undefined}
                onChange={(event) => update('confirm', event.target.value)}
              />
              {result.errors.confirm && <span id="confirm-error">{result.errors.confirm}</span>}
            </label>
            <p className="terms-note">
              Read the <Link to="/terms">draft terms</Link>. Creating an account does not send a confirmation email.
            </p>
            <button className="button button-solid" type="submit" disabled={result.state === 'submitting'}>
              Create account
            </button>
            <p className="switch-page">
              Already have an account? <Link to={`/login${nextLink}`}>Log in</Link>
            </p>
          </form>
          <div className="provider-block">
            <p id="provider-note" className="provider-note">
              Google and Facebook are not connected.
            </p>
            <div className="provider-list">
              <button className="provider" type="button" disabled aria-describedby="provider-note">
                <GoogleMark />
                Continue with Google
              </button>
              <button className="provider" type="button" disabled aria-describedby="provider-note">
                <FacebookMark />
                Continue with Facebook
              </button>
            </div>
          </div>
        </section>
        <div className="signup-stage">
          <GridClockBoundary>
            <Suspense fallback={null}>
              <GridClock reduced={reduced} />
            </Suspense>
          </GridClockBoundary>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
