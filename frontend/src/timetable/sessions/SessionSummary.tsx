import { useI18n } from '../../i18n'
import type { StudyModule } from '../../modules/module.types'
import { displayDate, minutes } from '../learning-blocks/calendar'
import type { PlannedSessionSnapshot, StudySession } from './types'
import { statusLabels, understandingLabel } from './editor'

export function PlannedSummary({ planned, modules }: { planned: PlannedSessionSnapshot; modules: readonly StudyModule[] }) {
  const { t } = useI18n()
  return <div className="session-planned"><strong>{t('timetable.sessions.originallyPlanned', { name: modules.find(module => module.id === planned.moduleId)?.name ?? t('timetable.deletedModule') })}</strong>
    <p>{t('timetable.sessions.plannedMeta', { date: displayDate(planned.date), start: planned.startTime, end: planned.endTime, minutes: minutes(planned.endTime) - minutes(planned.startTime), zone: planned.timeZone })}</p>
    <p>{t('timetable.sessions.goal', { goal: planned.goal || t('timetable.blocks.noGoal') })}</p></div>
}
export default function SessionSummary({ session, modules, concise = false }: { session: StudySession; modules: readonly StudyModule[]; concise?: boolean }) {
  const { t, formatTime } = useI18n()
  return <div className="session-summary">
    <p><strong>{session.kind === 'planned' ? statusLabels[session.outcome] : t('timetable.sessions.spontaneousLearned')}</strong> · {t('timetable.sessions.actualTotal', { count: session.allocations.reduce((sum, part) => sum + part.minutes, 0) })}</p>
    {session.kind === 'planned' && !concise && <PlannedSummary planned={session.planned} modules={modules} />}
    {session.allocations.length > 0 && <ul>{session.allocations.map(part => <li key={part.id}>
      <strong>{modules.find(module => module.id === part.moduleId)?.name ?? t('timetable.deletedModule')}</strong> · {displayDate(part.date)} · {t('timetable.minutes', { count: part.minutes })}
      {part.startedAt && part.endedAt && <span> · {formatTime(part.startedAt, { timeZone: part.timeZone })}–{formatTime(part.endedAt, { timeZone: part.timeZone })} ({part.timeZone})</span>}
      {part.feedback && <p>{understandingLabel(part.feedback.understanding)}{part.feedback.note ? ` · ${part.feedback.note}` : ''}</p>}
    </li>)}</ul>}
    {(!concise || session.feedback?.understanding != null) && <p>{understandingLabel(session.feedback?.understanding)}</p>}
    {session.feedback?.note && <p className="session-note">{session.feedback.note}</p>}
  </div>
}
