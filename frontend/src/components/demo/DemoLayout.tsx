import { Link, NavLink, Outlet } from 'react-router-dom'
import { ModuleProvider } from '../../modules/ModuleProvider'
import { useModules } from '../../modules/useModules'
import '../../demo.css'

function DemoContent() {
  const { hasLoaded, isLoading, isSaving, error, reload } = useModules()
  return (
    <div className="focus-demo">
      <header className="focus-demo-header">
        <Link to="/demo/modules">Focus · Demo</Link>
        <nav aria-label="Demo-Navigation">
          <NavLink to="/demo/modules">Module</NavLink>
          <Link to="/">Zur öffentlichen Startseite</Link>
        </nav>
      </header>
      <main className="focus-demo-main">
        <aside className="focus-demo-notice" aria-label="Demo-Hinweis">
          <strong>Demo-Modus ohne echte Anmeldung</strong>
          <p>Deine Module werden nur lokal im aktuellen Browser gespeichert. Es gibt keine Benutzertrennung
            oder Synchronisierung. Beim Löschen der Browserdaten gehen die Module verloren.</p>
        </aside>
        <div className="focus-demo-toolbar">
          <button type="button" disabled={isLoading || isSaving} onClick={() => { void reload().catch(() => undefined) }}>
            Module neu laden
          </button>
          {isLoading && <span role="status">Module werden geladen …</span>}
          {isSaving && <span role="status">Änderungen werden gespeichert …</span>}
        </div>
        {error && <div className="focus-demo-error" role="alert">
          <strong>Die Moduloperation ist fehlgeschlagen.</strong>
          <p>{error.message}</p>
          <p>Vorhandene Daten werden nicht automatisch zurückgesetzt. Du kannst das Laden erneut versuchen.</p>
        </div>}
        {hasLoaded ? <Outlet /> : !error && !isLoading ? <p role="status">Modulverwaltung wird vorbereitet …</p> : null}
      </main>
    </div>
  )
}

export default function DemoLayout() {
  return <ModuleProvider><DemoContent /></ModuleProvider>
}
