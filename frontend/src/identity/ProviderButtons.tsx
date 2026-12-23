import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { oauthStartPath, readOAuthProviders, type OAuthProviders } from './accountClient'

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

export default function ProviderButtons({ next }: { next: string | null }) {
  const { t } = useI18n()
  const [providers, setProviders] = useState<OAuthProviders>({ google: false, facebook: false })

  useEffect(() => {
    let active = true
    readOAuthProviders().then((status) => {
      if (active) setProviders(status)
    })
    return () => {
      active = false
    }
  }, [])

  if (!providers.google && !providers.facebook) return null

  return (
    <div className="provider-block">
      <p className="signup-or">{t('auth.or')}</p>
      <div className="provider-list">
        {providers.google && (
          <a className="provider" href={oauthStartPath('google', next)}>
            <GoogleMark />
            {t('auth.continueGoogle')}
          </a>
        )}
        {providers.facebook && (
          <a className="provider" href={oauthStartPath('facebook', next)}>
            <FacebookMark />
            {t('auth.continueFacebook')}
          </a>
        )}
      </div>
    </div>
  )
}
