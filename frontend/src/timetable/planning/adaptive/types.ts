import type { LearningBlock, LearningBlockInput } from '../../learning-blocks/types'
import type { PlanningInput, WeekPlan } from '../engine/types'
import type { WeeklyGoalSnapshot } from '../../learning-activity/types'

export type AdaptiveInput = PlanningInput & { lockedBlockIds?: readonly string[] }
export type AdaptiveChange =
  | { kind: 'add'; after: LearningBlockInput & { proposalId: string }; reason: string }
  | { kind: 'move'; before: LearningBlock; after: LearningBlockInput & { proposalId: string }; reason: string }
  | { kind: 'remove'; before: LearningBlock; reason: string }
export type AdaptivePlan = {
  input: AdaptiveInput
  changes: AdaptiveChange[]
  unchangedIds: string[]
  protectedIds: string[]
  openGoals: { moduleId: string; goal: string; reason: string }[]
  protectedConflicts: string[]
  plan: WeekPlan
  needsAttention: boolean
}
export type ReschedulePreview = AdaptivePlan & {
  operationId: string
  sourceVersion: string
  activityRevision: number
  activityVersion: string
  planningRevision: number
  createdAt: string
  edited: boolean
}
export type RescheduleReceipt = {
  operationId: string
  requestFingerprint: string
  appliedAt: string
  addedBlockIds: string[]
  changedBlockIds: string[]
  archivedBlockIds: string[]
}
export type RescheduleBatch = {
  operationId: string
  requestFingerprint: string
  expectedRevision: number
  appliedAt: string
  changes: AdaptiveChange[]
  edited: boolean
  goalSnapshot?: WeeklyGoalSnapshot
}
export type RescheduleResult = { receipt: RescheduleReceipt; alreadyApplied: boolean }
