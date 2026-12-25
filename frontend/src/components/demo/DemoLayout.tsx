import { Link, NavLink } from 'react-router-dom'
import { useI18n } from '../../i18n'
import ModuleDataStatus from '../modules/ModuleDataStatus'
import SiteFooter from '../../shell/SiteFooter'
import '../../demo.css'

export default function DemoLayout() {
  const { t } = useI18n()
  return (
    <div className="focus-demo module-area">
      <header className="focus-demo-header">
        <Link to="/demo/modules">Focus · Demo</Link>
        <nav aria-label={t('modules.demoNav')}>
          <NavLink to="/demo/modules">{t('timetable.modules')}</NavLink>
          <Link to="/timetable">{t('nav.timetable')}</Link>
          <Link to="/">{t('modules.demoHome')}</Link>
        </nav>
      </header>
      <main className="focus-demo-main">
        <aside className="focus-demo-notice" aria-label={t('modules.demoNotice')}>
          <strong>{t('modules.demoMode')}</strong>
          <p>{t('modules.demoStorage')}</p>
          <p>{t('modules.demoShared')}</p>
        </aside>
        <ModuleDataStatus />
      </main>
      <SiteFooter compact />
    </div>
  )
}
