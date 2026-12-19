import { useEffect, useReducer, useRef, useState } from 'react'
import { useModules } from '../../modules/useModules'
import type { MissingFeedbackBlock } from './MissingFeedbackList'
import { browserTimeZone, useSessionActivities } from './useSessionActivities'
import { beginFeedbackFlow, feedbackFlowReducer } from './feedbackFlowState'
import { displayDate } from '../learning-blocks/calendar'
import SessionForm from './SessionForm'
import SessionSummary from './SessionSummary'
import FeedbackMessage from '../ui/FeedbackMessage'
import { countLabel } from '../ui/countLabel'

type QueueEntry = MissingFeedbackBlock & { timeZone?: string }
export default function FeedbackFlow({ blocks, onClose }: { blocks: readonly QueueEntry[]; onClose: () => void }) {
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
    <button type="button" className="planning-secondary" disabled={busy || state.index === 0} onClick={() => { setSuccess(''); dispatch({ type: 'back' }) }}>Zurück</button>
    {current && <button type="button" className="planning-secondary" disabled={busy} onClick={() => { setSuccess(''); dispatch({ type: existing ? 'next' : 'skip' }) }}>{existing ? 'Weiter' : 'Überspringen'}</button>}
  </>
  const editing = !!current && (sources.some(block => block.id === currentId) || !!existing) && (!state.savedIds.includes(currentId) || correcting.includes(currentId))
  return <section className="feedback-flow" aria-label="Rückmeldungen einzeln bearbeiten">
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {activity.error && <FeedbackMessage kind="error">{activity.error.message}</FeedbackMessage>}
    <p aria-live="polite">{current ? `Einheit ${state.index + 1} von ${state.ids.length}` : `Durchgang beendet · ${countLabel(state.ids.length, 'Einheit', 'Einheiten')}`}</p>
    <progress max={Math.max(state.ids.length, 1)} value={current ? state.index + 1 : state.ids.length} aria-label="Position im Rückmeldedurchgang" />
    <h3 ref={heading} tabIndex={-1}>{current ? current.moduleName ?? modules.find(module => module.id === current.moduleId)?.name ?? 'Gelöschtes Modul' : 'Deine Rückmeldungen im Überblick'}</h3>
    {current ? <>
      <p>Geplant: {displayDate(current.date)} · {current.startTime}–{current.endTime} Uhr</p>
      {existing && state.savedIds.includes(currentId) && !correcting.includes(currentId) && <>
        <SessionSummary session={existing} modules={modules} />
        <button type="button" disabled={busy} onClick={() => setCorrecting(value => [...value, currentId])}>Rückmeldung korrigieren</button>
      </>}
      {!sources.some(block => block.id === currentId) && !existing && <FeedbackMessage kind="error">Diese Lerneinheit ist nicht mehr verfügbar. Du kannst sie überspringen und die Lerndaten neu laden.</FeedbackMessage>}
    </> : <p>{countLabel(completed, 'Rückmeldung', 'Rückmeldungen')} vorhanden · {state.ids.length - completed} noch offen. Übersprungene Einheiten bleiben offen.</p>}
    {state.visitedIds.map(id => {
      const block = sources.find(block => block.id === id)
      const saved = records.find(session => session.kind === 'planned' && session.planned.blockId === id)
      const entry = queue.find(entry => entry.id === id)!
      if ((!block && !saved) || state.savedIds.includes(id) && !correcting.includes(id)) return null
      return <div key={id} hidden={id !== currentId}>
        <SessionForm key={`${id}/${state.savedIds.includes(id) ? 'correction' : 'initial'}`} focused active={id === currentId}
          block={block} existing={saved} timeZone={entry.timeZone ?? browserTimeZone()} showCancel={false} navigation={id === currentId ? navigation : undefined}
          submitLabel={state.index === state.ids.length - 1 ? 'Rückmeldung speichern' : 'Speichern und weiter'} onCancel={onClose} onSaved={() => {
            setCorrecting(value => value.filter(value => value !== id)); setSuccess('Rückmeldung gespeichert.'); dispatch({ type: 'saved', id })
          }} />
      </div>
    })}
    <div className="module-actions">
      {!editing && navigation}
      <button type="button" className="planning-secondary" disabled={busy} onClick={onClose}>Zur Übersicht</button>
    </div>
    {current && <p className="session-hint">Überspringen lässt die Rückmeldung offen. Es bedeutet nicht „Nicht gelernt“.</p>}
  </section>
}
