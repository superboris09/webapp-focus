import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { ModuleInput, StudyModule } from '../../modules/module.types'
import { ModuleValidationError, normalizeModuleInput } from '../../modules/module.validation'

type Props = {
  initialModule?: StudyModule
  busy: boolean
  onSave: (input: ModuleInput) => Promise<void>
  cancelTo?: string
}

export default function ModuleForm({ initialModule, busy, onSave, cancelTo = '/demo/modules' }: Props) {
  const [values, setValues] = useState(() => ({
    name: initialModule?.name ?? '', examDate: initialModule?.examDate ?? '',
    creditPoints: initialModule ? String(initialModule.creditPoints) : '',
    examAttempt: String(initialModule?.examAttempt ?? 1), difficulty: initialModule?.difficulty ?? 'medium',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const submitting = useRef(false)
  const alertRef = useRef<HTMLDivElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || submitting.current) return
    submitting.current = true
    setErrors({})
    setSaveError('')
    try {
      const input = normalizeModuleInput({ ...values,
        creditPoints: values.creditPoints.trim() === '' ? NaN : Number(values.creditPoints),
        examAttempt: values.examAttempt.trim() === '' ? NaN : Number(values.examAttempt),
      })
      await onSave(input)
    } catch (error) {
      if (error instanceof ModuleValidationError) setErrors(error.fields)
      else setSaveError(error instanceof Error ? error.message : 'Das Modul konnte nicht gespeichert werden.')
      requestAnimationFrame(() => {
        alertRef.current?.closest('form')?.querySelectorAll('details').forEach(details => {
          if (details.querySelector('[aria-invalid="true"]')) details.open = true
        })
        alertRef.current?.focus()
      })
    } finally {
      submitting.current = false
    }
  }

  function fieldError(field: string) {
    return errors[field] ? <span className="module-field-error" id={`module-${field}-error`}>{errors[field]}</span> : null
  }

  function accessibility(field: string) {
    return { 'aria-invalid': errors[field] ? true as const : undefined,
      'aria-describedby': errors[field] ? `module-${field}-error` : undefined }
  }

  return <form className="module-form" onSubmit={submit} noValidate>
    {(Object.keys(errors).length > 0 || saveError) && <div className="module-error" role="alert" tabIndex={-1} ref={alertRef}>
      {saveError || 'Bitte prüfe die markierten Felder.'}
      {saveError && <p>Deine Eingaben bleiben erhalten. Du kannst das Speichern erneut versuchen.</p>}
    </div>}
    <fieldset disabled={busy}>
      <legend>Modulangaben</legend>
      <label htmlFor="module-name">Modulname (Pflichtfeld)</label>
      <input id="module-name" name="name" value={values.name} required {...accessibility('name')}
        onChange={event => setValues({ ...values, name: event.target.value })} />
      {fieldError('name')}
      <label htmlFor="module-examDate">Prüfungstermin (optional)</label>
      <input id="module-examDate" name="examDate" type="date" value={values.examDate} {...accessibility('examDate')}
        onChange={event => setValues({ ...values, examDate: event.target.value })} />
      {fieldError('examDate')}
      <label htmlFor="module-creditPoints">Leistungspunkte / ECTS (Pflichtfeld)</label>
      <input id="module-creditPoints" name="creditPoints" type="number" min="0.1" max="60" step="0.1" required
        value={values.creditPoints} {...accessibility('creditPoints')}
        onChange={event => setValues({ ...values, creditPoints: event.target.value })} />
      {fieldError('creditPoints')}
      <details className="module-extra"><summary>Prüfungsversuch und Schwierigkeit · Versuch {values.examAttempt} · {{ easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' }[values.difficulty]}</summary>
      <p>Diese Angaben helfen bei der Wochenplanung. Ändere sie nur, wenn nötig.</p>
      <label htmlFor="module-examAttempt">Prüfungsversuch</label>
      <input id="module-examAttempt" name="examAttempt" type="number" min="1" step="1" required
        value={values.examAttempt} {...accessibility('examAttempt')}
        onChange={event => setValues({ ...values, examAttempt: event.target.value })} />
      {fieldError('examAttempt')}
      <label htmlFor="module-difficulty">Wie schwer ist das Modul für dich?</label>
      <select id="module-difficulty" name="difficulty" value={values.difficulty} required {...accessibility('difficulty')}
        onChange={event => setValues({ ...values, difficulty: event.target.value as ModuleInput['difficulty'] })}>
        <option value="easy">Leicht</option><option value="medium">Mittel</option><option value="hard">Schwer</option>
      </select>
      {fieldError('difficulty')}
      </details>
      <button type="submit">{busy ? 'Bitte warten …' : initialModule ? 'Änderungen speichern' : 'Modul erstellen'}</button>
    </fieldset>
    <Link to={cancelTo}>Abbrechen und zur Übersicht</Link>
  </form>
}
