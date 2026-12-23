import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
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
  const { t, formatDateTime } = useI18n()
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
  catch { status = t('timetable.checkTimes') }
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)
  useEffect(() => { heading.current?.focus() }, [block.id])
  const module = modules.find(module => module.id === block.moduleId)
  const name = module?.name ?? t('timetable.deletedModule')
  async function deleteBlock() {
    if (pending.current || isLoading || isSaving) return
    pending.current = true
    try {
      if (await deleteLearningBlockWithConfirmation(block, name, async id => { setError(''); await remove(id) }, message => window.confirm(message))) onClose()
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : t('timetable.blocks.deleteFailed')) }
    finally { pending.current = false }
  }
  async function toggleProtection() {
    if (pending.current || isLoading || isSaving || !activity.document) return
    pending.current = true; setError('')
    try { await activity.store.setBlockProtection(block.id, !activity.document.lockedBlockIds?.includes(block.id), activity.document.revision) }
    catch (cause) { setError(cause instanceof Error ? cause.message : t('timetable.blocks.protectFailed')) }
    finally { pending.current = false }
  }
  return <section className="learning-block-panel" aria-labelledby="block-details-title">
    <h3 id="block-details-title" ref={heading} tabIndex={-1}>{t('timetable.blocks.detailsTitle', { name })}</h3>
    <p>{t('timetable.blocks.timeRange', { date: displayDate(block.date), start: block.startTime, end: block.endTime })}</p>
    <p className="session-status">{t('timetable.blocks.status', { status })}</p>
    <p><strong>{t('timetable.blocks.goal')}</strong> {block.goal || t('timetable.blocks.noGoal')}</p>
    <PlanningFlashcards moduleId={block.moduleId} timeZone={timeZone} />
    {!module && <p>{t('timetable.blocks.keptWithoutModule')}</p>}
    {effective && !feedback && <SessionSummary session={effective} modules={modules} />}
    {success && <p role="status">{success}</p>}
    {!feedback && <button type="button" ref={feedbackButton} disabled={isLoading || isSaving || !activity.hasLoaded}
      onClick={() => { setFeedback(true); setSuccess('') }}>{effective ? t('timetable.blocks.correctFeedback') : t('timetable.blocks.recordFeedback')}</button>}
    {feedback && <SessionForm block={block} existing={effective} timeZone={timeZone} onSaved={() => {
      setFeedback(false); setSuccess(t('timetable.blocks.saved')); requestAnimationFrame(() => feedbackButton.current?.focus())
    }} onCancel={() => { setFeedback(false); requestAnimationFrame(() => feedbackButton.current?.focus()) }} />}
    {error && <p role="alert" className="module-error">{error}</p>}
    <div className="module-actions">
      <button type="button" className="planning-secondary" disabled={isLoading || isSaving || feedback} onClick={onEdit}>{t('timetable.blocks.editAction')}</button>
      <button type="button" disabled={isSaving} onClick={onClose}>{t('timetable.blocks.close')}</button>
    </div>
    <details><summary>{t('timetable.blocks.more')}</summary>
      <p><strong>{t('timetable.blocks.origin')}</strong> {block.source === 'planner' ? t('timetable.blocks.fromPlan') : t('timetable.blocks.manual')}</p>
      {block.source === 'planner' && <><p>{t('timetable.blocks.acceptedAt', { when: formatDateTime(block.acceptedAt) })}</p>
        <button type="button" aria-pressed={activity.document?.lockedBlockIds?.includes(block.id) ?? false}
          disabled={isLoading || isSaving || feedback} onClick={() => { void toggleProtection() }}>{activity.document?.lockedBlockIds?.includes(block.id) ? t('timetable.blocks.unprotect') : t('timetable.blocks.protect')}</button></>}
      <button type="button" className="module-delete-button" disabled={isLoading || isSaving || feedback} onClick={() => { void deleteBlock() }}>{t('timetable.blocks.delete')}</button>
    </details>
  </section>
}
