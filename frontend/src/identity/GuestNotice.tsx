import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { completeLogout } from '../device'
import { useI18n } from '../i18n'
import { readAccountSession, requestEndGuest } from './accountClient'
import { SESSION_CHANGED_EVENT, clearGuestTabMarker, ensureGuestSessionReady, notifySessionChanged } from './guestSession'

export default function GuestNotice() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [guest, setGuest] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const leaving = useRef(false)

  useEffect(() => {
    let active = true
    const refresh = () => {
      void ensureGuestSessionReady().then(async () => {
        const session = await readAccountSession()
        if (active) setGuest(session.state === 'in' && session.student.isGuest === true)
      })
    }
    refresh()
    window.addEventListener(SESSION_CHANGED_EVENT, refresh)
    return () => {
      active = false
      window.removeEventListener(SESSION_CHANGED_EVENT, refresh)
    }
  }, [pathname])

  if (!guest) return null

  const onExit = async () => {
    if (leaving.current) return
    leaving.current = true
    setBusy(true)
    setError(false)
    try {
      const ended = await requestEndGuest()
      if (!ended.server) {
        setError(true)
        return
      }
      clearGuestTabMarker()
      completeLogout(localStorage)
      setGuest(false)
      notifySessionChanged()
      navigate('/')
    } finally {
      leaving.current = false
      setBusy(false)
    }
  }

  return (
    <aside className="guest-notice" aria-label={t('auth.guestNoticeLabel')}>
      <span className="guest-badge">{t('auth.guestBadge')}</span>
      <p>{t('auth.guestNotice')}</p>
      <Link className="text-link" to="/signup">
        {t('auth.guestSignUp')}
      </Link>
      <button type="button" className="button" onClick={() => void onExit()} disabled={busy}>
        {t('auth.exitGuest')}
      </button>
      {error ? (
        <span className="header-alert" role="alert">
          {t('auth.exitGuestFailed')}
        </span>
      ) : null}
    </aside>
  )
}
