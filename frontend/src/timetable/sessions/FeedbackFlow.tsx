import { useEffect, useReducer, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { useModules } from '../../modules/useModules'
import type { MissingFeedbackBlock } from './MissingFeedbackList'
import { browserTimeZone, useSessionActivities } from './useSessionActivities'
import { beginFeedbackFlow, feedbackFlowReducer } from './feedbackFlowState'
import { displayDate } from '../learning-blocks/calendar'
import SessionForm from './SessionForm'
import SessionSummary from './SessionSummary'
import FeedbackMessage from '../ui/FeedbackMessage'

type QueueEntry = MissingFeedbackBlock & { timeZone?: string }
export default function FeedbackFlow({ blocks, onClose }: { blocks: readonly QueueEntry[]; onClose: () => void }) {
  const { t } = useI18n()
  const [queue] = useState(() => [...blocks])
  const [state, dispatch] = useReducer(feedbackFlowReducer, queue.map(block => block.id), beginFeedbackFlow)
  const [correcting, setCorrecting] = useState<string[]>([])
  const [success, setSuccess] = useState('')
  const activity = useSessionActivities(), { modules } = useModules()
  const heading = useRef<HTMLHeadingElement>(null)
  const currentId = state.ids[state.index], current = queue.find(block => block.id === currentId)
  const busy = activity.isSaving || activity.isLoading
  const records = activity.document?.sessions ?? []
  const sources = [...(activity.document?.blocks ?? []), ...(activity.document?.archivedBlocks.map(entry => entry.block) ?? [])]
  const existing = records.find(session => session.kind === 'planned' && session.planned.blockId === currentId)
  const completed = state.ids.filter(id => records.some(session => session.kind === 'planned' && session.planned.blockId === id)).length
  useEffect(() => {
    const frame = requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView?.({ block: 'start' }) })
    return () => cancelAnimationFrame(frame)
  }, [state.index])
  const navigation = <>
    <button type="button" className="planning-secondary" disabled={busy || state.index === 0} onClick={() => { setSuccess(''); dispatch({ type: 'back' }) }}>{t('timetable.sessions.back')}</button>
    {current && <button type="button" className="planning-secondary" disabled={busy} onClick={() => { setSuccess(''); dispatch({ type: existing ? 'next' : 'skip' }) }}>{existing ? t('timetable.sessions.next') : t('timetable.sessions.skip')}</button>}
  </>
  const editing = !!current && (sources.some(block => block.id === currentId) || !!existing) && (!state.savedIds.includes(currentId) || correcting.includes(currentId))
  return <section className="feedback-flow" aria-label={t('timetable.sessions.flowAria')}>
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {activity.error && <FeedbackMessage kind="error">{activity.error.message}</FeedbackMessage>}
    <p aria-live="polite">{current ? t('timetable.sessions.unitOf', { current: state.index + 1, total: state.ids.length }) : t('timetable.sessions.flowDone', { count: t('timetable.calendarPage.appointments', { count: state.ids.length }) })}</p>
    <progress max={Math.max(state.ids.length, 1)} value={current ? state.index + 1 : state.ids.length} aria-label={t('timetable.sessions.flowProgress')} />
    <h3 ref={heading} tabIndex={-1}>{current ? current.moduleName ?? modules.find(module => module.id === current.moduleId)?.name ?? t('timetable.deletedModule') : t('timetable.sessions.overviewTitle')}</h3>
    {current ? <>
      <p>{t('timetable.sessions.plannedAt', { date: displayDate(current.date), start: current.startTime, end: current.endTime })}</p>
      {existing && state.savedIds.includes(currentId) && !correcting.includes(currentId) && <>
        <SessionSummary session={existing} modules={modules} />
        <button type="button" disabled={busy} onClick={() => setCorrecting(value => [...value, currentId])}>{t('timetable.sessions.correct')}</button>
      </>}
      {!sources.some(block => block.id === currentId) && !existing && <FeedbackMessage kind="error">{t('timetable.sessions.unavailable')}</FeedbackMessage>}
    </> : <p>{t('timetable.sessions.presentOpen', { present: t('timetable.sessions.feedbackCount', { count: completed }), open: state.ids.length - completed })}</p>}
    {state.visitedIds.map(id => {
      const block = sources.find(block => block.id === id)
      const saved = records.find(session => session.kind === 'planned' && session.planned.blockId === id)
      const entry = queue.find(entry => entry.id === id)!
      if ((!block && !saved) || state.savedIds.includes(id) && !correcting.includes(id)) return null
      return <div key={id} hidden={id !== currentId}>
        <SessionForm key={`${id}/${state.savedIds.includes(id) ? 'correction' : 'initial'}`} focused active={id === currentId}
          block={block} existing={saved} timeZone={entry.timeZone ?? browserTimeZone()} showCancel={false} navigation={id === currentId ? navigation : undefined}
          submitLabel={state.index === state.ids.length - 1 ? t('timetable.sessions.save') : t('timetable.sessions.saveAndNext')} onCancel={onClose} onSaved={() => {
            setCorrecting(value => value.filter(value => value !== id)); setSuccess(t('timetable.sessions.saved')); dispatch({ type: 'saved', id })
          }} />
      </div>
    })}
    <div className="module-actions">
      {!editing && navigation}
      <button type="button" className="planning-secondary" disabled={busy} onClick={onClose}>{t('timetable.sessions.toOverview')}</button>
    </div>
    {current && <p className="session-hint">{t('timetable.sessions.skipHint')}</p>}
  </section>
}
