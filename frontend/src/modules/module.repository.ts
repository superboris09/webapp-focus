import { mt } from './moduleText.ts'
import type { ModuleInput, StudyModule } from './module.types.ts'

export interface ModuleRepository {
  list(): Promise<StudyModule[]>
  getById(id: string): Promise<StudyModule | null>
  create(input: ModuleInput): Promise<StudyModule>
  update(id: string, input: ModuleInput): Promise<StudyModule>
  remove(id: string): Promise<void>
}

export class ModuleNotFoundError extends Error {
  constructor(id: string) {
    super(mt('modules.notFound', { id }))
    this.name = 'ModuleNotFoundError'
  }
}
