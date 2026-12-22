import { useI18n } from '../../i18n'
import type { PlanningSettings } from './types'
import { NumberField, PreferenceField, TextField, WindowEditor, FieldError } from './PlanningFields'
import { preferenceOf, preferredWindowsFor } from './editor'
import { weekdayNames } from '../labels'
import LearningDaysCopy from './LearningDaysCopy'

export type DraftChange = (update: (draft: PlanningSettings) => void) => void

export default function WeeklyProfileForm({ draft, change }: { draft: PlanningSettings; change: DraftChange }) {
  const { t } = useI18n()
  const names = weekdayNames()
  const profile = draft.profile!
  return <>
    <h2>{t('timetable.planning.studyTimesTitle')}</h2>
    <p>{t('timetable.planning.studyTimesIntro')}</p>
    <p>{t('timetable.planning.openDay')}</p>
    <LearningDaysCopy draft={draft} change={change} />
    <FieldError path="profile" /><FieldError path="profile.days" />
    <div className="planning-days">{profile.days.map((day, i) => {
      const path = `profile.days.${i}`
      return <details key={day.weekday} className="planning-day"><summary>{names[day.weekday - 1]} · {day.allowedWindows.length ? day.allowedWindows.map(window => `${window.startTime}–${window.endTime}`).join(', ') : t('timetable.planning.freeDay')}</summary>
        <fieldset><legend className="planning-sr-only">{t('timetable.planning.editDay', { day: names[day.weekday - 1] })}</legend>
        <label className="planning-check"><input type="checkbox" checked={day.allowedWindows.length > 0}
          onChange={event => change(settings => {
            const current = settings.profile!.days[i]
            current.allowedWindows = event.target.checked ? [{ startTime: '09:00', endTime: '18:00' }] : []
            current.preferredWindows = []
            current.maxSelfStudyMinutes = event.target.checked ? 120 : 0
          })} />{t('timetable.planning.studyThisDay')}</label>
        {day.allowedWindows.length > 0 && <>
          <WindowEditor path={`${path}.allowedWindows`} value={day.allowedWindows} onChange={windows => change(settings => {
            const current = settings.profile!.days[i]
            const preference = preferenceOf(current.allowedWindows, current.preferredWindows)
            current.allowedWindows = windows
            if (preference !== 'custom') current.preferredWindows = preferredWindowsFor(windows, preference)
            if (!windows.length) { current.preferredWindows = []; current.maxSelfStudyMinutes = 0 }
          })} />
          <NumberField path={`${path}.maxSelfStudyMinutes`} label={t('timetable.planning.maxDayHours')} value={day.maxSelfStudyMinutes} hours
            onChange={value => change(settings => { settings.profile!.days[i].maxSelfStudyMinutes = value! })} />
          <PreferenceField path={`${path}.preferredWindows`} allowed={day.allowedWindows} preferred={day.preferredWindows}
            onChange={windows => change(settings => { settings.profile!.days[i].preferredWindows = windows })} />
        </>}
        </fieldset>
      </details>
    })}</div>
    <div className="planning-grid">
      <NumberField path="profile.maxWeeklySelfStudyMinutes" label={t('timetable.planning.maxWeekHours')} value={profile.maxWeeklySelfStudyMinutes} hours
        onChange={value => change(settings => { settings.profile!.maxWeeklySelfStudyMinutes = value! })} />
    </div>
    <details className="planning-advanced"><summary>{t('timetable.planning.advanced')}</summary>
      <div className="planning-grid">
        <NumberField path="profile.maxModulesPerDay" label={t('timetable.planning.maxModules')} value={profile.maxModulesPerDay}
          onChange={value => change(settings => { settings.profile!.maxModulesPerDay = value! })} />
        <NumberField path="profile.preferredBlockMinutes" label={t('timetable.planning.preferredBlock')} value={profile.preferredBlockMinutes}
          onChange={value => change(settings => { settings.profile!.preferredBlockMinutes = value! })} />
        <NumberField path="profile.minimumBlockMinutes" label={t('timetable.planning.minimumBlock')} value={profile.minimumBlockMinutes}
          onChange={value => change(settings => { settings.profile!.minimumBlockMinutes = value! })} />
        <NumberField path="profile.minimumBreakMinutes" label={t('timetable.planning.minimumBreak')} value={profile.minimumBreakMinutes}
          onChange={value => change(settings => { settings.profile!.minimumBreakMinutes = value! })} />
        <TextField path="profile.timeZone" label={t('timetable.planning.timeZone')} value={profile.timeZone} list="planning-timezones"
          hint={t('timetable.planning.timeZoneHint')}
          onChange={value => change(settings => { settings.profile!.timeZone = value })} />
        <datalist id="planning-timezones"><option value="Europe/Berlin" /><option value="Europe/Vienna" /><option value="Europe/Zurich" /><option value="UTC" /></datalist>
      </div>
    </details>
  </>
}
