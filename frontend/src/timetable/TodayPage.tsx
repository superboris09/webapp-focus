import { Link } from 'react-router-dom'
import { useMemo, useRef, useState } from 'react'
import { useModules } from '../modules/useModules'
import { useSessionActivities, useSessionInstant, browserTimeZone } from './sessions/useSessionActivities'
import { useWeeklyPlanPreview } from './planning/WeeklyPlanPreviewProvider'
import { useAdaptiveReschedule } from './planning/adaptive/useAdaptiveReschedule'
import { adaptiveNotice } from './planning/adaptive/notice'
import { selectedWeek } from './planning/preview'
import { sessionStatus } from './sessions/selectors'
import { statusLabels } from './sessions/editor'
import SessionForm from './sessions/SessionForm'
import { displayDate } from './learning-blocks/calendar'
import type { LearningBlock } from './learning-blocks/types'
import type { StudySession } from './sessions/types'
import './sessions/sessions.css'
import FeedbackMessage from './ui/FeedbackMessage'
import CompactList from './ui/CompactList'
import { countLabel } from './ui/countLabel'
import PlanningFlashcards from '../flashcards/PlanningFlashcards'

export function todayOverview(blocks: readonly LearningBlock[], sessions: readonly StudySession[], today: string, now: string, timeZone: string) {
  const entries = blocks.map(block => {
    try { return { block, status: sessionStatus(block, sessions, now, timeZone) } }
    catch { return { block, status: null } }
  }).sort((a, b) => a.block.date.localeCompare(b.block.date) || a.block.startTime.localeCompare(b.block.startTime) || a.block.id.localeCompare(b.block.id))
  return {
    today: entries.filter(entry => entry.block.date === today),
    next: entries.find(entry => entry.status === 'in-progress') ?? entries.find(entry => entry.status === 'planned'),
    missing: entries.filter(entry => entry.status === 'feedback-open'),
    minutes: sessions.flatMap(session => session.allocations).filter(part => part.date === today).reduce((sum, part) => sum + part.minutes, 0),
  }
}

export default function TodayPage() {
  const activity = useSessionActivities()
  const { modules } = useModules()
  const { today, timeZone, changeWeek } = useWeeklyPlanPreview()
  const adaptive = useAdaptiveReschedule(selectedWeek(today))
  const notice = useMemo(() => adaptiveNotice(adaptive.analysis), [adaptive.analysis])
  const now = useSessionInstant(undefined, 'minute')
  // A just-saved session can be newer than this minute's clock tick.
  const evaluationInstant = activity.document?.updatedAt && activity.document.updatedAt > now ? activity.document.updatedAt : now
  const overview = useMemo(() => todayOverview(activity.document?.blocks ?? [], activity.document?.sessions ?? [], today, evaluationInstant, timeZone ?? browserTimeZone()), [activity.document, today, evaluationInstant, timeZone])
  const [editing, setEditing] = useState<LearningBlock | null>(null)
  const [success, setSuccess] = useState('')
  const trigger = useRef<HTMLButtonElement | null>(null)
  function close(saved = false) {
    setEditing(null)
    if (saved) setSuccess('Rückmeldung gespeichert.')
    requestAnimationFrame(() => trigger.current?.focus())
  }
  function calendar() { changeWeek(selectedWeek(today)) }
  return <section className="today-view" aria-labelledby="today-title">
    <h2 id="today-title">Heute · {displayDate(today)}</h2>
    {activity.error && <p role="alert">{activity.error.message} <button onClick={() => { void activity.store.reload().catch(() => undefined) }}>Erneut laden</button></p>}
    {!activity.hasLoaded ? <p role="status">Dein Lerntag wird geladen …</p> : <>
      <div className="today-next" aria-label="Nächste Lerneinheit">
        <h3>{overview.next?.status === 'in-progress' ? 'Jetzt geplant' : 'Deine nächste Lerneinheit'}</h3>
        {overview.next ? <>
          <p><strong>{modules.find(module => module.id === overview.next!.block.moduleId)?.name ?? 'Gelöschtes Modul'}</strong> · {displayDate(overview.next.block.date)} · {overview.next.block.startTime}–{overview.next.block.endTime}</p>
          {overview.next.block.goal && <p>{overview.next.block.goal}</p>}
          <Link className="module-button" to="/timer">Lernen starten</Link>
          <PlanningFlashcards moduleId={overview.next.block.moduleId} timeZone={timeZone} />
          <details className="today-extra"><summary>Timer und Rückmeldung</summary><p>Der Timer läuft unabhängig vom Lernblock. Deine Rückmeldung erfasst du anschließend hier.</p></details>
        </> : <><p>Keine weitere Lerneinheit geplant.</p><Link className="module-button" to="/timetable/calendar" onClick={calendar}>Lerneinheit planen</Link></>}
      </div>
      {(adaptive.relevant || adaptive.analysisError) && <aside className="today-notice" aria-label="Planungshinweis">
        <p><strong>{adaptive.analysisError ? 'Dein Lernplan konnte nicht geprüft werden.' : notice.title}</strong></p>
        {adaptive.analysisError && <p>{adaptive.analysisError}</p>}
        {' '}{notice.kind === 'changes' ? <Link to="/timetable/calendar" onClick={calendar}>Plananpassung prüfen</Link>
          : <><p>Es liegt keine umsetzbare Kalenderänderung vor.</p><Link to="/timetable/settings">Lernzeiten und Wochenziele prüfen</Link></>}
      </aside>}

      <p>Heute tatsächlich gelernt: <strong>{overview.minutes} Minuten</strong></p>
      {overview.missing.length > 0 && <FeedbackMessage kind="warning" title="Rückmeldungen zu Lernblöcken offen">
        <p>{countLabel(overview.missing.length, 'Einheit wartet', 'Einheiten warten')} auf deine Rückmeldung. <Link to="/timetable/progress?view=feedback" onClick={calendar}>Rückmeldungen bearbeiten</Link></p>
      </FeedbackMessage>}
      <h3>Deine Lernaufgaben heute</h3>
      {!overview.today.length && <p>Heute sind keine Lernblöcke geplant. Du kannst im Kalender einen Block hinzufügen.</p>}
      {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
      {overview.today.length > 0 && <CompactList items={overview.today} label="heutigen Lernaufgaben" className="today-blocks" disabled={!!editing} renderItem={({ block, status }) => <li key={block.id}>
        <strong>{modules.find(module => module.id === block.moduleId)?.name ?? 'Gelöschtes Modul'}</strong>
        <span>{block.startTime}–{block.endTime} · {status ? statusLabels[status] : 'Zeitangaben prüfen'}</span>
        {block.goal && <p>{block.goal}</p>}
        <button disabled={!!editing || activity.isLoading || activity.isSaving} onClick={event => { trigger.current = event.currentTarget; setSuccess(''); setEditing(block) }}>Rückmeldung {activity.document?.sessions.some(session => session.kind === 'planned' && session.planned.blockId === block.id) ? 'korrigieren' : 'erfassen'}</button>
        {editing?.id === block.id && <SessionForm key={editing.id} block={editing} existing={activity.document?.sessions.find(session => session.kind === 'planned' && session.planned.blockId === editing.id)} timeZone={timeZone} onSaved={() => close(true)} onCancel={() => close()} />}
      </li>} />}
    </>}
    <PlanningFlashcards timeZone={timeZone} />
  </section>
}
