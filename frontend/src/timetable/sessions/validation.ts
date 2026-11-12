import { isModuleId, isRecord } from '../../modules/module.validation'
import { normalizeBlock } from '../learning-blocks/validation'
import { assertDate, assertInstant, assertZone, dateInZone } from './time'
import type { PlannedSessionSnapshot, SessionFeedback, SessionValidationContext, StudyAllocation, StudySession } from './types'

export class SessionValidationError extends Error {
  readonly fields: Record<string, string>
  constructor(path: string, message: string) { super(message); this.name = 'SessionValidationError'; this.fields = { [path]: message } }
}
function fail(path: string, message: string): never { throw new SessionValidationError(path, message) }
function object(value: unknown, path: string) { return isRecord(value) ? value : fail(path, 'Ungültige Session-Angaben.') }
function uuid(value: unknown, path: string): string { return isModuleId(value) ? value : fail(path, 'Eine gültige UUID ist erforderlich.') }
function integer(value: unknown, path: string, minimum: number, maximum = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fail(path, 'Ungültige Anzahl oder Lernminuten.')
}
function nullable<T>(value: unknown, parse: (value: unknown) => T): T | null { return value === undefined || value === null ? null : parse(value) }
function instant(value: unknown, path: string): string { try { assertInstant(value); return value } catch { return fail(path, 'Ungültiger ISO-Zeitstempel.') } }
function zone(value: unknown, path: string): string { try { assertZone(value); return value } catch { return fail(path, 'Ungültige IANA-Zeitzone.') } }
function date(value: unknown, path: string): string { try { assertDate(value); return value } catch { return fail(path, 'Ungültiger Kalendertag.') } }
function ref(value: unknown, path: string): string {
  return typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 300 ? value : fail(path, 'Ungültige Aufgaben- oder Materialreferenz.')
}
export function normalizeSessionFeedback(value: unknown, path = 'feedback'): SessionFeedback | null {
  return nullable(value, entry => {
    const input = object(entry, path)
    const understanding = nullable(input.understanding, v => integer(v, `${path}.understanding`, 1, 5)) as SessionFeedback['understanding']
    const moduleProgressPercent = nullable(input.moduleProgressPercent, v => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return fail(`${path}.moduleProgressPercent`, 'Fortschritt muss zwischen 0 und 100 liegen.')
      return v
    })
    const note = input.note === undefined ? '' : typeof input.note === 'string' ? input.note.trim() : fail(`${path}.note`, 'Ungültige Notiz.')
    if (note.length > 1000) fail(`${path}.note`, 'Die Notiz darf höchstens 1000 Zeichen enthalten.')
    return { understanding, moduleProgressPercent, note }
  })
}
export function normalizePlannedSnapshot(value: unknown): PlannedSessionSnapshot {
  const input = object(value, 'planned')
  return { ...normalizeBlock(input), blockId: uuid(input.blockId, 'planned.blockId'), timeZone: zone(input.timeZone, 'planned.timeZone') }
}
export function normalizeStudyAllocation(value: unknown, context: SessionValidationContext, path = 'allocation'): StudyAllocation {
  assertInstant(context.planningInstant)
  const input = object(value, path)
  const moduleId = uuid(input.moduleId, `${path}.moduleId`)
  if (context.moduleIds && !context.moduleIds.includes(moduleId)) fail(`${path}.moduleId`, 'Das tatsächlich gelernte Modul ist nicht im übergebenen Modulkatalog vorhanden.')
  const timeZone = zone(input.timeZone, `${path}.timeZone`), day = date(input.date, `${path}.date`)
  if (day > dateInZone(context.planningInstant, timeZone)) fail(`${path}.date`, 'Tatsächliche Lernleistung darf nicht in der Zukunft liegen.')
  // A local day can contain 25 hours; interval-based entries use actual elapsed time.
  const minutes = integer(input.minutes, `${path}.minutes`, 1, 1500)
  const startedAt = nullable(input.startedAt, v => instant(v, `${path}.startedAt`))
  const endedAt = nullable(input.endedAt, v => instant(v, `${path}.endedAt`))
  if ((startedAt === null) !== (endedAt === null)) fail(path, 'Beginn und Ende müssen gemeinsam angegeben werden.')
  if (startedAt && endedAt) {
    const start = Date.parse(startedAt), end = Date.parse(endedAt)
    if (end <= start || end > Date.parse(context.planningInstant) || end - start !== minutes * 60000) fail(path, 'Lernminuten müssen zur tatsächlichen verstrichenen Zeit passen; das Ende darf nicht in der Zukunft liegen.')
    if (dateInZone(startedAt, timeZone) !== day || dateInZone(new Date(end - 1).toISOString(), timeZone) !== day) fail(path, 'Lernintervalle über Mitternacht müssen in Tagesanteile aufgeteilt werden.')
  }
  return { id: uuid(input.id, `${path}.id`), moduleId, date: day, timeZone, minutes, startedAt, endedAt,
    taskId: nullable(input.taskId, v => ref(v, `${path}.taskId`)), materialId: nullable(input.materialId, v => ref(v, `${path}.materialId`)), feedback: normalizeSessionFeedback(input.feedback, `${path}.feedback`) }
}
export function normalizeStudySession(value: unknown, context: SessionValidationContext): StudySession {
  assertInstant(context.planningInstant)
  const input = object(value, 'session')
  const createdAt = instant(input.createdAt, 'createdAt'), updatedAt = instant(input.updatedAt, 'updatedAt')
  if (updatedAt < createdAt || updatedAt > context.planningInstant) fail('updatedAt', 'Ungültige Reihenfolge oder zukünftige Session-Zeitstempel.')
  if (!Array.isArray(input.allocations)) fail('allocations', 'Lernanteile müssen als Liste angegeben werden.')
  const allocations = input.allocations.map((entry, i) => normalizeStudyAllocation(entry, context, `allocations.${i}`))
  validateAllocations(allocations)
  if (allocations.some(allocation => allocation.endedAt && allocation.endedAt > updatedAt)) fail('allocations', 'Eine Session darf nicht vor dem Ende ihrer Lernleistung aktualisiert worden sein.')
  if (allocations.some(allocation => allocation.date > dateInZone(updatedAt, allocation.timeZone))) fail('allocations', 'Lernleistung darf zum Erfassungszeitpunkt nicht in der Zukunft liegen.')
  const feedback = normalizeSessionFeedback(input.feedback)
  if (feedback?.moduleProgressPercent !== null && feedback?.moduleProgressPercent !== undefined) fail('feedback.moduleProgressPercent', 'Modulfortschritt bitte beim eindeutig zugeordneten Lernanteil angeben, nicht als Session-Gesamtwert.')
  const base = { id: uuid(input.id, 'id'), revision: integer(input.revision, 'revision', 1), commandId: uuid(input.commandId, 'commandId'), createdAt, updatedAt, allocations, feedback }
  if (input.kind === 'spontaneous') {
    if (input.planned !== null || input.outcome !== null || !allocations.length) fail('kind', 'Spontanes Lernen benötigt Lernleistung, aber keinen geplanten Termin oder dessen Ergebnis.')
    return { ...base, kind: 'spontaneous', planned: null, outcome: null }
  }
  if (input.kind !== 'planned') fail('kind', 'Unbekannte Session-Art.')
  const planned = normalizePlannedSnapshot(input.planned)
  if (!['completed', 'partial', 'skipped', 'changed'].includes(input.outcome as string)) fail('outcome', 'Unzulässiges Session-Ergebnis.')
  if (input.outcome === 'skipped' ? allocations.length !== 0 : allocations.length === 0) fail('allocations', 'Ausgefallene Einheiten haben keine Lernanteile; andere Ergebnisse benötigen tatsächliche Lernleistung.')
  const originalModuleStudied = allocations.some(allocation => allocation.moduleId === planned.moduleId)
  if ((input.outcome === 'completed' || input.outcome === 'partial') && !originalModuleStudied) fail('outcome', 'Für dieses Ergebnis muss am ursprünglich geplanten Modul gelernt worden sein.')
  if (input.outcome === 'changed' && originalModuleStudied) fail('outcome', 'Bei einem vollständigen Modulwechsel darf keine Lernzeit dem ursprünglichen Modul zugerechnet werden; gemischtes Lernen als teilweise oder vollständig erledigt erfassen.')
  return { ...base, kind: 'planned', planned, outcome: input.outcome as 'completed' | 'partial' | 'skipped' | 'changed' }
}

