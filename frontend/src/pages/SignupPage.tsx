import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { signupErrors, type AccountInput } from '../accountFields'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'

const empty: AccountInput = { name: '', email: '', password: '', confirm: '' }

export default function SignupPage() {
  const [input, setInput] = useState<AccountInput>(empty)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [ready, setReady] = useState(false)

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = signupErrors(input)
    setErrors(next)
    setReady(Object.keys(next).length === 0)
  }

  return (
    <>
      <SiteHeader />
      <main className="account-page">
        <div className="account-copy">
          <p className="kicker">Sign up</p>
          <h1>Create the account that holds your week.</h1>
          <p>Subjects, accepted weeks, and study time belong to this login. Another student cannot open them.</p>
        </div>
        {ready ? (
          <div className="form-ready" role="status">
            <h2>Account details accepted.</h2>
            <p>{input.name.trim()}, your details are ready. The study week opens next.</p>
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
              Name
              <input
                name="name"
                autoComplete="name"
                value={input.name}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? 'name-error' : undefined}
                onChange={(event) => setInput({ ...input, name: event.target.value })}
              />
              {errors.name && <span id="name-error">{errors.name}</span>}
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
      </main>
      <SiteFooter />
    </>
  )
}
