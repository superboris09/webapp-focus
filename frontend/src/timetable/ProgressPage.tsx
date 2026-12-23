import WeeklyReview from './review/WeeklyReview'
import SessionHistory from './sessions/SessionHistory'
import { useWeeklyPlanPreview } from './planning/WeeklyPlanPreviewProvider'
import { addDays, displayDate } from './learning-blocks/calendar'
import WeekNavigation from './learning-blocks/WeekNavigation'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { progressView, progressViews, type ProgressView } from './review/progressNavigation'
import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'

export default function ProgressPage() {
  const { t } = useI18n()
  const { week, today, changeWeek, timeZone } = useWeeklyPlanPreview()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const view = progressView(params.get('view'))
  const previousView = useRef(view)
  useEffect(() => {
    if (previousView.current !== view && view !== 'feedback') document.getElementById('progress-title')?.focus()
    previousView.current = view
  }, [view])
  const labels: Record<ProgressView, string> = { overview: t('timetable.progressPage.overview'), feedback: t('timetable.progressPage.feedback'), review: t('timetable.progressPage.review'), history: t('timetable.progressPage.history') }
  return <section className="progress-content" aria-labelledby="progress-title">
    <h2 id="progress-title" tabIndex={-1}>{view === 'overview' ? t('timetable.progress') : labels[view]}</h2>
    <nav className="progress-navigation" aria-label={t('timetable.progressPage.views')}>{progressViews.map(item =>
      <Link key={item} to={`/timetable/progress?view=${item}`} aria-current={view === item ? 'page' : undefined}>{labels[item]}</Link>)}</nav>
    {(view === 'overview' || view === 'review') && <>
      <WeekNavigation week={week} today={today} onWeekChange={changeWeek} label={t('timetable.progressPage.evaluationWeek')} />
      <p>{displayDate(week)}–{displayDate(addDays(week, 6))}</p>
    </>}
    {view === 'history' ? <SessionHistory heading={false} timeZone={timeZone} /> : <WeeklyReview key={view} view={view} compact week={week} onWeekChange={changeWeek} timeZone={timeZone}
      onCloseFeedback={() => setParams({ view: 'overview' })} onOpenCalendar={next => { changeWeek(next); navigate('/timetable/calendar') }} />}
  </section>
}
