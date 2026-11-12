import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { StudyModule } from '../../modules/module.types'
import LearningBlockFields from '../learning-blocks/LearningBlockFields'
import { LearningBlockValidationError } from '../learning-blocks/validation'
import type { LearningBlockInput } from '../learning-blocks/types'
import type { PreviewBlock } from './preview'

export default function ProposalBlockEditor({ block, modules, disabled, onApply, onCancel }: {
  block: PreviewBlock; modules: readonly StudyModule[]; disabled: boolean
  onApply: (input: LearningBlockInput) => void; onCancel: () => void
}) {
  const [values, setValues] = useState<LearningBlockInput>(() => ({ moduleId: block.moduleId, date: block.date, startTime: block.startTime, endTime: block.endTime, goal: block.goal }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null), alert = useRef<HTMLDivElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  function submit(event: FormEvent) {
    event.preventDefault()
    if (disabled) return
    setErrors({}); setError('')
    try { onApply(values) }
    catch (cause) {
      if (cause instanceof LearningBlockValidationError) setErrors(cause.fields)
      else setError(cause instanceof Error ? cause.message : 'Änderung fehlgeschlagen.')
      requestAnimationFrame(() => alert.current?.focus())
    }
  }
  return <section className="learning-block-panel" aria-labelledby="proposal-editor-title">
    <h3 ref={heading} tabIndex={-1} id="proposal-editor-title">Vorschlagsblock bearbeiten</h3>
    <p>Nur diese Vorschau ändern. Es wird kein Lernblock gespeichert. Das Datum muss in der angezeigten Woche bleiben.</p>
    <form className="module-form" noValidate onSubmit={submit}>
      {(error || Object.keys(errors).length > 0) && <div className="module-error" ref={alert} role="alert" tabIndex={-1}>
        {error || 'Bitte die markierten Angaben prüfen.'} Deine Eingaben bleiben erhalten.
        {Object.entries(errors).map(([field, message]) => <p key={field}>{message}</p>)}
      </div>}
      <fieldset disabled={disabled}><legend>Vorschlagsangaben</legend>
        <LearningBlockFields values={values} modules={modules} errors={errors} onChange={setValues} prefix="proposal" />
        <button type="submit">Änderung in Vorschau anwenden</button>
      </fieldset>
      <button type="button" onClick={onCancel}>Abbrechen</button>
    </form>
  </section>
}
