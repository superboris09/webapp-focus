import { displayDate } from '../learning-blocks/calendar'
import ReviewModuleBrowser, { ReviewModuleDetails } from './ReviewModuleDetails'
import { Link } from 'react-router-dom'
import { hours } from '../planning/PlanPreviewPanel'
import type { weeklyReport } from './report'
import type { CarryoverPreview, CarryoverRecommendation } from './types'
import type { carryoverStatus } from './carryoverStatus'
import FeedbackMessage from '../ui/FeedbackMessage'
import type { ReactNode } from 'react'
import MissingFeedbackList from '../sessions/MissingFeedbackList'
import ProgressSummary from './ProgressSummary'
import { useI18n } from '../../i18n'

export default function WeeklyReviewPanel({ report, recommendation, preview, busy, ready, stale, error, success, onOpen, onConfirm, onDiscard,
  onCapture, onPrevious, onNext, onMissing, confirmed = null, compact = false, allMissingCount, renderMissingEditor, feedbackEditing = false, focused = false }: {
  report: ReturnType<typeof weeklyReport>; recommendation: CarryoverRecommendation | null; preview: CarryoverPreview | null
  busy: boolean; ready: boolean; stale: boolean; error: string; success: string
  onOpen: () => void; onConfirm: () => void; onDiscard: () => void; onCapture: () => void; onPrevious: () => void; onNext: () => void; onMissing: (id: string) => void
  focused?: boolean
  confirmed?: ReturnType<typeof carryoverStatus>
  compact?: boolean; allMissingCount?: number; renderMissingEditor?: (id: string) => ReactNode; feedbackEditing?: boolean
}) {
  const { t, formatDateTime } = useI18n()
  const name = (id: string) => report.modules.find(module => module.moduleId === id)?.name ?? t('timetable.deletedModule')
  return <section className="weekly-review" aria-labelledby="weekly-review-title">
    {compact ? <><h3 id="weekly-review-title" tabIndex={-1} className="focus-sr-only">{t('timetable.review.title')}</h3><ProgressSummary report={report} allMissingCount={allMissingCount ?? report.missingFeedbackCount} /></> : <>
      <h2 id="weekly-review-title" tabIndex={-1}>{t('timetable.review.title')}</h2>
      <p>{t('timetable.review.weekRange', { start: displayDate(report.weekStart), end: displayDate(report.weekEnd), zone: report.timeZone, state: report.provisional ? t('timetable.review.provisional') : t('timetable.review.completedWeek') })}</p>
      <p><strong>{t('timetable.review.hoursActual', { hours: hours(report.actualMinutes) })}</strong> · {t('timetable.review.goalsReachedCount', { count: report.achievedCount })} · {t('timetable.review.feedbackOpenCount', { count: report.missingFeedbackCount })}</p>
    </>}
    {error && <FeedbackMessage kind="error">{error} {t('timetable.review.dataKept')}</FeedbackMessage>}
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {!compact && !report.snapshot && <FeedbackMessage title={t('timetable.review.noGoalTitle')}>{t('timetable.review.noGoalBody')}</FeedbackMessage>}
    {confirmed && <div className="review-recommendation" aria-label={t('timetable.review.confirmedAria')}>
      <strong className="focus-badge">{t('timetable.review.extraConfirmed')}</strong>
      <p>{t('timetable.review.extraFrom', { minutes: confirmed.minutes, date: displayDate(confirmed.receipt.targetWeekStart) })}</p>
      <p><strong>{t('timetable.review.calendar')} </strong>{confirmed.calendarBlockCount > 0 ? t('timetable.review.laterAccepted', { count: confirmed.calendarBlockCount }) : t('timetable.review.noLater')}</p>
      <button type="button" disabled={busy} onClick={onNext}>{t('timetable.review.openNext')}</button>
    </div>}
    {!report.snapshot && report.state !== 'completed' && <button type="button" disabled={busy || !ready} onClick={onCapture}>{t('timetable.review.captureNow')}</button>}
    {report.state === 'current' && <button type="button" disabled={busy} onClick={onPrevious}>{t('timetable.review.reviewLast')}</button>}
    <details className="review-explanation"><summary>{t('timetable.review.how')}</summary>
      <p>{t('timetable.review.minutesNotAcademic')}</p>
      {!report.snapshot ? <p>{t('timetable.review.noGoalCompare')}</p>
        : <p>{t('timetable.review.capturedAt', { when: formatDateTime(report.snapshot.createdAt, { timeZone: report.timeZone }), during: report.referenceCapturedDuringWeek ? t('timetable.review.duringWeek') : t('timetable.review.capturedEnd') })}</p>}
      {[...new Set(report.warnings)].filter(warning => report.snapshot || !warning.startsWith(t('timetable.review.unknownPrefix'))).map((warning, index) => <p key={index} className="session-hint">{warning}</p>)}
    </details>
    {focused && report.missingFeedbackCount > 0 && <p><Link to="/timetable/progress?view=feedback">{t('timetable.review.openInWeek', { count: report.missingFeedbackCount })}</Link></p>}
    {report.modules.length === 0 && <p>{t('timetable.review.noActivity')}</p>}
    {!focused && report.missingBlocks.length > 0 && <details className="review-missing" open><summary>{t('timetable.review.missingThisWeek', { count: report.missingBlocks.length })}</summary><p>{t('timetable.review.unknownTime')}</p>
      <MissingFeedbackList blocks={report.missingBlocks} moduleName={name} disabled={busy || feedbackEditing} onOpen={onMissing} renderEditor={renderMissingEditor} />
    </details>}
    {focused ? <ReviewModuleBrowser modules={report.modules} /> : <details className="review-module-details"><summary>{t('timetable.review.perModule', { count: report.modules.length })}</summary>
    {report.modules.map(module => <details className="review-module" key={module.moduleId}>
      <summary>{module.name} · {t('timetable.review.minutes', { count: module.confirmedActualMinutes })} · {module.achieved === null ? t('timetable.review.noGoalDoc') : module.achieved ? t('timetable.review.timeReached') : t('timetable.review.minutesOpen', { count: module.openMinutes ?? 0 })}</summary>
      <ReviewModuleDetails module={module} />
    </details>)}
    </details>}

    {recommendation && report.snapshot && report.state === 'completed' && !confirmed && <div className="review-recommendation">
      <h3>{t('timetable.review.nextWeek')}</h3>
      {!preview && recommendation.targets.length > 0 && <><strong className="focus-badge">{t('timetable.review.recommendBadge')}</strong><p>{t('timetable.review.recommendHint')}</p>
        <button type="button" disabled={busy || !ready} onClick={onOpen}>{t('timetable.review.viewNext')}</button></>}
      {preview && <>
        <strong className="focus-badge">{t('timetable.review.previewBadge')}</strong>
        <p><strong>{t('timetable.review.proposalFrom', { date: displayDate(preview.targetWeekStart) })}</strong></p>
        <ul>{preview.targets.map(target => <li key={target.moduleId}>{t('timetable.review.targetLine', { name: name(target.moduleId), base: target.baseTargetMinutes, extra: target.minutes, total: target.baseTargetMinutes + target.minutes, gap: Math.max(0, target.sourceTargetMinutes - target.sourceActualMinutes) })}</li>)}</ul>
        <p>{t('timetable.review.personalKept')}</p>
        {stale && <p role="alert">{t('timetable.review.previewStale')}</p>}
        <div className="module-actions">{stale ? <button type="button" disabled={busy || !ready} onClick={onOpen}>{t('timetable.review.refresh')}</button>
          : <button type="button" disabled={busy || !ready} onClick={onConfirm}>{busy ? t('timetable.review.checking') : t('timetable.review.confirmExtra')}</button>}
          <button type="button" disabled={busy} onClick={onDiscard}>{t('timetable.review.discard')}</button></div>
      </>}
      {recommendation.messages.map((message, index) => <p key={index} className="session-hint">{message}</p>)}
      {success && <button type="button" disabled={busy} onClick={onNext}>{t('timetable.review.openNext')}</button>}
    </div>}
  </section>
}
