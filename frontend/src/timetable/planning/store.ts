import type { PlanningService } from './service.ts'
import type { DeepReadonly, PlanningDocument } from './types.ts'
import { t } from '../../i18n/translate'

export type PlanningSnapshot = {
  document: DeepReadonly<PlanningDocument> | null
  hasLoaded: boolean
  isLoading: boolean
  isSaving: boolean
  error: Error | null
}

function freeze<T>(value: T): DeepReadonly<T> {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(child => { freeze(child) })
    Object.freeze(value)
  }
  return value as DeepReadonly<T>
}

/** One shared instance per future provider. No React, browser storage, or global singleton here. */
export class PlanningStore {
  private snapshot: PlanningSnapshot = Object.freeze({ document: null, hasLoaded: false, isLoading: false, isSaving: false, error: null })
  private readonly listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private initialLoad: Promise<void> | undefined
  private loads = 0
  private saves = 0
  private readonly service: PlanningService

  constructor(service: PlanningService) { this.service = service }

  getSnapshot = (): PlanningSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(patch: Partial<PlanningSnapshot>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, ...patch, isLoading: this.loads > 0, isSaving: this.saves > 0 })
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
        const error = cause instanceof Error ? cause : new Error(t('timetable.planning.operationFailed'), { cause })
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

  ensureLoaded = (): Promise<void> => {
    this.initialLoad ??= this.reload().catch(error => { this.initialLoad = undefined; throw error })
    return this.initialLoad
  }
  reload = (): Promise<void> => this.enqueue('load', async () => {
    const document = await this.service.load()
    this.publish({ document: freeze(document), hasLoaded: true })
  })

  /** The caller supplies the revision of its edit baseline, never an implicitly newer revision. */
  save = (input: unknown, expectedRevision: number): Promise<DeepReadonly<PlanningDocument>> => {
    // Capture a detached input before waiting in the queue; later form edits cannot alter this save.
    let captured: unknown
    try { captured = structuredClone(input) }
    catch (cause) { return this.enqueue('save', async () => { throw new Error(t('timetable.planning.captureFailed'), { cause }) }) }
    return this.enqueue('save', async () => {
      if (!this.snapshot.hasLoaded) throw new Error(t('timetable.planning.loadBeforeSave'))
      const document = freeze(await this.service.save(captured, expectedRevision))
      this.publish({ document })
      return document
    })
  }
}
