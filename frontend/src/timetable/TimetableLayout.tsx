import { Link, NavLink, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import SiteHeader from '../shell/SiteHeader'
import ModuleDataStatus from '../components/modules/ModuleDataStatus'
import { WeeklyPlanningProvider } from './planning/WeeklyPlanningProvider'
import { LearningBlockProvider } from './learning-blocks/LearningBlockProvider'
import { WeeklyPlanPreviewProvider } from './planning/WeeklyPlanPreviewProvider'
import './timetable.css'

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
        <p className="kicker">Focus / Lernen</p>
        <h1>Dein Studium im Blick.</h1>
        <nav className="timetable-nav" aria-label="Lernbereiche">
          <NavLink to="/timetable" end>Heute</NavLink>
          <NavLink to="/timetable/calendar">Kalender</NavLink>
          <NavLink to="/timetable/progress">Fortschritt</NavLink>
          <NavLink to="/timetable/modules">Module</NavLink>
        </nav>
        <div className="timetable-secondary">
          <Link to="/dashboard">Zum Dashboard</Link>
          <Link to="/timetable/settings">Planungseinstellungen</Link>
        </div>
      </div>
      <details className="timetable-storage">
        <summary>Vorläufig lokal gespeichert</summary>
        <p>Deine Daten bleiben nur in diesem Browser und sind keinem Benutzerkonto zugeordnet.
          Es gibt keine Synchronisierung. Beim Löschen der Browserdaten gehen sie verloren.
          Timetable und Demo-Testbereich verwenden dieselben Module.</p>
        <Link to="/demo/modules">Demo-Testbereich öffnen</Link>
      </details>
      <div id="learning-content" tabIndex={-1}><ModuleDataStatus compact /></div>
    </main>
  </div></WeeklyPlanPreviewProvider></LearningBlockProvider></WeeklyPlanningProvider>
}
