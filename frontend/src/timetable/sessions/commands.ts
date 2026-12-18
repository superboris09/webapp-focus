import type { SessionCommand, SessionState, SessionValidationContext } from './types'
import { normalizeStudySession, normalizeStudySessions, SessionValidationError } from './validation'
import { isModuleId } from '../../modules/module.validation'

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  return JSON.stringify(value)
}
export class SessionRevisionConflictError extends Error {
  constructor() { super('Die Session wurde zwischenzeitlich geändert. Bitte den aktuellen Stand prüfen.'); this.name = 'SessionRevisionConflictError' }
}

/** Pure future persistence contract. No store, repository, clock reads, or generated identities. */
export function applySessionCommand(state: SessionState, command: SessionCommand, context: SessionValidationContext): { state: SessionState; alreadyApplied: boolean } {
  const existingSessions = normalizeStudySessions(state.sessions, { planningInstant: context.planningInstant })
  if (new Set(state.receipts.map(receipt => receipt.commandId)).size !== state.receipts.length || state.receipts.some(receipt =>
    !isModuleId(receipt.commandId) || !isModuleId(receipt.sessionId) || !Number.isSafeInteger(receipt.revision) || receipt.revision < 1 || typeof receipt.fingerprint !== 'string' || !receipt.fingerprint)) {
    throw new SessionValidationError('receipts', 'Ungültige oder doppelte Aktionsquittungen.')
  }
  if (!isModuleId(command.commandId) || command.session.commandId !== command.commandId || !Number.isSafeInteger(command.expectedRevision) || command.expectedRevision < 0) {
    throw new SessionValidationError('command', 'Ungültige Aktion oder Ausgangsrevision.')
  }
  const session = normalizeStudySession(command.session, { planningInstant: context.planningInstant })
  const fingerprint = canonical({ ...command, session })
  const receipt = state.receipts.find(receipt => receipt.commandId === command.commandId)
  if (receipt) {
    if (receipt.fingerprint !== fingerprint) throw new SessionRevisionConflictError()
    return { state: structuredClone(state), alreadyApplied: true }
  }
  const previous = existingSessions.find(previous => previous.id === session.id)
  if (context.moduleIds && session.allocations.some(allocation => !context.moduleIds!.includes(allocation.moduleId)
    && !previous?.allocations.some(old => old.id === allocation.id && old.moduleId === allocation.moduleId))) {
    throw new SessionValidationError('moduleId', 'Eine neue Modulreferenz ist nicht im übergebenen Katalog vorhanden.')
  }
  if ((previous?.revision ?? 0) !== command.expectedRevision || session.revision !== command.expectedRevision + 1) throw new SessionRevisionConflictError()
  if (previous && (previous.createdAt !== session.createdAt || previous.updatedAt > session.updatedAt
    || previous.kind !== session.kind || canonical(previous.planned) !== canonical(session.planned))) {
    throw new SessionValidationError('session', 'Eine Korrektur muss Identität, Erstellungszeit und ursprünglichen Termin erhalten.')
  }
  const sessions = normalizeStudySessions([...existingSessions.filter(previous => previous.id !== session.id), session], { planningInstant: context.planningInstant })
    .sort((a, b) => a.id.localeCompare(b.id))
  return { state: { sessions, receipts: [...structuredClone(state.receipts), { commandId: command.commandId, fingerprint, sessionId: session.id, revision: session.revision }] }, alreadyApplied: false }
}
