import { useEffect, useRef, useState } from 'react'
import { WeekCalendar } from '../learning-blocks/WeekCalendar'
import { addDays, displayDate } from '../learning-blocks/calendar'
import type { LearningBlockInput } from '../learning-blocks/types'
import { useWeeklyPlanPreview } from './WeeklyPlanPreviewProvider'
import PlanPreviewPanel from './PlanPreviewPanel'
import ProposalBlockEditor from './ProposalBlockEditor'
import './preview.css'
import SessionHistory from '../sessions/SessionHistory'
import { useAdaptiveReschedule } from './adaptive/useAdaptiveReschedule'
import AdaptivePanel from './adaptive/AdaptivePanel'
import WeeklyReview from '../review/WeeklyReview'

export function TimetableWorkspace() {
  const controller = useWeeklyPlanPreview()
  const { week, active, preview, today, timeZone, commitments, stale, reasons, editingBlocked, generating, accepting, success, error, modules } = controller
  const adaptive = useAdaptiveReschedule(week)
  const historicalWeek = addDays(week, 6) < today
  const [selected, setSelected] = useState<{ id: string; mode: 'details' | 'edit' } | null>(null)
  const generationButton = useRef<HTMLDivElement>(null)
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
  }
  function apply(input: LearningBlockInput) {
    controller.apply(selected!.id, input)
    setSelected({ id: selected!.id, mode: 'details' })
  }
  function remove() {
    try { controller.remove(selected!.id); closeProposal() }
    catch (cause) { controller.setError(cause instanceof Error ? cause.message : 'Entfernen fehlgeschlagen.') }
  }
  return <>
    {historicalWeek ? <WeeklyReview week={week} onWeekChange={controller.changeWeek} timeZone={timeZone} />
      : <AdaptivePanel controller={adaptive} onOpen={() => { controller.discard(); setSelected(null); adaptive.open() }} />}
    <div ref={generationButton}>{!historicalWeek && !adaptive.relevant && <PlanPreviewPanel week={week} preview={active} stale={stale} busy={generating || accepting} accepting={accepting} success={success} reasons={reasons} error={error}
      editing={selected?.mode === 'edit'} onAccept={() => { void controller.accept().then(accepted => { if (accepted) setSelected(null) }) }}
      otherWeekPreview={!!preview && !active} onGenerate={() => { void generate() }} onReload={() => { void controller.reload() }}
      onDiscard={() => { controller.discard(); setSelected(null) }} />}</div>
    <WeekCalendar week={week} onWeekChange={date => { controller.changeWeek(date); setSelected(null) }} today={today} timeZone={timeZone} commitments={commitments}
      proposals={historicalWeek ? [] : adaptive.active ? adaptive.proposals : active?.plan.blocks ?? []} proposalStale={adaptive.active ? adaptive.stale : !!active && (stale || reasons.length > 0)} adaptiveLabels={historicalWeek ? {} : adaptive.labels}
      onProposalOpen={id => { if (adaptive.active) adaptive.setEditing(id); else { setSelected({ id, mode: 'details' }); controller.setError('') } }} onStoredEntryOpen={() => setSelected(null)} />
    {!historicalWeek && selected?.mode === 'edit' && chosen && <ProposalBlockEditor key={`${active!.planId}/${chosen.proposalId}`} block={chosen} modules={modules}
      disabled={editingBlocked} onApply={apply} onCancel={closeProposal} />}
    {!historicalWeek && selected?.mode === 'details' && chosen && <ProposalDetails block={chosen} name={active!.plan.modules.find(module => module.moduleId === chosen.moduleId)?.name ?? 'Gelöschtes Modul'}
      disabled={editingBlocked} onEdit={() => setSelected({ id: chosen.proposalId, mode: 'edit' })} onRemove={remove} onClose={closeProposal} />}
    {!historicalWeek && <WeeklyReview week={week} onWeekChange={controller.changeWeek} timeZone={timeZone} />}
    <SessionHistory timeZone={timeZone} />
  </>
}

export function ProposalDetails({ block, name, disabled, onEdit, onRemove, onClose }: {
  block: import('./preview').PreviewBlock; name: string; disabled: boolean; onEdit: () => void; onRemove: () => void; onClose: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [block.proposalId])
  return <section className="learning-block-panel" aria-labelledby="proposal-details-title">
    <h3 id="proposal-details-title" ref={heading} tabIndex={-1}>Vorschlag: {name}</h3>
    <p>{displayDate(block.date)} · {block.startTime}–{block.endTime} Uhr</p><p><strong>Lernziel:</strong> {block.goal || 'Kein Lernziel eingetragen.'}</p>
    <p>Nicht gespeichert.{disabled ? ' Dieser Vorschlag ist derzeit nicht bearbeitbar. Bitte die Hinweise zur Vorschau prüfen.' : ''}</p>
    <div className="module-actions"><button type="button" disabled={disabled} onClick={onEdit}>Vorschlag bearbeiten</button>
      <button type="button" disabled={disabled} onClick={onRemove}>Aus Vorschau entfernen</button><button type="button" onClick={onClose}>Schließen</button></div>
  </section>
}


export default TimetableWorkspace
