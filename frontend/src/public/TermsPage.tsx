import { useI18n } from '../i18n'
import { termsLanguageClause } from '../i18n/en/terms'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'

const SECTION_IDS = [
  's1',
  's2',
  's3',
  's4',
  's5',
  's6',
  's7',
  's8',
  's9',
  's10',
  's11',
  's12',
  's13',
  's14',
  's15',
] as const

function LetteredList({ prefix }: { prefix: string }) {
  const { t } = useI18n()
  return (
    <ol className="terms-lettered">
      <li>{t(`${prefix}.a`)}</li>
      <li>{t(`${prefix}.b`)}</li>
      <li>{t(`${prefix}.c`)}</li>
      <li>{t(`${prefix}.d`)}</li>
    </ol>
  )
}

export default function TermsPage() {
  const { language, t } = useI18n()

  return (
    <>
      <SiteHeader />
      <main className="prose-page legal-page terms-page">
        <article>
          <p className="kicker">{t('terms.kicker')}</p>
          <h1>{t('terms.title')}</h1>
          <p className="terms-updated">{t('terms.lastUpdated')}</p>

          <nav className="terms-toc" aria-label={t('terms.contents')}>
            <p className="terms-toc-label">{t('terms.contents')}</p>
            <ol>
              {SECTION_IDS.map((id) => (
                <li key={id}>
                  <a href={`#terms-${id}`}>{t(`terms.${id}.title`)}</a>
                </li>
              ))}
            </ol>
          </nav>

          <section id="terms-s1" aria-labelledby="terms-s1-title">
            <h2 id="terms-s1-title">{t('terms.s1.title')}</h2>
            <p>{t('terms.s1.p11')}</p>
            <p>{t('terms.s1.p12Intro')}</p>
            <address className="terms-operator">
              <span>{t('terms.s1.operatorName')}</span>
              <span>{t('terms.s1.operatorPartners')}</span>
              <span>{t('terms.s1.operatorAddress')}</span>
              <span>{t('terms.s1.operatorEmail')}</span>
            </address>
            <p>{t('terms.s1.operatorClose')}</p>
            <p>{t('terms.s1.p13')}</p>
            <p>{t('terms.s1.p14')}</p>
          </section>

          <section id="terms-s2" aria-labelledby="terms-s2-title">
            <h2 id="terms-s2-title">{t('terms.s2.title')}</h2>
            <p>{t('terms.s2.p21')}</p>
            <p>{t('terms.s2.p22')}</p>
          </section>

          <section id="terms-s3" aria-labelledby="terms-s3-title">
            <h2 id="terms-s3-title">{t('terms.s3.title')}</h2>
            <p>{t('terms.s3.p31')}</p>
            <p>{t('terms.s3.p32')}</p>
            <p>{t('terms.s3.p33')}</p>
            <p>{t('terms.s3.p34')}</p>
          </section>

          <section id="terms-s4" aria-labelledby="terms-s4-title">
            <h2 id="terms-s4-title">{t('terms.s4.title')}</h2>
            <p>{t('terms.s4.p41')}</p>
            <p>{t('terms.s4.p42')}</p>
            <p>{t('terms.s4.p43')}</p>
          </section>

          <section id="terms-s5" aria-labelledby="terms-s5-title">
            <h2 id="terms-s5-title">{t('terms.s5.title')}</h2>
            <p>{t('terms.s5.p51')}</p>
            <p>{t('terms.s5.p52')}</p>
            <p>{t('terms.s5.p53')}</p>
            <p>{t('terms.s5.p54')}</p>
          </section>

          <section id="terms-s6" aria-labelledby="terms-s6-title">
            <h2 id="terms-s6-title">{t('terms.s6.title')}</h2>
            <p>{t('terms.s6.intro')}</p>
            <LetteredList prefix="terms.s6" />
          </section>

          <section id="terms-s7" aria-labelledby="terms-s7-title">
            <h2 id="terms-s7-title">{t('terms.s7.title')}</h2>
            <p>{t('terms.s7.p71')}</p>
            <p>{t('terms.s7.p72')}</p>
            <p>{t('terms.s7.p73')}</p>
          </section>

          <section id="terms-s8" aria-labelledby="terms-s8-title">
            <h2 id="terms-s8-title">{t('terms.s8.title')}</h2>
            <p>{t('terms.s8.body')}</p>
          </section>

          <section id="terms-s9" aria-labelledby="terms-s9-title">
            <h2 id="terms-s9-title">{t('terms.s9.title')}</h2>
            <p>{t('terms.s9.p91')}</p>
            <p>{t('terms.s9.p92')}</p>
            <p>{t('terms.s9.p93')}</p>
          </section>

          <section id="terms-s10" aria-labelledby="terms-s10-title">
            <h2 id="terms-s10-title">{t('terms.s10.title')}</h2>
            <p>{t('terms.s10.p101Intro')}</p>
            <LetteredList prefix="terms.s10" />
            <p>{t('terms.s10.p102')}</p>
            <p>{t('terms.s10.p103')}</p>
            <p>{t('terms.s10.p104')}</p>
          </section>

          <section id="terms-s11" aria-labelledby="terms-s11-title">
            <h2 id="terms-s11-title">{t('terms.s11.title')}</h2>
            <p>{t('terms.s11.p111')}</p>
            <p>{t('terms.s11.p112')}</p>
            <p>{t('terms.s11.p113')}</p>
          </section>

          <section id="terms-s12" aria-labelledby="terms-s12-title">
            <h2 id="terms-s12-title">{t('terms.s12.title')}</h2>
            <p>{t('terms.s12.p1')}</p>
            <p>{t('terms.s12.p2')}</p>
          </section>

          <section id="terms-s13" aria-labelledby="terms-s13-title">
            <h2 id="terms-s13-title">{t('terms.s13.title')}</h2>
            <p>{t('terms.s13.body')}</p>
          </section>

          <section id="terms-s14" aria-labelledby="terms-s14-title">
            <h2 id="terms-s14-title">{t('terms.s14.title')}</h2>
            <p>{t('terms.s14.body')}</p>
          </section>

          <section id="terms-s15" aria-labelledby="terms-s15-title">
            <h2 id="terms-s15-title">{t('terms.s15.title')}</h2>
            <p>{t('terms.s15.p151')}</p>
            <p>{t('terms.s15.p152')}</p>
            <p>{t('terms.s15.p153')}</p>
            <p>{t('terms.s15.p154')}</p>
            {language === 'en' ? <p>{termsLanguageClause}</p> : null}
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  )
}
