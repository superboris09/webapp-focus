import { learningJson, learningPutBytes, LearningSyncError } from '../learning-sync/http'
import { FlashcardsRepository, FLASHCARDS_DATABASE } from './repository'
import { inspectWorkspace } from './workspace'
import { t } from '../i18n/translate'

type WorkspaceView = { revision: number; workspace: unknown }

const cacheTails = new Map<string, Promise<unknown>>()

/** One account cache write at a time, including pulls from separate repository instances. */
function withCacheLock<T>(name: string, run: () => Promise<T>): Promise<T> {
  const previous = cacheTails.get(name) ?? Promise.resolve()
  const next = previous.then(run, run)
  cacheTails.set(name, next.then(() => undefined, () => undefined))
  return next
}

/** Account flashcards use a student-scoped IndexedDB cache. The server copy is the source of truth. */
export class AccountFlashcardsRepository extends FlashcardsRepository {
  private revision = 0
  private pulled = false
  private pullTask: Promise<void> | null = null
  private lockHeld = false
  private readonly factoryRef: IDBFactory | undefined
  private readonly database: string

  /** Nested flashcard writes call back into this repository, so the cache lock must be reentrant. */
  private async withLock<T>(run: () => Promise<T>): Promise<T> {
    if (this.lockHeld) return run()
    return withCacheLock(this.database, async () => {
      this.lockHeld = true
      try {
        return await run()
      } finally {
        this.lockHeld = false
      }
    })
  }

  constructor(studentId: string, factory: IDBFactory | undefined = globalThis.indexedDB) {
    const database = `${FLASHCARDS_DATABASE}:${studentId}`
    super(factory, database)
    this.factoryRef = factory
    this.database = database
  }

  private pull(): Promise<void> {
    if (!this.pullTask) {
      this.pullTask = this.pullNow().finally(() => {
        this.pullTask = null
      })
    }
    return this.pullTask
  }

  private pullNow(): Promise<void> {
    return this.withLock(() => this.pullNowUnlocked())
  }

  private async pullNowUnlocked(): Promise<void> {
    const meta = await learningJson<WorkspaceView>('/api/flashcards/workspace?meta=1')
    if (this.pulled && meta.revision === this.revision) return
    const remote = await learningJson<WorkspaceView>('/api/flashcards/workspace', { timeoutMs: 120_000 })
    this.revision = remote.revision
    await deleteDatabase(this.factoryRef, this.database)
    if (remote.workspace !== null) {
      const source = JSON.stringify(remote.workspace)
      const checked = await inspectWorkspace(source)
      await super.importWorkspace(source, checked.digest)
    }
    this.pulled = true
  }

  private async push(): Promise<void> {
    const source = await super.exportWorkspace()
    try {
      const saved = (await learningPutBytes(
        `/api/flashcards/workspace?expectedRevision=${this.revision}`,
        source,
      )) as { revision?: number }
      if (typeof saved.revision !== 'number') throw new Error(t('flashcards.errors.storageFailed', { detail: 'account' }))
      this.revision = saved.revision
    } catch (cause) {
      this.pulled = false
      if (cause instanceof LearningSyncError && cause.status === 409) {
        throw new Error(t('flashcards.errors.storageFailed', { detail: cause.message }))
      }
      throw cause
    }
  }

  private async readThrough<T>(run: () => Promise<T>): Promise<T> {
    await this.pull()
    return run()
  }

  private async writeThrough<T>(run: () => Promise<T>): Promise<T> {
    return this.withLock(async () => {
      await this.pullNowUnlocked()
      const before = await super.exportWorkspace()
      try {
        const result = await run()
        const after = await super.exportWorkspace()
        if (after !== before) await this.push()
        return result
      } catch (cause) {
        this.pulled = false
        await deleteDatabase(this.factoryRef, this.database)
        if (before) {
          const checked = await inspectWorkspace(before)
          await super.importWorkspace(before, checked.digest)
        }
        this.pulled = true
        throw cause
      }
    })
  }

  override list() {
    return this.readThrough(() => super.list())
  }

  override read(id: string) {
    return this.readThrough(() => super.read(id))
  }

  override prepare(filename: string, source: string) {
    return this.readThrough(() => super.prepare(filename, source))
  }

  override importBackup(preview: Parameters<FlashcardsRepository['importBackup']>[0], confirmedFingerprint: string) {
    return this.writeThrough(() => super.importBackup(preview, confirmedFingerprint))
  }

  override readModuleLink(importId: string, deckId: number) {
    return this.readThrough(() => super.readModuleLink(importId, deckId))
  }

  override readPlanningSnapshot() {
    return this.readThrough(() => super.readPlanningSnapshot())
  }

  override setModuleLink(link: Parameters<FlashcardsRepository['setModuleLink']>[0]) {
    return this.writeThrough(() => super.setModuleLink(link))
  }

  override readLearning(importId: string, deckId: number) {
    return this.readThrough(() => super.readLearning(importId, deckId))
  }

  override listLearning() {
    return this.readThrough(() => super.listLearning())
  }

  override studyCommand(
    importId: string,
    deckId: number,
    command: Parameters<FlashcardsRepository['studyCommand']>[2],
  ) {
    return this.writeThrough(() => super.studyCommand(importId, deckId, command))
  }

  override readCurrent(importId: string) {
    return this.readThrough(() => super.readCurrent(importId))
  }

  override createDeck(name: string, category: Parameters<FlashcardsRepository['createDeck']>[1]) {
    return this.writeThrough(() => super.createDeck(name, category))
  }

  override catalogCommand(
    importId: string,
    deckId: number,
    command: Parameters<FlashcardsRepository['catalogCommand']>[2],
  ) {
    return this.writeThrough(() => super.catalogCommand(importId, deckId, command))
  }

  override exportWorkspace() {
    return this.readThrough(() => super.exportWorkspace())
  }

  override exportMobileAll() {
    return this.readThrough(() => super.exportMobileAll())
  }

  override importWorkspace(source: string, confirmation: string) {
    return this.writeThrough(() => super.importWorkspace(source, confirmation))
  }

  override validateCurrent(importId: string) {
    return this.readThrough(() => super.validateCurrent(importId))
  }
}

function deleteDatabase(factory: IDBFactory | undefined, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!factory) {
      reject(new Error(t('flashcards.errors.indexedDb')))
      return
    }
    const request = factory.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error(t('flashcards.errors.indexedDb')))
  })
}
