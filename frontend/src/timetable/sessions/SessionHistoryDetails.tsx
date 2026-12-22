import { useEffect, useRef } from 'react'
import { useI18n } from '../../i18n'
import type { StudyModule } from '../../modules/module.types'
import type { SessionHistoryEntry } from '../learning-activity/types'
import type { StudySession } from './types'
import SessionSummary from './SessionSummary'
import { sessionChanges } from './sessionChanges'

export default function SessionHistoryDetails({ session, history, modules, timeZone, onClose }: {
  session: StudySession; history: readonly SessionHistoryEntry[]; modules: readonly StudyModule[]; timeZone?: string; onClose: () => void
}) {
  const { t, formatDateTime } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [session.id])
  const revisions = history.filter(entry => entry.session.id === session.id).sort((a, b) => a.session.revision - b.session.revision)
  return <section className="history-record-details" aria-label={t('timetable.sessions.detailsAria')}>
    <h3 ref={heading} tabIndex={-1}>{t('timetable.sessions.detailsTitle')}</h3>
    <SessionSummary session={session} modules={modules} concise />
    <h4>{t('timetable.sessions.revisions', { count: session.revision })}</h4>
    <p>{t('timetable.sessions.earlierIgnored')}</p>
    <ol className="revision-changes">{revisions.map((entry, index) => <li key={entry.session.revision}>
      <p><strong>{t('timetable.sessions.revisionAt', { revision: entry.session.revision })}</strong> · {t('timetable.sessions.recordedAt', { when: formatDateTime(entry.session.updatedAt, { timeZone: entry.session.planned?.timeZone ?? timeZone }) })}</p>
      <ul>{sessionChanges(revisions[index - 1]?.session, entry.session).map((change, index) => <li key={index}>{change}</li>)}</ul>
      <details><summary>{t('timetable.sessions.originalRevision')}</summary>
        <SessionSummary session={entry.session} modules={modules} />
        <pre>{JSON.stringify(entry, null, 2)}</pre>
      </details>
    </li>)}</ol>
    {!revisions.length && <details><summary>{t('timetable.sessions.original')}</summary><pre>{JSON.stringify(session, null, 2)}</pre></details>}
    <button type="button" onClick={onClose}>{t('timetable.sessions.closeDetails')}</button>
  </section>
}
