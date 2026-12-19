export type LearningBlockInput = {
  moduleId: string
  date: string
  startTime: string
  endTime: string
  goal: string
}

export type LearningBlockOrigin = { source: 'manual' } | {
  source: 'planner'
  planId: string
  proposalBlockId: string
  acceptedAt: string
}

export type LearningBlock = LearningBlockInput & LearningBlockOrigin & {
  id: string
  createdAt: string
  updatedAt: string
}
