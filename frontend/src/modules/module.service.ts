import { ModuleNotFoundError, type ModuleRepository } from './module.repository.ts'
import type { StudyModule } from './module.types.ts'
import { isModuleId, normalizeModuleInput } from './module.validation.ts'

/** Gemeinsame Eintrittsstelle für Moduloperationen, unabhängig vom Speicheradapter. */
export class ModuleService {
  private readonly repository: ModuleRepository

  constructor(repository: ModuleRepository) {
    this.repository = repository
  }

  async list(): Promise<StudyModule[]> {
    return this.repository.list()
  }

  async getById(id: string): Promise<StudyModule> {
    if (!isModuleId(id)) throw new ModuleNotFoundError(id)
    const module = await this.repository.getById(id)
    if (!module) throw new ModuleNotFoundError(id)
    return module
  }

  async create(input: unknown): Promise<StudyModule> {
    return this.repository.create(normalizeModuleInput(input))
  }

  async update(id: string, input: unknown): Promise<StudyModule> {
    const normalized = normalizeModuleInput(input)
    await this.getById(id)
    return this.repository.update(id, normalized)
  }

  async remove(id: string): Promise<void> {
    await this.getById(id)
    await this.repository.remove(id)
  }
}
