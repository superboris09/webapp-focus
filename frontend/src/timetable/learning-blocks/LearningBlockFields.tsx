import type { StudyModule } from '../../modules/module.types'
import type { LearningBlockInput } from './types'
import { blockWithDuration } from './formDraft'

/** Shared fields only. The caller decides whether edits stay transient or reach a repository. */
export default function LearningBlockFields({ values, modules, onChange, errors, orphanModuleId, prefix = 'block' }: {
  values: LearningBlockInput; modules: readonly StudyModule[]; onChange: (values: LearningBlockInput) => void
  errors: Record<string, string>; orphanModuleId?: string; prefix?: string
}) {
  const id = (field: string) => `${prefix}-${field}`
  const accessibility = (field: string) => ({ 'aria-invalid': errors[field] ? true as const : undefined,
    'aria-describedby': errors[field] ? `${id(field)}-error` : undefined })
  const fieldError = (field: string) => errors[field] && <span id={`${id(field)}-error`} className="module-field-error">{errors[field]}</span>
  return <>
    <label htmlFor={id('moduleId')}>Modul</label>
    <select id={id('moduleId')} value={values.moduleId} required {...accessibility('moduleId')}
      onChange={event => onChange({ ...values, moduleId: event.target.value })}>
      <option value="">Bitte wählen</option>
      {orphanModuleId && <option value={orphanModuleId}>Gelöschtes Modul</option>}
      {modules.map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
    </select>{fieldError('moduleId')}
    <label htmlFor={id('date')}>Datum</label>
    <input id={id('date')} type="date" value={values.date} required {...accessibility('date')}
      onChange={event => onChange({ ...values, date: event.target.value })} />{fieldError('date')}
    <label htmlFor={id('startTime')}>Startzeit</label>
    <input id={id('startTime')} type="time" value={values.startTime} required {...accessibility('startTime')}
      onChange={event => onChange({ ...values, startTime: event.target.value })} />{fieldError('startTime')}
    <div className="block-duration-options" role="group" aria-label="Lerndauer schnell wählen">
      {[25, 50, 90].map(duration => <button key={duration} type="button" className="planning-secondary" disabled={!blockWithDuration(values, duration)}
        onClick={() => { const next = blockWithDuration(values, duration); if (next) onChange(next) }}>{duration} Min.</button>)}
    </div>
    <label htmlFor={id('endTime')}>Endzeit</label>
    <input id={id('endTime')} type="time" value={values.endTime} required {...accessibility('endTime')}
      onChange={event => onChange({ ...values, endTime: event.target.value })} />{fieldError('endTime')}
    <details className="learning-goal-options" open={!!errors.goal || undefined}><summary>Lernziel ergänzen (optional){values.goal ? ` · ${values.goal}` : ''}</summary>
    <label htmlFor={id('goal')}>Lernziel (optional, höchstens 300 Zeichen)</label>
    <textarea id={id('goal')} rows={3} value={values.goal} maxLength={300} {...accessibility('goal')}
      onChange={event => onChange({ ...values, goal: event.target.value })} />{fieldError('goal')}
    </details>
  </>
}
