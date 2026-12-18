import { useEffect, useRef } from 'react'
import type { StudyModule } from '../../modules/module.types'
import type { SessionHistoryEntry } from '../learning-activity/types'
import type { StudySession } from './types'
import SessionSummary from './SessionSummary'
import { sessionChanges } from './sessionChanges'

export default function SessionHistoryDetails({ session, history, modules, timeZone, onClose }: {
  session: StudySession; history: readonly SessionHistoryEntry[]; modules: readonly StudyModule[]; timeZone?: string; onClose: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [session.id])
  const revisions = history.filter(entry => entry.session.id === session.id).sort((a, b) => a.session.revision - b.session.revision)
  return <section className="history-record-details" aria-label="Details und Korrekturhistorie">
    <h3 ref={heading} tabIndex={-1}>Details zur Lerneinheit</h3>
    <SessionSummary session={session} modules={modules} concise />
    <h4>Korrekturhistorie · {session.revision} {session.revision === 1 ? 'Fassung' : 'Fassungen'}</h4>
    <p>Frühere Fassungen zählen nicht zusätzlich zur Lernzeit.</p>
    <ol className="revision-changes">{revisions.map((entry, index) => <li key={entry.session.revision}>
      <p><strong>Fassung {entry.session.revision}</strong> · erfasst am {new Date(entry.session.updatedAt).toLocaleString('de-DE', { timeZone: entry.session.planned?.timeZone ?? timeZone })}</p>
      <ul>{sessionChanges(revisions[index - 1]?.session, entry.session).map((change, index) => <li key={index}>{change}</li>)}</ul>
      <details><summary>Vollständige Originaldaten dieser Fassung</summary>
        <SessionSummary session={entry.session} modules={modules} />
        <pre>{JSON.stringify(entry, null, 2)}</pre>
      </details>
    </li>)}</ol>
    {!revisions.length && <details><summary>Vollständige Originaldaten</summary><pre>{JSON.stringify(session, null, 2)}</pre></details>}
    <button type="button" onClick={onClose}>Details schließen</button>
  </section>
}
