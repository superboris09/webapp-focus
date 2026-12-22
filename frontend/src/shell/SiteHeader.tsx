import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import type { MotionValue } from 'framer-motion'
import { applyHeaderSession, completeLogout } from '../device'
import { readAccountSession, requestLogout, type Student } from '../identity/accountClient'
import { useI18n } from '../i18n'
import { useTheme } from '../public/useTheme'

function smoothstep(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

export default function SiteHeader({ scene, open = false }: { scene?: MotionValue<number>; open?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const loggingOut = useRef(false)
  const { pathname } = useLocation()
  const { theme, toggleTheme } = useTheme()
  const { language, setLanguage, t } = useI18n()
  const dark = theme === 'dark'
  const german = language === 'de'
  const onDashboard = pathname === '/dashboard'
  const onTimer = pathname === '/timer' || pathname === '/focus'
  const onTimetable = pathname === '/timetable' || pathname.startsWith('/timetable/')
  const onNotes = pathname === '/notes' || pathname.startsWith('/notes/')
  const [student, setStudent] = useState<Student | null>(null)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState(false)

  useEffect(() => {
    let active = true
    readAccountSession().then((session) => {
      if (active) setStudent(applyHeaderSession(localStorage, session))
    })
    return () => {
      active = false
    }
  }, [])

  const onLogout = async () => {
    if (loggingOut.current) return
    loggingOut.current = true
    setLogoutBusy(true)
    setLogoutError(false)
    try {
      await requestLogout()
      completeLogout(localStorage)
      setStudent(null)
    } finally {
      loggingOut.current = false
      setLogoutBusy(false)
    }
  }

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const apply = () => {
      document.documentElement.style.setProperty('--header-h', `${el.getBoundingClientRect().height}px`)
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!scene) {
      el.style.setProperty('--header-mix', '1')
      return
    }
    const apply = (value: number) => {
      const mix = 0.04 + smoothstep(value / 0.72) * 0.28
      el.style.setProperty('--header-mix', mix.toFixed(3))
    }
    apply(scene.get())
    return scene.on('change', apply)
  }, [scene])

  return (
    <header className={open ? 'site-header site-header-open' : 'site-header'} ref={ref}>
      <Link
        className="wordmark"
        to="/"
        aria-label={t('nav.home')}
        onClick={(event) => {
          if (window.location.pathname === '/') event.preventDefault()
          window.scrollTo(0, 0)
        }}
      >
        <span className="wordmark-mark" aria-hidden="true" />
        Focus
      </Link>
      <nav className="header-nav" aria-label={t('nav.site')}>
        <button
          type="button"
          className="theme-switch"
          role="switch"
          aria-checked={dark}
          aria-label={dark ? t('nav.darkTheme') : t('nav.dayTheme')}
          onClick={toggleTheme}
        >
          <span className="theme-switch-track" aria-hidden="true">
            <span className="theme-switch-thumb" />
          </span>
          {dark ? t('nav.dark') : t('nav.day')}
        </button>
        <button
          type="button"
          className="theme-switch language-switch"
          role="switch"
          aria-checked={german}
          aria-label={t('nav.languageSwitch')}
          onClick={() => setLanguage(german ? 'en' : 'de')}
        >
          <span className={german ? 'language-code' : 'language-code is-active'}>EN</span>
          <span className="theme-switch-track" aria-hidden="true">
            <span className="theme-switch-thumb" />
          </span>
          <span className={german ? 'language-code is-active' : 'language-code'}>DE</span>
        </button>
        <Link className="text-link" to="/dashboard" aria-current={onDashboard ? 'page' : undefined}>
          {t('nav.dashboard')}
        </Link>
        <Link className="text-link" to="/timer" aria-current={onTimer ? 'page' : undefined}>
          {t('nav.timer')}
        </Link>
        <Link className="text-link" to="/timetable" aria-current={onTimetable ? 'page' : undefined}>
          {t('nav.timetable')}
        </Link>
        <Link className="text-link" to="/study" aria-current={pathname === '/study' ? 'page' : undefined}>
          {t('nav.study')}
        </Link>
        <Link className="text-link" to="/flashcards" aria-current={pathname === '/flashcards' ? 'page' : undefined}>
          {t('nav.flashcards')}
        </Link>
        <Link className="text-link" to="/notes" aria-current={onNotes ? 'page' : undefined}>
          {t('nav.notes')}
        </Link>
        {student ? (
          <>
            {student.username ? (
              <span className="header-student">
                <span className="sr-only">{t('nav.signedInAs')}</span>
                {student.username}
              </span>
            ) : null}
            <button type="button" className="button button-solid" onClick={onLogout} disabled={logoutBusy}>
              {t('nav.logOut')}
            </button>
            {logoutError && (
              <span className="header-alert" role="alert">
                {t('nav.logOutFailed')}
              </span>
            )}
          </>
        ) : (
          <>
            <NavLink className="text-link" to="/login">
              {t('nav.logIn')}
            </NavLink>
            <NavLink className="button button-solid" to="/signup">
              {t('nav.signUp')}
            </NavLink>
          </>
        )}
      </nav>
    </header>
  )
}
