import { mt } from './moduleText.ts'
import type { ModuleService } from './module.service.ts'
import type { StudyModule } from './module.types.ts'

export type ModuleSnapshot = {
  modules: readonly StudyModule[]
  isLoading: boolean
  isSaving: boolean
  hasLoaded: boolean
  error: Error | null
}

/** Serialisiert Laden und Schreiben auch bei einem späteren asynchronen API-Adapter. */
export class ModuleStore {
  private readonly service: ModuleService
  private snapshot: ModuleSnapshot = { modules: [], isLoading: false, isSaving: false, hasLoaded: false, error: null }
  private readonly listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private initialLoad: Promise<void> | undefined
  private loads = 0
  private saves = 0

  constructor(service: ModuleService) {
    this.service = service
  }

  getSnapshot = (): ModuleSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(patch: Partial<ModuleSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch, isLoading: this.loads > 0, isSaving: this.saves > 0 }
    this.listeners.forEach(listener => listener())
  }

  private enqueue<T>(kind: 'load' | 'save', operation: () => Promise<T>): Promise<T> {
    if (kind === 'load') this.loads++
    else this.saves++
    this.publish({})
    const result = this.queue.then(async () => {
      this.publish({ error: null })
      try {
        return await operation()
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error(mt('modules.operationFailed'), { cause })
        this.publish({ error })
        throw error
      } finally {
        if (kind === 'load') this.loads--
        else this.saves--
        this.publish({})
      }
    })
    // Ein Fehler darf spätere Operationen nicht blockieren.
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }

  ensureLoaded = (): Promise<void> => {
    this.initialLoad ??= this.reload()
    return this.initialLoad
  }

  reload = (): Promise<void> => this.enqueue('load', async () => {
    const modules = await this.service.list()
    this.publish({ modules, hasLoaded: true })
  })

  create = (input: unknown): Promise<StudyModule> => this.enqueue('save', async () => {
    const module = await this.service.create(input)
    this.publish({ modules: [...this.snapshot.modules.filter(item => item.id !== module.id), module] })
    return module
  })

  update = (id: string, input: unknown): Promise<StudyModule> => this.enqueue('save', async () => {
    const module = await this.service.update(id, input)
    const exists = this.snapshot.modules.some(item => item.id === id)
    this.publish({ modules: exists
      ? this.snapshot.modules.map(item => item.id === id ? module : item)
      : [...this.snapshot.modules, module] })
    return module
  })

  remove = (id: string): Promise<void> => this.enqueue('save', async () => {
    await this.service.remove(id)
    this.publish({ modules: this.snapshot.modules.filter(item => item.id !== id) })
  })
}
