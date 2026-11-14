import { block, timestamp } from '../engine/fixtures'
import type { LearningBlock } from '../../learning-blocks/types'

export function automatic(number = 2, patch: Partial<LearningBlock> = {}): LearningBlock {
  return { ...block(number, { date: '2026-11-12' }), source: 'planner', planId: 'seed/plan', proposalBlockId: `seed/${number}`, acceptedAt: timestamp, ...patch } as LearningBlock
}
