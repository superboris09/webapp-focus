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

export default function WeeklyReviewPanel({ report, recommendation, preview, busy, ready, stale, error, success, onOpen, onConfirm, onDiscard,
  onCapture, onPrevious, onNext, onMissing, confirmed = null, compact = false, allMissingCount, renderMissingEditor, feedbackEditing = false, focused = false }: {
  report: ReturnType<typeof weeklyReport>; recommendation: CarryoverRecommendation | null; preview: CarryoverPreview | null
  busy: boolean; ready: boolean; stale: boolean; error: string; success: string
  onOpen: () => void; onConfirm: () => void; onDiscard: () => void; onCapture: () => void; onPrevious: () => void; onNext: () => void; onMissing: (id: string) => void
  focused?: boolean
  confirmed?: ReturnType<typeof carryoverStatus>
  compact?: boolean; allMissingCount?: number; renderMissingEditor?: (id: string) => ReactNode; feedbackEditing?: boolean
}) {
  const name = (id: string) => report.modules.find(module => module.moduleId === id)?.name ?? 'Gelöschtes Modul'
  return <section className="weekly-review" aria-labelledby="weekly-review-title">
    {compact ? <><h3 id="weekly-review-title" tabIndex={-1} className="focus-sr-only">Dein Wochenrückblick</h3><ProgressSummary report={report} allMissingCount={allMissingCount ?? report.missingFeedbackCount} /></> : <>
      <h2 id="weekly-review-title" tabIndex={-1}>Dein Wochenrückblick</h2>
      <p>{displayDate(report.weekStart)}–{displayDate(report.weekEnd)} · {report.timeZone}{report.provisional ? ' · Vorläufige Auswertung' : ' · Abgeschlossene Kalenderwoche'}</p>
      <p><strong>{hours(report.actualMinutes)} Stunden tatsächlich gelernt</strong> · {report.achievedCount} Zeitziele erreicht · {report.missingFeedbackCount} Rückmeldungen offen</p>
    </>}
    {error && <FeedbackMessage kind="error">{error} Deine bisherigen Daten bleiben erhalten.</FeedbackMessage>}
    {success && <FeedbackMessage kind="success">{success}</FeedbackMessage>}
    {!compact && !report.snapshot && <FeedbackMessage title="Für diese Woche wurde kein Ziel festgehalten.">Deine Lernzeit ist trotzdem sichtbar. Ein Zielvergleich ist nicht möglich.</FeedbackMessage>}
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
    {focused && report.missingFeedbackCount > 0 && <p><Link to="/timetable/progress?view=feedback">Offene Rückmeldungen bearbeiten ({report.missingFeedbackCount} in dieser Woche)</Link></p>}
    {report.modules.length === 0 && <p>Für diese Woche sind noch keine Lernaktivitäten oder Zielreferenzen vorhanden.</p>}
    {!focused && report.missingBlocks.length > 0 && <details className="review-missing" open><summary>Fehlende Rückmeldungen nachtragen · ausgewählte Woche ({report.missingBlocks.length})</summary><p>Deine Lernzeit ist hier noch unbekannt; geplante Zeit wird nicht als Leistung gezählt.</p>
      <MissingFeedbackList blocks={report.missingBlocks} moduleName={name} disabled={busy || feedbackEditing} onOpen={onMissing} renderEditor={renderMissingEditor} />
    </details>}
    {focused ? <ReviewModuleBrowser modules={report.modules} /> : <details className="review-module-details"><summary>Wochenrückblick je Modul ({report.modules.length})</summary>
    {report.modules.map(module => <details className="review-module" key={module.moduleId}>
      <summary>{module.name} · {module.confirmedActualMinutes} Minuten · {module.achieved === null ? 'Kein Wochenziel dokumentiert' : module.achieved ? 'Zeitziel erreicht' : `${module.openMinutes} Minuten zum Zeitziel offen`}</summary>
      <ReviewModuleDetails module={module} />
    </details>)}
    </details>}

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
