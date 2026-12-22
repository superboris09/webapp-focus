import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { useModules } from '../../modules/useModules'
import { usePlanningSettings } from '../planning/WeeklyPlanningProvider'
import { useSessionActivities, browserTimeZone } from '../sessions/useSessionActivities'
import SessionForm from '../sessions/SessionForm'
import { addDays } from '../learning-blocks/calendar'
import { dateInZone } from '../sessions/time'
import { weeklyReport } from './report'
import { captureWeeklyGoals, confirmCarryover, createCarryoverPreview, reviewSourceVersion } from './service'
import WeeklyReviewPanel from './WeeklyReviewPanel'
import type { CarryoverPreview } from './types'
import { canonical } from '../planning/preview'
import './review.css'
import { carryoverStatus } from './carryoverStatus'
import { allMissingFeedback } from './progressPresentation'
import MissingFeedbackList from '../sessions/MissingFeedbackList'
import { Link } from 'react-router-dom'
import ProgressSummary from './ProgressSummary'
import { documentedWeeklyGoal } from './progressPresentation'
import FeedbackFlow from '../sessions/FeedbackFlow'
import type { ProgressView } from './progressNavigation'

export default function WeeklyReview({ week, onWeekChange, timeZone = browserTimeZone(), onOpenCalendar, compact = false, view, onCloseFeedback = () => undefined }: { week: string; onWeekChange: (week: string) => void; timeZone?: string; onOpenCalendar?: (week: string) => void; compact?: boolean; view?: Exclude<ProgressView, 'history'>; onCloseFeedback?: () => void }) {
  const { t, language } = useI18n()
  const modules = useModules(), planning = usePlanningSettings(), activity = useSessionActivities()
  const [instant, setInstant] = useState(() => new Date().toISOString())
  const [preview, setPreview] = useState<CarryoverPreview | null>(null)
  const [error, setError] = useState(''), [success, setSuccess] = useState(''), [missingId, setMissingId] = useState<string | null>(null)
  const pending = useRef(false)
  const feedbackTrigger = useRef<HTMLButtonElement | null>(null)
  const confirmed = useMemo(() => carryoverStatus(activity.document, week), [activity.document, week])
  function closeFeedback(saved = false) {
    setMissingId(null)
    if (saved) setSuccess(t('timetable.review.savedUpdated'))
    requestAnimationFrame(() => (feedbackTrigger.current?.isConnected ? feedbackTrigger.current : document.getElementById('weekly-review-title'))?.focus())
  }
  useEffect(() => {
    const refresh = () => setInstant(new Date().toISOString())
    refresh(); const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [activity.document?.revision])
  useEffect(() => { setPreview(null); setMissingId(null); setError(''); setSuccess('') }, [week])
  const data = { activity: activity.document ?? undefined, modules: [...modules.modules], planning: planning.document! }
  const ready = activity.hasLoaded && modules.hasLoaded && planning.hasLoaded && !!planning.document?.settings.profile && !activity.error && !modules.error && !planning.error
  const busy = activity.isSaving || activity.isLoading || modules.isSaving || modules.isLoading || planning.isSaving || planning.isLoading
  const evaluationInstant = activity.document?.updatedAt && activity.document.updatedAt > instant ? activity.document.updatedAt : instant
  const calculated = useMemo(() => {
    if (!activity.document) return { report: null, recommendation: null, allMissing: [], error: '' }
    try {
      const report = weeklyReport({ weekOf: week, timeZone, planningInstant: evaluationInstant, document: activity.document, modules: modules.modules })
      const recommendation = ready && (!view || view === 'review') ? createCarryoverPreview(data, week, evaluationInstant, 'analysis') : null
      const allMissing = compact || view ? allMissingFeedback({ weekOf: week, timeZone, planningInstant: evaluationInstant, document: activity.document, modules: modules.modules }, report) : []
      return { report, recommendation, allMissing, error: '' }
    } catch (cause) { return { report: null, recommendation: null, allMissing: [], error: cause instanceof Error ? cause.message : t('timetable.review.failed') } }
  }, [week, timeZone, evaluationInstant, activity.document, modules.modules, planning.document, ready, compact, view, language, t])
  const sourceVersion = ready ? reviewSourceVersion(data) : ''
  const stale = !!preview && (preview.sourceVersion !== sourceVersion || preview.sourceWeekStart !== week || canonical(preview.targets) !== canonical(calculated.recommendation?.targets ?? []) || dateInZone(preview.planningInstant, preview.targetTimeZone) !== dateInZone(instant, preview.targetTimeZone))
  const missing = [...(activity.document?.blocks ?? []), ...(activity.document?.archivedBlocks.map(entry => entry.block) ?? [])].find(block => block.id === missingId)
  function open() {
    if (!ready || busy) return
    try { setPreview(createCarryoverPreview(data, week, new Date().toISOString(), crypto.randomUUID())); setError(''); setSuccess('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : t('timetable.review.previewFailed')) }
  }
  async function save(kind: 'reference' | 'carryover') {
    if (pending.current || busy || !ready) return
    pending.current = true; setError('')
    try {
      if (kind === 'reference') { await captureWeeklyGoals(activity.store, week); setSuccess(t('timetable.review.captured')) }
      else if (preview && !stale) {
        const result = await confirmCarryover(activity.store, preview)
        setSuccess(result.alreadyApplied ? t('timetable.review.alreadyConfirmed') : t('timetable.review.confirmedNoCalendar')); setPreview(null)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('timetable.review.saveFailed'))
      setInstant(new Date().toISOString())
      try { await activity.store.reload() } catch { /* Storage errors remain visible. */ }
    } finally { pending.current = false }
  }
  if (!calculated.report) return <section className="weekly-review"><h2>{t('timetable.review.title')}</h2><p role={calculated.error || activity.error ? 'alert' : 'status'}>{calculated.error || activity.error?.message || t('timetable.review.loading')}</p></section>
  if (view === 'overview') {
    const goal = documentedWeeklyGoal(calculated.report)
    const known = calculated.report.modules.filter(module => module.effectiveTargetMinutes !== null)
    return <section className="progress-overview" aria-label={t('timetable.review.weekAria')}>
      <ProgressSummary report={calculated.report} allMissingCount={calculated.allMissing.length} />
      {goal.minutes !== null && <p className="goal-status">{known.every(module => module.achieved === true) ? goal.partial ? t('timetable.review.partialReached') : t('timetable.review.goalsReached') : t('timetable.review.goalsOpen')}</p>}
      <div className="module-actions">
        {calculated.allMissing.length > 0 ? <Link className="module-button" to="/timetable/progress?view=feedback">{t('timetable.review.editOpen', { count: calculated.allMissing.length })}</Link>
          : <Link className="module-button" to="/timetable/calendar">{t('timetable.review.planNext')}</Link>}
      </div>
      <p className="session-hint">{t('timetable.review.goalsHint')}</p>
    </section>
  }
  if (view === 'feedback') return <FeedbackFlow blocks={calculated.allMissing} onClose={onCloseFeedback} />
  function openMissing(id: string) {
    feedbackTrigger.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
    setSuccess(''); setMissingId(id)
  }
  const renderMissingEditor = (id: string) => missing?.id === id && <SessionForm key={missing.id} block={missing}
    timeZone={calculated.allMissing.find(block => block.id === id)?.timeZone ?? calculated.report!.timeZone} onSaved={() => closeFeedback(true)} onCancel={() => closeFeedback()} />
  const selectedIds = new Set(calculated.report.missingBlocks.map(block => block.id))
  const outsideWeek = calculated.allMissing.filter(block => !selectedIds.has(block.id))
  return <>
    <WeeklyReviewPanel focused={view === 'review'} compact={compact} allMissingCount={compact ? calculated.allMissing.length : undefined} renderMissingEditor={renderMissingEditor} feedbackEditing={!!missingId}
      report={calculated.report} recommendation={calculated.recommendation} preview={preview} confirmed={confirmed} busy={busy} ready={ready} stale={stale}
      error={error} success={success} onOpen={open} onConfirm={() => { void save('carryover') }} onCapture={() => { void save('reference') }}
      onDiscard={() => { setPreview(null); setError('') }} onPrevious={() => { onWeekChange(addDays(week, -7)); requestAnimationFrame(() => document.getElementById('weekly-review-title')?.focus()) }} onNext={() => (onOpenCalendar ?? onWeekChange)(confirmed?.receipt.targetWeekStart ?? addDays(week, 7))} onMissing={openMissing} />
    {!view && outsideWeek.length > 0 && <details className="other-feedback"><summary>{t('timetable.review.outsideWeek', { count: outsideWeek.length })}</summary>
      <MissingFeedbackList blocks={outsideWeek} moduleName={id => modules.modules.find(module => module.id === id)?.name ?? t('timetable.deletedModule')} onOpen={openMissing} disabled={busy || !!missingId} renderEditor={renderMissingEditor} />
    </details>}
  </>
}
