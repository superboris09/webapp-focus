import { useId, useState } from 'react'
import type { weeklyReport } from './report'
import { understandingLabel } from '../sessions/editor'

type ModuleReport = ReturnType<typeof weeklyReport>['modules'][number]
export function ReviewModuleDetails({ module }: { module: ModuleReport }) {
  return <>
      <dl><dt>Dokumentiertes Wochenziel</dt><dd>{module.originalTargetMinutes === null ? 'Für diese Woche wurde kein Ziel festgehalten' : `${module.originalTargetMinutes} Minuten`}</dd>
        {module.incomingMinutes > 0 && <><dt>Ausdrücklich bestätigte Zusatzzeit</dt><dd>{module.incomingMinutes} Minuten – wird nicht erneut weitergetragen.</dd></>}
        <dt>Tatsächlich gelernt</dt><dd>{module.confirmedActualMinutes} Minuten{module.percentage === null ? '' : ` · ${module.percentage} % des dokumentierten Zeitziels`}</dd>
        <dt>Rückmeldungen</dt><dd>{module.completedSessionCount} abgeschlossen · {module.partialSessionCount} teilweise geschafft · {module.skippedSessionCount} ausgefallen · {module.changedSessionCount} anderes Modul · {module.spontaneousCount} spontan</dd>
        <dt>Noch unbekannt</dt><dd>{module.missingFeedbackCount} fehlende Rückmeldungen; geplante Zeit wird nicht als Leistung gezählt.</dd></dl>
      {module.openAcademicGoals.length > 0 && <><strong>Fachlich noch offen</strong><ul>{module.openAcademicGoals.map((goal, index) => <li key={index}>{goal.goal}</li>)}</ul></>}
      {module.understanding.length > 0 ? <><strong>Freiwillige Selbsteinschätzungen – keine objektive Wissensmessung</strong><ul>{module.understanding.map((feedback, index) => <li key={index}>{understandingLabel(feedback.value)}{feedback.note ? ` · ${feedback.note}` : ''}</li>)}</ul></> : <p>Keine eindeutig zugeordnete Verständnisbewertung vorhanden.</p>}
      {module.inconsistentFeedbackCount > 0 && <p>Eine frühere widersprüchliche Verständnisangabe zu „Nicht gelernt“ wird nicht als Verständnisfeedback ausgewertet.</p>}
      {module.calendarUncertainMinutes > 0 && <p>Minutenangaben ohne genaue Uhrzeiten behalten ihren damals angegebenen Lerntag. Die Zuordnung zur historischen Zeitzone ist nicht vollständig bestimmbar.</p>}
      {module.transferredMinutes > 0 && <p>Bereits bestätigt übertragen: {module.transferredMinutes} Minuten. Dieser Rückstand wird nicht erneut vorgeschlagen.</p>}
      {module.transferBasisChanged && <p>Die Lernleistung wurde nach der Übertragung korrigiert. Die damalige Übertragungsentscheidung bleibt nachvollziehbar erhalten.</p>}
  </>
}

export default function ReviewModuleBrowser({ modules }: { modules: readonly ModuleReport[] }) {
  const id = useId()
  const [selectedId, setSelectedId] = useState(modules[0]?.moduleId ?? '')
  const selected = modules.find(module => module.moduleId === selectedId) ?? modules[0]
  return <section className="review-module-browser" aria-label="Modulstatistiken">
    <label htmlFor={id}>Modulstatistik ansehen</label>
    <select id={id} value={selected?.moduleId ?? ''} onChange={event => setSelectedId(event.target.value)}>
      {modules.map(module => <option key={module.moduleId} value={module.moduleId}>{module.name}</option>)}
    </select>
    {selected ? <details key={selected.moduleId}><summary>Ausführliche Statistik: {selected.name}</summary><ReviewModuleDetails module={selected} /></details> : <p>Keine Modulstatistik vorhanden.</p>}
  </section>
}
