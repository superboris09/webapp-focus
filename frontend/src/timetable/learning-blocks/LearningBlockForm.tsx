import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useModules } from '../../modules/useModules'
import type { LearningBlock } from './types'
import { LearningBlockValidationError, normalizeBlock } from './validation'
import { useLearningBlocks } from './LearningBlockProvider'

export default function LearningBlockForm({ block, date, onSaved, onCancel }: {
  block?: LearningBlock; date: string; onSaved: (block: LearningBlock) => void; onCancel: () => void
}) {
  const { modules } = useModules()
  const { create, update, isSaving, isLoading } = useLearningBlocks()
  const [values, setValues] = useState(() => ({ moduleId: block?.moduleId ?? modules[0]?.id ?? '', date: block?.date ?? date,
    startTime: block?.startTime ?? '09:00', endTime: block?.endTime ?? '10:00', goal: block?.goal ?? '' }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  const pending = useRef(false)
  useEffect(() => { heading.current?.focus() }, [])
  const orphan = block && !modules.some(module => module.id === block.moduleId)
  const busy = isLoading || isSaving

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || busy) return
    pending.current = true
    setErrors({})
    setError('')
    try {
      const input = normalizeBlock(values)
      const saved = block ? await update(block.id, input) : await create(input)
      onSaved(saved)
    } catch (cause) {
      if (cause instanceof LearningBlockValidationError) setErrors(cause.fields)
      else setError(cause instanceof Error ? cause.message : 'Speichern fehlgeschlagen. Deine Eingaben bleiben erhalten.')
      requestAnimationFrame(() => alert.current?.focus())
    } finally { pending.current = false }
  }

  function accessibility(field: string) {
    return { 'aria-invalid': errors[field] ? true as const : undefined, 'aria-describedby': errors[field] ? `block-${field}-error` : undefined }
  }
  const fieldError = (field: string) => errors[field] && <span id={`block-${field}-error`} className="module-field-error">{errors[field]}</span>

  return <section className="learning-block-panel" aria-labelledby="block-editor-title">
    <h3 id="block-editor-title" tabIndex={-1} ref={heading}>{block ? 'Lernblock bearbeiten' : 'Lernblock hinzufügen'}</h3>
    {modules.length === 0 && !orphan && <p>Lege zuerst ein <Link to="/timetable/modules/new">Modul</Link> an, um Lernblöcke zu planen.</p>}
    {orphan && <p>Das zugeordnete Modul wurde gelöscht. Du kannst den Lernblock bearbeiten oder einem vorhandenen Modul zuordnen.</p>}
    <form onSubmit={submit} noValidate className="module-form">
      {(error || Object.keys(errors).length > 0) && <div className="module-error" role="alert" tabIndex={-1} ref={alert}>
        {error || 'Bitte prüfe die markierten Felder.'} Deine Eingaben bleiben erhalten.
      </div>}
      <fieldset disabled={busy}>
        <legend>Lernblockangaben</legend>
        <label htmlFor="block-moduleId">Modul</label>
        <select id="block-moduleId" value={values.moduleId} required {...accessibility('moduleId')}
          onChange={event => setValues({ ...values, moduleId: event.target.value })}>
          <option value="">Bitte wählen</option>
          {orphan && <option value={block.moduleId}>Gelöschtes Modul</option>}
          {modules.map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
        </select>
        {fieldError('moduleId')}
        <label htmlFor="block-date">Datum</label>
        <input id="block-date" type="date" value={values.date} required {...accessibility('date')}
          onChange={event => setValues({ ...values, date: event.target.value })} />
        {fieldError('date')}
        <label htmlFor="block-startTime">Startzeit</label>
        <input id="block-startTime" type="time" value={values.startTime} required {...accessibility('startTime')}
          onChange={event => setValues({ ...values, startTime: event.target.value })} />
        {fieldError('startTime')}
        <label htmlFor="block-endTime">Endzeit</label>
        <input id="block-endTime" type="time" value={values.endTime} required {...accessibility('endTime')}
          onChange={event => setValues({ ...values, endTime: event.target.value })} />
        {fieldError('endTime')}
        <label htmlFor="block-goal">Lernziel (optional, höchstens 300 Zeichen)</label>
        <textarea id="block-goal" rows={3} value={values.goal} maxLength={300} {...accessibility('goal')}
          onChange={event => setValues({ ...values, goal: event.target.value })} />
        {fieldError('goal')}
        <button type="submit" disabled={modules.length === 0 && !orphan}>{busy ? 'Wird gespeichert …' : 'Lernblock speichern'}</button>
      </fieldset>
      <button type="button" disabled={busy} onClick={onCancel}>Abbrechen</button>
    </form>
  </section>
}
