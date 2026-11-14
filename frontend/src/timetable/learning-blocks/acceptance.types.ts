import type { LearningBlock, LearningBlockInput } from './types'
import type { WeeklyGoalSnapshot } from '../learning-activity/types'

export type PlanAcceptanceReceipt = {
  planId: string
  requestFingerprint: string
  acceptedAt: string
  blockIds: string[]
  proposalBlockIds: string[]
}
export type PlanAcceptanceBatch = {
  planId: string
  requestFingerprint: string
  acceptedAt: string
  expectedBlocks: readonly LearningBlock[]
  expectedSourceVersion: string
  expectedPlanningRevision: number
  proposals: { proposalBlockId: string; input: LearningBlockInput }[]
  goalSnapshot?: WeeklyGoalSnapshot
}
export type PlanAcceptanceResult = {
  blocks: LearningBlock[]
  receipt: PlanAcceptanceReceipt
  alreadyAccepted: boolean
}
