import { Link, NavLink, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import ModuleDataStatus, { ModuleReloadButton } from '../components/modules/ModuleDataStatus'
import { WeeklyPlanningProvider, usePlanningSettings } from './planning/WeeklyPlanningProvider'
import { LearningBlockProvider, useLearningBlocks } from './learning-blocks/LearningBlockProvider'
import { WeeklyPlanPreviewProvider } from './planning/WeeklyPlanPreviewProvider'
import './timetable.css'
import FeedbackMessage from './ui/FeedbackMessage'
import AccountImportBanner from '../learning-sync/AccountImportBanner'

export function LearningDataErrors() {
  const { t } = useI18n()
  const activity = useLearningBlocks(), planning = usePlanningSettings()
  return <>{[{ name: t('timetable.learningData'), state: activity, reload: activity.reload }, { name: t('timetable.planningSettings'), state: planning, reload: () => planning.store.reload() }].filter(source => source.state.error).map(({ name, state, reload }) =>
    <FeedbackMessage key={name} kind="error" title={t('timetable.sourceReloadFailed', { name })}>
      <p>{t('timetable.sourceKept', { message: state.error!.message })}</p>
      <button type="button" disabled={state.isLoading || state.isSaving} onClick={() => { void reload().catch(() => undefined) }}>{t('timetable.reloadNamed', { name })}</button>
    </FeedbackMessage>)}</>
}

export default function TimetableLayout() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  useEffect(() => {
    if (previousPath.current !== pathname) document.getElementById('learning-content')?.focus({ preventScroll: true })
    previousPath.current = pathname
  }, [pathname])
  return <WeeklyPlanningProvider><LearningBlockProvider><WeeklyPlanPreviewProvider><div className="learning-shell">
    <a className="focus-skip-link" href="#learning-content">{t('timetable.skip')}</a>
    <SiteHeader />
    <main className="timetable-page module-area">
      <div className="timetable-heading">
        <h1 className="focus-sr-only">{t('timetable.heading')}</h1>
        <nav className="timetable-nav" aria-label={t('timetable.areas')}>
          <NavLink to="/timetable" end>{t('timetable.today')}</NavLink>
          <NavLink to="/timetable/calendar">{t('timetable.calendar')}</NavLink>
          <NavLink to="/timetable/progress">{t('timetable.progress')}</NavLink>
          <NavLink to="/timetable/modules">{t('timetable.modules')}</NavLink>
        </nav>
        <div className="timetable-secondary">
          <Link to="/dashboard">{t('timetable.toDashboard')}</Link>
          <Link to="/timetable/settings">{t('timetable.settings')}</Link>
          <details className="timetable-info"><summary>{t('timetable.infoAndData')}</summary>
            <strong>{t('timetable.storedLocally')}</strong>
            <p>{t('timetable.localOnly')}</p>
            <ModuleReloadButton />
            <Link to="/demo/modules">{t('timetable.openDemo')}</Link>
          </details>
        </div>
      </div>
      <div id="learning-content" tabIndex={-1}><AccountImportBanner /><LearningDataErrors /><ModuleDataStatus showReload={false} /></div>
    </main>
    <SiteFooter compact />
  </div></WeeklyPlanPreviewProvider></LearningBlockProvider></WeeklyPlanningProvider>
}
