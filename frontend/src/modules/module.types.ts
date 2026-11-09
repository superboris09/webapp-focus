export type ModuleDifficulty = 'easy' | 'medium' | 'hard'

export type ModuleInput = {
  name: string
  examDate: string | null
  creditPoints: number
  examAttempt: number
  difficulty: ModuleDifficulty
}

export type StudyModule = ModuleInput & {
  id: string
  createdAt: string
  updatedAt: string
}
