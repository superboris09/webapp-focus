import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import type { LearningBlock } from '../learning-blocks/types'
import { ActivityRevisionConflictError } from '../learning-activity/errors'
import { SessionRevisionConflictError } from './commands'
import { changeSessionOutcome, createSessionDraft, newAllocation, resolveSessionBaseline, SessionSubmission, type SessionDraft } from './editor'
import { SessionValidationError } from './validation'
import type { SessionOutcome, StudySession } from './types'
import { browserTimeZone, useSessionActivities } from './useSessionActivities'
import SessionSummary, { PlannedSummary } from './SessionSummary'
import { dateInZone } from './time'
import './sessions.css'
import { displayDate } from '../learning-blocks/calendar'

export default function SessionForm({ block, existing, timeZone = browserTimeZone(), onSaved, onCancel, focused = false, active = true, submitLabel, showCancel = true, navigation }: {
  block?: LearningBlock; existing?: StudySession; timeZone?: string; onSaved: () => void; onCancel: () => void
  focused?: boolean; active?: boolean; submitLabel?: string; showCancel?: boolean; navigation?: ReactNode
}) {
  const { modules, hasLoaded: modulesLoaded, isLoading: modulesLoading, error: moduleError } = useModules()
  const activity = useSessionActivities()
  const [base, setBase] = useState(existing)
  const [sourceBlock, setSourceBlock] = useState(block)
  const [revision, setRevision] = useState(activity.document?.revision ?? 0)
  const [draft, setDraft] = useState(() => createSessionDraft(existing, block, dateInZone(new Date().toISOString(), timeZone)))
  const [error, setError] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [conflict, setConflict] = useState(false)
  const [review, setReview] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [latest, setLatest] = useState<StudySession>()
  const pending = useRef(false)
  const submission = useRef(new SessionSubmission())
  const heading = useRef<HTMLHeadingElement>(null), alert = useRef<HTMLDivElement>(null)
  const prefix = useId()
  const planned = base?.kind === 'planned' ? base.planned : sourceBlock ? { ...sourceBlock, blockId: sourceBlock.id, timeZone } : null
  const busy = activity.isLoading || activity.isSaving
  useEffect(() => { if (active) heading.current?.focus() }, [active])
  function change(patch: Partial<SessionDraft>) { setDraft(value => ({ ...value, ...patch })) }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current || busy || conflict || (review && !reviewed) || !modulesLoaded || modulesLoading || moduleError) return
    pending.current = true; setError(''); setErrors({})
    try {
      const command = submission.current.prepare(draft, { existing: base, block: sourceBlock, timeZone, now: new Date().toISOString() })
      await activity.service.record(command, revision)
      onSaved()
    } catch (cause) {
      if (cause instanceof SessionValidationError) setErrors({ ...cause.fields, ...('moduleId' in cause.fields ? { moduleId: 'Das ausgewählte Modul ist nicht mehr verfügbar. Bitte wähle ein vorhandenes Modul.' } : {}) })
      else setError(cause instanceof Error ? cause.message : 'Speichern fehlgeschlagen.')
      if (cause instanceof ActivityRevisionConflictError || cause instanceof SessionRevisionConflictError) { setConflict(true); setReview(false); setReviewed(false) }
      requestAnimationFrame(() => alert.current?.focus())
    } finally { pending.current = false }
  }
  async function reloadConflict() {
    if (pending.current || busy) return
    pending.current = true
    try {
      await activity.store.reload()
      const current = activity.store.getSnapshot().document!
      const next = resolveSessionBaseline(current, base, planned?.blockId)
      setLatest(next.existing); setBase(next.existing)
      if (!next.existing && planned) setSourceBlock(next.block)
      setRevision(next.revision); setConflict(false); setReview(true); setReviewed(false); setError(''); setErrors({}); submission.current.reset()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Neuladen fehlgeschlagen.') }
    finally { pending.current = false }
  }
  const fieldProps = (field: string) => ({ id: `${prefix}-${field}`, 'aria-invalid': errors[field] ? true as const : undefined,
    'aria-describedby': errors[field] ? `${prefix}-errors` : undefined })
  function focusError(field: string) {
    const target = field === 'outcome' ? 'outcome-completed' : field === 'moduleId' ? 'allocations.0.moduleId' : field
    const input = document.getElementById(`${prefix}-${target}`)
    let parent = input?.parentElement
    while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement }
    input?.focus()
  }
  return <section className={`learning-block-panel session-editor${focused ? ' session-editor-focused' : ''}`} aria-labelledby={`${prefix}-title`}>
    <h3 id={`${prefix}-title`} ref={heading} tabIndex={-1}>{base ? 'Rückmeldung korrigieren' : planned ? 'Lerneinheit rückmelden' : 'Spontanes Lernen erfassen'}</h3>
    {planned && !focused && <PlannedSummary planned={planned} modules={modules} />}
    {!focused && <p>Trage nur tatsächlich geleistete Lernzeit ein. Eine Rückmeldung verändert weder das Wochenziel noch den geschätzten Modulfortschritt.</p>}
    {moduleError && <p role="alert">Module konnten nicht geladen werden: {moduleError.message}</p>}
    <form className="module-form" onSubmit={submit} noValidate>
      {(error || Object.keys(errors).length > 0) && <div id={`${prefix}-errors`} ref={alert} tabIndex={-1} role="alert" className="module-error">
        {error}{Object.entries(errors).map(([field, message]) => <p key={field}><a href={`#${prefix}-${field}`} onClick={event => { event.preventDefault(); focusError(field) }}>{message}</a></p>)}<p>Deine Eingaben bleiben erhalten.</p>
      </div>}
      {conflict && <div className="session-conflict"><p>Der gespeicherte Stand hat sich geändert. Lade ihn zuerst und prüfe deine Eingaben vor einer erneuten Übernahme.</p>
        <button type="button" disabled={busy} onClick={() => { void reloadConflict() }}>Aktuellen Stand laden</button></div>}
      {review && <div className="session-conflict">
        <p>Aktuell gespeicherte Rückmeldung:</p>{latest ? <SessionSummary session={latest} modules={modules} /> : <p>Noch keine Rückmeldung gespeichert.</p>}
        <label><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /> Ich habe den aktuellen Stand und meine Eingaben geprüft.</label>
      </div>}
      <fieldset disabled={busy}>
        <legend>{planned ? 'Ergebnis und tatsächlich gelernt' : 'Tatsächlich gelernt'}</legend>
        {planned && <fieldset className="session-outcomes" aria-describedby={errors.outcome ? `${prefix}-errors` : undefined} aria-invalid={errors.outcome ? true : undefined}>
          <legend>Wie lief die Lerneinheit?</legend>
          {([['completed', 'Geschafft'], ['partial', 'Teilweise geschafft'], ['skipped', 'Nicht gelernt'], ['changed', 'Anderes Modul gelernt']] as const).map(([outcome, label]) =>
            <label key={outcome} htmlFor={`${prefix}-outcome-${outcome}`}>
              <input id={`${prefix}-outcome-${outcome}`} type="radio" name={`${prefix}-outcome`} value={outcome} checked={draft.outcome === outcome} required
                onChange={() => setDraft(value => changeSessionOutcome(value, outcome as SessionOutcome, planned.moduleId))} />{label}
            </label>)}
        </fieldset>}
        {planned && draft.outcome === 'skipped' ? <p>Es werden keine geleisteten Lernminuten gespeichert.</p> : (!planned || draft.outcome) && <>
          {draft.allocations.map((row, index) => {
            const key = `allocations.${index}`, orphan = row.original && !modules.some(module => module.id === row.original!.moduleId)
            return <div className="session-allocation" key={row.id}>
              {(!focused || draft.outcome === 'changed' || draft.allocations.length > 1) && <p className="session-allocation-known">{modules.find(module => module.id === row.moduleId)?.name ?? (orphan ? 'Gelöschtes Modul' : 'Modul auswählen')} · {displayDate(row.date)}</p>}
              <label htmlFor={`${prefix}-${key}.minutes`}>Tatsächlich gelernt (Minuten)</label>
              <input {...fieldProps(`${key}.minutes`)} type="number" inputMode="numeric" required min="1" max="1500" step="1" placeholder="z. B. 45" value={row.minutes} disabled={!row.minutesOnly}
                onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, minutes: event.target.value } : part) })} />
              <details className="session-allocation-options" open={!planned || draft.outcome === 'changed' || !row.moduleId || !!errors[`${key}.moduleId`] || !!errors[`${key}.date`] || undefined}>
                <summary>Modul oder Lerndatum ändern</summary>
              <label htmlFor={`${prefix}-${key}.moduleId`}>Tatsächlich gelerntes Modul{draft.allocations.length > 1 ? ` (${index + 1})` : ''}</label>
              <select {...fieldProps(`${key}.moduleId`)} required value={row.moduleId} onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, moduleId: event.target.value } : part) })}>
                <option value="">Bitte wählen</option>{orphan && <option value={row.original!.moduleId}>Gelöschtes Modul</option>}
                {modules.filter(module => draft.outcome !== 'changed' || module.id !== planned?.moduleId).map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
              </select>
              <label htmlFor={`${prefix}-${key}.date`}>Tatsächliches Lerndatum</label>
              <input {...fieldProps(`${key}.date`)} type="date" required value={row.date} disabled={!row.minutesOnly} onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, date: event.target.value } : part) })} />
              <p className="session-hint">Zeitzone: {row.original?.timeZone ?? planned?.timeZone ?? timeZone}</p>
              </details>
              {row.original?.startedAt && <label><input type="checkbox" checked={row.minutesOnly} onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, minutesOnly: event.target.checked, ...(!event.target.checked ? { minutes: String(part.original!.minutes), date: part.original!.date } : {}) } : part) })} /> Erfassten Zeitraum durch eine reine Minutenangabe ersetzen</label>}
              {draft.allocations.length > 1 && <button type="button" onClick={() => change({ allocations: draft.allocations.filter(part => part.id !== row.id) })}>Lernanteil entfernen</button>}
            </div>
          })}
          <details><summary>Weitere Lernanteile</summary>
            <button type="button" onClick={() => change({ allocations: [...draft.allocations, newAllocation('', draft.allocations[0]?.date ?? dateInZone(new Date().toISOString(), timeZone))] })}>Weiteren Lernanteil hinzufügen</button>
          </details>
        </>}
        <details className="session-optional"><summary>{planned && draft.outcome === 'skipped' ? 'Notiz (optional)' : 'Verständnis und Notiz (optional)'}</summary>
          {!(planned && draft.outcome === 'skipped') && <><label htmlFor={`${prefix}-understanding`}>Wie gut hast du es verstanden?</label>
          <select id={`${prefix}-understanding`} value={draft.understanding} onChange={event => change({ understanding: event.target.value })}>
            <option value="">Keine Einschätzung</option><option value="5">Gut verstanden</option><option value="3">Teilweise verstanden</option><option value="1">Kaum verstanden</option>
            {['2', '4'].includes(draft.understanding) && <option value={draft.understanding}>Bisherige Einschätzung ({draft.understanding}/5)</option>}
          </select></>}
          <label htmlFor={`${prefix}-note`}>{planned ? 'Kurze Notiz' : 'Lernziel oder Notiz'} (optional, höchstens 1000 Zeichen)</label>
          <textarea id={`${prefix}-note`} rows={3} maxLength={1000} value={draft.note} onChange={event => change({ note: event.target.value })} />
        </details>
      </fieldset>
      <div className={focused ? 'session-save-actions' : 'module-actions'} aria-label="Rückmeldung abschließen">
        {navigation}
        <button type="submit" disabled={busy || !!planned && !draft.outcome || conflict || (review && !reviewed) || !activity.hasLoaded || !modulesLoaded || modulesLoading || !!moduleError}>{busy ? 'Wird gespeichert …' : submitLabel ?? (base ? 'Korrektur speichern' : 'Rückmeldung speichern')}</button>
      </div>
      {showCancel && <button type="button" disabled={busy} onClick={onCancel}>Abbrechen</button>}
    </form>
  </section>
}
