import { Link } from 'react-router-dom'
import { displayDate } from '../learning-blocks/calendar'
import type { PlanPreview } from './preview'
import { toMinutes } from './engine/intervals'
import FeedbackMessage from '../ui/FeedbackMessage'

export function hours(minutes: number): string { return (minutes / 60).toLocaleString('de-DE', { maximumFractionDigits: 2 }) }
function hourLabel(minutes: number): string { return minutes === 60 ? '1 Stunde' : `${hours(minutes)} Stunden` }
export function savedPreviewMinutes(preview: PlanPreview): number {
  return preview.input.existingBlocks.filter(block => block.date >= preview.plan.weekStart && block.date <= preview.plan.weekEnd)
    .reduce((sum, block) => sum + toMinutes(block.endTime) - toMinutes(block.startTime), 0)
}

export default function PlanPreviewPanel({ week, preview, stale, busy, reasons, error, otherWeekPreview, onGenerate, onDiscard, onReload, accepting = false, success = '', onAccept, editing = false }: {
  week: string; preview: PlanPreview | null; stale: boolean; busy: boolean; reasons: string[]; error: string; otherWeekPreview: boolean
  onGenerate: () => void; onDiscard: () => void; onReload: () => void
  accepting?: boolean; success?: string; onAccept?: () => void; editing?: boolean
}) {
  return <section className="plan-preview" aria-labelledby="plan-preview-title">
    <h2 id="plan-preview-title" tabIndex={-1}>Deinen Wochenplan vorbereiten</h2>
    <p>Lernzeiten ab {displayDate(week)} vorschlagen lassen. Erst mit „Wochenplan übernehmen“ werden sie gespeichert.</p>
    {reasons.length > 0 && <div className="plan-preview-notice" role="status"><ul>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
    {error && <FeedbackMessage kind="error">{error} Die bisherige Vorschau und gespeicherte Termine bleiben erhalten.</FeedbackMessage>}
    {stale && preview && <p className="module-error" role="alert"><strong>Vorschau veraltet.</strong> Die Ausgangsdaten oder die verfügbare Zeit haben sich geändert. Diese Blöcke sind nur noch zur Ansicht da. Bitte einen neuen Wochenplan erstellen.</p>}
    {busy && <p role="status">{accepting ? 'Wochenplan wird geprüft und vollständig gespeichert …' : 'Wochenplan wird vorbereitet …'}</p>}
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {editing && <p role="status">Bitte zuerst die Änderung am Vorschlagsblock anwenden oder abbrechen, bevor du den Wochenplan übernimmst.</p>}
    {otherWeekPreview && <p>Für eine andere Woche liegt eine Vorschau vor. Sie wird hier nicht angezeigt; eine neue Erstellung ersetzt sie.</p>}
    <div className="module-actions">
      {!preview && <button type="button" disabled={busy || reasons.length > 0} onClick={onGenerate}>{otherWeekPreview ? 'Wochenplan neu erstellen' : 'Wochenplan erstellen'}</button>}
      {preview && <button type="button" disabled={busy || editing || stale || reasons.length > 0 || !preview.plan.blocks.length || !onAccept} onClick={onAccept}>{accepting ? 'Wird übernommen …' : 'Wochenplan übernehmen'}</button>}
      {preview && stale && <button type="button" disabled={busy || reasons.length > 0} onClick={onGenerate}>Wochenplan neu erstellen</button>}
    </div>
    <details className="preview-options"><summary>Planungsoptionen</summary>
      <Link to="/timetable/settings">Persönliche Planungseinstellungen bearbeiten</Link>
      <div className="module-actions">
        {preview && !stale && <button type="button" className="preview-secondary" disabled={busy || reasons.length > 0} onClick={onGenerate}>Wochenplan neu erstellen</button>}
        {(preview || otherWeekPreview) && <button type="button" disabled={busy} className="preview-secondary" onClick={onDiscard}>Gesamten Vorschlag verwerfen</button>}
        <button type="button" className="preview-secondary" disabled={busy} onClick={onReload}>Gespeicherte Planungsdaten neu laden</button>
      </div>
    </details>
    {preview && <>
      <p role="status">{hourLabel(savedPreviewMinutes(preview))} bereits gespeichert · {hourLabel(preview.plan.proposedMinutes)} zusätzlich vorgeschlagen · {hourLabel(preview.plan.unplannedMinutes)} offener Bedarf.</p>
      {!preview.plan.blocks.length && <p>Es konnten keine zusätzlichen Lernblöcke vorgeschlagen werden. Prüfe die Hinweise und deinen Lernbedarf.</p>}
      {preview.plan.warnings.length > 0 && <div className="plan-preview-notice"><h3>Hinweise zur Planung</h3><ul>{preview.plan.warnings.map((warning, index) => <li key={`${warning.code}/${index}`}>{warning.message}</li>)}</ul></div>}
      {preview.plan.bottlenecks.length > 0 && <div className="plan-preview-notice" role="status"><h3>Nicht vollständig eingeplant</h3>
        <ul>{preview.plan.bottlenecks.map((item, index) => <li key={index}><strong>{item.kind === 'capacity' ? 'Zu wenig verfügbare Zeit' : item.kind === 'constraints' ? 'Planungsgrenze' : 'Verteilung nicht vollständig gefunden'}:</strong> {item.message}</li>)}</ul>
      </div>}
      <details><summary>Lernzeit je Modul und Planungsdetails</summary>
      <p>Profilzeitzone: {preview.plan.timeZone}. Regeln: {preview.plan.rulesVersion}.{preview.edited ? ' Vorschau manuell angepasst.' : ''}</p>
      <p>Eine erneute Erstellung ersetzt auch deine Änderungen an der Vorschau.</p>
      <div className="plan-preview-table" tabIndex={0} role="region" aria-label="Lernzeit je Modul"><table role="table">
        <caption>Lernzeit dieser Woche in Stunden</caption><thead><tr><th scope="col">Modul</th><th scope="col">Wochenbedarf</th><th scope="col">Tatsächlich</th><th scope="col">Weiter reserviert</th><th scope="col">Vorschlag</th><th scope="col">Offen</th></tr></thead>
        <tbody>{preview.plan.modules.map(module => <tr key={module.moduleId}><th scope="row">{module.name}</th>
          <td data-label="Wochenbedarf">{module.demandSource === 'unknown' ? 'Unbekannt' : hours(module.requestedMinutes)}</td><td data-label="Tatsächlich">{hours(module.actualMinutes ?? 0)}</td><td data-label="Weiter reserviert">{hours(module.futureReservedMinutes ?? module.existingMinutes)}</td><td data-label="Vorschlag">{hours(module.proposedMinutes)}</td><td data-label="Offen">{hours(module.unplannedMinutes)}</td></tr>)}</tbody>
      </table></div>
      <details><summary>Warum diese Prioritäten?</summary>{preview.plan.modules.map(module => <section key={module.moduleId}>
        <h3>{module.name} · Priorität {module.priority.score.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</h3>
        <ul>{module.priority.components.map(part => <li key={part.factor}>{part.explanation} ({part.points.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Punkte)</li>)}</ul>
      </section>)}</details>
      </details>
    </>}
  </section>
}
