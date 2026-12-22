import type { LearningActivityRepository } from './repository'
import type { LearningActivityDocument } from './types'
import { t } from '../../i18n/translate'

export type ActivitySnapshot = { document: LearningActivityDocument | null; hasLoaded: boolean; isLoading: boolean; isSaving: boolean; error: Error | null }

function freezeDocument<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDocument(child)
    Object.freeze(value)
  }
  return value
}

/** One queue for both facades. Failed operations never publish an uncommitted document. */
export class LearningActivityStore {
  readonly repository: LearningActivityRepository
  private snapshot: ActivitySnapshot = { document: null, hasLoaded: false, isLoading: false, isSaving: false, error: null }
  private listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private initialLoad: Promise<void> | undefined
  private loads = 0
  private saves = 0
  constructor(repository: LearningActivityRepository) { this.repository = repository }
  getSnapshot = (): ActivitySnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private publish(patch: Partial<ActivitySnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch, isLoading: this.loads > 0, isSaving: this.saves > 0 }
    this.listeners.forEach(listener => listener())
  }
  execute = <T>(kind: 'load' | 'save', operation: () => Promise<T>): Promise<T> => {
    if (kind === 'load') this.loads++
    else this.saves++
    this.publish({})
    const result = this.queue.then(async () => {
      this.publish({ error: null })
      try {
        const result = await operation()
        const document = this.repository.getLoadedDocument()
        if (document) this.publish({ document: freezeDocument(document), hasLoaded: true })
        return result
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error(t('timetable.blocks.activityFailed'), { cause })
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
  reload = (): Promise<void> => this.execute('load', async () => { await this.repository.load() })
  archiveBlock = (id: string, expectedRevision: number): Promise<LearningActivityDocument> => this.execute('save', () => this.repository.archiveBlock(id, expectedRevision))
  setBlockProtection = (id: string, locked: boolean, expectedRevision: number): Promise<LearningActivityDocument> => this.execute('save', () => this.repository.setBlockProtection(id, locked, expectedRevision))
}
