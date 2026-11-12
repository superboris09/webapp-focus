import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useModules } from '../../modules/useModules'
import type { LearningBlock } from './types'
import LearningBlockFields from './LearningBlockFields'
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
        <LearningBlockFields values={values} modules={modules} errors={errors} onChange={setValues} orphanModuleId={orphan ? block.moduleId : undefined} />
        <button type="submit" disabled={modules.length === 0 && !orphan}>{busy ? 'Wird gespeichert …' : 'Lernblock speichern'}</button>
      </fieldset>
      <button type="button" disabled={busy} onClick={onCancel}>Abbrechen</button>
    </form>
  </section>
}
