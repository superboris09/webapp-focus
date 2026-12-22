import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'

export default function SiteFooter() {
  const { t } = useI18n()
  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <strong>Focus</strong>
        <p>{t('nav.footer')}</p>
      </div>
      <nav aria-label={t('nav.footerNav')}>
        <Link to="/terms">{t('nav.terms')}</Link>
        <Link to="/contact">{t('nav.contact')}</Link>
        <Link to="/contact#offices">{t('nav.offices')}</Link>
      </nav>
    </footer>
  )
}
