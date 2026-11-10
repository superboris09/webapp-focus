export type LearningBlockInput = {
  moduleId: string
  date: string
  startTime: string
  endTime: string
  goal: string
}

export type LearningBlock = LearningBlockInput & {
  id: string
  createdAt: string
  updatedAt: string
}
