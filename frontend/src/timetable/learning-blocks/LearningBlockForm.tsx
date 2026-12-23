import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { useModules } from '../../modules/useModules'
import type { LearningBlock } from './types'
import LearningBlockFields from './LearningBlockFields'
import { LearningBlockValidationError, normalizeBlock } from './validation'
import { useLearningBlocks } from './LearningBlockProvider'

export default function LearningBlockForm({ block, date, onSaved, onCancel }: {
  block?: LearningBlock; date: string; onSaved: (block: LearningBlock) => void; onCancel: () => void
}) {
  const { t } = useI18n()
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
      else setError(cause instanceof Error ? cause.message : t('timetable.blocks.saveFailed'))
      requestAnimationFrame(() => alert.current?.focus())
    } finally { pending.current = false }
  }

  return <section className="learning-block-panel" aria-labelledby="block-editor-title">
    <h3 id="block-editor-title" tabIndex={-1} ref={heading}>{block ? t('timetable.blocks.edit') : t('timetable.blocks.add')}</h3>
    {modules.length === 0 && !orphan && <p>{t('timetable.blocks.createModuleFirst')} <Link to="/timetable/modules/new">{t('timetable.blocks.moduleLink')}</Link> {t('timetable.blocks.createModuleRest')}</p>}
    {orphan && <p>{t('timetable.blocks.orphan')}</p>}
    <form onSubmit={submit} noValidate className="module-form">
      {(error || Object.keys(errors).length > 0) && <div className="module-error" role="alert" tabIndex={-1} ref={alert}>
        {error || t('timetable.blocks.checkFields')} {t('timetable.blocks.inputsKept')}
      </div>}
      <fieldset disabled={busy}>
        <legend>{t('timetable.blocks.legend')}</legend>
        <LearningBlockFields values={values} modules={modules} errors={errors} onChange={setValues} orphanModuleId={orphan ? block.moduleId : undefined} />
        <button type="submit" disabled={modules.length === 0 && !orphan}>{busy ? t('timetable.blocks.saving') : t('timetable.blocks.save')}</button>
      </fieldset>
      <button type="button" disabled={busy} onClick={onCancel}>{t('timetable.blocks.cancel')}</button>
    </form>
  </section>
}
