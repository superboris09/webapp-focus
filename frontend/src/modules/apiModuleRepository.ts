import { learningJson, LearningSyncError } from '../learning-sync/http'
import { ModuleNotFoundError, type ModuleRepository } from './module.repository'
import type { ModuleInput, StudyModule } from './module.types'
import { parseStoredModule } from './module.validation'
import { ModuleStorageError } from './localStorageModuleRepository'

type ModuleSet = { revision: number; modules: unknown[] }

export class ApiModuleRepository implements ModuleRepository {
  async list(): Promise<StudyModule[]> {
    const body = await learningJson<ModuleSet>('/api/study-modules')
    if (!Array.isArray(body.modules)) throw new ModuleStorageError('The account subjects could not be read.')
    return body.modules.map((row) => parseStoredModule(row))
  }

  async revision(): Promise<number> {
    const body = await learningJson<ModuleSet>('/api/study-modules')
    return body.revision
  }

  async getById(id: string): Promise<StudyModule | null> {
    try {
      return parseStoredModule(await learningJson<unknown>(`/api/study-modules/${encodeURIComponent(id)}`))
    } catch (cause) {
      if (cause instanceof LearningSyncError && cause.status === 404) return null
      throw cause
    }
  }

  async create(input: ModuleInput): Promise<StudyModule> {
    return parseStoredModule(await learningJson<unknown>('/api/study-modules', { method: 'POST', body: input }))
  }

  async update(id: string, input: ModuleInput): Promise<StudyModule> {
    try {
      return parseStoredModule(
        await learningJson<unknown>(`/api/study-modules/${encodeURIComponent(id)}`, { method: 'PUT', body: input }),
      )
    } catch (cause) {
      if (cause instanceof LearningSyncError && cause.status === 404) throw new ModuleNotFoundError(id)
      throw cause
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await learningJson(`/api/study-modules/${encodeURIComponent(id)}`, { method: 'DELETE' })
    } catch (cause) {
      if (cause instanceof LearningSyncError && cause.status === 404) throw new ModuleNotFoundError(id)
      throw cause
    }
  }

  async replace(modules: StudyModule[], expectedRevision: number): Promise<void> {
    await learningJson('/api/study-modules', { method: 'PUT', body: { expectedRevision, modules } })
  }
}
