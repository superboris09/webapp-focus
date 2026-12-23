import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { FlashcardsRepository, checkImport, summarize } from './repository'
import { inspectBackup } from './preview'
import { backupFixture } from './testFixtures'
import { resetLanguageForTests } from '../i18n/language'

describe('Isolated transactional flashcard import', () => {
  let factory: IDBFactory
  let repo: FlashcardsRepository
  beforeEach(() => {
    resetLanguageForTests('de')
    factory = new IDBFactory(); repo = new FlashcardsRepository(factory)
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }))
  })
  afterEach(() => { resetLanguageForTests('en'); vi.restoreAllMocks(); vi.unstubAllGlobals() })
  const preview = () => inspectBackup('test.json', JSON.stringify(backupFixture(), null, 2))

  it('preview does not import; commits every table and original source exactly, readable after reload', async () => {
    const p = await preview()
    const prepared = await repo.prepare(p.filename, p.source)
    expect(prepared.check.kind).toBe('new'); expect(await repo.list()).toEqual([])
    expect(await repo.importBackup(p, p.fingerprint)).toBe('imported')
    const reloaded = new FlashcardsRepository(factory)
    const archive = await reloaded.read(p.fingerprint)
    expect(archive?.source).toBe(p.source)
    expect(archive?.backup).toEqual(p.backup)
    expect((await reloaded.list())[0].decks[0]).toMatchObject({ name: 'Mechanik', cardCount: 3, reviewCount: 3, sessionCount: 1 })
  })
  it('rejects an absent or stale confirmation without writes', async () => {
    const p = await preview()
    await expect(repo.importBackup(p, '')).rejects.toThrow('Importbestätigung')
    await expect(repo.importBackup(p, 'other')).rejects.toThrow('Importbestätigung')
    expect(await repo.list()).toEqual([])
  })
  it('revalidates exact source and does not trust a modified parsed object', async () => {
    const p = await preview(), original = structuredClone(p.backup)
    p.backup.schedules[0].dueAt = 0
    await repo.importBackup(p, p.fingerprint)
    expect((await repo.read(p.fingerprint))?.backup).toEqual(original)
    const invalid = { ...p, source: p.source.replace('"version": 3', '"version": 99') }
    await expect(repo.importBackup(invalid, p.fingerprint)).rejects.toThrow()
  })
  it('duplicate re-exports do not add decks, reviews or archives even across two concurrent tabs', async () => {
    const p = await preview(), other = new FlashcardsRepository(factory)
    const results = await Promise.all([repo.importBackup(p, p.fingerprint), other.importBackup(p, p.fingerprint)])
    expect(results.sort()).toEqual(['duplicate', 'imported'])
    const reexport = backupFixture(); reexport.exportedAt = '2026-12-12T10:00:00Z'; reexport.cards.reverse()
    const next = await inspectBackup('renamed.json', JSON.stringify(reexport))
    expect(await other.importBackup(next, next.fingerprint)).toBe('duplicate')
    expect(await repo.list()).toHaveLength(1)
    expect((await repo.read(p.fingerprint))?.backup.reviews).toHaveLength(5)
  })
  it('rejects changed overlapping backups after preview as well as inside the transaction', async () => {
    const p = await preview(); await repo.importBackup(p, p.fingerprint)
    const b = backupFixture(); b.schedules[1].dueAt += 1
    const next = await inspectBackup('updated.json', JSON.stringify(b))
    expect(checkImport(summarize(next, ''), await repo.list()).kind).toBe('conflict')
    await expect(repo.importBackup(next, next.fingerprint)).rejects.toThrow('überschneiden')
    expect((await repo.read(p.fingerprint))?.backup).toEqual(p.backup)
    expect(await repo.read(next.fingerprint)).toBeUndefined()
  })
  it('serializes competing changed backups and never imports both overlapping snapshots', async () => {
    const p = await preview(), b = backupFixture(); b.schedules[1].dueAt += 1
    const changed = await inspectBackup('changed.json', JSON.stringify(b))
    const outcomes = await Promise.allSettled([repo.importBackup(p, p.fingerprint),
      new FlashcardsRepository(factory).importBackup(changed, changed.fingerprint)])
    expect(outcomes.filter(row => row.status === 'fulfilled')).toHaveLength(1)
    expect(outcomes.filter(row => row.status === 'rejected')).toHaveLength(1)
    expect(await repo.list()).toHaveLength(1)
  })
  it('appends a disjoint complete backup without replacing previously imported records', async () => {
    const p = await preview(); await repo.importBackup(p, p.fingerprint)
    const b = backupFixture()
    for (const deck of b.decks) { deck.id += 100; deck.name += ' zweite Quelle' }
    for (const card of b.cards) { card.id += 100; card.deckId += 100 }
    for (const settings of b.settings) settings.deckId += 100
    for (const schedule of b.schedules) schedule.cardId += 100
    for (const review of b.reviews) { review.id += 100; review.cardId += 100; if (review.studySessionId) review.studySessionId += 100 }
    for (const session of b.studySessions) { session.id += 100; session.deckId += 100; session.cardIds = session.cardIds.map(id => id + 100) }
    for (const link of b.cardMedia) link.cardId += 100
    const next = await inspectBackup('disjoint.json', JSON.stringify(b))
    expect(await repo.importBackup(next, next.fingerprint)).toBe('imported')
    expect(await repo.list()).toHaveLength(2)
    expect((await repo.read(p.fingerprint))?.backup).toEqual(p.backup)
    expect((await repo.read(next.fingerprint))?.backup).toEqual(b)
  })
  it('rolls back the manifest if writing the full archive exceeds quota', async () => {
    const p = await preview(), add = IDBObjectStore.prototype.add
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof add>) {
      if (this.name === 'archives') throw new DOMException('Full', 'QuotaExceededError')
      return add.apply(this, args)
    })
    await expect(repo.importBackup(p, p.fingerprint)).rejects.toThrow('zurückgerollt')
    expect(await repo.list()).toEqual([])
    expect(await repo.read(p.fingerprint)).toBeUndefined()
  })
  it('does not open Focus databases, call backend or touch Focus localStorage', async () => {
    const spy = vi.spyOn(factory, 'open'), blocked = vi.fn(() => { throw new Error('Forbidden') })
    vi.stubGlobal('localStorage', { setItem: blocked, removeItem: blocked, clear: blocked })
    vi.stubGlobal('fetch', blocked)
    const p = await preview(); await repo.importBackup(p, p.fingerprint)
    expect(spy.mock.calls.every(([name]) => name === 'focus-flashcards-v1')).toBe(true)
    expect(blocked).not.toHaveBeenCalled()
  })
  it('stores module links separately without modifying the imported settings or archive', async () => {
    const p = await preview(); await repo.importBackup(p, p.fingerprint)
    await repo.setModuleLink({ importId: p.fingerprint, deckId: 1, moduleId: 'focus-module-id' })
    expect((await repo.readModuleLink(p.fingerprint, 1))?.moduleId).toBe('focus-module-id')
    expect((await repo.read(p.fingerprint))?.backup).toEqual(p.backup)
    await expect(repo.setModuleLink({ importId: p.fingerprint, deckId: 999, moduleId: null })).rejects.toThrow()
  })
  it('does not partially import when the browser rejects a single image', async () => {
    const p = await preview()
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('broken image')))
    await expect(repo.importBackup(p, p.fingerprint)).rejects.toThrow('beschädigt')
    expect(await repo.list()).toEqual([])
  })
})
