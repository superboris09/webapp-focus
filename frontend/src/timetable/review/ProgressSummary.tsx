import { useI18n } from '../../i18n'
import type { weeklyReport } from './report'
import { documentedWeeklyGoal } from './progressPresentation'

export default function ProgressSummary({ report, allMissingCount }: { report: ReturnType<typeof weeklyReport>; allMissingCount: number }) {
  const { t } = useI18n()
  const goal = documentedWeeklyGoal(report)
  return <section className="progress-summary" aria-label={t('timetable.review.summaryAria')}>
    <dl>
      <div><dt>{t('timetable.review.actual')}</dt><dd>{t('timetable.review.minutes', { count: report.actualMinutes })}</dd></div>
      <div><dt>{t('timetable.review.documentedGoal')}</dt><dd>{goal.minutes === null ? t('timetable.review.noGoalSet') : t('timetable.review.minutes', { count: goal.minutes })}</dd>{goal.minutes !== null && goal.partial && <p>{t('timetable.review.partialSum')}</p>}</div>
      <div><dt>{t('timetable.review.openThisWeek')}</dt><dd>{report.missingFeedbackCount}</dd></div>
    </dl>
    <p className="progress-overall-count">{t('timetable.review.openAll')} <strong>{allMissingCount}</strong> {t('timetable.review.allWeeks')}</p>
  </section>
}
