import type { LearningBlock } from '../learning-blocks/types'
import { normalizeStudySession, SessionValidationError } from './validation'
import type { SessionCommand, SessionOutcome, StudyAllocation, StudySession } from './types'
import type { LearningActivityDocument } from '../learning-activity/types'

export const statusLabels = { planned: 'Geplant', 'in-progress': 'Laufend', 'feedback-open': 'Rückmeldung offen',
  completed: 'Abgeschlossen', partial: 'Teilweise geschafft', skipped: 'Ausgefallen', changed: 'Anderes Modul gelernt' } as const
export function understandingLabel(value: number | null | undefined): string {
  return value == null ? 'Keine Einschätzung' : value >= 4 ? 'Gut verstanden' : value >= 2 ? 'Teilweise verstanden' : 'Kaum verstanden'
}
export type AllocationDraft = { id: string; moduleId: string; date: string; minutes: string; minutesOnly: boolean; original?: StudyAllocation }
export type SessionDraft = { outcome: SessionOutcome | ''; allocations: AllocationDraft[]; understanding: string; note: string }
export function changeSessionOutcome(draft: SessionDraft, outcome: SessionOutcome | '', plannedModuleId: string): SessionDraft {
  return { ...draft, outcome, understanding: outcome === 'skipped' ? '' : draft.understanding,
    allocations: draft.allocations.map(row => row.moduleId === plannedModuleId && outcome === 'changed' ? { ...row, moduleId: '' }
      : !row.moduleId && (outcome === 'completed' || outcome === 'partial') ? { ...row, moduleId: plannedModuleId } : row) }
}
export function newAllocation(moduleId: string, date: string, createId = () => crypto.randomUUID()): AllocationDraft {
  return { id: createId(), moduleId, date, minutes: '', minutesOnly: true }
}
export function createSessionDraft(existing: StudySession | undefined, block: LearningBlock | undefined, date: string, createId = () => crypto.randomUUID()): SessionDraft {
  const known = existing?.kind === 'planned' ? existing.planned : block
  return { outcome: existing?.outcome ?? '', understanding: existing?.outcome === 'skipped' ? '' : existing?.feedback?.understanding?.toString() ?? '', note: existing?.feedback?.note ?? '',
    allocations: existing?.allocations.length ? existing.allocations.map(part => ({ id: part.id, moduleId: part.moduleId, date: part.date,
      minutes: String(part.minutes), minutesOnly: !part.startedAt, original: structuredClone(part) })) : [newAllocation(known?.moduleId ?? '', known?.date ?? date, createId)] }
}
/** Rebase only after explicit review; never turn a missing planned block into spontaneous learning. */
export function resolveSessionBaseline(document: LearningActivityDocument, previous: StudySession | undefined, plannedBlockId?: string) {
  const existing = previous ? document.sessions.find(session => session.id === previous.id)
    : plannedBlockId ? document.sessions.find(session => session.kind === 'planned' && session.planned.blockId === plannedBlockId) : undefined
  if (previous && !existing) throw new Error('Die ursprüngliche Rückmeldung ist nicht mehr verfügbar. Bitte schließe die Eingabe und prüfe die Lernhistorie.')
  const block = plannedBlockId ? [...document.blocks, ...document.archivedBlocks.map(entry => entry.block)].find(block => block.id === plannedBlockId) : undefined
  if (plannedBlockId && !existing && !block) throw new Error('Der ursprüngliche Lernblock ist nicht mehr verfügbar. Die Eingaben wurden nicht als spontane Lernzeit gespeichert.')
  return { existing, block, revision: document.revision }
}
/** No planned minutes are copied. The original snapshot and retained allocation metadata survive corrections. */
export function buildSessionCommand(draft: SessionDraft, options: {
  existing?: StudySession; block?: LearningBlock; timeZone: string; now: string; createId?: () => string
}): SessionCommand {
  const { existing, block, timeZone, now, createId = () => crypto.randomUUID() } = options
  const planned = existing?.kind === 'planned' ? existing.planned : block ? {
    blockId: block.id, moduleId: block.moduleId, date: block.date, startTime: block.startTime, endTime: block.endTime, goal: block.goal, timeZone,
  } : null
  if (planned && !draft.outcome) throw new SessionValidationError('outcome', 'Bitte wähle, wie die Lerneinheit gelaufen ist.')
  const allocations = planned && draft.outcome === 'skipped' ? [] : draft.allocations.map((row, index) => {
    if (!row.moduleId) throw new SessionValidationError(`allocations.${index}.moduleId`, 'Bitte wähle das tatsächlich gelernte Modul.')
    if (!/^\d+$/.test(row.minutes) || Number(row.minutes) < 1 || Number(row.minutes) > 1500) throw new SessionValidationError(`allocations.${index}.minutes`, 'Bitte gib die tatsächlich gelernten Minuten als ganze Zahl zwischen 1 und 1500 an.')
    return { ...row.original, id: row.id, moduleId: row.moduleId, date: row.date, minutes: Number(row.minutes),
      timeZone: row.original?.timeZone ?? planned?.timeZone ?? timeZone,
      startedAt: row.minutesOnly ? null : row.original?.startedAt ?? null, endedAt: row.minutesOnly ? null : row.original?.endedAt ?? null,
      taskId: row.original?.taskId ?? null, materialId: row.original?.materialId ?? null, feedback: row.original?.feedback ?? null }
  })
  const commandId = createId()
  const understanding = planned && draft.outcome === 'skipped' ? '' : draft.understanding
  const base = { id: existing?.id ?? createId(), commandId, revision: (existing?.revision ?? 0) + 1,
    createdAt: existing?.createdAt ?? now, updatedAt: now, allocations,
    feedback: understanding || draft.note.trim() ? { understanding: understanding ? Number(understanding) : null, moduleProgressPercent: null, note: draft.note } : null }
  const session = normalizeStudySession(planned ? { ...base, kind: 'planned', planned, outcome: draft.outcome } : { ...base, kind: 'spontaneous', planned: null, outcome: null }, { planningInstant: now })
  return { commandId, expectedRevision: existing?.revision ?? 0, session }
}

/** Keep command identity and timestamp stable on an unchanged retry after a storage failure. */
export class SessionSubmission {
  private cached: { key: string; command: SessionCommand } | undefined
  prepare(draft: SessionDraft, options: Parameters<typeof buildSessionCommand>[1]): SessionCommand {
    const key = JSON.stringify({ draft, existing: options.existing, block: options.existing ? undefined : options.block, timeZone: options.timeZone })
    if (this.cached?.key === key) return structuredClone(this.cached.command)
    const command = buildSessionCommand(draft, options)
    this.cached = { key, command }
    return structuredClone(command)
  }
  reset() { this.cached = undefined }
}
