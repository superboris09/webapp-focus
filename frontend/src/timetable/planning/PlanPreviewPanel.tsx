import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { displayDate } from '../learning-blocks/calendar'
import type { PlanPreview } from './preview'
import { toMinutes } from './engine/intervals'
import FeedbackMessage from '../ui/FeedbackMessage'
import { formatNumber } from '../../i18n'
import { t } from '../../i18n/translate'

export function hours(minutes: number): string { return formatNumber(minutes / 60, { maximumFractionDigits: 2 }) }
function hourLabel(minutes: number): string { return minutes === 60 ? t('timetable.hours', { count: 1 }) : t('timetable.hours', { count: Number((minutes / 60).toFixed(2)) }) }
export function savedPreviewMinutes(preview: PlanPreview): number {
  return preview.input.existingBlocks.filter(block => block.date >= preview.plan.weekStart && block.date <= preview.plan.weekEnd)
    .reduce((sum, block) => sum + toMinutes(block.endTime) - toMinutes(block.startTime), 0)
}

export default function PlanPreviewPanel({ week, preview, stale, busy, reasons, error, otherWeekPreview, onGenerate, onDiscard, onReload, accepting = false, success = '', onAccept, editing = false }: {
  week: string; preview: PlanPreview | null; stale: boolean; busy: boolean; reasons: string[]; error: string; otherWeekPreview: boolean
  onGenerate: () => void; onDiscard: () => void; onReload: () => void
  accepting?: boolean; success?: string; onAccept?: () => void; editing?: boolean
}) {
  const { t, formatNumber } = useI18n()
  return <section className="plan-preview" aria-labelledby="plan-preview-title">
    <h2 id="plan-preview-title" tabIndex={-1}>{t('timetable.planning.previewTitle')}</h2>
    <p>{t('timetable.planning.previewIntro', { date: displayDate(week) })}</p>
    {reasons.length > 0 && <div className="plan-preview-notice" role="status"><ul>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
    {error && <FeedbackMessage kind="error">{error} {t('timetable.planning.previewKept')}</FeedbackMessage>}
    {stale && preview && <p className="module-error" role="alert"><strong>{t('timetable.planning.staleTitle')}</strong> {t('timetable.planning.staleBody')}</p>}
    {busy && <p role="status">{accepting ? t('timetable.planning.accepting') : t('timetable.planning.preparing')}</p>}
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {editing && <p role="status">{t('timetable.planning.applyEditFirst')}</p>}
    {otherWeekPreview && <p>{t('timetable.planning.otherWeek')}</p>}
    <div className="module-actions">
      {!preview && <button type="button" disabled={busy || reasons.length > 0} onClick={onGenerate}>{otherWeekPreview ? t('timetable.planning.recreate') : t('timetable.planning.create')}</button>}
      {preview && <button type="button" disabled={busy || editing || stale || reasons.length > 0 || !preview.plan.blocks.length || !onAccept} onClick={onAccept}>{accepting ? t('timetable.planning.acceptingShort') : t('timetable.planning.accept')}</button>}
      {preview && stale && <button type="button" disabled={busy || reasons.length > 0} onClick={onGenerate}>{t('timetable.planning.recreate')}</button>}
    </div>
    <details className="preview-options"><summary>{t('timetable.planning.options')}</summary>
      <Link to="/timetable/settings">{t('timetable.planning.editSettings')}</Link>
      <div className="module-actions">
        {preview && !stale && <button type="button" className="preview-secondary" disabled={busy || reasons.length > 0} onClick={onGenerate}>{t('timetable.planning.recreate')}</button>}
        {(preview || otherWeekPreview) && <button type="button" disabled={busy} className="preview-secondary" onClick={onDiscard}>{t('timetable.planning.discardAll')}</button>}
        <button type="button" className="preview-secondary" disabled={busy} onClick={onReload}>{t('timetable.planning.reloadData')}</button>
      </div>
    </details>
    {preview && <>
      <p role="status">{t('timetable.planning.summary', { saved: hourLabel(savedPreviewMinutes(preview)), proposed: hourLabel(preview.plan.proposedMinutes), open: hourLabel(preview.plan.unplannedMinutes) })}</p>
      {!preview.plan.blocks.length && <p>{t('timetable.planning.noneProposed')}</p>}
      {preview.plan.warnings.length > 0 && <div className="plan-preview-notice"><h3>{t('timetable.planning.warnings')}</h3><ul>{preview.plan.warnings.map((warning, index) => <li key={`${warning.code}/${index}`}>{warning.message}</li>)}</ul></div>}
      {preview.plan.bottlenecks.length > 0 && <div className="plan-preview-notice" role="status"><h3>{t('timetable.planning.incomplete')}</h3>
        <ul>{preview.plan.bottlenecks.map((item, index) => <li key={index}><strong>{item.kind === 'capacity' ? t('timetable.planning.capacity') : item.kind === 'constraints' ? t('timetable.planning.constraints') : t('timetable.planning.heuristic')}:</strong> {item.message}</li>)}</ul>
      </div>}
      <details><summary>{t('timetable.planning.details')}</summary>
      <p>{t('timetable.planning.profileZone', { zone: preview.plan.timeZone, rules: preview.plan.rulesVersion, edited: preview.edited ? t('timetable.planning.edited') : '' })}</p>
      <p>{t('timetable.planning.recreateReplaces')}</p>
      <div className="plan-preview-table" tabIndex={0} role="region" aria-label={t('timetable.planning.details')}><table role="table">
        <caption>{t('timetable.planning.hoursTable')}</caption><thead><tr><th scope="col">{t('timetable.planning.module')}</th><th scope="col">{t('timetable.planning.weeklyNeed')}</th><th scope="col">{t('timetable.planning.actual')}</th><th scope="col">{t('timetable.planning.reserved')}</th><th scope="col">{t('timetable.planning.proposal')}</th><th scope="col">{t('timetable.planning.open')}</th></tr></thead>
        <tbody>{preview.plan.modules.map(module => <tr key={module.moduleId}><th scope="row">{module.name}</th>
          <td data-label={t('timetable.planning.weeklyNeed')}>{module.demandSource === 'unknown' ? t('timetable.planning.unknown') : hours(module.requestedMinutes)}</td><td data-label={t('timetable.planning.actual')}>{hours(module.actualMinutes ?? 0)}</td><td data-label={t('timetable.planning.reserved')}>{hours(module.futureReservedMinutes ?? module.existingMinutes)}</td><td data-label={t('timetable.planning.proposal')}>{hours(module.proposedMinutes)}</td><td data-label={t('timetable.planning.open')}>{hours(module.unplannedMinutes)}</td></tr>)}</tbody>
      </table></div>
      <details><summary>{t('timetable.planning.whyPriority')}</summary>{preview.plan.modules.map(module => <section key={module.moduleId}>
        <h3>{t('timetable.planning.priority', { name: module.name, score: formatNumber(module.priority.score, { maximumFractionDigits: 1 }) })}</h3>
        <ul>{module.priority.components.map(part => <li key={part.factor}>{t('timetable.planning.points', { explanation: part.explanation, points: formatNumber(part.points, { maximumFractionDigits: 1 }) })}</li>)}</ul>
      </section>)}</details>
      </details>
    </>}
  </section>
}
