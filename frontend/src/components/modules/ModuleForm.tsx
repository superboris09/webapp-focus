import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n'
import type { ModuleInput, StudyModule } from '../../modules/module.types'
import { ModuleValidationError, normalizeModuleInput } from '../../modules/module.validation'

type Props = {
  initialModule?: StudyModule
  busy: boolean
  onSave: (input: ModuleInput) => Promise<void>
  cancelTo?: string
}

export default function ModuleForm({ initialModule, busy, onSave, cancelTo = '/demo/modules' }: Props) {
  const { t } = useI18n()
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
      else setSaveError(error instanceof Error ? error.message : t('modules.saveFailedForm'))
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
      {saveError || t('modules.checkFields')}
      {saveError && <p>{t('modules.inputsKept')}</p>}
    </div>}
    <fieldset disabled={busy}>
      <legend>{t('modules.formLegend')}</legend>
      <label htmlFor="module-name">{t('modules.nameRequired')}</label>
      <input id="module-name" name="name" value={values.name} required {...accessibility('name')}
        onChange={event => setValues({ ...values, name: event.target.value })} />
      {fieldError('name')}
      <label htmlFor="module-examDate">{t('modules.examOptional')}</label>
      <input id="module-examDate" name="examDate" type="date" value={values.examDate} {...accessibility('examDate')}
        onChange={event => setValues({ ...values, examDate: event.target.value })} />
      {fieldError('examDate')}
      <label htmlFor="module-creditPoints">{t('modules.creditsRequired')}</label>
      <input id="module-creditPoints" name="creditPoints" type="number" min="0.1" max="60" step="0.1" required
        value={values.creditPoints} {...accessibility('creditPoints')}
        onChange={event => setValues({ ...values, creditPoints: event.target.value })} />
      {fieldError('creditPoints')}
      <details className="module-extra"><summary>{t('modules.extraSummary', { attempt: values.examAttempt, difficulty: t(`modules.difficulty.${values.difficulty}`) })}</summary>
      <p>{t('modules.extraHint')}</p>
      <label htmlFor="module-examAttempt">{t('modules.examAttemptField')}</label>
      <input id="module-examAttempt" name="examAttempt" type="number" min="1" step="1" required
        value={values.examAttempt} {...accessibility('examAttempt')}
        onChange={event => setValues({ ...values, examAttempt: event.target.value })} />
      {fieldError('examAttempt')}
      <label htmlFor="module-difficulty">{t('modules.difficultyQuestion')}</label>
      <select id="module-difficulty" name="difficulty" value={values.difficulty} required {...accessibility('difficulty')}
        onChange={event => setValues({ ...values, difficulty: event.target.value as ModuleInput['difficulty'] })}>
        <option value="easy">{t('modules.difficulty.easy')}</option><option value="medium">{t('modules.difficulty.medium')}</option><option value="hard">{t('modules.difficulty.hard')}</option>
      </select>
      {fieldError('difficulty')}
      </details>
      <button type="submit">{busy ? t('modules.wait') : initialModule ? t('modules.saveChanges') : t('modules.create')}</button>
    </fieldset>
    <Link to={cancelTo}>{t('modules.cancelOverview')}</Link>
  </form>
}
