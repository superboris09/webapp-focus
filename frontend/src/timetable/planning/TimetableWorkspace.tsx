import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { WeekCalendar } from '../learning-blocks/WeekCalendar'
import { addDays, displayDate } from '../learning-blocks/calendar'
import type { LearningBlockInput } from '../learning-blocks/types'
import { useWeeklyPlanPreview } from './WeeklyPlanPreviewProvider'
import PlanPreviewPanel from './PlanPreviewPanel'
import ProposalBlockEditor from './ProposalBlockEditor'
import './preview.css'
import { Link } from 'react-router-dom'
import { useAdaptiveReschedule } from './adaptive/useAdaptiveReschedule'
import AdaptivePanel from './adaptive/AdaptivePanel'
import { adaptiveNotice } from './adaptive/notice'
import FeedbackMessage from '../ui/FeedbackMessage'
import { usePlanningSettings } from './WeeklyPlanningProvider'


export function TimetableWorkspace() {
  const { t, language } = useI18n()
  const controller = useWeeklyPlanPreview()
  const planningState = usePlanningSettings()
  const { week, active, preview, today, timeZone, commitments, stale, reasons, editingBlocked, generating, accepting, success, error, modules } = controller
  const adaptive = useAdaptiveReschedule(week)
  const notice = useMemo(() => adaptiveNotice(adaptive.analysis), [adaptive.analysis, language])
  const adaptiveAction = !!adaptive.active || adaptive.relevant && notice.kind === 'changes'
  const planError = error || adaptive.error || adaptive.analysisError || planningState.error?.message
  const historicalWeek = addDays(week, 6) < today
  const [selected, setSelected] = useState<{ id: string; mode: 'details' | 'edit' } | null>(null)
  const generationButton = useRef<HTMLDetailsElement>(null)
  const chosen = active?.plan.blocks.find(block => block.proposalId === selected?.id)
  function closeProposal() {
    setSelected(null)
    requestAnimationFrame(() => {
      const entry = Array.from(window.document.querySelectorAll<HTMLButtonElement>('.week-proposal')).find(button => button.dataset.proposalId === selected?.id)
      const fallback = generationButton.current?.querySelector<HTMLButtonElement>('button')
      ;(entry ?? fallback)?.focus({ preventScroll: true })
    })
  }
  async function generate() {
    await controller.generate()
    setSelected(null)
    showPlanning()
  }
  function showPlanning() {
    if (generationButton.current) generationButton.current.open = true
    requestAnimationFrame(() => {
      const panel = generationButton.current
      const heading = panel?.querySelector<HTMLElement>(adaptiveAction ? '#adaptive-title' : '#plan-preview-title') ?? panel?.querySelector<HTMLElement>('h2')
      heading?.focus()
      panel?.scrollIntoView({ block: 'nearest' })
    })
  }
  function apply(input: LearningBlockInput) {
    controller.apply(selected!.id, input)
    setSelected({ id: selected!.id, mode: 'details' })
  }
  function remove() {
    try { controller.remove(selected!.id); closeProposal() }
    catch (cause) { controller.setError(cause instanceof Error ? cause.message : t('timetable.planning.workspaceRemoveFailed')) }
  }
  return <>
    <WeekCalendar week={week} onWeekChange={date => { controller.changeWeek(date); setSelected(null) }} today={today} timeZone={timeZone} commitments={commitments}
      planningNotice={<>
        {planError ? <FeedbackMessage kind="error">{planError} {historicalWeek ? <Link to="/timetable/settings">{t('timetable.planning.checkSettings')}</Link> : <button type="button" onClick={showPlanning}>{t('timetable.planning.openDetails')}</button>}</FeedbackMessage>
          : historicalWeek ? null
          : (adaptive.active ? adaptive.stale : !!active && stale) ? <p role="status">{t('timetable.planning.staleShort')} <button type="button" onClick={showPlanning}>{t('timetable.planning.recheck')}</button></p>
          : (active || adaptive.active) ? <p className="calendar-preview-status" role="status">{t('timetable.planning.unsavedProposal')}</p>
          : adaptive.relevant && notice.kind !== 'changes' && <p className="calendar-shortfall">{notice.title} <button type="button" onClick={showPlanning}>{t('timetable.planning.checkNotices')}</button></p>}
      </>}
      toolbar={historicalWeek ? <Link to="/timetable/progress?view=review">{t('timetable.planning.openReview')}</Link> : <button type="button" aria-controls="calendar-planning"
        disabled={generating || accepting || adaptive.busy || selected?.mode === 'edit'} onClick={() => {
          showPlanning()
          if (adaptiveAction) { if (!adaptive.active) { controller.discard(); setSelected(null); adaptive.open() } }
          else if (!active && !reasons.length) { void generate() }
        }}>{generating ? t('timetable.planning.preparingPlan') : adaptive.active ? t('timetable.planning.reviewAdjustment') : adaptiveAction ? t('timetable.planning.viewProposal') : active ? t('timetable.planning.reviewPreview') : t('timetable.planning.createWeek')}</button>}
      proposals={historicalWeek ? [] : adaptive.active ? adaptive.proposals : active?.plan.blocks ?? []} proposalStale={adaptive.active ? adaptive.stale : !!active && (stale || reasons.length > 0)} adaptiveLabels={historicalWeek ? {} : adaptive.labels}
      onProposalOpen={id => {
        if (generationButton.current) generationButton.current.open = true
        if (adaptive.active) adaptive.setEditing(id)
        else { setSelected({ id, mode: 'details' }); controller.setError('') }
      }} onStoredEntryOpen={() => setSelected(null)} />
    {!historicalWeek && <details id="calendar-planning" className="calendar-planning" ref={generationButton}
      open={!!active || !!adaptive.active || !!planError || !!success || !!adaptive.success || undefined}>
      <summary>{t('timetable.planning.detailsSummary')}{adaptiveAction ? t('timetable.planning.adjustmentAvailable') : ''}</summary>
      <AdaptivePanel controller={adaptive} onOpen={() => { controller.discard(); setSelected(null); adaptive.open() }} />
      {!adaptiveAction && <PlanPreviewPanel week={week} preview={active} stale={stale} busy={generating || accepting} accepting={accepting} success={success} reasons={reasons} error={error}
        editing={selected?.mode === 'edit'} onAccept={() => { void controller.accept().then(accepted => { if (accepted) setSelected(null) }) }}
        otherWeekPreview={!!preview && !active} onGenerate={() => { void generate() }} onReload={() => { void controller.reload() }}
        onDiscard={() => { controller.discard(); setSelected(null) }} />}
    </details>}
    {!historicalWeek && selected?.mode === 'edit' && chosen && <ProposalBlockEditor key={`${active!.planId}/${chosen.proposalId}`} block={chosen} modules={modules}
      disabled={editingBlocked} onApply={apply} onCancel={closeProposal} />}
    {!historicalWeek && selected?.mode === 'details' && chosen && <ProposalDetails block={chosen} name={active!.plan.modules.find(module => module.moduleId === chosen.moduleId)?.name ?? t('timetable.deletedModule')}
      disabled={editingBlocked} onEdit={() => setSelected({ id: chosen.proposalId, mode: 'edit' })} onRemove={remove} onClose={closeProposal} />}
  </>
}

export function ProposalDetails({ block, name, disabled, onEdit, onRemove, onClose }: {
  block: import('./preview').PreviewBlock; name: string; disabled: boolean; onEdit: () => void; onRemove: () => void; onClose: () => void
}) {
  const { t } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [block.proposalId])
  return <section className="learning-block-panel" aria-labelledby="proposal-details-title">
    <h3 id="proposal-details-title" ref={heading} tabIndex={-1}>{t('timetable.planning.proposalTitle', { name })}</h3>
    <p>{t('timetable.blocks.timeRange', { date: displayDate(block.date), start: block.startTime, end: block.endTime })}</p><p><strong>{t('timetable.blocks.goal')}</strong> {block.goal || t('timetable.blocks.noGoal')}</p>
    <p>{t('timetable.planning.unsaved')}{disabled ? t('timetable.planning.notEditable') : ''}</p>
    <div className="module-actions"><button type="button" disabled={disabled} onClick={onEdit}>{t('timetable.planning.editProposal')}</button>
      <button type="button" disabled={disabled} onClick={onRemove}>{t('timetable.planning.removeProposal')}</button><button type="button" onClick={onClose}>{t('timetable.blocks.close')}</button></div>
  </section>
}



export default TimetableWorkspace
