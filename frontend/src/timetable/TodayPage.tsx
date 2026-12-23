import { Link } from 'react-router-dom'
import { useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { useModules } from '../modules/useModules'
import { useSessionActivities, useSessionInstant, browserTimeZone } from './sessions/useSessionActivities'
import { useWeeklyPlanPreview } from './planning/WeeklyPlanPreviewProvider'
import { useAdaptiveReschedule } from './planning/adaptive/useAdaptiveReschedule'
import { adaptiveNotice } from './planning/adaptive/notice'
import { selectedWeek } from './planning/preview'
import { sessionStatus } from './sessions/selectors'
import { statusLabels } from './sessions/editor'
import SessionForm from './sessions/SessionForm'
import { displayDate } from './learning-blocks/calendar'
import type { LearningBlock } from './learning-blocks/types'
import type { StudySession } from './sessions/types'
import './sessions/sessions.css'
import FeedbackMessage from './ui/FeedbackMessage'
import CompactList from './ui/CompactList'
import PlanningFlashcards from '../flashcards/PlanningFlashcards'

export function todayOverview(blocks: readonly LearningBlock[], sessions: readonly StudySession[], today: string, now: string, timeZone: string) {
  const entries = blocks.map(block => {
    try { return { block, status: sessionStatus(block, sessions, now, timeZone) } }
    catch { return { block, status: null } }
  }).sort((a, b) => a.block.date.localeCompare(b.block.date) || a.block.startTime.localeCompare(b.block.startTime) || a.block.id.localeCompare(b.block.id))
  return {
    today: entries.filter(entry => entry.block.date === today),
    next: entries.find(entry => entry.status === 'in-progress') ?? entries.find(entry => entry.status === 'planned'),
    missing: entries.filter(entry => entry.status === 'feedback-open'),
    minutes: sessions.flatMap(session => session.allocations).filter(part => part.date === today).reduce((sum, part) => sum + part.minutes, 0),
  }
}

export default function TodayPage() {
  const { t, language } = useI18n()
  const activity = useSessionActivities()
  const { modules } = useModules()
  const { today, timeZone, changeWeek } = useWeeklyPlanPreview()
  const adaptive = useAdaptiveReschedule(selectedWeek(today))
  const notice = useMemo(() => adaptiveNotice(adaptive.analysis), [adaptive.analysis, language])
  const now = useSessionInstant(undefined, 'minute')
  // A just-saved session can be newer than this minute's clock tick.
  const evaluationInstant = activity.document?.updatedAt && activity.document.updatedAt > now ? activity.document.updatedAt : now
  const overview = useMemo(() => todayOverview(activity.document?.blocks ?? [], activity.document?.sessions ?? [], today, evaluationInstant, timeZone ?? browserTimeZone()), [activity.document, today, evaluationInstant, timeZone])
  const [editing, setEditing] = useState<LearningBlock | null>(null)
  const [success, setSuccess] = useState('')
  const trigger = useRef<HTMLButtonElement | null>(null)
  function close(saved = false) {
    setEditing(null)
    if (saved) setSuccess(t('timetable.todayPage.saved'))
    requestAnimationFrame(() => trigger.current?.focus())
  }
  function calendar() { changeWeek(selectedWeek(today)) }
  return <section className="today-view" aria-labelledby="today-title">
    <h2 id="today-title">{t('timetable.todayPage.title', { date: displayDate(today) })}</h2>
    {activity.error && <p role="alert">{activity.error.message} <button onClick={() => { void activity.store.reload().catch(() => undefined) }}>{t('timetable.todayPage.reload')}</button></p>}
    {!activity.hasLoaded ? <p role="status">{t('timetable.todayPage.loading')}</p> : <>
      <div className="today-next" aria-label={t('timetable.todayPage.nextAria')}>
        <h3>{overview.next?.status === 'in-progress' ? t('timetable.todayPage.nowPlanned') : t('timetable.todayPage.nextSession')}</h3>
        {overview.next ? <>
          <p><strong>{modules.find(module => module.id === overview.next!.block.moduleId)?.name ?? t('timetable.deletedModule')}</strong> · {displayDate(overview.next.block.date)} · {overview.next.block.startTime}–{overview.next.block.endTime}</p>
          {overview.next.block.goal && <p>{overview.next.block.goal}</p>}
          <Link className="module-button" to="/timer">{t('timetable.todayPage.startLearning')}</Link>
          <PlanningFlashcards moduleId={overview.next.block.moduleId} timeZone={timeZone} />
          <details className="today-extra"><summary>{t('timetable.todayPage.timerAndFeedback')}</summary><p>{t('timetable.todayPage.timerHint')}</p></details>
        </> : <><p>{t('timetable.todayPage.nonePlanned')}</p><Link className="module-button" to="/timetable/calendar" onClick={calendar}>{t('timetable.todayPage.planSession')}</Link></>}
      </div>
      {(adaptive.relevant || adaptive.analysisError) && <aside className="today-notice" aria-label={t('timetable.todayPage.noticeAria')}>
        <p><strong>{adaptive.analysisError ? t('timetable.todayPage.planCheckFailed') : notice.title}</strong></p>
        {adaptive.analysisError && <p>{adaptive.analysisError}</p>}
        {' '}{notice.kind === 'changes' ? <Link to="/timetable/calendar" onClick={calendar}>{t('timetable.todayPage.reviewAdjustment')}</Link>
          : <><p>{t('timetable.todayPage.noCalendarChange')}</p><Link to="/timetable/settings">{t('timetable.todayPage.reviewTimes')}</Link></>}
      </aside>}

      <p>{t('timetable.todayPage.studiedToday')} <strong>{t('timetable.todayPage.minutesStrong', { count: overview.minutes })}</strong></p>
      {overview.missing.length > 0 && <FeedbackMessage kind="warning" title={t('timetable.todayPage.feedbackOpenTitle')}>
        <p>{t('timetable.todayPage.waiting', { count: overview.missing.length })} {t('timetable.todayPage.waitingRest')} <Link to="/timetable/progress?view=feedback" onClick={calendar}>{t('timetable.todayPage.editFeedback')}</Link></p>
      </FeedbackMessage>}
      <h3>{t('timetable.todayPage.tasksToday')}</h3>
      {!overview.today.length && <p>{t('timetable.todayPage.noBlocks')}</p>}
      {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
      {overview.today.length > 0 && <CompactList items={overview.today} label={t('timetable.todayPage.todayTasks')} className="today-blocks" disabled={!!editing} renderItem={({ block, status }) => <li key={block.id}>
        <strong>{modules.find(module => module.id === block.moduleId)?.name ?? t('timetable.deletedModule')}</strong>
        <span>{block.startTime}–{block.endTime} · {status ? statusLabels[status] : t('timetable.checkTimes')}</span>
        {block.goal && <p>{block.goal}</p>}
        <button disabled={!!editing || activity.isLoading || activity.isSaving} onClick={event => { trigger.current = event.currentTarget; setSuccess(''); setEditing(block) }}>{activity.document?.sessions.some(session => session.kind === 'planned' && session.planned.blockId === block.id) ? t('timetable.todayPage.correctFeedback') : t('timetable.todayPage.recordFeedback')}</button>
        {editing?.id === block.id && <SessionForm key={editing.id} block={editing} existing={activity.document?.sessions.find(session => session.kind === 'planned' && session.planned.blockId === editing.id)} timeZone={timeZone} onSaved={() => close(true)} onCancel={() => close()} />}
      </li>} />}
    </>}
    <PlanningFlashcards timeZone={timeZone} />
  </section>
}
