import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { signupErrors, type AccountInput } from '../accountFields'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { usePrefersReducedMotion } from '../usePrefersReducedMotion'

const GridClock = lazy(() => import('../components/GridClock'))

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
  const reduced = usePrefersReducedMotion()
  const [input, setInput] = useState<AccountInput>(empty)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState('')

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = signupErrors(input)
    setErrors(next)
    setReady(Object.keys(next).length === 0)
    if (Object.keys(next).length === 0) setNotice('')
  }

  const provider = (name: string) => {
    setNotice(`${name} sign-in is not connected yet. Create the account with a username instead.`)
  }

  return (
    <>
      <SiteHeader open />
      <main className="signup-page">
        <section className="signup-copy" aria-labelledby="signup-title">
          <p className="kicker">Sign up</p>
          <h1 id="signup-title">Create the account that holds your week.</h1>
          <p>Subjects, accepted weeks, and study time belong to this login. Another student cannot open them.</p>
          {notice && (
            <p className="form-alert" role="status">
              {notice}
            </p>
          )}
          <div className="provider-list">
            <button className="provider" type="button" onClick={() => provider('Google')}>
              <GoogleMark />
              Continue with Google
            </button>
            <button className="provider" type="button" onClick={() => provider('Facebook')}>
              <FacebookMark />
              Continue with Facebook
            </button>
          </div>
          <p className="signup-or">or choose your own</p>
          {ready ? (
            <div className="form-ready" role="status">
              <h2>Check {input.email.trim()}.</h2>
              <p>
                {input.username.trim()}, the confirmation note is ready to send. The study week opens after that
                address is confirmed. No message has been sent yet.
              </p>
              <Link to="/">Return to the introduction</Link>
            </div>
          ) : (
            <form className="account-form" onSubmit={onSubmit} noValidate>
              {Object.keys(errors).length > 0 && (
                <p className="form-alert" role="alert">
                  Check the highlighted fields.
                </p>
              )}
              <label>
                Username
                <input
                  name="username"
                  autoComplete="username"
                  value={input.username}
                  aria-invalid={errors.username ? true : undefined}
                  aria-describedby={errors.username ? 'username-error' : undefined}
                  onChange={(event) => setInput({ ...input, username: event.target.value })}
                />
                {errors.username && <span id="username-error">{errors.username}</span>}
              </label>
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={input.email}
                  aria-invalid={errors.email ? true : undefined}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  onChange={(event) => setInput({ ...input, email: event.target.value })}
                />
                {errors.email && <span id="email-error">{errors.email}</span>}
              </label>
              <label>
                Confirm email
                <input
                  name="confirmEmail"
                  type="email"
                  autoComplete="email"
                  value={input.confirmEmail}
                  aria-invalid={errors.confirmEmail ? true : undefined}
                  aria-describedby={errors.confirmEmail ? 'confirm-email-error' : undefined}
                  onChange={(event) => setInput({ ...input, confirmEmail: event.target.value })}
                />
                {errors.confirmEmail && <span id="confirm-email-error">{errors.confirmEmail}</span>}
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  value={input.password}
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  onChange={(event) => setInput({ ...input, password: event.target.value })}
                />
                {errors.password && <span id="password-error">{errors.password}</span>}
              </label>
              <label>
                Repeat password
                <input
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  value={input.confirm}
                  aria-invalid={errors.confirm ? true : undefined}
                  aria-describedby={errors.confirm ? 'confirm-error' : undefined}
                  onChange={(event) => setInput({ ...input, confirm: event.target.value })}
                />
                {errors.confirm && <span id="confirm-error">{errors.confirm}</span>}
              </label>
              <button className="button button-solid" type="submit">
                Create account
              </button>
              <p className="switch-page">
                Already have an account? <Link to="/login">Log in</Link>
              </p>
            </form>
          )}
        </section>
        <div className="signup-stage">
          <Suspense fallback={null}>
            <GridClock reduced={reduced} />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
