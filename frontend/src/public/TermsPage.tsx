import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function TermsPage() {
  const { t } = useI18n()
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">{t('home.termsKicker')}</p>
        <h1>{t('home.termsTitle')}</h1>
        <p>{t('home.termsP1')}</p>
        <p>{t('home.termsP2')}</p>
        <p>
          <Link to="/contact">{t('home.termsContact')}</Link>
          {t('home.termsP3After')}
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
