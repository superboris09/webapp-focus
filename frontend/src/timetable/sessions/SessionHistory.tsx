import { useRef, useState } from 'react'
import { useModules } from '../../modules/useModules'
import { useSessionActivities } from './useSessionActivities'
import SessionForm from './SessionForm'
import SessionSummary from './SessionSummary'
import './sessions.css'

export default function SessionHistory({ timeZone }: { timeZone?: string }) {
  const { modules } = useModules()
  const { document, hasLoaded, isSaving, isLoading, error, store } = useSessionActivities()
  const [editor, setEditor] = useState<string | 'new' | null>(null)
  const [success, setSuccess] = useState('')
  const focus = useRef<HTMLButtonElement | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  const sessions = [...(document?.sessions ?? [])].sort((a, b) => {
    const day = (value: typeof a) => value.allocations.map(part => part.date).sort().at(-1) ?? value.planned?.date ?? ''
    return day(b).localeCompare(day(a)) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)
  })
  const existing = sessions.find(session => session.id === editor)
  function close(saved = false) {
    setEditor(null)
    if (saved) setSuccess('Rückmeldung gespeichert. In der Übersicht zählt ausschließlich die wirksame Fassung.')
    requestAnimationFrame(() => (focus.current?.isConnected ? focus.current : add.current)?.focus({ preventScroll: true }))
  }
  return <section className="session-history" aria-labelledby="session-history-title">
    <h2 id="session-history-title">Deine Lernhistorie</h2>
    <p>Tatsächlich gelernt – einschließlich spontaner Einheiten und Rückmeldungen zu entfernten Lernblöcken. Angezeigt wird jeweils die aktuelle Fassung.</p>
    <button type="button" ref={add} disabled={!hasLoaded || isSaving || isLoading || editor !== null} onClick={event => { focus.current = event.currentTarget; setEditor('new'); setSuccess('') }}>Spontanes Lernen erfassen</button>
    {success && <p role="status">{success}</p>}
    {error && <p role="alert" className="module-error">{error.message}</p>}
    <button type="button" disabled={isLoading || isSaving} onClick={() => { void store.reload().catch(() => undefined) }}>Lernhistorie neu laden</button>
    {(editor === 'new' || existing) && <SessionForm key={editor} existing={existing} timeZone={timeZone} onSaved={() => close(true)} onCancel={() => close()} />}
    {hasLoaded && !sessions.length && <p>Noch keine Lernleistung erfasst. Vergangene Lernblöcke ohne Rückmeldung gelten weiterhin als offen.</p>}
    <ol className="session-list">{sessions.map(session => <li key={session.id}>
      <SessionSummary session={session} modules={modules} />
      <button type="button" disabled={isSaving || isLoading || editor !== null} onClick={event => { focus.current = event.currentTarget; setSuccess(''); setEditor(session.id) }}>Rückmeldung korrigieren</button>
      <details><summary>Korrekturhistorie · {session.revision} {session.revision === 1 ? 'Fassung' : 'Fassungen'}</summary>
        <p>Frühere Fassungen zählen nicht zusätzlich zur Lernzeit.</p>
        <ol>{document?.sessionHistory.filter(entry => entry.session.id === session.id).map(entry => <li key={entry.session.revision}>
          <p>Fassung {entry.session.revision} · erfasst am {new Date(entry.session.updatedAt).toLocaleString('de-DE', { timeZone: session.planned?.timeZone ?? timeZone })}</p>
          <SessionSummary session={entry.session} modules={modules} />
        </li>)}</ol>
      </details>
    </li>)}</ol>
  </section>
}
