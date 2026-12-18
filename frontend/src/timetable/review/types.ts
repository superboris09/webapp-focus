import type { LearningActivityDocument, WeeklyGoalSnapshot } from '../learning-activity/types'
import type { PlanningInput } from '../planning/engine/types'

export type CarryoverReceipt = {
  operationId: string
  requestFingerprint: string
  sourceWeekStart: string
  targetWeekStart: string
  sourceSnapshotId: string
  sourceSnapshotRevision: number
  sourceActivityRevision: number
  sourcePlanningRevision: number
  sourceTimeZone: string
  targetTimeZone: string
  confirmedAt: string
  targets: { moduleId: string; minutes: number; sourceTargetMinutes: number; sourceActualMinutes: number; unreportedMinutes: number; baseTargetMinutes: number }[]
}
export type WeeklyReportInput = {
  weekOf: string; timeZone: string; planningInstant: string; document: LearningActivityDocument
  modules: readonly { id: string; name: string }[]
}
export type CarryoverRecommendation = {
  sourceWeekStart: string; targetWeekStart: string; planningInstant: string
  sourceSnapshotId: string | null
  sourceSnapshotRevision: number | null
  sourceTimeZone: string; targetTimeZone: string
  targets: CarryoverReceipt['targets']
  messages: string[]
}
export type CarryoverPreview = CarryoverRecommendation & {
  operationId: string; sourceVersion: string; activityRevision: number; planningRevision: number
}
export type CarryoverBatch = { receipt: CarryoverReceipt; expectedRevision: number; goalSnapshot?: WeeklyGoalSnapshot }
export type ReviewPlanningInput = { report: WeeklyReportInput; nextWeek: PlanningInput }
