import { useRef, useState } from 'react'
import type { StudyModule } from '../../modules/module.types'
import { useModules } from '../../modules/useModules'
import { deleteModuleWithConfirmation } from '../../modules/module.deletion'

export default function DeleteModuleButton({ module, onDeleted }: {
  module: Pick<StudyModule, 'id' | 'name'>
  onDeleted?: () => void
}) {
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
      setError(cause instanceof Error ? cause.message : 'Das Modul konnte nicht gelöscht werden. Bitte erneut versuchen.')
    } finally {
      pending.current = false
      setDeleting(false)
    }
  }

  return <div className="module-delete">
    <button type="button" className="module-delete-button" aria-label={`Modul ${module.name} löschen`}
      disabled={deleting || isLoading || isSaving} onClick={() => { void handleDelete() }}>
      {deleting ? 'Wird gelöscht …' : 'Löschen'}
    </button>
    {error && <p className="module-field-error" role="alert">{error} Das Modul wurde nicht als gelöscht bestätigt.</p>}
  </div>
}
