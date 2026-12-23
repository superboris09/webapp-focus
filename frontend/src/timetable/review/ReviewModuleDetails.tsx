import { useId, useState } from 'react'
import { useI18n } from '../../i18n'
import type { weeklyReport } from './report'
import { understandingLabel } from '../sessions/editor'

type ModuleReport = ReturnType<typeof weeklyReport>['modules'][number]
export function ReviewModuleDetails({ module }: { module: ModuleReport }) {
  const { t } = useI18n()
  return <>
      <dl><dt>{t('timetable.review.documentedGoal')}</dt><dd>{module.originalTargetMinutes === null ? t('timetable.review.noGoalHeld') : t('timetable.review.minutes', { count: module.originalTargetMinutes })}</dd>
        {module.incomingMinutes > 0 && <><dt>{t('timetable.review.incoming')}</dt><dd>{t('timetable.review.incomingKept', { count: module.incomingMinutes })}</dd></>}
        <dt>{t('timetable.review.actual')}</dt><dd>{t('timetable.review.minutes', { count: module.confirmedActualMinutes })}{module.percentage === null ? '' : t('timetable.review.percent', { value: module.percentage })}</dd>
        <dt>{t('timetable.review.feedback')}</dt><dd>{t('timetable.review.feedbackCounts', { completed: module.completedSessionCount, partial: module.partialSessionCount, skipped: module.skippedSessionCount, changed: module.changedSessionCount, spontaneous: module.spontaneousCount })}</dd>
        <dt>{t('timetable.review.stillUnknown')}</dt><dd>{t('timetable.review.missingCount', { count: module.missingFeedbackCount })}</dd></dl>
      {module.openAcademicGoals.length > 0 && <><strong>{t('timetable.review.academicOpen')}</strong><ul>{module.openAcademicGoals.map((goal, index) => <li key={index}>{goal.goal}</li>)}</ul></>}
      {module.understanding.length > 0 ? <><strong>{t('timetable.review.selfRatings')}</strong><ul>{module.understanding.map((feedback, index) => <li key={index}>{understandingLabel(feedback.value)}{feedback.note ? ` · ${feedback.note}` : ''}</li>)}</ul></> : <p>{t('timetable.review.noUnderstanding')}</p>}
      {module.inconsistentFeedbackCount > 0 && <p>{t('timetable.review.inconsistent')}</p>}
      {module.calendarUncertainMinutes > 0 && <p>{t('timetable.review.uncertainZone')}</p>}
      {module.transferredMinutes > 0 && <p>{t('timetable.review.transferred', { count: module.transferredMinutes })}</p>}
      {module.transferBasisChanged && <p>{t('timetable.review.transferChanged')}</p>}
  </>
}

export default function ReviewModuleBrowser({ modules }: { modules: readonly ModuleReport[] }) {
  const { t } = useI18n()
  const id = useId()
  const [selectedId, setSelectedId] = useState(modules[0]?.moduleId ?? '')
  const selected = modules.find(module => module.moduleId === selectedId) ?? modules[0]
  return <section className="review-module-browser" aria-label={t('timetable.review.statsAria')}>
    <label htmlFor={id}>{t('timetable.review.viewStats')}</label>
    <select id={id} value={selected?.moduleId ?? ''} onChange={event => setSelectedId(event.target.value)}>
      {modules.map(module => <option key={module.moduleId} value={module.moduleId}>{module.name}</option>)}
    </select>
    {selected ? <details key={selected.moduleId}><summary>{t('timetable.review.detailed', { name: selected.name })}</summary><ReviewModuleDetails module={selected} /></details> : <p>{t('timetable.review.noStats')}</p>}
  </section>
}
