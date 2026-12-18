import { useState } from 'react'
import { weekdayNames } from './editor'
import type { PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'

/** Explicit draft edit only. Copies windows and limit; never writes to storage. */
export function copyLearningDays(settings: PlanningSettings, sourceDay: number, targetDays: readonly number[]): PlanningSettings {
  const result = structuredClone(settings)
  const source = result.profile?.days.find(day => day.weekday === sourceDay)
  if (!source || !source.allowedWindows.length) throw new Error('Wähle einen Tag mit Lernzeiten als Vorlage.')
  for (const day of result.profile!.days) {
    if (day.weekday === sourceDay || !targetDays.includes(day.weekday)) continue
    day.allowedWindows = structuredClone(source.allowedWindows)
    day.preferredWindows = structuredClone(source.preferredWindows)
    day.maxSelfStudyMinutes = source.maxSelfStudyMinutes
  }
  return result
}

export default function LearningDaysCopy({ draft, change }: { draft: PlanningSettings; change: DraftChange }) {
  const available = draft.profile!.days.filter(day => day.allowedWindows.length)
  const [source, setSource] = useState(available[0]?.weekday ?? 1)
  const [targets, setTargets] = useState<number[]>([])
  const [message, setMessage] = useState('')
  const sourceDay = available.some(day => day.weekday === source) ? source : available[0]?.weekday ?? source
  const targetDays = targets.filter(day => day !== sourceDay)
  return <details className="planning-advanced"><summary>Gleiche Lernzeiten für mehrere Tage</summary>
    <p>Übernimm Lernzeiten, bevorzugte Zeiten und Tageslimit auf ausgewählte Tage. Deren bisherige Werte werden im Entwurf ersetzt; feste Termine und Abwesenheiten bleiben erhalten.</p>
    <label htmlFor="planning-copy-source">Tag als Vorlage</label>
    <select id="planning-copy-source" value={sourceDay} onChange={event => { setSource(Number(event.target.value) as typeof source); setTargets([]); setMessage('') }}>
      {available.map(day => <option key={day.weekday} value={day.weekday}>{weekdayNames[day.weekday - 1]}</option>)}
    </select>
    <fieldset><legend>Auf welche Tage?</legend>
      <div className="planning-weekdays">{weekdayNames.map((name, index) => <label key={name} className="planning-check">
        <input type="checkbox" disabled={index + 1 === sourceDay} checked={targetDays.includes(index + 1)} onChange={event => {
          setTargets(value => event.target.checked ? [...value, index + 1] : value.filter(day => day !== index + 1)); setMessage('')
        }} />{name}
      </label>)}</div>
    </fieldset>
    <button type="button" disabled={!targetDays.length || !available.some(day => day.weekday === sourceDay)} onClick={() => {
      const next = copyLearningDays(draft, sourceDay, targetDays)
      change(settings => { settings.profile!.days = next.profile!.days })
      setMessage('Lernzeiten im Entwurf übernommen. Bitte Lernzeiten speichern.')
    }}>Auf ausgewählte Tage anwenden</button>
    {message && <p role="status">{message}</p>}
    {!available.length && <p>Lege zuerst an einem Tag Lernzeiten fest.</p>}
  </details>
}
