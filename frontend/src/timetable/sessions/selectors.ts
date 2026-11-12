import type { LearningBlockInput } from '../learning-blocks/types'
import { createPlanningClock } from '../planning/engine/clock'
import { normalizeStudySessions } from './validation'
import { assertInstant, assertZone } from './time'
import type { StudySession, SessionStatus } from './types'

export function sessionStatus(block: LearningBlockInput & { id: string }, sessions: readonly StudySession[], planningInstant: string, timeZone: string): SessionStatus {
  assertInstant(planningInstant); assertZone(timeZone)
  const effective = normalizeStudySessions(sessions, { planningInstant })
  const reported = effective.find(session => session.kind === 'planned' && session.planned.blockId === block.id)
  if (reported?.kind === 'planned') return reported.outcome
  const range = createPlanningClock(timeZone, planningInstant).instantRange(block.date, block.startTime, block.endTime)
  const now = Date.parse(planningInstant)
  return now >= range.end ? 'feedback-open' : now < range.start ? 'planned' : 'in-progress'
}
