import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../i18n'
import { displayDate } from '../../learning-blocks/calendar'
import ProposalBlockEditor from '../ProposalBlockEditor'
import { hours } from '../PlanPreviewPanel'
import type { useAdaptiveReschedule } from './useAdaptiveReschedule'
import './adaptive.css'
import { adaptiveNotice } from './notice'
import FeedbackMessage from '../../ui/FeedbackMessage'

export default function AdaptivePanel({ controller, onOpen }: { controller: ReturnType<typeof useAdaptiveReschedule>; onOpen: () => void }) {
  const { t, formatNumber } = useI18n()
  const { active, analysis, relevant, busy, stale, editing, modules } = controller
  const heading = useRef<HTMLHeadingElement>(null)
  const main = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (active) heading.current?.focus() }, [active?.operationId])
  const selected = active?.changes.find(change => change.kind !== 'remove' && change.after.proposalId === editing)
  const name = (id: string) => modules.find(module => module.id === id)?.name ?? t('timetable.deletedModule')
  const time = (block: { date: string; startTime: string; endTime: string }) => `${displayDate(block.date)} · ${block.startTime}–${block.endTime}`
  const plan = active ?? analysis
  const notice = adaptiveNotice(plan)
  return <>
    {controller.analysisError && <FeedbackMessage kind="error">{t('timetable.adaptive.checkFailed', { error: controller.analysisError })}</FeedbackMessage>}
    {controller.success && <FeedbackMessage kind="success">{controller.success}</FeedbackMessage>}
    {controller.ready && !active && notice.kind === 'none' && <p className="session-hint">{t('timetable.adaptive.none')}</p>}
    {(relevant || notice.kind === 'feedback') && plan && <section className="plan-preview adaptive-panel" aria-labelledby="adaptive-title">
      <h2 id="adaptive-title" ref={heading} tabIndex={-1}>{active ? t('timetable.adaptive.adjustTitle') : notice.title}</h2>
      {!active ? <>
        {notice.kind === 'changes' ? <><p>{t('timetable.adaptive.changesPossible', { count: plan.changes.length })}</p>
          <button ref={main} type="button" disabled={busy || !controller.ready} onClick={onOpen}>{t('timetable.adaptive.viewProposal')}</button></> : <>
          {notice.kind === 'shortfall' && <p>{t('timetable.adaptive.hoursUnplanned', { hours: hours(plan.plan.unplannedMinutes) })} <Link to="/timetable/settings">{t('timetable.adaptive.reviewTimes')}</Link></p>}
          {notice.kind === 'conflict' && <><p>{t('timetable.adaptive.notMoved')}</p><ul>{plan.protectedConflicts.map((message, index) => <li key={index}>{message}</li>)}</ul></>}
          {notice.missingFeedback > 0 && <p>{t('timetable.adaptive.feedbackOpen', { count: notice.missingFeedback })} <Link to="/timetable/progress?view=feedback">{t('timetable.adaptive.addFeedback')}</Link></p>}
          {plan.openGoals.length > 0 && <details><summary>{t('timetable.adaptive.openGoals')}</summary><ul>{plan.openGoals.map((goal, index) => <li key={index}>{name(goal.moduleId)}: {goal.goal} · {goal.reason}</li>)}</ul></details>}
        </>}
      </> : <>
        <p>{t('timetable.adaptive.reviewChanges')}</p>
        {stale && <p role="alert" className="module-error">{t('timetable.adaptive.stale')}</p>}
        {controller.error && <p role="alert" className="module-error">{controller.error} {t('timetable.adaptive.kept')}</p>}
        {editing && selected && selected.kind !== 'remove' && <ProposalBlockEditor key={selected.after.proposalId} block={selected.after} modules={modules} disabled={busy || stale}
          onApply={input => controller.edit(selected.after.proposalId, input)} onCancel={() => controller.setEditing(null)} />}
        <div className="module-actions">
          {stale ? <button type="button" disabled={busy || !controller.ready} onClick={controller.open}>{t('timetable.adaptive.recalculate')}</button>
            : <button type="button" disabled={busy || !!editing || !active.changes.length || !controller.ready} onClick={() => { void controller.accept() }}>{busy ? t('timetable.adaptive.checking') : t('timetable.adaptive.accept')}</button>}
          <button type="button" disabled={busy} onClick={() => { controller.discard(); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.plan-preview button')?.focus()) }}>{t('timetable.adaptive.discard')}</button>
        </div>
        {!active.changes.length && <p>{t('timetable.adaptive.noChange')}</p>}
        <ol className="adaptive-changes">{active.changes.map((change, index) => <li key={change.kind === 'add' ? change.after.proposalId : change.before.id}>
          <strong>{change.kind === 'add' ? t('timetable.adaptive.added') : change.kind === 'remove' ? t('timetable.adaptive.removed') : t('timetable.adaptive.moved')}: {name(change.kind === 'remove' ? change.before.moduleId : change.after.moduleId)}</strong>
          {change.kind !== 'add' && <p>{t('timetable.adaptive.previously', { time: time(change.before) })}</p>}{change.kind !== 'remove' && <p>{t('timetable.adaptive.proposal', { time: time(change.after) })}{change.after.goal ? t('timetable.adaptive.goal', { goal: change.after.goal }) : ''}</p>}
          <p>{change.reason}</p>
          <div className="module-actions">{change.kind !== 'remove' && <button type="button" disabled={busy || stale || !!editing} onClick={() => controller.setEditing(change.after.proposalId)}>{t('timetable.adaptive.edit')}</button>}
            <button type="button" disabled={busy || stale || !!editing} onClick={() => controller.omit(index)}>{t('timetable.adaptive.omit')}</button></div>
        </li>)}</ol>
        <details><summary>{t('timetable.adaptive.unchanged', { count: active.unchangedIds.filter(id => active.input.existingBlocks.some(block => block.id === id && block.date >= active.plan.weekStart && block.date <= active.plan.weekEnd)).length })}</summary>
          <ul>{active.input.existingBlocks.filter(block => active.unchangedIds.includes(block.id) && block.date >= active.plan.weekStart && block.date <= active.plan.weekEnd).map(block => <li key={block.id}>{name(block.moduleId)} · {time(block)}{block.goal ? ` · ${block.goal}` : ''}</li>)}</ul>
        </details>
        <details><summary>{t('timetable.adaptive.balance')}</summary>
        <div className="plan-preview-table" tabIndex={0} role="region" aria-label={t('timetable.adaptive.balanceAria')}><table role="table">
          <caption>{t('timetable.adaptive.minutesCaption')}</caption><thead><tr>{[t('timetable.adaptive.module'), t('timetable.adaptive.weeklyGoal'), t('timetable.adaptive.actual'), t('timetable.adaptive.reserved'), t('timetable.adaptive.proposalCol'), t('timetable.adaptive.unplanned'), t('timetable.adaptive.remaining')].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{active.plan.modules.map(module => <tr key={module.moduleId}><th scope="row">{module.name}</th><td data-label={t('timetable.adaptive.weeklyGoal')}>{module.weeklyGoalMinutes ?? (module.demandSource === 'unknown' ? t('timetable.adaptive.unknown') : module.requestedMinutes)}</td>
            <td data-label={t('timetable.adaptive.actual')}>{module.actualMinutes ?? 0}</td><td data-label={t('timetable.adaptive.reserved')}>{formatNumber(module.futureReservedMinutes ?? 0, { maximumFractionDigits: 1 })}</td><td data-label={t('timetable.adaptive.proposalCol')}>{module.proposedMinutes}</td><td data-label={t('timetable.adaptive.unplanned')}>{module.unplannedMinutes}</td><td data-label={t('timetable.adaptive.remaining')}>{module.remainingTotalMinutes ?? t('timetable.adaptive.unknown')}</td></tr>)}</tbody>
        </table></div>
        {active.plan.unplannedMinutes > 0 && <div role="status"><p>{t('timetable.adaptive.cannotSchedule', { hours: hours(active.plan.unplannedMinutes) })}</p>
          <p>{t('timetable.adaptive.reduceOrCheck')} <Link to="/timetable/settings">{t('timetable.adaptive.settings')}</Link>{t('timetable.adaptive.decide')}</p></div>}
        {active.protectedConflicts.length > 0 && <ul>{active.protectedConflicts.map((message, index) => <li key={index}>{message}</li>)}</ul>}
        {active.openGoals.length > 0 && <details><summary>{t('timetable.adaptive.academicOpen')}</summary><ul>{active.openGoals.map((goal, index) => <li key={index}>{name(goal.moduleId)}: {goal.goal} · {goal.reason}</li>)}</ul><p>{t('timetable.adaptive.timeNotUnderstanding')}</p></details>}
        {active.plan.warnings.length > 0 && <details><summary>{t('timetable.adaptive.moreWarnings')}</summary><ul>{active.plan.warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul></details>}
        </details>
      </>}
    </section>}
  </>
}
