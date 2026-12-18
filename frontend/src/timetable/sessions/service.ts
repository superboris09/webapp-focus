import { LocalStorageModuleRepository } from '../../modules/localStorageModuleRepository'
import type { LearningActivityStore } from '../learning-activity/store'
import type { SessionCommand, StudySession } from './types'

type Options = { now?: () => string; moduleIds?: () => Promise<readonly string[]> }

/** Both planned and spontaneous learning use the same command and write boundary. */
export class StudySessionService {
  readonly store: LearningActivityStore
  private readonly options: Options
  constructor(store: LearningActivityStore, options: Options = {}) { this.store = store; this.options = options }
  record(command: SessionCommand, expectedActivityRevision: number) {
    const captured = structuredClone(command)
    return this.store.execute('save', async () => {
      const moduleIds = await (this.options.moduleIds?.() ?? new LocalStorageModuleRepository().list().then(modules => modules.map(module => module.id)))
      return this.store.repository.recordSession(captured, expectedActivityRevision, {
        planningInstant: (this.options.now ?? (() => new Date().toISOString()))(), moduleIds,
      })
    })
  }
  async list(): Promise<StudySession[]> { await this.store.reload(); return structuredClone(this.store.getSnapshot().document!.sessions) }
  async get(id: string): Promise<StudySession | null> { return (await this.list()).find(session => session.id === id) ?? null }
  async history(sessionId?: string) {
    await this.store.reload()
    return structuredClone(this.store.getSnapshot().document!.sessionHistory.filter(entry => !sessionId || entry.session.id === sessionId))
  }
}
