import type { LearningBlockService } from './service.ts'
import type { LearningBlock } from './types.ts'
import type { AcceptPlanRequest } from '../planning/acceptance'
import type { PlanAcceptanceResult } from './acceptance.types'

type Snapshot = { blocks: readonly LearningBlock[]; hasLoaded: boolean; isLoading: boolean; isSaving: boolean; error: Error | null }

/** Serialize reads and writes; failed writes leave the displayed blocks unchanged. */
export class LearningBlockStore {
  private readonly service: LearningBlockService
  private snapshot: Snapshot = { blocks: [], hasLoaded: false, isLoading: false, isSaving: false, error: null }
  private readonly listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private initialLoad: Promise<void> | undefined
  private loads = 0
  private saves = 0
  constructor(service: LearningBlockService) { this.service = service }
  getSnapshot = (): Snapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private publish(patch: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch, isLoading: this.loads > 0, isSaving: this.saves > 0 }
    this.listeners.forEach(listener => listener())
  }
  private enqueue<T>(kind: 'load' | 'save', operation: () => Promise<T>): Promise<T> {
    if (kind === 'load') this.loads++
    else this.saves++
    this.publish({})
    const result = this.queue.then(async () => {
      this.publish({ error: null })
      try { return await operation() }
      catch (cause) {
        const error = cause instanceof Error ? cause : new Error('Die Lernblock-Operation ist fehlgeschlagen.', { cause })
        this.publish({ error })
        throw error
      } finally {
        if (kind === 'load') this.loads--
        else this.saves--
        this.publish({})
      }
    })
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }
  ensureLoaded = (): Promise<void> => { this.initialLoad ??= this.reload(); return this.initialLoad }
  reload = (): Promise<void> => this.enqueue('load', async () => {
    const blocks = await this.service.list()
    this.publish({ blocks, hasLoaded: true })
  })
  create = (input: unknown): Promise<LearningBlock> => this.enqueue('save', async () => {
    const block = await this.service.create(input)
    this.publish({ blocks: [...this.snapshot.blocks, block] })
    return block
  })
  update = (id: string, input: unknown): Promise<LearningBlock> => this.enqueue('save', async () => {
    const block = await this.service.update(id, input)
    this.publish({ blocks: [...this.snapshot.blocks.filter(item => item.id !== id), block] })
    return block
  })
  remove = (id: string): Promise<void> => this.enqueue('save', async () => {
    await this.service.remove(id)
    this.publish({ blocks: this.snapshot.blocks.filter(block => block.id !== id) })
  })
  acceptPlan = (request: AcceptPlanRequest): Promise<PlanAcceptanceResult> => {
    const captured = structuredClone(request)
    return this.enqueue('save', async () => {
      const result = await this.service.acceptPlan(captured)
      this.publish({ blocks: result.blocks, hasLoaded: true })
      return result
    })
  }
}
