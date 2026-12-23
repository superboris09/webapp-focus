import type { StudyModule } from '../../modules/module.types'
import { localDate, displayDate } from '../learning-blocks/calendar'
import type { CommitmentCategory, IsoWeekday, PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'
import { FieldError, SelectField, TextField, inputId, useField } from './PlanningFields'
import { weekdayNames } from '../labels'
import AvailabilityExceptionsEditor from './AvailabilityExceptionsEditor'
import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import { t } from '../../i18n/translate'

export function commitmentLabel(category: CommitmentCategory): string {
  const keys: Record<CommitmentCategory, string> = {
    lecture: 'timetable.planning.lecture', 'lecture-exercise': 'timetable.planning.lectureExercise', 'group-exercise': 'timetable.planning.groupExercise',
    work: 'timetable.planning.work', hobby: 'timetable.planning.hobby', other: 'timetable.planning.other',
  }
  return t(keys[category])
}

export const commitmentLabels: Record<CommitmentCategory, string> = new Proxy({} as Record<CommitmentCategory, string>, {
  get: (_target, key) => typeof key === 'string' ? commitmentLabel(key as CommitmentCategory) : undefined,
}) as Record<CommitmentCategory, string>

function WeekdayPicker({ path, value, onChange }: { path: string; value: IsoWeekday[]; onChange: (value: IsoWeekday[]) => void }) {
  const { t } = useI18n()
  const names = weekdayNames()
  const a11y = useField(path)
  return <div {...a11y} role="group" aria-label={t('timetable.planning.weekdays')}><div className="planning-weekdays">
    {names.map((name, i) => <label key={name} className="planning-check"><input type="checkbox" checked={value.includes((i + 1) as IsoWeekday)}
      onChange={event => onChange(event.target.checked ? [...value, (i + 1) as IsoWeekday] : value.filter(day => day !== i + 1))} />{name}</label>)}
  </div><FieldError path={path} /></div>
}

export default function CommitmentEditor({ draft, change, modules }: { draft: PlanningSettings; change: DraftChange; modules: readonly StudyModule[] }) {
  const { t } = useI18n()
  const names = weekdayNames()
  const [newId, setNewId] = useState('')
  useEffect(() => { if (newId) document.getElementById(`commitment-${newId}`)?.querySelector('summary')?.focus() }, [newId])
  return <>
    <h2>{t('timetable.planning.fixedTitle')}</h2><p>{t('timetable.planning.fixedIntro')}</p>
    <FieldError path="commitments" />
    {!draft.commitments.length && <p>{t('timetable.planning.noCommitments')}</p>}
    {draft.commitments.map((commitment, i) => {
      const path = `commitments.${i}`
      const orphan = commitment.moduleId && !modules.some(module => module.id === commitment.moduleId)
      const exceptions = draft.commitmentExceptions.filter(exception => exception.commitmentId === commitment.id)
      return <details className="planning-card" id={`commitment-${commitment.id}`} key={commitment.id} open={newId === commitment.id || undefined}>
        <summary>{commitment.title || t('timetable.planning.newAppointment')} · {commitment.startTime}–{commitment.endTime} · {commitment.schedule.kind === 'once' ? displayDate(commitment.schedule.date) : commitment.schedule.weekdays.map(day => names[day - 1].slice(0, 2)).join(', ')}</summary>
        <div className="planning-grid">
          <TextField path={`${path}.title`} label={t('timetable.planning.appointmentTitle')} value={commitment.title} onChange={value => change(settings => { settings.commitments[i].title = value })} />
          <SelectField path={`${path}.category`} label={t('timetable.planning.category')} value={commitment.category} onChange={value => change(settings => {
            const current = settings.commitments[i]
            if (current.title === commitmentLabel(current.category)) current.title = commitmentLabel(value as CommitmentCategory)
            current.category = value as CommitmentCategory
          })}>{(['lecture', 'lecture-exercise', 'group-exercise', 'work', 'hobby', 'other'] as CommitmentCategory[]).map(value => <option key={value} value={value}>{commitmentLabel(value)}</option>)}</SelectField>
          <SelectField path={`${path}.moduleId`} label={t('timetable.planning.relatedModule')} value={commitment.moduleId ?? ''}
            onChange={value => change(settings => { settings.commitments[i].moduleId = value || null })}>
            <option value="">{t('timetable.planning.noModule')}</option>{orphan && <option value={commitment.moduleId!}>{t('timetable.planning.deletedKeep')}</option>}
            {modules.map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
          </SelectField>
          <SelectField path={`${path}.schedule.kind`} label={t('timetable.planning.repeat')} value={commitment.schedule.kind} onChange={value => {
            if (value === 'once' && exceptions.length && !window.confirm(t('timetable.planning.switchOnce'))) return
            change(settings => {
              settings.commitments[i].schedule = value === 'once' ? { kind: 'once', date: localDate() } : { kind: 'weekly', weekdays: [1], validFrom: null, validUntil: null }
              if (value === 'once') settings.commitmentExceptions = settings.commitmentExceptions.filter(exception => exception.commitmentId !== commitment.id)
            })
          }}><option value="weekly">{t('timetable.planning.weekly')}</option><option value="once">{t('timetable.planning.once')}</option></SelectField>
        </div>
        {commitment.schedule.kind === 'once'
          ? <TextField path={`${path}.schedule.date`} label={t('timetable.planning.date')} type="date" value={commitment.schedule.date}
            onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'once') schedule.date = value })} />
          : <WeekdayPicker path={`${path}.schedule.weekdays`} value={commitment.schedule.weekdays}
            onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'weekly') schedule.weekdays = value })} />}
        <div className="planning-grid">
          <TextField path={`${path}.startTime`} label={t('timetable.planning.start')} type="time" value={commitment.startTime} onChange={value => change(settings => { settings.commitments[i].startTime = value })} />
          <TextField path={`${path}.endTime`} label={t('timetable.planning.end')} type="time" value={commitment.endTime} onChange={value => change(settings => { settings.commitments[i].endTime = value })} />
        </div>
        {commitment.schedule.kind === 'weekly' && <details className="planning-advanced"><summary>{t('timetable.planning.validity')}</summary>
          <div className="planning-grid">
            <TextField path={`${path}.schedule.validFrom`} label={t('timetable.planning.validFrom')} type="date" value={commitment.schedule.validFrom ?? ''}
              onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'weekly') schedule.validFrom = value || null })} />
            <TextField path={`${path}.schedule.validUntil`} label={t('timetable.planning.validUntil')} type="date" value={commitment.schedule.validUntil ?? ''}
              onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'weekly') schedule.validUntil = value || null })} />
          </div>
        </details>}
        <button type="button" className="planning-secondary" onClick={() => change(settings => {
          settings.commitments.splice(i, 1)
          settings.commitmentExceptions = settings.commitmentExceptions.filter(exception => exception.commitmentId !== commitment.id)
        })}>{t('timetable.planning.removeAppointment')}</button>
      </details>
    })}
    <button type="button" onClick={() => {
      const id = crypto.randomUUID(); setNewId(id)
      change(settings => { settings.commitments.push({ id, title: t('timetable.planning.lecture'), category: 'lecture', moduleId: null,
        startTime: '09:00', endTime: '10:00', schedule: { kind: 'weekly', weekdays: [1], validFrom: null, validUntil: null } }) })
    }}>{t('timetable.planning.addAppointment')}</button>

    <details className="planning-card"><summary>{t('timetable.planning.seriesExceptions', { count: draft.commitmentExceptions.length })}</summary>
      <FieldError path="commitmentExceptions" />
      <p>{t('timetable.planning.seriesHint')}</p>
      {draft.commitmentExceptions.map((exception, i) => {
        const path = `commitmentExceptions.${i}`
        return <fieldset key={exception.id}><legend>{t('timetable.planning.seriesN', { n: i + 1 })}</legend>
          <SelectField path={`${path}.commitmentId`} label={t('timetable.planning.weeklyAppointment')} value={exception.commitmentId}
            onChange={value => change(settings => { settings.commitmentExceptions[i].commitmentId = value })}>
            <option value="">{t('timetable.planning.choose')}</option>{draft.commitments.filter(entry => entry.schedule.kind === 'weekly').map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
          </SelectField>
          <TextField path={`${path}.occurrenceDate`} label={t('timetable.planning.originalDate')} type="date" value={exception.occurrenceDate}
            onChange={value => change(settings => { settings.commitmentExceptions[i].occurrenceDate = value })} />
          <SelectField path={`${path}.kind`} label={t('timetable.planning.change')} value={exception.kind} onChange={value => change(settings => {
            const current = settings.commitmentExceptions[i]
            const base = { id: current.id, commitmentId: current.commitmentId, occurrenceDate: current.occurrenceDate }
            settings.commitmentExceptions[i] = value === 'cancel' ? { ...base, kind: 'cancel' }
              : { ...base, kind: 'replace', date: current.occurrenceDate, startTime: '09:00', endTime: '10:00' }
          })}><option value="cancel">{t('timetable.planning.cancelled')}</option><option value="replace">{t('timetable.planning.moved')}</option></SelectField>
          {exception.kind === 'replace' && <div className="planning-grid">
            {(['date', 'startTime', 'endTime'] as const).map(key => <TextField key={key} path={`${path}.${key}`} label={{ date: t('timetable.planning.newDate'), startTime: t('timetable.planning.newStart'), endTime: t('timetable.planning.newEnd') }[key]}
              type={key === 'date' ? 'date' : 'time'} value={exception[key]} onChange={value => change(settings => { const current = settings.commitmentExceptions[i]; if (current.kind === 'replace') current[key] = value })} />)}
          </div>}
          <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.commitmentExceptions.splice(i, 1) })}>{t('timetable.planning.removeException')}</button>
        </fieldset>
      })}
      <button type="button" className="planning-secondary" disabled={!draft.commitments.some(entry => entry.schedule.kind === 'weekly')}
        onClick={() => change(settings => {
          const series = settings.commitments.find(entry => entry.schedule.kind === 'weekly')!
          settings.commitmentExceptions.push({ id: crypto.randomUUID(), commitmentId: series.id, occurrenceDate: '', kind: 'cancel' })
        })}>{t('timetable.planning.addException')}</button>
      {!draft.commitments.some(entry => entry.schedule.kind === 'weekly') && <p>{t('timetable.planning.needWeekly')}</p>}
    </details>
    <AvailabilityExceptionsEditor draft={draft} change={change} />
    <span id={inputId('moduleId')}><FieldError path="moduleId" /></span>
  </>
}
