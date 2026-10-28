import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { loginErrors } from '../accountFields'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [ready, setReady] = useState(false)

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = loginErrors(email, password)
    setErrors(next)
    setReady(Object.keys(next).length === 0)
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
        {ready ? (
          <div className="form-ready" role="status">
            <h2>Login details accepted.</h2>
            <p>Your details are ready. The study week opens next.</p>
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
              Email
              <input
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                onChange={(event) => setEmail(event.target.value)}
              />
              {errors.email && <span id="login-email-error">{errors.email}</span>}
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                onChange={(event) => setPassword(event.target.value)}
              />
              {errors.password && <span id="login-password-error">{errors.password}</span>}
            </label>
            <button className="button button-solid" type="submit">
              Log in
            </button>
            <p className="switch-page">
              New here? <Link to="/signup">Create an account</Link>
            </p>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  )
}
