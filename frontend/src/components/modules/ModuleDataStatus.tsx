import { Outlet } from 'react-router-dom'
import { useModules } from '../../modules/useModules'
import './module.css'

/** Both views share loading and error handling without hiding an open form on reload. */
export function ModuleReloadButton() {
  const { isLoading, isSaving, reload } = useModules()
  return <button type="button" disabled={isLoading || isSaving} onClick={() => { void reload().catch(() => undefined) }}>Module neu laden</button>
}

export default function ModuleDataStatus({ compact = false, showReload = true }: { compact?: boolean; showReload?: boolean }) {
  const { hasLoaded, isLoading, isSaving, error } = useModules()
  const reloadButton = <ModuleReloadButton />
  return <>
    {showReload && (compact ? <details className="focus-data-options"><summary>Daten neu laden</summary>{reloadButton}</details> : <div className="module-toolbar">{reloadButton}</div>)}
    <div className="module-data-feedback">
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
