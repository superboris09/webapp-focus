import type { LearningBlockRepository } from './repository.ts'
import { LearningBlockNotFoundError } from './repository.ts'
import { LearningBlockValidationError, normalizeBlock } from './validation.ts'
import type { LearningBlock } from './types.ts'

/** Module identities are resolved by the existing module state, never copied into blocks. */
export class LearningBlockService {
  private readonly repository: LearningBlockRepository
  private readonly moduleExists: (id: string) => boolean | Promise<boolean>
  constructor(repository: LearningBlockRepository, moduleExists: (id: string) => boolean | Promise<boolean>) {
    this.repository = repository
    this.moduleExists = moduleExists
  }
  list(): Promise<LearningBlock[]> { return this.repository.list() }
  async create(input: unknown): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    if (!await this.moduleExists(normalized.moduleId)) throw new LearningBlockValidationError({ moduleId: 'Das ausgewählte Modul existiert nicht mehr.' })
    return this.repository.create(normalized)
  }
  async update(id: string, input: unknown): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    const current = (await this.repository.list()).find(block => block.id === id)
    if (!current) throw new LearningBlockNotFoundError()
    // Orphans remain editable. Selecting a different module requires an existing module.
    if (normalized.moduleId !== current.moduleId && !await this.moduleExists(normalized.moduleId)) {
      throw new LearningBlockValidationError({ moduleId: 'Das ausgewählte Modul existiert nicht mehr.' })
    }
    return this.repository.update(id, normalized)
  }
  remove(id: string): Promise<void> { return this.repository.remove(id) }
}
