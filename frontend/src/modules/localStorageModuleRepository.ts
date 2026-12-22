import { ModuleNotFoundError, type ModuleRepository } from './module.repository.ts'
import { mt } from './moduleText.ts'
import type { ModuleInput, StudyModule } from './module.types.ts'
import { isModuleId, isRecord, isTimestamp, normalizeModuleInput, parseStoredModule } from './module.validation.ts'

export const MODULE_STORAGE_KEY = 'focus.demo.modules'
export type ModuleStorage = Pick<Storage, 'getItem' | 'setItem'>

export class ModuleStorageError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'ModuleStorageError'
  }
}

type RepositoryOptions = {
  storage?: ModuleStorage
  now?: () => string
  createId?: () => string
}

/** Operations read fresh data and write synchronously, without a stale in-memory cache.
 * localStorage does not provide transactions across browser tabs.
 */
export class LocalStorageModuleRepository implements ModuleRepository {
  private readonly options: RepositoryOptions

  constructor(options: RepositoryOptions = {}) {
    this.options = options
  }

  private storage(): ModuleStorage {
    return this.options.storage ?? globalThis.localStorage
  }

  private read(): StudyModule[] {
    try {
      const raw = this.storage().getItem(MODULE_STORAGE_KEY)
      if (raw === null) return []
      const data: unknown = JSON.parse(raw)
      if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.modules)) {
        throw new Error(mt('modules.unknownStorage'))
      }
      const modules = data.modules.map(parseStoredModule)
      if (new Set(modules.map(module => module.id)).size !== modules.length) {
        throw new Error(mt('modules.duplicateIds'))
      }
      return modules
    } catch (cause) {
      throw new ModuleStorageError(mt('modules.readFailed'), cause)
    }
  }

  private write(modules: StudyModule[]): void {
    try {
      this.storage().setItem(MODULE_STORAGE_KEY, JSON.stringify({ version: 1, modules }))
    } catch (cause) {
      throw new ModuleStorageError(mt('modules.saveFailed'), cause)
    }
  }

  private timestamp(): string {
    const value = (this.options.now ?? (() => new Date().toISOString()))()
    if (!isTimestamp(value)) throw new Error(mt('modules.invalidTimestamp'))
    return value
  }

  async list(): Promise<StudyModule[]> {
    return this.read()
  }

  async getById(id: string): Promise<StudyModule | null> {
    return this.read().find(module => module.id === id) ?? null
  }

  async create(input: ModuleInput): Promise<StudyModule> {
    const normalized = normalizeModuleInput(input)
    const modules = this.read()
    const id = (this.options.createId ?? (() => globalThis.crypto.randomUUID()))()
    if (!isModuleId(id) || modules.some(module => module.id === id)) throw new Error(mt('modules.invalidId'))
    const timestamp = this.timestamp()
    const module = { ...normalized, id, createdAt: timestamp, updatedAt: timestamp }
    this.write([...modules, module])
    return module
  }

  async update(id: string, input: ModuleInput): Promise<StudyModule> {
    const normalized = normalizeModuleInput(input)
    const modules = this.read()
    const current = modules.find(module => module.id === id)
    if (!current) throw new ModuleNotFoundError(id)
    const module = { ...normalized, id: current.id, createdAt: current.createdAt,
      updatedAt: [current.updatedAt, this.timestamp()].sort().at(-1)! }
    this.write(modules.map(item => item.id === id ? module : item))
    return module
  }

  async remove(id: string): Promise<void> {
    const modules = this.read()
    if (!modules.some(module => module.id === id)) throw new ModuleNotFoundError(id)
    this.write(modules.filter(module => module.id !== id))
  }
}
