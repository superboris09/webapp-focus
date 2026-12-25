import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n'
import { requestGuest } from './accountClient'
import { clearGuestTabMarker, ensureGuestSessionReady, notifySessionChanged, writeGuestTabMarker } from './guestSession'

export default function ContinueAsGuest({ next = '/dashboard' }: { next?: string } = {}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const busy = useRef(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const onClick = async () => {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      await ensureGuestSessionReady()
      writeGuestTabMarker()
      const result = await requestGuest()
      if (result.state === 'authenticated') {
        notifySessionChanged()
        navigate(next || '/dashboard')
        return
      }
      clearGuestTabMarker()
      setError(result.message || t('auth.guestUnavailable'))
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return (
    <div className="guest-entry">
      <button
        type="button"
        className="button guest-entry-button"
        onClick={() => void onClick()}
        disabled={pending}
        aria-label={t('auth.continueAsGuest')}
      >
        {pending ? t('auth.guestStarting') : t('auth.continueAsGuest')}
      </button>
      {error ? (
        <p className="form-alert" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
