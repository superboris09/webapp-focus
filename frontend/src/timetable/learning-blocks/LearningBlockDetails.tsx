import { useEffect, useRef, useState } from 'react'
import { useModules } from '../../modules/useModules'
import type { LearningBlock } from './types'
import { displayDate } from './calendar'
import { useLearningBlocks } from './LearningBlockProvider'
import { deleteLearningBlockWithConfirmation } from './deletion'

export default function LearningBlockDetails({ block, onEdit, onClose }: {
  block: LearningBlock; onEdit: () => void; onClose: () => void
}) {
  const { modules } = useModules()
  const { remove, isLoading, isSaving } = useLearningBlocks()
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)
  useEffect(() => { heading.current?.focus() }, [block.id])
  const module = modules.find(module => module.id === block.moduleId)
  const name = module?.name ?? 'Gelöschtes Modul'
  async function deleteBlock() {
    if (pending.current || isLoading || isSaving) return
    pending.current = true
    try {
      if (await deleteLearningBlockWithConfirmation(block, name, async id => { setError(''); await remove(id) }, message => window.confirm(message))) onClose()
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Löschen fehlgeschlagen. Bitte erneut versuchen.') }
    finally { pending.current = false }
  }
  return <section className="learning-block-panel" aria-labelledby="block-details-title">
    <h3 id="block-details-title" ref={heading} tabIndex={-1}>Lernblock: {name}</h3>
    <p>{displayDate(block.date)} · {block.startTime}–{block.endTime} Uhr</p>
    <p><strong>Lernziel:</strong> {block.goal || 'Kein Lernziel eingetragen.'}</p>
    <p><strong>Herkunft:</strong> {block.source === 'planner' ? 'Aus einem bestätigten Wochenplan übernommen.' : 'Manuell erstellt.'}</p>
    {block.source === 'planner' && <p>Übernommen am {new Date(block.acceptedAt).toLocaleString('de-DE')}. Die Herkunft bleibt auch nach einer Bearbeitung erhalten.</p>}
    {!module && <p>Der Lernblock bleibt erhalten, auch wenn sein Modul gelöscht wurde.</p>}
    {error && <p role="alert" className="module-error">{error}</p>}
    <div className="module-actions">
      <button type="button" disabled={isLoading || isSaving} onClick={onEdit}>Bearbeiten</button>
      <button type="button" className="module-delete-button" disabled={isLoading || isSaving} onClick={() => { void deleteBlock() }}>Lernblock löschen</button>
      <button type="button" onClick={onClose}>Schließen</button>
    </div>
  </section>
}
