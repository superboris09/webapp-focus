import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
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
      if (cause instanceof SessionValidationError) setErrors({ ...cause.fields, ...('moduleId' in cause.fields ? { moduleId: t('timetable.sessions.moduleUnavailable') } : {}) })
      else setError(cause instanceof Error ? cause.message : t('timetable.sessions.saveFailed'))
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
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('timetable.sessions.reloadFailed')) }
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
    <h3 id={`${prefix}-title`} ref={heading} tabIndex={-1}>{base ? t('timetable.sessions.correct') : planned ? t('timetable.sessions.report') : t('timetable.sessions.spontaneous')}</h3>
    {planned && !focused && <PlannedSummary planned={planned} modules={modules} />}
    {!focused && <p>{t('timetable.sessions.hint')}</p>}
    {moduleError && <p role="alert">{t('timetable.sessions.modulesFailed', { message: moduleError.message })}</p>}
    <form className="module-form" onSubmit={submit} noValidate>
      {(error || Object.keys(errors).length > 0) && <div id={`${prefix}-errors`} ref={alert} tabIndex={-1} role="alert" className="module-error">
        {error}{Object.entries(errors).map(([field, message]) => <p key={field}><a href={`#${prefix}-${field}`} onClick={event => { event.preventDefault(); focusError(field) }}>{message}</a></p>)}<p>{t('timetable.sessions.inputsKept')}</p>
      </div>}
      {conflict && <div className="session-conflict"><p>{t('timetable.sessions.conflict')}</p>
        <button type="button" disabled={busy} onClick={() => { void reloadConflict() }}>{t('timetable.sessions.loadCurrent')}</button></div>}
      {review && <div className="session-conflict">
        <p>{t('timetable.sessions.currentSaved')}</p>{latest ? <SessionSummary session={latest} modules={modules} /> : <p>{t('timetable.sessions.noneSaved')}</p>}
        <label><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /> {t('timetable.sessions.reviewed')}</label>
      </div>}
      <fieldset disabled={busy}>
        <legend>{planned ? t('timetable.sessions.plannedLegend') : t('timetable.sessions.actualLegend')}</legend>
        {planned && <fieldset className="session-outcomes" aria-describedby={errors.outcome ? `${prefix}-errors` : undefined} aria-invalid={errors.outcome ? true : undefined}>
          <legend>{t('timetable.sessions.howDidItGo')}</legend>
          {([['completed', t('timetable.sessions.completed')], ['partial', t('timetable.sessions.partial')], ['skipped', t('timetable.sessions.skipped')], ['changed', t('timetable.sessions.changed')]] as const).map(([outcome, label]) =>
            <label key={outcome} htmlFor={`${prefix}-outcome-${outcome}`}>
              <input id={`${prefix}-outcome-${outcome}`} type="radio" name={`${prefix}-outcome`} value={outcome} checked={draft.outcome === outcome} required
                onChange={() => setDraft(value => changeSessionOutcome(value, outcome as SessionOutcome, planned.moduleId))} />{label}
            </label>)}
        </fieldset>}
        {planned && draft.outcome === 'skipped' ? <p>{t('timetable.sessions.noMinutes')}</p> : (!planned || draft.outcome) && <>
          {draft.allocations.map((row, index) => {
            const key = `allocations.${index}`, orphan = row.original && !modules.some(module => module.id === row.original!.moduleId)
            return <div className="session-allocation" key={row.id}>
              {(!focused || draft.outcome === 'changed' || draft.allocations.length > 1) && <p className="session-allocation-known">{modules.find(module => module.id === row.moduleId)?.name ?? (orphan ? t('timetable.deletedModule') : t('timetable.sessions.chooseModule'))} · {displayDate(row.date)}</p>}
              <label htmlFor={`${prefix}-${key}.minutes`}>{t('timetable.sessions.actualMinutes')}</label>
              <input {...fieldProps(`${key}.minutes`)} type="number" inputMode="numeric" required min="1" max="1500" step="1" placeholder={t('timetable.sessions.minutesPlaceholder')} value={row.minutes} disabled={!row.minutesOnly}
                onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, minutes: event.target.value } : part) })} />
              <details className="session-allocation-options" open={!planned || draft.outcome === 'changed' || !row.moduleId || !!errors[`${key}.moduleId`] || !!errors[`${key}.date`] || undefined}>
                <summary>{t('timetable.sessions.changeModuleOrDate')}</summary>
              <label htmlFor={`${prefix}-${key}.moduleId`}>{draft.allocations.length > 1 ? t('timetable.sessions.actualModuleN', { n: index + 1 }) : t('timetable.sessions.actualModule')}</label>
              <select {...fieldProps(`${key}.moduleId`)} required value={row.moduleId} onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, moduleId: event.target.value } : part) })}>
                <option value="">{t('timetable.blocks.choose')}</option>{orphan && <option value={row.original!.moduleId}>{t('timetable.deletedModule')}</option>}
                {modules.filter(module => draft.outcome !== 'changed' || module.id !== planned?.moduleId).map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
              </select>
              <label htmlFor={`${prefix}-${key}.date`}>{t('timetable.sessions.actualDate')}</label>
              <input {...fieldProps(`${key}.date`)} type="date" required value={row.date} disabled={!row.minutesOnly} onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, date: event.target.value } : part) })} />
              <p className="session-hint">{t('timetable.sessions.timeZone', { zone: row.original?.timeZone ?? planned?.timeZone ?? timeZone })}</p>
              </details>
              {row.original?.startedAt && <label><input type="checkbox" checked={row.minutesOnly} onChange={event => change({ allocations: draft.allocations.map(part => part.id === row.id ? { ...part, minutesOnly: event.target.checked, ...(!event.target.checked ? { minutes: String(part.original!.minutes), date: part.original!.date } : {}) } : part) })} /> {t('timetable.sessions.replaceInterval')}</label>}
              {draft.allocations.length > 1 && <button type="button" onClick={() => change({ allocations: draft.allocations.filter(part => part.id !== row.id) })}>{t('timetable.sessions.removeShare')}</button>}
            </div>
          })}
          <details><summary>{t('timetable.sessions.moreShares')}</summary>
            <button type="button" onClick={() => change({ allocations: [...draft.allocations, newAllocation('', draft.allocations[0]?.date ?? dateInZone(new Date().toISOString(), timeZone))] })}>{t('timetable.sessions.addShare')}</button>
          </details>
        </>}
        <details className="session-optional"><summary>{planned && draft.outcome === 'skipped' ? t('timetable.sessions.noteOnly') : t('timetable.sessions.understandingNote')}</summary>
          {!(planned && draft.outcome === 'skipped') && <><label htmlFor={`${prefix}-understanding`}>{t('timetable.sessions.howWell')}</label>
          <select id={`${prefix}-understanding`} value={draft.understanding} onChange={event => change({ understanding: event.target.value })}>
            <option value="">{t('timetable.understanding.none')}</option><option value="5">{t('timetable.understanding.good')}</option><option value="3">{t('timetable.understanding.partial')}</option><option value="1">{t('timetable.understanding.little')}</option>
            {['2', '4'].includes(draft.understanding) && <option value={draft.understanding}>{t('timetable.understanding.previous', { value: draft.understanding })}</option>}
          </select></>}
          <label htmlFor={`${prefix}-note`}>{planned ? t('timetable.sessions.shortNote') : t('timetable.sessions.goalOrNote')} {t('timetable.sessions.noteLimit')}</label>
          <textarea id={`${prefix}-note`} rows={3} maxLength={1000} value={draft.note} onChange={event => change({ note: event.target.value })} />
        </details>
      </fieldset>
      <div className={focused ? 'session-save-actions' : 'module-actions'} aria-label={t('timetable.sessions.finishAria')}>
        {navigation}
        <button type="submit" disabled={busy || !!planned && !draft.outcome || conflict || (review && !reviewed) || !activity.hasLoaded || !modulesLoaded || modulesLoading || !!moduleError}>{busy ? t('timetable.sessions.saving') : submitLabel ?? (base ? t('timetable.sessions.saveCorrection') : t('timetable.sessions.save'))}</button>
      </div>
      {showCancel && <button type="button" disabled={busy} onClick={onCancel}>{t('timetable.sessions.cancel')}</button>}
    </form>
  </section>
}
