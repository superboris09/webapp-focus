import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n'
import type { StudyModule } from '../../modules/module.types'
import LearningBlockFields from '../learning-blocks/LearningBlockFields'
import { LearningBlockValidationError } from '../learning-blocks/validation'
import type { LearningBlockInput } from '../learning-blocks/types'
import type { PreviewBlock } from './preview'

export default function ProposalBlockEditor({ block, modules, disabled, onApply, onCancel }: {
  block: PreviewBlock; modules: readonly StudyModule[]; disabled: boolean
  onApply: (input: LearningBlockInput) => void; onCancel: () => void
}) {
  const { t } = useI18n()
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
      else setError(cause instanceof Error ? cause.message : t('timetable.planning.changeFailed'))
      requestAnimationFrame(() => alert.current?.focus())
    }
  }
  return <section className="learning-block-panel" aria-labelledby="proposal-editor-title">
    <h3 ref={heading} tabIndex={-1} id="proposal-editor-title">{t('timetable.planning.proposalEditor')}</h3>
    <p>{t('timetable.planning.proposalHint')}</p>
    <form className="module-form" noValidate onSubmit={submit}>
      {(error || Object.keys(errors).length > 0) && <div className="module-error" ref={alert} role="alert" tabIndex={-1}>
        {error || t('timetable.planning.checkMarked')} {t('timetable.blocks.inputsKept')}
        {Object.entries(errors).map(([field, message]) => <p key={field}>{message}</p>)}
      </div>}
      <fieldset disabled={disabled}><legend>{t('timetable.planning.proposalLegend')}</legend>
        <LearningBlockFields values={values} modules={modules} errors={errors} onChange={setValues} prefix="proposal" />
        <button type="submit">{t('timetable.planning.applyPreview')}</button>
      </fieldset>
      <button type="button" onClick={onCancel}>{t('timetable.blocks.cancel')}</button>
    </form>
  </section>
}
