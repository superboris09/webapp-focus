import { lazy, Suspense, useRef, useState, type FormEvent } from 'react'
import GridClockBoundary from './GridClockBoundary'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { returnQuery, safeNextPath } from './returnPath'
import { signupErrors, type AccountInput } from './accountFields'
import { assessSignup, idleAccount, requestSignup, reviseAccount, type AccountResult } from './accountClient'
import { notifySessionChanged } from './guestSession'
import AccountSummary from './AccountSummary'
import ContinueAsGuest from './ContinueAsGuest'
import ProviderButtons from './ProviderButtons'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'

const GridClock = lazy(() => import('./GridClock'))

const empty: AccountInput = { username: '', email: '', confirmEmail: '', password: '', confirm: '' }

export default function SignupPage() {
  const { t } = useI18n()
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
      <SiteHeader open />
      <main className="signup-page">
        <section className="signup-copy" aria-labelledby="signup-title">
          <p className="kicker">{t('auth.signupKicker')}</p>
          <h1 id="signup-title">{t('auth.signupTitle')}</h1>
          <p>{t('auth.signupLead')}</p>
          <form className="account-form" onSubmit={onSubmit} noValidate aria-busy={result.state === 'submitting'}>
            <AccountSummary result={result} />
            <label>
              {t('auth.username')}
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
              {t('auth.email')}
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
              {t('auth.confirmEmail')}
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
              {t('auth.password')}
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
              {t('auth.repeatPassword')}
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
              {t('legal.signupNoticeBefore')}
              <Link to="/terms">{t('legal.signupTerms')}</Link>
              {t('legal.signupNoticeMid')}
              <Link to="/privacy">{t('legal.signupPrivacy')}</Link>
              {t('legal.signupNoticeAfter')}
            </p>
            <button className="button button-solid" type="submit" disabled={result.state === 'submitting'}>
              {t('auth.createAccountButton')}
            </button>
            <p className="switch-page">
              {t('auth.alreadyHave')} <Link to={`/login${nextLink}`}>{t('auth.logIn')}</Link>
            </p>
          </form>
          <ProviderButtons next={params.get('next')} />
          <ContinueAsGuest next="/dashboard" />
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
