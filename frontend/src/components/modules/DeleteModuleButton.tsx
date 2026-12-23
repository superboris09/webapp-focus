import { useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import type { StudyModule } from '../../modules/module.types'
import { useModules } from '../../modules/useModules'
import { deleteModuleWithConfirmation } from '../../modules/module.deletion'

export default function DeleteModuleButton({ module, onDeleted }: {
  module: Pick<StudyModule, 'id' | 'name'>
  onDeleted?: () => void
}) {
  const { t } = useI18n()
  const { remove, isLoading, isSaving } = useModules()
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const pending = useRef(false)

  async function handleDelete() {
    if (pending.current || isLoading || isSaving) return
    pending.current = true
    try {
      const operation = deleteModuleWithConfirmation(module, async id => {
        setError('')
        setDeleting(true)
        await remove(id)
      }, message => window.confirm(message))
      if (await operation) onDeleted?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('modules.deleteFailed'))
    } finally {
      pending.current = false
      setDeleting(false)
    }
  }

  return <div className="module-delete">
    <button type="button" className="module-delete-button" aria-label={t('modules.deleteAria', { name: module.name })}
      disabled={deleting || isLoading || isSaving} onClick={() => { void handleDelete() }}>
      {deleting ? t('modules.deleting') : t('modules.delete')}
    </button>
    {error && <p className="module-field-error" role="alert">{error} {t('modules.deleteNotConfirmed')}</p>}
  </div>
}
