import { useI18n } from '../i18n'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

export default function RouteFailedPage({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">{t('nav.pageFailedKicker')}</p>
        <h1>{t('nav.pageFailedTitle')}</h1>
        <p>{t('nav.pageFailedBody')}</p>
        <button type="button" className="button button-solid" onClick={onRetry}>
          {t('nav.pageFailedRetry')}
        </button>
      </main>
      <SiteFooter />
    </>
  )
}
