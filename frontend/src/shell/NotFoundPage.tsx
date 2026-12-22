import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

export default function NotFoundPage() {
  const { t } = useI18n()
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">{t('nav.notFoundKicker')}</p>
        <h1>{t('nav.notFoundTitle')}</h1>
        <p>
          {t('nav.notFoundBody')} <Link to="/">{t('nav.notFoundHome')}</Link>.
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
