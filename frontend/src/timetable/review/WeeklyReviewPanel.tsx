import { displayDate } from '../learning-blocks/calendar'
import { understandingLabel } from '../sessions/editor'
import { hours } from '../planning/PlanPreviewPanel'
import type { weeklyReport } from './report'
import type { CarryoverPreview, CarryoverRecommendation } from './types'
import type { carryoverStatus } from './carryoverStatus'
import FeedbackMessage from '../ui/FeedbackMessage'

export default function WeeklyReviewPanel({ report, recommendation, preview, busy, ready, stale, error, success, onOpen, onConfirm, onDiscard,
  onCapture, onPrevious, onNext, onMissing, confirmed = null }: {
  report: ReturnType<typeof weeklyReport>; recommendation: CarryoverRecommendation | null; preview: CarryoverPreview | null
  busy: boolean; ready: boolean; stale: boolean; error: string; success: string
  onOpen: () => void; onConfirm: () => void; onDiscard: () => void; onCapture: () => void; onPrevious: () => void; onNext: () => void; onMissing: (id: string) => void
  confirmed?: ReturnType<typeof carryoverStatus>
}) {
  const name = (id: string) => report.modules.find(module => module.moduleId === id)?.name ?? 'Gelöschtes Modul'
  return <section className="weekly-review" aria-labelledby="weekly-review-title">
    <h2 id="weekly-review-title" tabIndex={-1}>Dein Wochenrückblick</h2>
    <p>{displayDate(report.weekStart)}–{displayDate(report.weekEnd)} · {report.timeZone}{report.provisional ? ' · Vorläufige Auswertung' : ' · Abgeschlossene Kalenderwoche'}</p>
    <p><strong>{hours(report.actualMinutes)} Stunden tatsächlich gelernt</strong> · {report.achievedCount} Zeitziele erreicht · {report.missingFeedbackCount} Rückmeldungen offen</p>
    {error && <FeedbackMessage kind="error">{error} Deine bisherigen Daten bleiben erhalten.</FeedbackMessage>}
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {!report.snapshot && <FeedbackMessage title="Für diese Woche wurde kein Ziel festgehalten.">Deine Lernzeit ist trotzdem sichtbar. Ein Zielvergleich ist nicht möglich.</FeedbackMessage>}
    {confirmed && <div className="review-recommendation" aria-label="Bestätigte Rückstandsübertragung">
      <strong className="focus-badge">Zusatzzeit bestätigt</strong>
      <p>{confirmed.minutes} Minuten zusätzliches Wochenziel ab {displayDate(confirmed.receipt.targetWeekStart)}. Diese Bestätigung allein legt keine Termine an.</p>
      <p><strong>Kalender: </strong>{confirmed.calendarBlockCount > 0 ? `${confirmed.calendarBlockCount} gespeicherte Lernblöcke der betroffenen Module wurden danach separat übernommen.` : 'Noch keine spätere Planübernahme sichtbar. Prüfe die Termine im Kalender.'}</p>
      <button type="button" disabled={busy} onClick={onNext}>Folgewoche im Kalender öffnen</button>
    </div>}
    {!report.snapshot && report.state !== 'completed' && <button type="button" disabled={busy || !ready} onClick={onCapture}>Wochenziele ab jetzt festhalten</button>}
    {report.state === 'current' && <button type="button" disabled={busy} onClick={onPrevious}>Letzte Woche auswerten</button>}
    <details className="review-explanation"><summary>Wie diese Auswertung entsteht</summary>
      <p>Geleistete Minuten bestätigen nicht automatisch fachliche Zielerreichung. Fehlende Rückmeldungen gelten weder als erledigt noch als ausgefallen.</p>
      {!report.snapshot ? <p><strong>Referenzziel unbekannt.</strong> Heutige Ziele werden nicht rückwirkend als historische Ziele verwendet.</p>
        : <p>Zielreferenz festgehalten am {new Date(report.snapshot.createdAt).toLocaleString('de-DE', { timeZone: report.timeZone })}{report.referenceCapturedDuringWeek ? ' – während dieser Woche, nicht rückwirkend zum Wochenbeginn.' : '.'}</p>}
      {[...new Set(report.warnings)].filter(warning => report.snapshot || !warning.startsWith('Referenzziel unbekannt.')).map((warning, index) => <p key={index} className="session-hint">{warning}</p>)}
    </details>
    {report.modules.length === 0 && <p>Für diese Woche sind noch keine Lernaktivitäten oder Zielreferenzen vorhanden.</p>}
    {report.missingBlocks.length > 0 && <details className="review-missing" open><summary>Fehlende Rückmeldungen nachtragen ({report.missingBlocks.length})</summary><p>Deine Lernzeit ist hier noch unbekannt; geplante Zeit wird nicht als Leistung gezählt.</p><ul>{report.missingBlocks.map(block => <li key={block.id}>
      {name(block.moduleId)} · {displayDate(block.date)} · {block.startTime}–{block.endTime}
      <button type="button" disabled={busy} onClick={() => onMissing(block.id)}>Rückmeldung erfassen</button>
    </li>)}</ul></details>}
    {report.modules.map(module => <details className="review-module" key={module.moduleId}>
      <summary>{module.name} · {module.confirmedActualMinutes} Minuten · {module.achieved === null ? 'Kein Wochenziel dokumentiert' : module.achieved ? 'Zeitziel erreicht' : `${module.openMinutes} Minuten zum Zeitziel offen`}</summary>
      <dl><dt>Ursprüngliches Wochenlernziel</dt><dd>{module.originalTargetMinutes === null ? 'Referenzziel unbekannt' : `${module.originalTargetMinutes} Minuten`}</dd>
        {module.incomingMinutes > 0 && <><dt>Ausdrücklich bestätigte Zusatzzeit</dt><dd>{module.incomingMinutes} Minuten – wird nicht erneut weitergetragen.</dd></>}
        <dt>Bestätigte Lernzeit</dt><dd>{module.confirmedActualMinutes} Minuten{module.percentage === null ? '' : ` · ${module.percentage} % des Zeitreferenzziels`}</dd>
        <dt>Rückmeldungen</dt><dd>{module.completedSessionCount} abgeschlossen · {module.partialSessionCount} teilweise geschafft · {module.skippedSessionCount} ausgefallen · {module.changedSessionCount} anderes Modul · {module.spontaneousCount} spontan</dd>
        <dt>Noch unbekannt</dt><dd>{module.missingFeedbackCount} fehlende Rückmeldungen; geplante Zeit wird nicht als Leistung gezählt.</dd></dl>
      {module.openAcademicGoals.length > 0 && <><strong>Fachlich noch offen</strong><ul>{module.openAcademicGoals.map((goal, index) => <li key={index}>{goal.goal}</li>)}</ul></>}
      {module.understanding.length > 0 ? <><strong>Freiwillige Selbsteinschätzungen – keine objektive Wissensmessung</strong><ul>{module.understanding.map((feedback, index) => <li key={index}>{understandingLabel(feedback.value)}{feedback.note ? ` · ${feedback.note}` : ''}</li>)}</ul></> : <p>Keine eindeutig zugeordnete Verständnisbewertung vorhanden.</p>}
      {module.inconsistentFeedbackCount > 0 && <p>Eine frühere widersprüchliche Verständnisangabe zu „Nicht gelernt“ wird nicht als Verständnisfeedback ausgewertet.</p>}
      {module.calendarUncertainMinutes > 0 && <p>Minutenangaben ohne genaue Uhrzeiten behalten ihren damals angegebenen Lerntag. Die Zuordnung zur historischen Zeitzone ist nicht vollständig bestimmbar.</p>}
      {module.transferredMinutes > 0 && <p>Bereits bestätigt übertragen: {module.transferredMinutes} Minuten. Dieser Rückstand wird nicht erneut vorgeschlagen.</p>}
      {module.transferBasisChanged && <p>Die Lernleistung wurde nach der Übertragung korrigiert. Die damalige Übertragungsentscheidung bleibt nachvollziehbar erhalten.</p>}
    </details>)}

    {recommendation && report.state === 'completed' && !confirmed && <div className="review-recommendation">
      <h3>Für die folgende Woche</h3>
      {!preview && recommendation.targets.length > 0 && <><strong className="focus-badge">Empfehlung · noch nicht bestätigt</strong><p>Du kannst einen Teil des Rückstands als zusätzliches Wochenziel prüfen. Dein Kalender bleibt dabei unverändert.</p>
        <button type="button" disabled={busy || !ready} onClick={onOpen}>Vorschlag für nächste Woche ansehen</button></>}
      {preview && <>
        <strong className="focus-badge">Vorschau · noch nicht bestätigt</strong>
        <p><strong>Vorschlag ab {displayDate(preview.targetWeekStart)}</strong></p>
        <ul>{preview.targets.map(target => <li key={target.moduleId}>{name(target.moduleId)}: {target.baseTargetMinutes} Minuten bisher + {target.minutes} Minuten Zusatzzeit = {target.baseTargetMinutes + target.minutes} Minuten.
          Zeitfehlbetrag der Ausgangswoche: {Math.max(0, target.sourceTargetMinutes - target.sourceActualMinutes)} Minuten.</li>)}</ul>
        <p>Persönliche Wochenziele bleiben unverändert. Die Zusatzzeit gilt nur für diese Folgewoche. Kalendertermine entstehen erst bei einer anschließenden Planübernahme.</p>
        {stale && <p role="alert">Der Vorschlag ist veraltet. Bitte anhand der aktuellen Daten erneut ansehen.</p>}
        <div className="module-actions">{stale ? <button type="button" disabled={busy || !ready} onClick={onOpen}>Vorschlag aktualisieren</button>
          : <button type="button" disabled={busy || !ready} onClick={onConfirm}>{busy ? 'Wird geprüft …' : 'Zusatzzeit für nächste Woche bestätigen'}</button>}
          <button type="button" disabled={busy} onClick={onDiscard}>Verwerfen</button></div>
      </>}
      {recommendation.messages.map((message, index) => <p key={index} className="session-hint">{message}</p>)}
      {success && <button type="button" disabled={busy} onClick={onNext}>Folgewoche im Kalender öffnen</button>}
    </div>}
  </section>
}
