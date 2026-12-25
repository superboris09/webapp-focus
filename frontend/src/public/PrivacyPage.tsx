import { useI18n } from '../i18n'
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
  's16',
  's17',
  's18',
  's19',
  's20',
  's21',
] as const

function sectionHref(id: (typeof SECTION_IDS)[number]) {
  return id === 's16' ? '#data-deletion' : `#privacy-${id}`
}

function sectionDomId(id: (typeof SECTION_IDS)[number]) {
  return id === 's16' ? 'data-deletion' : `privacy-${id}`
}

function LetteredList({ prefix, items }: { prefix: string; items: readonly string[] }) {
  const { t } = useI18n()
  return (
    <ol className="terms-lettered">
      {items.map((item) => (
        <li key={item}>{t(`${prefix}.${item}`)}</li>
      ))}
    </ol>
  )
}

export default function PrivacyPage() {
  const { t } = useI18n()

  return (
    <>
      <SiteHeader />
      <main className="prose-page legal-page privacy-page">
        <article>
          <p className="kicker">{t('privacy.kicker')}</p>
          <h1>{t('privacy.title')}</h1>
          <p className="terms-updated">{t('privacy.lastUpdated')}</p>

          <nav className="terms-toc" aria-label={t('privacy.contents')}>
            <p className="terms-toc-label">{t('privacy.contents')}</p>
            <ol>
              {SECTION_IDS.map((id) => (
                <li key={id}>
                  <a href={sectionHref(id)}>{t(`privacy.${id}.title`)}</a>
                </li>
              ))}
            </ol>
          </nav>

          <section id={sectionDomId('s1')} aria-labelledby="privacy-s1-title">
            <h2 id="privacy-s1-title">{t('privacy.s1.title')}</h2>
            <p>{t('privacy.s1.intro')}</p>
            <address className="terms-operator">
              <span>{t('privacy.s1.operatorName')}</span>
              <span>{t('privacy.s1.operatorPartners')}</span>
              <span>{t('privacy.s1.street')}</span>
              <span>{t('privacy.s1.postal')}</span>
              <span>{t('privacy.s1.email')}</span>
            </address>
          </section>

          <section id={sectionDomId('s2')} aria-labelledby="privacy-s2-title">
            <h2 id="privacy-s2-title">{t('privacy.s2.title')}</h2>
            <p>{t('privacy.s2.body')}</p>
          </section>

          <section id={sectionDomId('s3')} aria-labelledby="privacy-s3-title">
            <h2 id="privacy-s3-title">{t('privacy.s3.title')}</h2>
            <p>{t('privacy.s3.p31')}</p>
            <p>{t('privacy.s3.p32')}</p>
            <p>{t('privacy.s3.p33')}</p>
          </section>

          <section id={sectionDomId('s4')} aria-labelledby="privacy-s4-title">
            <h2 id="privacy-s4-title">{t('privacy.s4.title')}</h2>
            <p>{t('privacy.s4.p41')}</p>
            <p>{t('privacy.s4.p42')}</p>
            <LetteredList prefix="privacy.s4" items={['a', 'b', 'c', 'd']} />
            <p>{t('privacy.s4.p43')}</p>
            <p>{t('privacy.s4.p44')}</p>
            <p>{t('privacy.s4.p45')}</p>
            <p>{t('privacy.s4.p46')}</p>
          </section>

          <section id={sectionDomId('s5')} aria-labelledby="privacy-s5-title">
            <h2 id="privacy-s5-title">{t('privacy.s5.title')}</h2>
            <p>{t('privacy.s5.p51')}</p>
            <p>{t('privacy.s5.p52')}</p>
            <p>{t('privacy.s5.p53')}</p>
            <p>{t('privacy.s5.p54')}</p>
          </section>

          <section id={sectionDomId('s6')} aria-labelledby="privacy-s6-title">
            <h2 id="privacy-s6-title">{t('privacy.s6.title')}</h2>
            <p>{t('privacy.s6.p61')}</p>
            <p>{t('privacy.s6.p62')}</p>
            <p>{t('privacy.s6.p63')}</p>
            <p>{t('privacy.s6.p64')}</p>
            <p>{t('privacy.s6.p65')}</p>
          </section>

          <section id={sectionDomId('s7')} aria-labelledby="privacy-s7-title">
            <h2 id="privacy-s7-title">{t('privacy.s7.title')}</h2>
            <p>{t('privacy.s7.p71')}</p>
            <p>{t('privacy.s7.p72')}</p>
          </section>

          <section id={sectionDomId('s8')} aria-labelledby="privacy-s8-title">
            <h2 id="privacy-s8-title">{t('privacy.s8.title')}</h2>
            <p>{t('privacy.s8.p81')}</p>
            <p>{t('privacy.s8.p82')}</p>
            <p>{t('privacy.s8.p83')}</p>
            <p>{t('privacy.s8.p84')}</p>
          </section>

          <section id={sectionDomId('s9')} aria-labelledby="privacy-s9-title">
            <h2 id="privacy-s9-title">{t('privacy.s9.title')}</h2>
            <p>{t('privacy.s9.p91')}</p>
            <p>{t('privacy.s9.p92')}</p>
            <p>{t('privacy.s9.p93')}</p>
          </section>

          <section id={sectionDomId('s10')} aria-labelledby="privacy-s10-title">
            <h2 id="privacy-s10-title">{t('privacy.s10.title')}</h2>
            <p>{t('privacy.s10.body')}</p>
          </section>

          <section id={sectionDomId('s11')} aria-labelledby="privacy-s11-title">
            <h2 id="privacy-s11-title">{t('privacy.s11.title')}</h2>
            <p>{t('privacy.s11.body')}</p>
          </section>

          <section id={sectionDomId('s12')} aria-labelledby="privacy-s12-title">
            <h2 id="privacy-s12-title">{t('privacy.s12.title')}</h2>
            <p>{t('privacy.s12.body')}</p>
          </section>

          <section id={sectionDomId('s13')} aria-labelledby="privacy-s13-title">
            <h2 id="privacy-s13-title">{t('privacy.s13.title')}</h2>
            <p>{t('privacy.s13.body')}</p>
          </section>

          <section id={sectionDomId('s14')} aria-labelledby="privacy-s14-title">
            <h2 id="privacy-s14-title">{t('privacy.s14.title')}</h2>
            <p>{t('privacy.s14.p141')}</p>
            <p>{t('privacy.s14.p142')}</p>
            <p>{t('privacy.s14.p143')}</p>
            <p>{t('privacy.s14.p144')}</p>
            <p>{t('privacy.s14.p145')}</p>
          </section>

          <section id={sectionDomId('s15')} aria-labelledby="privacy-s15-title">
            <h2 id="privacy-s15-title">{t('privacy.s15.title')}</h2>
            <p>{t('privacy.s15.body')}</p>
          </section>

          <section id="data-deletion" aria-labelledby="privacy-s16-title">
            <h2 id="privacy-s16-title">{t('privacy.s16.title')}</h2>
            <p>{t('privacy.s16.intro')}</p>
            <LetteredList prefix="privacy.s16" items={['a', 'b', 'c']} />
          </section>

          <section id={sectionDomId('s17')} aria-labelledby="privacy-s17-title">
            <h2 id="privacy-s17-title">{t('privacy.s17.title')}</h2>
            <p>{t('privacy.s17.body')}</p>
          </section>

          <section id={sectionDomId('s18')} aria-labelledby="privacy-s18-title">
            <h2 id="privacy-s18-title">{t('privacy.s18.title')}</h2>
            <p>{t('privacy.s18.intro')}</p>
            <address className="terms-operator">
              <span>{t('privacy.s18.authority')}</span>
              <span>{t('privacy.s18.address')}</span>
              <span>{t('privacy.s18.website')}</span>
            </address>
          </section>

          <section id={sectionDomId('s19')} aria-labelledby="privacy-s19-title">
            <h2 id="privacy-s19-title">{t('privacy.s19.title')}</h2>
            <p>{t('privacy.s19.body')}</p>
          </section>

          <section id={sectionDomId('s20')} aria-labelledby="privacy-s20-title">
            <h2 id="privacy-s20-title">{t('privacy.s20.title')}</h2>
            <p>{t('privacy.s20.body')}</p>
          </section>

          <section id={sectionDomId('s21')} aria-labelledby="privacy-s21-title">
            <h2 id="privacy-s21-title">{t('privacy.s21.title')}</h2>
            <p>{t('privacy.s21.body')}</p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  )
}