/** New writes only. Persisted sessions and audit replay retain their original contents. */
export function assertSessionFeedbackForWrite(session: StudySession): void {
  if (session.kind === 'planned' && session.outcome === 'skipped' && session.feedback?.understanding != null) {
    fail('feedback.understanding', 'Bei „Nicht gelernt“ ist keine Verständnisbewertung möglich. Eine Notiz ist weiterhin erlaubt.')
  }
}

/** Only effective current revisions belong here; an audit history is not a second source of learning credit. */
export function normalizeStudySessions(values: readonly unknown[], context: SessionValidationContext): StudySession[] {
  const sessions = values.map(value => normalizeStudySession(value, context))
  const unique = (ids: string[], path: string) => { if (new Set(ids).size !== ids.length) fail(path, 'Doppelte IDs oder doppelte wirksame Rückmeldungen sind nicht erlaubt.') }
  unique(sessions.map(session => session.id), 'sessions')
  unique(sessions.map(session => session.commandId), 'commands')
  unique(sessions.flatMap(session => session.kind === 'planned' ? [session.planned.blockId] : []), 'planned.blockId')
  const allocations = sessions.flatMap(session => session.allocations)
  validateAllocations(allocations)
  return sessions
}

function validateAllocations(allocations: StudyAllocation[]): void {
  if (new Set(allocations.map(allocation => allocation.id)).size !== allocations.length) fail('allocations', 'Doppelte Lernanteil-IDs sind nicht erlaubt.')
  const exact = allocations.filter(allocation => allocation.startedAt && allocation.endedAt).sort((a, b) => a.startedAt!.localeCompare(b.startedAt!))
  let previousEnd = -Infinity
  for (const allocation of exact) {
    if (Date.parse(allocation.startedAt!) < previousEnd) fail('allocations', 'Tatsächlich erfasste Lernintervalle überschneiden sich.')
    previousEnd = Date.parse(allocation.endedAt!)
  }
}
