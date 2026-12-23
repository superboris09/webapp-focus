import { t } from '../../i18n/translate'
import type { StudySession } from './types'
import { statusLabels } from './editor'

/** Human-readable audit presentation. Never edits or normalizes the stored originals. */
export function sessionChanges(previous: StudySession | undefined, current: StudySession): string[] {
  const minutes = (session: StudySession) => session.allocations.reduce((sum, part) => sum + part.minutes, 0)
  const result = (session: StudySession) => session.kind === 'planned' ? statusLabels[session.outcome] : t('timetable.sessions.spontaneousLearned')
  if (!previous) return [t('timetable.sessions.firstFeedback', { result: result(current), minutes: minutes(current) })]
  const changes: string[] = []
  if (result(previous) !== result(current)) changes.push(t('timetable.sessions.resultChanged', { from: result(previous), to: result(current) }))
  if (minutes(previous) !== minutes(current)) changes.push(t('timetable.sessions.timeChanged', { from: minutes(previous), to: minutes(current) }))
  const fields = (session: StudySession, key: 'moduleId' | 'date') => JSON.stringify([...new Set(session.allocations.map(part => part[key]))].sort())
  if (fields(previous, 'moduleId') !== fields(current, 'moduleId')) changes.push(t('timetable.sessions.modulesChanged'))
  if (fields(previous, 'date') !== fields(current, 'date')) changes.push(t('timetable.sessions.dateChanged'))
  if ((previous.feedback?.note ?? '') !== (current.feedback?.note ?? '')) changes.push(t('timetable.sessions.noteChanged'))
  if ((previous.feedback?.understanding ?? null) !== (current.feedback?.understanding ?? null)) changes.push(t('timetable.sessions.understandingChanged'))
  if (JSON.stringify(previous.allocations) !== JSON.stringify(current.allocations) && !changes.some(change => change === t('timetable.sessions.timeChanged', { from: minutes(previous), to: minutes(current) }) || change === t('timetable.sessions.modulesChanged') || change === t('timetable.sessions.dateChanged'))) changes.push(t('timetable.sessions.sharesChanged'))
  if (JSON.stringify(previous.planned) !== JSON.stringify(current.planned)) changes.push(t('timetable.sessions.planChanged'))
  if ((previous.feedback?.moduleProgressPercent ?? null) !== (current.feedback?.moduleProgressPercent ?? null)) changes.push(t('timetable.sessions.otherChanged'))
  return changes.length ? changes : [t('timetable.sessions.noChange')]
}
