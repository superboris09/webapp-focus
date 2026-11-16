import WeeklyReview from './review/WeeklyReview'
import SessionHistory from './sessions/SessionHistory'
import { useWeeklyPlanPreview } from './planning/WeeklyPlanPreviewProvider'
import { addDays, displayDate } from './learning-blocks/calendar'
import WeekNavigation from './learning-blocks/WeekNavigation'
import { useNavigate } from 'react-router-dom'

export default function ProgressPage() {
  const { week, today, changeWeek, timeZone } = useWeeklyPlanPreview()
  const navigate = useNavigate()
  return <section className="progress-content" aria-labelledby="progress-title">
    <h2 id="progress-title">Fortschritt</h2>
    <WeekNavigation week={week} today={today} onWeekChange={changeWeek} label="Auswertungswoche" />
    <p>{displayDate(week)}–{displayDate(addDays(week, 6))}</p>
    <WeeklyReview week={week} onWeekChange={changeWeek} timeZone={timeZone} onOpenCalendar={next => { changeWeek(next); navigate('/timetable/calendar') }} />
    <details><summary>Lernhistorie und Korrekturen</summary><SessionHistory timeZone={timeZone} /></details>
  </section>
}
