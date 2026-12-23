import { Outlet } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { useModules } from '../../modules/useModules'
import './module.css'

/** Both views share loading and error handling without hiding an open form on reload. */
export function ModuleReloadButton() {
  const { t } = useI18n()
  const { isLoading, isSaving, reload } = useModules()
  return <button type="button" disabled={isLoading || isSaving} onClick={() => { void reload().catch(() => undefined) }}>{t('modules.reload')}</button>
}

export default function ModuleDataStatus({ compact = false, showReload = true }: { compact?: boolean; showReload?: boolean }) {
  const { t } = useI18n()
  const { hasLoaded, isLoading, isSaving, error } = useModules()
  const reloadButton = <ModuleReloadButton />
  return <>
    {showReload && (compact ? <details className="focus-data-options"><summary>{t('modules.reloadData')}</summary>{reloadButton}</details> : <div className="module-toolbar">{reloadButton}</div>)}
    <div className="module-data-feedback">
      {isLoading && <span role="status">{t('modules.loading')}</span>}
      {isSaving && <span role="status">{t('modules.saving')}</span>}
    </div>
    {error && <div className="module-error" role="alert">
      <strong>{t('modules.operationFailedTitle')}</strong>
      <p>{error.message}</p>
      <p>{t('modules.dataKept')}</p>
    </div>}
    {hasLoaded ? <Outlet /> : !error && !isLoading ? <p role="status">{t('modules.preparing')}</p> : null}
  </>
}
