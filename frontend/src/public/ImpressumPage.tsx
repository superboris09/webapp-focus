import { useI18n } from '../i18n'
import { impressumBindingNote } from '../i18n/en/impressum'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

export default function ImpressumPage() {
  const { language, t } = useI18n()

  return (
    <>
      <SiteHeader />
      <main className="prose-page legal-page impressum-page">
        <article>
          <p className="kicker">{t('impressum.kicker')}</p>
          <h1>{t('impressum.title')}</h1>
          <p>{t('impressum.ddg')}</p>

          <address className="terms-operator">
            <span>{t('impressum.operatorName')}</span>
            <span>{t('impressum.represented')}</span>
            <span>{t('impressum.street')}</span>
            <span>{t('impressum.postal')}</span>
            <span>{t('impressum.country')}</span>
          </address>

          <section aria-labelledby="impressum-contact">
            <h2 id="impressum-contact">{t('impressum.contactTitle')}</h2>
            <p>{t('impressum.email')}</p>
            <p>{t('impressum.secondChannelNote')}</p>
            <p>{t('impressum.phone')}</p>
            <p>{t('impressum.or')}</p>
            <p>{t('impressum.contactForm')}</p>
          </section>

          <section>
            <p>{t('impressum.vatNote')}</p>
            <p>{t('impressum.vat')}</p>
          </section>

          <section>
            <p>{t('impressum.registerNote')}</p>
            <p>{t('impressum.registerEntry')}</p>
            <p>{t('impressum.registerNumber')}</p>
          </section>

          <section>
            <p>{t('impressum.editorialNote')}</p>
            <p>{t('impressum.editorialTitle')}</p>
            <p>{t('impressum.editorialName')}</p>
            <p>{t('impressum.editorialAddress')}</p>
          </section>

          <section aria-labelledby="impressum-dsa">
            <h2 id="impressum-dsa">{t('impressum.dsaTitle')}</h2>
            <p>{t('impressum.dsaContact')}</p>
            <p>{t('impressum.dsaLanguages')}</p>
            <p>{t('impressum.dsaReport')}</p>
          </section>

          <section aria-labelledby="impressum-vsbg">
            <h2 id="impressum-vsbg">{t('impressum.vsbgTitle')}</h2>
            <p>{t('impressum.vsbgBody')}</p>
          </section>

          <section aria-labelledby="impressum-copyright">
            <h2 id="impressum-copyright">{t('impressum.copyrightTitle')}</h2>
            <p>{t('impressum.copyrightBody')}</p>
          </section>

          <section aria-labelledby="impressum-liability">
            <h2 id="impressum-liability">{t('impressum.liabilityTitle')}</h2>
            <p>{t('impressum.liabilityBody')}</p>
          </section>

          {language === 'en' ? <p>{impressumBindingNote}</p> : null}
        </article>
      </main>
      <SiteFooter />
    </>
  )
}
