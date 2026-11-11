import type { PlanningSettings } from './types'
import { NumberField, PreferenceField, TextField, WindowEditor, FieldError } from './PlanningFields'
import { preferenceOf, preferredWindowsFor, weekdayNames } from './editor'

export type DraftChange = (update: (draft: PlanningSettings) => void) => void

export default function WeeklyProfileForm({ draft, change }: { draft: PlanningSettings; change: DraftChange }) {
  const profile = draft.profile!
  return <>
    <h2>Lernzeiten</h2>
    <p>Wann kannst du lernen? Die Startwerte sind Vorschläge und werden erst beim Speichern übernommen.</p>
    <p>Erlaubte Zeitfenster begrenzen deine Verfügbarkeit. Bevorzugte Zeiten sind Wünsche innerhalb dieser Fenster.</p>
    <FieldError path="profile" /><FieldError path="profile.days" />
    <div className="planning-days">{profile.days.map((day, i) => {
      const path = `profile.days.${i}`
      return <fieldset key={day.weekday} className="planning-day"><legend>{weekdayNames[day.weekday - 1]}</legend>
        <label className="planning-check"><input type="checkbox" checked={day.allowedWindows.length > 0}
          onChange={event => change(settings => {
            const current = settings.profile!.days[i]
            current.allowedWindows = event.target.checked ? [{ startTime: '09:00', endTime: '18:00' }] : []
            current.preferredWindows = []
            current.maxSelfStudyMinutes = event.target.checked ? 120 : 0
          })} />An diesem Tag lernen</label>
        {day.allowedWindows.length > 0 && <>
          <WindowEditor path={`${path}.allowedWindows`} value={day.allowedWindows} onChange={windows => change(settings => {
            const current = settings.profile!.days[i]
            const preference = preferenceOf(current.allowedWindows, current.preferredWindows)
            current.allowedWindows = windows
            if (preference !== 'custom') current.preferredWindows = preferredWindowsFor(windows, preference)
            if (!windows.length) { current.preferredWindows = []; current.maxSelfStudyMinutes = 0 }
          })} />
          <NumberField path={`${path}.maxSelfStudyMinutes`} label="Maximale Selbstlernzeit (Stunden)" value={day.maxSelfStudyMinutes} hours
            onChange={value => change(settings => { settings.profile!.days[i].maxSelfStudyMinutes = value! })} />
          <PreferenceField path={`${path}.preferredWindows`} allowed={day.allowedWindows} preferred={day.preferredWindows}
            onChange={windows => change(settings => { settings.profile!.days[i].preferredWindows = windows })} />
        </>}
      </fieldset>
    })}</div>
    <div className="planning-grid">
      <NumberField path="profile.maxWeeklySelfStudyMinutes" label="Maximale Selbstlernzeit pro Woche (Stunden)" value={profile.maxWeeklySelfStudyMinutes} hours
        onChange={value => change(settings => { settings.profile!.maxWeeklySelfStudyMinutes = value! })} />
      <NumberField path="profile.maxModulesPerDay" label="Maximal unterschiedliche Module pro Tag" value={profile.maxModulesPerDay}
        onChange={value => change(settings => { settings.profile!.maxModulesPerDay = value! })} />
    </div>
    <details className="planning-advanced"><summary>Blockdauer, Pausen und Zeitzone</summary>
      <div className="planning-grid">
        <NumberField path="profile.preferredBlockMinutes" label="Bevorzugte Blockdauer (Minuten)" value={profile.preferredBlockMinutes}
          onChange={value => change(settings => { settings.profile!.preferredBlockMinutes = value! })} />
        <NumberField path="profile.minimumBlockMinutes" label="Minimale Blockdauer (Minuten)" value={profile.minimumBlockMinutes}
          onChange={value => change(settings => { settings.profile!.minimumBlockMinutes = value! })} />
        <NumberField path="profile.minimumBreakMinutes" label="Mindestpause zwischen Lernblöcken (Minuten)" value={profile.minimumBreakMinutes}
          onChange={value => change(settings => { settings.profile!.minimumBreakMinutes = value! })} />
        <TextField path="profile.timeZone" label="Zeitzone" value={profile.timeZone} list="planning-timezones"
          hint="Zum Beispiel Europe/Berlin. Zeiten gelten in dieser Zeitzone."
          onChange={value => change(settings => { settings.profile!.timeZone = value })} />
        <datalist id="planning-timezones"><option value="Europe/Berlin" /><option value="Europe/Vienna" /><option value="Europe/Zurich" /><option value="UTC" /></datalist>
      </div>
    </details>
  </>
}
