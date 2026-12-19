import { inspectBackup, verifyImages, type BackupPreview, type MobileBackup } from './preview'
import { applyStudyCommand, seedLearning, type LearningCounters, type LearningDeck, type StudyCommand } from './learning'
import { applyCatalogCommand, materialize, type Asset, type CatalogCommand } from './management'
import { defaultDeckSettings } from './mobile/port/planning/plan'
import { inspectBackup as validateMobile } from './mobile/parse-backup'
import type { DeckCategory } from './mobile/settings'
import { inspectWorkspace, workspaceDigest, WORKSPACE_STORES } from './workspace'
import { combineMobileBackups } from './mobileExport'

export const FLASHCARDS_DATABASE = 'focus-flashcards-v1'
export type DeckSummary = {
  id: number; name: string; cardCount: number; reviewedCount: number
  reviewCount: number; sessionCount: number; nextDueAt: number | null
}
export type ImportSummary = {
  id: string; filename: string; importedAt: string; exportedAt: string
  decks: DeckSummary[]; cardIds: number[]; reviewIds: number[]; sessionIds: number[]
}
export type StoredImport = BackupPreview & { importedAt: string }
export type ModuleLink = { importId: string; deckId: number; moduleId: string | null }
export type ImportCheck = { kind: 'new' | 'duplicate' | 'conflict'; messages: string[] }

export function summarize(preview: BackupPreview, importedAt: string): ImportSummary {
  const { backup } = preview
  const schedules = new Map(backup.schedules.map(row => [row.cardId, row]))
  return {
    id: preview.fingerprint, filename: preview.filename, importedAt, exportedAt: backup.exportedAt,
    cardIds: backup.cards.map(row => row.id), reviewIds: backup.reviews.map(row => row.id),
    sessionIds: backup.studySessions.map(row => row.id),
    decks: backup.decks.map(deck => {
      const cards = backup.cards.filter(card => card.deckId === deck.id)
      const ids = new Set(cards.map(card => card.id))
      const reviews = backup.reviews.filter(row => ids.has(row.cardId))
      const due = cards.map(card => schedules.get(card.id)!).filter(row => row.state !== 0).map(row => row.dueAt)
      return {
        id: deck.id, name: deck.name, cardCount: cards.length,
        reviewedCount: new Set(reviews.map(row => row.cardId)).size, reviewCount: reviews.length,
        sessionCount: backup.studySessions.filter(row => row.deckId === deck.id).length,
        nextDueAt: due.length ? due.reduce((a, b) => Math.min(a, b)) : null,
      }
    }),
  }
}

/** v3 has no source UUID; overlap is never guessed to be an update or another device. */
export function checkImport(candidate: ImportSummary, existing: ImportSummary[]): ImportCheck {
  if (existing.some(row => row.id === candidate.id)) return { kind: 'duplicate', messages: ['Dieser Datenbestand wurde bereits importiert. Es wird nichts doppelt angelegt.'] }
  const deckIds = new Set(candidate.decks.map(deck => deck.id))
  const names = new Set(candidate.decks.map(deck => deck.name.trim().toLocaleLowerCase('de-DE')))
  const cards = new Set(candidate.cardIds), reviews = new Set(candidate.reviewIds), sessions = new Set(candidate.sessionIds)
  const overlap = existing.some(row => row.decks.some(deck => deckIds.has(deck.id) || names.has(deck.name.trim().toLocaleLowerCase('de-DE')))
    || row.cardIds.some(id => cards.has(id)) || row.reviewIds.some(id => reviews.has(id)) || row.sessionIds.some(id => sessions.has(id)))
  return overlap ? { kind: 'conflict', messages: ['IDs oder Stapelnamen überschneiden sich mit vorhandenen Importen. Das Backup enthält keine Gerätekennung. Eine sichere Zusammenführung ist deshalb gesperrt; vorhandene Daten bleiben erhalten.'] }
    : { kind: 'new', messages: ['Keine Überschneidungen mit gespeicherten Stapeln oder Lernhistorien erkannt.'] }
}

