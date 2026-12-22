import { useState } from 'react'
import { useI18n } from '../../i18n'
import { localDate } from '../learning-blocks/calendar'
import type { PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'
import { copyOverrideThrough, preferenceOf, preferredWindowsFor } from './editor'
import { FieldError, NumberField, PreferenceField, SelectField, TextField, WindowEditor } from './PlanningFields'

function OverrideRange({ draft, index, change }: { draft: PlanningSettings; index: number; change: DraftChange }) {
  const { t } = useI18n()
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  return <details className="planning-advanced"><summary>{t('timetable.planning.useRange')}</summary>
    <p>{t('timetable.planning.rangeHint')}</p>
    <TextField path={`overrideRange.${index}`} label={t('timetable.planning.until')} type="date" value={endDate} onChange={value => { setEndDate(value); setError(''); setMessage('') }} />
    {error && <p role="alert" className="module-field-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <button type="button" className="planning-secondary" onClick={() => {
      try {
        const expanded = copyOverrideThrough(draft, index, endDate)
        change(settings => { settings.dayOverrides = expanded.dayOverrides })
        setError(''); setMessage(t('timetable.planning.rangeAdded'))
      } catch (cause) { setError(cause instanceof Error ? cause.message : t('timetable.planning.rangeFailed')) }
    }}>{t('timetable.planning.addRange')}</button>
  </details>
}

export default function AvailabilityExceptionsEditor({ draft, change }: { draft: PlanningSettings; change: DraftChange }) {
  const { t } = useI18n()
  return <>
    <details className="planning-card"><summary>{t('timetable.planning.absences', { count: draft.absences.length })}</summary>
      <p>{t('timetable.planning.absencesHint')}</p>
      <FieldError path="absences" />
      {draft.absences.map((absence, i) => {
        const path = `absences.${i}`
        return <fieldset key={absence.id}><legend>{absence.title || t('timetable.planning.absenceN', { n: i + 1 })}</legend>
          <TextField path={`${path}.title`} label={t('timetable.planning.appointmentTitle')} value={absence.title} onChange={value => change(settings => { settings.absences[i].title = value })} />
          <div className="planning-grid">
            <TextField path={`${path}.startDate`} label={t('timetable.planning.from')} type="date" value={absence.startDate} onChange={value => change(settings => {
              if (settings.absences[i].endDate === settings.absences[i].startDate) settings.absences[i].endDate = value
              settings.absences[i].startDate = value
            })} />
            <TextField path={`${path}.endDate`} label={t('timetable.planning.until')} type="date" value={absence.endDate} onChange={value => change(settings => { settings.absences[i].endDate = value })} />
          </div>
          <SelectField path={`${path}.window`} label={t('timetable.planning.unavailable')} value={absence.window === null ? 'full' : 'partial'} onChange={value => change(settings => {
            settings.absences[i].window = value === 'full' ? null : { startTime: '09:00', endTime: '12:00' }
          })}><option value="full">{t('timetable.planning.allDay')}</option><option value="partial">{t('timetable.planning.partialDay')}</option></SelectField>
          {absence.window && <div className="planning-grid">
            <TextField path={`${path}.window.startTime`} label={t('timetable.planning.unavailableFrom')} type="time" value={absence.window.startTime} onChange={value => change(settings => { settings.absences[i].window!.startTime = value })} />
            <TextField path={`${path}.window.endTime`} label={t('timetable.planning.availableAgain')} type="time" value={absence.window.endTime} onChange={value => change(settings => { settings.absences[i].window!.endTime = value })} />
          </div>}
          <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.absences.splice(i, 1) })}>{t('timetable.planning.removeAbsence')}</button>
        </fieldset>
      })}
      <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.absences.push({ id: crypto.randomUUID(), title: t('timetable.planning.absenceDefault'), startDate: localDate(), endDate: localDate(), window: null }) })}>{t('timetable.planning.addAbsence')}</button>
    </details>
    <details className="planning-card"><summary>{t('timetable.planning.overrides', { count: draft.dayOverrides.length })}</summary>
      <p>{t('timetable.planning.overridesHint')}</p>
      <FieldError path="dayOverrides" />
      {draft.dayOverrides.map((day, i) => {
        const path = `dayOverrides.${i}`
        return <fieldset key={i}><legend>{t('timetable.planning.overrideN', { n: i + 1 })}</legend>
          <TextField path={`${path}.date`} label={t('timetable.planning.overrideDay')} type="date" value={day.date} onChange={value => change(settings => { settings.dayOverrides[i].date = value })} />
          <WindowEditor path={`${path}.allowedWindows`} value={day.allowedWindows} onChange={windows => change(settings => {
            const current = settings.dayOverrides[i]
            const preference = preferenceOf(current.allowedWindows, current.preferredWindows)
            current.allowedWindows = windows
            if (preference !== 'custom') current.preferredWindows = preferredWindowsFor(windows, preference)
            if (!windows.length) { current.preferredWindows = []; current.maxSelfStudyMinutes = 0 }
          })} />
          <NumberField path={`${path}.maxSelfStudyMinutes`} label={t('timetable.planning.maxOverride')} value={day.maxSelfStudyMinutes} hours
            onChange={value => change(settings => { settings.dayOverrides[i].maxSelfStudyMinutes = value! })} />
          <PreferenceField path={`${path}.preferredWindows`} allowed={day.allowedWindows} preferred={day.preferredWindows}
            onChange={windows => change(settings => { settings.dayOverrides[i].preferredWindows = windows })} />
          <OverrideRange draft={draft} index={i} change={change} />
          <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.dayOverrides.splice(i, 1) })}>{t('timetable.planning.removeOverride')}</button>
        </fieldset>
      })}
      <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.dayOverrides.push({ date: '', allowedWindows: [{ startTime: '09:00', endTime: '12:00' }], preferredWindows: [], maxSelfStudyMinutes: 120 }) })}>{t('timetable.planning.addOverride')}</button>
    </details>
  </>
}
