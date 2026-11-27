import type { weeklyReport } from './report'
import { documentedWeeklyGoal } from './progressPresentation'

export default function ProgressSummary({ report, allMissingCount }: { report: ReturnType<typeof weeklyReport>; allMissingCount: number }) {
  const goal = documentedWeeklyGoal(report)
  return <section className="progress-summary" aria-label="Zusammenfassung der ausgewählten Woche">
    <dl>
      <div><dt>Tatsächlich gelernt</dt><dd>{report.actualMinutes} Minuten</dd></div>
      <div><dt>Dokumentiertes Wochenziel</dt><dd>{goal.minutes === null ? 'Kein Wochenziel festgelegt' : `${goal.minutes} Minuten`}</dd>{goal.minutes !== null && goal.partial && <p>Teilzielsumme · weitere Modulziele unbekannt</p>}</div>
      <div><dt>Rückmeldungen offen · diese Woche</dt><dd>{report.missingFeedbackCount}</dd></div>
    </dl>
    <p className="progress-overall-count">Offene Rückmeldungen insgesamt: <strong>{allMissingCount}</strong> · alle Wochen</p>
  </section>
}
