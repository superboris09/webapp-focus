import { useEffect, useRef, useState } from 'react'
import { useModules } from '../../modules/useModules'
import type { LearningBlock } from './types'
import { displayDate } from './calendar'
import { useLearningBlocks } from './LearningBlockProvider'
import { deleteLearningBlockWithConfirmation } from './deletion'
import { browserTimeZone, useSessionActivities, useSessionInstant } from '../sessions/useSessionActivities'
import { sessionStatus } from '../sessions/selectors'
import { statusLabels } from '../sessions/editor'
import SessionForm from '../sessions/SessionForm'
import SessionSummary from '../sessions/SessionSummary'
import PlanningFlashcards from '../../flashcards/PlanningFlashcards'

export default function LearningBlockDetails({ block, onEdit, onClose, timeZone = browserTimeZone(), planningInstant }: {
  block: LearningBlock; onEdit: () => void; onClose: () => void; timeZone?: string; planningInstant?: string
}) {
  const { modules } = useModules()
  const { remove, isLoading, isSaving } = useLearningBlocks()
  const activity = useSessionActivities()
  const now = useSessionInstant(planningInstant)
  const effective = activity.document?.sessions.find(session => session.kind === 'planned' && session.planned.blockId === block.id)
  const [feedback, setFeedback] = useState(false)
  const [success, setSuccess] = useState('')
  const feedbackButton = useRef<HTMLButtonElement>(null)
  let status: string
  try { status = statusLabels[sessionStatus(block, activity.document?.sessions ?? [], now, timeZone)] }
  catch { status = 'Zeitangaben prüfen' }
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
  async function toggleProtection() {
    if (pending.current || isLoading || isSaving || !activity.document) return
    pending.current = true; setError('')
    try { await activity.store.setBlockProtection(block.id, !activity.document.lockedBlockIds?.includes(block.id), activity.document.revision) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Schutz konnte nicht gespeichert werden.') }
    finally { pending.current = false }
  }
  return <section className="learning-block-panel" aria-labelledby="block-details-title">
    <h3 id="block-details-title" ref={heading} tabIndex={-1}>Lernblock: {name}</h3>
    <p>{displayDate(block.date)} · {block.startTime}–{block.endTime} Uhr</p>
    <p className="session-status">Status: {status}</p>
    <p><strong>Lernziel:</strong> {block.goal || 'Kein Lernziel eingetragen.'}</p>
    <PlanningFlashcards moduleId={block.moduleId} timeZone={timeZone} />
    {!module && <p>Der Lernblock bleibt erhalten, auch wenn sein Modul gelöscht wurde.</p>}
    {effective && !feedback && <SessionSummary session={effective} modules={modules} />}
    {success && <p role="status">{success}</p>}
    {!feedback && <button type="button" ref={feedbackButton} disabled={isLoading || isSaving || !activity.hasLoaded}
      onClick={() => { setFeedback(true); setSuccess('') }}>{effective ? 'Rückmeldung korrigieren' : 'Rückmeldung erfassen'}</button>}
    {feedback && <SessionForm block={block} existing={effective} timeZone={timeZone} onSaved={() => {
      setFeedback(false); setSuccess('Rückmeldung gespeichert.'); requestAnimationFrame(() => feedbackButton.current?.focus())
    }} onCancel={() => { setFeedback(false); requestAnimationFrame(() => feedbackButton.current?.focus()) }} />}
    {error && <p role="alert" className="module-error">{error}</p>}
    <div className="module-actions">
      <button type="button" className="planning-secondary" disabled={isLoading || isSaving || feedback} onClick={onEdit}>Bearbeiten</button>
      <button type="button" disabled={isSaving} onClick={onClose}>Schließen</button>
    </div>
    <details><summary>Weitere Optionen und Herkunft</summary>
      <p><strong>Herkunft:</strong> {block.source === 'planner' ? 'Aus einem bestätigten Wochenplan übernommen.' : 'Manuell erstellt.'}</p>
      {block.source === 'planner' && <><p>Übernommen am {new Date(block.acceptedAt).toLocaleString('de-DE')}. Die Herkunft bleibt auch nach einer Bearbeitung erhalten.</p>
        <button type="button" aria-pressed={activity.document?.lockedBlockIds?.includes(block.id) ?? false}
          disabled={isLoading || isSaving || feedback} onClick={() => { void toggleProtection() }}>{activity.document?.lockedBlockIds?.includes(block.id) ? 'Vor Umplanung geschützt – Schutz aufheben' : 'Vor Umplanung schützen'}</button></>}
      <button type="button" className="module-delete-button" disabled={isLoading || isSaving || feedback} onClick={() => { void deleteBlock() }}>Lernblock löschen</button>
    </details>
  </section>
}
