import { useState } from 'react'
import { localDate } from '../learning-blocks/calendar'
import type { PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'
import { copyOverrideThrough, preferenceOf, preferredWindowsFor } from './editor'
import { FieldError, NumberField, PreferenceField, SelectField, TextField, WindowEditor } from './PlanningFields'

function OverrideRange({ draft, index, change }: { draft: PlanningSettings; index: number; change: DraftChange }) {
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  return <details className="planning-advanced"><summary>Diese Lernzeiten für mehrere Tage verwenden</summary>
    <p>Zum Beispiel für Semesterferien: Die Zeiten gelten ab diesem Tag bis zum Enddatum täglich. Vorhandene Tagesausnahmen werden nicht überschrieben.</p>
    <TextField path={`overrideRange.${index}`} label="Bis einschließlich" type="date" value={endDate} onChange={value => { setEndDate(value); setError(''); setMessage('') }} />
    {error && <p role="alert" className="module-field-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <button type="button" className="planning-secondary" onClick={() => {
      try {
        const expanded = copyOverrideThrough(draft, index, endDate)
        change(settings => { settings.dayOverrides = expanded.dayOverrides })
        setError(''); setMessage('Tagesausnahmen ergänzt. Bitte den Bereich noch speichern.')
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Zeitraum konnte nicht ergänzt werden.') }
    }}>Für Zeitraum ergänzen</button>
  </details>
}

export default function AvailabilityExceptionsEditor({ draft, change }: { draft: PlanningSettings; change: DraftChange }) {
  return <>
    <details className="planning-card"><summary>Abwesenheiten und freie Tage ({draft.absences.length})</summary>
      <p>Ein Tag oder ein Zeitraum, jeweils einschließlich Enddatum. Abwesenheiten blockieren auch bei abweichenden Lernzeiten.</p>
      <FieldError path="absences" />
      {draft.absences.map((absence, i) => {
        const path = `absences.${i}`
        return <fieldset key={absence.id}><legend>{absence.title || `Abwesenheit ${i + 1}`}</legend>
          <TextField path={`${path}.title`} label="Bezeichnung" value={absence.title} onChange={value => change(settings => { settings.absences[i].title = value })} />
          <div className="planning-grid">
            <TextField path={`${path}.startDate`} label="Von" type="date" value={absence.startDate} onChange={value => change(settings => {
              if (settings.absences[i].endDate === settings.absences[i].startDate) settings.absences[i].endDate = value
              settings.absences[i].startDate = value
            })} />
            <TextField path={`${path}.endDate`} label="Bis einschließlich" type="date" value={absence.endDate} onChange={value => change(settings => { settings.absences[i].endDate = value })} />
          </div>
          <SelectField path={`${path}.window`} label="Nicht verfügbar" value={absence.window === null ? 'full' : 'partial'} onChange={value => change(settings => {
            settings.absences[i].window = value === 'full' ? null : { startTime: '09:00', endTime: '12:00' }
          })}><option value="full">Ganztägig</option><option value="partial">Nur zu bestimmten Zeiten (an jedem Tag)</option></SelectField>
          {absence.window && <div className="planning-grid">
            <TextField path={`${path}.window.startTime`} label="Nicht verfügbar ab" type="time" value={absence.window.startTime} onChange={value => change(settings => { settings.absences[i].window!.startTime = value })} />
            <TextField path={`${path}.window.endTime`} label="Wieder verfügbar ab" type="time" value={absence.window.endTime} onChange={value => change(settings => { settings.absences[i].window!.endTime = value })} />
          </div>}
          <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.absences.splice(i, 1) })}>Abwesenheit entfernen</button>
        </fieldset>
      })}
      <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.absences.push({ id: crypto.randomUUID(), title: 'Abwesenheit', startDate: localDate(), endDate: localDate(), window: null }) })}>Abwesenheit ergänzen</button>
    </details>
    <details className="planning-card"><summary>Abweichende Lernzeiten einzelner Tage ({draft.dayOverrides.length})</summary>
      <p>Diese Fenster ersetzen die normalen Lernzeiten des Tages. Feste Termine und Abwesenheiten bleiben blockierend.</p>
      <FieldError path="dayOverrides" />
      {draft.dayOverrides.map((day, i) => {
        const path = `dayOverrides.${i}`
        return <fieldset key={i}><legend>Tagesausnahme {i + 1}</legend>
          <TextField path={`${path}.date`} label="Abweichender Tag" type="date" value={day.date} onChange={value => change(settings => { settings.dayOverrides[i].date = value })} />
          <WindowEditor path={`${path}.allowedWindows`} value={day.allowedWindows} onChange={windows => change(settings => {
            const current = settings.dayOverrides[i]
            const preference = preferenceOf(current.allowedWindows, current.preferredWindows)
            current.allowedWindows = windows
            if (preference !== 'custom') current.preferredWindows = preferredWindowsFor(windows, preference)
            if (!windows.length) { current.preferredWindows = []; current.maxSelfStudyMinutes = 0 }
          })} />
          <NumberField path={`${path}.maxSelfStudyMinutes`} label="Maximale Selbstlernzeit an diesem Tag (Stunden)" value={day.maxSelfStudyMinutes} hours
            onChange={value => change(settings => { settings.dayOverrides[i].maxSelfStudyMinutes = value! })} />
          <PreferenceField path={`${path}.preferredWindows`} allowed={day.allowedWindows} preferred={day.preferredWindows}
            onChange={windows => change(settings => { settings.dayOverrides[i].preferredWindows = windows })} />
          <OverrideRange draft={draft} index={i} change={change} />
          <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.dayOverrides.splice(i, 1) })}>Tagesausnahme entfernen</button>
        </fieldset>
      })}
      <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.dayOverrides.push({ date: '', allowedWindows: [{ startTime: '09:00', endTime: '12:00' }], preferredWindows: [], maxSelfStudyMinutes: 120 }) })}>Tagesausnahme ergänzen</button>
    </details>
  </>
}
