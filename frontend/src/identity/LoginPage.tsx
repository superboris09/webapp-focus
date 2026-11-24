import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { returnQuery, safeNextPath } from './returnPath'
import { loginErrors } from './accountFields'
import { adoptSignedInUser, prepareAccountSwitch } from '../device/deviceSession'
import { assessLogin, idleAccount, readCurrentStudent, requestLogin, reviseAccount, type AccountResult } from './accountClient'
import AccountSummary from './AccountSummary'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeNextPath(params.get('next'))
  const nextLink = returnQuery(params.get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [result, setResult] = useState<AccountResult>(idleAccount)
  const busy = useRef(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current) return
    const first = assessLogin(email, password)
    setResult(first)
    if (first.state !== 'submitting') return
    busy.current = true
    try {
      const ready = await prepareAccountSwitch(localStorage, sessionStorage)
      if (!ready.ok) {
        setResult({ state: 'unavailable', errors: {}, message: ready.message })
        return
      }
      const next = await requestLogin(email, password)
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
      <SiteHeader />
      <main className="account-page">
        <div className="account-copy">
          <p className="kicker">Log in</p>
          <h1>Open the week already on your account.</h1>
          <p>This page is only for a student who already has an account.</p>
        </div>
        <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
          <AccountSummary result={result} />
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={result.errors.email ? true : undefined}
              aria-describedby={result.errors.email ? 'login-email-error' : undefined}
              onChange={(event) => {
                const value = event.target.value
                setEmail(value)
                setResult((current) => reviseAccount(current, loginErrors(value, password)))
              }}
            />
            {result.errors.email && <span id="login-email-error">{result.errors.email}</span>}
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
                setResult((current) => reviseAccount(current, loginErrors(email, value)))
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
      </main>
      <SiteFooter />
    </>
  )
}
