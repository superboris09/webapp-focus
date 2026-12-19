import type { StudyAllocation, StudySession, SessionOutcome } from './types'
import { block, id } from '../planning/engine/fixtures'
export { block, id }
export const now = '2026-11-11T12:00:00.000Z'
export function allocation(number = 1, patch: Partial<StudyAllocation> = {}): StudyAllocation {
  return { id: id(200 + number), moduleId: id(1), date: '2026-11-09', timeZone: 'Europe/Berlin', minutes: 40,
    startedAt: null, endedAt: null, taskId: null, materialId: null, feedback: null, ...patch }
}
export function session(outcome: SessionOutcome = 'partial', number = 1): StudySession {
  const planned = block(number)
  return { id: id(300 + number), commandId: id(400 + number), revision: 1, createdAt: now, updatedAt: now,
    kind: 'planned', planned: { blockId: planned.id, moduleId: planned.moduleId, date: planned.date, startTime: planned.startTime, endTime: planned.endTime, goal: planned.goal, timeZone: 'Europe/Berlin' }, outcome,
    feedback: null, allocations: outcome === 'skipped' ? [] : [allocation(number, { moduleId: outcome === 'changed' ? id(2) : id(1) })] }
}
