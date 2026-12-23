import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FlashcardsRepository } from './repository'
import { inspectBackup } from './preview'
import { backupFixture } from './testFixtures'
import { planningDecks } from './integration'
import { deckHref, deckTarget, enterStudy } from './navigation'
import { liveSchedules } from './learning'
import { resetLanguageForTests } from '../i18n/language'

const now = new Date(2027, 0, 15, 12).getTime()
describe('Read-only planning integration and safe study navigation', () => {
  let factory: IDBFactory, repo: FlashcardsRepository
  beforeEach(() => {
    resetLanguageForTests('de')
    factory = new IDBFactory(); repo = new FlashcardsRepository(factory, undefined, () => Date.now())
    vi.spyOn(Date, 'now').mockReturnValue(now)
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }))
  })
  afterEach(() => { resetLanguageForTests('en'); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  async function setup() {
    const backup = backupFixture()
    backup.schedules[1].dueAt = now - 1000
    backup.schedules[2].dueAt = now + 3600000
    backup.schedules[3].dueAt = now + 86400000
    const preview = await inspectBackup('planning.json', JSON.stringify(backup))
    await repo.importBackup(preview, preview.fingerprint)
    return preview
  }
  async function dump() {
    return new Promise<Record<string, unknown[]>>((resolve, reject) => {
      const request = factory.open('focus-flashcards-v1')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result, names = Array.from(db.objectStoreNames), tx = db.transaction(names, 'readonly')
        const result: Record<string, unknown[]> = {}
        for (const name of names) { const rows = tx.objectStore(name).getAll(); rows.onsuccess = () => { result[name] = rows.result } }
        tx.oncomplete = () => { db.close(); resolve(result) }; tx.onabort = () => { db.close(); reject(tx.error) }
      }
    })
  }
  it('does not even create a database for an empty Today page', async () => {
    expect(await repo.readPlanningSnapshot()).toEqual({ states: [], links: [] })
    expect(await factory.databases()).toEqual([])
  })
  it('derives uninitialized decks in memory and leaves every store byte-identical', async () => {
    await setup()
    const before = await dump()
    const put = vi.spyOn(IDBObjectStore.prototype, 'put'), add = vi.spyOn(IDBObjectStore.prototype, 'add')
    const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() }; vi.stubGlobal('localStorage', storage)
    const snapshot = await repo.readPlanningSnapshot()
    expect(snapshot.states).toHaveLength(2)
    expect(planningDecks(snapshot, now)[0]).toMatchObject({ title: 'Mechanik', cardCount: 3, dueNow: 1, laterToday: 1, newAvailable: 1, introducedCount: 2, reviewCount: 3 })
    await repo.readPlanningSnapshot()
    expect(await dump()).toEqual(before)
    expect(put).not.toHaveBeenCalled(); expect(add).not.toHaveBeenCalled()
    expect(storage.getItem).not.toHaveBeenCalled(); expect(storage.setItem).not.toHaveBeenCalled(); expect(storage.removeItem).not.toHaveBeenCalled()
  })
  it('reads legacy schema without upgrading or adding stores', async () => {
    const preview = await inspectBackup('legacy.json', JSON.stringify(backupFixture()))
    await new Promise<void>((resolve, reject) => {
      const request = factory.open('focus-flashcards-v1', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        db.createObjectStore('imports', { keyPath: 'id' }).add({ id: preview.fingerprint, decks: preview.backup.decks })
        db.createObjectStore('archives', { keyPath: 'fingerprint' }).add({ ...preview, importedAt: new Date(now).toISOString() })
      }
      request.onsuccess = () => { request.result.close(); resolve() }; request.onerror = () => reject(request.error)
    })
    const before = await dump()
    expect((await repo.readPlanningSnapshot()).states).toHaveLength(2)
    expect(await dump()).toEqual(before)
    expect((await factory.databases())[0].version).toBe(1)
  })
  it('supports multiple decks on one module and optional/orphan links without modifying module data', async () => {
    const preview = await setup()
    for (const deckId of [1, 2]) await repo.setModuleLink({ importId: preview.fingerprint, deckId, moduleId: 'module-a' })
    expect(planningDecks(await repo.readPlanningSnapshot(), now).filter(deck => deck.moduleId === 'module-a')).toHaveLength(2)
    await repo.setModuleLink({ importId: preview.fingerprint, deckId: 2, moduleId: null })
    expect(planningDecks(await repo.readPlanningSnapshot(), now).find(deck => deck.deckId === 2)?.moduleId).toBeNull()
    await repo.setModuleLink({ importId: preview.fingerprint, deckId: 1, moduleId: 'deleted-module' })
    expect(planningDecks(await repo.readPlanningSnapshot(), now)[0].moduleId).toBe('deleted-module')
  })
  it('recomputes time-based due counts without changing schedules', async () => {
    await setup(); const snapshot = await repo.readPlanningSnapshot(), before = structuredClone(snapshot)
    expect(planningDecks(snapshot, now)[0].dueNow).toBe(1)
    expect(planningDecks(snapshot, now + 3600000)[0].dueNow).toBe(2)
    expect(snapshot).toEqual(before)
  })
  it('respects today introductions and expires extra new-card allowance at day rollover', async () => {
    await setup(); const snapshot = await repo.readPlanningSnapshot()
    const state = snapshot.states.find(row => row.deckId === 1)!
    const midnight = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime()
    state.settings = { ...state.base.settings, newCardsPerDay: 1, extraNewToday: 0, extraDayStart: midnight }
    state.base.schedules.find(row => row.cardId === 2)!.introducedAt = now - 1000
    expect(planningDecks(snapshot, now).find(row => row.deckId === 1)?.newAvailable).toBe(0)
    state.settings.extraNewToday = 1
    expect(planningDecks(snapshot, now).find(row => row.deckId === 1)).toMatchObject({ newAvailable: 1, limit: 2 })
    expect(planningDecks(snapshot, midnight + 86400000 + 1000).find(row => row.deckId === 1)).toMatchObject({ newAvailable: 1, limit: 1, introducedToday: 0 })
  })
  it('does not start future reviews or create a missing resume visit', async () => {
    await setup(); const state = (await repo.readPlanningSnapshot()).states.find(row => row.deckId === 2)!
    expect((await enterStudy(repo, state, 'review')).visit).toBeNull()
    expect((await enterStudy(repo, state, 'resume')).visit).toBeNull()
    expect((await repo.readLearning(state.importId, 2)).sessions).toEqual([])
  })
  it('resumes one visit across repeated and concurrent opens, preserving schedules and history', async () => {
    await setup(); const state = (await repo.readPlanningSnapshot()).states.find(row => row.deckId === 1)!
    const [a, b] = await Promise.all([enterStudy(repo, state, 'review'), enterStudy(repo, state, 'review')])
    expect(a.visit!.id).toBe(b.visit!.id)
    const paused = await repo.studyCommand(a.importId, 1, { kind: 'pause', expectedRevision: b.revision, visitId: b.visit!.id })
    const resumed = await enterStudy(repo, paused, 'new')
    expect(resumed.visit!.id).toBe(a.visit!.id); expect(resumed.visit!.scope).toBe('review')
    expect(resumed.sessions).toEqual([]); expect(resumed.reviews).toEqual([])
    expect(liveSchedules(resumed)).toEqual(liveSchedules(state))
    const before = await dump(); await repo.readPlanningSnapshot(); expect(await dump()).toEqual(before)
  })
  it('refreshes progress after a real rating while keeping the original archive intact', async () => {
    const preview = await setup(), original = await repo.read(preview.fingerprint)
    const state = (await repo.readPlanningSnapshot()).states.find(row => row.deckId === 1)!
    const started = await enterStudy(repo, state, 'review')
    const ready = await repo.studyCommand(state.importId, 1, { kind: 'reveal', expectedRevision: started.revision, visitId: started.visit!.id })
    await repo.studyCommand(state.importId, 1, { kind: 'rate', expectedRevision: ready.revision, visitId: ready.visit!.id, cardId: ready.visit!.currentCardId!, rating: 3, actionId: 'planning-rating' })
    expect(planningDecks(await repo.readPlanningSnapshot(), now).find(deck => deck.deckId === 1)?.reviewCount).toBe(4)
    expect(await repo.read(preview.fingerprint)).toEqual(original)
  })
  it('retains removed decks but excludes them from planning and rejects learning them', async () => {
    const preview = await setup()
    await repo.catalogCommand(preview.fingerprint, 1, { kind: 'delete-deck', expectedRevision: 0, actionId: 'delete' })
    const snapshot = await repo.readPlanningSnapshot()
    expect(snapshot.states).toHaveLength(2); expect(planningDecks(snapshot, now)).toHaveLength(1)
    await expect(enterStudy(repo, snapshot.states.find(row => row.deckId === 1)!, 'review')).rejects.toThrow('entfernt')
  })
  it('reports unavailable storage rather than silently showing no due cards', async () => {
    await expect(new FlashcardsRepository(undefined).readPlanningSnapshot()).rejects.toThrow('nicht verfügbar')
  })
})

describe('Deck link validation', () => {
  beforeEach(() => { resetLanguageForTests('de') })
  afterEach(() => { resetLanguageForTests('en') })
  it('round-trips an encoded composite identity and all actions', () => {
    for (const action of ['review', 'new', 'mixed', 'resume', null] as const) {
      expect(deckTarget(deckHref({ importId: 'source:/+#', deckId: 7 }, action).split('?')[1])).toEqual({ importId: 'source:/+#', deckId: 7, action })
    }
    expect(deckTarget('')).toBeNull()
  })
  it.each(['deck=1', 'import=a', 'import=a&deck=0', 'import=a&deck=-1', 'import=a&deck=1.5', 'import=a&deck=9007199254740992',
    'import=a&deck=1&study=early', 'import=a&deck=1&deck=2', 'import=a&import=b&deck=1'])('rejects malformed or ambiguous target %s', search => {
    expect(() => deckTarget(search)).toThrow('ungültig')
  })
})
