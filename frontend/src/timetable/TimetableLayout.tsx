import { Link, NavLink, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import SiteHeader from '../shell/SiteHeader'
import ModuleDataStatus, { ModuleReloadButton } from '../components/modules/ModuleDataStatus'
import { WeeklyPlanningProvider, usePlanningSettings } from './planning/WeeklyPlanningProvider'
import { LearningBlockProvider, useLearningBlocks } from './learning-blocks/LearningBlockProvider'
import { WeeklyPlanPreviewProvider } from './planning/WeeklyPlanPreviewProvider'
import './timetable.css'
import FeedbackMessage from './ui/FeedbackMessage'

export function LearningDataErrors() {
  const activity = useLearningBlocks(), planning = usePlanningSettings()
  return <>{[{ name: 'Lerndaten', state: activity, reload: activity.reload }, { name: 'Planungseinstellungen', state: planning, reload: () => planning.store.reload() }].filter(source => source.state.error).map(({ name, state, reload }) =>
    <FeedbackMessage key={name} kind="error" title={`${name} konnten nicht aktualisiert werden`}>
      <p>{state.error!.message} Vorhandene Daten werden nicht zurückgesetzt.</p>
      <button type="button" disabled={state.isLoading || state.isSaving} onClick={() => { void reload().catch(() => undefined) }}>{name} neu laden</button>
    </FeedbackMessage>)}</>
}

export default function TimetableLayout() {
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  useEffect(() => {
    if (previousPath.current !== pathname) document.getElementById('learning-content')?.focus({ preventScroll: true })
    previousPath.current = pathname
  }, [pathname])
  return <WeeklyPlanningProvider><LearningBlockProvider><WeeklyPlanPreviewProvider><div className="learning-shell">
    <a className="focus-skip-link" href="#learning-content">Zum Lernbereich springen</a>
    <SiteHeader />
    <main className="timetable-page module-area">
      <div className="timetable-heading">
        <h1 className="focus-sr-only">Dein Studium im Blick.</h1>
        <nav className="timetable-nav" aria-label="Lernbereiche">
          <NavLink to="/timetable" end>Heute</NavLink>
          <NavLink to="/timetable/calendar">Kalender</NavLink>
          <NavLink to="/timetable/progress">Fortschritt</NavLink>
          <NavLink to="/timetable/modules">Module</NavLink>
        </nav>
        <div className="timetable-secondary">
          <Link to="/dashboard">Zum Dashboard</Link>
          <Link to="/timetable/settings">Planungseinstellungen</Link>
          <details className="timetable-info"><summary>Info und Daten</summary>
            <strong>Vorläufig lokal gespeichert</strong>
            <p>Deine Daten bleiben nur in diesem Browser und sind keinem Benutzerkonto zugeordnet.
              Es gibt keine Synchronisierung. Beim Löschen der Browserdaten gehen sie verloren.
              Timetable und Demo-Testbereich verwenden dieselben Module.</p>
            <ModuleReloadButton />
            <Link to="/demo/modules">Demo-Testbereich öffnen</Link>
          </details>
        </div>
      </div>
      <div id="learning-content" tabIndex={-1}><LearningDataErrors /><ModuleDataStatus showReload={false} /></div>
    </main>
  </div></WeeklyPlanPreviewProvider></LearningBlockProvider></WeeklyPlanningProvider>
}
