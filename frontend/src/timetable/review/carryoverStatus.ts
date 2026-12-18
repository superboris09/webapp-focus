import { addDays } from '../learning-blocks/calendar'
import type { LearningActivityDocument } from '../learning-activity/types'

/** Consent and existing calendar records are separate facts, never inferred from a success string. */
export function carryoverStatus(document: LearningActivityDocument | null, sourceWeek: string) {
  const receipt = document?.carryoverReceipts?.find(value => value.sourceWeekStart === sourceWeek)
  if (!receipt || !document) return null
  const end = addDays(receipt.targetWeekStart, 6)
  const acceptedBlockIds = new Set(document.acceptedPlans.filter(plan => plan.acceptedAt > receipt.confirmedAt).flatMap(plan => plan.blockIds))
  const adaptiveBlockIds = new Set(document.rescheduleReceipts?.filter(plan => plan.appliedAt > receipt.confirmedAt).flatMap(plan => [...plan.addedBlockIds, ...plan.changedBlockIds]) ?? [])
  const modules = new Set(receipt.targets.map(target => target.moduleId))
  const calendarBlocks = document.blocks.filter(block => block.source === 'planner' && modules.has(block.moduleId)
    && block.date >= receipt.targetWeekStart && block.date <= end && (acceptedBlockIds.has(block.id) || adaptiveBlockIds.has(block.id)))
  return { receipt, minutes: receipt.targets.reduce((sum, target) => sum + target.minutes, 0), calendarBlockCount: calendarBlocks.length }
}
