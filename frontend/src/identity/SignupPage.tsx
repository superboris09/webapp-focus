import { lazy, Suspense, useRef, useState, type FormEvent } from 'react'
import GridClockBoundary from './GridClockBoundary'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { returnQuery, safeNextPath } from './returnPath'
import { signupErrors, type AccountInput } from './accountFields'
import { assessSignup, idleAccount, requestSignup, reviseAccount, type AccountResult } from './accountClient'
import AccountSummary from './AccountSummary'
import ProviderButtons from './ProviderButtons'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'

const GridClock = lazy(() => import('./GridClock'))

const empty: AccountInput = { username: '', email: '', confirmEmail: '', password: '', confirm: '' }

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
      const next = await requestSignup(input)
      setResult(next)
      if (next.state === 'authenticated') navigate(destination)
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
          <ProviderButtons next={params.get('next')} />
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
