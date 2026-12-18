import type { StudyModule } from '../../modules/module.types'
import { displayDate, minutes } from '../learning-blocks/calendar'
import type { PlannedSessionSnapshot, StudySession } from './types'
import { statusLabels, understandingLabel } from './editor'

export function PlannedSummary({ planned, modules }: { planned: PlannedSessionSnapshot; modules: readonly StudyModule[] }) {
  return <div className="session-planned"><strong>Ursprünglich geplant: {modules.find(module => module.id === planned.moduleId)?.name ?? 'Gelöschtes Modul'}</strong>
    <p>{displayDate(planned.date)} · {planned.startTime}–{planned.endTime} Uhr · {minutes(planned.endTime) - minutes(planned.startTime)} Minuten · {planned.timeZone}</p>
    <p>Lernziel: {planned.goal || 'Kein Lernziel eingetragen.'}</p></div>
}
export default function SessionSummary({ session, modules, concise = false }: { session: StudySession; modules: readonly StudyModule[]; concise?: boolean }) {
  return <div className="session-summary">
    <p><strong>{session.kind === 'planned' ? statusLabels[session.outcome] : 'Spontan gelernt'}</strong> · Tatsächlich: {session.allocations.reduce((sum, part) => sum + part.minutes, 0)} Minuten</p>
    {session.kind === 'planned' && !concise && <PlannedSummary planned={session.planned} modules={modules} />}
    {session.allocations.length > 0 && <ul>{session.allocations.map(part => <li key={part.id}>
      <strong>{modules.find(module => module.id === part.moduleId)?.name ?? 'Gelöschtes Modul'}</strong> · {displayDate(part.date)} · {part.minutes} Minuten
      {part.startedAt && part.endedAt && <span> · {new Date(part.startedAt).toLocaleTimeString('de-DE', { timeZone: part.timeZone })}–{new Date(part.endedAt).toLocaleTimeString('de-DE', { timeZone: part.timeZone })} ({part.timeZone})</span>}
      {part.feedback && <p>{understandingLabel(part.feedback.understanding)}{part.feedback.note ? ` · ${part.feedback.note}` : ''}</p>}
    </li>)}</ul>}
    {(!concise || session.feedback?.understanding != null) && <p>{understandingLabel(session.feedback?.understanding)}</p>}
    {session.feedback?.note && <p className="session-note">{session.feedback.note}</p>}
  </div>
}