function storageError(cause: unknown): Error {
  if (cause instanceof DOMException && cause.name === 'QuotaExceededError') return new Error('Nicht genügend Browserspeicher. Der gesamte Schreibvorgang wurde zurückgerollt.')
  return new Error(`Karteikarten konnten nicht gespeichert oder gelesen werden. ${cause instanceof Error ? cause.message : 'Browserspeicher nicht verfügbar.'}`)
}

/** Only this database is opened. No localStorage, Focus repositories or backend calls. */
export class FlashcardsRepository {
  private readonly factory: IDBFactory | undefined
  private readonly databaseName: string
  private readonly now: () => number
  constructor(factory: IDBFactory | undefined = globalThis.indexedDB, databaseName = FLASHCARDS_DATABASE, now: () => number = Date.now) {
    this.factory = factory
    this.databaseName = databaseName
    this.now = now
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (!this.factory) { reject(new Error('IndexedDB ist in diesem Browser nicht verfügbar. Es wird nichts übernommen.')); return }
      const request = this.factory.open(this.databaseName, 3)
      let blocked = false
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('imports')) db.createObjectStore('imports', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('archives')) db.createObjectStore('archives', { keyPath: 'fingerprint' })
        if (!db.objectStoreNames.contains('moduleLinks')) db.createObjectStore('moduleLinks', { keyPath: ['importId', 'deckId'] })
        if (!db.objectStoreNames.contains('learning')) {
          const store = db.createObjectStore('learning', { keyPath: ['importId', 'deckId'] })
          store.createIndex('byImport', 'importId')
        }
        if (!db.objectStoreNames.contains('learningCounters')) db.createObjectStore('learningCounters', { keyPath: 'importId' })
        if (!db.objectStoreNames.contains('safetySnapshots')) {
          const store = db.createObjectStore('safetySnapshots', { keyPath: 'id' })
          store.createIndex('byDeck', ['importId', 'deckId'])
        }
        if (!db.objectStoreNames.contains('assets')) {
          const store = db.createObjectStore('assets', { keyPath: ['importId', 'id'] })
          store.createIndex('byImport', 'importId')
        }
        if (!db.objectStoreNames.contains('workspaces')) db.createObjectStore('workspaces', { keyPath: ['importId', 'deckId', 'kind'] })
      }
      request.onblocked = () => { blocked = true; reject(new Error('Bitte andere Focus-Tabs schließen und erneut versuchen.')) }
      request.onerror = () => reject(storageError(request.error))
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => db.close()
        if (blocked) db.close(); else resolve(db)
      }
    })
  }

  private async transaction<T>(names: string[], mode: IDBTransactionMode, operation: (tx: IDBTransaction, done: (value: T) => void, fail: (cause: unknown) => void) => void): Promise<T> {
    const db = await this.open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(names, mode)
        let result: T
        let failure: unknown
        tx.oncomplete = () => resolve(result)
        tx.onerror = () => { failure ??= tx.error }
        tx.onabort = () => reject(storageError(failure ?? tx.error))
        try { operation(tx, value => { result = value }, cause => { failure = cause; tx.abort() }) }
        catch (cause) { failure = cause; tx.abort() }
      })
    } finally { db.close() }
  }

  list(): Promise<ImportSummary[]> {
    return this.transaction(['imports'], 'readonly', (tx, done) => {
      const request = tx.objectStore('imports').getAll()
      request.onsuccess = () => done((request.result as ImportSummary[]).sort((a, b) => b.importedAt.localeCompare(a.importedAt)))
    })
  }

  read(id: string): Promise<StoredImport | undefined> {
    return this.transaction(['archives'], 'readonly', (tx, done) => {
      const request = tx.objectStore('archives').get(id)
      request.onsuccess = () => done(request.result as StoredImport | undefined)
    })
  }

  async prepare(filename: string, source: string): Promise<{ preview: BackupPreview; check: ImportCheck }> {
    const preview = await inspectBackup(filename, source)
    await verifyImages(preview.backup)
    return { preview, check: checkImport(summarize(preview, ''), await this.list()) }
  }

  async importBackup(preview: BackupPreview, confirmedFingerprint: string): Promise<'imported' | 'duplicate'> {
    // Reparse the exact source to prevent modified objects or stale confirmations bypassing validation.
    const { filename, source } = preview
    const fresh = await inspectBackup(filename, source)
    if (!confirmedFingerprint || confirmedFingerprint !== fresh.fingerprint || preview.fingerprint !== fresh.fingerprint) {
      throw new Error('Die Importbestätigung passt nicht zur geprüften Datei. Bitte die Vorschau erneut öffnen.')
    }
    await verifyImages(fresh.backup)
    const importedAt = new Date().toISOString()
    const summary = summarize(fresh, importedAt)
    return this.transaction(['imports', 'archives'], 'readwrite', (tx, done, fail) => {
      const manifests = tx.objectStore('imports')
      const request = manifests.getAll()
      request.onsuccess = () => {
        const check = checkImport(summary, request.result as ImportSummary[])
        if (check.kind === 'duplicate') { done('duplicate'); return }
        if (check.kind === 'conflict') { fail(new Error(check.messages.join(' '))); return }
        // Both stores and every embedded table/media file commit together, or nothing does.
        try {
          manifests.add(summary)
          tx.objectStore('archives').add({ ...fresh, importedAt } satisfies StoredImport)
          done('imported')
        } catch (cause) { fail(cause) }
      }
    })
  }

  readModuleLink(importId: string, deckId: number): Promise<ModuleLink | undefined> {
    return this.transaction(['moduleLinks'], 'readonly', (tx, done) => {
      const request = tx.objectStore('moduleLinks').get([importId, deckId])
      request.onsuccess = () => done(request.result as ModuleLink | undefined)
    })
  }

  /** Display only: never initializes learning rows or upgrades/creates a database. */
  async readPlanningSnapshot(): Promise<{ states: LearningDeck[]; links: ModuleLink[] }> {
    const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
      if (!this.factory) { reject(new Error('Karteikarten sind in diesem Browser nicht verfügbar.')); return }
      const request = this.factory.open(this.databaseName)
      let absent = false, blocked = false
      request.onupgradeneeded = () => { absent = true; request.transaction!.abort() }
      request.onerror = () => absent ? resolve(null) : reject(storageError(request.error))
      request.onblocked = () => { blocked = true; reject(new Error('Karteikarten sind gerade in einem anderen Tab geöffnet. Bitte erneut laden.')) }
      request.onsuccess = () => {
        if (blocked) { request.result.close(); return }
        request.result.onversionchange = () => request.result.close(); resolve(request.result)
      }
    })
    if (!db) return { states: [], links: [] }
    try {
      return await new Promise((resolve, reject) => {
        const names = ['imports', 'archives', 'moduleLinks', 'learning'].filter(name => db.objectStoreNames.contains(name))
        if (!names.includes('imports') || !names.includes('archives')) { reject(new Error('Die gespeicherten Karteikarten konnten nicht vollständig gelesen werden.')); return }
        const tx = db.transaction(names, 'readonly')
        const manifests = tx.objectStore('imports').getAll()
        const learning = names.includes('learning') ? tx.objectStore('learning').getAll() : null
        const links = names.includes('moduleLinks') ? tx.objectStore('moduleLinks').getAll() : null
        const states: LearningDeck[] = []
        let failure: unknown
        let collected = false
        const collect = () => {
          if (collected || manifests.readyState !== 'done' || learning?.readyState === 'pending') return
          collected = true
          try {
            const saved = (learning?.result ?? []) as LearningDeck[]
            for (const entry of manifests.result as ImportSummary[]) {
              const missing = entry.decks.filter(deck => !saved.some(row => row.importId === entry.id && row.deckId === deck.id))
              states.push(...saved.filter(row => row.importId === entry.id))
              if (!missing.length) continue
              const archive = tx.objectStore('archives').get(entry.id)
              archive.onsuccess = () => {
                try {
                  if (!archive.result) throw new Error('Das Originalbackup eines Stapels fehlt.')
                  for (const deck of missing) states.push(seedLearning(entry.id, (archive.result as StoredImport).backup, deck.id))
                } catch (cause) { failure = cause; tx.abort() }
              }
            }
          } catch (cause) { failure = cause; tx.abort() }
        }
        manifests.onsuccess = collect
        if (learning) learning.onsuccess = collect
        tx.oncomplete = () => resolve({ states, links: links?.result ?? [] })
        tx.onabort = () => reject(storageError(failure ?? tx.error))
        tx.onerror = () => { failure ??= tx.error }
      })
    } finally { db.close() }
  }

  setModuleLink(link: ModuleLink): Promise<void> {
    return this.transaction(['imports', 'moduleLinks'], 'readwrite', (tx, done, fail) => {
      const request = tx.objectStore('imports').get(link.importId)
      request.onsuccess = () => {
        const summary = request.result as ImportSummary | undefined
        if (!summary?.decks.some(deck => deck.id === link.deckId)) { fail(new Error('Der Stapel ist nicht mehr verfügbar.')); return }
        try { tx.objectStore('moduleLinks').put({ ...link }); done(undefined) }
        catch (cause) { fail(cause) }
      }
    })
  }

  /** Additive lazy initialization: copy only text/metadata, never media or archive writes. */
  readLearning(importId: string, deckId: number): Promise<LearningDeck> {
    return this.transaction(['archives', 'learning'], 'readwrite', (tx, done, fail) => {
      const store = tx.objectStore('learning'), request = store.get([importId, deckId])
      request.onsuccess = () => {
        if (request.result) { done(request.result as LearningDeck); return }
        const archive = tx.objectStore('archives').get(importId)
        archive.onsuccess = () => {
          try {
            if (!archive.result) throw new Error('Das Originalbackup wurde nicht gefunden.')
            const state = seedLearning(importId, (archive.result as StoredImport).backup, deckId)
            store.add(state); done(state)
          } catch (cause) { fail(cause) }
        }
      }
    })
  }

  async listLearning(): Promise<LearningDeck[]> {
    const imports = await this.list()
    return Promise.all(imports.flatMap(entry => entry.decks.map(deck => this.readLearning(entry.id, deck.id))))
  }

  studyCommand(importId: string, deckId: number, command: StudyCommand): Promise<LearningDeck> {
    return this.transaction(['learning', 'learningCounters'], 'readwrite', (tx, done, fail) => {
      const store = tx.objectStore('learning'), request = store.get([importId, deckId])
      request.onsuccess = () => {
        const current = request.result as LearningDeck | undefined
        if (!current) { fail(new Error('Bitte den Stapel zuerst laden.')); return }
        const counterRequest = tx.objectStore('learningCounters').get(importId)
        counterRequest.onsuccess = () => {
          try {
            const counters = (counterRequest.result as LearningCounters | undefined) ?? {
              importId, reviewId: current.base.maxReviewId, sessionId: current.base.maxSessionId,
            }
            const result = applyStudyCommand(current, command, this.now(), counters)
            if (result.state !== current) store.put(result.state)
            if (result.counters !== counters) tx.objectStore('learningCounters').put(result.counters)
            done(result.state)
          } catch (cause) { fail(cause) }
        }
      }
    })
  }

  /** A current v3 snapshot for viewing/export; never replaces the imported original. */
  async readCurrent(importId: string): Promise<StoredImport | undefined> {
    const [archive, data] = await Promise.all([this.read(importId), this.transaction<{ states: LearningDeck[]; assets: Asset[] }>(['learning', 'assets'], 'readonly', (tx, done) => {
      const request = tx.objectStore('learning').index('byImport').getAll(importId)
      request.onsuccess = () => {
        const assets = tx.objectStore('assets').index('byImport').getAll(importId)
        assets.onsuccess = () => done({ states: request.result as LearningDeck[], assets: assets.result as Asset[] })
      }
    })])
    if (!archive) return undefined
    return { ...archive, backup: materialize(archive.backup, data.states, data.assets) }
  }

  async createDeck(name: string, category: DeckCategory): Promise<{ importId: string; deckId: number }> {
    name = name.trim()
    if (!name || name.length > 500 || !['sprache', 'universitaet'].includes(category)) throw new Error('Bitte gib einen gültigen Stapelnamen und eine Kategorie an.')
    const imports = await this.list(), deckId = imports.flatMap(row => row.decks).reduce((max, row) => Math.max(max, row.id), 0) + 1
    const backup: MobileBackup = { format: 'lernkarten-backup', version: 3, exportedAt: new Date(this.now()).toISOString(),
      decks: [{ id: deckId, name, category, createdAt: this.now() }], settings: [defaultDeckSettings(deckId)], cards: [], schedules: [], reviews: [], studySessions: [], media: [], cardMedia: [] }
    const preview = await inspectBackup('Focus – neuer Stapel', JSON.stringify(backup))
    await this.importBackup(preview, preview.fingerprint)
    await this.readLearning(preview.fingerprint, deckId)
    return { importId: preview.fingerprint, deckId }
  }

  async catalogCommand(importId: string, deckId: number, command: CatalogCommand): Promise<{ state: LearningDeck; inserted: number }> {
    // Initialization belongs to an explicit edit, never to the display path.
    await this.readLearning(importId, deckId)
    const archive = await this.readCurrent(importId)
    if (!archive) throw new Error('Der Datenbestand wurde nicht gefunden.')
    if (command.kind === 'import-cards') await verifyImages({ media: command.media })
    return this.transaction(['learning', 'learningCounters', 'safetySnapshots', 'assets'], 'readwrite', (tx, done, fail) => {
      const store = tx.objectStore('learning'), request = store.get([importId, deckId])
      request.onsuccess = () => {
        const current = request.result as LearningDeck | undefined
        if (!current) { fail(new Error('Bitte den Stapel zuerst laden.')); return }
        const counters = tx.objectStore('learningCounters').get(importId)
        counters.onsuccess = () => {
          const assets = tx.objectStore('assets').index('byImport').getAll(importId)
          assets.onsuccess = () => {
          try {
            const latestMedia = new Map(archive.backup.media.map(file => [file.id,file]))
            for (const {importId: _importId, ...file} of assets.result as Asset[]) latestMedia.set(file.id,file)
            const currentBackup = {...archive.backup,media:[...latestMedia.values()]}
            const ids: LearningCounters = counters.result ?? { importId, reviewId: current.base.maxReviewId, sessionId: current.base.maxSessionId }
            const original = JSON.parse(archive.source.replace(/^\uFEFF/, '')) as MobileBackup
            ids.cardId = Math.max(ids.cardId ?? 0, ...original.cards.map(card => card.id), ...archive.backup.cards.map(card => card.id))
            ids.mediaId = Math.max(ids.mediaId ?? 0, ...currentBackup.media.map(file => file.id))
            const result = applyCatalogCommand(current, command, currentBackup, ids, this.now())
            if (result.state !== current) {
              tx.objectStore('safetySnapshots').add({ id: `${importId}:${deckId}:${current.revision}`, importId, deckId, at: this.now(), kind: command.kind, state: current })
              for (const asset of result.assets) tx.objectStore('assets').add(asset)
              store.put(result.state)
              tx.objectStore('learningCounters').put(result.counters)
            }
            done({ state: result.state, inserted: result.inserted })
          } catch (cause) { fail(cause) }
          }
        }
      }
    })
  }

  readWorkspace<T>(importId: string, deckId: number, kind: string): Promise<T | undefined> {
    return this.transaction(['workspaces'], 'readonly', (tx, done) => {
      const request = tx.objectStore('workspaces').get([importId, deckId, kind])
      request.onsuccess = () => done(request.result?.value as T | undefined)
    })
  }
  readWorkspaceRecord<T>(importId: string, deckId: number, kind: string): Promise<{ value?: T; version: number }> {
    return this.transaction(['workspaces'], 'readonly', (tx, done) => {
      const request = tx.objectStore('workspaces').get([importId, deckId, kind])
      request.onsuccess = () => done({ value: request.result?.value as T | undefined, version: request.result?.version ?? 0 })
    })
  }
  saveWorkspace<T>(importId: string, deckId: number, kind: string, value: T, expectedVersion?: number): Promise<number> {
    return this.transaction(['workspaces'], 'readwrite', (tx, done, fail) => {
      const store = tx.objectStore('workspaces'), request = store.get([importId, deckId, kind])
      request.onsuccess = () => {
        const version = request.result?.version ?? 0
        if (expectedVersion !== undefined && expectedVersion !== version) { fail(new Error('Der Entwurf wurde in einem anderen Tab geändert. Bitte den gespeicherten Entwurf laden.')); return }
        try { store.put({ importId, deckId, kind, value, version: version + 1 }); done(version + 1) } catch (cause) { fail(cause) }
      }
    })
  }

  async exportWorkspace(): Promise<string> {
    const names = ['archives', 'imports', 'moduleLinks', 'learning', 'learningCounters', 'assets', 'safetySnapshots', 'workspaces']
    const stores = await this.transaction<Record<string, unknown[]>>(names, 'readonly', (tx, done) => {
      const result: Record<string, unknown[]> = {}; let pending = names.length
      for (const name of names) { const request = tx.objectStore(name).getAll(); request.onsuccess = () => { result[name] = request.result; if (--pending === 0) done(result) } }
    })
    return JSON.stringify({ format: 'focus-flashcards-workspace', version: 1, exportedAt: new Date(this.now()).toISOString(), stores, digest: await workspaceDigest(stores) })
  }

  async exportMobileAll(): Promise<string> {
    // exportWorkspace reads every store in one read transaction: a coherent cross-deck point in time.
    const { stores } = JSON.parse(await this.exportWorkspace()) as { stores: Record<string, unknown[]> }
    const sources = (stores.archives as StoredImport[]).map(archive => materialize(archive.backup,
      (stores.learning as LearningDeck[]).filter(row => row.importId === archive.fingerprint),
      (stores.assets as Asset[]).filter(row => row.importId === archive.fingerprint)))
    const combined = combineMobileBackups(sources, new Date(this.now()).toISOString())
    const validation = validateMobile(combined)
    if (!validation.ok) throw new Error(validation.problems.join('\n'))
    await verifyImages(combined)
    return JSON.stringify(combined, null, 2)
  }

  async importWorkspace(source: string, confirmation: string): Promise<void> {
    const checked = await inspectWorkspace(source)
    if (!confirmation || confirmation !== checked.digest) throw new Error('Bitte die Gesamtsicherung zuerst prüfen und ausdrücklich bestätigen.')
    return this.transaction([...WORKSPACE_STORES], 'readwrite', (tx, done, fail) => {
      let pending = WORKSPACE_STORES.length
      let failed = false
      for (const name of WORKSPACE_STORES) {
        const request = tx.objectStore(name).count()
        request.onsuccess = () => {
          if (failed) return
          if (request.result) { failed = true; fail(new Error('Die Wiederherstellung ist nur in einem leeren Karteikartenbereich erlaubt. Bestehende Daten werden niemals ersetzt.')); return }
          if (--pending === 0) {
            try { for (const store of WORKSPACE_STORES) for (const row of checked.stores[store]) tx.objectStore(store).add(row); done(undefined) }
            catch (cause) { fail(cause) }
          }
        }
      }
    })
  }

  async validateCurrent(importId: string): Promise<void> {
    const original = await this.read(importId)
    if (!original) throw new Error('Das Originalarchiv fehlt.')
    const checked = await inspectBackup(original.filename, original.source)
    if (checked.fingerprint !== original.fingerprint || JSON.stringify(checked.backup) !== JSON.stringify(original.backup)) throw new Error('Das Originalarchiv stimmt nicht mehr mit der unveränderten Quelldatei überein.')
    const states = await this.transaction<LearningDeck[]>(['learning'], 'readonly', (tx, done) => {
      const request = tx.objectStore('learning').index('byImport').getAll(importId)
      request.onsuccess = () => done(request.result as LearningDeck[])
    })
    for (const state of states) if (JSON.stringify(state.base) !== JSON.stringify(seedLearning(importId, original.backup, state.deckId).base)) {
      throw new Error('Eine Arbeitskopie stimmt nicht mit den ursprünglichen Lernständen überein. Es wurde nichts repariert oder zurückgesetzt.')
    }
    const archive = await this.readCurrent(importId)
    if (!archive) throw new Error('Der Datenbestand fehlt.')
    const result = validateMobile(archive.backup)
    if (!result.ok) throw new Error(result.problems.join('\n'))
    await verifyImages(archive.backup)
  }
}

export function deckCards(backup: MobileBackup, deckId: number) {
  return backup.cards.filter(card => card.deckId === deckId)
}
