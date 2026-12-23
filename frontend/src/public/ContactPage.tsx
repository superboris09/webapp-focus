import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function ContactPage() {
  const { t } = useI18n()
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">{t('home.contactKicker')}</p>
        <h1>{t('home.contactTitle')}</h1>
        <p>{t('home.contactLead')}</p>
        <section id="offices" aria-labelledby="offices-title">
          <h2 id="offices-title">{t('home.offices')}</h2>
          <p>{t('home.officesEmpty')}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
