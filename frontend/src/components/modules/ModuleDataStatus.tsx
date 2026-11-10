import { Outlet } from 'react-router-dom'
import { useModules } from '../../modules/useModules'
import './module.css'

/** Both views share loading and error handling without hiding an open form on reload. */
export default function ModuleDataStatus() {
  const { hasLoaded, isLoading, isSaving, error, reload } = useModules()
  return <>
    <div className="module-toolbar">
      <button type="button" disabled={isLoading || isSaving} onClick={() => { void reload().catch(() => undefined) }}>
        Module neu laden
      </button>
      {isLoading && <span role="status">Module werden geladen …</span>}
      {isSaving && <span role="status">Änderungen werden gespeichert …</span>}
    </div>
    {error && <div className="module-error" role="alert">
      <strong>Die Moduloperation ist fehlgeschlagen.</strong>
      <p>{error.message}</p>
      <p>Vorhandene Daten werden nicht automatisch zurückgesetzt. Du kannst die Operation erneut versuchen.</p>
    </div>}
    {hasLoaded ? <Outlet /> : !error && !isLoading ? <p role="status">Modulverwaltung wird vorbereitet …</p> : null}
  </>
}
