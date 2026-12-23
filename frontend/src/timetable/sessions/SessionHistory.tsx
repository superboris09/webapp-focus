import { useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { useModules } from '../../modules/useModules'
import { useSessionActivities } from './useSessionActivities'
import SessionForm from './SessionForm'
import SessionHistoryDetails from './SessionHistoryDetails'
import './sessions.css'
import CompactList from '../ui/CompactList'
import { displayDate } from '../learning-blocks/calendar'
import { statusLabels } from './editor'

export default function SessionHistory({ timeZone, heading = true }: { timeZone?: string; heading?: boolean }) {
  const { t } = useI18n()
  const { modules } = useModules()
  const { document, hasLoaded, isSaving, isLoading, error, store } = useSessionActivities()
  const [editor, setEditor] = useState<string | 'new' | null>(null)
  const [success, setSuccess] = useState('')
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const detailsTrigger = useRef<HTMLButtonElement | null>(null)
  const focus = useRef<HTMLButtonElement | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  const sessions = [...(document?.sessions ?? [])].sort((a, b) => {
    const day = (value: typeof a) => value.allocations.map(part => part.date).sort().at(-1) ?? value.planned?.date ?? ''
    return day(b).localeCompare(day(a)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)
  })
  const existing = sessions.find(session => session.id === editor)
  function close(saved = false) {
    setEditor(null)
    if (saved) setSuccess(t('timetable.sessions.historySaved'))
    requestAnimationFrame(() => (focus.current?.isConnected ? focus.current : add.current)?.focus({ preventScroll: true }))
  }
  return <section className="session-history" aria-labelledby={heading ? 'session-history-title' : undefined} aria-label={heading ? undefined : t('timetable.sessions.historyAria')}>
    {heading && <h2 id="session-history-title">{t('timetable.sessions.historyTitle')}</h2>}
    <p>{t('timetable.sessions.historyIntro')}</p>
    <button type="button" ref={add} disabled={!hasLoaded || isSaving || isLoading || editor !== null} onClick={event => { focus.current = event.currentTarget; setEditor('new'); setSuccess('') }}>{t('timetable.sessions.recordSpontaneous')}</button>
    {success && <p role="status">{success}</p>}
    {error && <p role="alert" className="module-error">{error.message}</p>}
    <button type="button" className="planning-secondary" disabled={isLoading || isSaving} onClick={() => { void store.reload().catch(() => undefined) }}>{t('timetable.sessions.reloadHistory')}</button>
    {(editor === 'new' || existing) && <SessionForm key={editor} existing={existing} timeZone={timeZone} onSaved={() => close(true)} onCancel={() => close()} />}
    {hasLoaded && !sessions.length && <p>{t('timetable.sessions.historyEmpty')}</p>}
    <CompactList items={sessions} label={t('timetable.sessions.units')} className="session-list compact-history" disabled={editor !== null || isSaving || isLoading} renderItem={session => {
      const dates = session.allocations.map(part => part.date).sort()
      const date = dates.at(-1) ?? session.planned?.date ?? ''
      const moduleIds = session.allocations.length ? session.allocations.map(part => part.moduleId) : session.planned ? [session.planned.moduleId] : []
      const names = [...new Set(moduleIds)].map(id => modules.find(module => module.id === id)?.name ?? t('timetable.deletedModule')).join(', ')
      return <li key={session.id} className="history-row">
        <div><strong>{names}</strong><p><time dateTime={date}>{displayDate(date)}</time> · {session.kind === 'planned' ? statusLabels[session.outcome] : t('timetable.sessions.spontaneousLearned')} · {t('timetable.minutes', { count: session.allocations.reduce((sum, part) => sum + part.minutes, 0) })}</p></div>
        <div className="module-actions">
          <button type="button" className="planning-secondary" aria-expanded={detailsId === session.id} disabled={editor !== null} onClick={event => { detailsTrigger.current = event.currentTarget; setDetailsId(value => value === session.id ? null : session.id) }}>{t('timetable.sessions.details')}</button>
          <button type="button" disabled={isSaving || isLoading || editor !== null} onClick={event => { focus.current = event.currentTarget; setSuccess(''); setDetailsId(null); setEditor(session.id) }}>{t('timetable.sessions.correct')}</button>
        </div>
        {detailsId === session.id && <SessionHistoryDetails session={session} history={document?.sessionHistory ?? []} modules={modules} timeZone={timeZone} onClose={() => {
          setDetailsId(null); requestAnimationFrame(() => detailsTrigger.current?.focus())
        }} />}
      </li>
    }} />
  </section>
}
