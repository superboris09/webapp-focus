import { Link, NavLink } from 'react-router-dom'
import ModuleDataStatus from '../modules/ModuleDataStatus'
import '../../demo.css'

export default function DemoLayout() {
  return (
    <div className="focus-demo module-area">
      <header className="focus-demo-header">
        <Link to="/demo/modules">Focus · Demo</Link>
        <nav aria-label="Demo-Navigation">
          <NavLink to="/demo/modules">Module</NavLink>
          <Link to="/timetable">Timetable</Link>
          <Link to="/">Zur öffentlichen Startseite</Link>
        </nav>
      </header>
      <main className="focus-demo-main">
        <aside className="focus-demo-notice" aria-label="Demo-Hinweis">
          <strong>Demo-Modus ohne echte Anmeldung</strong>
          <p>Deine Module werden nur lokal im aktuellen Browser gespeichert. Es gibt keine Benutzertrennung
            oder Synchronisierung. Beim Löschen der Browserdaten gehen die Module verloren.</p>
          <p>Dieser Testbereich verwendet dieselben Module wie Timetable. Änderungen sind in beiden Bereichen sichtbar.</p>
        </aside>
        <ModuleDataStatus />
      </main>
    </div>
  )
}
