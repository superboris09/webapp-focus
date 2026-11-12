import { Link } from 'react-router-dom'
import SiteHeader from '../shell/SiteHeader'
import ModuleDataStatus from '../components/modules/ModuleDataStatus'
import { WeeklyPlanningProvider } from './planning/WeeklyPlanningProvider'
import { LearningBlockProvider } from './learning-blocks/LearningBlockProvider'
import { WeeklyPlanPreviewProvider } from './planning/WeeklyPlanPreviewProvider'
import './timetable.css'

export default function TimetableLayout() {
  return <WeeklyPlanningProvider><LearningBlockProvider><WeeklyPlanPreviewProvider><>
    <SiteHeader />
    <main className="timetable-page module-area">
      <div className="timetable-heading">
        <p className="kicker">Focus / Timetable</p>
        <h1>Dein Studium im Blick.</h1>
        <p className="timetable-lead">Module sammeln, Prüfungen vormerken und die nächste Lernphase vorbereiten.</p>
        <nav className="timetable-nav" aria-label="Timetable-Navigation">
          <Link to="/dashboard">← Zum Dashboard</Link>
          <Link to="/timetable">Alle Module</Link>
          <Link to="/timetable/settings">Planungseinstellungen</Link>
          <Link to="/demo/modules">Demo-Testbereich</Link>
        </nav>
      </div>
      <aside className="timetable-storage" aria-label="Lokale Speicherung">
        <strong>Vorläufig lokal gespeichert</strong>
        <p>Diese Module bleiben nur in diesem Browser. Sie sind keinem Benutzerkonto zugeordnet – auch wenn
          du angemeldet bist. Es gibt keine Synchronisierung; beim Löschen der Browserdaten gehen sie verloren.</p>
        <p>Timetable und der Demo-Testbereich verwenden dieselben Module. Auch Lernblöcke und Planungseinstellungen werden vorläufig nur lokal gespeichert.</p>
      </aside>
      <ModuleDataStatus />
    </main>
  </></WeeklyPlanPreviewProvider></LearningBlockProvider></WeeklyPlanningProvider>
}
