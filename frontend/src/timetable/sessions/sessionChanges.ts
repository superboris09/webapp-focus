import type { StudySession } from './types'
import { statusLabels } from './editor'

/** Human-readable audit presentation. Never edits or normalizes the stored originals. */
export function sessionChanges(previous: StudySession | undefined, current: StudySession): string[] {
  const minutes = (session: StudySession) => session.allocations.reduce((sum, part) => sum + part.minutes, 0)
  const result = (session: StudySession) => session.kind === 'planned' ? statusLabels[session.outcome] : 'Spontan gelernt'
  if (!previous) return [`Erste Rückmeldung · ${result(current)} · ${minutes(current)} Minuten`]
  const changes: string[] = []
  if (result(previous) !== result(current)) changes.push(`Ergebnis: ${result(previous)} → ${result(current)}`)
  if (minutes(previous) !== minutes(current)) changes.push(`Lernzeit: ${minutes(previous)} → ${minutes(current)} Minuten`)
  const fields = (session: StudySession, key: 'moduleId' | 'date') => JSON.stringify([...new Set(session.allocations.map(part => part[key]))].sort())
  if (fields(previous, 'moduleId') !== fields(current, 'moduleId')) changes.push('Gelernte Module geändert')
  if (fields(previous, 'date') !== fields(current, 'date')) changes.push('Lerndatum geändert')
  if ((previous.feedback?.note ?? '') !== (current.feedback?.note ?? '')) changes.push('Notiz geändert')
  if ((previous.feedback?.understanding ?? null) !== (current.feedback?.understanding ?? null)) changes.push('Verständnisbewertung geändert')
  if (JSON.stringify(previous.allocations) !== JSON.stringify(current.allocations) && !changes.some(change => change.startsWith('Lernzeit') || change.startsWith('Gelernte') || change.startsWith('Lerndatum'))) changes.push('Lernanteile oder Zeitangaben geändert')
  if (JSON.stringify(previous.planned) !== JSON.stringify(current.planned)) changes.push('Ursprüngliche Planangaben unterscheiden sich')
  if ((previous.feedback?.moduleProgressPercent ?? null) !== (current.feedback?.moduleProgressPercent ?? null)) changes.push('Weitere Rückmeldungsangaben geändert')
  return changes.length ? changes : ['Keine inhaltliche Änderung']
}
