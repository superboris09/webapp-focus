import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { displayDate } from '../../learning-blocks/calendar'
import ProposalBlockEditor from '../ProposalBlockEditor'
import { hours } from '../PlanPreviewPanel'
import type { useAdaptiveReschedule } from './useAdaptiveReschedule'
import './adaptive.css'

export default function AdaptivePanel({ controller, onOpen }: { controller: ReturnType<typeof useAdaptiveReschedule>; onOpen: () => void }) {
  const { active, analysis, relevant, busy, stale, editing, modules } = controller
  const heading = useRef<HTMLHeadingElement>(null)
  const main = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (active) heading.current?.focus() }, [active?.operationId])
  const selected = active?.changes.find(change => change.kind !== 'remove' && change.after.proposalId === editing)
  const name = (id: string) => modules.find(module => module.id === id)?.name ?? 'Gelöschtes Modul'
  const time = (block: { date: string; startTime: string; endTime: string }) => `${displayDate(block.date)} · ${block.startTime}–${block.endTime}`
  const plan = active ?? analysis
  return <>
    {controller.analysisError && <p role="alert" className="module-error">Die Anpassung konnte nicht geprüft werden: {controller.analysisError}</p>}
    {controller.success && <p role="status" className="plan-acceptance-success">{controller.success}</p>}
    {relevant && plan && <section className="plan-preview adaptive-panel" aria-labelledby="adaptive-title">
      <h2 id="adaptive-title" ref={heading} tabIndex={-1}>{active ? 'Deinen Lernplan anpassen' : 'Dein Lernplan könnte angepasst werden.'}</h2>
      {!active ? <><p>{plan.changes.length ? `${plan.changes.length} sinnvolle Kalenderänderungen sind möglich.` : 'Offene Ziele oder Zeitkonflikte benötigen deine Aufmerksamkeit.'} Deine gespeicherten Termine bleiben bis zur Bestätigung unverändert.</p>
        <button ref={main} type="button" disabled={busy || !controller.ready} onClick={onOpen}>Vorschlag ansehen</button></> : <>
        <p>Prüfe die Änderungen. Manuelle, gesperrte und bereits rückgemeldete Lernblöcke sowie die Lernhistorie bleiben erhalten.</p>
        {stale && <p role="alert" className="module-error">Diese Vorschau ist veraltet. Daten oder verfügbare Zeit haben sich geändert. Bitte neu berechnen.</p>}
        {controller.error && <p role="alert" className="module-error">{controller.error} Deine gespeicherten Termine und die Vorschau bleiben erhalten.</p>}
        {editing && selected && selected.kind !== 'remove' && <ProposalBlockEditor key={selected.after.proposalId} block={selected.after} modules={modules} disabled={busy || stale}
          onApply={input => controller.edit(selected.after.proposalId, input)} onCancel={() => controller.setEditing(null)} />}
        <div className="module-actions">
          {stale ? <button type="button" disabled={busy || !controller.ready} onClick={controller.open}>Neu berechnen</button>
            : <button type="button" disabled={busy || !!editing || !active.changes.length || !controller.ready} onClick={() => { void controller.accept() }}>{busy ? 'Wird geprüft …' : 'Änderungen übernehmen'}</button>}
          <button type="button" disabled={busy} onClick={() => { controller.discard(); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.plan-preview button')?.focus()) }}>Vorschlag verwerfen</button>
        </div>
        {!active.changes.length && <p>Keine Kalenderänderung erforderlich oder unter den aktuellen Grenzen möglich.</p>}
        <ol className="adaptive-changes">{active.changes.map((change, index) => <li key={change.kind === 'add' ? change.after.proposalId : change.before.id}>
          <strong>{change.kind === 'add' ? 'Neu' : change.kind === 'remove' ? 'Entfällt' : 'Angepasst'}: {name(change.kind === 'remove' ? change.before.moduleId : change.after.moduleId)}</strong>
          {change.kind !== 'add' && <p>Bisher: {time(change.before)}</p>}{change.kind !== 'remove' && <p>Vorschlag: {time(change.after)}{change.after.goal ? ` · Ziel: ${change.after.goal}` : ''}</p>}
          <p>{change.reason}</p>
          <div className="module-actions">{change.kind !== 'remove' && <button type="button" disabled={busy || stale || !!editing} onClick={() => controller.setEditing(change.after.proposalId)}>Bearbeiten</button>}
            <button type="button" disabled={busy || stale || !!editing} onClick={() => controller.omit(index)}>Diese Änderung verwerfen</button></div>
        </li>)}</ol>
        <details><summary>{active.unchangedIds.filter(id => active.input.existingBlocks.some(block => block.id === id && block.date >= active.plan.weekStart && block.date <= active.plan.weekEnd)).length} Lernblöcke bleiben unverändert</summary>
          <ul>{active.input.existingBlocks.filter(block => active.unchangedIds.includes(block.id) && block.date >= active.plan.weekStart && block.date <= active.plan.weekEnd).map(block => <li key={block.id}>{name(block.moduleId)} · {time(block)}{block.goal ? ` · ${block.goal}` : ''}</li>)}</ul>
        </details>
        <div className="plan-preview-table" tabIndex={0} role="region" aria-label="Lernzeitbilanz"><table>
          <caption>Lernzeit dieser Woche in Minuten</caption><thead><tr><th>Modul</th><th>Wochenziel</th><th>Tatsächlich</th><th>Weiter reserviert</th><th>Vorschlag</th><th>Nicht eingeplant</th><th>Restaufwand</th></tr></thead>
          <tbody>{active.plan.modules.map(module => <tr key={module.moduleId}><th scope="row">{module.name}</th><td>{module.weeklyGoalMinutes ?? (module.demandSource === 'unknown' ? 'Unbekannt' : module.requestedMinutes)}</td>
            <td>{module.actualMinutes ?? 0}</td><td>{(module.futureReservedMinutes ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 1 })}</td><td>{module.proposedMinutes}</td><td>{module.unplannedMinutes}</td><td>{module.remainingTotalMinutes ?? 'Unbekannt'}</td></tr>)}</tbody>
        </table></div>
        {active.plan.unplannedMinutes > 0 && <div role="status"><p>{hours(active.plan.unplannedMinutes)} Stunden können unter deinen aktuellen Grenzen nicht eingeplant werden. Die Limits werden nicht erhöht.</p>
          <p>Du kannst dein Wochenziel reduzieren oder deine echte Verfügbarkeit unter <Link to="/timetable/settings">Planungseinstellungen</Link> prüfen. Über die verbleibenden Ziele entscheidest du selbst.</p></div>}
        {active.protectedConflicts.length > 0 && <ul>{active.protectedConflicts.map((message, index) => <li key={index}>{message}</li>)}</ul>}
        {active.openGoals.length > 0 && <details open><summary>Fachlich offene Lernziele</summary><ul>{active.openGoals.map((goal, index) => <li key={index}>{name(goal.moduleId)}: {goal.goal} · {goal.reason}</li>)}</ul><p>Erreichte Zeitziele bestätigen nicht automatisch das Verständnis oder die fachliche Zielerreichung.</p></details>}
        {active.plan.warnings.length > 0 && <details><summary>Weitere Planungshinweise</summary><ul>{active.plan.warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul></details>}
      </>}
    </section>}
  </>
}
