import type { StudyModule } from '../../../modules/module.types'
import type { LearningBlock } from '../../learning-blocks/types'
import type { DeepReadonly, PlanningSettings } from '../types'
import type { StudySession } from '../../sessions/types'

export type MinuteInterval = { start: number; end: number }
export type PlanningRules = {
  version: string
  weights: { exam: number; pressure: number; difficulty: number; attempt: number; credits: number }
  nearExamDays: number
  attemptReference: number
  creditReference: number
}
export type PlanningInput = {
  weekOf: string
  /** ISO UTC instant, including milliseconds. No implicit current time. */
  planningInstant: string
  settings: DeepReadonly<PlanningSettings>
  modules: readonly DeepReadonly<StudyModule>[]
  existingBlocks: readonly DeepReadonly<LearningBlock>[]
  /** Omitted only for legacy callers; application workflows always supply effective sessions. */
  sessions?: readonly DeepReadonly<StudySession>[]
  weeklyGoalAdditions?: readonly { moduleId: string; minutes: number }[]
  rules?: DeepReadonly<PlanningRules>
}
export type PlanningWarning = { code: string; message: string; moduleId?: string; date?: string }
export type ResolvedCommitment = {
  occurrenceId: string
  commitmentId: string
  occurrenceDate: string
  date: string
  startTime: string
  endTime: string
  title: string
}
export type ProposedBlock = {
  proposalId: string
  moduleId: string
  date: string
  startTime: string
  endTime: string
}
export type PriorityExplanation = {
  score: number
  components: { factor: keyof PlanningRules['weights']; points: number; explanation: string }[]
  estimatedMinutesBeforeExam: number | null
}
export type ModulePlanSummary = {
  moduleId: string
  name: string
  requestedMinutes: number
  weeklyGoalMinutes?: number | null
  existingMinutes: number
  actualMinutes?: number
  futureReservedMinutes?: number
  pastUnreportedMinutes?: number
  openWeeklyGoalMinutes?: number | null
  remainingTotalMinutes?: number | null
  creditedMinutes: number
  additionalNeededMinutes: number
  proposedMinutes: number
  unplannedMinutes: number
  demandSource: 'weekly-target' | 'remaining-effort' | 'unknown' | 'excluded'
  priority: PriorityExplanation
}
export type PlanningBottleneck = {
  kind: 'capacity' | 'constraints' | 'heuristic'
  moduleIds: string[]
  unplannedMinutes: number
  /** Conditions contributing to this diagnostic; only provenShortfallMinutes is a mathematical lower bound. */
  causes: ('weekly-limit' | 'daily-limit' | 'fixed-commitment' | 'absence' | 'past-time' | 'exam-cutoff' | 'module-limit' | 'minimum-block' | 'minimum-break' | 'heuristic')[]
  provenShortfallMinutes: number
  message: string
}
export type WeekPlan = {
  weekStart: string
  weekEnd: string
  timeZone: string
  planningInstant: string
  rulesVersion: string
  blocks: ProposedBlock[]
  commitments: ResolvedCommitment[]
  modules: ModulePlanSummary[]
  warnings: PlanningWarning[]
  bottlenecks: PlanningBottleneck[]
  /** Optimistic hard upper bound, NOT a promise of achievable packing. */
  capacityUpperBoundMinutes: number
  additionalNeededMinutes: number
  proposedMinutes: number
  unplannedMinutes: number
}
export type PlanViolation = { code: string; message: string; proposalId?: string; date?: string }
